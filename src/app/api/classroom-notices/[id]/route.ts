import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const UpdateNoticeSchema = z
  .object({
    title: z.string().trim().min(1),
    valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mappings: z
      .array(
        z.object({
          original_room: z.string().trim().min(1),
          shifted_room: z.string().trim().min(1),
        })
      )
      .min(1),
  })
  .refine((d) => d.valid_until >= d.valid_from, {
    message: "End date must be on or after start date",
    path: ["valid_until"],
  });

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const parsed = UpdateNoticeSchema.parse(body);

    const { data: notice, error: updateErr } = await supabase
      .from("classroom_change_notices")
      .update({
        title: parsed.title,
        valid_from: parsed.valid_from,
        valid_until: parsed.valid_until,
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr || !notice) {
      return NextResponse.json(
        { error: updateErr?.message ?? "Notice not found." },
        { status: 404 }
      );
    }

    const { error: delErr } = await supabase
      .from("classroom_mappings")
      .delete()
      .eq("notice_id", id);

    if (delErr) {
      throw new Error(delErr.message);
    }

    const { data: mappings, error: insErr } = await supabase
      .from("classroom_mappings")
      .insert(
        parsed.mappings.map((m) => ({
          notice_id: id,
          original_room: m.original_room,
          shifted_room: m.shifted_room,
        }))
      )
      .select("*");

    if (insErr) {
      throw new Error(insErr.message);
    }

    return NextResponse.json({
      notice: { ...notice, mappings: mappings ?? [] },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notice." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { error: delErr } = await supabase
      .from("classroom_change_notices")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete notice." },
      { status: 500 }
    );
  }
}
