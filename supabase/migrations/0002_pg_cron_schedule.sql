-- Enable pg_cron and pg_net extensions for reliable cloud scheduling
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Before running this migration in production, store your secrets in Supabase Vault:
--   select vault.create_secret('https://your-app.vercel.app', 'app_base_url');
--   select vault.create_secret('your-cron-secret', 'cron_secret');
--
-- Alternatively, replace the vault lookups below with your Edge Function URL
-- (https://<project-ref>.supabase.co/functions/v1/daily-email-dispatcher).

-- Schedule every 5 minutes so configurable delivery_time & timezone settings
-- (default 07:00 AM Asia/Kolkata, Mon-Fri) trigger reliably with idempotency protection.
-- Note: For fixed 07:00 AM IST Monday-Friday only, the UTC cron expression is '30 1 * * 1-5'.

select cron.unschedule('daily-timetable-email-dispatch')
where exists (
  select 1 from cron.job where jobname = 'daily-timetable-email-dispatch'
);

select cron.schedule(
  'daily-timetable-email-dispatch',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (
      select decrypted_secret from vault.decrypted_secrets where name = 'app_base_url' limit 1
    ) || '/api/cron/daily-email',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
