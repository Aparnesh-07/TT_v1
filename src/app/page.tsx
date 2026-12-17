import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { getZonedParts, parseTimeToMinutes } from "@/lib/time/tz";
import type {
  EmailDeliveryLogRecord,
  SubmissionRecord,
} from "@/types/database";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { DashboardClient } from "@/components/dashboard-client";

const SHORT_DAY: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

function computeNextScheduledLabel(
  now: Date,
  timezone: string,
  deliveryTime: string,
  deliveryDays: number[],
  emailEnabled: boolean
): string {
  if (!emailEnabled) return "Paused";
  const allowed = deliveryDays.length > 0 ? deliveryDays : [1, 2, 3, 4, 5];
  const zonedNow = getZonedParts(now, timezone);
  const targetMinutes = parseTimeToMinutes(deliveryTime.slice(0, 5));
  const hhmm = deliveryTime.slice(0, 5);

  for (let offset = 0; offset <= 7; offset++) {
    const candidateDay = ((zonedNow.dayOfWeek - 1 + offset) % 7) + 1;
    if (!allowed.includes(candidateDay)) continue;
    if (offset === 0 && zonedNow.minutesSinceMidnight >= targetMinutes) {
      continue;
    }
    const dayLabel =
      offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : SHORT_DAY[candidateDay];
    return `${dayLabel} at ${hhmm} (${timezone})`;
  }

  return `${hhmm} (${timezone})`;
}

async function DashboardContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Daily Timetable Assistant — Setup Required" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();

  const [preferences, bundle, notices, submissionsRes, logsRes] =
    await Promise.all([
      ensureStudentPreferences(user),
      loadActiveTimetableBundle(supabase, user.id),
      loadNoticesWithMappings(supabase, user.id),
      supabase.from("submissions").select("*").eq("user_id", user.id),
      supabase
        .from("email_delivery_logs")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

  const now = new Date();
  const plan = buildDailySchedulePlan({
    bundle,
    preferences,
    notices,
    submissions: (submissionsRes.data ?? []) as SubmissionRecord[],
    now,
  });

  const nextScheduledLabel = computeNextScheduledLabel(
    now,
    preferences.timezone || "Asia/Kolkata",
    preferences.delivery_time || "07:00:00",
    preferences.delivery_days ?? [1, 2, 3, 4, 5],
    preferences.email_enabled
  );

  return (
    <AppShell userEmail={user.email}>
      <DashboardClient
        preferences={preferences}
        timetableTitle={bundle?.timetable.title ?? null}
        totalSavedSessions={bundle?.sessions.length ?? 0}
        nextScheduledLabel={nextScheduledLabel}
        plan={plan}
        recentLogs={(logsRes.data ?? []) as EmailDeliveryLogRecord[]}
      />
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-56 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
