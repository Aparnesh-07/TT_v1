// Supabase Edge Function: daily-email-dispatcher
// Invoked by pg_cron every 5 minutes; delegates deterministically to the Next.js /api/cron/daily-email endpoint
// so dashboard preview, manual test emails, and automated 7:00 AM IST delivery share one codebase.

// @ts-expect-error Deno global available in Supabase Edge Runtime
const APP_BASE_URL = Deno.env.get("APP_BASE_URL");
// @ts-expect-error Deno global available in Supabase Edge Runtime
const CRON_SECRET = Deno.env.get("CRON_SECRET");

// @ts-expect-error Deno.serve available in Supabase Edge Runtime
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!APP_BASE_URL || !CRON_SECRET) {
    return new Response(
      JSON.stringify({
        error: "Missing APP_BASE_URL or CRON_SECRET Edge Function secrets.",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const targetUrl = `${APP_BASE_URL.replace(/\/$/, "")}/api/cron/daily-email`;

  try {
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CRON_SECRET}`,
        "Content-Type": "application/json",
      },
    });

    const bodyText = await response.text();
    return new Response(bodyText, {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Dispatch request failed",
      }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }
});
