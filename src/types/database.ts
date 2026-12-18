export type ClassType = "lecture" | "practical" | "tutorial" | "other";
export type SubjectType = "common" | "elective";
export type BatchType = "elective_lab" | "common_lab" | "division";
export type SubmissionStatus = "pending" | "in_progress" | "completed";
export type EmailDeliveryType = "daily" | "test";
export type EmailDeliveryStatus =
  | "processing"
  | "sent"
  | "no_classes"
  | "skipped_weekend"
  | "failed";

export interface TimetableRecord {
  id: string;
  user_id: string;
  title: string;
  department: string | null;
  branch: string | null;
  academic_term: string | null;
  academic_year: string | null;
  source_file_path: string | null;
  source_file_type: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ElectiveGroupRecord {
  id: string;
  timetable_id: string;
  code: string;
  name: string | null;
  created_at: string;
}

export interface TimetableBatchRecord {
  id: string;
  timetable_id: string;
  batch_type: BatchType;
  batch_code: string;
  elective_group_id: string | null;
  created_at: string;
}

export interface SubjectRecord {
  id: string;
  timetable_id: string;
  abbreviation: string;
  full_name: string | null;
  subject_type: SubjectType;
  elective_group_id: string | null;
  professor_initials: string | null;
  created_at: string;
}

export interface ClassSessionRecord {
  id: string;
  timetable_id: string;
  subject_id: string;
  day_of_week: number; // 1 = Monday .. 7 = Sunday
  start_time: string; // HH:MM:SS or HH:MM
  end_time: string; // HH:MM:SS or HH:MM
  original_room: string | null;
  class_type: ClassType;
  professor_initials: string | null;
  elective_group_id: string | null;
  applicable_batches: string[];
  applicable_elective_lab_batches: string[];
  applicable_common_lab_batches: string[];
  is_common_to_all: boolean;
  notes: string | null;
  created_at: string;
}

export interface StudentPreferencesRecord {
  id: string;
  user_id: string;
  selected_elective_code: string | null;
  selected_elective_lab_batch: string | null;
  selected_common_lab_batch: string | null;
  selected_division: string | null;
  delivery_email: string;
  delivery_time: string; // HH:MM:SS
  timezone: string; // e.g. 'Asia/Kolkata'
  delivery_days: number[]; // e.g. [1,2,3,4,5]
  auto_apply_room_changes: boolean;
  email_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClassroomChangeNoticeRecord {
  id: string;
  user_id: string;
  title: string;
  source_file_path: string | null;
  valid_from: string; // YYYY-MM-DD
  valid_until: string; // YYYY-MM-DD
  created_at: string;
  updated_at: string;
}

export interface ClassroomMappingRecord {
  id: string;
  notice_id: string;
  original_room: string;
  shifted_room: string;
}

export interface SubmissionRecord {
  id: string;
  user_id: string;
  subject_id: string | null;
  class_session_id: string | null;
  subject_label: string;
  title: string;
  deadline_date: string; // YYYY-MM-DD
  deadline_time: string | null;
  status: SubmissionStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailDeliveryLogRecord {
  id: string;
  user_id: string;
  recipient_id?: string | null;
  scheduled_date: string;
  scheduled_time: string;
  delivery_type: EmailDeliveryType;
  recipient: string;
  status: EmailDeliveryStatus;
  provider_message_id: string | null;
  error_message: string | null;
  payload_summary: Record<string, unknown> | null;
  created_at: string;
}

export interface EmailRecipientRecord {
  id: string;
  user_id: string;
  name: string | null;
  email: string;
  selected_elective_code: string | null;
  selected_elective_lab_batch: string | null;
  selected_common_lab_batch: string | null;
  selected_division: string | null;
  include_submissions: boolean;
  email_enabled: boolean;
  created_at: string;
  updated_at: string;
}
