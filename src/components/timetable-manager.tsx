"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Merge,
  Plus,
  Save,
  Split,
  Trash2,
} from "lucide-react";
import type {
  ExtractedElectiveGroup,
  ExtractedSession,
  TimetableExtractionResult,
} from "@/lib/ai/schemas";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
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

const DAY_LABELS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

function parseCsvTags(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function bundleToDraft(bundle: ActiveTimetableBundle): TimetableExtractionResult {
  const groupById = new Map(bundle.electiveGroups.map((g) => [g.id, g]));
  const subjectById = new Map(bundle.subjects.map((s) => [s.id, s]));

  return {
    title: bundle.timetable.title,
    department: bundle.timetable.department,
    branch: bundle.timetable.branch,
    academic_term: bundle.timetable.academic_term,
    academic_year: bundle.timetable.academic_year,
    elective_groups: bundle.electiveGroups.map((g) => ({
      code: g.code,
      name: g.name,
      lab_batches: bundle.batches
        .filter(
          (b) => b.batch_type === "elective_lab" && b.elective_group_id === g.id
        )
        .map((b) => b.batch_code),
    })),
    common_lab_batches: bundle.batches
      .filter((b) => b.batch_type === "common_lab")
      .map((b) => b.batch_code),
    divisions: bundle.batches
      .filter((b) => b.batch_type === "division")
      .map((b) => b.batch_code),
    subjects: bundle.subjects.map((sub) => ({
      abbreviation: sub.abbreviation,
      full_name: sub.full_name,
      subject_type: sub.subject_type,
      elective_group_code: sub.elective_group_id
        ? groupById.get(sub.elective_group_id)?.code ?? null
        : null,
      professor_initials: sub.professor_initials,
    })),
    sessions: bundle.sessions.map((s) => {
      const sub = subjectById.get(s.subject_id);
      const grp = s.elective_group_id
        ? groupById.get(s.elective_group_id)
        : null;
      return {
        day_of_week: s.day_of_week,
        start_time: s.start_time.slice(0, 5),
        end_time: s.end_time.slice(0, 5),
        subject_abbreviation: sub?.abbreviation ?? "SUB",
        subject_full_name: sub?.full_name ?? null,
        class_type: s.class_type,
        original_room: s.original_room,
        professor_initials: s.professor_initials ?? sub?.professor_initials ?? null,
        elective_group_code: grp?.code ?? null,
        applicable_batches: s.applicable_batches ?? [],
        applicable_elective_lab_batches: s.applicable_elective_lab_batches ?? [],
        applicable_common_lab_batches: s.applicable_common_lab_batches ?? [],
        is_common_to_all: s.is_common_to_all,
        notes: s.notes,
        confidence: "high",
        uncertainty_reason: null,
      };
    }),
    extraction_warnings: [],
  };
}

export function TimetableManager({
  initialActive,
  initialPreviewUrl,
}: {
  initialActive: ActiveTimetableBundle | null;
  initialPreviewUrl: string | null;
}) {
  const [active, setActive] = React.useState<ActiveTimetableBundle | null>(
    initialActive
  );
  const [draft, setDraft] = React.useState<TimetableExtractionResult | null>(
    null
  );
  const [sourceFilePath, setSourceFilePath] = React.useState<string | null>(
    initialActive?.timetable.source_file_path ?? null
  );
  const [sourceFileType, setSourceFileType] = React.useState<string | null>(
    initialActive?.timetable.source_file_type ?? null
  );
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(
    initialPreviewUrl
  );

  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  // Quick bulk time-slot remap state for fixing shifted columns in preview
  const [remapDay, setRemapDay] = React.useState<number>(0); // 0 = all days
  const [remapFromStart, setRemapFromStart] = React.useState("13:30");
  const [remapFromEnd, setRemapFromEnd] = React.useState("15:20");
  const [remapToStart, setRemapToStart] = React.useState("12:35");
  const [remapToEnd, setRemapToEnd] = React.useState("14:25");

  function handleBulkTimeRemap() {
    if (!draft) return;
    if (!remapFromStart || !remapFromEnd || !remapToStart || !remapToEnd) return;
    if (remapToEnd <= remapToStart) {
      setError("Target end time must be after target start time.");
      return;
    }
    let changed = 0;
    const updated = draft.sessions.map((s) => {
      const dayMatches = remapDay === 0 || s.day_of_week === remapDay;
      if (
        dayMatches &&
        s.start_time === remapFromStart &&
        s.end_time === remapFromEnd
      ) {
        changed++;
        return {
          ...s,
          start_time: remapToStart,
          end_time: remapToEnd,
        };
      }
      return s;
    });
    if (changed === 0) {
      setError("No sessions matched that day and source time range.");
      return;
    }
    setError(null);
    setDraft({ ...draft, sessions: updated });
    setSuccess(`Updated timing on ${changed} matching session(s).`);
  }

  async function handleExtract(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select a PNG, JPG, WebP, or PDF timetable file.");
      return;
    }

    setError(null);
    setSuccess(null);
    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/timetable/extract", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        error?: string;
        sourceFilePath?: string;
        sourceFileType?: string;
        previewUrl?: string | null;
        extraction?: TimetableExtractionResult;
      };

      if (!res.ok || !json.extraction) {
        setError(json.error ?? "Extraction failed.");
        return;
      }

      setDraft(json.extraction);
      setSourceFilePath(json.sourceFilePath ?? null);
      setSourceFileType(json.sourceFileType ?? null);
      setPreviewUrl(json.previewUrl ?? null);
      setSuccess(
        `Extracted ${json.extraction.sessions.length} class sessions. Review and edit before saving.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unexpected error during extraction."
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handleSaveConfirmed() {
    if (!draft) return;
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      // Ensure elective_groups and common_lab_batches reflect any edited sessions
      const groupMap = new Map<string, ExtractedElectiveGroup>();
      for (const g of draft.elective_groups) {
        if (!g.code.trim()) continue;
        groupMap.set(g.code.trim().toUpperCase(), {
          code: g.code.trim(),
          name: g.name ?? null,
          lab_batches: Array.from(new Set(g.lab_batches.map((b) => b.trim()).filter(Boolean))),
        });
      }
      const commonLabs = new Set(
        draft.common_lab_batches.map((b) => b.trim()).filter(Boolean)
      );

      for (const s of draft.sessions) {
        if (s.elective_group_code?.trim()) {
          const key = s.elective_group_code.trim().toUpperCase();
          const grp = groupMap.get(key) ?? {
            code: s.elective_group_code.trim(),
            name: null,
            lab_batches: [],
          };
          const batchSet = new Set(grp.lab_batches);
          for (const b of s.applicable_elective_lab_batches) {
            if (b.trim()) batchSet.add(b.trim());
          }
          grp.lab_batches = Array.from(batchSet);
          groupMap.set(key, grp);
        }
        for (const b of s.applicable_common_lab_batches) {
          if (b.trim()) commonLabs.add(b.trim());
        }
      }

      const payload: TimetableExtractionResult = {
        ...draft,
        elective_groups: Array.from(groupMap.values()),
        common_lab_batches: Array.from(commonLabs),
      };

      const res = await fetch("/api/timetable/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extraction: payload,
          sourceFilePath,
          sourceFileType,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save timetable.");
        return;
      }

      const activeRes = await fetch("/api/timetable/active");
      const activeJson = (await activeRes.json()) as {
        activeTimetable: ActiveTimetableBundle | null;
      };
      setActive(activeJson.activeTimetable);
      setDraft(null);
      setSuccess("Timetable confirmed and saved as your active schedule.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save timetable.");
    } finally {
      setSaving(false);
    }
  }

  function updateSession(index: number, patch: Partial<ExtractedSession>) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = [...prev.sessions];
      next[index] = { ...next[index], ...patch };
      return { ...prev, sessions: next };
    });
  }

  function addBlankSession() {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessions: [
          ...prev.sessions,
          {
            day_of_week: 1,
            start_time: "09:00",
            end_time: "10:00",
            subject_abbreviation: "NEW",
            subject_full_name: null,
            class_type: "lecture",
            original_room: "",
            professor_initials: "",
            elective_group_code: null,
            applicable_batches: [],
            applicable_elective_lab_batches: [],
            applicable_common_lab_batches: [],
            is_common_to_all: true,
            notes: null,
            confidence: "high",
            uncertainty_reason: null,
          },
        ],
      };
    });
  }

  function splitSession(index: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const source = prev.sessions[index];
      const copy: ExtractedSession = {
        ...source,
        applicable_batches: [...source.applicable_batches],
        applicable_elective_lab_batches: [...source.applicable_elective_lab_batches],
        applicable_common_lab_batches: [...source.applicable_common_lab_batches],
        confidence: "medium",
        uncertainty_reason: "Split from multi-batch cell — verify batch & room.",
      };
      const next = [...prev.sessions];
      next.splice(index + 1, 0, copy);
      return { ...prev, sessions: next };
    });
  }

  function mergeWithNext(index: number) {
    setDraft((prev) => {
      if (!prev || index >= prev.sessions.length - 1) return prev;
      const current = prev.sessions[index];
      const following = prev.sessions[index + 1];
      if (current.day_of_week !== following.day_of_week) {
        setError("Can only merge sessions on the same weekday.");
        return prev;
      }
      const merged: ExtractedSession = {
        ...current,
        start_time:
          current.start_time < following.start_time
            ? current.start_time
            : following.start_time,
        end_time:
          current.end_time > following.end_time
            ? current.end_time
            : following.end_time,
        confidence: "high",
        uncertainty_reason: null,
      };
      const next = [...prev.sessions];
      next.splice(index, 2, merged);
      return { ...prev, sessions: next };
    });
  }

  function deleteSession(index: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sessions: prev.sessions.filter((_, idx) => idx !== index),
      };
    });
  }

  const uncertainCount =
    draft?.sessions.filter((s) => s.confidence !== "high" || s.uncertainty_reason)
      .length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Timetable Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Upload your college timetable (PNG, JPG, WebP, or PDF), inspect AI
            extraction, fix any errors, and save.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {active && !draft ? (
            <Button
              variant="outline"
              onClick={() => {
                setDraft(bundleToDraft(active));
                setSourceFilePath(active.timetable.source_file_path);
                setSourceFileType(active.timetable.source_file_type);
              }}
            >
              Edit Active Timetable
            </Button>
          ) : null}
          {!draft ? (
            <Button
              variant="secondary"
              onClick={() =>
                setDraft({
                  title: "New Timetable",
                  department: null,
                  branch: null,
                  academic_term: null,
                  academic_year: null,
                  elective_groups: [],
                  common_lab_batches: [],
                  divisions: [],
                  subjects: [],
                  sessions: [
                    {
                      day_of_week: 1,
                      start_time: "09:00",
                      end_time: "10:00",
                      subject_abbreviation: "CS101",
                      subject_full_name: null,
                      class_type: "lecture",
                      original_room: "",
                      professor_initials: "",
                      elective_group_code: null,
                      applicable_batches: [],
                      applicable_elective_lab_batches: [],
                      applicable_common_lab_batches: [],
                      is_common_to_all: true,
                      notes: null,
                      confidence: "high",
                      uncertainty_reason: null,
                    },
                  ],
                  extraction_warnings: [],
                })
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Manually</span>
            </Button>
          ) : null}
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      {/* Upload Form */}
      <Card>
        <CardHeader>
          <CardTitle>Upload Timetable Document</CardTitle>
          <CardDescription>
            Supports PNG, JPG/JPEG, WebP, and PDF (up to 10 MB). Nothing is saved
            until you confirm the editable preview.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleExtract}
            className="flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Label htmlFor="timetable-file">Timetable file</Label>
              <Input
                id="timetable-file"
                name="file"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="pt-2.5"
              />
            </div>
            <Button type="submit" disabled={extracting || !selectedFile}>
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>
                {extracting ? "Extracting with AI..." : "Upload & Extract"}
              </span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Editable Preview Workspace */}
      {draft ? (
        <div className="space-y-6">
          <Alert variant={uncertainCount > 0 ? "warning" : "info"}>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-medium">
                Editable Preview ({draft.sessions.length} sessions)
                {uncertainCount > 0
                  ? ` · ${uncertainCount} uncertain item(s) highlighted`
                  : " · Ready to review"}
              </span>
              <div className="flex gap-2 pt-2 sm:pt-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDraft(null)}
                >
                  Discard Draft
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveConfirmed}
                  disabled={saving || draft.sessions.length === 0}
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? "Saving..." : "Confirm & Save Timetable"}</span>
                </Button>
              </div>
            </div>
          </Alert>

          {draft.extraction_warnings.length > 0 ? (
            <Alert variant="warning">
              <p className="font-medium mb-1">Extraction warnings:</p>
              <ul className="list-disc pl-5 space-y-0.5 text-xs">
                {draft.extraction_warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          <div
            className={
              previewUrl
                ? "grid gap-6 xl:grid-cols-[380px_1fr]"
                : "space-y-6"
            }
          >
            {previewUrl ? (
              <Card className="h-fit xl:sticky xl:top-20">
                <CardHeader>
                  <CardTitle className="text-base">Original Document</CardTitle>
                </CardHeader>
                <CardContent>
                  {sourceFileType === "application/pdf" ? (
                    <iframe
                      src={previewUrl}
                      title="Uploaded timetable PDF"
                      className="h-[460px] w-full rounded-lg border border-border"
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={previewUrl}
                      alt="Uploaded timetable preview"
                      className="max-h-[460px] w-full rounded-lg border border-border object-contain bg-muted/40"
                    />
                  )}
                </CardContent>
              </Card>
            ) : null}

            <div className="space-y-6">
              {/* Metadata Card */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Timetable Metadata &amp; Batches</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <Label htmlFor="tt-title">Title</Label>
                      <Input
                        id="tt-title"
                        value={draft.title}
                        onChange={(e) =>
                          setDraft({ ...draft, title: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="tt-dept">Department</Label>
                      <Input
                        id="tt-dept"
                        value={draft.department ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            department: e.target.value || null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="tt-branch">Branch</Label>
                      <Input
                        id="tt-branch"
                        value={draft.branch ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            branch: e.target.value || null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="tt-term">Academic Term</Label>
                      <Input
                        id="tt-term"
                        value={draft.academic_term ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            academic_term: e.target.value || null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="tt-year">Academic Year</Label>
                      <Input
                        id="tt-year"
                        value={draft.academic_year ?? ""}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            academic_year: e.target.value || null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <Label htmlFor="tt-common-labs">
                        Common Lab Batches (comma-separated)
                      </Label>
                      <Input
                        id="tt-common-labs"
                        placeholder="A1, A2, A3"
                        value={draft.common_lab_batches.join(", ")}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            common_lab_batches: parseCsvTags(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Elective Groups Editor */}
                  <div className="space-y-2 border-t border-border pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        Elective Groups ({draft.elective_groups.length})
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            elective_groups: [
                              ...draft.elective_groups,
                              { code: "", name: null, lab_batches: [] },
                            ],
                          })
                        }
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Elective Group</span>
                      </Button>
                    </div>

                    {draft.elective_groups.map((grp, gIdx) => (
                      <div
                        key={gIdx}
                        className="grid gap-2 sm:grid-cols-[120px_1fr_1fr_auto] items-end rounded-lg border border-border p-3 bg-muted/30"
                      >
                        <div>
                          <Label htmlFor={`eg-code-${gIdx}`}>Code</Label>
                          <Input
                            id={`eg-code-${gIdx}`}
                            placeholder="DL"
                            value={grp.code}
                            onChange={(e) => {
                              const next = [...draft.elective_groups];
                              next[gIdx] = { ...grp, code: e.target.value };
                              setDraft({ ...draft, elective_groups: next });
                            }}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`eg-name-${gIdx}`}>Full Name</Label>
                          <Input
                            id={`eg-name-${gIdx}`}
                            placeholder="Deep Learning"
                            value={grp.name ?? ""}
                            onChange={(e) => {
                              const next = [...draft.elective_groups];
                              next[gIdx] = {
                                ...grp,
                                name: e.target.value || null,
                              };
                              setDraft({ ...draft, elective_groups: next });
                            }}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`eg-labs-${gIdx}`}>
                            Elective Lab Batches
                          </Label>
                          <Input
                            id={`eg-labs-${gIdx}`}
                            placeholder="DL1, DL2, DL3"
                            value={grp.lab_batches.join(", ")}
                            onChange={(e) => {
                              const next = [...draft.elective_groups];
                              next[gIdx] = {
                                ...grp,
                                lab_batches: parseCsvTags(e.target.value),
                              };
                              setDraft({ ...draft, elective_groups: next });
                            }}
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Remove elective group"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              elective_groups: draft.elective_groups.filter(
                                (_, idx) => idx !== gIdx
                              ),
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Editable Sessions List */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">Class Sessions</CardTitle>
                    <CardDescription>
                      Edit timings, rooms, electives, or split/merge multi-period
                      entries.
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={addBlankSession}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Session</span>
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {/* Bulk Time Remap helper for quick column-shift fixes */}
                  <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                    <div className="text-xs font-medium text-foreground">
                      Quick Time-Slot Remap (fix shifted columns across multiple rows at once)
                    </div>
                    <div className="grid gap-2 sm:grid-cols-6 items-end">
                      <div>
                        <Label htmlFor="remap-day" className="text-xs">Day</Label>
                        <Select
                          id="remap-day"
                          value={remapDay}
                          onChange={(e) => setRemapDay(Number(e.target.value))}
                          className="min-h-9 text-xs"
                        >
                          <option value={0}>All days</option>
                          {Object.entries(DAY_LABELS).map(([num, label]) => (
                            <option key={num} value={num}>
                              {label}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="remap-fs" className="text-xs">From Start</Label>
                        <Input
                          id="remap-fs"
                          type="time"
                          value={remapFromStart}
                          onChange={(e) => setRemapFromStart(e.target.value)}
                          className="min-h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label htmlFor="remap-fe" className="text-xs">From End</Label>
                        <Input
                          id="remap-fe"
                          type="time"
                          value={remapFromEnd}
                          onChange={(e) => setRemapFromEnd(e.target.value)}
                          className="min-h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label htmlFor="remap-ts" className="text-xs">To Start</Label>
                        <Input
                          id="remap-ts"
                          type="time"
                          value={remapToStart}
                          onChange={(e) => setRemapToStart(e.target.value)}
                          className="min-h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label htmlFor="remap-te" className="text-xs">To End</Label>
                        <Input
                          id="remap-te"
                          type="time"
                          value={remapToEnd}
                          onChange={(e) => setRemapToEnd(e.target.value)}
                          className="min-h-9 text-xs"
                        />
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleBulkTimeRemap}
                        className="min-h-9"
                      >
                        Apply Remap
                      </Button>
                    </div>
                  </div>
                  {draft.sessions.map((session, idx) => {
                    const isUncertain =
                      session.confidence !== "high" ||
                      Boolean(session.uncertainty_reason);

                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border p-4 space-y-3 ${
                          isUncertain
                            ? "border-amber-400 bg-amber-50/40 dark:border-amber-700 dark:bg-amber-950/20"
                            : "border-border bg-card"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-muted-foreground">
                              #{idx + 1}
                            </span>
                            {isUncertain ? (
                              <Badge variant="warning" className="gap-1">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                <span>
                                  {session.uncertainty_reason ??
                                    "Needs verification"}
                                </span>
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => splitSession(idx)}
                              title="Duplicate row to split multi-batch cell"
                            >
                              <Split className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Split</span>
                            </Button>
                            {idx < draft.sessions.length - 1 ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => mergeWithNext(idx)}
                                title="Merge with next session on the same day"
                              >
                                <Merge className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Merge Next</span>
                              </Button>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => deleteSession(idx)}
                              aria-label={`Delete session ${idx + 1}`}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <Label htmlFor={`day-${idx}`}>Day</Label>
                            <Select
                              id={`day-${idx}`}
                              value={session.day_of_week}
                              onChange={(e) =>
                                updateSession(idx, {
                                  day_of_week: Number(e.target.value),
                                })
                              }
                            >
                              {Object.entries(DAY_LABELS).map(([num, label]) => (
                                <option key={num} value={num}>
                                  {label}
                                </option>
                              ))}
                            </Select>
                          </div>
                          <div>
                            <Label htmlFor={`start-${idx}`}>Start</Label>
                            <Input
                              id={`start-${idx}`}
                              type="time"
                              value={session.start_time}
                              onChange={(e) =>
                                updateSession(idx, { start_time: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`end-${idx}`}>End</Label>
                            <Input
                              id={`end-${idx}`}
                              type="time"
                              value={session.end_time}
                              onChange={(e) =>
                                updateSession(idx, { end_time: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`type-${idx}`}>Class Type</Label>
                            <Select
                              id={`type-${idx}`}
                              value={session.class_type}
                              onChange={(e) =>
                                updateSession(idx, {
                                  class_type: e.target.value as ExtractedSession["class_type"],
                                })
                              }
                            >
                              <option value="lecture">Lecture</option>
                              <option value="practical">Practical</option>
                              <option value="tutorial">Tutorial</option>
                              <option value="other">Other</option>
                            </Select>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <Label htmlFor={`abbr-${idx}`}>Subject Abbr</Label>
                            <Input
                              id={`abbr-${idx}`}
                              value={session.subject_abbreviation}
                              onChange={(e) =>
                                updateSession(idx, {
                                  subject_abbreviation: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`room-${idx}`}>Room</Label>
                            <Input
                              id={`room-${idx}`}
                              value={session.original_room ?? ""}
                              onChange={(e) =>
                                updateSession(idx, {
                                  original_room: e.target.value || null,
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`prof-${idx}`}>Professor Initials</Label>
                            <Input
                              id={`prof-${idx}`}
                              value={session.professor_initials ?? ""}
                              onChange={(e) =>
                                updateSession(idx, {
                                  professor_initials: e.target.value || null,
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`elec-${idx}`}>Elective Group</Label>
                            <Input
                              id={`elec-${idx}`}
                              placeholder="Blank if common"
                              value={session.elective_group_code ?? ""}
                              onChange={(e) =>
                                updateSession(idx, {
                                  elective_group_code: e.target.value || null,
                                })
                              }
                            />
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3 items-center">
                          <div>
                            <Label htmlFor={`elab-${idx}`}>
                              Elective Lab Batches
                            </Label>
                            <Input
                              id={`elab-${idx}`}
                              placeholder="DL3"
                              value={session.applicable_elective_lab_batches.join(
                                ", "
                              )}
                              onChange={(e) =>
                                updateSession(idx, {
                                  applicable_elective_lab_batches: parseCsvTags(
                                    e.target.value
                                  ),
                                })
                              }
                            />
                          </div>
                          <div>
                            <Label htmlFor={`clab-${idx}`}>
                              Common Lab Batches
                            </Label>
                            <Input
                              id={`clab-${idx}`}
                              placeholder="A1, A2"
                              value={session.applicable_common_lab_batches.join(
                                ", "
                              )}
                              onChange={(e) =>
                                updateSession(idx, {
                                  applicable_common_lab_batches: parseCsvTags(
                                    e.target.value
                                  ),
                                })
                              }
                            />
                          </div>
                          <div className="flex items-center gap-2 pt-4">
                            <input
                              id={`common-${idx}`}
                              type="checkbox"
                              checked={session.is_common_to_all}
                              onChange={(e) =>
                                updateSession(idx, {
                                  is_common_to_all: e.target.checked,
                                  confidence: "high",
                                  uncertainty_reason: null,
                                })
                              }
                              className="h-4 w-4 accent-primary"
                            />
                            <label
                              htmlFor={`common-${idx}`}
                              className="text-sm font-medium cursor-pointer"
                            >
                              Common to all students
                            </label>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      ) : active ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{active.timetable.title}</CardTitle>
                <CardDescription>
                  {[
                    active.timetable.department,
                    active.timetable.branch,
                    active.timetable.academic_term,
                    active.timetable.academic_year,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Active Semester Timetable"}
                </CardDescription>
              </div>
              <Badge variant="success" className="gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{active.sessions.length} Saved Sessions</span>
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2 text-xs">
              {active.electiveGroups.map((g) => (
                <Badge key={g.id} variant="default">
                  Elective: {g.code}
                </Badge>
              ))}
              {active.batches.map((b) => (
                <Badge key={b.id} variant="secondary">
                  {b.batch_type === "elective_lab"
                    ? "Elective Lab"
                    : b.batch_type === "common_lab"
                    ? "Common Lab"
                    : "Division"}
                  : {b.batch_code}
                </Badge>
              ))}
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Saved class sessions"
              className="overflow-x-auto rounded-lg border border-border"
            >
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/60 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Day</th>
                    <th className="px-3 py-2.5">Time</th>
                    <th className="px-3 py-2.5">Subject</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Room</th>
                    <th className="px-3 py-2.5">Prof</th>
                    <th className="px-3 py-2.5">Scope / Batches</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {active.sessions.map((s) => {
                    const subject = active.subjects.find(
                      (sub) => sub.id === s.subject_id
                    );
                    const group = s.elective_group_id
                      ? active.electiveGroups.find(
                          (g) => g.id === s.elective_group_id
                        )
                      : null;
                    const batchTags = [
                      ...(group ? [`Elective:${group.code}`] : []),
                      ...s.applicable_elective_lab_batches,
                      ...s.applicable_common_lab_batches,
                      ...s.applicable_batches,
                    ];

                    return (
                      <tr key={s.id} className="hover:bg-muted/30">
                        <td className="px-3 py-2 font-medium">
                          {DAY_LABELS[s.day_of_week] ?? s.day_of_week}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                          {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {subject?.abbreviation ?? "—"}
                        </td>
                        <td className="px-3 py-2 capitalize">{s.class_type}</td>
                        <td className="px-3 py-2">{s.original_room ?? "—"}</td>
                        <td className="px-3 py-2">
                          {s.professor_initials ??
                            subject?.professor_initials ??
                            "—"}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {batchTags.length > 0
                            ? batchTags.join(", ")
                            : s.is_common_to_all
                            ? "All students"
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Alert variant="info">
          No timetable has been saved yet. Upload a screenshot or PDF above to
          get started.
        </Alert>
      )}
    </div>
  );
}
