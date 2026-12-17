import type { SupabaseClient } from "@supabase/supabase-js";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import {
  sendEmailWithResend,
  type SendEmailInput,
  type SendEmailOutput,
} from "@/lib/email/resend";
import { renderDailyEmail } from "@/lib/email/template";
import { getZonedParts, parseTimeToMinutes } from "@/lib/time/tz";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import type {
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

const DELIVERY_WINDOW_MINUTES = 15;

export function isWithinDeliveryWindow(
  now: Date,
  preferences: Pick<
    StudentPreferencesRecord,
    "timezone" | "delivery_time" | "delivery_days" | "email_enabled"
  >,
  windowMinutes = DELIVERY_WINDOW_MINUTES
): { shouldRun: boolean; reason: string; dateIso: string; dayOfWeek: number } {
  const timezone = preferences.timezone || "Asia/Kolkata";
  const zoned = getZonedParts(now, timezone);

  if (!preferences.email_enabled) {
    return {
      shouldRun: false,
      reason: "email_disabled",
      dateIso: zoned.dateIso,
      dayOfWeek: zoned.dayOfWeek,
    };
  }

  const allowedDays = preferences.delivery_days ?? [1, 2, 3, 4, 5];
  if (!allowedDays.includes(zoned.dayOfWeek)) {
    return {
      shouldRun: false,
      reason:
        zoned.dayOfWeek === 6 || zoned.dayOfWeek === 7
          ? "skipped_weekend"
          : "skipped_non_delivery_day",
      dateIso: zoned.dateIso,
      dayOfWeek: zoned.dayOfWeek,
    };
  }

  const targetMinutes = parseTimeToMinutes(
    (preferences.delivery_time || "07:00:00").slice(0, 5)
  );
  const delta = zoned.minutesSinceMidnight - targetMinutes;

  if (delta < 0 || delta >= windowMinutes) {
    return {
      shouldRun: false,
      reason: "outside_delivery_window",
      dateIso: zoned.dateIso,
      dayOfWeek: zoned.dayOfWeek,
    };
  }

  return {
    shouldRun: true,
    reason: "due",
    dateIso: zoned.dateIso,
    dayOfWeek: zoned.dayOfWeek,
  };
}

export interface DispatchUserOutcome {
  userId: string;
  status:
    | "sent"
    | "no_classes"
    | "skipped_weekend"
    | "skipped_window"
    | "already_sent"
    | "failed";
  detail?: string;
}

export async function dispatchDailyEmailForUser(params: {
  admin: SupabaseClient;
  preferences: StudentPreferencesRecord;
  now?: Date;
  forceWindow?: boolean;
  sendFn?: (input: SendEmailInput) => Promise<SendEmailOutput>;
}): Promise<DispatchUserOutcome> {
  const { admin, preferences, forceWindow = false } = params;
  const now = params.now ?? new Date();
  const sendFn = params.sendFn ?? sendEmailWithResend;

  const check = isWithinDeliveryWindow(now, preferences);
  if (!check.shouldRun && !forceWindow) {
    return {
      userId: preferences.user_id,
      status:
        check.reason === "skipped_weekend"
          ? "skipped_weekend"
          : "skipped_window",
      detail: check.reason,
    };
  }

  const recipient = preferences.delivery_email?.trim();
  if (!recipient) {
    return {
      userId: preferences.user_id,
      status: "failed",
      detail: "Missing delivery_email in student_preferences.",
    };
  }

  // Claim idempotency slot in email_delivery_logs
  const { data: claimRow, error: claimErr } = await admin
    .from("email_delivery_logs")
    .insert({
      user_id: preferences.user_id,
      scheduled_date: check.dateIso,
      scheduled_time: preferences.delivery_time,
      delivery_type: "daily",
      recipient,
      status: "processing",
    })
    .select("id")
    .single();

  if (claimErr) {
    // 23505 = unique_violation on idx_unique_daily_email_per_day
    if (claimErr.code === "23505") {
      return {
        userId: preferences.user_id,
        status: "already_sent",
        detail: `Already processed for ${check.dateIso}`,
      };
    }
    return {
      userId: preferences.user_id,
      status: "failed",
      detail: claimErr.message,
    };
  }

  const logId = claimRow.id as string;

  try {
    const [bundle, notices, submissionsRes] = await Promise.all([
      loadActiveTimetableBundle(admin, preferences.user_id),
      loadNoticesWithMappings(admin, preferences.user_id),
      admin
        .from("submissions")
        .select("*")
        .eq("user_id", preferences.user_id),
    ]);

    if (submissionsRes.error) {
      throw new Error(submissionsRes.error.message);
    }

    const plan = buildDailySchedulePlan({
      bundle,
      preferences,
      notices,
      submissions: (submissionsRes.data ?? []) as SubmissionRecord[],
      now,
    });

    if (plan.isWeekend && !preferences.delivery_days.includes(plan.dayOfWeek)) {
      await admin
        .from("email_delivery_logs")
        .update({ status: "skipped_weekend" })
        .eq("id", logId);

      return {
        userId: preferences.user_id,
        status: "skipped_weekend",
      };
    }

    const rendered = renderDailyEmail(plan);
    const { messageId } = await sendFn({
      to: recipient,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    const finalStatus =
      rendered.kind === "no_classes" ? "no_classes" : "sent";

    await admin
      .from("email_delivery_logs")
      .update({
        status: finalStatus,
        provider_message_id: messageId,
        payload_summary: {
          classCount: plan.classes.length,
          submissionCount: plan.submissionsDueToday.length,
          subject: rendered.subject,
        },
      })
      .eq("id", logId);

    return {
      userId: preferences.user_id,
      status: finalStatus,
      detail: messageId,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Unknown delivery failure";

    await admin
      .from("email_delivery_logs")
      .update({
        status: "failed",
        error_message: errorMessage,
      })
      .eq("id", logId);

    return {
      userId: preferences.user_id,
      status: "failed",
      detail: errorMessage,
    };
  }
}
