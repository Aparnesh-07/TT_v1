import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    ok: true,
    supabaseConfigured: isSupabaseConfigured(),
    aiProvider: process.env.AI_PROVIDER || "gemini",
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    timestamp: new Date().toISOString(),
  });
}
