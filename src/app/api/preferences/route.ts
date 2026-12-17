import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ensureStudentPreferences } from "@/lib/auth";

const UpdatePreferencesSchema = z.object({
  selected_elective_code: z.string().trim().nullable().optional(),
  selected_elective_lab_batch: z.string().trim().nullable().optional(),
  selected_common_lab_batch: z.string().trim().nullable().optional(),
  selected_division: z.string().trim().nullable().optional(),
  delivery_email: z.string().trim().email().optional(),
  delivery_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/)
    .optional(),
  timezone: z.string().trim().min(1).optional(),
  delivery_days: z.array(z.number().int().min(1).max(7)).optional(),
  auto_apply_room_changes: z.boolean().optional(),
  email_enabled: z.boolean().optional(),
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

    const preferences = await ensureStudentPreferences(user);
    return NextResponse.json({ preferences });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load preferences." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureStudentPreferences(user);

    const body = await request.json();
    const parsed = UpdatePreferencesSchema.parse(body);

    // Validate IANA timezone if provided
    if (parsed.timezone) {
      try {
        Intl.DateTimeFormat(undefined, { timeZone: parsed.timezone });
      } catch {
        return NextResponse.json(
          { error: `Invalid IANA timezone: "${parsed.timezone}"` },
          { status: 400 }
        );
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (parsed.selected_elective_code !== undefined) {
      updatePayload.selected_elective_code =
        parsed.selected_elective_code || null;
    }
    if (parsed.selected_elective_lab_batch !== undefined) {
      updatePayload.selected_elective_lab_batch =
        parsed.selected_elective_lab_batch || null;
    }
    if (parsed.selected_common_lab_batch !== undefined) {
      updatePayload.selected_common_lab_batch =
        parsed.selected_common_lab_batch || null;
    }
    if (parsed.selected_division !== undefined) {
      updatePayload.selected_division = parsed.selected_division || null;
    }
    if (parsed.delivery_email !== undefined) {
      updatePayload.delivery_email = parsed.delivery_email;
    }
    if (parsed.delivery_time !== undefined) {
      updatePayload.delivery_time =
        parsed.delivery_time.length === 5
          ? `${parsed.delivery_time}:00`
          : parsed.delivery_time;
    }
    if (parsed.timezone !== undefined) {
      updatePayload.timezone = parsed.timezone;
    }
    if (parsed.delivery_days !== undefined) {
      updatePayload.delivery_days = Array.from(
        new Set(parsed.delivery_days)
      ).sort();
    }
    if (parsed.auto_apply_room_changes !== undefined) {
      updatePayload.auto_apply_room_changes = parsed.auto_apply_room_changes;
    }
    if (parsed.email_enabled !== undefined) {
      updatePayload.email_enabled = parsed.email_enabled;
    }

    const { data: updated, error: updateErr } = await supabase
      .from("student_preferences")
      .update(updatePayload)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json(
        { error: updateErr.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ preferences: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save preferences." },
      { status: 400 }
    );
  }
}
