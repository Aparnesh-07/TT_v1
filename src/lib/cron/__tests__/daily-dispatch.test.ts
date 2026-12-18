import { describe, expect, it } from "vitest";
import {
  isWithinDeliveryWindow,
  prepareDailyEmailForUser,
  prepareDailyEmailsForOwner,
  recordDeliveryOutcome,
} from "@/lib/cron/daily-dispatch";
import type { StudentPreferencesRecord } from "@/types/database";

const PREFS: StudentPreferencesRecord = {
  id: "p1",
  user_id: "u1",
  selected_elective_code: null,
  selected_elective_lab_batch: null,
  selected_common_lab_batch: null,
  selected_division: null,
  delivery_email: "student@gmail.com",
  delivery_time: "07:00:00",
  timezone: "Asia/Kolkata",
  delivery_days: [1, 2, 3, 4, 5],
  auto_apply_room_changes: true,
  email_enabled: true,
  created_at: "",
  updated_at: "",
};

describe("Google Apps Script Daily Dispatch & Idempotency", () => {
  it("matches the 07:00-07:59 IST window on weekdays and rejects outside hours", () => {
    // 07:00 IST Monday (01:30 UTC)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:30:00.000Z"), PREFS)
    ).toEqual({
      shouldRun: true,
      reason: "due",
      dateIso: "2026-12-21",
      dayOfWeek: 1,
    });

    // 07:45 IST Monday (within 60-min Apps Script hour trigger window)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T02:15:00.000Z"), PREFS)
        .shouldRun
    ).toBe(true);

    // 06:59 IST Monday (too early)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:29:00.000Z"), PREFS)
        .shouldRun
    ).toBe(false);

    // 08:00 IST Monday (past window)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T02:30:00.000Z"), PREFS)
        .shouldRun
    ).toBe(false);
  });

  it("skips Saturday and Sunday in Asia/Kolkata", () => {
    const sat = isWithinDeliveryWindow(
      new Date("2026-12-19T01:30:00.000Z"),
      PREFS
    );
    expect(sat.shouldRun).toBe(false);
    expect(sat.reason).toBe("skipped_weekend");

    const sun = isWithinDeliveryWindow(
      new Date("2026-12-20T01:30:00.000Z"),
      PREFS
    );
    expect(sun.shouldRun).toBe(false);
    expect(sun.reason).toBe("skipped_weekend");
  });

  it("prevents duplicate daily emails when idempotency unique index rejects insert", async () => {
    const emptyQuery = {
      select: () => emptyQuery,
      eq: () => emptyQuery,
      order: () => emptyQuery,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
        resolve({ data: [], error: null }),
    };

    const fakeAdmin = {
      from: (table: string) => {
        if (table === "email_delivery_logs") {
          return {
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: null,
                  error: { code: "23505", message: "duplicate key value" },
                }),
              }),
            }),
          };
        }
        return emptyQuery;
      },
    } as unknown as Parameters<typeof prepareDailyEmailForUser>[0]["admin"];

    const outcome = await prepareDailyEmailForUser({
      admin: fakeAdmin,
      preferences: PREFS,
      now: new Date("2026-12-21T01:30:00.000Z"),
    });

    expect(outcome.status).toBe("already_sent");
  });

  it("prepares rendered payload and records MailApp failure or success cleanly", async () => {
    const logUpdates: Array<Record<string, unknown>> = [];

    const emptyQuery = {
      select: () => emptyQuery,
      eq: () => emptyQuery,
      order: () => emptyQuery,
      maybeSingle: async () => ({ data: null, error: null }),
      then: (
        resolve: (val: { data: unknown[]; error: null }) => void
      ) => resolve({ data: [], error: null }),
    };

    const fakeAdmin = {
      from: (table: string) => {
        if (table === "email_delivery_logs") {
          return {
            insert: () => ({
              select: () => ({
                single: async () => ({ data: { id: "log-1" }, error: null }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              logUpdates.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        return emptyQuery;
      },
    } as unknown as Parameters<typeof prepareDailyEmailForUser>[0]["admin"];

    const prepared = await prepareDailyEmailForUser({
      admin: fakeAdmin,
      preferences: PREFS,
      now: new Date("2026-12-21T01:30:00.000Z"),
    });

    expect(prepared.status).toBe("ready");
    if (prepared.status === "ready") {
      expect(prepared.delivery.logId).toBe("log-1");
      expect(prepared.delivery.recipient).toBe("student@gmail.com");
      expect(prepared.delivery.subject).toBe("No Classes Today");
      expect(prepared.delivery.html).toContain("No Classes Today");
    }

    await recordDeliveryOutcome({
      admin: fakeAdmin,
      logId: "log-1",
      status: "failed",
      errorMessage: "MailApp quota exceeded",
    });

    expect(logUpdates.at(-1)).toEqual({
      status: "failed",
      provider_message_id: null,
      error_message: "MailApp quota exceeded",
    });
  });

  it("prepares personalized payloads for owner and enabled shared recipients", async () => {
    let logSeq = 0;
    const ownerTableData: Record<string, unknown[]> = {
      timetables: [
        {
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
      ],
      elective_groups: [
        { id: "eg-dl", timetable_id: "tt-1", code: "DL", name: "Deep Learning", created_at: "" },
        { id: "eg-hci", timetable_id: "tt-1", code: "HCI", name: "HCI", created_at: "" },
      ],
      timetable_batches: [],
      subjects: [
        { id: "s-dl", timetable_id: "tt-1", abbreviation: "DL", full_name: null, subject_type: "elective", elective_group_id: "eg-dl", professor_initials: "VUP", created_at: "" },
        { id: "s-hci", timetable_id: "tt-1", abbreviation: "HCI", full_name: null, subject_type: "elective", elective_group_id: "eg-hci", professor_initials: "DR", created_at: "" },
      ],
      class_sessions: [
        {
          id: "cs-1",
          timetable_id: "tt-1",
          subject_id: "s-dl",
          day_of_week: 1,
          start_time: "08:40:00",
          end_time: "09:35:00",
          original_room: "W404",
          class_type: "lecture",
          professor_initials: "VUP",
          elective_group_id: "eg-dl",
          applicable_batches: [],
          applicable_elective_lab_batches: [],
          applicable_common_lab_batches: [],
          is_common_to_all: false,
          notes: null,
          created_at: "",
        },
        {
          id: "cs-2",
          timetable_id: "tt-1",
          subject_id: "s-hci",
          day_of_week: 1,
          start_time: "08:40:00",
          end_time: "09:35:00",
          original_room: "W406",
          class_type: "lecture",
          professor_initials: "DR",
          elective_group_id: "eg-hci",
          applicable_batches: [],
          applicable_elective_lab_batches: [],
          applicable_common_lab_batches: [],
          is_common_to_all: false,
          notes: null,
          created_at: "",
        },
      ],
      classroom_change_notices: [],
      submissions: [],
      email_recipients: [
        {
          id: "rec-1",
          user_id: "u1",
          name: "Rohan",
          email: "rohan@gmail.com",
          selected_elective_code: "HCI",
          selected_elective_lab_batch: "HCI2",
          selected_common_lab_batch: "A2",
          selected_division: null,
          include_submissions: false,
          email_enabled: true,
          created_at: "",
          updated_at: "",
        },
      ],
    };

    const makeQuery = (table: string) => {
      const rows = ownerTableData[table] ?? [];
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: { data: unknown[]; error: null }) => void) =>
          resolve({ data: rows, error: null }),
      };
      return chain;
    };

    const fakeAdmin = {
      from: (table: string) => {
        if (table === "email_delivery_logs") {
          return {
            insert: () => ({
              select: () => ({
                single: async () => ({
                  data: { id: `log-${++logSeq}` },
                  error: null,
                }),
              }),
            }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        return makeQuery(table);
      },
    } as unknown as Parameters<typeof prepareDailyEmailsForOwner>[0]["admin"];

    const ownerPrefs: StudentPreferencesRecord = {
      ...PREFS,
      selected_elective_code: "DL",
    };

    const outcomes = await prepareDailyEmailsForOwner({
      admin: fakeAdmin,
      preferences: ownerPrefs,
      now: new Date("2026-12-21T01:30:00.000Z"),
    });

    expect(outcomes).toHaveLength(2);
    expect(outcomes[0].status).toBe("ready");
    expect(outcomes[1].status).toBe("ready");
    if (outcomes[0].status === "ready" && outcomes[1].status === "ready") {
      expect(outcomes[0].delivery.recipient).toBe("student@gmail.com");
      expect(outcomes[0].delivery.html).toContain("W404");
      expect(outcomes[0].delivery.html).not.toContain("W406");

      expect(outcomes[1].delivery.recipient).toBe("rohan@gmail.com");
      expect(outcomes[1].delivery.html).toContain("Good morning, Rohan!");
      expect(outcomes[1].delivery.html).toContain("W406");
      expect(outcomes[1].delivery.html).not.toContain("W404");
    }
  });
});
