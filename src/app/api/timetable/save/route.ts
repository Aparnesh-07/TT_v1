import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { TimetableExtractionSchema } from "@/lib/ai/schemas";
import { saveConfirmedTimetable } from "@/lib/timetable/persistence";

const SaveRequestSchema = z.object({
  extraction: TimetableExtractionSchema,
  sourceFilePath: z.string().nullable().optional(),
  sourceFileType: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = SaveRequestSchema.parse(body);

    const timetable = await saveConfirmedTimetable(supabase, user.id, {
      extraction: parsed.extraction,
      sourceFilePath: parsed.sourceFilePath ?? null,
      sourceFileType: parsed.sourceFileType ?? null,
    });

    return NextResponse.json({ timetable });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save timetable.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
