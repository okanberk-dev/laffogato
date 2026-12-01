import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WeeklyHours } from "@/lib/admin/days";
import { DAYS_OF_WEEK } from "@/lib/admin/days";
import { DEFAULT_MOBILE_APP_CONFIG } from "@/lib/mobile/app-config";
import { overnightTailEnd, yesterdayClosesAt } from "@/lib/mobile/hours-core";
import { buildBootstrap } from "@/lib/mobile/menu-mapper";
import { isOpenByHours } from "@/lib/mobile/venue";
import { SITE } from "@/lib/seo/site";

// LM-S3 (2 Ara 2026): `venue.yesterdayClosesAt` ve `venue.hoursDay`. Değer,
// sunucunun "saatlere göre açık mı" kuralıyla (`isOpenByHours`) aynı okumadan
// gelir (`hours-core.ts`'in `overnightTailEnd`'i); "şu an açık mı" bilgisi
// önbellekte bayatlayacağı için bootstrap'ta değil `GET /live-status`'tadır.

const store = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/admin/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/store")>();
  return { ...actual, getSettings: store.getSettings };
});

type Row = { open: string; close: string; closed: boolean };

const open = (o: string, c: string): Row => ({
  open: o,
  close: c,
  closed: false,
});
const CLOSED: Row = { open: "09:00", close: "23:00", closed: true };

/** Every day the same, then `over` replaces some days. */
function week(
  base: Row,
  over: Partial<Record<(typeof DAYS_OF_WEEK)[number], Row>> = {},
): WeeklyHours {
  return Object.fromEntries(
    DAYS_OF_WEEK.map((d) => [d, { ...(over[d] ?? base) }]),
  ) as WeeklyHours;
}

// 2026-12-01 is a Tuesday in Istanbul (UTC+3, all year).
const TUE_0030 = new Date("2026-11-30T21:30:00Z");
const TUE_0059 = new Date("2026-11-30T21:59:00Z");
const TUE_0100 = new Date("2026-11-30T22:00:00Z");
const TUE_0130 = new Date("2026-11-30T22:30:00Z");
const MON_2359 = new Date("2026-11-30T20:59:00Z");
const TUE_0000 = new Date("2026-11-30T21:00:00Z");

const settingsOf = (weeklyHours: WeeklyHours) => ({
  phone: "+90 536 429 09 19",
  email: "info@example.com",
  address:
    "Postane Mah. Atatürk Cad. No: 28 İç Kapı No: 1 (Menemenci Cumhur’un yanı), 34940 Tuzla / İstanbul",
  weeklyHours,
  courierFeeMinor: 5500,
  isShopOpen: true,
  mobileApp: DEFAULT_MOBILE_APP_CONFIG,
});

const venueOf = (hours: WeeklyHours, now: Date) =>
  buildBootstrap(settingsOf(hours), SITE, now);

describe("venue.yesterdayClosesAt", () => {
  it("is yesterday's close when yesterday ran past midnight", () => {
    const hours = week(open("09:00", "23:00"), {
      mon: open("09:00", "01:00"),
    });
    const { venue } = venueOf(hours, TUE_0030);
    expect(venue.yesterdayClosesAt).toBe("01:00");
    // Today's own row is untouched.
    expect(venue.opensAt).toBe("09:00");
    expect(venue.closesAt).toBe("23:00");
  });

  it("stays the same all day: it does not turn '' once the tail is over", () => {
    const hours = week(open("09:00", "23:00"), {
      mon: open("09:00", "01:00"),
    });
    for (const at of [TUE_0030, TUE_0130]) {
      expect(venueOf(hours, at).venue.yesterdayClosesAt).toBe("01:00");
    }
  });

  it("is '' when yesterday closed the same day", () => {
    const hours = week(open("09:00", "23:00"));
    expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("");
  });

  it("is '' when yesterday was closed", () => {
    const hours = week(open("09:00", "01:00"), { mon: CLOSED });
    const { venue } = venueOf(hours, TUE_0030);
    expect(venue.yesterdayClosesAt).toBe("");
    expect(venue.opensAt).toBe("09:00");
  });

  it("is '' for '18:00 - 00:00' and '18:00 - 24:00': nothing is open after midnight", () => {
    for (const close of ["00:00", "24:00"]) {
      const hours = week(open("09:00", "23:00"), {
        mon: open("18:00", close),
      });
      expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("");
      // ... which is how the server's own rule reads it.
      expect(isOpenByHours(hours, TUE_0000)).toBe(false);
      expect(isOpenByHours(hours, TUE_0030)).toBe(false);
    }
  });

  it("reads close == open ('09:00 - 09:00') as a full-night tail, like the server", () => {
    const hours = week(open("10:00", "23:00"), { mon: open("09:00", "09:00") });
    expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("09:00");
    expect(isOpenByHours(hours, TUE_0030)).toBe(true);
    expect(isOpenByHours(hours, new Date("2026-12-01T05:59:00Z"))).toBe(true); // 08:59
  });

  it("writes unpadded stored times as HH:MM", () => {
    const hours = week(open("09:00", "23:00"), { mon: open("9:00", "1:30") });
    expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("01:30");
  });

  it("is '' for a row that does not parse", () => {
    const hours = week(open("09:00", "23:00"), { mon: open("09:00", "late") });
    expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("");
  });
});

describe("Istanbul midnight boundary (UTC 20:59 / 21:00)", () => {
  const hours = week(open("09:00", "23:00"), {
    sun: open("10:00", "02:00"),
    mon: open("09:00", "01:00"),
  });

  it("20:59Z is still Monday 23:59: yesterday is Sunday", () => {
    const { venue } = venueOf(hours, MON_2359);
    expect(venue.hoursDay).toBe("2026-11-30");
    expect(venue.yesterdayClosesAt).toBe("02:00");
    expect(venue.closesAt).toBe("01:00"); // Monday's own row
  });

  it("21:00Z is Tuesday 00:00: yesterday is Monday", () => {
    const { venue } = venueOf(hours, TUE_0000);
    expect(venue.hoursDay).toBe("2026-12-01");
    expect(venue.yesterdayClosesAt).toBe("01:00");
    expect(venue.closesAt).toBe("23:00"); // Tuesday's own row
  });

  it("rolls over the week: Monday looks back to Sunday", () => {
    // Monday 2026-11-30 00:30 Istanbul = 2026-11-29T21:30Z.
    const { venue } = venueOf(hours, new Date("2026-11-29T21:30:00Z"));
    expect(venue.hoursDay).toBe("2026-11-30");
    expect(venue.yesterdayClosesAt).toBe("02:00");
  });

  it("hoursDay is the Istanbul day, not the UTC day, all through 21:00Z-23:59Z", () => {
    expect(
      venueOf(hours, new Date("2026-11-30T23:59:00Z")).venue.hoursDay,
    ).toBe("2026-12-01");
    expect(
      venueOf(hours, new Date("2026-12-01T20:59:00Z")).venue.hoursDay,
    ).toBe("2026-12-01");
    expect(
      venueOf(hours, new Date("2026-12-01T21:00:00Z")).venue.hoursDay,
    ).toBe("2026-12-02");
  });

  it("a year boundary: 31 Dec 21:00Z is already 1 Jan in Istanbul", () => {
    expect(
      venueOf(hours, new Date("2026-12-31T21:00:00Z")).venue.hoursDay,
    ).toBe("2027-01-01");
  });
});

describe("agrees with the server's 'open by hours' rule", () => {
  it("at 00:30 open, at 01:30 closed, for '09:00 - 01:00' yesterday", () => {
    const hours = week(open("09:00", "23:00"), { mon: open("09:00", "01:00") });
    expect(isOpenByHours(hours, TUE_0030)).toBe(true);
    expect(isOpenByHours(hours, TUE_0059)).toBe(true);
    expect(isOpenByHours(hours, TUE_0100)).toBe(false);
    expect(isOpenByHours(hours, TUE_0130)).toBe(false);
    expect(venueOf(hours, TUE_0030).venue.yesterdayClosesAt).toBe("01:00");
  });

  it("for every minute of the early morning, 'minutes < yesterdayClosesAt' IS isOpenByHours (today closed, so only the tail can open it)", () => {
    const rows: Row[] = [
      open("09:00", "01:00"),
      open("18:00", "00:00"),
      open("18:00", "24:00"),
      open("09:00", "09:00"),
      open("22:00", "05:30"),
      open("09:00", "23:00"),
      CLOSED,
    ];
    for (const yesterday of rows) {
      const hours = week(CLOSED, { mon: yesterday });
      const label = yesterdayClosesAt(hours, TUE_0030);
      const [hh, mm] = label ? label.split(":").map(Number) : [0, 0];
      const end = label ? hh * 60 + mm : 0;
      for (let minute = 0; minute < 24 * 60; minute++) {
        // Tuesday 00:00 Istanbul is 21:00Z on the 30th.
        const t = new Date(Date.UTC(2026, 10, 30, 21, minute));
        expect(
          isOpenByHours(hours, t),
          `${yesterday.open}-${yesterday.close} @${minute}`,
        ).toBe(minute < end);
      }
    }
  });

  it("overnightTailEnd is what isOpenByHours uses for yesterday", () => {
    expect(overnightTailEnd(open("09:00", "01:00"))).toBe(60);
    expect(overnightTailEnd(open("09:00", "23:00"))).toBeNull();
    expect(overnightTailEnd(open("18:00", "00:00"))).toBeNull();
    expect(overnightTailEnd(CLOSED)).toBeNull();
    expect(overnightTailEnd(undefined)).toBeNull();
  });
});

describe("branches[]", () => {
  it("Tuzla repeats the venue's value; Marina (10:00 - 23:00) has none", () => {
    const hours = week(open("09:00", "23:00"), { mon: open("09:00", "01:00") });
    const b = venueOf(hours, TUE_0030);
    expect(b.branches[0].id).toBe("tuzla");
    expect(b.branches[0].yesterdayClosesAt).toBe("01:00");
    expect(b.branches[0].yesterdayClosesAt).toBe(b.venue.yesterdayClosesAt);
    const marina = b.branches.find((x) => x.id === "marina");
    expect(marina?.yesterdayClosesAt).toBe("");
    expect(marina?.opensAt).toBe("10:00");
  });
});

describe("GET /api/mobile/v1/bootstrap: only additions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(TUE_0030);
    store.getSettings.mockResolvedValue(
      settingsOf(week(open("09:00", "23:00"), { mon: open("09:00", "01:00") })),
    );
  });
  afterEach(() => vi.useRealTimers());

  it("serves the two new fields beside every old one", async () => {
    const { GET } = await import("@/app/api/mobile/v1/bootstrap/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
    const body = await res.json();
    expect(body.venue.yesterdayClosesAt).toBe("01:00");
    expect(body.venue.hoursDay).toBe("2026-12-01");
    // The old venue fields are all still there, with their old values.
    for (const key of [
      "name",
      "shortName",
      "addressLines",
      "landmark",
      "mapsQuery",
      "phone",
      "email",
      "lat",
      "lng",
      "hours",
      "opensAt",
      "closesAt",
    ]) {
      expect(body.venue, key).toHaveProperty(key);
    }
    expect(body.venue.opensAt).toBe("09:00");
    expect(body.venue.closesAt).toBe("23:00");
    expect(body.hoursLabel).toBeTruthy();
    expect(body.branches[0].yesterdayClosesAt).toBe("01:00");
    // No "open now" in a document the CDN keeps for up to an hour.
    expect(body.venue).not.toHaveProperty("openNow");
    expect(body.venue).not.toHaveProperty("isOpen");
  });
});
