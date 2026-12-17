import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Schema,
} from "@google/genai";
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
    time_slots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start_time: { type: Type.STRING },
          end_time: { type: Type.STRING },
          is_empty_break_column: { type: Type.BOOLEAN },
        },
        required: ["start_time", "end_time", "is_empty_break_column"],
      },
    },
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
    sessions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          day_of_week: { type: Type.INTEGER },
          start_time: { type: Type.STRING },
          end_time: { type: Type.STRING },
          subject_abbreviation: { type: Type.STRING },
          class_type: {
            type: Type.STRING,
            enum: ["lecture", "practical", "tutorial", "other"],
          },
          original_room: { type: Type.STRING, nullable: true },
          professor_initials: { type: Type.STRING, nullable: true },
          elective_group_code: { type: Type.STRING, nullable: true },
          applicable_elective_lab_batches: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          applicable_common_lab_batches: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          is_common_to_all: { type: Type.BOOLEAN },
          confidence: { type: Type.STRING, enum: ["high", "medium", "low"] },
          uncertainty_reason: { type: Type.STRING, nullable: true },
        },
        required: [
          "day_of_week",
          "start_time",
          "end_time",
          "subject_abbreviation",
          "class_type",
          "original_room",
          "professor_initials",
          "is_common_to_all",
          "confidence",
        ],
      },
    },
    extraction_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "title",
    "time_slots",
    "sessions",
    "elective_groups",
    "common_lab_batches",
  ],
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

const TIMETABLE_EXTRACTION_PROMPT = `You are a precision academic timetable parser. Analyze the 2D grid structure of this college timetable image or PDF carefully.

CRITICAL SPATIAL ALIGNMENT & MERGED CELL RULES:
1. TIME SLOTS & BREAK COLUMNS (24-HOUR FORMAT):
   - First extract every column/row period header left-to-right into "time_slots" using 24-hour HH:MM format.
   - Set "is_empty_break_column": true ONLY for columns that are completely blank on EVERY single weekday row (such as a lunch/recess column).
   - In morning-to-evening college timetables (e.g. 7:45 AM to 6:20 PM), afternoon hours 1:00 through 6:59 are ALWAYS PM (13:00 through 18:59): e.g. 12:35-1:30 => 12:35 to 13:30, 1:30-2:25 => 13:30 to 14:25, 2:25-3:20 => 14:25 to 15:20.
   - Days: MON=1, TUE=2, WED=3, THU=4, FRI=5, SAT=6, SUN=7.

2. VERTICAL BORDER COLUMN ALIGNMENT (DO NOT SHIFT COLUMNS):
   - Do NOT assume the N-th box in a row is column N! Trace EVERY cell's LEFT vertical border and RIGHT vertical border STRAIGHT UP to the header row!
   - A multi-batch practical/lab box (containing lines like "<SUBJECT> <PROF> <ROOM> <BATCH>") is typically merged across TWO consecutive period columns with NO vertical divider line inside it (about 2 hours total): its LEFT border aligns with the first column and its RIGHT border aligns with the second column (e.g., 07:45-09:35, 09:50-11:40, 12:35-14:25, or 14:25-16:15).
   - Because that merged lab box occupies BOTH columns (e.g. col 1+2 = 07:45-09:35), the VERY NEXT box to its right aligns with column 3 (e.g. 09:50-10:45), NOT column 2!
   - Likewise, when there is ONE empty break column (e.g. a blank lunch column between morning and afternoon), do NOT count that blank column twice and shift afternoon classes into the following period — align every day's afternoon cells strictly to the header column directly above their vertical borders!
   - Always set start_time to the header under the cell's LEFT border and end_time to the header under the cell's RIGHT border.

3. CELL NOTATION PATTERNS (ROOMS & ELECTIVES):
   - Common lecture (typically 2 lines): Line 1 = SUBJECT (e.g., "CC"), Line 2 = "PROF ROOM" (e.g., "VKP W405" => professor_initials="VKP", original_room="W405", class_type="lecture", is_common_to_all=true).
   - Multi-elective lecture cell (multiple elective choices stacked in one cell, often formatted as "<ELECTIVE> ." on one line and "<PROF> <ROOM>" on the next line):
     * Emit a SEPARATE "lecture" session for each elective in that cell.
     * Set elective_group_code to that elective abbreviation (do NOT hardcode names; extract whatever elective codes exist), professor_initials, original_room, is_common_to_all=false, and applicable_elective_lab_batches=[].
   - Lab / practical lines (typically 4 tokens on one line: "<SUBJECT> <PROF> <ROOM> <BATCH>"):
     * ALWAYS extract original_room (alphanumeric room codes like "W5066", "W507", "W408A", "W5013", "D103"). Never omit the room number when a room token is present!
     * Emit a SEPARATE "practical" session for each line in the cell, all sharing the exact same merged start_time and end_time of that cell.
     * Distinguish ELECTIVE lab batches vs COMMON lab batches:
       - If the batch token corresponds to an elective (for example, prefixed with an elective code + number such as "DL3", "DL1", "HCI2", "MAP1", "GT2"), set class_type="practical", elective_group_code to that elective's code (e.g., "DL"), applicable_elective_lab_batches=["DL3"], applicable_common_lab_batches=[], and is_common_to_all=false.
       - If the batch token is a common-subject lab batch (such as "A1", "A2", "A3", "B1"), set class_type="practical", elective_group_code=null, applicable_common_lab_batches=["A1"], applicable_elective_lab_batches=[], and is_common_to_all=false.

4. TOP-LEVEL SUMMARY & UNCERTAINTY:
   - Populate "elective_groups" (each discovered elective code and its associated lab_batches) and "common_lab_batches".
   - Ignore empty cells and breaks. If text is blurry or a room/batch is genuinely missing, set confidence="medium" or "low" and explain in "uncertainty_reason".`;

const CLASSROOM_NOTICE_PROMPT = `You are a precision document parser extracting classroom shift/change mappings from a college notice image or PDF.

RULES:
1. Extract every pair of (original_room -> shifted_room). Preserve exact room codes (e.g., "W301", "D205B", "E401").
2. If the notice mentions validity start/end dates, normalize them to YYYY-MM-DD in "valid_from" and "valid_until"; otherwise return null.
3. Extract a short descriptive title if present (e.g., "Exam Week Room Shifting Notice").
4. If any room code is blurry or ambiguous, set confidence to "medium" or "low" and note why in "uncertainty_reason".`;

const DEFAULT_FAST_MODEL = "gemini-3.5-flash-lite";

export class GeminiExtractionProvider implements AIExtractionProvider {
  readonly name = "gemini";
  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(
    apiKey: string,
    model = process.env.GEMINI_MODEL || DEFAULT_FAST_MODEL
  ) {
    this.client = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  private async generateJson(
    prompt: string,
    input: ExtractionDocumentInput,
    schema: Schema
  ): Promise<string> {
    const candidateModels = Array.from(
      new Set([this.model, DEFAULT_FAST_MODEL])
    );

    let lastError: unknown = null;

    for (const modelName of candidateModels) {
      const timeoutMs =
        modelName === DEFAULT_FAST_MODEL ? 50000 : 25000;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await this.client.models.generateContent({
            model: modelName,
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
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
              responseSchema: schema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
              abortSignal: AbortSignal.timeout(timeoutMs),
            },
          });

          if (!response.text) {
            throw new Error(`Gemini (${modelName}) returned an empty response.`);
          }
          return response.text;
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient =
            msg.includes("503") ||
            msg.includes("UNAVAILABLE") ||
            msg.includes("aborted") ||
            msg.includes("timeout");

          if (!isTransient) {
            throw err;
          }
          // Brief backoff before retrying or falling back to fast model
          await new Promise((r) => setTimeout(r, 800));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("Gemini extraction failed after retries.");
  }

  async extractTimetable(
    input: ExtractionDocumentInput
  ): Promise<TimetableExtractionResult> {
    const text = await this.generateJson(
      TIMETABLE_EXTRACTION_PROMPT,
      input,
      TIMETABLE_RESPONSE_SCHEMA
    );
    const parsed = JSON.parse(text) as unknown;
    return parseAndNormalizeTimetableExtraction(parsed);
  }

  async extractClassroomNotice(
    input: ExtractionDocumentInput
  ): Promise<ClassroomNoticeExtractionResult> {
    const text = await this.generateJson(
      CLASSROOM_NOTICE_PROMPT,
      input,
      CLASSROOM_NOTICE_SCHEMA
    );
    const parsed = JSON.parse(text) as unknown;
    return parseAndNormalizeClassroomNotice(parsed);
  }
}
