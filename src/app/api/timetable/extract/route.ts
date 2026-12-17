import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAIExtractionProvider } from "@/lib/ai";
import {
  buildStorageObjectPath,
  validateUploadedFile,
} from "@/lib/uploads/validation";

export const maxDuration = 60;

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

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a PNG, JPG, WebP, or PDF file." },
        { status: 400 }
      );
    }

    const validated = await validateUploadedFile(file);
    const storagePath = buildStorageObjectPath(
      user.id,
      validated.originalName,
      validated.extension
    );

    const { error: uploadError } = await supabase.storage
      .from("timetables")
      .upload(storagePath, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: `Failed to store file: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const provider = getAIExtractionProvider();
    const extraction = await provider.extractTimetable({
      buffer: validated.buffer,
      mimeType: validated.mimeType,
    });

    const { data: signedData } = await supabase.storage
      .from("timetables")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json({
      sourceFilePath: storagePath,
      sourceFileType: validated.mimeType,
      previewUrl: signedData?.signedUrl ?? null,
      provider: provider.name,
      extraction,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Timetable extraction failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
