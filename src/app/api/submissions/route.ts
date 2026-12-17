import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const CreateSubmissionSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  subject_id: z.string().uuid().nullable().optional(),
  class_session_id: z.string().uuid().nullable().optional(),
  subject_label: z.string().trim().min(1, "Subject is required"),
  deadline_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  deadline_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    .nullable()
    .optional(),
  status: z.enum(["pending", "in_progress", "completed"]).default("pending"),
  notes: z.string().trim().nullable().optional(),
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

    const { data, error } = await supabase
      .from("submissions")
      .select("*")
      .eq("user_id", user.id)
      .order("deadline_date", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ submissions: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load submissions.",
      },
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
    const parsed = CreateSubmissionSchema.parse(body);

    const deadlineTime = parsed.deadline_time
      ? parsed.deadline_time.length === 5
        ? `${parsed.deadline_time}:00`
        : parsed.deadline_time
      : null;

    const { data, error } = await supabase
      .from("submissions")
      .insert({
        user_id: user.id,
        title: parsed.title,
        subject_id: parsed.subject_id ?? null,
        class_session_id: parsed.class_session_id ?? null,
        subject_label: parsed.subject_label,
        deadline_date: parsed.deadline_date,
        deadline_time: deadlineTime,
        status: parsed.status,
        notes: parsed.notes ?? null,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ submission: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create submission.",
      },
      { status: 400 }
    );
  }
}
