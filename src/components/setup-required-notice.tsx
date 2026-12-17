import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function SetupRequiredNotice({ title }: { title: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="warning">
          Supabase is not configured in this environment yet. Add your
          Supabase URL and keys to <code>.env.local</code>, apply{" "}
          <code>supabase/migrations/0001_initial_schema.sql</code>, and restart
          the dev server.
        </Alert>
        <p className="text-sm text-muted-foreground">
          Once configured, visit{" "}
          <Link href="/login" className="text-primary underline">
            Sign In
          </Link>{" "}
          to access your personalized timetable portal.
        </p>
      </CardContent>
    </Card>
  );
}
