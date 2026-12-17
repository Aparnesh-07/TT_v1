import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
import type {
  ClassSessionRecord,
  ElectiveGroupRecord,
  StudentPreferencesRecord,
  SubjectRecord,
} from "@/types/database";

export interface ElectiveOption {
  code: string;
  name: string | null;
  labBatches: string[];
}

export interface DynamicBatchOptions {
  electives: ElectiveOption[];
  commonLabBatches: string[];
  divisions: string[];
}

export interface FilteredSessionItem {
  session: ClassSessionRecord;
  subject: SubjectRecord;
  electiveGroup: ElectiveGroupRecord | null;
}

export function normalizeToken(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function tokenInList(
  token: string | null | undefined,
  list: string[]
): boolean {
  const norm = normalizeToken(token);
  if (!norm) return false;
  return list.some((item) => normalizeToken(item) === norm);
}

/**
 * Dynamically derives elective choices, elective lab batches, and common lab batches
 * from the active timetable without hardcoding any semester's names or batch codes.
 */
export function extractDynamicBatchOptions(
  bundle: ActiveTimetableBundle
): DynamicBatchOptions {
  const electiveMap = new Map<
    string,
    { code: string; name: string | null; labBatches: Set<string> }
  >();

  for (const g of bundle.electiveGroups) {
    const key = g.code.trim().toUpperCase();
    electiveMap.set(key, {
      code: g.code.trim(),
      name: g.name ?? null,
      labBatches: new Set<string>(),
    });
  }

  const commonLabs = new Set<string>();
  const divisions = new Set<string>();

  for (const b of bundle.batches) {
    const code = b.batch_code.trim();
    if (!code) continue;
    if (b.batch_type === "common_lab") {
      commonLabs.add(code);
    } else if (b.batch_type === "division") {
      divisions.add(code);
    } else if (b.batch_type === "elective_lab" && b.elective_group_id) {
      const grp = bundle.electiveGroups.find(
        (g) => g.id === b.elective_group_id
      );
      if (grp) {
        const entry = electiveMap.get(grp.code.trim().toUpperCase());
        entry?.labBatches.add(code);
      }
    }
  }

  for (const s of bundle.sessions) {
    if (s.elective_group_id) {
      const grp = bundle.electiveGroups.find(
        (g) => g.id === s.elective_group_id
      );
      if (grp) {
        const entry = electiveMap.get(grp.code.trim().toUpperCase());
        for (const lb of s.applicable_elective_lab_batches) {
          if (lb.trim()) entry?.labBatches.add(lb.trim());
        }
      }
    }
    for (const cb of s.applicable_common_lab_batches) {
      if (cb.trim()) commonLabs.add(cb.trim());
    }
    for (const div of s.applicable_batches) {
      if (div.trim()) divisions.add(div.trim());
    }
  }

  return {
    electives: Array.from(electiveMap.values())
      .map((e) => ({
        code: e.code,
        name: e.name,
        labBatches: Array.from(e.labBatches).sort(),
      }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    commonLabBatches: Array.from(commonLabs).sort(),
    divisions: Array.from(divisions).sort(),
  };
}

export type BatchPrefsLike = Pick<
  StudentPreferencesRecord,
  | "selected_elective_code"
  | "selected_elective_lab_batch"
  | "selected_common_lab_batch"
  | "selected_division"
>;

export function isSessionApplicableToStudent(
  session: ClassSessionRecord,
  subject: SubjectRecord | undefined,
  electiveGroupsById: Map<string, ElectiveGroupRecord>,
  prefs: BatchPrefsLike
): boolean {
  const effectiveElectiveGroupId =
    session.elective_group_id ?? subject?.elective_group_id ?? null;
  const electiveGroup = effectiveElectiveGroupId
    ? electiveGroupsById.get(effectiveElectiveGroupId) ?? null
    : null;

  // 1. Elective class or elective lab
  if (electiveGroup) {
    const selectedElective = normalizeToken(prefs.selected_elective_code);
    if (!selectedElective) return false;
    if (normalizeToken(electiveGroup.code) !== selectedElective) {
      return false;
    }

    if (session.applicable_elective_lab_batches.length > 0) {
      return tokenInList(
        prefs.selected_elective_lab_batch,
        session.applicable_elective_lab_batches
      );
    }

    if (session.applicable_batches.length > 0) {
      return (
        tokenInList(prefs.selected_division, session.applicable_batches) ||
        tokenInList(
          prefs.selected_elective_lab_batch,
          session.applicable_batches
        )
      );
    }

    return true;
  }

  // 2. Common subject lab or batch-restricted common class
  if (session.applicable_common_lab_batches.length > 0) {
    return tokenInList(
      prefs.selected_common_lab_batch,
      session.applicable_common_lab_batches
    );
  }

  // Edge case: elective lab batch specified without elective_group_id
  if (session.applicable_elective_lab_batches.length > 0) {
    return tokenInList(
      prefs.selected_elective_lab_batch,
      session.applicable_elective_lab_batches
    );
  }

  if (session.applicable_batches.length > 0) {
    return (
      tokenInList(prefs.selected_division, session.applicable_batches) ||
      tokenInList(prefs.selected_common_lab_batch, session.applicable_batches)
    );
  }

  // 3. Common class applicable to all students
  return true;
}

export function filterSessionsForDay(
  bundle: ActiveTimetableBundle,
  prefs: BatchPrefsLike,
  dayOfWeek: number
): FilteredSessionItem[] {
  const subjectsById = new Map(bundle.subjects.map((s) => [s.id, s]));
  const groupsById = new Map(bundle.electiveGroups.map((g) => [g.id, g]));

  return bundle.sessions
    .filter((session) => session.day_of_week === dayOfWeek)
    .filter((session) =>
      isSessionApplicableToStudent(
        session,
        subjectsById.get(session.subject_id),
        groupsById,
        prefs
      )
    )
    .map((session) => {
      const subject = subjectsById.get(session.subject_id);
      if (!subject) {
        throw new Error(`Missing subject record for session ${session.id}`);
      }
      const groupId = session.elective_group_id ?? subject.elective_group_id;
      const electiveGroup = groupId ? groupsById.get(groupId) ?? null : null;
      return { session, subject, electiveGroup };
    })
    .sort((a, b) => {
      const startCmp = a.session.start_time.localeCompare(b.session.start_time);
      if (startCmp !== 0) return startCmp;
      const endCmp = a.session.end_time.localeCompare(b.session.end_time);
      if (endCmp !== 0) return endCmp;
      return a.subject.abbreviation.localeCompare(b.subject.abbreviation);
    });
}
