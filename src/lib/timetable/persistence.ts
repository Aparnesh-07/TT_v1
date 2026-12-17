import type { SupabaseClient } from "@supabase/supabase-js";
import {
  TimetableExtractionSchema,
  type TimetableExtractionResult,
} from "@/lib/ai/schemas";
import type {
  ClassSessionRecord,
  ElectiveGroupRecord,
  SubjectRecord,
  TimetableBatchRecord,
  TimetableRecord,
} from "@/types/database";

export interface SaveTimetablePayload {
  extraction: TimetableExtractionResult;
  sourceFilePath?: string | null;
  sourceFileType?: string | null;
}

export interface ActiveTimetableBundle {
  timetable: TimetableRecord;
  electiveGroups: ElectiveGroupRecord[];
  batches: TimetableBatchRecord[];
  subjects: SubjectRecord[];
  sessions: ClassSessionRecord[];
}

function toSqlTime(hhmm: string): string {
  return hhmm.length === 5 ? `${hhmm}:00` : hhmm;
}

export async function saveConfirmedTimetable(
  supabase: SupabaseClient,
  userId: string,
  payload: SaveTimetablePayload
): Promise<TimetableRecord> {
  const validated = TimetableExtractionSchema.parse(payload.extraction);

  // Deactivate existing active timetables for this user before inserting the new one
  const { error: deactivateError } = await supabase
    .from("timetables")
    .update({ is_active: false })
    .eq("user_id", userId)
    .eq("is_active", true);

  if (deactivateError) {
    throw new Error(
      `Failed to deactivate previous timetable: ${deactivateError.message}`
    );
  }

  const { data: timetable, error: ttError } = await supabase
    .from("timetables")
    .insert({
      user_id: userId,
      title: validated.title,
      department: validated.department ?? null,
      branch: validated.branch ?? null,
      academic_term: validated.academic_term ?? null,
      academic_year: validated.academic_year ?? null,
      source_file_path: payload.sourceFilePath ?? null,
      source_file_type: payload.sourceFileType ?? null,
      is_active: true,
    })
    .select("*")
    .single();

  if (ttError || !timetable) {
    throw new Error(`Failed to create timetable: ${ttError?.message}`);
  }

  const timetableId = timetable.id as string;

  try {
    // 1. Insert elective groups
    const groupCodeToId = new Map<string, string>();
    const groupCodesSeen = new Set<string>();
    const groupsToInsert: Array<{
      timetable_id: string;
      code: string;
      name: string | null;
    }> = [];

    for (const g of validated.elective_groups) {
      const key = g.code.trim().toUpperCase();
      if (!key || groupCodesSeen.has(key)) continue;
      groupCodesSeen.add(key);
      groupsToInsert.push({
        timetable_id: timetableId,
        code: g.code.trim(),
        name: g.name ?? null,
      });
    }

    for (const s of validated.sessions) {
      if (s.elective_group_code) {
        const key = s.elective_group_code.trim().toUpperCase();
        if (!groupCodesSeen.has(key)) {
          groupCodesSeen.add(key);
          groupsToInsert.push({
            timetable_id: timetableId,
            code: s.elective_group_code.trim(),
            name: null,
          });
        }
      }
    }

    if (groupsToInsert.length > 0) {
      const { data: insertedGroups, error: groupErr } = await supabase
        .from("elective_groups")
        .insert(groupsToInsert)
        .select("*");
      if (groupErr) {
        throw new Error(`Failed to save elective groups: ${groupErr.message}`);
      }
      for (const g of (insertedGroups ?? []) as ElectiveGroupRecord[]) {
        groupCodeToId.set(g.code.toUpperCase(), g.id);
      }
    }

    // 2. Insert timetable batches (elective_lab, common_lab, division)
    const batchSeen = new Set<string>();
    const batchesToInsert: Array<{
      timetable_id: string;
      batch_type: "elective_lab" | "common_lab" | "division";
      batch_code: string;
      elective_group_id: string | null;
    }> = [];

    for (const g of validated.elective_groups) {
      const groupId = groupCodeToId.get(g.code.trim().toUpperCase()) ?? null;
      for (const b of g.lab_batches) {
        const code = b.trim();
        if (!code) continue;
        const key = `elective_lab::${code.toUpperCase()}`;
        if (batchSeen.has(key)) continue;
        batchSeen.add(key);
        batchesToInsert.push({
          timetable_id: timetableId,
          batch_type: "elective_lab",
          batch_code: code,
          elective_group_id: groupId,
        });
      }
    }

    for (const s of validated.sessions) {
      const groupId = s.elective_group_code
        ? groupCodeToId.get(s.elective_group_code.trim().toUpperCase()) ?? null
        : null;
      for (const b of s.applicable_elective_lab_batches) {
        const code = b.trim();
        if (!code) continue;
        const key = `elective_lab::${code.toUpperCase()}`;
        if (batchSeen.has(key)) continue;
        batchSeen.add(key);
        batchesToInsert.push({
          timetable_id: timetableId,
          batch_type: "elective_lab",
          batch_code: code,
          elective_group_id: groupId,
        });
      }
      for (const b of s.applicable_common_lab_batches) {
        const code = b.trim();
        if (!code) continue;
        const key = `common_lab::${code.toUpperCase()}`;
        if (batchSeen.has(key)) continue;
        batchSeen.add(key);
        batchesToInsert.push({
          timetable_id: timetableId,
          batch_type: "common_lab",
          batch_code: code,
          elective_group_id: null,
        });
      }
    }

    for (const b of validated.common_lab_batches) {
      const code = b.trim();
      if (!code) continue;
      const key = `common_lab::${code.toUpperCase()}`;
      if (batchSeen.has(key)) continue;
      batchSeen.add(key);
      batchesToInsert.push({
        timetable_id: timetableId,
        batch_type: "common_lab",
        batch_code: code,
        elective_group_id: null,
      });
    }

    for (const d of validated.divisions) {
      const code = d.trim();
      if (!code) continue;
      const key = `division::${code.toUpperCase()}`;
      if (batchSeen.has(key)) continue;
      batchSeen.add(key);
      batchesToInsert.push({
        timetable_id: timetableId,
        batch_type: "division",
        batch_code: code,
        elective_group_id: null,
      });
    }

    if (batchesToInsert.length > 0) {
      const { error: batchErr } = await supabase
        .from("timetable_batches")
        .insert(batchesToInsert);
      if (batchErr) {
        throw new Error(`Failed to save timetable batches: ${batchErr.message}`);
      }
    }

    // 3. Insert subjects (ensure every session's subject exists)
    const subjectMap = new Map<
      string,
      {
        abbreviation: string;
        full_name: string | null;
        subject_type: "common" | "elective";
        elective_group_id: string | null;
        professor_initials: string | null;
      }
    >();

    for (const sub of validated.subjects) {
      const groupId = sub.elective_group_code
        ? groupCodeToId.get(sub.elective_group_code.trim().toUpperCase()) ?? null
        : null;
      const key = `${sub.abbreviation.trim().toUpperCase()}::${groupId ?? ""}`;
      subjectMap.set(key, {
        abbreviation: sub.abbreviation.trim(),
        full_name: sub.full_name ?? null,
        subject_type: groupId || sub.subject_type === "elective" ? "elective" : "common",
        elective_group_id: groupId,
        professor_initials: sub.professor_initials ?? null,
      });
    }

    for (const s of validated.sessions) {
      const groupId = s.elective_group_code
        ? groupCodeToId.get(s.elective_group_code.trim().toUpperCase()) ?? null
        : null;
      const key = `${s.subject_abbreviation.trim().toUpperCase()}::${groupId ?? ""}`;
      if (!subjectMap.has(key)) {
        subjectMap.set(key, {
          abbreviation: s.subject_abbreviation.trim(),
          full_name: s.subject_full_name ?? null,
          subject_type: groupId ? "elective" : "common",
          elective_group_id: groupId,
          professor_initials: s.professor_initials ?? null,
        });
      }
    }

    const subjectsToInsert = Array.from(subjectMap.values()).map((sub) => ({
      timetable_id: timetableId,
      ...sub,
    }));

    const { data: insertedSubjects, error: subErr } = await supabase
      .from("subjects")
      .insert(subjectsToInsert)
      .select("*");

    if (subErr || !insertedSubjects) {
      throw new Error(`Failed to save subjects: ${subErr?.message}`);
    }

    const subjectKeyToId = new Map<string, string>();
    for (const sub of insertedSubjects as SubjectRecord[]) {
      subjectKeyToId.set(
        `${sub.abbreviation.toUpperCase()}::${sub.elective_group_id ?? ""}`,
        sub.id
      );
    }

    // 4. Insert class sessions
    const sessionsToInsert = validated.sessions.map((s) => {
      const groupId = s.elective_group_code
        ? groupCodeToId.get(s.elective_group_code.trim().toUpperCase()) ?? null
        : null;
      const key = `${s.subject_abbreviation.trim().toUpperCase()}::${groupId ?? ""}`;
      const subjectId = subjectKeyToId.get(key);
      if (!subjectId) {
        throw new Error(`Subject lookup failed for "${s.subject_abbreviation}"`);
      }

      return {
        timetable_id: timetableId,
        subject_id: subjectId,
        day_of_week: s.day_of_week,
        start_time: toSqlTime(s.start_time),
        end_time: toSqlTime(s.end_time),
        original_room: s.original_room ?? null,
        class_type: s.class_type,
        professor_initials: s.professor_initials ?? null,
        elective_group_id: groupId,
        applicable_batches: s.applicable_batches,
        applicable_elective_lab_batches: s.applicable_elective_lab_batches,
        applicable_common_lab_batches: s.applicable_common_lab_batches,
        is_common_to_all: s.is_common_to_all,
        notes: s.notes ?? null,
      };
    });

    const { error: sessErr } = await supabase
      .from("class_sessions")
      .insert(sessionsToInsert);

    if (sessErr) {
      throw new Error(`Failed to save class sessions: ${sessErr.message}`);
    }

    return timetable as TimetableRecord;
  } catch (err) {
    // Roll back incomplete timetable atomically via cascade delete
    await supabase.from("timetables").delete().eq("id", timetableId);
    throw err;
  }
}

export async function loadActiveTimetableBundle(
  supabase: SupabaseClient,
  userId: string
): Promise<ActiveTimetableBundle | null> {
  const { data: timetable, error: ttErr } = await supabase
    .from("timetables")
    .select("*")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();

  if (ttErr) {
    throw new Error(`Failed to load active timetable: ${ttErr.message}`);
  }
  if (!timetable) return null;

  const timetableId = timetable.id as string;

  const [groupsRes, batchesRes, subjectsRes, sessionsRes] = await Promise.all([
    supabase
      .from("elective_groups")
      .select("*")
      .eq("timetable_id", timetableId)
      .order("code"),
    supabase
      .from("timetable_batches")
      .select("*")
      .eq("timetable_id", timetableId)
      .order("batch_code"),
    supabase
      .from("subjects")
      .select("*")
      .eq("timetable_id", timetableId)
      .order("abbreviation"),
    supabase
      .from("class_sessions")
      .select("*")
      .eq("timetable_id", timetableId)
      .order("day_of_week")
      .order("start_time"),
  ]);

  if (groupsRes.error) throw new Error(groupsRes.error.message);
  if (batchesRes.error) throw new Error(batchesRes.error.message);
  if (subjectsRes.error) throw new Error(subjectsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);

  return {
    timetable: timetable as TimetableRecord,
    electiveGroups: (groupsRes.data ?? []) as ElectiveGroupRecord[],
    batches: (batchesRes.data ?? []) as TimetableBatchRecord[],
    subjects: (subjectsRes.data ?? []) as SubjectRecord[],
    sessions: (sessionsRes.data ?? []) as ClassSessionRecord[],
  };
}
