import type { SupabaseClient } from "@supabase/supabase-js";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import { getZonedParts, parseTimeToMinutes } from "@/lib/time/tz";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import type {
  EmailRecipientRecord,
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
  recipientId: string | null;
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
      recipient?: string;
      detail?: string;
    };

async function prepareSingleTarget(params: {
  admin: SupabaseClient;
  ownerPrefs: StudentPreferencesRecord;
  targetPrefs: StudentPreferencesRecord;
  recipientEmail: string;
  recipientId: string | null;
  recipientName: string | null;
  includeSubmissions: boolean;
  dateIso: string;
  now: Date;
  bundle: Awaited<ReturnType<typeof loadActiveTimetableBundle>>;
  notices: Awaited<ReturnType<typeof loadNoticesWithMappings>>;
  submissions: SubmissionRecord[];
}): Promise<PrepareDailyOutcome> {
  const {
    admin,
    ownerPrefs,
    targetPrefs,
    recipientEmail,
    recipientId,
    recipientName,
    includeSubmissions,
    dateIso,
    now,
    bundle,
    notices,
    submissions,
  } = params;

  const { data: claimRow, error: claimErr } = await admin
    .from("email_delivery_logs")
    .insert({
      user_id: ownerPrefs.user_id,
      recipient_id: recipientId,
      scheduled_date: dateIso,
      scheduled_time: ownerPrefs.delivery_time,
      delivery_type: "daily",
      recipient: recipientEmail,
      status: "processing",
    })
    .select("id")
    .single();

  if (claimErr) {
    if (claimErr.code === "23505") {
      return {
        userId: ownerPrefs.user_id,
        recipient: recipientEmail,
        status: "already_sent",
        detail: `Already processed for ${dateIso}`,
      };
    }
    return {
      userId: ownerPrefs.user_id,
      recipient: recipientEmail,
      status: "failed",
      detail: claimErr.message,
    };
  }

  const logId = claimRow.id as string;

  try {
    const plan = buildDailySchedulePlan({
      bundle,
      preferences: targetPrefs,
      notices,
      submissions: includeSubmissions ? submissions : [],
      recipientName,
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
        userId: ownerPrefs.user_id,
        recipientId,
        recipient: recipientEmail,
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
      userId: ownerPrefs.user_id,
      recipient: recipientEmail,
      status: "failed",
      detail: errorMessage,
    };
  }
}

export async function prepareDailyEmailsForOwner(params: {
  admin: SupabaseClient;
  preferences: StudentPreferencesRecord;
  now?: Date;
  forceWindow?: boolean;
}): Promise<PrepareDailyOutcome[]> {
  const { admin, preferences, forceWindow = false } = params;
  const now = params.now ?? new Date();

  const check = isWithinDeliveryWindow(now, preferences);
  if (!check.shouldRun && !forceWindow) {
    return [
      {
        userId: preferences.user_id,
        status:
          check.reason === "skipped_weekend"
            ? "skipped_weekend"
            : "skipped_window",
        detail: check.reason,
      },
    ];
  }

  if (
    (check.dayOfWeek === 6 || check.dayOfWeek === 7) &&
    !(preferences.delivery_days ?? [1, 2, 3, 4, 5]).includes(check.dayOfWeek)
  ) {
    return [
      {
        userId: preferences.user_id,
        status: "skipped_weekend",
        detail: "skipped_weekend",
      },
    ];
  }

  const [bundle, notices, submissionsRes, recipientsRes] = await Promise.all([
    loadActiveTimetableBundle(admin, preferences.user_id),
    loadNoticesWithMappings(admin, preferences.user_id),
    admin.from("submissions").select("*").eq("user_id", preferences.user_id),
    admin
      .from("email_recipients")
      .select("*")
      .eq("user_id", preferences.user_id)
      .eq("email_enabled", true)
      .order("created_at", { ascending: true }),
  ]);

  if (submissionsRes.error) {
    throw new Error(submissionsRes.error.message);
  }
  if (recipientsRes.error) {
    throw new Error(recipientsRes.error.message);
  }

  const submissions = (submissionsRes.data ?? []) as SubmissionRecord[];
  const recipients = (recipientsRes.data ?? []) as EmailRecipientRecord[];
  const outcomes: PrepareDailyOutcome[] = [];
  const seenEmails = new Set<string>();

  const ownerEmail = preferences.delivery_email?.trim();
  if (ownerEmail) {
    seenEmails.add(ownerEmail.toLowerCase());
    outcomes.push(
      await prepareSingleTarget({
        admin,
        ownerPrefs: preferences,
        targetPrefs: preferences,
        recipientEmail: ownerEmail,
        recipientId: null,
        recipientName: null,
        includeSubmissions: true,
        dateIso: check.dateIso,
        now,
        bundle,
        notices,
        submissions,
      })
    );
  }

  for (const r of recipients) {
    const email = r.email?.trim();
    if (!email) continue;
    const lower = email.toLowerCase();
    if (seenEmails.has(lower)) continue;
    seenEmails.add(lower);

    const targetPrefs: StudentPreferencesRecord = {
      ...preferences,
      delivery_email: email,
      selected_elective_code: r.selected_elective_code,
      selected_elective_lab_batch: r.selected_elective_lab_batch,
      selected_common_lab_batch: r.selected_common_lab_batch,
      selected_division: r.selected_division,
    };

    outcomes.push(
      await prepareSingleTarget({
        admin,
        ownerPrefs: preferences,
        targetPrefs,
        recipientEmail: email,
        recipientId: r.id,
        recipientName: r.name,
        includeSubmissions: r.include_submissions,
        dateIso: check.dateIso,
        now,
        bundle,
        notices,
        submissions,
      })
    );
  }

  if (outcomes.length === 0) {
    return [
      {
        userId: preferences.user_id,
        status: "failed",
        detail: "No delivery email or enabled recipients configured.",
      },
    ];
  }

  return outcomes;
}

export async function prepareDailyEmailForUser(params: {
  admin: SupabaseClient;
  preferences: StudentPreferencesRecord;
  now?: Date;
  forceWindow?: boolean;
}): Promise<PrepareDailyOutcome> {
  const outcomes = await prepareDailyEmailsForOwner(params);
  return (
    outcomes[0] ?? {
      userId: params.preferences.user_id,
      status: "failed",
      detail: "No outcomes generated.",
    }
  );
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
