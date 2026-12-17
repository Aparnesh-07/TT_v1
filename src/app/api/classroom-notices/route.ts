import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { loadNoticesWithMappings } from "@/lib/classroom/persistence";

const SaveNoticeSchema = z
  .object({
    title: z.string().trim().min(1).default("Classroom Change Notice"),
    source_file_path: z.string().nullable().optional(),
    valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid start date"),
    valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid end date"),
    mappings: z
      .array(
        z.object({
          original_room: z.string().trim().min(1),
          shifted_room: z.string().trim().min(1),
        })
      )
      .min(1, "At least one classroom mapping is required"),
  })
  .refine((d) => d.valid_until >= d.valid_from, {
    message: "End date must be on or after start date",
    path: ["valid_until"],
  });

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const notices = await loadNoticesWithMappings(supabase, user.id);
    return NextResponse.json({ notices });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notices." },
      { status: 500 }
    );
  }
}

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
    const parsed = SaveNoticeSchema.parse(body);

    const { data: notice, error: noticeErr } = await supabase
      .from("classroom_change_notices")
      .insert({
        user_id: user.id,
        title: parsed.title,
        source_file_path: parsed.source_file_path ?? null,
        valid_from: parsed.valid_from,
        valid_until: parsed.valid_until,
      })
      .select("*")
      .single();

    if (noticeErr || !notice) {
      throw new Error(noticeErr?.message ?? "Failed to create notice.");
    }

    const { data: mappings, error: mapErr } = await supabase
      .from("classroom_mappings")
      .insert(
        parsed.mappings.map((m) => ({
          notice_id: notice.id,
          original_room: m.original_room,
          shifted_room: m.shifted_room,
        }))
      )
      .select("*");

    if (mapErr) {
      await supabase
        .from("classroom_change_notices")
        .delete()
        .eq("id", notice.id);
      throw new Error(mapErr.message);
    }

    return NextResponse.json({
      notice: { ...notice, mappings: mappings ?? [] },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save notice." },
      { status: 400 }
    );
  }
}
