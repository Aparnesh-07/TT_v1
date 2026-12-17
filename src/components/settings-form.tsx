"use client";

import * as React from "react";
import { Save } from "lucide-react";
import type {
  EmailDeliveryLogRecord,
  StudentPreferencesRecord,
} from "@/types/database";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

const DAY_OPTIONS = [
  { day: 1, label: "Monday" },
  { day: 2, label: "Tuesday" },
  { day: 3, label: "Wednesday" },
  { day: 4, label: "Thursday" },
  { day: 5, label: "Friday" },
  { day: 6, label: "Saturday" },
  { day: 7, label: "Sunday" },
];

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
];

export function SettingsForm({
  initialPreferences,
  deliveryLogs,
}: {
  initialPreferences: StudentPreferencesRecord;
  deliveryLogs: EmailDeliveryLogRecord[];
}) {
  const [deliveryEmail, setDeliveryEmail] = React.useState(
    initialPreferences.delivery_email
  );
  const [deliveryTime, setDeliveryTime] = React.useState(
    initialPreferences.delivery_time.slice(0, 5)
  );
  const [timezone, setTimezone] = React.useState(
    initialPreferences.timezone || "Asia/Kolkata"
  );
  const [deliveryDays, setDeliveryDays] = React.useState<number[]>(
    initialPreferences.delivery_days ?? [1, 2, 3, 4, 5]
  );
  const [autoApplyRooms, setAutoApplyRooms] = React.useState(
    initialPreferences.auto_apply_room_changes
  );
  const [emailEnabled, setEmailEnabled] = React.useState(
    initialPreferences.email_enabled
  );

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  function toggleDay(day: number) {
    setDeliveryDays((prev) =>
      prev.includes(day)
        ? prev.filter((d) => d !== day)
        : [...prev, day].sort()
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const res = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delivery_email: deliveryEmail.trim(),
          delivery_time: deliveryTime,
          timezone: timezone.trim(),
          delivery_days: deliveryDays,
          auto_apply_room_changes: autoApplyRooms,
          email_enabled: emailEnabled,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to update settings.");
        return;
      }
      setSuccess("Delivery settings saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update settings."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your automated email address, delivery schedule (default
          07:00 AM Asia/Kolkata, Monday–Friday), and classroom resolution rules.
        </p>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Email &amp; Schedule Configuration</CardTitle>
            <CardDescription>
              Weekends (Saturday &amp; Sunday) are unchecked and skipped by
              default.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <Label htmlFor="set-email">
                  Delivery Email Address <span aria-hidden="true">*</span>
                </Label>
                <Input
                  id="set-email"
                  type="email"
                  autoComplete="email"
                  spellCheck={false}
                  required
                  value={deliveryEmail}
                  onChange={(e) => setDeliveryEmail(e.target.value)}
                />
              </div>

              <div className="grid gap-4 grid-cols-2">
                <div>
                  <Label htmlFor="set-time">Delivery Time</Label>
                  <Input
                    id="set-time"
                    type="time"
                    required
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="set-tz">Timezone (IANA)</Label>
                  <Select
                    id="set-tz"
                    value={
                      COMMON_TIMEZONES.includes(timezone) ? timezone : "custom"
                    }
                    onChange={(e) => {
                      if (e.target.value !== "custom") {
                        setTimezone(e.target.value);
                      }
                    }}
                  >
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                    {!COMMON_TIMEZONES.includes(timezone) ? (
                      <option value="custom">{timezone}</option>
                    ) : null}
                  </Select>
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-foreground mb-1.5">
                  Delivery Days
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {DAY_OPTIONS.map((opt) => {
                    const checked = deliveryDays.includes(opt.day);
                    return (
                      <label
                        key={opt.day}
                        className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm cursor-pointer hover:bg-muted/50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDay(opt.day)}
                          className="h-4 w-4 accent-primary"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="space-y-2.5 border-t border-border pt-4">
                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoApplyRooms}
                    onChange={(e) => setAutoApplyRooms(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Automatically apply valid classroom change notices</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Enable automated daily morning emails</span>
                </label>
              </div>

              <Button type="submit" className="w-full" disabled={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? "Saving..." : "Save Settings"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Email Delivery History</CardTitle>
            <CardDescription>
              Audit trail for daily scheduled dispatches and manual test
              emails.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {deliveryLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No email deliveries recorded yet.
              </p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-label="Email delivery logs"
                className="overflow-x-auto rounded-lg border border-border"
              >
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/60 uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Recipient</th>
                      <th className="px-3 py-2.5">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {deliveryLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/30">
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {log.scheduled_date}
                        </td>
                        <td className="px-3 py-2 capitalize">
                          {log.delivery_type}
                        </td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              log.status === "sent" ||
                              log.status === "no_classes"
                                ? "success"
                                : log.status === "failed"
                                ? "destructive"
                                : "secondary"
                            }
                          >
                            {log.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">{log.recipient}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {log.error_message
                            ? log.error_message
                            : log.provider_message_id
                            ? `Resend ID: ${log.provider_message_id}`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
