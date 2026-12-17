import { describe, expect, it } from "vitest";
import {
  extractDynamicBatchOptions,
  filterSessionsForDay,
  type BatchPrefsLike,
} from "@/lib/timetable/filter";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";

function buildSampleBundle(): ActiveTimetableBundle {
  return {
    timetable: {
      id: "tt-1",
      user_id: "user-1",
      title: "Sem 6 Timetable",
      department: "CSE",
      branch: "AI",
      academic_term: "Even",
      academic_year: "2026",
      source_file_path: null,
      source_file_type: null,
      is_active: true,
      created_at: "",
      updated_at: "",
    },
    electiveGroups: [
      { id: "eg-dl", timetable_id: "tt-1", code: "DL", name: "Deep Learning", created_at: "" },
      { id: "eg-hci", timetable_id: "tt-1", code: "HCI", name: "Human Computer Interaction", created_at: "" },
      { id: "eg-map", timetable_id: "tt-1", code: "MAP", name: "Mobile App Prog", created_at: "" },
      { id: "eg-gt", timetable_id: "tt-1", code: "GT", name: "Game Theory", created_at: "" },
    ],
    batches: [
      { id: "b1", timetable_id: "tt-1", batch_type: "elective_lab", batch_code: "DL1", elective_group_id: "eg-dl", created_at: "" },
      { id: "b2", timetable_id: "tt-1", batch_type: "elective_lab", batch_code: "DL3", elective_group_id: "eg-dl", created_at: "" },
      { id: "b3", timetable_id: "tt-1", batch_type: "elective_lab", batch_code: "HCI2", elective_group_id: "eg-hci", created_at: "" },
      { id: "b4", timetable_id: "tt-1", batch_type: "common_lab", batch_code: "A1", elective_group_id: null, created_at: "" },
      { id: "b5", timetable_id: "tt-1", batch_type: "common_lab", batch_code: "A2", elective_group_id: null, created_at: "" },
      { id: "b6", timetable_id: "tt-1", batch_type: "common_lab", batch_code: "A3", elective_group_id: null, created_at: "" },
    ],
    subjects: [
      { id: "sub-cc", timetable_id: "tt-1", abbreviation: "CC", full_name: "Cloud Computing", subject_type: "common", elective_group_id: null, professor_initials: "AS", created_at: "" },
      { id: "sub-asd", timetable_id: "tt-1", abbreviation: "ASD", full_name: "Agile Software Dev", subject_type: "common", elective_group_id: null, professor_initials: "DV", created_at: "" },
      { id: "sub-dl", timetable_id: "tt-1", abbreviation: "DL", full_name: "Deep Learning", subject_type: "elective", elective_group_id: "eg-dl", professor_initials: "MK", created_at: "" },
      { id: "sub-hci", timetable_id: "tt-1", abbreviation: "HCI", full_name: "Human Computer Interaction", subject_type: "elective", elective_group_id: "eg-hci", professor_initials: "PR", created_at: "" },
    ],
    sessions: [
      // Common lab A1 at 09:50
      {
        id: "s1",
        timetable_id: "tt-1",
        subject_id: "sub-cc",
        day_of_week: 1,
        start_time: "09:50:00",
        end_time: "11:40:00",
        original_room: "W5066",
        class_type: "practical",
        professor_initials: "AS",
        elective_group_id: null,
        applicable_batches: [],
        applicable_elective_lab_batches: [],
        applicable_common_lab_batches: ["A1"],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
      // Common lab A2 at same slot (must be excluded when A1 selected)
      {
        id: "s2",
        timetable_id: "tt-1",
        subject_id: "sub-cc",
        day_of_week: 1,
        start_time: "09:50:00",
        end_time: "11:40:00",
        original_room: "W5067",
        class_type: "practical",
        professor_initials: "RK",
        elective_group_id: null,
        applicable_batches: [],
        applicable_elective_lab_batches: [],
        applicable_common_lab_batches: ["A2"],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
      // Common lecture for everyone at 12:35
      {
        id: "s3",
        timetable_id: "tt-1",
        subject_id: "sub-asd",
        day_of_week: 1,
        start_time: "12:35:00",
        end_time: "13:30:00",
        original_room: "W402",
        class_type: "lecture",
        professor_initials: "DV",
        elective_group_id: null,
        applicable_batches: [],
        applicable_elective_lab_batches: [],
        applicable_common_lab_batches: [],
        is_common_to_all: true,
        notes: null,
        created_at: "",
      },
      // Elective DL lecture at 13:30
      {
        id: "s4",
        timetable_id: "tt-1",
        subject_id: "sub-dl",
        day_of_week: 1,
        start_time: "13:30:00",
        end_time: "14:25:00",
        original_room: "W301",
        class_type: "lecture",
        professor_initials: "MK",
        elective_group_id: "eg-dl",
        applicable_batches: [],
        applicable_elective_lab_batches: [],
        applicable_common_lab_batches: [],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
      // Elective HCI lecture at 13:30 (must be excluded when DL selected)
      {
        id: "s5",
        timetable_id: "tt-1",
        subject_id: "sub-hci",
        day_of_week: 1,
        start_time: "13:30:00",
        end_time: "14:25:00",
        original_room: "W302",
        class_type: "lecture",
        professor_initials: "PR",
        elective_group_id: "eg-hci",
        applicable_batches: [],
        applicable_elective_lab_batches: [],
        applicable_common_lab_batches: [],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
      // Elective DL3 lab at 14:30
      {
        id: "s6",
        timetable_id: "tt-1",
        subject_id: "sub-dl",
        day_of_week: 1,
        start_time: "14:30:00",
        end_time: "16:20:00",
        original_room: "W501",
        class_type: "practical",
        professor_initials: "MK",
        elective_group_id: "eg-dl",
        applicable_batches: [],
        applicable_elective_lab_batches: ["DL3"],
        applicable_common_lab_batches: [],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
      // Elective DL1 lab at 14:30 (must be excluded when DL3 selected)
      {
        id: "s7",
        timetable_id: "tt-1",
        subject_id: "sub-dl",
        day_of_week: 1,
        start_time: "14:30:00",
        end_time: "16:20:00",
        original_room: "W502",
        class_type: "practical",
        professor_initials: "MK",
        elective_group_id: "eg-dl",
        applicable_batches: [],
        applicable_elective_lab_batches: ["DL1"],
        applicable_common_lab_batches: [],
        is_common_to_all: false,
        notes: null,
        created_at: "",
      },
    ],
  };
}

describe("Elective and Lab Batch Filtering", () => {
  it("extracts dynamic elective groups and batch options without hardcoding", () => {
    const bundle = buildSampleBundle();
    const options = extractDynamicBatchOptions(bundle);
    expect(options.electives.map((e) => e.code)).toEqual([
      "DL",
      "GT",
      "HCI",
      "MAP",
    ]);
    expect(options.electives.find((e) => e.code === "DL")?.labBatches).toEqual([
      "DL1",
      "DL3",
    ]);
    expect(options.commonLabBatches).toEqual(["A1", "A2", "A3"]);
  });

  it("includes only selected elective, elective lab batch, common lab batch, and common lectures", () => {
    const bundle = buildSampleBundle();
    const prefs: BatchPrefsLike = {
      selected_elective_code: "DL",
      selected_elective_lab_batch: "DL3",
      selected_common_lab_batch: "A1",
      selected_division: null,
    };

    const monday = filterSessionsForDay(bundle, prefs, 1);
    expect(monday.map((m) => m.session.id)).toEqual(["s1", "s3", "s4", "s6"]);
  });

  it("does not use substring matching (e.g. A1 must not match A10)", () => {
    const bundle = buildSampleBundle();
    bundle.sessions[0].applicable_common_lab_batches = ["A10"];
    const prefs: BatchPrefsLike = {
      selected_elective_code: "DL",
      selected_elective_lab_batch: "DL3",
      selected_common_lab_batch: "A1",
      selected_division: null,
    };

    const monday = filterSessionsForDay(bundle, prefs, 1);
    expect(monday.map((m) => m.session.id)).not.toContain("s1");
  });

  it("updates filtered output immediately when preferences change", () => {
    const bundle = buildSampleBundle();
    const hciPrefs: BatchPrefsLike = {
      selected_elective_code: "HCI",
      selected_elective_lab_batch: "HCI2",
      selected_common_lab_batch: "A2",
      selected_division: null,
    };

    const monday = filterSessionsForDay(bundle, hciPrefs, 1);
    expect(monday.map((m) => m.session.id)).toEqual(["s2", "s3", "s5"]);
  });

  it("excludes all electives when no elective is selected, keeping common classes", () => {
    const bundle = buildSampleBundle();
    const prefs: BatchPrefsLike = {
      selected_elective_code: null,
      selected_elective_lab_batch: null,
      selected_common_lab_batch: "A1",
      selected_division: null,
    };

    const monday = filterSessionsForDay(bundle, prefs, 1);
    expect(monday.map((m) => m.session.id)).toEqual(["s1", "s3"]);
  });
});
