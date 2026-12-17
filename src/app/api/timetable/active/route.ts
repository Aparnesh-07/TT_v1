import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const bundle = await loadActiveTimetableBundle(supabase, user.id);
    return NextResponse.json({ activeTimetable: bundle });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load timetable.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
