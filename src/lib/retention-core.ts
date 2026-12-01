/**
 * The pure half of the periodic destruction (`src/lib/retention.ts`): how a
 * rule's cutoff instant is worked out. No database, no `server-only`, so
 * `tests/imha/` runs it directly.
 *
 * Two ways to count a period:
 *
 *   - **days** (`days`): `now - days`. Every rule but one.
 *   - **calendar years from the year's end** (`fromYearEnd` + `years`): a
 *     record made in year Y is kept through the END of year Y + `years` and
 *     may go from 1 January of Y + `years` + 1, on the köşk's clock. That is
 *     how the Turkish Commercial Code counts a bookkeeping retention period
 *     (TTK m.82/6; VUK m.253): the period starts at the end of the calendar
 *     year the record was made in, not on the record's own day. Used by the
 *     olay kaydı (`audit-logs`).
 */

/** The köşk's clock: Türkiye keeps UTC+3 all year (CLAUDE.md rule 22). */
export const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;

export const DAY_MS = 86_400_000;

/** The period part of a rule: exactly one of the two forms. */
export type RetentionPeriod =
  | {
      /** How long a row may live. */
      days: number;
      years?: never;
      fromYearEnd?: never;
    }
  | {
      days?: never;
      /**
       * Full calendar years kept AFTER the year the record was made in: a
       * 2026 row with `years: 10` is kept through 31 Dec 2036 and may go from
       * 1 Jan 2037, Istanbul time.
       */
      years: number;
      /** The count starts at the end of the record's calendar year. */
      fromYearEnd: true;
    };

export interface RetentionPeriodRule {
  istanbulDay?: boolean;
}

/** An instant on the köşk's clock: "2026-10-21T01:30:00.000+03:00". */
export function istanbulIso(ms: number): string {
  return new Date(ms + ISTANBUL_OFFSET_MS)
    .toISOString()
    .replace(/Z$/, "+03:00");
}

/** The calendar year `at` falls in on the köşk's clock. */
export function istanbulYear(at: Date | number): number {
  const ms = typeof at === "number" ? at : at.getTime();
  return new Date(ms + ISTANBUL_OFFSET_MS).getUTCFullYear();
}

/**
 * The instant (UTC ms) rows made before it are past a `years`-year
 * calendar-year retention period: 00:00 on 1 January of
 * `(istanbulYear(now) - years)`, Istanbul time. A row with `createdAt` before
 * it was made in year `istanbulYear(now) - years - 1` or earlier, so its
 * period (through the end of year + `years`) is over; one made at or after
 * it is not.
 */
export function yearEndCutoffMs(now: Date | number, years: number): number {
  return Date.UTC(istanbulYear(now) - years, 0, 1) - ISTANBUL_OFFSET_MS;
}

/**
 * The cutoff a rule is run with. Rows whose stamp is before it are in scope.
 * On an `istanbulDay` rule it is written on the köşk's clock ("…+03:00"),
 * otherwise as the UTC ISO text the `createdAt`-style columns hold (string
 * order is time order).
 */
export function retentionCutoff(
  rule: RetentionPeriod & RetentionPeriodRule,
  now: Date,
): string {
  const at =
    rule.fromYearEnd === true
      ? yearEndCutoffMs(now, rule.years)
      : now.getTime() - rule.days * DAY_MS;
  return rule.istanbulDay ? istanbulIso(at) : new Date(at).toISOString();
}
