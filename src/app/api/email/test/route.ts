import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { ensureStudentPreferences } from "@/lib/auth";
import { loadActiveTimetableBundle } from "@/lib/timetable/persistence";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import { sendEmailWithResend } from "@/lib/email/resend";
import type { SubmissionRecord } from "@/types/database";

export async function POST() {
  try {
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
    const admin = createAdminClient();

    try {
      const { messageId } = await sendEmailWithResend({
        to: recipient,
        subject: `[Test] ${rendered.subject}`,
        html: rendered.html,
        text: rendered.text,
      });

      await admin.from("email_delivery_logs").insert({
        user_id: user.id,
        scheduled_date: plan.dateIso,
        scheduled_time: preferences.delivery_time,
        delivery_type: "test",
        recipient,
        status: rendered.kind === "no_classes" ? "no_classes" : "sent",
        provider_message_id: messageId,
        payload_summary: {
          classCount: plan.classes.length,
          submissionCount: plan.submissionsDueToday.length,
          subject: rendered.subject,
        },
      });

      return NextResponse.json({
        sent: true,
        recipient,
        messageId,
        subject: rendered.subject,
        classCount: plan.classes.length,
      });
    } catch (sendErr) {
      const errMsg =
        sendErr instanceof Error ? sendErr.message : "Resend delivery failed.";

      await admin.from("email_delivery_logs").insert({
        user_id: user.id,
        scheduled_date: plan.dateIso,
        scheduled_time: preferences.delivery_time,
        delivery_type: "test",
        recipient,
        status: "failed",
        error_message: errMsg,
      });

      return NextResponse.json({ error: errMsg }, { status: 500 });
    }
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to send test email.",
      },
      { status: 500 }
    );
  }
}
