import { describe, expect, it } from "vitest";
import {
  isWithinDeliveryWindow,
  prepareDailyEmailForUser,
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
        throw new Error(`Unexpected table query: ${table}`);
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
});
