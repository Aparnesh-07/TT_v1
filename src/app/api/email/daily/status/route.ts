import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyScriptSecret } from "@/lib/auth/script-secret";
import { createAdminClient } from "@/lib/supabase/server";
import { recordDeliveryOutcome } from "@/lib/cron/daily-dispatch";

const DeliveryStatusSchema = z.object({
  logId: z.string().uuid(),
  status: z.enum(["sent", "no_classes", "failed"]),
  errorMessage: z.string().nullable().optional(),
  providerLabel: z.string().trim().optional(),
});

export async function POST(request: Request) {
  if (!verifyScriptSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = DeliveryStatusSchema.parse(body);

    const admin = createAdminClient();
    await recordDeliveryOutcome({
      admin,
      logId: parsed.logId,
      status: parsed.status,
      errorMessage: parsed.errorMessage ?? null,
      providerLabel: parsed.providerLabel || "apps-script-mailapp",
    });

    return NextResponse.json({ updated: true, logId: parsed.logId });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update email delivery status.",
      },
      { status: 400 }
    );
  }
}
