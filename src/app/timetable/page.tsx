import { Suspense } from "react";
import { getAuthContext, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { AppShell } from "@/components/app-shell";
import { SetupRequiredNotice } from "@/components/setup-required-notice";
import { TimetableManager } from "@/components/timetable-manager";

async function TimetableContent() {
  const { configured } = await getAuthContext();
  if (!configured) {
    return (
      <AppShell>
        <SetupRequiredNotice title="Timetable Management" />
      </AppShell>
    );
  }

  const user = await requireUser();
  const supabase = await createClient();
  const bundle = await loadActiveTimetableBundle(supabase, user.id);

  let signedUrl: string | null = null;
  if (bundle?.timetable.source_file_path) {
    const { data } = await supabase.storage
      .from("timetables")
      .createSignedUrl(bundle.timetable.source_file_path, 3600);
    signedUrl = data?.signedUrl ?? null;
  }

  return (
    <AppShell userEmail={user.email}>
      <TimetableManager initialActive={bundle} initialPreviewUrl={signedUrl} />
    </AppShell>
  );
}

export default function TimetablePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl p-6">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
        </div>
      }
    >
      <TimetableContent />
    </Suspense>
  );
}
