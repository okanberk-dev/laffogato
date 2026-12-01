import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  istanbulYear,
  retentionCutoff,
  yearEndCutoffMs,
} from "@/lib/retention-core";
import {
  cutoffFor,
  RETENTION_RULES,
  type RetentionRule,
} from "@/lib/retention";

const root = new URL("../../", import.meta.url).pathname;
const DAY_MS = 86_400_000;

const audit = RETENTION_RULES.find(
  (r) => r.id === "audit-logs",
) as RetentionRule;

/** A row is in scope when its stamp is before the cutoff (runRule's `.lt`). */
function eligible(createdAt: string, now: string): boolean {
  return createdAt < cutoffFor(audit, new Date(now));
}

describe("calendar-year retention cutoff (TTK m.82/6)", () => {
  it("is 1 January of (this Istanbul year - 10), 00:00 Istanbul", () => {
    expect(
      retentionCutoff(
        { fromYearEnd: true, years: 10 },
        new Date("2036-06-15T10:00:00Z"),
      ),
    ).toBe("2025-12-31T21:00:00.000Z");
    expect(cutoffFor(audit, new Date("2036-06-15T10:00:00Z"))).toBe(
      "2025-12-31T21:00:00.000Z",
    );
  });

  it("keeps a 2026 row through 31 Dec 2036, Istanbul (UTC 20:59:59)", () => {
    // Istanbul 2036-12-31 23:59:59: still year 2036, cutoff is 2026-01-01.
    expect(
      eligible("2026-06-01T09:00:00.000Z", "2036-12-31T20:59:59.000Z"),
    ).toBe(false);
    expect(
      eligible("2026-01-01T00:00:00.000Z", "2036-12-31T20:59:59.000Z"),
    ).toBe(false);
    // Even the first row of 2026 (Istanbul 00:00 = 2025-12-31T21:00Z) stays.
    expect(
      eligible("2025-12-31T21:00:00.000Z", "2036-12-31T20:59:59.000Z"),
    ).toBe(false);
  });

  it("lets a 2026 row go from 1 Jan 2037 00:00 Istanbul (UTC 21:00 the day before)", () => {
    const at = "2036-12-31T21:00:00.000Z"; // Istanbul 2037-01-01 00:00:00
    expect(istanbulYear(new Date(at))).toBe(2037);
    expect(cutoffFor(audit, new Date(at))).toBe("2026-12-31T21:00:00.000Z");
    expect(eligible("2026-06-01T09:00:00.000Z", at)).toBe(true);
    // The very last instant of Istanbul 2026 is in scope; the first of 2027 is not.
    expect(eligible("2026-12-31T20:59:59.999Z", at)).toBe(true);
    expect(eligible("2026-12-31T21:00:00.000Z", at)).toBe(false);
  });

  it("counts a row by the Istanbul calendar year, not the UTC one", () => {
    // 2026-12-31T22:00Z is Istanbul 2027-01-01 01:00: a 2027 row.
    const row = "2026-12-31T22:00:00.000Z";
    expect(istanbulYear(new Date(row))).toBe(2027);
    // Not yet on 1 Jan 2037 (a 2026 row's day), ...
    expect(eligible(row, "2036-12-31T21:00:00.000Z")).toBe(false);
    expect(eligible(row, "2037-06-01T00:00:00.000Z")).toBe(false);
    // ... but from 1 Jan 2038, Istanbul.
    expect(eligible(row, "2037-12-31T20:59:59.000Z")).toBe(false);
    expect(eligible(row, "2037-12-31T21:00:00.000Z")).toBe(true);
  });

  it("uses the Istanbul year of `now` too (UTC still in the old year)", () => {
    // 2036-12-31T22:30Z is Istanbul 2037-01-01 01:30.
    expect(cutoffFor(audit, new Date("2036-12-31T22:30:00Z"))).toBe(
      "2026-12-31T21:00:00.000Z",
    );
    // 2037-01-01T00:30Z is still Istanbul 2037, and so is all of 2037-01-01.
    expect(cutoffFor(audit, new Date("2037-01-01T00:30:00Z"))).toBe(
      "2026-12-31T21:00:00.000Z",
    );
  });

  it("never lets a row go before ten full years, and holds it at most about eleven", () => {
    for (const row of [
      "2026-01-01T00:00:00.000Z",
      "2026-07-01T00:00:00.000Z",
      "2026-12-31T20:59:59.999Z",
      "2028-02-29T12:00:00.000Z", // a leap day
      "2031-12-31T20:59:59.999Z",
    ]) {
      const year = istanbulYear(new Date(row));
      // The first Istanbul instant it may go.
      const goes = new Date(Date.UTC(year + 11, 0, 1) - 3 * 3600 * 1000);
      const heldMs = goes.getTime() - new Date(row).getTime();
      expect(heldMs).toBeGreaterThan(10 * 365 * DAY_MS);
      expect(heldMs).toBeLessThanOrEqual(11 * 366 * DAY_MS);
      // One millisecond before: kept; at that instant: in scope.
      expect(eligible(row, new Date(goes.getTime() - 1).toISOString())).toBe(
        false,
      );
      expect(eligible(row, goes.toISOString())).toBe(true);
    }
  });

  it("a row is always older than the database trigger's ten years when it goes", () => {
    // db/migrations/20261019170000: DELETE only below now - interval '10 years'.
    for (const now of [
      "2036-12-31T21:00:00.000Z",
      "2037-06-15T12:00:00.000Z",
      "2040-02-29T12:00:00.000Z",
      "2045-12-31T20:59:59.999Z",
    ]) {
      const n = new Date(now);
      const triggerCutoff = new Date(n);
      triggerCutoff.setUTCFullYear(triggerCutoff.getUTCFullYear() - 10);
      expect(yearEndCutoffMs(n, 10)).toBeLessThanOrEqual(
        triggerCutoff.getTime(),
      );
    }
  });

  it("matches nothing today: no 2026 row is in scope in 2026", () => {
    expect(
      eligible("2026-01-01T00:00:00.000Z", "2026-12-02T12:00:00.000Z"),
    ).toBe(false);
    expect(
      eligible("2015-12-31T20:59:59.000Z", "2026-12-02T12:00:00.000Z"),
    ).toBe(true);
  });

  it("can be written on the köşk's clock for an istanbulDay rule", () => {
    expect(
      retentionCutoff(
        { fromYearEnd: true, years: 10, istanbulDay: true },
        new Date("2037-03-01T00:00:00Z"),
      ),
    ).toBe("2027-01-01T00:00:00.000+03:00");
  });
});

describe("the audit-logs rule", () => {
  it("is ten calendar years from the year's end, with no days", () => {
    expect(audit.fromYearEnd).toBe(true);
    expect(audit.years).toBe(10);
    expect((audit as { days?: number }).days).toBeUndefined();
    expect(audit.rpc).toBeUndefined();
    expect(audit.istanbulDay).toBeUndefined();
  });

  it("keeps the published sentence verbatim and in the policy", () => {
    expect(audit.basis).toBe(
      "İşlemin gerçekleştiği tarihten itibaren 10 yıl. Kayıtlar değiştirilemez (append-only) olarak tutulur.",
    );
    const content = readFileSync(`${root}src/lib/legal/content.ts`, "utf8");
    expect(content).toContain(audit.basis);
  });

  it("names TTK m.82/6 and why it is kept up to about eleven years", () => {
    expect(audit.note).toMatch(/TTK m\.82\/6/);
    expect(audit.note).toMatch(/Y \+ 11/);
    expect(audit.note).toMatch(/LEGAL_UPDATED/);
  });
});

describe("the other rules are unchanged", () => {
  const now = new Date("2026-12-02T10:00:00.000Z");

  it("auth-attempts: now - 7 days", () => {
    const rule = RETENTION_RULES.find((r) => r.id === "auth-attempts")!;
    expect(cutoffFor(rule, now)).toBe("2026-11-25T10:00:00.000Z");
  });

  it("campaign-email-sends: now - 3 x 366 days", () => {
    const rule = RETENTION_RULES.find((r) => r.id === "campaign-email-sends")!;
    expect(cutoffFor(rule, now)).toBe("2023-11-30T10:00:00.000Z");
  });

  it("karaoke-guest-data and karaoke-reservations: köşk clock, now - N x 366 days", () => {
    const guest = RETENTION_RULES.find((r) => r.id === "karaoke-guest-data")!;
    const reservations = RETENTION_RULES.find(
      (r) => r.id === "karaoke-reservations",
    )!;
    expect(cutoffFor(guest, now)).toBe("2023-11-30T13:00:00.000+03:00");
    expect(cutoffFor(reservations, now)).toBe("2015-11-24T13:00:00.000+03:00");
  });

  it("every rule but audit-logs still counts plain days from now", () => {
    for (const rule of RETENTION_RULES) {
      if (rule.id === "audit-logs") continue;
      expect(rule.fromYearEnd).toBeUndefined();
      expect(rule.days).toBeGreaterThan(0);
      const ms = now.getTime() - rule.days! * DAY_MS;
      const expected = rule.istanbulDay
        ? new Date(ms + 3 * 3600 * 1000).toISOString().replace(/Z$/, "+03:00")
        : new Date(ms).toISOString();
      expect(cutoffFor(rule, now)).toBe(expected);
    }
  });
});
