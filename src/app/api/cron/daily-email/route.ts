import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { dispatchDailyEmailForUser } from "@/lib/cron/daily-dispatch";
import type { StudentPreferencesRecord } from "@/types/database";

function verifyCronSecret(request: NextRequest): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) return false;

  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!verifyCronSecret(request)) {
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
    const outcomes = [];

    for (const prefs of (allPrefs ?? []) as StudentPreferencesRecord[]) {
      const result = await dispatchDailyEmailForUser({
        admin,
        preferences: prefs,
        now,
        forceWindow,
      });
      outcomes.push(result);
    }

    return NextResponse.json({
      processedAt: now.toISOString(),
      count: outcomes.length,
      outcomes,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Cron execution failed.",
      },
      { status: 500 }
    );
  }
}
