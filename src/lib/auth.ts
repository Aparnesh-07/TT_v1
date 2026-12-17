import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { StudentPreferencesRecord } from "@/types/database";

export interface AuthContext {
  configured: boolean;
  user: User | null;
}

export async function getAuthContext(): Promise<AuthContext> {
  if (!isSupabaseConfigured()) {
    return { configured: false, user: null };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { configured: true, user };
}

export async function requireUser(): Promise<User> {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function ensureStudentPreferences(
  user: User
): Promise<StudentPreferencesRecord> {
  const supabase = await createClient();
  const { data: existing, error: fetchError } = await supabase
    .from("student_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError) {
    throw new Error(`Failed to load preferences: ${fetchError.message}`);
  }
  if (existing) {
    return existing as StudentPreferencesRecord;
  }

  const defaultEmail = user.email ?? "";
  const { data: inserted, error: insertError } = await supabase
    .from("student_preferences")
    .insert({
      user_id: user.id,
      delivery_email: defaultEmail,
      delivery_time: "07:00:00",
      timezone: "Asia/Kolkata",
      delivery_days: [1, 2, 3, 4, 5],
      auto_apply_room_changes: true,
      email_enabled: true,
    })
    .select("*")
    .single();

  if (insertError) {
    throw new Error(`Failed to initialize preferences: ${insertError.message}`);
  }

  return inserted as StudentPreferencesRecord;
}
