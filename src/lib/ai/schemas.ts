import { z } from "zod";

export const ConfidenceLevelSchema = z.enum(["high", "medium", "low"]);
export const ClassTypeSchema = z.enum([
  "lecture",
  "practical",
  "tutorial",
  "other",
]);
export const SubjectTypeSchema = z.enum(["common", "elective"]);

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeTimeString(raw: string): string {
  const trimmed = raw.trim();
  // Convert HH:MM:SS to HH:MM
  const hmsMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (hmsMatch) {
    const hh = hmsMatch[1].padStart(2, "0");
    const mm = hmsMatch[2];
    return `${hh}:${mm}`;
  }
  // Convert 12h format like "9:50 AM" or "1:30 PM"
  const ampmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hour = Number.parseInt(ampmMatch[1], 10);
    const minute = ampmMatch[2];
    const period = ampmMatch[3].toUpperCase();
    if (period === "PM" && hour < 12) hour += 12;
    if (period === "AM" && hour === 12) hour = 0;
    return `${String(hour).padStart(2, "0")}:${minute}`;
  }
  return trimmed;
}

const DAY_NAME_MAP: Record<string, number> = {
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
  sunday: 7,
  sun: 7,
};

export function normalizeDayOfWeek(raw: unknown): number {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 7) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().toLowerCase();
    const num = Number.parseInt(trimmed, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 7) return num;
    if (trimmed in DAY_NAME_MAP) return DAY_NAME_MAP[trimmed];
  }
  return 0;
}

function cleanStringArray(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

export const ExtractedElectiveGroupSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().nullable().optional(),
  lab_batches: z.array(z.string().trim()).default([]),
});

export const ExtractedSubjectSchema = z.object({
  abbreviation: z.string().trim().min(1),
  full_name: z.string().trim().nullable().optional(),
  subject_type: SubjectTypeSchema.default("common"),
  elective_group_code: z.string().trim().nullable().optional(),
  professor_initials: z.string().trim().nullable().optional(),
});

export const ExtractedSessionSchema = z
  .object({
    day_of_week: z.number().int().min(1).max(7),
    start_time: z.string().regex(TIME_REGEX, "Start time must be HH:MM (24h)"),
    end_time: z.string().regex(TIME_REGEX, "End time must be HH:MM (24h)"),
    subject_abbreviation: z.string().trim().min(1),
    subject_full_name: z.string().trim().nullable().optional(),
    class_type: ClassTypeSchema.default("lecture"),
    original_room: z.string().trim().nullable().optional(),
    professor_initials: z.string().trim().nullable().optional(),
    elective_group_code: z.string().trim().nullable().optional(),
    applicable_batches: z.array(z.string().trim()).default([]),
    applicable_elective_lab_batches: z.array(z.string().trim()).default([]),
    applicable_common_lab_batches: z.array(z.string().trim()).default([]),
    is_common_to_all: z.boolean().default(false),
    notes: z.string().trim().nullable().optional(),
    confidence: ConfidenceLevelSchema.default("high"),
    uncertainty_reason: z.string().trim().nullable().optional(),
  })
  .refine((s) => s.end_time > s.start_time, {
    message: "End time must be strictly after start time",
    path: ["end_time"],
  });

export const TimetableExtractionSchema = z.object({
  title: z.string().trim().min(1).default("Academic Timetable"),
  department: z.string().trim().nullable().optional(),
  branch: z.string().trim().nullable().optional(),
  academic_term: z.string().trim().nullable().optional(),
  academic_year: z.string().trim().nullable().optional(),
  elective_groups: z.array(ExtractedElectiveGroupSchema).default([]),
  common_lab_batches: z.array(z.string().trim()).default([]),
  divisions: z.array(z.string().trim()).default([]),
  subjects: z.array(ExtractedSubjectSchema).default([]),
  sessions: z.array(ExtractedSessionSchema).min(1, "At least one class session is required"),
  extraction_warnings: z.array(z.string().trim()).default([]),
});

export type ExtractedElectiveGroup = z.infer<typeof ExtractedElectiveGroupSchema>;
export type ExtractedSubject = z.infer<typeof ExtractedSubjectSchema>;
export type ExtractedSession = z.infer<typeof ExtractedSessionSchema>;
export type TimetableExtractionResult = z.infer<typeof TimetableExtractionSchema>;

export const ClassroomMappingInputSchema = z.object({
  original_room: z.string().trim().min(1, "Original room is required"),
  shifted_room: z.string().trim().min(1, "Shifted room is required"),
  confidence: ConfidenceLevelSchema.default("high"),
  uncertainty_reason: z.string().trim().nullable().optional(),
});

export const ClassroomNoticeExtractionSchema = z.object({
  title: z.string().trim().nullable().optional(),
  valid_from: z
    .string()
    .regex(DATE_REGEX, "Date must be YYYY-MM-DD")
    .nullable()
    .optional(),
  valid_until: z
    .string()
    .regex(DATE_REGEX, "Date must be YYYY-MM-DD")
    .nullable()
    .optional(),
  mappings: z.array(ClassroomMappingInputSchema).default([]),
  extraction_warnings: z.array(z.string().trim()).default([]),
});

export type ClassroomMappingInput = z.infer<typeof ClassroomMappingInputSchema>;
export type ClassroomNoticeExtractionResult = z.infer<
  typeof ClassroomNoticeExtractionSchema
>;

function nullIfEmpty(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => Number.parseInt(n, 10));
  return h * 60 + m;
}

interface ParsedTimeSlot {
  start_time: string;
  end_time: string;
}

function parseTimeSlots(rawSlots: unknown): ParsedTimeSlot[] {
  if (!Array.isArray(rawSlots)) return [];
  const slots: ParsedTimeSlot[] = [];
  for (const item of rawSlots) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const start =
      typeof rec.start_time === "string"
        ? normalizeTimeString(rec.start_time)
        : "";
    const end =
      typeof rec.end_time === "string" ? normalizeTimeString(rec.end_time) : "";
    if (TIME_REGEX.test(start) && TIME_REGEX.test(end) && end > start) {
      slots.push({ start_time: start, end_time: end });
    }
  }
  return slots.sort((a, b) => a.start_time.localeCompare(b.start_time));
}

/**
 * Normalizes raw LLM JSON output before running strict Zod validation.
 * Handles common formatting variations (12h times, day names, empty strings, duplicate batch tags)
 * and marks suspect time intervals or missing fields with uncertainty flags rather than crashing silently.
 */
export function parseAndNormalizeTimetableExtraction(
  raw: unknown
): TimetableExtractionResult {
  if (!raw || typeof raw !== "object") {
    throw new Error("AI extraction returned an invalid non-object payload.");
  }

  const obj = raw as Record<string, unknown>;
  const warnings = cleanStringArray(obj.extraction_warnings);
  const timeSlots = parseTimeSlots(obj.time_slots);

  const rawSessions = Array.isArray(obj.sessions) ? obj.sessions : [];
  const normalizedSessions = rawSessions
    .map((entry, idx) => {
      if (!entry || typeof entry !== "object") return null;
      const s = entry as Record<string, unknown>;

      const day = normalizeDayOfWeek(s.day_of_week);
      const start =
        typeof s.start_time === "string" ? normalizeTimeString(s.start_time) : "";
      const end =
        typeof s.end_time === "string" ? normalizeTimeString(s.end_time) : "";
      const abbr =
        typeof s.subject_abbreviation === "string"
          ? s.subject_abbreviation.trim()
          : "";

      if (!abbr || day === 0 || !TIME_REGEX.test(start) || !TIME_REGEX.test(end)) {
        warnings.push(
          `Skipped malformed extracted row #${idx + 1} (missing subject, day, or valid time).`
        );
        return null;
      }

      let confidence =
        s.confidence === "low" || s.confidence === "medium" || s.confidence === "high"
          ? s.confidence
          : "medium";
      let uncertaintyReason = nullIfEmpty(s.uncertainty_reason);

      if (end <= start) {
        warnings.push(
          `Row "${abbr}" had invalid time range (${start}–${end}); flagged for review.`
        );
        return null;
      }

      const originalRoom = nullIfEmpty(s.original_room);
      if (!originalRoom && confidence === "high") {
        confidence = "medium";
        uncertaintyReason = uncertaintyReason ?? "Classroom number was not detected.";
      }

      const electiveGroupCode = nullIfEmpty(s.elective_group_code);
      const applicableElectiveLabBatches = cleanStringArray(
        s.applicable_elective_lab_batches
      );
      const applicableCommonLabBatches = cleanStringArray(
        s.applicable_common_lab_batches
      );
      const applicableBatches = cleanStringArray(s.applicable_batches);

      const isCommonToAll =
        typeof s.is_common_to_all === "boolean"
          ? s.is_common_to_all
          : !electiveGroupCode &&
            applicableElectiveLabBatches.length === 0 &&
            applicableCommonLabBatches.length === 0 &&
            applicableBatches.length === 0;

      const rawClassType =
        typeof s.class_type === "string" ? s.class_type.toLowerCase().trim() : "lecture";
      const classType =
        rawClassType === "lecture" ||
        rawClassType === "practical" ||
        rawClassType === "tutorial" ||
        rawClassType === "other"
          ? rawClassType
          : "other";

      return {
        day_of_week: day,
        start_time: start,
        end_time: end,
        subject_abbreviation: abbr,
        subject_full_name: nullIfEmpty(s.subject_full_name),
        class_type: classType,
        original_room: originalRoom,
        professor_initials: nullIfEmpty(s.professor_initials),
        elective_group_code: electiveGroupCode,
        applicable_batches: applicableBatches,
        applicable_elective_lab_batches: applicableElectiveLabBatches,
        applicable_common_lab_batches: applicableCommonLabBatches,
        is_common_to_all: isCommonToAll,
        notes: nullIfEmpty(s.notes),
        confidence,
        uncertainty_reason: uncertaintyReason,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  // If time_slots were extracted and a single-period practical (< 80 mins) sits right before
  // a back-to-back contiguous slot (0-min gap) that has no sessions on that day,
  // extend ALL practical sessions sharing that cell together to span both periods.
  if (timeSlots.length >= 2) {
    const extensions = new Map<string, string>();

    for (const s of normalizedSessions) {
      if (s.class_type !== "practical") continue;
      const dur = toMinutes(s.end_time) - toMinutes(s.start_time);
      if (dur >= 80) continue;

      const cellKey = `${s.day_of_week}::${s.start_time}::${s.end_time}`;
      if (extensions.has(cellKey)) continue;

      const slotIdx = timeSlots.findIndex(
        (slot) => slot.start_time === s.start_time && slot.end_time === s.end_time
      );
      if (slotIdx === -1 || slotIdx + 1 >= timeSlots.length) continue;

      const nextSlot = timeSlots[slotIdx + 1];
      if (nextSlot.start_time !== s.end_time) continue; // separated by a break, not merged

      const nextSlotOccupied = normalizedSessions.some(
        (other) =>
          other.day_of_week === s.day_of_week &&
          other.start_time < nextSlot.end_time &&
          other.end_time > nextSlot.start_time
      );
      if (!nextSlotOccupied) {
        extensions.set(cellKey, nextSlot.end_time);
      }
    }

    if (extensions.size > 0) {
      for (const s of normalizedSessions) {
        if (s.class_type !== "practical") continue;
        const cellKey = `${s.day_of_week}::${s.start_time}::${s.end_time}`;
        const newEnd = extensions.get(cellKey);
        if (newEnd) {
          s.end_time = newEnd;
        }
      }
      warnings.push(
        "Extended single-period practical sessions into their contiguous empty second period (2-hour lab blocks). Please confirm timings in the preview."
      );
    }
  }

  // Sort sessions chronologically by weekday, start time, end time, and subject
  normalizedSessions.sort((a, b) => {
    if (a.day_of_week !== b.day_of_week) return a.day_of_week - b.day_of_week;
    const startCmp = a.start_time.localeCompare(b.start_time);
    if (startCmp !== 0) return startCmp;
    const endCmp = a.end_time.localeCompare(b.end_time);
    if (endCmp !== 0) return endCmp;
    return a.subject_abbreviation.localeCompare(b.subject_abbreviation);
  });

  // Derive or enrich elective_groups & common_lab_batches from sessions if omitted
  const electiveGroupMap = new Map<
    string,
    { code: string; name: string | null; lab_batches: Set<string> }
  >();

  if (Array.isArray(obj.elective_groups)) {
    for (const g of obj.elective_groups) {
      if (!g || typeof g !== "object") continue;
      const rec = g as Record<string, unknown>;
      const code = typeof rec.code === "string" ? rec.code.trim() : "";
      if (!code) continue;
      electiveGroupMap.set(code.toUpperCase(), {
        code,
        name: nullIfEmpty(rec.name),
        lab_batches: new Set(cleanStringArray(rec.lab_batches)),
      });
    }
  }

  const commonLabSet = new Set<string>(cleanStringArray(obj.common_lab_batches));

  for (const s of normalizedSessions) {
    if (s.elective_group_code) {
      const key = s.elective_group_code.toUpperCase();
      const existing = electiveGroupMap.get(key) ?? {
        code: s.elective_group_code,
        name: null,
        lab_batches: new Set<string>(),
      };
      for (const b of s.applicable_elective_lab_batches) {
        existing.lab_batches.add(b);
      }
      electiveGroupMap.set(key, existing);
    }
    for (const b of s.applicable_common_lab_batches) {
      commonLabSet.add(b);
    }
  }

  const rawSubjects = Array.isArray(obj.subjects) ? obj.subjects : [];
  const subjectMap = new Map<string, z.infer<typeof ExtractedSubjectSchema>>();

  for (const sub of rawSubjects) {
    if (!sub || typeof sub !== "object") continue;
    const r = sub as Record<string, unknown>;
    const abbr = typeof r.abbreviation === "string" ? r.abbreviation.trim() : "";
    if (!abbr) continue;
    const eGroup = nullIfEmpty(r.elective_group_code);
    subjectMap.set(`${abbr.toUpperCase()}::${eGroup?.toUpperCase() ?? ""}`, {
      abbreviation: abbr,
      full_name: nullIfEmpty(r.full_name),
      subject_type:
        r.subject_type === "elective" || eGroup ? "elective" : "common",
      elective_group_code: eGroup,
      professor_initials: nullIfEmpty(r.professor_initials),
    });
  }

  for (const s of normalizedSessions) {
    const key = `${s.subject_abbreviation.toUpperCase()}::${
      s.elective_group_code?.toUpperCase() ?? ""
    }`;
    if (!subjectMap.has(key)) {
      subjectMap.set(key, {
        abbreviation: s.subject_abbreviation,
        full_name: s.subject_full_name ?? null,
        subject_type: s.elective_group_code ? "elective" : "common",
        elective_group_code: s.elective_group_code ?? null,
        professor_initials: s.professor_initials ?? null,
      });
    }
  }

  const candidate = {
    title: nullIfEmpty(obj.title) ?? "Academic Timetable",
    department: nullIfEmpty(obj.department),
    branch: nullIfEmpty(obj.branch),
    academic_term: nullIfEmpty(obj.academic_term),
    academic_year: nullIfEmpty(obj.academic_year),
    elective_groups: Array.from(electiveGroupMap.values()).map((g) => ({
      code: g.code,
      name: g.name,
      lab_batches: Array.from(g.lab_batches).sort(),
    })),
    common_lab_batches: Array.from(commonLabSet).sort(),
    divisions: cleanStringArray(obj.divisions),
    subjects: Array.from(subjectMap.values()),
    sessions: normalizedSessions,
    extraction_warnings: warnings,
  };

  return TimetableExtractionSchema.parse(candidate);
}

export function parseAndNormalizeClassroomNotice(
  raw: unknown
): ClassroomNoticeExtractionResult {
  if (!raw || typeof raw !== "object") {
    throw new Error("AI extraction returned an invalid classroom notice payload.");
  }

  const obj = raw as Record<string, unknown>;
  const warnings = cleanStringArray(obj.extraction_warnings);
  const rawMappings = Array.isArray(obj.mappings) ? obj.mappings : [];

  const mappings = rawMappings
    .map((m) => {
      if (!m || typeof m !== "object") return null;
      const r = m as Record<string, unknown>;
      const orig = nullIfEmpty(r.original_room);
      const shifted = nullIfEmpty(r.shifted_room);
      if (!orig || !shifted) return null;
      const confidence =
        r.confidence === "low" || r.confidence === "medium" || r.confidence === "high"
          ? r.confidence
          : "high";
      return {
        original_room: orig,
        shifted_room: shifted,
        confidence,
        uncertainty_reason: nullIfEmpty(r.uncertainty_reason),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const validFrom = nullIfEmpty(obj.valid_from);
  const validUntil = nullIfEmpty(obj.valid_until);

  return ClassroomNoticeExtractionSchema.parse({
    title: nullIfEmpty(obj.title),
    valid_from: validFrom && DATE_REGEX.test(validFrom) ? validFrom : null,
    valid_until: validUntil && DATE_REGEX.test(validUntil) ? validUntil : null,
    mappings,
    extraction_warnings: warnings,
  });
}
