import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { getZonedParts } from "@/lib/time/tz";
import type { EmailRecipientRecord } from "@/types/database";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { RecipientsManager } from "@/components/recipients-manager";

async function RecipientsContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Shared Recipients" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const [bundle, prefs, recipientsRes] = await Promise.all([
    loadActiveTimetableBundle(supabase, user.id),
    ensureStudentPreferences(user),
    supabase
      .from("email_recipients")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
  ]);

  const migrationMissing = Boolean(
    recipientsRes.error &&
      (recipientsRes.error.code === "42P01" ||
        recipientsRes.error.code === "PGRST205" ||
        recipientsRes.error.message.includes("email_recipients"))
  );

  const { dayOfWeek } = getZonedParts(
    new Date(),
    prefs.timezone || "Asia/Kolkata"
  );

  return (
    <AppShell userEmail={user.email}>
      <RecipientsManager
        activeTimetable={bundle}
        initialRecipients={
          (recipientsRes.data ?? []) as EmailRecipientRecord[]
        }
        todayDayOfWeek={dayOfWeek}
        migrationMissing={migrationMissing}
      />
    </AppShell>
  );
}

export default function RecipientsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <RecipientsContent />
    </Suspense>
  );
}
