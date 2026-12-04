// Pure (no server-only, no database): a branch's opening hours (4 Dec 2026).
//
// Until now Marina's hours were in the code (src/lib/seo/branches.ts
// `MARINA_HOURS`, 10:00 - 23:00 every day) and only a release could change
// them, while Tuzla's are the settings' (Ayarlar › Saatler,
// `settings.weeklyHours`). The owner edits a branch in the köşk's panel
// (lafmaliyet), so the panel now writes a branch's week through the signed
// `POST /api/panel/hours` (docs/PANEL-HOURS.md), into
// `settings."branchHours"`:
//
//   { "<branch id>": { "weeklyHours": WeeklyHours, "updatedAt": iso } }
//
// One rule for every reader (order acceptance, the live status, the app's
// bootstrap, the visit page, the mails): a branch other than Tuzla goes by
// the week the panel wrote; without one, by the site's own line for it (the
// code's `dailyHours`, today's behaviour); without that either, by Tuzla's
// posted hours (`branchWeeklyHours`, as before). Tuzla's own week stays in
// `settings.weeklyHours`, whoever writes it: an entry under "tuzla" here is
// never read.

import {
  DAYS_OF_WEEK,
  type DayOfWeek,
  type OpeningHour,
  type WeeklyHours,
} from "@/lib/admin/days";
import { HOME_BRANCH, isBranchId } from "@/lib/panel/branches";
import { otherBranchById } from "@/lib/seo/branches";

/** A branch's week as the panel wrote it. */
export interface StoredBranchHours {
  weeklyHours: WeeklyHours;
  /** When the panel wrote it (ISO, UTC). */
  updatedAt: string;
}

/** `settings."branchHours"`: by branch id, Tuzla never among them. */
export type BranchHoursMap = Readonly<Record<string, StoredBranchHours>>;

/** "HH:MM", 00:00 to 23:59 (Ayarlar › Saatler's rule). */
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function isHourMinute(value: unknown): value is string {
  return typeof value === "string" && HHMM.test(value);
}

/** Every day the same open and close (the code's `dailyHours`). */
export function dailyWeeklyHours(daily: {
  open: string;
  close: string;
}): WeeklyHours {
  return Object.fromEntries(
    DAYS_OF_WEEK.map((d) => [
      d,
      { open: daily.open, close: daily.close, closed: false },
    ]),
  ) as WeeklyHours;
}

function readDay(raw: unknown): OpeningHour | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.closed !== "boolean") return null;
  if (!isHourMinute(r.open) || !isHourMinute(r.close)) return null;
  return { open: r.open, close: r.close, closed: r.closed };
}

export type WeeklyHoursInput =
  { ok: true; weeklyHours: WeeklyHours } | { ok: false; field: string };

/**
 * A full week from the wire: all seven days ("mon" … "sun"), each
 * `{ open: "HH:MM", close: "HH:MM", closed: boolean }`, nothing else. A
 * close not later than the open runs past midnight ("10:00" - "02:00"), as
 * in Ayarlar › Saatler; "00:00" is midnight. `field` names the first bad
 * part (`weeklyHours.tue.close`).
 */
export function parseWeeklyHours(raw: unknown): WeeklyHoursInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, field: "weeklyHours" };
  }
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(r)) {
    if (!(DAYS_OF_WEEK as readonly string[]).includes(key)) {
      return { ok: false, field: `weeklyHours.${key}` };
    }
  }
  const out = {} as WeeklyHours;
  for (const day of DAYS_OF_WEEK) {
    const value = r[day];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, field: `weeklyHours.${day}` };
    }
    const v = value as Record<string, unknown>;
    for (const part of Object.keys(v)) {
      if (part !== "open" && part !== "close" && part !== "closed") {
        return { ok: false, field: `weeklyHours.${day}.${part}` };
      }
    }
    for (const part of ["open", "close"] as const) {
      if (!isHourMinute(v[part])) {
        return { ok: false, field: `weeklyHours.${day}.${part}` };
      }
    }
    if (typeof v.closed !== "boolean") {
      return { ok: false, field: `weeklyHours.${day}.closed` };
    }
    out[day as DayOfWeek] = {
      open: v.open as string,
      close: v.close as string,
      closed: v.closed,
    };
  }
  return { ok: true, weeklyHours: out };
}

/**
 * The column as the code reads it: a damaged value is `{}`, an entry that
 * is not a full valid week is dropped (that branch goes by its default, as
 * if never written), and Tuzla's entry is dropped (its week is
 * `settings.weeklyHours`).
 */
export function normalizeBranchHours(
  raw: unknown,
): Record<string, StoredBranchHours> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, StoredBranchHours> = {};
  for (const [branch, entry] of Object.entries(raw as object)) {
    if (!isBranchId(branch) || branch === HOME_BRANCH) continue;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const e = entry as Record<string, unknown>;
    const week = e.weeklyHours;
    if (!week || typeof week !== "object" || Array.isArray(week)) continue;
    const days = DAYS_OF_WEEK.map((d) =>
      readDay((week as Record<string, unknown>)[d]),
    );
    if (days.some((d) => d === null)) continue;
    out[branch] = {
      weeklyHours: Object.fromEntries(
        DAYS_OF_WEEK.map((d, i) => [d, days[i]]),
      ) as WeeklyHours,
      updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : "",
    };
  }
  return out;
}

/**
 * Where a branch's hours come from:
 * - `settings`: Tuzla's, `settings.weeklyHours` (Ayarlar › Saatler, or the
 *   panel through the same endpoint);
 * - `panel`: another branch's week the panel wrote;
 * - `site`: another branch's line in the code (Marina 10:00 - 23:00), what
 *   it went by before the panel could write one;
 * - `none`: a branch the site knows no hours for.
 */
export type BranchHoursSource = "settings" | "panel" | "site" | "none";

export interface BranchHoursView {
  branch: string;
  /** Null only for `none`: the caller then goes by Tuzla's (as before). */
  weeklyHours: WeeklyHours | null;
  source: BranchHoursSource;
  /**
   * The code's one-line label for `site` ("10:00 - 23:00": no days were
   * named, so none are printed); "" otherwise, the reader then labels the
   * week (`branchHoursLabel` in menu-mapper.ts).
   */
  siteLabel: string;
  /** When the panel wrote it (`panel` only); "" otherwise. */
  updatedAt: string;
}

/** A branch's hours, by the one rule above. */
export function branchHoursView(
  branch: string,
  homeHours: WeeklyHours,
  stored: BranchHoursMap = {},
): BranchHoursView {
  if (branch === HOME_BRANCH) {
    return {
      branch,
      weeklyHours: homeHours,
      source: "settings",
      siteLabel: "",
      updatedAt: "",
    };
  }
  const own = Object.prototype.hasOwnProperty.call(stored, branch)
    ? stored[branch]
    : undefined;
  if (own) {
    return {
      branch,
      weeklyHours: own.weeklyHours,
      source: "panel",
      siteLabel: "",
      updatedAt: own.updatedAt,
    };
  }
  const site = otherBranchById(branch);
  if (site?.dailyHours) {
    return {
      branch,
      weeklyHours: dailyWeeklyHours(site.dailyHours),
      source: "site",
      siteLabel: site.hoursLabel.trim(),
      updatedAt: "",
    };
  }
  return {
    branch,
    weeklyHours: null,
    source: "none",
    siteLabel: "",
    updatedAt: "",
  };
}

/**
 * `settings."branchHours"` with one branch's week set (or, `null`, taken
 * out: the branch goes back to its default). Never Tuzla's.
 */
export function withBranchHours(
  stored: BranchHoursMap,
  branch: string,
  weeklyHours: WeeklyHours | null,
  now: Date,
): Record<string, StoredBranchHours> {
  const next: Record<string, StoredBranchHours> = { ...stored };
  if (weeklyHours) {
    next[branch] = { weeklyHours, updatedAt: now.toISOString() };
  } else {
    delete next[branch];
  }
  return next;
}

/** Whether two weeks say the same thing, day by day. */
export function sameWeeklyHours(
  a: WeeklyHours | null,
  b: WeeklyHours | null,
): boolean {
  if (!a || !b) return a === b;
  // A stored week missing a day (an old row) is simply not the same week.
  return DAYS_OF_WEEK.every(
    (d) =>
      a[d]?.open === b[d]?.open &&
      a[d]?.close === b[d]?.close &&
      a[d]?.closed === b[d]?.closed,
  );
}

/**
 * `settings.openingHours` for a week, as Ayarlar › Saatler writes it beside
 * `weeklyHours` ("mon 09:00-02:00 · sun Kapalı"): Tuzla's week written by
 * the panel keeps that text in step too.
 */
export function openingHoursSummary(weekly: WeeklyHours): string {
  return DAYS_OF_WEEK.map((d) =>
    weekly[d].closed
      ? `${d} Kapalı`
      : `${d} ${weekly[d].open}-${weekly[d].close}`,
  ).join(" · ");
}

/** What setting one branch's week does to the settings (`planBranchHours`). */
export interface BranchHoursPlan {
  /** The week before and after (Tuzla: `weeklyHours`; else the entry). */
  before: WeeklyHours | null;
  after: WeeklyHours | null;
  /** The settings fields to write; null: the week was already that. */
  update: {
    weeklyHours?: WeeklyHours;
    openingHours?: string;
    branchHours?: Record<string, StoredBranchHours>;
  } | null;
}

/**
 * The write of one branch's week, decided from the settings as read:
 * Tuzla's is `weeklyHours` with its `openingHours` text (as Ayarlar ›
 * Saatler writes them); another branch's is its entry in `branchHours`,
 * `null` taking it out. Tuzla's week cannot be null (throws: the route
 * refuses it first).
 */
export function planBranchHours(
  settings: { weeklyHours: WeeklyHours; branchHours: BranchHoursMap },
  branch: string,
  weeklyHours: WeeklyHours | null,
  now: Date,
): BranchHoursPlan {
  if (branch === HOME_BRANCH) {
    if (!weeklyHours) throw new Error("Tuzla's week cannot be cleared");
    const before = settings.weeklyHours;
    return {
      before,
      after: weeklyHours,
      update: sameWeeklyHours(before, weeklyHours)
        ? null
        : { weeklyHours, openingHours: openingHoursSummary(weeklyHours) },
    };
  }
  const own = Object.prototype.hasOwnProperty.call(settings.branchHours, branch)
    ? settings.branchHours[branch].weeklyHours
    : null;
  return {
    before: own,
    after: weeklyHours,
    update: sameWeeklyHours(own, weeklyHours)
      ? null
      : {
          branchHours: withBranchHours(
            settings.branchHours,
            branch,
            weeklyHours,
            now,
          ),
        },
  };
}
