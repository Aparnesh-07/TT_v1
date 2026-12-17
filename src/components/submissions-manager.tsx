"use client";

import * as React from "react";
import { Pencil, Plus, Save, Trash2 } from "lucide-react";
import type {
  ClassSessionRecord,
  SubjectRecord,
  SubmissionRecord,
  SubmissionStatus,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

const DAY_NAMES: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

const STATUS_BADGE: Record<
  SubmissionStatus,
  { label: string; variant: "warning" | "default" | "success" }
> = {
  pending: { label: "Pending", variant: "warning" },
  in_progress: { label: "In Progress", variant: "default" },
  completed: { label: "Completed", variant: "success" },
};

export function SubmissionsManager({
  initialSubmissions,
  subjects,
  sessions,
  todayDateIso,
}: {
  initialSubmissions: SubmissionRecord[];
  subjects: SubjectRecord[];
  sessions: ClassSessionRecord[];
  todayDateIso: string;
}) {
  const [submissions, setSubmissions] =
    React.useState<SubmissionRecord[]>(initialSubmissions);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [classSessionId, setClassSessionId] = React.useState("");
  const [subjectLabel, setSubjectLabel] = React.useState("");
  const [deadlineDate, setDeadlineDate] = React.useState(todayDateIso);
  const [deadlineTime, setDeadlineTime] = React.useState("");
  const [status, setStatus] = React.useState<SubmissionStatus>("pending");
  const [notes, setNotes] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setSubjectId("");
    setClassSessionId("");
    setSubjectLabel("");
    setDeadlineDate(todayDateIso);
    setDeadlineTime("");
    setStatus("pending");
    setNotes("");
  }

  function startEdit(item: SubmissionRecord) {
    setEditingId(item.id);
    setTitle(item.title);
    setSubjectId(item.subject_id ?? "");
    setClassSessionId(item.class_session_id ?? "");
    setSubjectLabel(item.subject_label);
    setDeadlineDate(item.deadline_date);
    setDeadlineTime(item.deadline_time ? item.deadline_time.slice(0, 5) : "");
    setStatus(item.status);
    setNotes(item.notes ?? "");
    setError(null);
    setSuccess(null);
  }

  async function refresh() {
    const res = await fetch("/api/submissions");
    const json = (await res.json()) as { submissions?: SubmissionRecord[] };
    if (res.ok && json.submissions) {
      setSubmissions(json.submissions);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const payload = {
        title: title.trim(),
        subject_id: subjectId || null,
        class_session_id: classSessionId || null,
        subject_label: subjectLabel.trim(),
        deadline_date: deadlineDate,
        deadline_time: deadlineTime || null,
        status,
        notes: notes.trim() || null,
      };

      const url = editingId
        ? `/api/submissions/${editingId}`
        : "/api/submissions";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save submission.");
        return;
      }

      await refresh();
      resetForm();
      setSuccess(editingId ? "Submission updated." : "Submission added.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save submission."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(id: string, nextStatus: SubmissionStatus) {
    setError(null);
    const res = await fetch(`/api/submissions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Failed to update status.");
      return;
    }
    await refresh();
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await fetch(`/api/submissions/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Failed to delete submission.");
      return;
    }
    if (editingId === id) resetForm();
    await refresh();
  }

  const availableSessions = subjectId
    ? sessions.filter((s) => s.subject_id === subjectId)
    : sessions;

  const upcoming = submissions.filter((s) => s.status !== "completed");
  const completed = submissions.filter((s) => s.status === "completed");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Submissions</h1>
        <p className="text-sm text-muted-foreground">
          Track assignments and lab deadlines. Uncompleted submissions due on
          the current day are automatically included in your 7:00 AM email.
        </p>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>
              {editingId ? "Edit Submission" : "Add Submission"}
            </CardTitle>
            <CardDescription>
              Associate with an active timetable subject or enter one manually.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="sub-title">
                  Submission Title <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="sub-title"
                  required
                  placeholder="Practical 1 – Data Communication"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              {subjects.length > 0 ? (
                <div>
                  <Label htmlFor="sub-subject-select">
                    Timetable Subject (optional)
                  </Label>
                  <Select
                    id="sub-subject-select"
                    value={subjectId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSubjectId(id);
                      setClassSessionId("");
                      const found = subjects.find((s) => s.id === id);
                      if (found) {
                        setSubjectLabel(
                          found.full_name
                            ? `${found.abbreviation} — ${found.full_name}`
                            : found.abbreviation
                        );
                      }
                    }}
                  >
                    <option value="">-- Custom / None --</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.abbreviation}
                        {sub.full_name ? ` — ${sub.full_name}` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <div>
                <Label htmlFor="sub-subject-label">
                  Subject Name / Code <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="sub-subject-label"
                  required
                  placeholder="Data Communication"
                  value={subjectLabel}
                  onChange={(e) => setSubjectLabel(e.target.value)}
                />
              </div>

              {availableSessions.length > 0 ? (
                <div>
                  <Label htmlFor="sub-session">
                    Associated Class / Lab (optional)
                  </Label>
                  <Select
                    id="sub-session"
                    value={classSessionId}
                    onChange={(e) => setClassSessionId(e.target.value)}
                  >
                    <option value="">-- None --</option>
                    {availableSessions.map((sess) => {
                      const sub = subjects.find((s) => s.id === sess.subject_id);
                      return (
                        <option key={sess.id} value={sess.id}>
                          {DAY_NAMES[sess.day_of_week]} {sess.start_time.slice(0, 5)} ·{" "}
                          {sub?.abbreviation ?? "Class"} ({sess.class_type})
                        </option>
                      );
                    })}
                  </Select>
                </div>
              ) : null}

              <div className="grid gap-3 grid-cols-2">
                <div>
                  <Label htmlFor="sub-date">
                    Deadline Date <span aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="sub-date"
                    type="date"
                    required
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="sub-time">Time (optional)</Label>
                  <Input
                    id="sub-time"
                    type="time"
                    value={deadlineTime}
                    onChange={(e) => setDeadlineTime(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="sub-status">Status</Label>
                <Select
                  id="sub-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as SubmissionStatus)
                  }
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </Select>
              </div>

              <div>
                <Label htmlFor="sub-notes">Notes (optional)</Label>
                <Textarea
                  id="sub-notes"
                  rows={2}
                  placeholder="Submit PDF on LMS before lab"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="flex gap-2">
                {editingId ? (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={resetForm}
                  >
                    Cancel
                  </Button>
                ) : null}
                <Button type="submit" className="flex-1" disabled={saving}>
                  {editingId ? (
                    <Save className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {saving
                      ? "Saving..."
                      : editingId
                      ? "Update"
                      : "Add Submission"}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <SubmissionListCard
            title={`Upcoming & Active (${upcoming.length})`}
            emptyText="No pending or in-progress submissions."
            items={upcoming}
            todayDateIso={todayDateIso}
            onEdit={startEdit}
            onStatusChange={handleStatusChange}
            onDelete={handleDelete}
          />

          {completed.length > 0 ? (
            <SubmissionListCard
              title={`Completed (${completed.length})`}
              emptyText=""
              items={completed}
              todayDateIso={todayDateIso}
              onEdit={startEdit}
              onStatusChange={handleStatusChange}
              onDelete={handleDelete}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SubmissionListCard({
  title,
  emptyText,
  items,
  todayDateIso,
  onEdit,
  onStatusChange,
  onDelete,
}: {
  title: string;
  emptyText: string;
  items: SubmissionRecord[];
  todayDateIso: string;
  onEdit: (item: SubmissionRecord) => void;
  onStatusChange: (id: string, status: SubmissionStatus) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          items.map((item) => {
            const badge = STATUS_BADGE[item.status];
            const isDueToday = item.deadline_date === todayDateIso;
            const isOverdue =
              item.deadline_date < todayDateIso && item.status !== "completed";

            return (
              <div
                key={item.id}
                className="rounded-xl border border-border p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-sm">{item.title}</h3>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                    {isDueToday ? (
                      <Badge variant="warning">Due Today</Badge>
                    ) : null}
                    {isOverdue ? (
                      <Badge variant="destructive">Overdue</Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {item.subject_label} · Deadline: {item.deadline_date}
                    {item.deadline_time
                      ? ` at ${item.deadline_time.slice(0, 5)}`
                      : ""}
                  </p>
                  {item.notes ? (
                    <p className="text-xs text-foreground/80">{item.notes}</p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Select
                    aria-label={`Status for ${item.title}`}
                    value={item.status}
                    onChange={(e) =>
                      onStatusChange(
                        item.id,
                        e.target.value as SubmissionStatus
                      )
                    }
                    className="min-h-9 py-1 text-xs w-32"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => onEdit(item)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => onDelete(item.id)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
