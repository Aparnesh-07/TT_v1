import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { getZonedParts } from "@/lib/time/tz";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { ClassroomChangesManager } from "@/components/classroom-changes-manager";

async function ClassroomChangesContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Classroom Change Notices" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const [notices, prefs] = await Promise.all([
    loadNoticesWithMappings(supabase, user.id),
    ensureStudentPreferences(user),
  ]);

  const { dateIso } = getZonedParts(new Date(), prefs.timezone || "Asia/Kolkata");

  return (
    <AppShell userEmail={user.email}>
      <ClassroomChangesManager
        initialNotices={notices}
        todayDateIso={dateIso}
      />
    </AppShell>
  );
}

export default function ClassroomChangesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <ClassroomChangesContent />
    </Suspense>
  );
}
