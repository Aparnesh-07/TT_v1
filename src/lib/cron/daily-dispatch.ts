import type { SupabaseClient } from "@supabase/supabase-js";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import { getZonedParts, parseTimeToMinutes } from "@/lib/time/tz";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import type {
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

// Google Apps Script time-driven triggers atHour(7) fire within the 07:00-07:59 window.
const DELIVERY_WINDOW_MINUTES = 60;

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

export interface PreparedEmailPayload {
  logId: string;
  userId: string;
  recipient: string;
  subject: string;
  html: string;
  text: string;
  kind: "classes" | "no_classes";
  dateIso: string;
  classCount: number;
  submissionCount: number;
}

export type PrepareDailyOutcome =
  | {
      status: "ready";
      delivery: PreparedEmailPayload;
    }
  | {
      status: "skipped_weekend" | "skipped_window" | "already_sent" | "failed";
      userId: string;
      detail?: string;
    };

export async function prepareDailyEmailForUser(params: {
  admin: SupabaseClient;
  preferences: StudentPreferencesRecord;
  now?: Date;
  forceWindow?: boolean;
}): Promise<PrepareDailyOutcome> {
  const { admin, preferences, forceWindow = false } = params;
  const now = params.now ?? new Date();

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

  // Never send automated daily email on weekends even with forceWindow unless explicitly configured in delivery_days
  if (
    (check.dayOfWeek === 6 || check.dayOfWeek === 7) &&
    !(preferences.delivery_days ?? [1, 2, 3, 4, 5]).includes(check.dayOfWeek)
  ) {
    return {
      userId: preferences.user_id,
      status: "skipped_weekend",
      detail: "skipped_weekend",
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

    const rendered = renderDailyEmail(plan);

    await admin
      .from("email_delivery_logs")
      .update({
        payload_summary: {
          classCount: plan.classes.length,
          submissionCount: plan.submissionsDueToday.length,
          subject: rendered.subject,
        },
      })
      .eq("id", logId);

    return {
      status: "ready",
      delivery: {
        logId,
        userId: preferences.user_id,
        recipient,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        kind: rendered.kind,
        dateIso: plan.dateIso,
        classCount: plan.classes.length,
        submissionCount: plan.submissionsDueToday.length,
      },
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Failed to prepare daily email.";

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

export async function recordDeliveryOutcome(params: {
  admin: SupabaseClient;
  logId: string;
  status: "sent" | "no_classes" | "failed";
  errorMessage?: string | null;
  providerLabel?: string;
}): Promise<void> {
  const {
    admin,
    logId,
    status,
    errorMessage = null,
    providerLabel = "apps-script-mailapp",
  } = params;

  const { error } = await admin
    .from("email_delivery_logs")
    .update({
      status,
      provider_message_id: status === "failed" ? null : providerLabel,
      error_message: status === "failed" ? errorMessage : null,
    })
    .eq("id", logId);

  if (error) {
    throw new Error(`Failed to update delivery log: ${error.message}`);
  }
}
