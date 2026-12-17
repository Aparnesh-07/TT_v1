"use client";

import * as React from "react";
import {
  AlertTriangle,
  FileUp,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import type { ClassroomNoticeExtractionResult } from "@/lib/ai/schemas";
import type { NoticeWithMappings } from "@/lib/classroom/resolver";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

interface EditableMappingRow {
  original_room: string;
  shifted_room: string;
  confidence?: "high" | "medium" | "low";
  uncertainty_reason?: string | null;
}

interface NoticeDraft {
  editingId: string | null;
  title: string;
  source_file_path: string | null;
  previewUrl: string | null;
  valid_from: string;
  valid_until: string;
  mappings: EditableMappingRow[];
}

export function ClassroomChangesManager({
  initialNotices,
  todayDateIso,
}: {
  initialNotices: NoticeWithMappings[];
  todayDateIso: string;
}) {
  const [notices, setNotices] =
    React.useState<NoticeWithMappings[]>(initialNotices);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [extracting, setExtracting] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [draft, setDraft] = React.useState<NoticeDraft | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  async function refreshNotices() {
    const res = await fetch("/api/classroom-notices");
    const json = (await res.json()) as { notices?: NoticeWithMappings[] };
    if (res.ok && json.notices) {
      setNotices(json.notices);
    }
  }

  async function handleExtract(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile) {
      setError("Please select a PNG, JPG, WebP, or PDF notice file.");
      return;
    }

    setError(null);
    setSuccess(null);
    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/classroom-notices/extract", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        error?: string;
        sourceFilePath?: string;
        previewUrl?: string | null;
        extraction?: ClassroomNoticeExtractionResult;
      };

      if (!res.ok || !json.extraction) {
        setError(json.error ?? "Extraction failed.");
        return;
      }

      setDraft({
        editingId: null,
        title: json.extraction.title || "Classroom Change Notice",
        source_file_path: json.sourceFilePath ?? null,
        previewUrl: json.previewUrl ?? null,
        valid_from: json.extraction.valid_from || todayDateIso,
        valid_until: json.extraction.valid_until || todayDateIso,
        mappings:
          json.extraction.mappings.length > 0
            ? json.extraction.mappings
            : [{ original_room: "", shifted_room: "", confidence: "high" }],
      });
      setSuccess(
        `Extracted ${json.extraction.mappings.length} room mapping(s). Verify dates and mappings before saving.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Extraction failed.");
    } finally {
      setExtracting(false);
    }
  }

  async function handleSaveDraft(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft) return;

    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const cleanedMappings = draft.mappings
        .map((m) => ({
          original_room: m.original_room.trim(),
          shifted_room: m.shifted_room.trim(),
        }))
        .filter((m) => m.original_room && m.shifted_room);

      if (cleanedMappings.length === 0) {
        setError("Add at least one valid room mapping.");
        setSaving(false);
        return;
      }

      const url = draft.editingId
        ? `/api/classroom-notices/${draft.editingId}`
        : "/api/classroom-notices";
      const method = draft.editingId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draft.title.trim() || "Classroom Change Notice",
          source_file_path: draft.source_file_path,
          valid_from: draft.valid_from,
          valid_until: draft.valid_until,
          mappings: cleanedMappings,
        }),
      });

      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save classroom notice.");
        return;
      }

      await refreshNotices();
      setDraft(null);
      setSuccess("Classroom change notice saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save notice.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteNotice(id: string) {
    setError(null);
    setSuccess(null);
    const res = await fetch(`/api/classroom-notices/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Failed to delete notice.");
      return;
    }
    await refreshNotices();
    setSuccess("Notice deleted.");
  }

  const activeOrUpcoming = notices.filter(
    (n) => n.valid_until >= todayDateIso
  );
  const expired = notices.filter((n) => n.valid_until < todayDateIso);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Classroom Change Notices
          </h1>
          <p className="text-sm text-muted-foreground">
            Upload a room shift notice or enter mappings manually. Active
            notices automatically update rooms in your daily email without
            altering your original timetable.
          </p>
        </div>

        {!draft ? (
          <Button
            variant="secondary"
            onClick={() =>
              setDraft({
                editingId: null,
                title: "Classroom Change Notice",
                source_file_path: null,
                previewUrl: null,
                valid_from: todayDateIso,
                valid_until: todayDateIso,
                mappings: [{ original_room: "", shifted_room: "" }],
              })
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Notice Manually</span>
          </Button>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Upload Classroom Change Notice</CardTitle>
          <CardDescription>
            Supports PNG, JPG/JPEG, WebP, and PDF notices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleExtract}
            className="flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Label htmlFor="notice-file">Notice file</Label>
              <Input
                id="notice-file"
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
                {extracting ? "Extracting mappings..." : "Upload & Extract"}
              </span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {draft ? (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle>
              {draft.editingId ? "Edit Classroom Notice" : "Review & Save Notice"}
            </CardTitle>
            <CardDescription>
              Validity dates are inclusive ({draft.valid_from} through{" "}
              {draft.valid_until}).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDraft} className="space-y-5">
              {draft.previewUrl ? (
                <div className="rounded-lg border border-border p-2 bg-muted/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={draft.previewUrl}
                    alt="Uploaded notice preview"
                    className="max-h-64 mx-auto object-contain rounded"
                  />
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label htmlFor="notice-title">Notice Title</Label>
                  <Input
                    id="notice-title"
                    required
                    value={draft.title}
                    onChange={(e) =>
                      setDraft({ ...draft, title: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="notice-from">Valid From (inclusive)</Label>
                  <Input
                    id="notice-from"
                    type="date"
                    required
                    value={draft.valid_from}
                    onChange={(e) =>
                      setDraft({ ...draft, valid_from: e.target.value })
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="notice-until">Valid Until (inclusive)</Label>
                  <Input
                    id="notice-until"
                    type="date"
                    required
                    min={draft.valid_from}
                    value={draft.valid_until}
                    onChange={(e) =>
                      setDraft({ ...draft, valid_until: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">
                    Room Mappings ({draft.mappings.length})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        mappings: [
                          ...draft.mappings,
                          { original_room: "", shifted_room: "" },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Row</span>
                  </Button>
                </div>

                <div className="space-y-2">
                  {draft.mappings.map((m, idx) => {
                    const uncertain =
                      m.confidence && m.confidence !== "high";
                    return (
                      <div
                        key={idx}
                        className={`grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-end rounded-lg border p-3 ${
                          uncertain
                            ? "border-amber-400 bg-amber-50/40 dark:bg-amber-950/20"
                            : "border-border"
                        }`}
                      >
                        <div>
                          <Label htmlFor={`orig-${idx}`}>Existing Room</Label>
                          <Input
                            id={`orig-${idx}`}
                            required
                            placeholder="W301"
                            value={m.original_room}
                            onChange={(e) => {
                              const next = [...draft.mappings];
                              next[idx] = {
                                ...m,
                                original_room: e.target.value,
                                confidence: "high",
                              };
                              setDraft({ ...draft, mappings: next });
                            }}
                          />
                        </div>
                        <div>
                          <Label htmlFor={`shift-${idx}`}>Shifted Room</Label>
                          <Input
                            id={`shift-${idx}`}
                            required
                            placeholder="D103"
                            value={m.shifted_room}
                            onChange={(e) => {
                              const next = [...draft.mappings];
                              next[idx] = {
                                ...m,
                                shifted_room: e.target.value,
                                confidence: "high",
                              };
                              setDraft({ ...draft, mappings: next });
                            }}
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          {uncertain ? (
                            <AlertTriangle
                              className="h-4 w-4 text-amber-600"
                              aria-label={
                                m.uncertainty_reason ?? "Uncertain mapping"
                              }
                            />
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remove mapping"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                mappings: draft.mappings.filter(
                                  (_, i) => i !== idx
                                ),
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? "Saving..." : "Save Notice"}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Active & Upcoming Notices */}
      <NoticeListSection
        title="Active & Upcoming Notices"
        emptyMessage="No active or upcoming classroom change notices."
        notices={activeOrUpcoming}
        todayDateIso={todayDateIso}
        onEdit={(n) =>
          setDraft({
            editingId: n.id,
            title: n.title,
            source_file_path: n.source_file_path,
            previewUrl: null,
            valid_from: n.valid_from,
            valid_until: n.valid_until,
            mappings: n.mappings.map((m) => ({
              original_room: m.original_room,
              shifted_room: m.shifted_room,
            })),
          })
        }
        onDelete={handleDeleteNotice}
      />

      {/* Expired Notices */}
      {expired.length > 0 ? (
        <NoticeListSection
          title="Expired Notices"
          emptyMessage=""
          notices={expired}
          todayDateIso={todayDateIso}
          onEdit={(n) =>
            setDraft({
              editingId: n.id,
              title: n.title,
              source_file_path: n.source_file_path,
              previewUrl: null,
              valid_from: n.valid_from,
              valid_until: n.valid_until,
              mappings: n.mappings.map((m) => ({
                original_room: m.original_room,
                shifted_room: m.shifted_room,
              })),
            })
          }
          onDelete={handleDeleteNotice}
        />
      ) : null}
    </div>
  );
}

function NoticeListSection({
  title,
  emptyMessage,
  notices,
  todayDateIso,
  onEdit,
  onDelete,
}: {
  title: string;
  emptyMessage: string;
  notices: NoticeWithMappings[];
  todayDateIso: string;
  onEdit: (notice: NoticeWithMappings) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {notices.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          notices.map((notice) => {
            const isActiveNow =
              notice.valid_from <= todayDateIso &&
              todayDateIso <= notice.valid_until;
            const isExpired = notice.valid_until < todayDateIso;

            return (
              <div
                key={notice.id}
                className="rounded-xl border border-border p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm">{notice.title}</h3>
                      {isActiveNow ? (
                        <Badge variant="success">Active Today</Badge>
                      ) : isExpired ? (
                        <Badge variant="secondary">Expired</Badge>
                      ) : (
                        <Badge variant="default">Upcoming</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Valid: {notice.valid_from} to {notice.valid_until}{" "}
                      (inclusive)
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onEdit(notice)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDelete(notice.id)}
                      aria-label={`Delete ${notice.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 text-xs">
                  {notice.mappings.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-1.5 font-mono"
                    >
                      <span>{m.original_room}</span>
                      <span className="text-muted-foreground">&rarr;</span>
                      <span className="font-semibold text-primary">
                        {m.shifted_room}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
