import { describe, expect, it } from "vitest";

import { ORDER_CSV_HEADER, orderCsvRow } from "@/lib/admin/order-csv";
import type { AdminOrder } from "@/lib/admin/store";
import { renderEmail } from "@/lib/email/render";
import { EMAIL_TEXT } from "@/lib/email/text";
import { branchVenueVars } from "@/lib/email/venue";

// TUT-1 (sahip, 3 Ara 2026): "her yerde aynı olsun". Marina'daki bir masa
// siparişinin e-postası Tuzla köşkünün adresini, saatini ve haritasını
// yazıyordu; sipariş CSV'sinde şube yoktu.

const BASE = {
  AD: "Ayşe",
  SIPARIS_NO: "1042",
  SIPARIS_URL: "https://laffogato.net/uye/hesap/siparislerim/1042",
  IADE_TUTARI: "₺50,00",
  TOPLAM_IADE: "₺50,00",
  TOPLAM: "₺120,00",
};

function refundMail(branch?: string) {
  return renderEmail("siparis-iade", {
    vars: { ...BASE, ...branchVenueVars(branch) },
    text: EMAIL_TEXT["siparis-iade"],
    flags: { KARTA_IADE: true },
  });
}

describe("sipariş e-postasının altbilgisi şubeye göre", () => {
  it("Tuzla ve şubesiz: köşkün bilgisi, eskisi gibi", () => {
    for (const b of [undefined, "tuzla"]) {
      const { html } = refundMail(b);
      expect(branchVenueVars(b)).toEqual({});
      expect(html).toContain("L'AFFOGATO · TUZLA · İSTANBUL");
      expect(html).toContain("200 yıllık restore Rum köşkü");
      expect(html).toContain("query=40.8165716,29.3032493");
      expect(html).not.toMatch(/\[[A-Z_]+\]/);
    }
  });

  it("Marina: Marina'nın adı, adresi, saati ve haritası", () => {
    const { html, text } = refundMail("marina");
    expect(html).toContain("L'AFFOGATO · MARİNA · İSTANBUL");
    expect(html).toContain("Marina şubesi");
    expect(html).toMatch(
      /Viaport Marina Tuzla \(MAD Parfüm(?:'|&#39;|&#x27;)ün yanı\), Cami Mah\./,
    );
    expect(html).toContain("10:00 - 23:00");
    expect(html).toContain("Viaport%20Marina%20Tuzla");
    expect(html).not.toContain("Rum köşkü");
    expect(html).not.toContain("29.3032493");
    expect(html).not.toMatch(/\[[A-Z_]+\]/);
    expect(text).toContain(
      "Viaport Marina Tuzla (MAD Parfüm'ün yanı), Cami Mah.",
    );
    expect(text).toContain("10:00 - 23:00");
  });

  it("ödeme alındı e-postasının metni de şubeyi söyler", () => {
    const paid = (branch?: string) =>
      renderEmail("odeme-onaylandi", {
        vars: {
          ...BASE,
          ARA_TOPLAM: "₺120,00",
          KARGO: "",
          INDIRIM: "",
          KALEMLER: "  • Tea × 1",
          BELGELER: "-",
          ...branchVenueVars(branch),
        },
        loops: {
          ITEMS: [{ URUN_AD: "Tea", URUN_ADET: "1", URUN_TUTAR: "₺120,00" }],
        },
        text: EMAIL_TEXT["odeme-onaylandi"],
      }).html;
    expect(paid()).toContain("Tuzla köşkünde sizi bekliyoruz.");
    const m = paid("marina");
    expect(m).toContain("Marina şubesinde sizi bekliyoruz.");
    expect(m).not.toContain("Tuzla köşkünde");
    expect(m).not.toMatch(/\[[A-Z_]+\]/);
  });

  it("bilinmeyen şube köşkün bilgisinde kalır", () => {
    expect(branchVenueVars("kadikoy")).toEqual({});
  });
});

describe("sipariş CSV'si: Şube sütunu", () => {
  const order = (branch?: string) =>
    ({
      orderNo: 7,
      createdAt: "2026-12-03T09:00:00Z",
      status: "completed",
      source: "app",
      kind: "cafe",
      fulfillment: "table",
      customerName: "A",
      customerEmail: "a@example.com",
      items: [],
      subtotalMinor: 0,
      discountMinor: 0,
      shippingMinor: 0,
      totalMinor: 0,
      refunds: [],
      ...(branch ? { branch } : {}),
    }) as unknown as AdminOrder;

  it("son sütun, öncekiler yerinde", () => {
    expect(ORDER_CSV_HEADER[ORDER_CSV_HEADER.length - 1]).toBe("Şube");
    expect(ORDER_CSV_HEADER[6]).toBe("Teslimat");
    const row = orderCsvRow(order("marina"));
    expect(row).toHaveLength(ORDER_CSV_HEADER.length);
    expect(row[row.length - 1]).toBe("Marina");
    expect(orderCsvRow(order()).at(-1)).toBe("Tuzla");
  });
});
