import type {
  ClassroomChangeNoticeRecord,
  ClassroomMappingRecord,
} from "@/types/database";

export interface NoticeWithMappings extends ClassroomChangeNoticeRecord {
  mappings: ClassroomMappingRecord[];
}

export interface ResolvedClassroom {
  displayRoom: string | null;
  originalRoom: string | null;
  isShifted: boolean;
  noticeTitle: string | null;
}

export function normalizeRoomKey(room: string | null | undefined): string | null {
  if (!room) return null;
  const trimmed = room.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function isNoticeActiveOnDate(
  notice: Pick<ClassroomChangeNoticeRecord, "valid_from" | "valid_until">,
  dateIso: string
): boolean {
  return notice.valid_from <= dateIso && dateIso <= notice.valid_until;
}

export function getActiveNoticesForDate<
  T extends Pick<ClassroomChangeNoticeRecord, "valid_from" | "valid_until">
>(notices: T[], dateIso: string): T[] {
  return notices.filter((notice) => isNoticeActiveOnDate(notice, dateIso));
}

export function resolveClassroomForDate(
  originalRoom: string | null | undefined,
  activeNotices: NoticeWithMappings[],
  autoApply = true
): ResolvedClassroom {
  const cleanOriginal = originalRoom?.trim() || null;
  if (!cleanOriginal) {
    return {
      displayRoom: null,
      originalRoom: null,
      isShifted: false,
      noticeTitle: null,
    };
  }

  if (!autoApply || activeNotices.length === 0) {
    return {
      displayRoom: cleanOriginal,
      originalRoom: cleanOriginal,
      isShifted: false,
      noticeTitle: null,
    };
  }

  const targetKey = normalizeRoomKey(cleanOriginal);
  if (!targetKey) {
    return {
      displayRoom: cleanOriginal,
      originalRoom: cleanOriginal,
      isShifted: false,
      noticeTitle: null,
    };
  }

  for (const notice of activeNotices) {
    for (const mapping of notice.mappings) {
      if (normalizeRoomKey(mapping.original_room) === targetKey) {
        const shifted = mapping.shifted_room.trim();
        if (shifted) {
          return {
            displayRoom: shifted,
            originalRoom: cleanOriginal,
            isShifted:
              normalizeRoomKey(shifted) !== normalizeRoomKey(cleanOriginal),
            noticeTitle: notice.title,
          };
        }
      }
    }
  }

  return {
    displayRoom: cleanOriginal,
    originalRoom: cleanOriginal,
    isShifted: false,
    noticeTitle: null,
  };
}
