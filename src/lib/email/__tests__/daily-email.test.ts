import { describe, expect, it } from "vitest";
import { buildDailySchedulePlan } from "@/lib/email/daily-schedule";
import { renderDailyEmail } from "@/lib/email/template";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
import type { NoticeWithMappings } from "@/lib/classroom/resolver";
import type {
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

const BASE_PREFS: StudentPreferencesRecord = {
  id: "pref-1",
  user_id: "u1",
  selected_elective_code: "DL",
  selected_elective_lab_batch: "DL3",
  selected_common_lab_batch: "A1",
  selected_division: null,
  delivery_email: "student@example.com",
  delivery_time: "07:00:00",
  timezone: "Asia/Kolkata",
  delivery_days: [1, 2, 3, 4, 5],
  auto_apply_room_changes: true,
  email_enabled: true,
  created_at: "",
  updated_at: "",
};

const BUNDLE: ActiveTimetableBundle = {
  timetable: {
    id: "tt-1",
    user_id: "u1",
    title: "Sem 6",
    department: null,
    branch: null,
    academic_term: null,
    academic_year: null,
    source_file_path: null,
    source_file_type: null,
    is_active: true,
    created_at: "",
    updated_at: "",
  },
  electiveGroups: [
    { id: "eg-dl", timetable_id: "tt-1", code: "DL", name: "Deep Learning", created_at: "" },
    { id: "eg-gt", timetable_id: "tt-1", code: "GT", name: "Game Theory", created_at: "" },
  ],
  batches: [],
  subjects: [
    { id: "sub-cc", timetable_id: "tt-1", abbreviation: "CC", full_name: "Cloud Computing", subject_type: "common", elective_group_id: null, professor_initials: "AS", created_at: "" },
    { id: "sub-asd", timetable_id: "tt-1", abbreviation: "ASD", full_name: "Agile Software Dev", subject_type: "common", elective_group_id: null, professor_initials: "DV", created_at: "" },
    { id: "sub-gt", timetable_id: "tt-1", abbreviation: "GT", full_name: "Game Theory", subject_type: "elective", elective_group_id: "eg-gt", professor_initials: "ZZ", created_at: "" },
  ],
  sessions: [
    // Out of order intentionally to test chronological sorting
    {
      id: "s-asd",
      timetable_id: "tt-1",
      subject_id: "sub-asd",
      day_of_week: 1, // Monday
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
    {
      id: "s-cc",
      timetable_id: "tt-1",
      subject_id: "sub-cc",
      day_of_week: 1, // Monday
      start_time: "09:50:00",
      end_time: "11:40:00",
      original_room: "W301",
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
    {
      id: "s-gt",
      timetable_id: "tt-1",
      subject_id: "sub-gt",
      day_of_week: 1,
      start_time: "14:30:00",
      end_time: "15:25:00",
      original_room: "W303",
      class_type: "lecture",
      professor_initials: "ZZ",
      elective_group_id: "eg-gt",
      applicable_batches: [],
      applicable_elective_lab_batches: [],
      applicable_common_lab_batches: [],
      is_common_to_all: false,
      notes: null,
      created_at: "",
    },
  ],
};

const NOTICES: NoticeWithMappings[] = [
  {
    id: "n1",
    user_id: "u1",
    title: "Room Shift",
    source_file_path: null,
    valid_from: "2026-12-21",
    valid_until: "2026-12-25",
    created_at: "",
    updated_at: "",
    mappings: [
      { id: "m1", notice_id: "n1", original_room: "W301", shifted_room: "D103" },
    ],
  },
];

const SUBMISSIONS: SubmissionRecord[] = [
  {
    id: "sub1",
    user_id: "u1",
    subject_id: null,
    class_session_id: null,
    subject_label: "Data Communication",
    title: "Practical 1",
    deadline_date: "2026-12-21",
    deadline_time: null,
    status: "pending",
    notes: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "sub2",
    user_id: "u1",
    subject_id: null,
    class_session_id: null,
    subject_label: "Done Lab",
    title: "Already Completed",
    deadline_date: "2026-12-21",
    deadline_time: null,
    status: "completed",
    notes: null,
    created_at: "",
    updated_at: "",
  },
];

describe("Daily Schedule & Email Rendering", () => {
  it("builds chronological schedule, filters electives, resolves shifted rooms, and includes due submissions", () => {
    // 2026-12-21 07:00 IST = 2026-12-21T01:30:00Z (Monday)
    const mondayMorning = new Date("2026-12-21T01:30:00.000Z");

    const plan = buildDailySchedulePlan({
      bundle: BUNDLE,
      preferences: BASE_PREFS,
      notices: NOTICES,
      submissions: SUBMISSIONS,
      now: mondayMorning,
    });

    expect(plan.dateIso).toBe("2026-12-21");
    expect(plan.dayOfWeek).toBe(1);
    expect(plan.isWeekend).toBe(false);
    expect(plan.classes.map((c) => c.subjectAbbreviation)).toEqual(["CC", "ASD"]);
    expect(plan.classes[0].classroom.displayRoom).toBe("D103");
    expect(plan.classes[0].classroom.isShifted).toBe(true);
    expect(plan.submissionsDueToday).toHaveLength(1);
    expect(plan.submissionsDueToday[0].title).toBe("Practical 1");

    const email = renderDailyEmail(plan);
    expect(email.kind).toBe("classes");
    expect(email.subject).toContain("Monday");
    expect(email.subject).toContain("21 December");
    expect(email.html).toContain("D103");
    expect(email.html).toContain("Shifted from W301");
    expect(email.html).toContain("Practical 1");
    expect(email.html).not.toContain("GT");
    expect(email.html).not.toContain("Already Completed");
    expect(email.text).toContain("09:50 – 11:40");
    expect(email.text).toContain("TODAY'S SUBMISSIONS");
  });

  it("renders No Classes Today email on a weekday with zero scheduled classes", () => {
    // 2026-12-22 07:00 IST = Tuesday (no classes in sample bundle)
    const tuesdayMorning = new Date("2026-12-22T01:30:00.000Z");

    const plan = buildDailySchedulePlan({
      bundle: BUNDLE,
      preferences: BASE_PREFS,
      notices: NOTICES,
      submissions: [],
      now: tuesdayMorning,
    });

    expect(plan.isWeekend).toBe(false);
    expect(plan.classes).toHaveLength(0);

    const email = renderDailyEmail(plan);
    expect(email.kind).toBe("no_classes");
    expect(email.subject).toBe("No Classes Today");
    expect(email.text).toContain("You don't have any scheduled classes today.");
    expect(email.html).toContain("No Classes Today");
  });

  it("identifies Saturday and Sunday as weekend in Asia/Kolkata", () => {
    // 2026-12-19 07:00 IST = Saturday
    const saturday = new Date("2026-12-19T01:30:00.000Z");
    const satPlan = buildDailySchedulePlan({
      bundle: BUNDLE,
      preferences: BASE_PREFS,
      notices: [],
      submissions: [],
      now: saturday,
    });
    expect(satPlan.dayOfWeek).toBe(6);
    expect(satPlan.isWeekend).toBe(true);
    expect(satPlan.isDeliveryDay).toBe(false);

    // 2026-12-20 07:00 IST = Sunday
    const sunday = new Date("2026-12-20T01:30:00.000Z");
    const sunPlan = buildDailySchedulePlan({
      bundle: BUNDLE,
      preferences: BASE_PREFS,
      notices: [],
      submissions: [],
      now: sunday,
    });
    expect(sunPlan.dayOfWeek).toBe(7);
    expect(sunPlan.isWeekend).toBe(true);
    expect(sunPlan.isDeliveryDay).toBe(false);
  });
});
