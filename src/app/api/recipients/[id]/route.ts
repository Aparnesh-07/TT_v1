import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const UpdateRecipientSchema = z.object({
  name: z.string().trim().nullable().optional(),
  email: z.string().trim().email().optional(),
  selected_elective_code: z.string().trim().nullable().optional(),
  selected_elective_lab_batch: z.string().trim().nullable().optional(),
  selected_common_lab_batch: z.string().trim().nullable().optional(),
  selected_division: z.string().trim().nullable().optional(),
  include_submissions: z.boolean().optional(),
  email_enabled: z.boolean().optional(),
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
    const parsed = UpdateRecipientSchema.parse(body);

    const updatePayload: Record<string, unknown> = {};
    if (parsed.name !== undefined) updatePayload.name = parsed.name || null;
    if (parsed.email !== undefined)
      updatePayload.email = parsed.email.toLowerCase();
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
    if (parsed.include_submissions !== undefined) {
      updatePayload.include_submissions = parsed.include_submissions;
    }
    if (parsed.email_enabled !== undefined) {
      updatePayload.email_enabled = parsed.email_enabled;
    }

    const { data, error } = await supabase
      .from("email_recipients")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Recipient not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ recipient: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update recipient.",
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
      .from("email_recipients")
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
          err instanceof Error ? err.message : "Failed to delete recipient.",
      },
      { status: 500 }
    );
  }
}
