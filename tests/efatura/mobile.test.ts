import { describe, expect, it } from "vitest";

import { LEGAL_ENTITY } from "@/lib/legal/entity";
import {
  firstIssueMessage,
  placeOrderBodySchema,
  previewOrderBodySchema,
} from "@/lib/mobile/order-schema";

/**
 * `/api/mobile/v1` stays v1 (CLAUDE.md "sözleşmesini BOZMA"): EF1 adds one
 * optional key, `corporateInvoice`, to `POST /orders` and
 * `POST /orders/preview`. A body an app already in the stores sends is
 * accepted as it is and reads as "no corporate invoice"; the new key is
 * checked with the web checkout's rules and its messages are Turkish.
 */

const VKN = LEGAL_ENTITY.taxNo;

/** A shop order as a build before EF1 sends it. */
const oldBody = {
  kind: "shop",
  fulfillment: "shipping",
  lines: [{ productId: "p1", qty: 2 }],
  address: {
    fullName: "Eda Mancuso",
    phone: "0532 123 45 67",
    city: "İstanbul",
    district: "Kadıköy",
    line: "Moda Cad. No: 10",
  },
  promoCode: "",
  note: "",
  clientOrderId: "a1b2",
  legalConsent: true,
};

const corporate = {
  title: "Örnek Gıda Ticaret A.Ş.",
  taxNumber: VKN,
  taxOffice: "Tuzla V.D.",
  city: "istanbul",
  district: "Kadıköy",
  address: "Caferağa Mah. Moda Cad. No: 10",
};

describe("POST /orders: an older app's body", () => {
  it("is accepted as it is and asks for no corporate invoice", () => {
    const r = placeOrderBodySchema.safeParse(oldBody);
    expect(r.success).toBe(true);
    expect(r.data?.corporateInvoice).toBeNull();
    // Everything else exactly as the app sent it.
    expect(r.data).toMatchObject({
      kind: "shop",
      fulfillment: "shipping",
      clientOrderId: "a1b2",
      payWithWallet: false,
      legalConsent: true,
    });
  });

  it("the preview too, with or without the key", () => {
    const { legalConsent: _drop, ...basket } = oldBody;
    void _drop;
    expect(previewOrderBodySchema.safeParse(basket).success).toBe(true);
    expect(
      previewOrderBodySchema.safeParse({
        ...basket,
        corporateInvoice: corporate,
      }).success,
    ).toBe(true);
  });

  it("the preview checks the key as the order does (docs/API-MOBILE.md §3): a half-typed number is a Turkish 400 there too", () => {
    const { legalConsent: _drop, ...basket } = oldBody;
    void _drop;
    const r = previewOrderBodySchema.safeParse({
      ...basket,
      corporateInvoice: { ...corporate, taxNumber: "123" },
    });
    expect(r.success).toBe(false);
    expect(firstIssueMessage(r.error!)).toContain("Vergi numarası geçersiz");
  });

  it("an unknown key is still refused, in Turkish", () => {
    const r = placeOrderBodySchema.safeParse({ ...oldBody, invoice: {} });
    expect(r.success).toBe(false);
    expect(firstIssueMessage(r.error!)).toContain("Bilinmeyen alan: invoice");
  });
});

describe("POST /orders: corporateInvoice", () => {
  it("null is the same as absent", () => {
    const r = placeOrderBodySchema.safeParse({
      ...oldBody,
      corporateInvoice: null,
    });
    expect(r.success && r.data.corporateInvoice).toBeNull();
  });

  it("is cleaned like the web checkout's", () => {
    const r = placeOrderBodySchema.safeParse({
      ...oldBody,
      corporateInvoice: corporate,
    });
    expect(r.success).toBe(true);
    expect(r.data?.corporateInvoice).toEqual({
      title: "Örnek Gıda Ticaret A.Ş.",
      taxNumber: VKN,
      taxOffice: "Tuzla",
      city: "İstanbul",
      district: "Kadıköy",
      address: "Caferağa Mah. Moda Cad. No: 10",
    });
  });

  it("takes a sole proprietor's TCKN", () => {
    const r = placeOrderBodySchema.safeParse({
      ...oldBody,
      corporateInvoice: { ...corporate, taxNumber: "10000000146" },
    });
    expect(r.success && r.data.corporateInvoice?.taxNumber).toBe("10000000146");
  });

  it("a wrong number, a missing key, an extra key or a non-object is a Turkish 400 message", () => {
    const bad = (corporateInvoice: unknown) => {
      const r = placeOrderBodySchema.safeParse({
        ...oldBody,
        corporateInvoice,
      });
      expect(r.success).toBe(false);
      return firstIssueMessage(r.error!);
    };
    expect(bad({ ...corporate, taxNumber: "1234567891" })).toContain(
      "Vergi numarası geçersiz",
    );
    const { taxOffice: _omit, ...noOffice } = corporate;
    void _omit;
    expect(bad(noOffice)).toBe("Vergi dairesi geçersiz.");
    expect(bad({ ...corporate, email: "a@b.c" })).toContain(
      "Bilinmeyen alan: email",
    );
    expect(bad("Örnek A.Ş.")).toBe("Kurumsal fatura bilgisi geçersiz.");
    expect(bad({ ...corporate, city: "Gotham" })).toContain("Fatura ilini");
  });
});
