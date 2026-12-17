export interface ZonedDateTimeParts {
  dateIso: string; // YYYY-MM-DD
  dayOfWeek: number; // 1 = Monday .. 7 = Sunday
  weekdayName: string; // Monday .. Sunday
  formattedDate: string; // e.g., Monday, 21 December
  timeHHMM: string; // 24-hour HH:MM
  minutesSinceMidnight: number;
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const FULL_WEEKDAY_NAME: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export function getZonedParts(
  instant: Date,
  timeZone = "Asia/Kolkata"
): ZonedDateTimeParts {
  const partsFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = partsFormatter.formatToParts(instant);
  const map = new Map<string, string>();
  for (const p of parts) {
    if (p.type !== "literal") map.set(p.type, p.value);
  }

  const year = map.get("year") ?? "1970";
  const month = map.get("month") ?? "01";
  const day = map.get("day") ?? "01";
  const rawHour = Number.parseInt(map.get("hour") ?? "0", 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number.parseInt(map.get("minute") ?? "0", 10);
  const shortWeekday = map.get("weekday") ?? "Mon";
  const dayOfWeek = WEEKDAY_INDEX[shortWeekday] ?? 1;
  const weekdayName = FULL_WEEKDAY_NAME[dayOfWeek] ?? "Monday";

  const longDateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return {
    dateIso: `${year}-${month}-${day}`,
    dayOfWeek,
    weekdayName,
    formattedDate: longDateFormatter.format(instant),
    timeHHMM: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  return h * 60 + m;
}
