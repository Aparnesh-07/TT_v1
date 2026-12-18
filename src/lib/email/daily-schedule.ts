import {
  getActiveNoticesForDate,
  resolveClassroomForDate,
  type NoticeWithMappings,
  type ResolvedClassroom,
} from "@/lib/classroom/resolver";
import { filterSessionsForDay } from "@/lib/timetable/filter";
import type { ActiveTimetableBundle } from "@/lib/timetable/persistence";
import { getZonedParts } from "@/lib/time/tz";
import type {
  ClassType,
  StudentPreferencesRecord,
  SubmissionRecord,
} from "@/types/database";

export interface PlannedClassItem {
  sessionId: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  subjectAbbreviation: string;
  classType: ClassType;
  professorInitials: string | null;
  classroom: ResolvedClassroom;
}

export interface PlannedSubmissionItem {
  id: string;
  title: string;
  subjectLabel: string;
  deadlineTime: string | null;
  status: SubmissionRecord["status"];
}

export interface DailySchedulePlan {
  recipientName?: string | null;
  dateIso: string;
  dayOfWeek: number;
  weekdayName: string;
  formattedDate: string;
  timezone: string;
  isWeekend: boolean;
  isDeliveryDay: boolean;
  hasActiveTimetable: boolean;
  classes: PlannedClassItem[];
  submissionsDueToday: PlannedSubmissionItem[];
  activeNoticesCount: number;
}

export function buildDailySchedulePlan(params: {
  bundle: ActiveTimetableBundle | null;
  preferences: StudentPreferencesRecord;
  notices: NoticeWithMappings[];
  submissions: SubmissionRecord[];
  recipientName?: string | null;
  now?: Date;
}): DailySchedulePlan {
  const timezone = params.preferences.timezone || "Asia/Kolkata";
  const now = params.now ?? new Date();
  const zoned = getZonedParts(now, timezone);

  const isWeekend = zoned.dayOfWeek === 6 || zoned.dayOfWeek === 7;
  const deliveryDays = params.preferences.delivery_days ?? [1, 2, 3, 4, 5];
  const isDeliveryDay = deliveryDays.includes(zoned.dayOfWeek);

  const activeNotices = getActiveNoticesForDate(params.notices, zoned.dateIso);

  const classes: PlannedClassItem[] = params.bundle
    ? filterSessionsForDay(
        params.bundle,
        params.preferences,
        zoned.dayOfWeek
      ).map(({ session, subject }) => {
        const classroom = resolveClassroomForDate(
          session.original_room,
          activeNotices,
          params.preferences.auto_apply_room_changes
        );

        return {
          sessionId: session.id,
          startTime: session.start_time.slice(0, 5),
          endTime: session.end_time.slice(0, 5),
          subjectAbbreviation: subject.abbreviation,
          classType: session.class_type,
          professorInitials:
            session.professor_initials ?? subject.professor_initials ?? null,
          classroom,
        };
      })
    : [];

  const submissionsDueToday: PlannedSubmissionItem[] = params.submissions
    .filter(
      (s) => s.deadline_date === zoned.dateIso && s.status !== "completed"
    )
    .sort((a, b) => {
      const tA = a.deadline_time ?? "23:59:59";
      const tB = b.deadline_time ?? "23:59:59";
      const cmp = tA.localeCompare(tB);
      return cmp !== 0 ? cmp : a.title.localeCompare(b.title);
    })
    .map((s) => ({
      id: s.id,
      title: s.title,
      subjectLabel: s.subject_label,
      deadlineTime: s.deadline_time ? s.deadline_time.slice(0, 5) : null,
      status: s.status,
    }));

  return {
    recipientName: params.recipientName ?? null,
    dateIso: zoned.dateIso,
    dayOfWeek: zoned.dayOfWeek,
    weekdayName: zoned.weekdayName,
    formattedDate: zoned.formattedDate,
    timezone,
    isWeekend,
    isDeliveryDay,
    hasActiveTimetable: Boolean(params.bundle),
    classes,
    submissionsDueToday,
    activeNoticesCount: activeNotices.length,
  };
}
