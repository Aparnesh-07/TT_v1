import { Suspense } from "react";
import { CalendarClock } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/env";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { LoginForm } from "@/components/login-form";

async function LoginCardBody({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const configured = isSupabaseConfigured();

  if (!configured) {
    return (
      <Alert variant="warning" className="space-y-2">
        <p className="font-medium">Supabase environment variables not set</p>
        <p>
          Copy <code>.env.example</code> to <code>.env.local</code> and
          configure <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then apply{" "}
          <code>supabase/migrations/0001_initial_schema.sql</code>.
        </p>
      </Alert>
    );
  }

  return <LoginForm nextPath={next && next.startsWith("/") ? next : "/"} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-xs">
            <CalendarClock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">
            Daily Timetable Assistant
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign in to manage your timetable, elective batches, room notices,
            and 7:00 AM IST email delivery.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Account Access</CardTitle>
            <CardDescription>
              Protected personal portal via Supabase Authentication
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense
              fallback={
                <div className="h-44 animate-pulse rounded-lg bg-muted" />
              }
            >
              <LoginCardBody searchParams={searchParams} />
            </Suspense>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
