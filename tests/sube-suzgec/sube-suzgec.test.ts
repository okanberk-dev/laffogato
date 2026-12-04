import { describe, expect, it } from "vitest";

import {
  branchFilterOptions,
  inBranchView,
  parseBranchFilter,
  withBranchParam,
} from "@/lib/admin/branch-filter";
import { dayCloseSummary } from "@/lib/admin/day-close";
import { dayCloseHref } from "@/lib/admin/day-close-core";
import { parseOrderListParams } from "@/lib/admin/order-filters";
import { reportsHref } from "@/lib/admin/report-metrics";
import type { DayCloseRows } from "@/lib/admin/store";

// Sahibin TUT-1 ilkesi: şubeler arasında rapor, biçim ve davranış aynı,
// veriler ayrı. `?sube=` yoksa üç ekran da bugünkü gibi bütün şubeleri sayar.

const BRANCHES = ["tuzla", "marina"];

describe("?sube= okunuşu", () => {
  it("bilinen şubeyi alır, gerisi Tümü (null)", () => {
    expect(parseBranchFilter("marina", BRANCHES)).toBe("marina");
    expect(parseBranchFilter(["tuzla", "marina"], BRANCHES)).toBe("tuzla");
    for (const raw of [undefined, null, "", "Marina", "kadikoy", 1, "../x"]) {
      expect(parseBranchFilter(raw, BRANCHES)).toBeNull();
    }
  });

  it("seçenekler Tuzla önce, adlarıyla", () => {
    expect(branchFilterOptions(BRANCHES)).toEqual([
      { value: "tuzla", label: "Tuzla" },
      { value: "marina", label: "Marina" },
    ]);
  });

  it("şubesiz satır Tuzla'nındır", () => {
    expect(inBranchView(undefined, "tuzla")).toBe(true);
    expect(inBranchView(undefined, "marina")).toBe(false);
    expect(inBranchView("marina", "marina")).toBe(true);
    expect(inBranchView("marina", null)).toBe(true);
  });

  it("adres yardımcısı diğer parametreleri korur", () => {
    expect(withBranchParam("/a?gun=2026-12-01", "marina")).toBe(
      "/a?gun=2026-12-01&sube=marina",
    );
    expect(withBranchParam("/a?sube=marina&gun=1", null)).toBe("/a?gun=1");
    expect(withBranchParam("/a", null)).toBe("/a");
  });
});

describe("adresler şubeyi taşır, Tümü bugünkü adres", () => {
  const now = new Date("2026-12-04T09:00:00Z");
  it("Raporlar", () => {
    expect(reportsHref("day", "net")).toBe("/admin/raporlar?g=day");
    expect(reportsHref("week", "orders", "marina")).toBe(
      "/admin/raporlar?g=week&m=orders&sube=marina",
    );
  });
  it("Gün sonu", () => {
    expect(dayCloseHref("2026-12-04", now)).toBe("/admin/raporlar/gun-sonu");
    expect(dayCloseHref("2026-12-04", now, "marina")).toBe(
      "/admin/raporlar/gun-sonu?sube=marina",
    );
    expect(dayCloseHref("2026-12-01", now, "tuzla")).toBe(
      "/admin/raporlar/gun-sonu?gun=2026-12-01&sube=tuzla",
    );
  });
});

describe("sipariş listesi", () => {
  it("sube= sorguya geçer, yoksa bütün şubeler", () => {
    expect(parseOrderListParams({}).query.branch).toBeNull();
    expect(parseOrderListParams({}).live).toBe("all");
    const p = parseOrderListParams({ sube: "marina" });
    expect(p.query.branch).toBe("marina");
    expect(p.values.sube).toBe("marina");
    expect(parseOrderListParams({ sube: "yok" }).query.branch).toBeNull();
  });
});

describe("Gün sonu şubeye göre", () => {
  const DAY = "2026-12-03";
  const NOW = new Date("2026-12-03T20:00:00Z");
  const at = "2026-12-03T10:00:00.000Z";

  function order(
    id: string,
    branch: string | undefined,
    totalMinor: number,
    refundMinor = 0,
  ) {
    return {
      id,
      orderNo: Number(id),
      status: refundMinor ? "refunded" : "completed",
      createdAt: at,
      totalMinor,
      refunds: refundMinor
        ? [{ id: `r${id}`, amountMinor: refundMinor, createdAt: at }]
        : [],
      channel: "app",
      kind: "cafe",
      source: "app",
      ...(branch ? { branch } : {}),
    };
  }

  const orders = [
    order("1", undefined, 10000),
    order("2", "tuzla", 5000, 1000),
    order("3", "marina", 7000, 2000),
  ];
  const rows = {
    orders,
    refunded: orders.filter((o) => o.refunds.length > 0),
    bookings: [
      {
        id: "krk-1",
        date: DAY,
        startHour: 12,
        hours: 2,
        status: "confirmed",
        paymentStatus: "paid",
        updatedAt: at,
      },
    ],
    karaokeMoney: [
      {
        id: "krk-1",
        paymentStatus: "paid",
        paidMinor: 3000,
        paidAt: at,
        createdAt: at,
      },
    ],
    stamps: [
      {
        kind: "earn",
        delta: 2,
        source: "counter",
        orderId: "",
        createdAt: at,
      },
    ],
    stockMoves: [
      {
        productId: "p1",
        productName: "Çekirdek",
        delta: -1,
        stockAfter: 0,
        reason: "sale",
        createdAt: at,
      },
    ],
  } as unknown as DayCloseRows;

  it("Tümü bugünkü gibi her şeyi sayar", () => {
    const s = dayCloseSummary(rows, DAY, NOW);
    expect(s.branch).toBeNull();
    expect(s.includesHome).toBe(true);
    expect(s.headline.grossRevenueMinor).toBe(22000);
    expect(s.placed).toBe(3);
    expect(s.refundTotalMinor).toBe(3000);
    expect(s.karaoke.netMinor).toBe(3000);
    expect(s.stamps.given).toBe(2);
    expect(s.soldOut).toHaveLength(1);
    expect(s.ordersHref).toBe(
      "/admin/siparisler?bas=2026-12-03&bit=2026-12-03",
    );
  });

  it("Tuzla: şubesiz eski satır dahil, karaoke ve damga dahil", () => {
    const s = dayCloseSummary(rows, DAY, NOW, "tuzla");
    expect(s.headline.grossRevenueMinor).toBe(15000);
    expect(s.headline.netRevenueMinor).toBe(14000);
    expect(s.placed).toBe(2);
    expect(s.refunds.map((r) => r.label)).toEqual(["#2"]);
    expect(s.karaoke.netMinor).toBe(3000);
    expect(s.karaoke.done).toBe(1);
    expect(s.stamps.given).toBe(2);
    expect(s.ordersHref).toContain("sube=tuzla");
    expect(s.channels[1].href).toContain("sube=tuzla");
  });

  it("Marina: yalnız kendi siparişi ve iadesi; Tuzla'nınkiler yok", () => {
    const s = dayCloseSummary(rows, DAY, NOW, "marina");
    expect(s.includesHome).toBe(false);
    expect(s.headline.grossRevenueMinor).toBe(7000);
    expect(s.headline.netRevenueMinor).toBe(5000);
    expect(s.headline.totalOrders).toBe(1);
    expect(s.refunds.map((r) => r.label)).toEqual(["#3"]);
    expect(s.refundTotalMinor).toBe(2000);
    expect(s.karaoke.netMinor).toBe(0);
    expect(s.karaoke.done).toBe(0);
    expect(s.stamps.given).toBe(0);
    expect(s.soldOut).toHaveLength(0);
    expect(s.ordersHref).toBe(
      "/admin/siparisler?sube=marina&bas=2026-12-03&bit=2026-12-03",
    );
  });
});
