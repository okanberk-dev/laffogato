import type { DayOfWeek, OpeningHour, WeeklyHours } from "@/lib/admin/days";

/**
 * The venue's clock and the posted-hours reading, as pure functions.
 *
 * No "server-only" and no database: `venue.ts` (live status, order gates) and
 * `menu-mapper.ts` (`GET /bootstrap`) both read the posted hours, and they
 * must read them the same way. The overnight rule lives here once:
 * `isOpenByHours` (venue.ts) and `yesterdayClosesAt` (bootstrap) both go
 * through `overnightTailEnd`, so "is the cafe open at 00:30" and "when does
 * yesterday's row close" cannot drift apart.
 */

export const VENUE_TIMEZONE = "Europe/Istanbul";

const DAY_FROM_SHORT: Record<string, DayOfWeek> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

export const DAY_BEFORE: Record<DayOfWeek, DayOfWeek> = {
  mon: "sun",
  tue: "mon",
  wed: "tue",
  thu: "wed",
  fri: "thu",
  sat: "fri",
  sun: "sat",
};

/** Wall-clock parts of an instant as seen in Tuzla (rule 22). */
export function istanbulClock(now: Date): {
  day: DayOfWeek;
  minutes: number;
  date: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: VENUE_TIMEZONE,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "";
  const day = DAY_FROM_SHORT[get("weekday")] ?? "mon";
  const hour = parseInt(get("hour"), 10) || 0;
  const minute = parseInt(get("minute"), 10) || 0;
  return {
    day,
    minutes: hour * 60 + minute,
    date: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

/** "HH:MM" → minutes since midnight; "24:00" is the end of the day. */
export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/**
 * How far past midnight a day's row runs into the NEXT calendar day, in
 * minutes after 00:00; null when it does not.
 *
 * A row whose close is not later than its open ("09:00 - 01:00", and also
 * "09:00 - 09:00") runs past midnight; the stretch after 00:00 belongs to
 * this row's day, not to the day it falls on. A close of "00:00" is read the
 * same way (close <= open) but its tail is zero minutes long: nothing is open
 * after midnight, so it is null here. "24:00" is a same-day close.
 * A closed day, or a time that does not parse, has no tail.
 */
export function overnightTailEnd(row: OpeningHour | undefined): number | null {
  if (!row || row.closed) return null;
  const open = parseClock(row.open);
  const close = parseClock(row.close);
  if (open === null || close === null) return null;
  if (close <= open && close > 0) return close;
  return null;
}

function clockLabel(minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Yesterday's row's close, "HH:MM", when it runs past midnight into today
 * (`GET /bootstrap` `venue.yesterdayClosesAt`); "" when yesterday was closed
 * or closed the same day. "Yesterday" is the Istanbul calendar day before
 * `now`'s. So on a Tuesday 00:30 with Monday "09:00 - 01:00" this is "01:00":
 * the room is still open until then, by the same reading `isOpenByHours` has.
 */
export function yesterdayClosesAt(hours: WeeklyHours, now: Date): string {
  const end = overnightTailEnd(hours[DAY_BEFORE[istanbulClock(now).day]]);
  return end === null ? "" : clockLabel(end);
}
