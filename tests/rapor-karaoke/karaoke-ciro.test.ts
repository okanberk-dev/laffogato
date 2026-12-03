import { describe, expect, it } from "vitest";

import type { KaraokeRevenueRow } from "@/lib/admin/karaoke-money";
import { REPORT_METRICS } from "@/lib/admin/report-metrics";
import {
  bucketRevenue,
  comparedHeadlines,
  karaokePaceAt,
  karaokeRevenueFrom,
  karaokeShares,
  reportsOverviewFrom,
  revenuePaceAt,
  withKaraokeBuckets,
  type BucketGranularity,
  type RevenueOrder,
} from "@/lib/admin/store";

// Raporlar'daki Net / Brüt ciro ve İade, sitede kartla ödenmiş karaoke ön
// ödemesini de sayar (sahip, 22 Kas 2026). Sipariş sayısı ve ortalama sepet
// siparişlerin kendisidir; köşkte elle eklenen rezervasyon (ödeme yok) sayılmaz.

// 3 Aralık 2026 15:00 İstanbul (UTC+3).
const NOW = new Date("2026-12-03T12:00:00Z");

function order(
  createdAt: string,
  totalMinor: number,
  refundMinor = 0,
): RevenueOrder {
  return {
    status: refundMinor > 0 ? "refunded" : "completed",
    createdAt,
    totalMinor,
    refunds: refundMinor
      ? ([{ amountMinor: refundMinor, at: createdAt }] as never)
      : [],
  } as RevenueOrder;
}

const ORDERS: RevenueOrder[] = [
  order("2026-12-03T08:00:00Z", 40_000),
  order("2026-12-02T10:00:00Z", 25_000),
  order("2026-11-28T10:00:00Z", 60_000),
  order("2026-11-20T10:00:00Z", 30_000),
  order("2026-11-01T10:00:00Z", 50_000),
];

const BOOKINGS: KaraokeRevenueRow[] = [
  // Bugün kartla ödendi.
  {
    paymentStatus: "paid",
    paidMinor: 100_000,
    paidAt: "2026-12-03T09:00:00Z",
    createdAt: "2026-12-01T09:00:00Z",
  },
  // Dün ödendi, geç iptalin payı (30.000) geri verildi.
  {
    paymentStatus: "refunded",
    paidMinor: 80_000,
    refundMinor: 30_000,
    paidAt: "2026-12-02T18:00:00Z",
    createdAt: "2026-12-02T17:00:00Z",
  },
  // Tamamı geri verildi: brüt ve iadeye girer, nete girmez, sayılmaz.
  {
    paymentStatus: "refunded",
    paidMinor: 50_000,
    refundMinor: null,
    paidAt: "2026-11-29T18:00:00Z",
    createdAt: "2026-11-29T17:00:00Z",
  },
  // Köşkte elle eklendi: para kasadan geçmedi, sayılmaz.
  {
    paymentStatus: "none",
    paidMinor: 0,
    createdAt: "2026-12-03T07:00:00Z",
  },
  // Önceki dönemde (7 gün öncesinin içinde) ödendi.
  {
    paymentStatus: "paid",
    paidMinor: 70_000,
    paidAt: "2026-11-24T12:00:00Z",
    createdAt: "2026-11-24T12:00:00Z",
  },
];

const PERIODS: [BucketGranularity, number][] = [
  ["day", 7],
  ["day", 14],
  ["day", 30],
  ["week", 4],
  ["week", 12],
  ["month", 3],
  ["month", 12],
];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("Raporlar: karaoke ön ödemesi ciroda", () => {
  it.each(PERIODS)(
    "%s × %i: kutucuklar grafiğin çubuklarının toplamına eşit",
    (g, n) => {
      const o = reportsOverviewFrom(ORDERS, BOOKINGS, g, n, NOW);
      const t = o.compared.current;
      expect(sum(o.buckets.map((b) => b.revenueMinor))).toBe(t.netRevenueMinor);
      expect(sum(o.buckets.map((b) => b.grossMinor))).toBe(t.grossRevenueMinor);
      expect(sum(o.buckets.map((b) => b.refundedMinor))).toBe(t.refundedMinor);
      expect(sum(o.buckets.map((b) => b.orderCount))).toBe(t.totalOrders);
    },
  );

  it.each(PERIODS)(
    "%s × %i: karaoke satırı karaoke kartının dönem rakamına eşit",
    (g, n) => {
      const o = reportsOverviewFrom(ORDERS, BOOKINGS, g, n, NOW);
      const card = karaokeRevenueFrom(BOOKINGS, g, n, NOW);
      expect(o.karaokeShare.current.netMinor).toBe(card.periodNetMinor);
      expect(o.karaokeShare.current.count).toBe(card.periodCount);
      expect(sum(o.buckets.map((b) => b.karaokeNetMinor ?? 0))).toBe(
        o.karaokeShare.current.netMinor,
      );
    },
  );

  it("7 gün: rakamlar elle hesaplanana eşit", () => {
    const o = reportsOverviewFrom(ORDERS, BOOKINGS, "day", 7, NOW);
    const plain = comparedHeadlines(ORDERS, "day", 7, NOW).current;
    const s = o.karaokeShare.current;
    // 100.000 + 80.000 + 50.000 tahsil; 100.000 + 50.000 kaldı.
    expect(s).toEqual({
      grossMinor: 230_000,
      netMinor: 150_000,
      refundedMinor: 80_000,
      count: 2,
    });
    const t = o.compared.current;
    expect(t.grossRevenueMinor).toBe(plain.grossRevenueMinor + 230_000);
    expect(t.netRevenueMinor).toBe(plain.netRevenueMinor + 150_000);
    expect(t.refundedMinor).toBe(plain.refundedMinor + 80_000);
    // Sipariş sayısı ve ortalama sepet siparişlerin kendisi.
    expect(t.totalOrders).toBe(plain.totalOrders);
    expect(t.averageOrderMinor).toBe(plain.averageOrderMinor);
    // Önceki dönemdeki ödeme karşılaştırmaya girer.
    expect(o.karaokeShare.previous.netMinor).toBe(70_000);
  });

  it("köşkte elle eklenen rezervasyon hiçbir şey eklemez", () => {
    const desk = BOOKINGS.filter((b) => b.paymentStatus === "none");
    const buckets = bucketRevenue([...ORDERS], "day", 7, NOW);
    expect(
      withKaraokeBuckets(buckets, desk, "day").map((b) => b.grossMinor),
    ).toEqual(buckets.map((b) => b.grossMinor));
    const s = karaokeShares(desk, "day", 7, NOW).current;
    expect(s).toEqual({
      grossMinor: 0,
      netMinor: 0,
      refundedMinor: 0,
      count: 0,
    });
  });

  it("ödendiği günün çubuğuna yazılır, sipariş sayısı değişmez", () => {
    const buckets = withKaraokeBuckets(
      bucketRevenue([...ORDERS], "day", 7, NOW),
      BOOKINGS,
      "day",
    );
    const today = buckets[buckets.length - 1];
    const yesterday = buckets[buckets.length - 2];
    expect(today.karaokeGrossMinor).toBe(100_000);
    expect(today.karaokeNetMinor).toBe(100_000);
    expect(yesterday.karaokeGrossMinor).toBe(80_000);
    expect(yesterday.karaokeNetMinor).toBe(50_000);
    expect(today.orderCount).toBe(1);
  });

  it("ortalama sepet karaoke payını dışarıda bırakır", () => {
    const [plain] = bucketRevenue([...ORDERS], "day", 1, NOW);
    const [withK] = withKaraokeBuckets([plain], BOOKINGS, "day");
    expect(withK.grossMinor).toBeGreaterThan(plain.grossMinor);
    expect(REPORT_METRICS.basket.of(withK)).toBe(
      REPORT_METRICS.basket.of(plain),
    );
  });

  it("geçen haftanın aynı saati yalnız o saate dek ödenenleri sayar", () => {
    const lastWeek: KaraokeRevenueRow[] = [
      // 26 Kas 14:00 İstanbul: saat 15:00'ten önce, sayılır.
      {
        paymentStatus: "paid",
        paidMinor: 20_000,
        paidAt: "2026-11-26T11:00:00Z",
        createdAt: "2026-11-26T11:00:00Z",
      },
      // 26 Kas 16:00 İstanbul: saatten sonra, sayılmaz.
      {
        paymentStatus: "paid",
        paidMinor: 40_000,
        paidAt: "2026-11-26T13:00:00Z",
        createdAt: "2026-11-26T13:00:00Z",
      },
      // 25 Kas 23:30 İstanbul: önceki gün, sayılmaz.
      {
        paymentStatus: "paid",
        paidMinor: 10_000,
        paidAt: "2026-11-25T20:30:00Z",
        createdAt: "2026-11-25T20:30:00Z",
      },
    ];
    expect(karaokePaceAt(lastWeek, NOW, 7)).toBe(20_000);
    // Siparişin hızıyla aynı pencere.
    const o = [
      order("2026-11-26T11:00:00Z", 5_000),
      order("2026-11-26T13:00:00Z", 7_000),
    ];
    expect(revenuePaceAt(o, NOW, 7).revenueMinor).toBe(5_000);
  });
});

describe("Genel bakış: Son 7 gün", () => {
  it("ortalama sepet yalnız siparişlerden; net ciro karaokeyi içerir", async () => {
    const { averageBasket, lastSevenDays } =
      await import("@/lib/admin/dashboard-core");
    // 10 sipariş × 200 TL son 7 günde, artı 2 × 1.000 TL kartla karaoke.
    const days = Array.from({ length: 14 }, (_, i) => ({
      revenueMinor: i === 13 ? 20_000 * 10 + 200_000 : 0,
      orderCount: i === 13 ? 10 : 0,
      karaokeNetMinor: i === 13 ? 200_000 : 0,
    }));
    const lastWeek = {
      revenueMinor: 20_000 * 5 + 100_000,
      orderCount: 5,
      karaokeNetMinor: 100_000,
    };
    const w = lastSevenDays(days, lastWeek);
    expect(w?.current.revenueMinor).toBe(400_000);
    expect(averageBasket(w!.current)).toBe(20_000);
    expect(averageBasket(w!.previous)).toBe(20_000);
    // Karaoke payı olmayan eski biçim aynı kalır.
    expect(averageBasket({ revenueMinor: 30_000, orderCount: 3 })).toBe(10_000);
  });
});
