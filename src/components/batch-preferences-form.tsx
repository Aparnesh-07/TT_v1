"use client";

import * as React from "react";
import Link from "next/link";
import { Save } from "lucide-react";
import {
  extractDynamicBatchOptions,
  filterSessionsForDay,
} from "@/lib/timetable/filter";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
import type { StudentPreferencesRecord } from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

const WEEKDAYS = [
  { day: 1, name: "Monday" },
  { day: 2, name: "Tuesday" },
  { day: 3, name: "Wednesday" },
  { day: 4, name: "Thursday" },
  { day: 5, name: "Friday" },
];

export function BatchPreferencesForm({
  activeTimetable,
  initialPreferences,
}: {
  activeTimetable: ActiveTimetableBundle | null;
  initialPreferences: StudentPreferencesRecord;
}) {
  const options = React.useMemo(
    () =>
      activeTimetable
        ? extractDynamicBatchOptions(activeTimetable)
        : { electives: [], commonLabBatches: [], divisions: [] },
    [activeTimetable]
  );

  const [selectedElective, setSelectedElective] = React.useState(
    initialPreferences.selected_elective_code ?? ""
  );
  const [selectedElectiveLab, setSelectedElectiveLab] = React.useState(
    initialPreferences.selected_elective_lab_batch ?? ""
  );
  const [selectedCommonLab, setSelectedCommonLab] = React.useState(
    initialPreferences.selected_common_lab_batch ?? ""
  );
  const [selectedDivision, setSelectedDivision] = React.useState(
    initialPreferences.selected_division ?? ""
  );

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const activeElectiveObj = options.electives.find(
    (e) => e.code.toUpperCase() === selectedElective.toUpperCase()
  );
  const availableElectiveLabs = activeElectiveObj?.labBatches ?? [];

  function handleElectiveChange(newCode: string) {
    setSelectedElective(newCode);
    const nextGroup = options.electives.find(
      (e) => e.code.toUpperCase() === newCode.toUpperCase()
    );
    if (
      nextGroup &&
      !nextGroup.labBatches.some(
        (b) => b.toUpperCase() === selectedElectiveLab.toUpperCase()
      )
    ) {
      setSelectedElectiveLab(nextGroup.labBatches[0] ?? "");
    }
    if (!newCode) {
      setSelectedElectiveLab("");
    }
  }

  const weeklyPreview = React.useMemo(() => {
    if (!activeTimetable) return [];
    const draftPrefs = {
      selected_elective_code: selectedElective || null,
      selected_elective_lab_batch: selectedElectiveLab || null,
      selected_common_lab_batch: selectedCommonLab || null,
      selected_division: selectedDivision || null,
    };
    return WEEKDAYS.map((wd) => ({
      ...wd,
      classes: filterSessionsForDay(activeTimetable, draftPrefs, wd.day),
    }));
  }, [
    activeTimetable,
    selectedElective,
    selectedElectiveLab,
    selectedCommonLab,
    selectedDivision,
  ]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selected_elective_code: selectedElective || null,
          selected_elective_lab_batch: selectedElectiveLab || null,
          selected_common_lab_batch: selectedCommonLab || null,
          selected_division: selectedDivision || null,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to save batch preferences.");
        return;
      }
      setSuccess(
        "Batch preferences saved. Your daily email filtering has been updated without re-uploading the timetable."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save preferences."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!activeTimetable) {
    return (
      <Alert variant="warning">
        No active timetable found.{" "}
        <Link href="/timetable" className="font-medium underline">
          Upload and save a timetable first
        </Link>{" "}
        so elective and lab batch options can be populated automatically.
      </Alert>
    );
  }

  const useRadiosForElective =
    options.electives.length > 0 && options.electives.length <= 5;

  return (
    <div className="space-y-6">
      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Your Electives &amp; Batches</CardTitle>
            <CardDescription>
              Options below are populated directly from{" "}
              <strong>{activeTimetable.timetable.title}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Department Elective */}
              {options.electives.length > 0 ? (
                useRadiosForElective ? (
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-foreground mb-1.5">
                      Department Elective (choose one)
                    </legend>
                    <div className="space-y-2">
                      {options.electives.map((el) => {
                        const checked =
                          selectedElective.toUpperCase() ===
                          el.code.toUpperCase();
                        return (
                          <label
                            key={el.code}
                            className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                              checked
                                ? "border-primary bg-accent text-accent-foreground"
                                : "border-border hover:bg-muted/50"
                            }`}
                          >
                            <input
                              type="radio"
                              name="selected_elective_code"
                              value={el.code}
                              checked={checked}
                              onChange={() => handleElectiveChange(el.code)}
                              className="h-4 w-4 accent-primary"
                            />
                            <span>
                              <strong>{el.code}</strong>
                              {el.name ? ` — ${el.name}` : ""}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : (
                  <div>
                    <Label htmlFor="pref-elective">Department Elective</Label>
                    <Select
                      id="pref-elective"
                      value={selectedElective}
                      onChange={(e) => handleElectiveChange(e.target.value)}
                    >
                      <option value="">-- Select elective --</option>
                      {options.electives.map((el) => (
                        <option key={el.code} value={el.code}>
                          {el.code}
                          {el.name ? ` — ${el.name}` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                )
              ) : (
                <p className="text-sm text-muted-foreground">
                  No department elective groups detected in this timetable.
                </p>
              )}

              {/* Elective-Specific Lab Batch */}
              {options.electives.length > 0 ? (
                <div>
                  <Label htmlFor="pref-elective-lab">
                    Elective Lab Batch
                  </Label>
                  <Select
                    id="pref-elective-lab"
                    value={selectedElectiveLab}
                    onChange={(e) => setSelectedElectiveLab(e.target.value)}
                    disabled={availableElectiveLabs.length === 0}
                  >
                    <option value="">
                      {availableElectiveLabs.length === 0
                        ? "No lab batches for selected elective"
                        : "-- Select elective lab batch --"}
                    </option>
                    {availableElectiveLabs.map((batch) => (
                      <option key={batch} value={batch}>
                        {batch}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              {/* Common-Subject Lab Batch */}
              <div>
                <Label htmlFor="pref-common-lab">
                  Common-Subject Lab Batch
                </Label>
                <Select
                  id="pref-common-lab"
                  value={selectedCommonLab}
                  onChange={(e) => setSelectedCommonLab(e.target.value)}
                  disabled={options.commonLabBatches.length === 0}
                >
                  <option value="">
                    {options.commonLabBatches.length === 0
                      ? "No common lab batches detected"
                      : "-- Select common lab batch --"}
                  </option>
                  {options.commonLabBatches.map((batch) => (
                    <option key={batch} value={batch}>
                      {batch}
                    </option>
                  ))}
                </Select>
              </div>

              {options.divisions.length > 0 ? (
                <div>
                  <Label htmlFor="pref-division">Division / Section</Label>
                  <Select
                    id="pref-division"
                    value={selectedDivision}
                    onChange={(e) => setSelectedDivision(e.target.value)}
                  >
                    <option value="">-- Optional --</option>
                    {options.divisions.map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              <Button type="submit" className="w-full" disabled={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? "Saving..." : "Save Batch Preferences"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Live Filtered Weekly Preview */}
        <Card>
          <CardHeader>
            <CardTitle>Filtered Weekly Schedule Preview</CardTitle>
            <CardDescription>
              Updates live as you change your elective or lab batch selection.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {weeklyPreview.map((day) => (
              <div
                key={day.day}
                className="rounded-lg border border-border p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">{day.name}</h3>
                  <Badge variant="secondary">
                    {day.classes.length}{" "}
                    {day.classes.length === 1 ? "class" : "classes"}
                  </Badge>
                </div>

                {day.classes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No matching classes scheduled.
                  </p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {day.classes.map(({ session, subject, electiveGroup }) => (
                      <li
                        key={session.id}
                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs text-muted-foreground">
                            {session.start_time.slice(0, 5)} –{" "}
                            {session.end_time.slice(0, 5)}
                          </span>
                          <span className="font-semibold">
                            {subject.abbreviation}
                          </span>
                          <Badge
                            variant={
                              session.class_type === "practical"
                                ? "practical"
                                : "lecture"
                            }
                          >
                            {session.class_type}
                          </Badge>
                          {electiveGroup ? (
                            <Badge variant="default">
                              {electiveGroup.code}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Room: {session.original_room ?? "TBA"} · Prof:{" "}
                          {session.professor_initials ??
                            subject.professor_initials ??
                            "TBA"}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
