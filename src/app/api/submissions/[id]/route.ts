import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const UpdateSubmissionSchema = z.object({
  title: z.string().trim().min(1).optional(),
  subject_id: z.string().uuid().nullable().optional(),
  class_session_id: z.string().uuid().nullable().optional(),
  subject_label: z.string().trim().min(1).optional(),
  deadline_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  deadline_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    .nullable()
    .optional(),
  status: z.enum(["pending", "in_progress", "completed"]).optional(),
  notes: z.string().trim().nullable().optional(),
});

export async function PATCH(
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
    const parsed = UpdateSubmissionSchema.parse(body);

    const updatePayload: Record<string, unknown> = {};
    if (parsed.title !== undefined) updatePayload.title = parsed.title;
    if (parsed.subject_id !== undefined)
      updatePayload.subject_id = parsed.subject_id;
    if (parsed.class_session_id !== undefined)
      updatePayload.class_session_id = parsed.class_session_id;
    if (parsed.subject_label !== undefined)
      updatePayload.subject_label = parsed.subject_label;
    if (parsed.deadline_date !== undefined)
      updatePayload.deadline_date = parsed.deadline_date;
    if (parsed.deadline_time !== undefined) {
      updatePayload.deadline_time = parsed.deadline_time
        ? parsed.deadline_time.length === 5
          ? `${parsed.deadline_time}:00`
          : parsed.deadline_time
        : null;
    }
    if (parsed.status !== undefined) updatePayload.status = parsed.status;
    if (parsed.notes !== undefined) updatePayload.notes = parsed.notes;

    const { data, error } = await supabase
      .from("submissions")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Submission not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ submission: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update submission.",
      },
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
    const { error } = await supabase
      .from("submissions")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete submission.",
      },
      { status: 500 }
    );
  }
}
