-- Daily Timetable Assistant - Initial Schema, RLS, Indexes, and Storage Buckets

-- Enable required extensions
create extension if not exists pgcrypto;

-- Helper trigger function to maintain updated_at columns
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. Timetables (source metadata; at most one active per user)
create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Academic Timetable',
  department text,
  branch text,
  academic_term text,
  academic_year text,
  source_file_path text,
  source_file_type text,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create unique index if not exists idx_timetables_one_active_per_user
  on public.timetables (user_id)
  where is_active = true;

create index if not exists idx_timetables_user_id on public.timetables (user_id);

create trigger trg_timetables_updated_at
  before update on public.timetables
  for each row execute function public.set_updated_at();

-- 2. Elective groups extracted dynamically from a timetable
create table if not exists public.elective_groups (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  code text not null,
  name text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (timetable_id, code)
);

create index if not exists idx_elective_groups_timetable on public.elective_groups (timetable_id);

-- 3. Timetable batches (elective lab batches, common lab batches, or divisions)
create table if not exists public.timetable_batches (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  batch_type text not null check (batch_type in ('elective_lab', 'common_lab', 'division')),
  batch_code text not null,
  elective_group_id uuid references public.elective_groups(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  unique (timetable_id, batch_type, batch_code)
);

create index if not exists idx_timetable_batches_timetable on public.timetable_batches (timetable_id);

-- 4. Subjects
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  abbreviation text not null,
  full_name text,
  subject_type text not null default 'common' check (subject_type in ('common', 'elective')),
  elective_group_id uuid references public.elective_groups(id) on delete set null,
  professor_initials text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_subjects_timetable on public.subjects (timetable_id);
create unique index if not exists idx_subjects_unique_abbr_per_timetable
  on public.subjects (timetable_id, upper(abbreviation), coalesce(elective_group_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- 5. Class sessions (1 = Monday .. 7 = Sunday)
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  start_time time not null,
  end_time time not null,
  original_room text,
  class_type text not null default 'lecture' check (class_type in ('lecture', 'practical', 'tutorial', 'other')),
  professor_initials text,
  elective_group_id uuid references public.elective_groups(id) on delete set null,
  applicable_batches text[] not null default '{}',
  applicable_elective_lab_batches text[] not null default '{}',
  applicable_common_lab_batches text[] not null default '{}',
  is_common_to_all boolean not null default false,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  check (end_time > start_time)
);

create index if not exists idx_class_sessions_timetable_day
  on public.class_sessions (timetable_id, day_of_week, start_time);

-- 6. Student preferences (one row per user)
create table if not exists public.student_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  selected_elective_code text,
  selected_elective_lab_batch text,
  selected_common_lab_batch text,
  selected_division text,
  delivery_email text not null,
  delivery_time time not null default '07:00:00',
  timezone text not null default 'Asia/Kolkata',
  delivery_days smallint[] not null default '{1,2,3,4,5}',
  auto_apply_room_changes boolean not null default true,
  email_enabled boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_student_preferences_updated_at
  before update on public.student_preferences
  for each row execute function public.set_updated_at();

-- 7. Classroom change notices
create table if not exists public.classroom_change_notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Classroom Change Notice',
  source_file_path text,
  valid_from date not null,
  valid_until date not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  check (valid_until >= valid_from)
);

create index if not exists idx_classroom_notices_user_dates
  on public.classroom_change_notices (user_id, valid_from, valid_until);

create trigger trg_classroom_notices_updated_at
  before update on public.classroom_change_notices
  for each row execute function public.set_updated_at();

-- 8. Classroom mappings inside a notice
create table if not exists public.classroom_mappings (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.classroom_change_notices(id) on delete cascade,
  original_room text not null,
  shifted_room text not null
);

create index if not exists idx_classroom_mappings_notice
  on public.classroom_mappings (notice_id);

-- 9. Academic submissions
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  class_session_id uuid references public.class_sessions(id) on delete set null,
  subject_label text not null,
  title text not null,
  deadline_date date not null,
  deadline_time time,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_submissions_user_deadline
  on public.submissions (user_id, deadline_date, status);

create trigger trg_submissions_updated_at
  before update on public.submissions
  for each row execute function public.set_updated_at();

-- 10. Email delivery logs & idempotency
create table if not exists public.email_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scheduled_date date not null,
  scheduled_time time not null,
  delivery_type text not null default 'daily' check (delivery_type in ('daily', 'test')),
  recipient text not null,
  status text not null check (status in ('processing', 'sent', 'no_classes', 'skipped_weekend', 'failed')),
  provider_message_id text,
  error_message text,
  payload_summary jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_email_logs_user_created
  on public.email_delivery_logs (user_id, created_at desc);

-- Idempotency: at most one non-failed daily delivery attempt per user per local calendar date
create unique index if not exists idx_unique_daily_email_per_day
  on public.email_delivery_logs (user_id, scheduled_date)
  where delivery_type = 'daily'
    and status in ('processing', 'sent', 'no_classes', 'skipped_weekend');

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================

alter table public.timetables enable row level security;
alter table public.elective_groups enable row level security;
alter table public.timetable_batches enable row level security;
alter table public.subjects enable row level security;
alter table public.class_sessions enable row level security;
alter table public.student_preferences enable row level security;
alter table public.classroom_change_notices enable row level security;
alter table public.classroom_mappings enable row level security;
alter table public.submissions enable row level security;
alter table public.email_delivery_logs enable row level security;

-- Timetables
create policy "Users manage own timetables"
  on public.timetables for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Elective groups (scoped via timetable ownership)
create policy "Users manage own elective groups"
  on public.elective_groups for all
  using (
    exists (
      select 1 from public.timetables t
      where t.id = elective_groups.timetable_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.timetables t
      where t.id = elective_groups.timetable_id and t.user_id = auth.uid()
    )
  );

-- Timetable batches
create policy "Users manage own timetable batches"
  on public.timetable_batches for all
  using (
    exists (
      select 1 from public.timetables t
      where t.id = timetable_batches.timetable_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.timetables t
      where t.id = timetable_batches.timetable_id and t.user_id = auth.uid()
    )
  );

-- Subjects
create policy "Users manage own subjects"
  on public.subjects for all
  using (
    exists (
      select 1 from public.timetables t
      where t.id = subjects.timetable_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.timetables t
      where t.id = subjects.timetable_id and t.user_id = auth.uid()
    )
  );

-- Class sessions
create policy "Users manage own class sessions"
  on public.class_sessions for all
  using (
    exists (
      select 1 from public.timetables t
      where t.id = class_sessions.timetable_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.timetables t
      where t.id = class_sessions.timetable_id and t.user_id = auth.uid()
    )
  );

-- Student preferences
create policy "Users manage own preferences"
  on public.student_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Classroom change notices
create policy "Users manage own classroom notices"
  on public.classroom_change_notices for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Classroom mappings (scoped via notice ownership)
create policy "Users manage own classroom mappings"
  on public.classroom_mappings for all
  using (
    exists (
      select 1 from public.classroom_change_notices n
      where n.id = classroom_mappings.notice_id and n.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.classroom_change_notices n
      where n.id = classroom_mappings.notice_id and n.user_id = auth.uid()
    )
  );

-- Submissions
create policy "Users manage own submissions"
  on public.submissions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Email delivery logs (read-only for authenticated user; writes happen server-side via service role)
create policy "Users read own email delivery logs"
  on public.email_delivery_logs for select
  using (auth.uid() = user_id);

-- =============================================================================
-- Private Storage Buckets
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('timetables', 'timetables', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('classroom-notices', 'classroom-notices', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "Users manage own timetable files"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'timetables'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users manage own classroom notice files"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'classroom-notices'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'classroom-notices'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- =============================================================================
-- Explicit Role Grants (ensures PostgREST works regardless of project defaults)
-- =============================================================================

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
