import type { DailySchedulePlan } from "@/lib/email/daily-schedule";
import type { ClassType } from "@/types/database";

export interface RenderedDailyEmail {
  subject: string;
  html: string;
  text: string;
  kind: "classes" | "no_classes";
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function classTypeStyle(classType: ClassType): {
  label: string;
  borderColor: string;
  badgeBg: string;
  badgeText: string;
} {
  switch (classType) {
    case "practical":
      return {
        label: "Practical",
        borderColor: "#7c3aed",
        badgeBg: "#f3e8ff",
        badgeText: "#6d28d9",
      };
    case "tutorial":
      return {
        label: "Tutorial",
        borderColor: "#0d9488",
        badgeBg: "#ccfbf1",
        badgeText: "#0f766e",
      };
    case "lecture":
      return {
        label: "Lecture",
        borderColor: "#2563eb",
        badgeBg: "#dbeafe",
        badgeText: "#1d4ed8",
      };
    default:
      return {
        label: "Session",
        borderColor: "#475569",
        badgeBg: "#f1f5f9",
        badgeText: "#334155",
      };
  }
}

export function renderDailyEmail(plan: DailySchedulePlan): RenderedDailyEmail {
  const hasClasses = plan.classes.length > 0;
  const hasSubmissions = plan.submissionsDueToday.length > 0;
  const greeting = plan.recipientName?.trim()
    ? `Good morning, ${plan.recipientName.trim()}!`
    : "Good morning!";

  if (!hasClasses) {
    const subject = "No Classes Today";

    const textLines = [
      greeting,
      "",
      "You don't have any scheduled classes today.",
    ];

    if (hasSubmissions) {
      textLines.push("", "TODAY'S SUBMISSIONS");
      for (const sub of plan.submissionsDueToday) {
        textLines.push(
          `- ${sub.title} – ${sub.subjectLabel}`,
          `  Deadline: Today${sub.deadlineTime ? ` (${sub.deadlineTime})` : ""}`
        );
      }
    }

    textLines.push("", "Have a great day!");

    const submissionsHtml = hasSubmissions
      ? `
        <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0;">
          <p style="margin:0 0 12px 0;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#64748b;text-transform:uppercase;">Today's Submissions</p>
          ${plan.submissionsDueToday
            .map(
              (sub) => `
            <div style="margin-bottom:10px;padding:12px 14px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;">
              <div style="font-size:14px;font-weight:600;color:#0f172a;">${escapeHtml(sub.title)} &ndash; ${escapeHtml(sub.subjectLabel)}</div>
              <div style="margin-top:4px;font-size:13px;color:#92400e;">Deadline: Today${sub.deadlineTime ? ` (${escapeHtml(sub.deadlineTime)})` : ""}</div>
            </div>`
            )
            .join("")}
        </div>`
      : "";

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:28px 24px;">
              <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#64748b;text-transform:uppercase;">${escapeHtml(plan.formattedDate)}</p>
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;color:#0f172a;">No Classes Today</h1>
              <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(greeting)}</p>
              <p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">You don't have any scheduled classes today.</p>
              ${submissionsHtml}
              <p style="margin:24px 0 0 0;font-size:14px;color:#64748b;">Have a great day!</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    return {
      subject,
      html,
      text: textLines.join("\n"),
      kind: "no_classes",
    };
  }

  const subject = `Your Timetable for Today | ${plan.formattedDate}`;

  const textLines: string[] = [
    greeting,
    "",
    "Here's your personalized timetable for today.",
    "",
    plan.weekdayName.toUpperCase(),
    "",
  ];

  for (const item of plan.classes) {
    textLines.push(`${item.startTime} – ${item.endTime}`);
    textLines.push(`${item.subjectAbbreviation} (${classTypeStyle(item.classType).label})`);
    if (item.professorInitials) {
      textLines.push(`Professor: ${item.professorInitials}`);
    }
    const roomLine = item.classroom.displayRoom
      ? item.classroom.isShifted && item.classroom.originalRoom
        ? `Room: ${item.classroom.displayRoom} (Shifted from ${item.classroom.originalRoom})`
        : `Room: ${item.classroom.displayRoom}`
      : "Room: TBA";
    textLines.push(roomLine, "");
  }

  if (hasSubmissions) {
    textLines.push("TODAY'S SUBMISSIONS", "");
    for (const sub of plan.submissionsDueToday) {
      textLines.push(`- ${sub.title} – ${sub.subjectLabel}`);
      textLines.push(
        `  Deadline: Today${sub.deadlineTime ? ` (${sub.deadlineTime})` : ""}`
      );
    }
    textLines.push("");
  }

  textLines.push("Have a productive day!");

  const classCardsHtml = plan.classes
    .map((item) => {
      const style = classTypeStyle(item.classType);
      const roomDisplay = item.classroom.displayRoom
        ? escapeHtml(item.classroom.displayRoom)
        : "TBA";
      const shiftBadge =
        item.classroom.isShifted && item.classroom.originalRoom
          ? `<span style="display:inline-block;margin-left:6px;padding:2px 6px;border-radius:4px;background-color:#fef3c7;color:#92400e;font-size:11px;font-weight:600;">Shifted from ${escapeHtml(item.classroom.originalRoom)}</span>`
          : "";

      return `
      <div style="margin-bottom:12px;padding:14px 16px;background-color:#ffffff;border:1px solid #e2e8f0;border-left:4px solid ${style.borderColor};border-radius:8px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="vertical-align:top;">
              <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:13px;font-weight:600;color:#475569;">${escapeHtml(item.startTime)} &ndash; ${escapeHtml(item.endTime)}</div>
              <div style="margin-top:4px;font-size:18px;font-weight:700;color:#0f172a;">${escapeHtml(item.subjectAbbreviation)}</div>
            </td>
            <td align="right" style="vertical-align:top;">
              <span style="display:inline-block;padding:3px 9px;border-radius:999px;background-color:${style.badgeBg};color:${style.badgeText};font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">${style.label}</span>
            </td>
          </tr>
        </table>
        <div style="margin-top:10px;font-size:14px;line-height:1.5;color:#334155;">
          <div><strong style="color:#0f172a;">Room:</strong> ${roomDisplay}${shiftBadge}</div>
          ${
            item.professorInitials
              ? `<div><strong style="color:#0f172a;">Professor:</strong> ${escapeHtml(item.professorInitials)}</div>`
              : ""
          }
        </div>
      </div>`;
    })
    .join("");

  const submissionsHtml = hasSubmissions
    ? `
      <div style="margin-top:24px;padding-top:18px;border-top:1px solid #e2e8f0;">
        <p style="margin:0 0 12px 0;font-size:12px;font-weight:700;letter-spacing:0.06em;color:#64748b;text-transform:uppercase;">Today's Submissions</p>
        ${plan.submissionsDueToday
          .map(
            (sub) => `
          <div style="margin-bottom:10px;padding:12px 14px;background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;">
            <div style="font-size:14px;font-weight:600;color:#0f172a;">${escapeHtml(sub.title)} &ndash; ${escapeHtml(sub.subjectLabel)}</div>
            <div style="margin-top:4px;font-size:13px;color:#92400e;">Deadline: Today${sub.deadlineTime ? ` (${escapeHtml(sub.deadlineTime)})` : ""}</div>
          </div>`
          )
          .join("")}
      </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:24px 24px 18px 24px;background-color:#0f172a;color:#ffffff;">
              <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;letter-spacing:0.08em;color:#93c5fd;text-transform:uppercase;">${escapeHtml(plan.weekdayName)}</p>
              <h1 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">${escapeHtml(plan.formattedDate)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0 0 18px 0;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(greeting)} Here's your personalized timetable for today.</p>
              ${classCardsHtml}
              ${submissionsHtml}
              <p style="margin:24px 0 0 0;font-size:14px;color:#64748b;">Have a productive day!</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    html,
    text: textLines.join("\n"),
    kind: "classes",
  };
}
