import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const CreateRecipientSchema = z.object({
  name: z.string().trim().nullable().optional(),
  email: z.string().trim().email("Please enter a valid email address"),
  selected_elective_code: z.string().trim().nullable().optional(),
  selected_elective_lab_batch: z.string().trim().nullable().optional(),
  selected_common_lab_batch: z.string().trim().nullable().optional(),
  selected_division: z.string().trim().nullable().optional(),
  include_submissions: z.boolean().default(false),
  email_enabled: z.boolean().default(true),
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
      .from("email_recipients")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ recipients: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load recipients.",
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
    const parsed = CreateRecipientSchema.parse(body);

    const { data, error } = await supabase
      .from("email_recipients")
      .insert({
        user_id: user.id,
        name: parsed.name || null,
        email: parsed.email.toLowerCase(),
        selected_elective_code: parsed.selected_elective_code || null,
        selected_elective_lab_batch: parsed.selected_elective_lab_batch || null,
        selected_common_lab_batch: parsed.selected_common_lab_batch || null,
        selected_division: parsed.selected_division || null,
        include_submissions: parsed.include_submissions,
        email_enabled: parsed.email_enabled,
      })
      .select("*")
      .single();

    if (error) {
      const msg =
        error.code === "23505"
          ? "A recipient with this email address already exists."
          : error.message;
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json({ recipient: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to add recipient.",
      },
      { status: 400 }
    );
  }
}
