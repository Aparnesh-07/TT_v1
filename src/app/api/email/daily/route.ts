import { NextResponse, type NextRequest } from "next/server";
import { verifyScriptSecret } from "@/lib/auth/script-secret";
import { createAdminClient } from "@/lib/supabase/server";
import {
  prepareDailyEmailsForOwner,
  type PreparedEmailPayload,
} from "@/lib/cron/daily-dispatch";
import type { StudentPreferencesRecord } from "@/types/database";

export async function POST(request: NextRequest) {
  if (!verifyScriptSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const forceWindow = request.nextUrl.searchParams.get("force") === "true";
    const admin = createAdminClient();

    const { data: allPrefs, error: prefsErr } = await admin
      .from("student_preferences")
      .select("*");

    if (prefsErr) {
      return NextResponse.json(
        { error: `Database error: ${prefsErr.message}` },
        { status: 500 }
      );
    }

    const now = new Date();
    const deliveries: PreparedEmailPayload[] = [];
    const skipped: Array<{
      userId: string;
      recipient?: string;
      status: string;
      detail?: string;
    }> = [];

    for (const prefs of (allPrefs ?? []) as StudentPreferencesRecord[]) {
      const outcomes = await prepareDailyEmailsForOwner({
        admin,
        preferences: prefs,
        now,
        forceWindow,
      });

      for (const outcome of outcomes) {
        if (outcome.status === "ready") {
          deliveries.push(outcome.delivery);
        } else {
          skipped.push(outcome);
        }
      }
    }

    return NextResponse.json({
      processedAt: now.toISOString(),
      deliveries,
      skipped,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to prepare daily email payload.",
      },
      { status: 500 }
    );
  }
}
