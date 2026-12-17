import type { AllowedUploadMimeType } from "@/lib/uploads/validation";
import type {
  ClassroomNoticeExtractionResult,
  TimetableExtractionResult,
} from "@/lib/ai/schemas";

export interface ExtractionDocumentInput {
  buffer: Buffer;
  mimeType: AllowedUploadMimeType;
}

export interface AIExtractionProvider {
  readonly name: string;
  extractTimetable(
    input: ExtractionDocumentInput
  ): Promise<TimetableExtractionResult>;
  extractClassroomNotice(
    input: ExtractionDocumentInput
  ): Promise<ClassroomNoticeExtractionResult>;
}
