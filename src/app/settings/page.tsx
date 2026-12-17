import { Suspense } from "react";
import {
  ensureStudentPreferences,
  getAuthContext,
  requireUser,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { EmailDeliveryLogRecord } from "@/types/database";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { SettingsForm } from "@/components/settings-form";

async function SettingsContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Settings" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const [preferences, logsRes] = await Promise.all([
    ensureStudentPreferences(user),
    supabase
      .from("email_delivery_logs")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(25),
  ]);

  return (
    <AppShell userEmail={user.email}>
      <SettingsForm
        initialPreferences={preferences}
        deliveryLogs={(logsRes.data ?? []) as EmailDeliveryLogRecord[]}
      />
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}
