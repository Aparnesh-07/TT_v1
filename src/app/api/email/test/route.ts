import { NextResponse, type NextRequest } from "next/server";
import { verifyScriptSecret } from "@/lib/auth/script-secret";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ensureStudentPreferences } from "@/lib/auth";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import type {
  EmailRecipientRecord,
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

/**
 * Supports two secure flows:
 * 1. Google Apps Script (`Authorization: Bearer CRON_SECRET`): logs `test` delivery row(s)
 *    and returns `{ deliveries: [...] }` so Apps Script sends via Gmail `MailApp`.
 *    Pass `?allRecipients=true` to include all enabled rows in `email_recipients`.
 * 2. Authenticated browser user (Dashboard): generates a live HTML/text email preview.
 */
export async function POST(request: NextRequest) {
  try {
    const isScriptCaller = verifyScriptSecret(request);
    const admin = createAdminClient();

    if (isScriptCaller) {
      const includeAllRecipients =
        request.nextUrl.searchParams.get("allRecipients") === "true";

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
        const [bundle, notices, submissionsRes, recipientsRes] =
          await Promise.all([
            loadActiveTimetableBundle(admin, preferences.user_id),
            loadNoticesWithMappings(admin, preferences.user_id),
            admin
              .from("submissions")
              .select("*")
              .eq("user_id", preferences.user_id),
            includeAllRecipients
              ? admin
                  .from("email_recipients")
                  .select("*")
                  .eq("user_id", preferences.user_id)
                  .eq("email_enabled", true)
                  .order("created_at", { ascending: true })
              : Promise.resolve({ data: [], error: null }),
          ]);

        if (submissionsRes.error) {
          throw new Error(submissionsRes.error.message);
        }
        if (recipientsRes.error) {
          throw new Error(recipientsRes.error.message);
        }

        const submissions = (submissionsRes.data ?? []) as SubmissionRecord[];
        const seenEmails = new Set<string>();

        const targets: Array<{
          recipientEmail: string;
          recipientId: string | null;
          recipientName: string | null;
          targetPrefs: StudentPreferencesRecord;
          includeSubmissions: boolean;
        }> = [];

        const ownerEmail = preferences.delivery_email?.trim();
        if (ownerEmail) {
          seenEmails.add(ownerEmail.toLowerCase());
          targets.push({
            recipientEmail: ownerEmail,
            recipientId: null,
            recipientName: null,
            targetPrefs: preferences,
            includeSubmissions: true,
          });
        }

        for (const r of (recipientsRes.data ?? []) as EmailRecipientRecord[]) {
          const email = r.email?.trim();
          if (!email) continue;
          const lower = email.toLowerCase();
          if (seenEmails.has(lower)) continue;
          seenEmails.add(lower);
          targets.push({
            recipientEmail: email,
            recipientId: r.id,
            recipientName: r.name,
            targetPrefs: {
              ...preferences,
              delivery_email: email,
              selected_elective_code: r.selected_elective_code,
              selected_elective_lab_batch: r.selected_elective_lab_batch,
              selected_common_lab_batch: r.selected_common_lab_batch,
              selected_division: r.selected_division,
            },
            includeSubmissions: r.include_submissions,
          });
        }

        for (const target of targets) {
          const plan = buildDailySchedulePlan({
            bundle,
            preferences: target.targetPrefs,
            notices,
            submissions: target.includeSubmissions ? submissions : [],
            recipientName: target.recipientName,
            now,
          });

          const rendered = renderDailyEmail(plan);
          const testSubject = `[Test] ${rendered.subject}`;

          const { data: logRow, error: logErr } = await admin
            .from("email_delivery_logs")
            .insert({
              user_id: preferences.user_id,
              recipient_id: target.recipientId,
              scheduled_date: plan.dateIso,
              scheduled_time: preferences.delivery_time,
              delivery_type: "test",
              recipient: target.recipientEmail,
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
            throw new Error(
              logErr?.message ?? "Failed to create test log row."
            );
          }

          deliveries.push({
            logId: logRow.id as string,
            userId: preferences.user_id,
            recipientId: target.recipientId,
            recipient: target.recipientEmail,
            subject: testSubject,
            html: rendered.html,
            text: rendered.text,
            kind: rendered.kind,
            dateIso: plan.dateIso,
            classCount: plan.classes.length,
            submissionCount: plan.submissionsDueToday.length,
          });
        }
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
