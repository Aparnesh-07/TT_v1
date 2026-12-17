import { describe, expect, it } from "vitest";
import {
  getActiveNoticesForDate,
  resolveClassroomForDate,
  type NoticeWithMappings,
} from "@/lib/classroom/resolver";

const NOTICE_1: NoticeWithMappings = {
  id: "n1",
  user_id: "u1",
  title: "Midterm Week 1 Shift",
  source_file_path: null,
  valid_from: "2026-12-21",
  valid_until: "2026-12-24",
  created_at: "",
  updated_at: "",
  mappings: [
    { id: "m1", notice_id: "n1", original_room: "W301", shifted_room: "D103" },
    { id: "m2", notice_id: "n1", original_room: "W304", shifted_room: "D205B" },
  ],
};

const NOTICE_2: NoticeWithMappings = {
  id: "n2",
  user_id: "u1",
  title: "Midterm Week 2 Shift",
  source_file_path: null,
  valid_from: "2026-12-28",
  valid_until: "2026-12-31",
  created_at: "",
  updated_at: "",
  mappings: [
    { id: "m3", notice_id: "n2", original_room: "W301", shifted_room: "E401" },
  ],
};

describe("Classroom Change Resolution", () => {
  it("applies notice inclusively on start date and end date", () => {
    const startActive = getActiveNoticesForDate([NOTICE_1], "2026-12-21");
    expect(startActive).toHaveLength(1);
    expect(resolveClassroomForDate("W301", startActive)).toEqual({
      displayRoom: "D103",
      originalRoom: "W301",
      isShifted: true,
      noticeTitle: "Midterm Week 1 Shift",
    });

    const endActive = getActiveNoticesForDate([NOTICE_1], "2026-12-24");
    expect(endActive).toHaveLength(1);
    expect(resolveClassroomForDate("w304", endActive).displayRoom).toBe("D205B");
  });

  it("reverts to original classroom when notice is expired", () => {
    const afterExpiry = getActiveNoticesForDate([NOTICE_1], "2026-12-25");
    expect(afterExpiry).toHaveLength(0);
    expect(resolveClassroomForDate("W301", afterExpiry)).toEqual({
      displayRoom: "W301",
      originalRoom: "W301",
      isShifted: false,
      noticeTitle: null,
    });
  });

  it("supports multiple successive notices cleanly", () => {
    const all = [NOTICE_1, NOTICE_2];

    const week1 = getActiveNoticesForDate(all, "2026-12-22");
    expect(resolveClassroomForDate("W301", week1).displayRoom).toBe("D103");

    const gapDay = getActiveNoticesForDate(all, "2026-12-26");
    expect(resolveClassroomForDate("W301", gapDay).displayRoom).toBe("W301");

    const week2 = getActiveNoticesForDate(all, "2026-12-29");
    expect(resolveClassroomForDate("W301", week2).displayRoom).toBe("E401");
  });

  it("falls back to original room when room is not in active mapping", () => {
    const active = getActiveNoticesForDate([NOTICE_1], "2026-12-22");
    expect(resolveClassroomForDate("W5066", active)).toEqual({
      displayRoom: "W5066",
      originalRoom: "W5066",
      isShifted: false,
      noticeTitle: null,
    });
  });

  it("respects autoApply = false preference", () => {
    const active = getActiveNoticesForDate([NOTICE_1], "2026-12-22");
    expect(resolveClassroomForDate("W301", active, false)).toEqual({
      displayRoom: "W301",
      originalRoom: "W301",
      isShifted: false,
      noticeTitle: null,
    });
  });
});
