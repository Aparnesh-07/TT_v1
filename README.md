# Daily Timetable Assistant

A lightweight, automated personal timetable assistant built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Supabase** (PostgreSQL, Auth, Storage), **Google Gemini 3.5 Flash Lite** (upload-time OCR/vision extraction), and **Google Apps Script (`MailApp`)** for automated weekday 7:00 AM IST email delivery directly from your personal Gmail account.

## Features

- **AI Timetable Upload & Editable Preview**: Upload PNG, JPG/JPEG, WebP, or PDF timetables. Gemini extracts spatial grid structure (2-hour merged labs, multi-batch cells, elective groups, lab batches, professor initials, rooms), highlights uncertain fields, and lets you edit, add, delete, split, or merge sessions before saving.
- **Dynamic Elective & Lab Batch Filtering**: Zero hardcoded subject or batch names. Dynamically populates department electives, elective lab batches, and common lab batches from your active timetable and filters classes deterministically using exact token matching.
- **Classroom Change Management**: Upload room-shift notices (image or PDF), review extracted mappings, set inclusive `valid_from` / `valid_until` dates, and automatically show shifted classrooms (`Shifted from ...`) during active periods while reverting automatically after expiry.
- **Lightweight Submissions Tracker**: Track pending, in-progress, and completed academic deadlines; uncompleted submissions due today are automatically included in the morning email.
- **Automated 7:00 AM IST Gmail Delivery**: A Google Apps Script time-driven trigger (`Asia/Kolkata`) fetches your pre-filtered HTML email from `/api/email/daily`, sends it via `MailApp.sendEmail()`, skips Saturdays and Sundays, prevents duplicate sends via a PostgreSQL partial unique index, and logs every delivery outcome back to `/api/email/daily/status`.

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
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-only) |
| `AI_PROVIDER` | `gemini` (default) |
| `GEMINI_API_KEY` | Google AI Studio API key (used only during timetable/notice upload) |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` (default) |
| `CRON_SECRET` | Random secret (`openssl rand -hex 32`) shared between Google Apps Script and `/api/email/*` |
| `APP_BASE_URL` | Deployed Vercel URL (e.g. `https://your-app.vercel.app`) |

### 3. Apply Supabase Database Migration

In your Supabase Dashboard **SQL Editor**, run:
1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) to create all tables, indexes, idempotency constraints, RLS policies, role grants, and private storage buckets (`timetables`, `classroom-notices`).
2. [`supabase/migrations/0002_shared_recipients.sql`](supabase/migrations/0002_shared_recipients.sql) to enable adding classmates on `/recipients` sharing your active timetable and room notices with per-recipient daily idempotency.

### 4. Run Locally & Run Tests

```bash
npm test          # Run Vitest unit & logic tests
npm run typecheck # TypeScript check
npm run lint      # ESLint
npm run dev       # Start local dev server at http://localhost:3000
```

---

## Production Deployment (Vercel + Supabase + Google Apps Script)

### 1. Deploy Backend & Management UI to Vercel
- Push to GitHub and import into Vercel.
- Add all environment variables from `.env.example` in **Vercel Project Settings -> Environment Variables**.
- In **Supabase Auth -> URL Configuration**, add `https://your-app.vercel.app/auth/callback` to **Redirect URLs**.

### 2. Set Up Google Apps Script (Gmail `MailApp` & 07:00 AM IST Trigger)
1. Go to https://script.google.com and click **New project**.
2. In **Project Settings**:
   - Check **"Show `appsscript.json` manifest file in editor"**.
   - Set **Time zone** to **`(GMT+05:30) India Standard Time - Kolkata`** (`Asia/Kolkata`).
   - Scroll to **Script Properties** and add:
     - `APP_BASE_URL` = `https://your-app.vercel.app`
     - `CRON_SECRET` = *(exact same `CRON_SECRET` configured in Vercel)*
3. Replace `appsscript.json` with [`google-apps-script/appsscript.json`](google-apps-script/appsscript.json) and `Code.gs` with [`google-apps-script/Code.gs`](google-apps-script/Code.gs), then save.
4. Select **`sendTestEmail`** from the function dropdown and click **Run**:
   - Approve the Gmail (`MailApp`) and external URL (`UrlFetchApp`) permissions when prompted.
   - Verify you receive the `[Test]` email in your Gmail inbox and see the `test` entry logged under **Settings -> Email Delivery History**.
5. Select **`installWeekdayTrigger`** from the function dropdown and click **Run** once:
   - This installs a single time-driven trigger for `sendDailyTimetableEmail` at **07:00 AM `Asia/Kolkata`**.
   - Both the Apps Script and the backend automatically skip Saturdays and Sundays and enforce single-send daily idempotency.
