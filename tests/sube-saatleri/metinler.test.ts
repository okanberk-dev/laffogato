import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { WeeklyHours } from "@/lib/admin/days";
import { dailyWeeklyHours } from "@/lib/mobile/branch-hours";
import {
  defaultVenueStatus,
  ROOM_REPORT_MAX_AGE_MIN,
  toLiveStatus,
} from "@/lib/mobile/venue";
import { siteFaq } from "@/lib/seo/faq";
import { guideWithHours } from "@/lib/seo/guide-hours";
import { findGuide } from "@/lib/seo/guides";
import { fillHours, HOURS_TOKEN, siteHoursLines } from "@/lib/seo/hours-text";
import { visitDescription } from "@/lib/seo/pages";
import { siteGraphLd } from "@/lib/seo/structured-data";

// 4 Ara 2026 akşam denetimi A8 ve A10. Saat yazan sabit metinler (SSS ve
// FAQPage JSON-LD, Marina rehberi, /ziyaret açıklaması) saati panelin
// tuttuğu haftadan okur; llms metinleri de (1 Oca 2027). Canlı durumun oda
// bildirimi bir günden eskiyse ya da hiç yoksa iki şubede de aynı biçimde
// "bildirilmedi" (null) okunur.

const TUZLA = dailyWeeklyHours({ open: "08:30", close: "01:00" });
const MARINA: WeeklyHours = {
  ...dailyWeeklyHours({ open: "11:00", close: "22:00" }),
  mon: { open: "11:00", close: "22:00", closed: true },
};
const SETTINGS = {
  weeklyHours: TUZLA,
  branchHours: {
    marina: { weeklyHours: MARINA, updatedAt: "2026-12-04T08:00:00.000Z" },
  },
};

const root = new URL("../../", import.meta.url).pathname;

describe("siteHoursLines: metinlerin saati panelin haftası", () => {
  it("Tuzla'nın haftası ve panelin yazdığı Marina haftası", () => {
    expect(siteHoursLines(SETTINGS)).toEqual({
      tuzla: "Her gün 08:30 - 01:00",
      marina: "Pzt Kapalı · Sal-Paz 11:00 - 22:00",
    });
  });

  it("panel Marina'ya yazmadıysa kodun satırı; ayar yoksa kodun iki satırı", () => {
    expect(siteHoursLines({ weeklyHours: TUZLA }).marina).toBe("10:00 - 23:00");
    expect(siteHoursLines()).toEqual({
      tuzla: "Her gün 09:00 - 01:00",
      marina: "10:00 - 23:00",
    });
  });

  it("cümle içinde 'her gün' küçük, tablo hücresinde 'Her gün'", () => {
    const lines = siteHoursLines(SETTINGS);
    expect(fillHours(HOURS_TOKEN.tuzla, lines)).toBe("Her gün 08:30 - 01:00");
    expect(fillHours(`Saatler: ${HOURS_TOKEN.tuzla}.`, lines)).toBe(
      "Saatler: her gün 08:30 - 01:00.",
    );
  });
});

describe("SSS, rehber ve /ziyaret açıklaması", () => {
  const lines = siteHoursLines(SETTINGS);

  it("SSS'nin saat cevabı iki şubenin güncel saatini söyler, token kalmaz", () => {
    const faq = siteFaq(lines);
    const hours = faq.find((e) => e.q === "Çalışma saatleri nedir?");
    expect(hours?.a).toContain("her gün 08:30 - 01:00");
    expect(hours?.a).toContain("Pzt Kapalı · Sal-Paz 11:00 - 22:00");
    for (const e of faq) {
      expect(e.a).not.toMatch(/\{\{|09:00 - 01:00|10:00 - 23:00/);
    }
  });

  it("sabit bir kapanış günü yazmaz; kapalı günü yalnız panelin haftası söyler", () => {
    const answer = (l: typeof lines) =>
      siteFaq(l).find((e) => e.q === "Çalışma saatleri nedir?")?.a ?? "";
    expect(answer(lines)).not.toMatch(/1 Ocak|tüm yıl/i);
    const closedMonday = answer(
      siteHoursLines({
        weeklyHours: {
          ...TUZLA,
          mon: { open: "08:30", close: "01:00", closed: true },
        },
      }),
    );
    expect(closedMonday).toContain("Pzt Kapalı");
    expect(closedMonday).not.toMatch(/1 Ocak|tüm yıl/i);
    expect(closedMonday).not.toContain("{{");
  });

  it("SSS fiyat yazmaz: fiyat panelden değişir, cevap menüye yönlendirir", () => {
    for (const e of siteFaq(lines)) expect(e.a).not.toMatch(/\d\s*(₺|TL)/);
  });

  it("anasayfanın FAQPage JSON-LD'si sayfadaki SSS ile aynı saati yazar", () => {
    const graph = JSON.stringify(
      siteGraphLd({}, [], {
        ...SETTINGS,
        shippingFlatMinor: 0,
        shippingFreeThresholdMinor: 0,
      }),
    );
    expect(graph).toContain("her gün 08:30 - 01:00");
    expect(graph).not.toContain("{{");
  });

  it("Marina rehberi saatleri tokenla yazar; sayfa panelin haftasını basar", () => {
    const source = findGuide("tuzla-marina-kafe");
    expect(source).toBeDefined();
    const raw = JSON.stringify(source);
    expect(raw).not.toMatch(/\d{2}:\d{2}/);
    const filled = JSON.stringify(guideWithHours(source!, lines));
    expect(filled).not.toContain("{{");
    expect(filled).toContain("Pzt Kapalı · Sal-Paz 11:00 - 22:00");
    expect(filled).toContain("Her gün 08:30 - 01:00");
  });

  it("/ziyaret açıklaması köşkün saatini ayarlardan alır; yoksa saat yazmaz", () => {
    expect(visitDescription(lines.tuzla)).toContain(
      "Saatler: her gün 08:30 - 01:00",
    );
    expect(visitDescription(null)).not.toMatch(/\d{2}:\d{2}/);
  });

  it("llms metinleri saati aynı kuraldan alır, sabit saat yazmaz", () => {
    const source = readFileSync(`${root}src/lib/seo/llms.ts`, "utf8");
    expect(source).not.toMatch(/09:00|02:00|10:00 - 23:00/);
    expect(source).toContain("d.hours.tuzla");
    expect(source).toContain("d.hours.marina");
    const route = readFileSync(`${root}src/lib/seo/llms-response.ts`, "utf8");
    expect(route).toContain("siteHoursLines(settings)");
  });
});

describe("Canlı durum: oda bildirimi bir gün geçerli (A10)", () => {
  const settings = { weeklyHours: TUZLA, karaokeCapacity: 8 };
  const now = new Date("2026-12-04T15:00:00.000Z");
  const minutesAgo = (m: number) =>
    new Date(now.getTime() - m * 60_000).toISOString();
  const tuzlaRow = (updatedAt: string) => ({
    ...defaultVenueStatus(),
    wifi: "slow" as const,
    noise: "high" as const,
    power: false,
    note: "Gece etkinliği",
    updatedAt,
  });

  it("taze bildirim olduğu gibi gider", () => {
    const s = toLiveStatus(tuzlaRow(minutesAgo(120)), settings, now);
    expect(s).toMatchObject({
      updatedAgoMinutes: 120,
      wifi: "slow",
      noise: "high",
      power: false,
      note: "Gece etkinliği",
    });
  });

  it("bir günden eski bildirim 'bildirilmedi' okunur; yaşı yine söylenir", () => {
    const old = minutesAgo(ROOM_REPORT_MAX_AGE_MIN + 1);
    const s = toLiveStatus(tuzlaRow(old), settings, now);
    expect(s).toMatchObject({
      updatedAt: old,
      updatedAgoMinutes: ROOM_REPORT_MAX_AGE_MIN + 1,
      wifi: null,
      noise: null,
      power: null,
      note: "",
    });
  });

  it("hiç bildirilmemiş Tuzla ve Marina aynı biçimde", () => {
    const tuzla = toLiveStatus(defaultVenueStatus(), settings, now);
    const marina = toLiveStatus(
      // Marina's row after its switch moved: the switch is not a report.
      {
        ...defaultVenueStatus(),
        id: "branch:marina",
        updatedAt: minutesAgo(5),
      },
      settings,
      now,
      "marina",
    );
    for (const s of [tuzla, marina]) {
      expect(s).toMatchObject({
        updatedAt: "",
        updatedAgoMinutes: null,
        freeTables: null,
        wifi: null,
        noise: null,
        power: null,
        note: "",
      });
    }
  });
});
