import { describe, expect, it, vi } from "vitest";
import {
  dispatchDailyEmailForUser,
  isWithinDeliveryWindow,
} from "@/lib/cron/daily-dispatch";
import type { StudentPreferencesRecord } from "@/types/database";

const PREFS: StudentPreferencesRecord = {
  id: "p1",
  user_id: "u1",
  selected_elective_code: null,
  selected_elective_lab_batch: null,
  selected_common_lab_batch: null,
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

describe("Daily Cron Scheduling & Idempotency", () => {
  it("matches 07:00 AM IST (01:30 UTC) on weekdays and rejects out-of-window times", () => {
    // 07:00 IST Monday
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:30:00.000Z"), PREFS)
    ).toEqual({
      shouldRun: true,
      reason: "due",
      dateIso: "2026-12-21",
      dayOfWeek: 1,
    });

    // 07:05 IST Monday (within 15-min tolerance)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:35:00.000Z"), PREFS)
        .shouldRun
    ).toBe(true);

    // 06:59 IST Monday (too early)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:29:00.000Z"), PREFS)
        .shouldRun
    ).toBe(false);

    // 07:15 IST Monday (past window)
    expect(
      isWithinDeliveryWindow(new Date("2026-12-21T01:45:00.000Z"), PREFS)
        .shouldRun
    ).toBe(false);
  });

  it("skips Saturday and Sunday in Asia/Kolkata", () => {
    // 07:00 IST Saturday
    const sat = isWithinDeliveryWindow(
      new Date("2026-12-19T01:30:00.000Z"),
      PREFS
    );
    expect(sat.shouldRun).toBe(false);
    expect(sat.reason).toBe("skipped_weekend");

    // 07:00 IST Sunday
    const sun = isWithinDeliveryWindow(
      new Date("2026-12-20T01:30:00.000Z"),
      PREFS
    );
    expect(sun.shouldRun).toBe(false);
    expect(sun.reason).toBe("skipped_weekend");
  });

  it("prevents duplicate daily emails when idempotency unique index rejects insert", async () => {
    const sendFn = vi.fn();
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
    } as unknown as Parameters<typeof dispatchDailyEmailForUser>[0]["admin"];

    const outcome = await dispatchDailyEmailForUser({
      admin: fakeAdmin,
      preferences: PREFS,
      now: new Date("2026-12-21T01:30:00.000Z"),
      sendFn,
    });

    expect(outcome.status).toBe("already_sent");
    expect(sendFn).not.toHaveBeenCalled();
  });

  it("records failed status on Resend error so retries can succeed later", async () => {
    const updatePayloads: Array<Record<string, unknown>> = [];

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
              updatePayloads.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
        }
        return emptyQuery;
      },
    } as unknown as Parameters<typeof dispatchDailyEmailForUser>[0]["admin"];

    const outcome = await dispatchDailyEmailForUser({
      admin: fakeAdmin,
      preferences: PREFS,
      now: new Date("2026-12-21T01:30:00.000Z"),
      sendFn: async () => {
        throw new Error("Resend 503 outage");
      },
    });

    expect(outcome.status).toBe("failed");
    expect(outcome.detail).toContain("Resend 503 outage");
    expect(updatePayloads[0]).toEqual({
      status: "failed",
      error_message: "Resend 503 outage",
    });
  });
});
