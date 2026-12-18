"use client";

import * as React from "react";
import Link from "next/link";
import { Pencil, Plus, Save, Trash2, UserPlus } from "lucide-react";
import {
  extractDynamicBatchOptions,
  filterSessionsForDay,
} from "@/lib/timetable/filter";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
import type { EmailRecipientRecord } from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

export function RecipientsManager({
  activeTimetable,
  initialRecipients,
  todayDayOfWeek,
  migrationMissing = false,
}: {
  activeTimetable: ActiveTimetableBundle | null;
  initialRecipients: EmailRecipientRecord[];
  todayDayOfWeek: number;
  migrationMissing?: boolean;
}) {
  const options = React.useMemo(
    () =>
      activeTimetable
        ? extractDynamicBatchOptions(activeTimetable)
        : { electives: [], commonLabBatches: [], divisions: [] },
    [activeTimetable]
  );

  const [recipients, setRecipients] =
    React.useState<EmailRecipientRecord[]>(initialRecipients);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [elective, setElective] = React.useState("");
  const [electiveLab, setElectiveLab] = React.useState("");
  const [commonLab, setCommonLab] = React.useState("");
  const [division, setDivision] = React.useState("");
  const [includeSubmissions, setIncludeSubmissions] = React.useState(false);
  const [emailEnabled, setEmailEnabled] = React.useState(true);

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const activeElectiveObj = options.electives.find(
    (e) => e.code.toUpperCase() === elective.toUpperCase()
  );
  const availableElectiveLabs = activeElectiveObj?.labBatches ?? [];

  function handleElectiveChange(newCode: string) {
    setElective(newCode);
    const nextGroup = options.electives.find(
      (e) => e.code.toUpperCase() === newCode.toUpperCase()
    );
    if (
      nextGroup &&
      !nextGroup.labBatches.some(
        (b) => b.toUpperCase() === electiveLab.toUpperCase()
      )
    ) {
      setElectiveLab(nextGroup.labBatches[0] ?? "");
    }
    if (!newCode) setElectiveLab("");
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setEmail("");
    setElective("");
    setElectiveLab("");
    setCommonLab("");
    setDivision("");
    setIncludeSubmissions(false);
    setEmailEnabled(true);
  }

  function startEdit(rec: EmailRecipientRecord) {
    setEditingId(rec.id);
    setName(rec.name ?? "");
    setEmail(rec.email);
    setElective(rec.selected_elective_code ?? "");
    setElectiveLab(rec.selected_elective_lab_batch ?? "");
    setCommonLab(rec.selected_common_lab_batch ?? "");
    setDivision(rec.selected_division ?? "");
    setIncludeSubmissions(rec.include_submissions);
    setEmailEnabled(rec.email_enabled);
    setError(null);
    setSuccess(null);
  }

  async function refresh() {
    const res = await fetch("/api/recipients");
    const json = (await res.json()) as { recipients?: EmailRecipientRecord[] };
    if (res.ok && json.recipients) {
      setRecipients(json.recipients);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim() || null,
        email: email.trim(),
        selected_elective_code: elective || null,
        selected_elective_lab_batch: electiveLab || null,
        selected_common_lab_batch: commonLab || null,
        selected_division: division || null,
        include_submissions: includeSubmissions,
        email_enabled: emailEnabled,
      };

      const url = editingId ? `/api/recipients/${editingId}` : "/api/recipients";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save recipient.");
        return;
      }

      await refresh();
      resetForm();
      setSuccess(
        editingId
          ? "Recipient updated."
          : "Recipient added — they will receive their personalized timetable at 7:00 AM IST."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save recipient.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(rec: EmailRecipientRecord) {
    setError(null);
    const res = await fetch(`/api/recipients/${rec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email_enabled: !rec.email_enabled }),
    });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Failed to update recipient.");
      return;
    }
    await refresh();
  }

  async function handleDelete(id: string) {
    setError(null);
    const res = await fetch(`/api/recipients/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Failed to remove recipient.");
      return;
    }
    if (editingId === id) resetForm();
    await refresh();
  }

  if (migrationMissing) {
    return (
      <Alert variant="warning">
        Run <code>supabase/migrations/0002_shared_recipients.sql</code> in your
        Supabase SQL Editor first to enable multi-recipient management.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Shared Recipients
        </h1>
        <p className="text-sm text-muted-foreground">
          Add classmates here using your already-uploaded timetable and room
          notices. Each person receives their own personalized 7:00 AM IST email
          filtered by their elective and lab batches without signing up.
        </p>
      </div>

      {!activeTimetable ? (
        <Alert variant="warning">
          No active timetable found.{" "}
          <Link href="/timetable" className="font-medium underline">
            Upload and save a timetable first
          </Link>{" "}
          so elective and lab batch options can be selected for recipients.
        </Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{editingId ? "Edit Recipient" : "Add Recipient"}</span>
            </CardTitle>
            <CardDescription>
              Gmail MailApp supports up to 100 emails/day on standard Gmail
              accounts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="rec-name">Name (optional)</Label>
                <Input
                  id="rec-name"
                  placeholder="Rohan"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="rec-email">
                  Email Address <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="rec-email"
                  type="email"
                  required
                  spellCheck={false}
                  placeholder="classmate@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="rec-elective">Department Elective</Label>
                <Select
                  id="rec-elective"
                  value={elective}
                  onChange={(e) => handleElectiveChange(e.target.value)}
                  disabled={options.electives.length === 0}
                >
                  <option value="">-- None / Common only --</option>
                  {options.electives.map((el) => (
                    <option key={el.code} value={el.code}>
                      {el.code}
                      {el.name ? ` — ${el.name}` : ""}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="rec-elab">Elective Lab Batch</Label>
                <Select
                  id="rec-elab"
                  value={electiveLab}
                  onChange={(e) => setElectiveLab(e.target.value)}
                  disabled={availableElectiveLabs.length === 0}
                >
                  <option value="">
                    {availableElectiveLabs.length === 0
                      ? "-- Select elective first --"
                      : "-- Select elective lab batch --"}
                  </option>
                  {availableElectiveLabs.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="rec-clab">Common-Subject Lab Batch</Label>
                <Select
                  id="rec-clab"
                  value={commonLab}
                  onChange={(e) => setCommonLab(e.target.value)}
                  disabled={options.commonLabBatches.length === 0}
                >
                  <option value="">-- Select common lab batch --</option>
                  {options.commonLabBatches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </Select>
              </div>

              {options.divisions.length > 0 ? (
                <div>
                  <Label htmlFor="rec-div">Division (optional)</Label>
                  <Select
                    id="rec-div"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                  >
                    <option value="">-- Optional --</option>
                    {options.divisions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSubmissions}
                    onChange={(e) => setIncludeSubmissions(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Include my submissions due today</span>
                </label>

                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Enable daily 7:00 AM email</span>
                </label>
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
                      ? "Update Recipient"
                      : "Add Recipient"}
                  </span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Configured Recipients ({recipients.length})
            </CardTitle>
            <CardDescription>
              Each recipient shares your active timetable and room notices with
              their own batch filter.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {recipients.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No additional recipients added yet. Add a classmate on the left
                to send them their personalized morning schedule too.
              </p>
            ) : (
              recipients.map((rec) => {
                const todayCount = activeTimetable
                  ? filterSessionsForDay(
                      activeTimetable,
                      {
                        selected_elective_code: rec.selected_elective_code,
                        selected_elective_lab_batch:
                          rec.selected_elective_lab_batch,
                        selected_common_lab_batch:
                          rec.selected_common_lab_batch,
                        selected_division: rec.selected_division,
                      },
                      todayDayOfWeek
                    ).length
                  : null;

                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">
                          {rec.name ? `${rec.name} (${rec.email})` : rec.email}
                        </span>
                        <Badge
                          variant={rec.email_enabled ? "success" : "secondary"}
                        >
                          {rec.email_enabled ? "Active" : "Paused"}
                        </Badge>
                        {todayCount !== null ? (
                          <Badge variant="default">
                            {todayCount} classes today
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-xs text-muted-foreground flex flex-wrap gap-3">
                        <span>
                          Elective:{" "}
                          <strong className="text-foreground">
                            {rec.selected_elective_code ?? "None"}
                          </strong>
                        </span>
                        <span>
                          Elective Lab:{" "}
                          <strong className="text-foreground">
                            {rec.selected_elective_lab_batch ?? "None"}
                          </strong>
                        </span>
                        <span>
                          Common Lab:{" "}
                          <strong className="text-foreground">
                            {rec.selected_common_lab_batch ?? "None"}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleToggleEnabled(rec)}
                      >
                        {rec.email_enabled ? "Pause" : "Enable"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${rec.email}`}
                        onClick={() => startEdit(rec)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${rec.email}`}
                        onClick={() => handleDelete(rec.id)}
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
      </div>
    </div>
  );
}
