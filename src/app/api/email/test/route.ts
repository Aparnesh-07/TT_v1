import { NextResponse } from "next/server";
import { verifyScriptSecret } from "@/lib/auth/script-secret";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ensureStudentPreferences } from "@/lib/auth";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import type {
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

/**
 * Supports two secure flows:
 * 1. Google Apps Script (`Authorization: Bearer CRON_SECRET`): logs a `test` delivery row
 *    and returns `{ deliveries: [...] }` so Apps Script `sendTestEmail()` sends via Gmail `MailApp`.
 * 2. Authenticated browser user (Dashboard): generates a live HTML/text email preview using
 *    the exact same backend filtering and classroom resolution logic (or triggers optional APPS_SCRIPT_WEBHOOK_URL).
 */
export async function POST(request: Request) {
  try {
    const isScriptCaller = verifyScriptSecret(request);
    const admin = createAdminClient();

    if (isScriptCaller) {
      const { data: prefsList, error: prefsErr } = await admin
        .from("student_preferences")
        .select("*")
        .limit(5);

      if (prefsErr) {
        return NextResponse.json({ error: prefsErr.message }, { status: 500 });
      }

      const deliveries = [];
      const now = new Date();

      for (const preferences of (prefsList ?? []) as StudentPreferencesRecord[]) {
        const recipient = preferences.delivery_email?.trim();
        if (!recipient) continue;

        const [bundle, notices, submissionsRes] = await Promise.all([
          loadActiveTimetableBundle(admin, preferences.user_id),
          loadNoticesWithMappings(admin, preferences.user_id),
          admin
            .from("submissions")
            .select("*")
            .eq("user_id", preferences.user_id),
        ]);

        if (submissionsRes.error) {
          throw new Error(submissionsRes.error.message);
        }

        const plan = buildDailySchedulePlan({
          bundle,
          preferences,
          notices,
          submissions: (submissionsRes.data ?? []) as SubmissionRecord[],
          now,
        });

        const rendered = renderDailyEmail(plan);
        const testSubject = `[Test] ${rendered.subject}`;

        const { data: logRow, error: logErr } = await admin
          .from("email_delivery_logs")
          .insert({
            user_id: preferences.user_id,
            scheduled_date: plan.dateIso,
            scheduled_time: preferences.delivery_time,
            delivery_type: "test",
            recipient,
            status: "processing",
            payload_summary: {
              classCount: plan.classes.length,
              submissionCount: plan.submissionsDueToday.length,
              subject: testSubject,
            },
          })
          .select("id")
          .single();

        if (logErr || !logRow) {
          throw new Error(logErr?.message ?? "Failed to create test log row.");
        }

        deliveries.push({
          logId: logRow.id as string,
          userId: preferences.user_id,
          recipient,
          subject: testSubject,
          html: rendered.html,
          text: rendered.text,
          kind: rendered.kind,
          dateIso: plan.dateIso,
          classCount: plan.classes.length,
          submissionCount: plan.submissionsDueToday.length,
        });
      }

      return NextResponse.json({ deliveries });
    }

    // Authenticated browser caller from Dashboard
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const preferences = await ensureStudentPreferences(user);
    const recipient = preferences.delivery_email?.trim() || user.email?.trim();

    if (!recipient) {
      return NextResponse.json(
        { error: "No delivery email configured. Update your Settings first." },
        { status: 400 }
      );
    }

    const [bundle, notices, submissionsRes] = await Promise.all([
      loadActiveTimetableBundle(supabase, user.id),
      loadNoticesWithMappings(supabase, user.id),
      supabase.from("submissions").select("*").eq("user_id", user.id),
    ]);

    if (submissionsRes.error) {
      throw new Error(submissionsRes.error.message);
    }

    const plan = buildDailySchedulePlan({
      bundle,
      preferences,
      notices,
      submissions: (submissionsRes.data ?? []) as SubmissionRecord[],
      now: new Date(),
    });

    const rendered = renderDailyEmail(plan);

    return NextResponse.json({
      previewOnly: true,
      recipient,
      subject: `[Test] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      kind: rendered.kind,
      classCount: plan.classes.length,
      submissionCount: plan.submissionsDueToday.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to generate test email.",
      },
      { status: 500 }
    );
  }
}
