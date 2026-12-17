# Daily Timetable Assistant

A lightweight, automated personal timetable assistant built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Supabase** (PostgreSQL, Auth, Storage, `pg_cron` + Edge Functions), **Google Gemini 3.5 Flash** (for upload-time OCR/vision extraction), and **Resend** (for daily email delivery at 7:00 AM IST, Monday–Friday).

## Features

- **AI Timetable Upload & Editable Preview**: Upload PNG, JPG/JPEG, WebP, or PDF timetables. Gemini 3.5 Flash extracts spatial grid structure (merged periods, multi-batch cells, elective groups, lab batches, professor initials, rooms), highlights uncertain fields, and lets you edit, add, delete, split, or merge sessions before saving.
- **Dynamic Elective & Lab Batch Filtering**: Zero hardcoded subject or batch names. Dynamically populates department electives, elective lab batches, and common lab batches from your active timetable and filters classes deterministically using exact token matching.
- **Classroom Change Management**: Upload room-shift notices (image or PDF), review extracted mappings, set inclusive `valid_from` / `valid_until` dates, and automatically show shifted classrooms (`Shifted from ...`) during active periods while reverting automatically after expiry.
- **Lightweight Submissions Tracker**: Track pending, in-progress, and completed academic deadlines; uncompleted submissions due today are automatically included in the morning email.
- **Automated 7:00 AM IST Email Delivery**: Runs Monday–Friday via Supabase `pg_cron` + `/api/cron/daily-email`, skips weekends automatically, sends a concise "No Classes Today" email on empty weekdays, prevents duplicate sends with a PostgreSQL partial unique index, and logs every attempt.

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Required variables:

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only, used for cron & delivery logs) |
| `AI_PROVIDER` | `gemini` (default) |
| `GEMINI_API_KEY` | Google AI Studio API key (used only during timetable/notice upload) |
| `GEMINI_MODEL` | `gemini-3.5-flash` (default) |
| `RESEND_API_KEY` | Resend API key |
| `RESEND_FROM_EMAIL` | Sender address (e.g. `Timetable Assistant <onboarding@resend.dev>` or your verified domain) |
| `CRON_SECRET` | Random secret shared between `pg_cron` / Edge Function and `/api/cron/daily-email` |
| `APP_BASE_URL` | Deployed URL (e.g. `https://your-app.vercel.app`) |

> **Resend Sandbox Note:** If you haven't verified a custom domain in Resend, `onboarding@resend.dev` can still send emails **to the email address registered on your Resend account**, which works for a single-user personal assistant at \$0/month.

### 3. Apply Supabase Database Migrations

In your Supabase Dashboard **SQL Editor** (or via `npx supabase db push`):

1. Run [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) to create all tables, indexes, idempotency constraints, RLS policies, and private storage buckets (`timetables`, `classroom-notices`).

### 4. Run Locally & Run Tests

```bash
npm test          # Run Vitest unit & logic tests
npm run typecheck # TypeScript check
npm run lint      # ESLint
npm run dev       # Start local dev server at http://localhost:3000
```

---

## Production Deployment (Vercel + Supabase)

1. **Deploy Next.js to Vercel**:
   - Push this repository to GitHub and import into Vercel.
   - Add all environment variables from `.env.example` in Vercel Project Settings (updating `APP_BASE_URL` to your `https://...vercel.app` domain).
2. **Configure Supabase Auth Redirects**:
   - In Supabase Auth -> URL Configuration, add `https://your-app.vercel.app/auth/callback` to Redirect URLs.
3. **Enable Automated 7:00 AM IST Scheduling (`pg_cron`)**:
   - In Supabase SQL Editor, store your Vault secrets:
     ```sql
     select vault.create_secret('https://your-app.vercel.app', 'app_base_url');
     select vault.create_secret('your-cron-secret', 'cron_secret');
     ```
   - Run [`supabase/migrations/0002_pg_cron_schedule.sql`](supabase/migrations/0002_pg_cron_schedule.sql).
   - *(Optional)* If deploying the Edge Function dispatcher (`supabase/functions/daily-email-dispatcher/index.ts`), run:
     ```bash
     npx supabase functions deploy daily-email-dispatcher
     npx supabase secrets set APP_BASE_URL=https://your-app.vercel.app CRON_SECRET=your-cron-secret
     ```
4. **Verify**:
   - Sign in, upload a timetable on `/timetable`, select your elective & lab batches on `/preferences`, confirm your email & `07:00` `Asia/Kolkata` schedule on `/settings`, and click **Send Test Email** on `/`.
