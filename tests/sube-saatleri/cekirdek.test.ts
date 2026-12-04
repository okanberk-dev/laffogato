import { describe, expect, it } from "vitest";

import { busyAt } from "@/lib/admin/change-marker";
import { branchHoursVars } from "@/lib/email/venue";
import type { WeeklyHours } from "@/lib/admin/days";
import {
  branchHoursView,
  dailyWeeklyHours,
  normalizeBranchHours,
  openingHoursSummary,
  parseWeeklyHours,
  sameWeeklyHours,
  withBranchHours,
} from "@/lib/mobile/branch-hours";
import {
  branchHoursLabel,
  buildBootstrapBranches,
} from "@/lib/mobile/menu-mapper";
import { branchClosedForOrder, branchWeeklyHours } from "@/lib/mobile/venue";
import { parsePanelHoursWrite } from "@/lib/panel/hours-link-core";

// Marina'nın saatleri kodda sabitti (10:00 - 23:00, her gün). Artık köşkün
// paneli şubenin haftasını yazar; yazılmadıkça her şey bugünkü gibi.

const TUZLA = dailyWeeklyHours({ open: "09:00", close: "02:00" });
// Pazartesi kapalı, hafta sonu geç kapanan bir Marina haftası.
const MARINA: WeeklyHours = {
  ...dailyWeeklyHours({ open: "11:00", close: "22:00" }),
  mon: { open: "11:00", close: "22:00", closed: true },
  sat: { open: "11:00", close: "01:00", closed: false },
  sun: { open: "11:00", close: "01:00", closed: false },
};
const STORED = {
  marina: { weeklyHours: MARINA, updatedAt: "2026-12-04T08:00:00.000Z" },
};

/** İstanbul saatiyle (UTC+3) bir an. */
const istanbul = (day: string, hhmm: string) =>
  new Date(`${day}T${hhmm}:00+03:00`);
// 7 Aralık 2026 Pazartesi, 5 Aralık Cumartesi, 3 Aralık Perşembe.
const MON = "2026-12-07";
const SAT = "2026-12-05";
const THU = "2026-12-03";

describe("haftanın okunuşu (uçtan gelen)", () => {
  it("tam ve geçerli hafta kabul", () => {
    const r = parseWeeklyHours(MARINA);
    expect(r).toEqual({ ok: true, weeklyHours: MARINA });
  });
  it("eksik gün, bozuk saat, fazla alan reddedilir ve yeri söylenir", () => {
    const { tue: _tue, ...noTue } = MARINA;
    void _tue;
    expect(parseWeeklyHours(noTue)).toEqual({
      ok: false,
      field: "weeklyHours.tue",
    });
    expect(
      parseWeeklyHours({
        ...MARINA,
        wed: { open: "24:00", close: "22:00", closed: false },
      }),
    ).toEqual({ ok: false, field: "weeklyHours.wed.open" });
    expect(
      parseWeeklyHours({
        ...MARINA,
        wed: { open: "9:00", close: "22:00", closed: false },
      }),
    ).toEqual({ ok: false, field: "weeklyHours.wed.open" });
    expect(
      parseWeeklyHours({ ...MARINA, fri: { open: "11:00", close: "22:00" } }),
    ).toEqual({ ok: false, field: "weeklyHours.fri.closed" });
    expect(
      parseWeeklyHours({ ...MARINA, fri: { ...MARINA.fri, note: "x" } }),
    ).toEqual({ ok: false, field: "weeklyHours.fri.note" });
    expect(parseWeeklyHours({ ...MARINA, holiday: MARINA.mon })).toEqual({
      ok: false,
      field: "weeklyHours.holiday",
    });
    expect(parseWeeklyHours([])).toEqual({ ok: false, field: "weeklyHours" });
  });
  it("yazım gövdesi: hafta, null (varsayılana dön) ve actor", () => {
    expect(
      parsePanelHoursWrite({ weeklyHours: MARINA, actor: " Okan " }),
    ).toEqual({
      ok: true,
      weeklyHours: MARINA,
      actor: "Okan",
    });
    expect(parsePanelHoursWrite({ weeklyHours: null })).toEqual({
      ok: true,
      weeklyHours: null,
      actor: "panel",
    });
    expect(parsePanelHoursWrite({})).toEqual({
      ok: false,
      field: "weeklyHours",
    });
    expect(parsePanelHoursWrite({ weeklyHours: null, extra: 1 })).toEqual({
      ok: false,
      field: "extra",
    });
    expect(parsePanelHoursWrite({ weeklyHours: null, actor: 5 })).toEqual({
      ok: false,
      field: "actor",
    });
  });
});

describe("sütunun okunuşu", () => {
  it("bozuk değer {}; bozuk kayıt ve Tuzla'nın kaydı düşer", () => {
    expect(normalizeBranchHours(null)).toEqual({});
    expect(normalizeBranchHours("x")).toEqual({});
    expect(
      normalizeBranchHours({
        ...STORED,
        tuzla: { weeklyHours: MARINA, updatedAt: "" },
        kadikoy: { weeklyHours: { mon: MARINA.mon }, updatedAt: "" },
        "Bad Id": { weeklyHours: MARINA, updatedAt: "" },
      }),
    ).toEqual(STORED);
  });
  it("yazma: kayıt eklenir, null kaydı siler, diğerlerine dokunmaz", () => {
    const now = new Date("2026-12-04T09:00:00.000Z");
    const other = { kadikoy: { weeklyHours: TUZLA, updatedAt: "x" } };
    const next = withBranchHours(other, "marina", MARINA, now);
    expect(next.marina).toEqual({
      weeklyHours: MARINA,
      updatedAt: now.toISOString(),
    });
    expect(next.kadikoy).toBe(other.kadikoy);
    expect(withBranchHours(next, "marina", null, now)).toEqual(other);
  });
  it("aynı hafta karşılaştırması ve Ayarlar metni", () => {
    expect(sameWeeklyHours(MARINA, { ...MARINA })).toBe(true);
    expect(sameWeeklyHours(MARINA, TUZLA)).toBe(false);
    expect(sameWeeklyHours(null, null)).toBe(true);
    expect(sameWeeklyHours(null, MARINA)).toBe(false);
    expect(openingHoursSummary(MARINA)).toBe(
      "mon Kapalı · tue 11:00-22:00 · wed 11:00-22:00 · thu 11:00-22:00 · fri 11:00-22:00 · sat 11:00-01:00 · sun 11:00-01:00",
    );
  });
});

describe("tek kural: panelin haftası, yoksa kodun satırı, yoksa Tuzla", () => {
  it("yazılmamış Marina bugünkü gibi 10:00 - 23:00", () => {
    const v = branchHoursView("marina", TUZLA);
    expect(v.source).toBe("site");
    expect(v.weeklyHours).toEqual(
      dailyWeeklyHours({ open: "10:00", close: "23:00" }),
    );
    expect(branchHoursLabel(v)).toBe("10:00 - 23:00");
    expect(branchWeeklyHours("marina", TUZLA)).toEqual(v.weeklyHours);
  });
  it("panelin yazdığı Marina haftası", () => {
    const v = branchHoursView("marina", TUZLA, STORED);
    expect(v.source).toBe("panel");
    expect(v.weeklyHours).toBe(MARINA);
    expect(v.updatedAt).toBe(STORED.marina.updatedAt);
    expect(branchHoursLabel(v)).toBe(
      "Pzt Kapalı · Sal-Cum 11:00 - 22:00 · Cmt-Paz 11:00 - 01:00",
    );
  });
  it("Tuzla her zaman ayarların haftası; bilinmeyen şube Tuzla'nın", () => {
    expect(
      branchHoursView("tuzla", TUZLA, { tuzla: STORED.marina } as never).source,
    ).toBe("settings");
    expect(branchWeeklyHours("tuzla", TUZLA, STORED)).toBe(TUZLA);
    expect(branchHoursView("kadikoy", TUZLA).source).toBe("none");
    expect(branchWeeklyHours("kadikoy", TUZLA)).toBe(TUZLA);
  });
  it("her gün aynı panel haftası 'Her gün' der", () => {
    const every = dailyWeeklyHours({ open: "10:00", close: "23:00" });
    const v = branchHoursView("marina", TUZLA, {
      marina: { weeklyHours: every, updatedAt: "" },
    });
    expect(branchHoursLabel(v)).toBe("Her gün 10:00 - 23:00");
  });
});

describe("okuyucular panelin haftasına uyar", () => {
  it("masa siparişi: Marina pazartesi kapalı, perşembe 10:30'da henüz kapalı", () => {
    // Yazılmamışken 10:30 açık (10:00 - 23:00).
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul(THU, "10:30"),
      ),
    ).toBeNull();
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul(THU, "10:30"),
        STORED,
      ),
    ).toEqual({ branch: "marina", opensAt: "11:00" });
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul(MON, "14:00"),
        STORED,
      ),
    ).toEqual({ branch: "marina", opensAt: "11:00" });
    // Kapalı pazartesi sabahı "yarın 11:00" der; 14:00'te saat yeter.
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul(MON, "09:00"),
        STORED,
      ),
    ).toEqual({ branch: "marina", opensAt: "yarın 11:00" });
    // Pazartesi ve salı kapalıysa açılış günün adıyla.
    const twoDays = {
      marina: {
        weeklyHours: { ...MARINA, tue: { ...MARINA.tue, closed: true } },
        updatedAt: "",
      },
    };
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul(MON, "14:00"),
        twoDays,
      ),
    ).toEqual({ branch: "marina", opensAt: "Çarşamba 11:00" });
    // Cumartesi gece yarısından sonra 00:30 hâlâ açık (01:00'e kadar).
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "auto",
        null,
        istanbul("2026-12-06", "00:30"),
        STORED,
      ),
    ).toBeNull();
    // Elle Açık her saati geçer, elle Kapalı açılış söylemez (bugünkü kural).
    expect(
      branchClosedForOrder(
        "marina",
        TUZLA,
        "open",
        null,
        istanbul(MON, "14:00"),
        STORED,
      ),
    ).toBeNull();
    // Tuzla'nın siparişi Marina'nın haftasından etkilenmez.
    expect(
      branchClosedForOrder(
        "tuzla",
        TUZLA,
        "auto",
        null,
        istanbul(MON, "14:00"),
        STORED,
      ),
    ).toBeNull();
  });

  it("sipariş zili: Tuzla kapalıyken Marina'nın panel saati zili uyanık tutar", () => {
    const tuzlaClosedAllWeek: WeeklyHours = Object.fromEntries(
      Object.entries(TUZLA).map(([d, h]) => [d, { ...h, closed: true }]),
    ) as WeeklyHours;
    const satNoon = istanbul(SAT, "12:00").getTime();
    const monNoon = istanbul(MON, "12:00").getTime();
    expect(busyAt(tuzlaClosedAllWeek, "auto", satNoon, {}, STORED)).toBe(true);
    // Pazartesi Marina panel haftasında kapalı: zil uyur.
    expect(busyAt(tuzlaClosedAllWeek, "auto", monNoon, {}, STORED)).toBe(false);
    // Yazılmamışken Marina her gün açık: pazartesi de uyanık (bugünkü gibi).
    expect(busyAt(tuzlaClosedAllWeek, "auto", monNoon, {})).toBe(true);
  });

  it("uygulamanın bootstrap'ı: Marina'nın satırı ve günleri", () => {
    const settings = {
      phone: "",
      weeklyHours: TUZLA,
      address: "",
      mobileApp: { venue: { mapsQuery: "" } },
    } as never;
    const site = {
      name: "L'Affogato",
      address: {},
      phone: "",
      geo: { latitude: 0, longitude: 0 },
    } as never;
    const now = istanbul(MON, "12:00");
    const before = buildBootstrapBranches(settings, site, now, [
      "tuzla",
      "marina",
    ]);
    const m0 = before.find((b) => b.id === "marina")!;
    expect(m0.hoursLabel).toBe("10:00 - 23:00");
    expect(m0.opensAt).toBe("10:00");
    const after = buildBootstrapBranches(
      { ...(settings as object), branchHours: STORED } as never,
      site,
      now,
      ["tuzla", "marina"],
    );
    const m1 = after.find((b) => b.id === "marina")!;
    expect(m1.hoursLabel).toBe(
      "Pzt Kapalı · Sal-Cum 11:00 - 22:00 · Cmt-Paz 11:00 - 01:00",
    );
    expect(m1.opensAt).toBe("");
    expect(m1.hours).toHaveLength(7);
    // Tuzla'nın kaydı değişmez.
    expect(after[0]).toEqual(before[0]);
  });
});

describe("şube siparişinin e-postasındaki saat satırı", () => {
  it("panel yazmadıkça boş (kodun satırı kalır), yazınca panelin haftası", () => {
    const none = { weeklyHours: TUZLA, branchHours: {} };
    const written = { weeklyHours: TUZLA, branchHours: STORED };
    expect(branchHoursVars("marina", none, branchHoursLabel)).toEqual({});
    expect(branchHoursVars("tuzla", written, branchHoursLabel)).toEqual({});
    expect(branchHoursVars(null, written, branchHoursLabel)).toEqual({});
    expect(branchHoursVars("marina", written, branchHoursLabel)).toEqual({
      KOSK_SAAT: "Pzt Kapalı · Sal-Cum 11:00 - 22:00 · Cmt-Paz 11:00 - 01:00",
    });
  });
});
