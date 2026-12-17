import { describe, expect, it } from "vitest";
import {
  normalizeDayOfWeek,
  normalizeTimeString,
  parseAndNormalizeClassroomNotice,
  parseAndNormalizeTimetableExtraction,
} from "@/lib/ai/schemas";

describe("AI Timetable Extraction Schema & Normalization", () => {
  it("normalizes 12-hour times, HH:MM:SS, and weekday names", () => {
    expect(normalizeTimeString("9:50 AM")).toBe("09:50");
    expect(normalizeTimeString("1:30 PM")).toBe("13:30");
    expect(normalizeTimeString("09:50:00")).toBe("09:50");
    expect(normalizeDayOfWeek("Monday")).toBe(1);
    expect(normalizeDayOfWeek("Fri")).toBe(5);
    expect(normalizeDayOfWeek(3)).toBe(3);
  });

  it("handles merged periods, multi-batch cells, and dynamic elective derivation", () => {
    const raw = {
      title: "Sem 6 CSE Timetable",
      department: "Computer Science",
      sessions: [
        {
          day_of_week: "Monday",
          start_time: "09:50",
          end_time: "11:40", // 2-period merged lab
          subject_abbreviation: "CC",
          class_type: "practical",
          original_room: "W5066",
          professor_initials: "AS",
          applicable_common_lab_batches: ["A1", "A1 "],
          confidence: "high",
        },
        {
          day_of_week: 1,
          start_time: "11:40",
          end_time: "12:35",
          subject_abbreviation: "DL",
          class_type: "practical",
          original_room: null,
          professor_initials: "MK",
          elective_group_code: "DL",
          applicable_elective_lab_batches: ["DL3"],
          confidence: "high",
        },
        {
          day_of_week: 1,
          start_time: "11:40",
          end_time: "12:35",
          subject_abbreviation: "HCI",
          class_type: "practical",
          original_room: "W304",
          elective_group_code: "HCI",
          applicable_elective_lab_batches: ["HCI2"],
          confidence: "high",
        },
      ],
    };

    const result = parseAndNormalizeTimetableExtraction(raw);
    expect(result.sessions).toHaveLength(3);
    expect(result.common_lab_batches).toEqual(["A1"]);
    expect(result.elective_groups.map((g) => g.code).sort()).toEqual([
      "DL",
      "HCI",
    ]);

    // Missing room should downgrade confidence to medium and add uncertainty reason
    const dlSession = result.sessions[1];
    expect(dlSession.confidence).toBe("medium");
    expect(dlSession.uncertainty_reason).toContain("Classroom");
  });

  it("skips malformed OCR rows and invalid time ranges with warnings", () => {
    const raw = {
      sessions: [
        {
          day_of_week: 2,
          start_time: "14:00",
          end_time: "13:00", // invalid: end before start
          subject_abbreviation: "BAD",
          class_type: "lecture",
        },
        {
          day_of_week: 2,
          start_time: "10:00",
          end_time: "11:00",
          subject_abbreviation: "OS",
          class_type: "lecture",
          original_room: "W402",
          is_common_to_all: true,
        },
      ],
    };

    const result = parseAndNormalizeTimetableExtraction(raw);
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0].subject_abbreviation).toBe("OS");
    expect(result.extraction_warnings.length).toBeGreaterThan(0);
  });

  it("extends all parallel batch lines in a 1-slot practical cell into the contiguous empty second slot", () => {
    const raw = {
      time_slots: [
        { start_time: "07:45", end_time: "08:40" },
        { start_time: "08:40", end_time: "09:35" },
        { start_time: "09:50", end_time: "10:45" },
      ],
      sessions: [
        {
          day_of_week: 2,
          start_time: "07:45",
          end_time: "08:40",
          subject_abbreviation: "DL",
          class_type: "practical",
          original_room: "W507",
          elective_group_code: "DL",
          applicable_elective_lab_batches: ["DL3"],
        },
        {
          day_of_week: 2,
          start_time: "07:45",
          end_time: "08:40",
          subject_abbreviation: "HCI",
          class_type: "practical",
          original_room: "W5065",
          elective_group_code: "HCI",
          applicable_elective_lab_batches: ["HCI2"],
        },
        {
          day_of_week: 2,
          start_time: "09:50",
          end_time: "10:45",
          subject_abbreviation: "HCI",
          class_type: "lecture",
          original_room: "W406",
          elective_group_code: "HCI",
        },
      ],
    };

    const result = parseAndNormalizeTimetableExtraction(raw);
    expect(result.sessions[0].start_time).toBe("07:45");
    expect(result.sessions[0].end_time).toBe("09:35");
    expect(result.sessions[1].start_time).toBe("07:45");
    expect(result.sessions[1].end_time).toBe("09:35");
  });

  it("throws when zero valid sessions remain", () => {
    expect(() =>
      parseAndNormalizeTimetableExtraction({ sessions: [] })
    ).toThrow();
  });

  it("normalizes classroom notice mappings and dates", () => {
    const notice = parseAndNormalizeClassroomNotice({
      title: "Shift Notice",
      valid_from: "2026-12-21",
      valid_until: "2026-12-25",
      mappings: [
        { original_room: " W301 ", shifted_room: "D103" },
        { original_room: "", shifted_room: "D104" },
      ],
    });

    expect(notice.mappings).toHaveLength(1);
    expect(notice.mappings[0].original_room).toBe("W301");
    expect(notice.valid_from).toBe("2026-12-21");
  });
});
