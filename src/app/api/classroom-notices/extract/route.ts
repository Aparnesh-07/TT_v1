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
        { error: "Please attach a PNG, JPG, WebP, or PDF notice." },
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
      .from("classroom-notices")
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
    const extraction = await provider.extractClassroomNotice({
      buffer: validated.buffer,
      mimeType: validated.mimeType,
    });

    const { data: signedData } = await supabase.storage
      .from("classroom-notices")
      .createSignedUrl(storagePath, 3600);

    return NextResponse.json({
      sourceFilePath: storagePath,
      sourceFileType: validated.mimeType,
      previewUrl: signedData?.signedUrl ?? null,
      extraction,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Classroom notice extraction failed.",
      },
      { status: 400 }
    );
  }
}
