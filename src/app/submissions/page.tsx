import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { getZonedParts } from "@/lib/time/tz";
import type { SubmissionRecord } from "@/types/database";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { SubmissionsManager } from "@/components/submissions-manager";

async function SubmissionsContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Submissions" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const [submissionsRes, bundle, prefs] = await Promise.all([
    supabase
      .from("submissions")
      .select("*")
      .eq("user_id", user.id)
      .order("deadline_date", { ascending: true })
      .order("created_at", { ascending: false }),
    loadActiveTimetableBundle(supabase, user.id),
    ensureStudentPreferences(user),
  ]);

  const { dateIso } = getZonedParts(
    new Date(),
    prefs.timezone || "Asia/Kolkata"
  );

  return (
    <AppShell userEmail={user.email}>
      <SubmissionsManager
        initialSubmissions={(submissionsRes.data ?? []) as SubmissionRecord[]}
        subjects={bundle?.subjects ?? []}
        sessions={bundle?.sessions ?? []}
        todayDateIso={dateIso}
      />
    </AppShell>
  );
}

export default function SubmissionsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <SubmissionsContent />
    </Suspense>
  );
}
