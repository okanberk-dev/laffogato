import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OrderChannelBadges } from "@/components/admin/order-badges";
import { busyAt } from "@/lib/admin/change-marker";
import type { WeeklyHours } from "@/lib/admin/days";
import { orderPlaceLabel } from "@/lib/admin/order-channel";
import {
  notificationTitle,
  orderAlertHeading,
  orderAlertLabel,
  toCallAlert,
  toOrderAlert,
} from "@/lib/admin/order-alerts-core";
import { buildStaffNoticeContent } from "@/lib/email/staff-order-notice-core";
import { orderingRefusal } from "@/lib/mobile/order-pricing";
import { toPanelOrder } from "@/lib/panel/orders-feed-core";
import { branchClosedForOrder, branchWeeklyHours } from "@/lib/mobile/venue";
import { MARINA_BRANCH } from "@/lib/seo/branches";

// Genel denetim (1 Ara 2026): iki şubede de "Masa 4" olabilir. Personel
// e-postası, yönetimdeki rozet ve yeni sipariş uyarısı şubeyi söyler
// ("Tuzla · Masa 4" / "Marina · Masa 4"); Marina'nın saati tek kaynaktan.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TUZLA_DAY = { open: "09:00", close: "01:00", closed: false };
const TUZLA: WeeklyHours = {
  mon: { ...TUZLA_DAY },
  tue: { ...TUZLA_DAY },
  wed: { ...TUZLA_DAY },
  thu: { ...TUZLA_DAY },
  fri: { ...TUZLA_DAY },
  sat: { ...TUZLA_DAY },
  sun: { ...TUZLA_DAY },
};

function istanbul(hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2026, 11, 1, h - 3, m));
}

const table = (branch?: string, tableName = "4") => ({
  fulfillment: "table",
  tableCode: "ABCDEF1234",
  tableName,
  ...(branch ? { branch } : {}),
});

describe("orderPlaceLabel", () => {
  it("masa: şube önde, masa barın yazdığı gibi", () => {
    expect(orderPlaceLabel(table("marina"))).toBe("Marina · Masa 4");
    expect(orderPlaceLabel(table("tuzla"))).toBe("Tuzla · Masa 4");
    // A row from before branches is Tuzla's.
    expect(orderPlaceLabel(table())).toBe("Tuzla · Masa 4");
    expect(orderPlaceLabel(table("marina", "Masa 12"))).toBe(
      "Marina · Masa 12",
    );
    expect(orderPlaceLabel(table("marina", "Bahçe 5"))).toBe(
      "Marina · Masa Bahçe 5",
    );
  });

  it("masasız sipariş bugünkü gibi; Tuzla dışındaysa şubeyle", () => {
    expect(orderPlaceLabel({ fulfillment: "pickup" })).toBe("Gel-al");
    expect(orderPlaceLabel({ fulfillment: "delivery", branch: "tuzla" })).toBe(
      "Kurye",
    );
    expect(orderPlaceLabel({})).toBe("Kargo");
    expect(orderPlaceLabel({ fulfillment: "pickup", branch: "marina" })).toBe(
      "Marina · Gel-al",
    );
  });
});

describe("personel e-postası", () => {
  const base = {
    id: "ord-1",
    orderNo: 1042,
    customerName: "Eda Mancuso",
    channel: "app",
    kind: "cafe",
    totalMinor: 18500,
    items: [{ productName: "Latte", qty: 1 }],
  };

  it("Marina masası: konu, özet, alt satır ve Teslimat satırı şubeyi söyler", () => {
    const c = buildStaffNoticeContent(
      { ...base, ...table("marina") },
      "wallet",
    );
    expect(c.subject).toBe("Yeni sipariş #1042 · Marina · Masa 4 · ₺185,00");
    expect(c.summary).toBe("Uygulama · Marina · Masa 4 · ₺185,00");
    expect(c.subtitle).toBe("Uygulama · Kafe · Marina · Masa 4");
    expect(c.rows.find((r) => r.label === "Teslimat")?.value).toBe(
      "Marina · Masa 4",
    );
  });

  it("Tuzla masası da şubeyle; konunun başı ('Yeni sipariş #N') aynı", () => {
    const c = buildStaffNoticeContent({ ...base, ...table("tuzla") }, "wallet");
    expect(c.subject).toBe("Yeni sipariş #1042 · Tuzla · Masa 4 · ₺185,00");
    expect(c.subject.startsWith("Yeni sipariş #1042 · ")).toBe(true);
  });

  it("gel-al bugünkü gibi", () => {
    const c = buildStaffNoticeContent(
      { ...base, fulfillment: "pickup" },
      "wallet",
    );
    expect(c.subject).toBe("Yeni sipariş #1042 · Gel-al · ₺185,00");
  });
});

describe("yönetimdeki rozet (liste ve ayrıntı)", () => {
  const html = (order: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(OrderChannelBadges, { order }));

  it("Marina masası 'Marina · Masa 4', Tuzla masası 'Tuzla · Masa 4'", () => {
    expect(
      html({ channel: "app", kind: "cafe", ...table("marina") }),
    ).toContain("Marina · Masa 4");
    expect(html({ channel: "app", kind: "cafe", ...table("tuzla") })).toContain(
      "Tuzla · Masa 4",
    );
  });

  it("gel-al ve kargo bugünkü gibi", () => {
    const pickup = html({
      channel: "app",
      kind: "cafe",
      fulfillment: "pickup",
    });
    expect(pickup).toContain("Gel-al");
    expect(pickup).not.toContain("Tuzla");
    expect(html({})).toContain("Kargo");
  });
});

describe("yeni sipariş uyarısı", () => {
  const row = (over: Record<string, unknown>) => ({
    id: "ord-1",
    orderNo: 1042,
    status: "paid",
    kind: "cafe",
    totalMinor: 18500,
    paidAt: "2026-12-01T11:00:00.000Z",
    items: [{ productName: "Latte", qty: 1 }],
    ...over,
  });

  it("masa siparişi şubeyle; başlık ve bildirim", () => {
    const a = toOrderAlert(row(table("marina")));
    expect(a.label).toBe("Marina · Masa 4");
    expect(a.table).toBe(true);
    expect(notificationTitle(a)).toBe("Yeni masa siparişi · Marina · Masa 4");
    expect(toOrderAlert(row(table())).label).toBe("Tuzla · Masa 4");
  });

  it("gel-al: başlık şubeli etikette de gel-al", () => {
    expect(
      orderAlertHeading(toOrderAlert(row({ fulfillment: "pickup" }))),
    ).toBe("Yeni gel-al siparişi");
    expect(
      orderAlertHeading(
        toOrderAlert(row({ fulfillment: "pickup", branch: "marina" })),
      ),
    ).toBe("Yeni gel-al siparişi");
  });

  it("imzalı panel akışının etiketi aynı kalır ('Masa 4'): o liste zaten tek şubenin", () => {
    expect(orderAlertLabel(row(table("marina")))).toBe("Masa 4");
    expect(orderAlertLabel(row({ fulfillment: "pickup" }))).toBe("Gel-al");
    // The feed's own row, read with the branch column: still "Masa 4".
    const feed = toPanelOrder(
      {
        ...row(table("marina")),
        items: [{ productName: "Latte", qty: 1, status: "pending" }],
      } as Parameters<typeof toPanelOrder>[0],
      new Date("2026-12-01T11:05:00.000Z"),
    );
    expect(feed?.label).toBe("Masa 4");
  });

  it("masa çağrısı da şubeyle", () => {
    const a = toCallAlert({
      id: "call-1",
      tableCode: "ABCDEF1234",
      tableName: "4",
      reason: "water",
      createdAt: "2026-12-01T11:00:00.000Z",
      ackedAt: "",
      branch: "marina",
    });
    expect(a.label).toBe("Marina · Masa 4");
  });
});

describe("Marina'nın saati tek kaynaktan", () => {
  it("branches.ts yorumlarındaki dosya yolları var", () => {
    const src = readFileSync(join(ROOT, "src/lib/seo/branches.ts"), "utf8");
    const paths = [...src.matchAll(/src\/[\w./-]+\.tsx?/g)].map((m) => m[0]);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) expect(existsSync(join(ROOT, p)), p).toBe(true);
  });

  it("kart satırı ve sipariş saati aynı sayılar", () => {
    expect(MARINA_BRANCH.hoursLabel).toBe(
      `${MARINA_BRANCH.dailyHours?.open} - ${MARINA_BRANCH.dailyHours?.close}`,
    );
    expect(branchWeeklyHours("marina", TUZLA).tue).toEqual({
      open: "10:00",
      close: "23:00",
      closed: false,
    });
    expect(branchWeeklyHours("tuzla", TUZLA)).toBe(TUZLA);
    // A branch the site knows no hours for: Tuzla's posted hours.
    expect(branchWeeklyHours("kadikoy", TUZLA)).toBe(TUZLA);
  });

  it("branchClosedForOrder: her şubenin kendi seçimi yalnız kendi şubesine", () => {
    // Üçüncü bağımsız değişken ŞUBENİN KENDİ seçimidir (DN-site-a).
    expect(
      branchClosedForOrder("marina", TUZLA, "closed", null, istanbul("14:00")),
    ).toEqual({ branch: "marina", opensAt: null, manual: true });
    expect(
      branchClosedForOrder("marina", TUZLA, "open", null, istanbul("23:30")),
    ).toBeNull();
    expect(
      branchClosedForOrder("marina", TUZLA, "auto", null, istanbul("23:30")),
    ).toEqual({ branch: "marina", opensAt: "10:00" });
    // Tuzla: eski sonuçlar aynen (şube adı yok, `manual` yok).
    expect(
      branchClosedForOrder("tuzla", TUZLA, "closed", null, istanbul("14:00")),
    ).toEqual({ branch: "tuzla", opensAt: null });
    expect(
      branchClosedForOrder("tuzla", TUZLA, "auto", null, istanbul("23:30")),
    ).toBeNull();
    // Saati bilinmeyen şube: Tuzla'nın yazılı saati; kendi seçimi kendinin.
    expect(
      branchClosedForOrder("kadikoy", TUZLA, "auto", null, istanbul("14:00")),
    ).toBeNull();
    expect(
      branchClosedForOrder("kadikoy", TUZLA, "closed", null, istanbul("14:00")),
    ).toEqual({ branch: "kadikoy", opensAt: null, manual: true });
  });
});

describe("orderingRefusal: şubeli", () => {
  const ordering = {
    cafeEnabled: false,
    deliveryEnabled: true,
    pickupEnabled: true,
    tableEnabled: true,
    closedMessage: "Kapalı.",
  };

  it("cafeEnabled Marina masasını kapatmaz; şubesiz çağrı bugünkü gibi Tuzla", () => {
    expect(orderingRefusal("cafe", "table", ordering, "marina")).toBeNull();
    expect(orderingRefusal("cafe", "table", ordering)?.code).toBe(
      "ordering_closed",
    );
    expect(orderingRefusal("cafe", "table", ordering, "tuzla")?.code).toBe(
      "ordering_closed",
    );
    // Marina's gel-al is not a table: cafeEnabled still closes it.
    expect(orderingRefusal("cafe", "pickup", ordering, "marina")?.code).toBe(
      "ordering_closed",
    );
  });

  it("tableEnabled iki şubede ortak", () => {
    const off = { ...ordering, cafeEnabled: true, tableEnabled: false };
    for (const b of ["tuzla", "marina"]) {
      expect(orderingRefusal("cafe", "table", off, b)?.code).toBe(
        "fulfillment_unavailable",
      );
    }
  });
});

describe("zil: Tuzla 'Kapalı' iken Marina açıksa uyku yok", () => {
  it("Marina'nın saatinde busy; ikisi de kapalıyken değil", () => {
    expect(busyAt(TUZLA, "closed", istanbul("14:00").getTime())).toBe(true);
    // 04:00: Tuzla closed by hours, Marina opens at 10:00.
    expect(busyAt(TUZLA, "auto", istanbul("04:00").getTime())).toBe(false);
    expect(busyAt(TUZLA, "closed", istanbul("04:00").getTime())).toBe(false);
  });

  it("Marina'nın kendi seçimi sayılır: elle açık uyutmaz, elle kapalı Tuzla kapalıyken uyutur", () => {
    const t = istanbul("04:00").getTime();
    // Marina elle açık: 04:00'te de zil uyanık.
    expect(busyAt(TUZLA, "auto", t, { marina: "open" })).toBe(true);
    // Marina elle kapalı, Tuzla elle kapalı: 14:00'te kimse sipariş almaz.
    const noon = istanbul("14:00").getTime();
    expect(
      busyAt(TUZLA, "closed", noon, { marina: "closed", tuzla: "closed" }),
    ).toBe(false);
    // Marina kapalı ama Tuzla saatince açık: uyanık.
    expect(busyAt(TUZLA, "auto", noon, { marina: "closed" })).toBe(true);
    // Seçim verilmezse eski davranış.
    expect(busyAt(TUZLA, "closed", noon)).toBe(true);
  });
});
