"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarCheck,
  Clock,
  DoorOpen,
  Eye,
  Mail,
  SlidersHorizontal,
} from "lucide-react";
import type { DailySchedulePlan } from "@/lib/email/daily-schedule";
import type {
  EmailDeliveryLogRecord,
  StudentPreferencesRecord,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

interface EmailPreviewState {
  recipient: string;
  subject: string;
  html: string;
  text: string;
  classCount: number;
}

export function DashboardClient({
  preferences,
  timetableTitle,
  totalSavedSessions,
  nextScheduledLabel,
  plan,
  recentLogs,
}: {
  preferences: StudentPreferencesRecord;
  timetableTitle: string | null;
  totalSavedSessions: number;
  nextScheduledLabel: string;
  plan: DailySchedulePlan;
  recentLogs: EmailDeliveryLogRecord[];
}) {
  const [loadingPreview, setLoadingPreview] = React.useState(false);
  const [preview, setPreview] = React.useState<EmailPreviewState | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  async function handlePreviewEmail() {
    setLoadingPreview(true);
    setPreviewError(null);

    try {
      const res = await fetch("/api/email/test", { method: "POST" });
      const json = (await res.json()) as {
        error?: string;
        recipient?: string;
        subject?: string;
        html?: string;
        text?: string;
        classCount?: number;
      };

      if (!res.ok || !json.html) {
        setPreviewError(json.error ?? "Failed to generate email preview.");
        return;
      }

      setPreview({
        recipient: json.recipient ?? "",
        subject: json.subject ?? "",
        html: json.html,
        text: json.text ?? "",
        classCount: json.classCount ?? 0,
      });
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Failed to generate email preview."
      );
    } finally {
      setLoadingPreview(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {plan.formattedDate} · {plan.timezone}
          </p>
        </div>

        <Button onClick={handlePreviewEmail} disabled={loadingPreview}>
          <Eye className="h-4 w-4" aria-hidden="true" />
          <span>
            {loadingPreview ? "Generating preview..." : "Preview Today's Email"}
          </span>
        </Button>
      </div>

      {previewError ? <Alert variant="error">{previewError}</Alert> : null}

      {preview ? (
        <Card className="border-primary/40">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Rendered Email Preview
                </CardTitle>
                <CardDescription>
                  To: <strong>{preview.recipient}</strong> · Subject:{" "}
                  <strong>{preview.subject}</strong>
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPreview(null)}
              >
                Close Preview
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <Alert variant="info">
              To send a live test email directly from your Gmail account, run{" "}
              <code>sendTestEmail()</code> in your{" "}
              <strong>Google Apps Script</strong> project.
            </Alert>
            <iframe
              srcDoc={preview.html}
              title="Rendered morning timetable email preview"
              sandbox=""
              className="h-[420px] w-full rounded-lg border border-border bg-white"
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Key Status Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Active Elective &amp; Batches</span>
            </CardDescription>
            <CardTitle className="text-base">
              {preferences.selected_elective_code ?? "No elective selected"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <div>
              Elective Lab:{" "}
              <strong className="text-foreground">
                {preferences.selected_elective_lab_batch ?? "Not set"}
              </strong>
            </div>
            <div>
              Common Lab:{" "}
              <strong className="text-foreground">
                {preferences.selected_common_lab_batch ?? "Not set"}
              </strong>
            </div>
            <Link
              href="/preferences"
              className="inline-block text-primary font-medium hover:underline pt-1"
            >
              Change batches &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Next Scheduled Email</span>
            </CardDescription>
            <CardTitle className="text-base">{nextScheduledLabel}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <div>
              Recipient:{" "}
              <strong className="text-foreground">
                {preferences.delivery_email || "Not set"}
              </strong>
            </div>
            <div>
              Status:{" "}
              {preferences.email_enabled ? (
                <Badge variant="success">Enabled</Badge>
              ) : (
                <Badge variant="warning">Paused</Badge>
              )}
            </div>
            <Link
              href="/settings"
              className="inline-block text-primary font-medium hover:underline pt-1"
            >
              Delivery settings &rarr;
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Timetable &amp; Room Status</span>
            </CardDescription>
            <CardTitle className="text-base">
              {timetableTitle ?? "No active timetable"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <div>
              Classes today:{" "}
              <strong className="text-foreground">{plan.classes.length}</strong>{" "}
              (of {totalSavedSessions} total saved)
            </div>
            <div className="flex items-center gap-1">
              <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Active room notices today:{" "}
                <strong className="text-foreground">
                  {plan.activeNoticesCount}
                </strong>
              </span>
            </div>
            <Link
              href="/timetable"
              className="inline-block text-primary font-medium hover:underline pt-1"
            >
              Manage timetable &rarr;
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Today's Personalized Preview */}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Today&apos;s Personalized Timetable</CardTitle>
                <CardDescription>
                  {plan.isWeekend
                    ? "Weekend — scheduled morning email delivery is skipped."
                    : `Filtered for ${plan.weekdayName} (${plan.dateIso})`}
                </CardDescription>
              </div>
              <Badge variant="default">
                {plan.classes.length}{" "}
                {plan.classes.length === 1 ? "Class" : "Classes"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {!plan.hasActiveTimetable ? (
              <Alert variant="info">
                Upload your college timetable in{" "}
                <Link href="/timetable" className="font-medium underline">
                  Timetable Management
                </Link>{" "}
                to see your daily schedule here.
              </Alert>
            ) : plan.classes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No classes scheduled for you today.
                {!plan.isWeekend
                  ? ' Automated email will send "No Classes Today".'
                  : ""}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {plan.classes.map((item) => (
                  <li
                    key={item.sessionId}
                    className="rounded-xl border border-border p-3.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">
                          {item.startTime} – {item.endTime}
                        </span>
                        <Badge
                          variant={
                            item.classType === "practical"
                              ? "practical"
                              : "lecture"
                          }
                        >
                          {item.classType}
                        </Badge>
                      </div>
                      <div className="font-semibold text-base mt-0.5">
                        {item.subjectAbbreviation}
                      </div>
                    </div>

                    <div className="text-xs sm:text-right space-y-0.5">
                      <div>
                        Room:{" "}
                        <strong className="text-foreground">
                          {item.classroom.displayRoom ?? "TBA"}
                        </strong>
                        {item.classroom.isShifted &&
                        item.classroom.originalRoom ? (
                          <Badge variant="warning" className="ml-1.5">
                            Shifted from {item.classroom.originalRoom}
                          </Badge>
                        ) : null}
                      </div>
                      {item.professorInitials ? (
                        <div className="text-muted-foreground">
                          Professor: {item.professorInitials}
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {plan.submissionsDueToday.length > 0 ? (
              <div className="border-t border-border pt-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Today&apos;s Submissions ({plan.submissionsDueToday.length})
                </h3>
                <ul className="space-y-2">
                  {plan.submissionsDueToday.map((sub) => (
                    <li
                      key={sub.id}
                      className="rounded-lg border border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30 px-3 py-2 text-sm"
                    >
                      <div className="font-medium">
                        {sub.title} – {sub.subjectLabel}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Deadline: Today
                        {sub.deadlineTime ? ` (${sub.deadlineTime})` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Recent Email Delivery Logs */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>Recent Delivery Logs</span>
            </CardTitle>
            <CardDescription>
              Latest scheduled and test email dispatches from Google Apps
              Script.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recentLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No emails sent yet. Run <code>sendTestEmail()</code> in your
                Google Apps Script project to verify Gmail delivery.
              </p>
            ) : (
              <ul className="divide-y divide-border text-xs">
                {recentLogs.map((log) => (
                  <li key={log.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {log.scheduled_date} ({log.delivery_type})
                      </span>
                      <Badge
                        variant={
                          log.status === "sent" || log.status === "no_classes"
                            ? "success"
                            : log.status === "failed"
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {log.status}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground truncate">
                      To: {log.recipient}
                    </div>
                    {log.error_message ? (
                      <div className="text-destructive">
                        {log.error_message}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
