import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type {
  AIExtractionProvider,
  ExtractionDocumentInput,
} from "@/lib/ai/types";
import {
  parseAndNormalizeClassroomNotice,
  parseAndNormalizeTimetableExtraction,
  type ClassroomNoticeExtractionResult,
  type TimetableExtractionResult,
} from "@/lib/ai/schemas";

const TIMETABLE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    department: { type: Type.STRING, nullable: true },
    branch: { type: Type.STRING, nullable: true },
    academic_term: { type: Type.STRING, nullable: true },
    academic_year: { type: Type.STRING, nullable: true },
    elective_groups: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING },
          name: { type: Type.STRING, nullable: true },
          lab_batches: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ["code", "lab_batches"],
      },
    },
    common_lab_batches: { type: Type.ARRAY, items: { type: Type.STRING } },
    divisions: { type: Type.ARRAY, items: { type: Type.STRING } },
    subjects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          abbreviation: { type: Type.STRING },
          full_name: { type: Type.STRING, nullable: true },
          subject_type: { type: Type.STRING, enum: ["common", "elective"] },
          elective_group_code: { type: Type.STRING, nullable: true },
          professor_initials: { type: Type.STRING, nullable: true },
        },
        required: ["abbreviation", "subject_type"],
      },
    },
    sessions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          day_of_week: { type: Type.INTEGER },
          start_time: { type: Type.STRING },
          end_time: { type: Type.STRING },
          subject_abbreviation: { type: Type.STRING },
          subject_full_name: { type: Type.STRING, nullable: true },
          class_type: {
            type: Type.STRING,
            enum: ["lecture", "practical", "tutorial", "other"],
          },
          original_room: { type: Type.STRING, nullable: true },
          professor_initials: { type: Type.STRING, nullable: true },
          elective_group_code: { type: Type.STRING, nullable: true },
          applicable_batches: { type: Type.ARRAY, items: { type: Type.STRING } },
          applicable_elective_lab_batches: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          applicable_common_lab_batches: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          is_common_to_all: { type: Type.BOOLEAN },
          notes: { type: Type.STRING, nullable: true },
          confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
          uncertainty_reason: { type: Type.STRING, nullable: true },
        },
        required: [
          "day_of_week",
          "start_time",
          "end_time",
          "subject_abbreviation",
          "class_type",
          "is_common_to_all",
          "confidence",
        ],
      },
    },
    extraction_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["title", "sessions", "elective_groups", "common_lab_batches"],
};

const CLASSROOM_NOTICE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, nullable: true },
    valid_from: { type: Type.STRING, nullable: true },
    valid_until: { type: Type.STRING, nullable: true },
    mappings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          original_room: { type: Type.STRING },
          shifted_room: { type: Type.STRING },
          confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
          uncertainty_reason: { type: Type.STRING, nullable: true },
        },
        required: ["original_room", "shifted_room", "confidence"],
      },
    },
    extraction_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["mappings", "extraction_warnings"],
};

const TIMETABLE_EXTRACTION_PROMPT = `You are a precision academic timetable parser. Analyze the spatial grid structure of the uploaded college timetable image or PDF carefully.

CRITICAL PARSING RULES:
1. Understand the 2D table layout (columns/rows for days Monday=1 through Sunday=7, and time intervals).
2. MERGED / MULTI-PERIOD CELLS: If a class or lab spans multiple consecutive period columns or rows (for example, a 2-hour lab spanning 09:50-10:45 and 10:45-11:40), compute the true combined start_time ("09:50") and end_time ("11:40") in 24-hour HH:MM format. Note: afternoon college times like 1:30 or 2:25 are 13:30 and 14:25 in 24-hour format.
3. MULTI-BATCH / MULTI-ELECTIVE CELLS: If a single grid cell contains multiple parallel batches or electives (e.g., "A1: CN (RK) W302 / A2: OS (DV) W303" or "DL3 (W401) / HCI2 (W402)"), emit SEPARATE session objects for each batch/elective at that same day and time slot.
4. ELECTIVES VS COMMON SUBJECTS:
   - Identify mutually exclusive department electives (e.g., MAP, GT, DL, HCI — do NOT assume fixed names; extract whatever elective groups exist in this timetable).
   - Assign "elective_group_code" to elective lectures and elective labs.
   - Put elective-specific lab batch codes (e.g., DL3, HCI2, MAP1) in "applicable_elective_lab_batches".
   - Put common-subject lab batch codes (e.g., A1, A2, A3) in "applicable_common_lab_batches" and leave "elective_group_code" null.
   - For lectures or tutorials applicable to the entire class (not restricted to a batch or elective), set "is_common_to_all" to true.
   - Populate top-level "elective_groups" (with each group's code, optional full name, and associated lab_batches) and "common_lab_batches" from the timetable.
5. METADATA & LEGEND: Check headers, footers, and legend tables for department, branch, academic term, academic year, full subject names, and professor initials.
6. EMPTY / BREAK CELLS: Ignore lunch breaks, recess, and empty slots.
7. UNCERTAINTY: Whenever text is blurry, cut off, ambiguous, or missing a room/professor/batch, set confidence to "medium" or "low" and explain concisely in "uncertainty_reason".`;

const CLASSROOM_NOTICE_PROMPT = `You are a precision document parser extracting classroom shift/change mappings from a college notice image or PDF.

RULES:
1. Extract every pair of (original_room -> shifted_room). Preserve exact room codes (e.g., "W301", "D205B", "E401").
2. If the notice mentions validity start/end dates, normalize them to YYYY-MM-DD in "valid_from" and "valid_until"; otherwise return null.
3. Extract a short descriptive title if present (e.g., "Exam Week Room Shifting Notice").
4. If any room code is blurry or ambiguous, set confidence to "medium" or "low" and note why in "uncertainty_reason".`;

export class GeminiExtractionProvider implements AIExtractionProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model = process.env.GEMINI_MODEL || "gemini-3.5-flash") {
    this.client = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  async extractTimetable(
    input: ExtractionDocumentInput
  ): Promise<TimetableExtractionResult> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [
        {
          role: "user",
          parts: [
            { text: TIMETABLE_EXTRACTION_PROMPT },
            {
              inlineData: {
                data: input.buffer.toString("base64"),
                mimeType: input.mimeType,
              },
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: TIMETABLE_RESPONSE_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Gemini returned an empty response while extracting timetable.");
    }

    const parsed = JSON.parse(text) as unknown;
    return parseAndNormalizeTimetableExtraction(parsed);
  }

  async extractClassroomNotice(
    input: ExtractionDocumentInput
  ): Promise<ClassroomNoticeExtractionResult> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [
        {
          role: "user",
          parts: [
            { text: CLASSROOM_NOTICE_PROMPT },
            {
              inlineData: {
                data: input.buffer.toString("base64"),
                mimeType: input.mimeType,
              },
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: CLASSROOM_NOTICE_SCHEMA,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Gemini returned an empty response while extracting notice.");
    }

    const parsed = JSON.parse(text) as unknown;
    return parseAndNormalizeClassroomNotice(parsed);
  }
}
