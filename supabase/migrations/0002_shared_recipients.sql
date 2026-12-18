-- Multi-recipient support: allow the timetable owner to add classmates/recipients
-- with their own email and elective/lab batch selections, sharing the owner's active
-- timetable and classroom change notices.

create table if not exists public.email_recipients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text,
  email text not null,
  selected_elective_code text,
  selected_elective_lab_batch text,
  selected_common_lab_batch text,
  selected_division text,
  include_submissions boolean not null default false,
  email_enabled boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_email_recipients_owner_email
  on public.email_recipients (user_id, lower(email));

create index if not exists idx_email_recipients_user_id
  on public.email_recipients (user_id);

create trigger trg_email_recipients_updated_at
  before update on public.email_recipients
  for each row execute function public.set_updated_at();

alter table public.email_recipients enable row level security;

create policy "Users manage own email recipients"
  on public.email_recipients for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.email_recipients to authenticated;
grant all on public.email_recipients to service_role;

-- Update daily email idempotency to be per (owner user_id, recipient email, scheduled_date)
-- so each recipient receives at most one daily email per day independently.
alter table public.email_delivery_logs
  add column if not exists recipient_id uuid references public.email_recipients(id) on delete set null;

drop index if exists public.idx_unique_daily_email_per_day;

create unique index if not exists idx_unique_daily_email_per_recipient_day
  on public.email_delivery_logs (user_id, lower(recipient), scheduled_date)
  where delivery_type = 'daily'
    and status in ('processing', 'sent', 'no_classes', 'skipped_weekend');
