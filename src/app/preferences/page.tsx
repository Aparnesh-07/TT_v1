import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { BatchPreferencesForm } from "@/components/batch-preferences-form";

async function PreferencesContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Batch Preferences" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const [activeTimetable, preferences] = await Promise.all([
    loadActiveTimetableBundle(supabase, user.id),
    ensureStudentPreferences(user),
  ]);

  return (
    <AppShell userEmail={user.email}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Batch &amp; Elective Preferences
          </h1>
          <p className="text-sm text-muted-foreground">
            Select your department elective, elective lab batch, and common lab
            batch. Changes apply immediately without re-uploading your
            timetable.
          </p>
        </div>

        <BatchPreferencesForm
          activeTimetable={activeTimetable}
          initialPreferences={preferences}
        />
      </div>
    </AppShell>
  );
}

export default function PreferencesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <PreferencesContent />
    </Suspense>
  );
}
