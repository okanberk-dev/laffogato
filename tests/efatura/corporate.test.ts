import { describe, expect, it } from "vitest";

import type { AdminOrder } from "@/lib/admin/store";
import { checkoutCartKey } from "@/lib/checkout/cart-key";
import { orderMatchesSubmission } from "@/lib/checkout/reuse";
import { parseCorporateInvoiceForm } from "@/lib/checkout/start-schema";
import {
  checkCorporateInvoice,
  cleanTaxNumber,
  isValidTaxNumber,
  isValidTckn,
  orderCorporateInvoice,
  sameCorporateInvoice,
} from "@/lib/invoice/corporate";
import {
  buyerOf,
  inboxLookupFallback,
  INBOX_LOOKUP_RETRIES,
  invoiceBuyerFor,
  isValidVkn,
  planOrderInvoice,
} from "@/lib/invoice/invoice-core";
import { invoiceBuyerLines } from "@/lib/invoice/panel-core";
import { LEGAL_ENTITY } from "@/lib/legal/entity";

/**
 * EF1 (docs/EARSIV.md §10): the rules of the corporate invoice a customer
 * types at checkout, shared by the browser, the web action and the app's
 * `POST /orders`; how a stored one reaches the invoice plan; and when a
 * failed e-Fatura inbox lookup falls back to an e-Arşiv.
 */

const VKN = LEGAL_ENTITY.taxNo;
const TCKN = "10000000146";

const typed = {
  title: "  Örnek  Gıda Ticaret A.Ş. ",
  taxNumber: "631 211 0904",
  taxOffice: "Tuzla V.D.",
  city: "istanbul",
  district: " Kadıköy ",
  address: "Caferağa Mah.  Moda Cad. No: 10",
};

/** The cleaned request of fields that check out. */
function valueOf(raw: Record<string, unknown>) {
  const r = checkCorporateInvoice(raw);
  if (!r.ok) throw new Error("fixture does not check out");
  return r.value;
}

describe("VKN and TCKN", () => {
  it("a VKN is ten digits with GİB's check digit", () => {
    expect(isValidVkn(VKN)).toBe(true);
    expect(isValidVkn("1234567891")).toBe(false);
    expect(isValidVkn("123456789")).toBe(false);
    expect(isValidVkn("12345678901")).toBe(false);
  });

  it("a TCKN is eleven digits, no leading zero, both check digits right; never GİB's placeholder", () => {
    expect(isValidTckn(TCKN)).toBe(true);
    expect(isValidTckn("12345678950")).toBe(true);
    expect(isValidTckn("10000000147")).toBe(false); // 11th digit
    expect(isValidTckn("10000000156")).toBe(false); // 10th digit
    expect(isValidTckn("01234567890")).toBe(false); // leading zero
    expect(isValidTckn("11111111111")).toBe(false); // placeholder
    expect(isValidTckn("1000000014")).toBe(false);
    expect(isValidTckn("1000000014a")).toBe(false);
  });

  it("a buyer's tax number is either, by length", () => {
    expect(isValidTaxNumber(VKN)).toBe(true);
    expect(isValidTaxNumber(TCKN)).toBe(true);
    expect(isValidTaxNumber("")).toBe(false);
    expect(isValidTaxNumber("123456789012")).toBe(false);
    expect(cleanTaxNumber("631 211-09.04")).toBe(VKN);
  });
});

describe("checkCorporateInvoice", () => {
  it("cleans what was typed: spaces, the V.D. suffix, the province's official spelling", () => {
    expect(checkCorporateInvoice(typed)).toEqual({
      ok: true,
      value: {
        title: "Örnek Gıda Ticaret A.Ş.",
        taxNumber: VKN,
        taxOffice: "Tuzla",
        city: "İstanbul",
        district: "Kadıköy",
        address: "Caferağa Mah. Moda Cad. No: 10",
      },
    });
  });

  it("takes a sole proprietor's TCKN", () => {
    const r = checkCorporateInvoice({ ...typed, taxNumber: TCKN });
    expect(r.ok && r.value.taxNumber).toBe(TCKN);
  });

  it("names every field that is not good enough", () => {
    const r = checkCorporateInvoice({
      title: "AŞ",
      taxNumber: "1234567891",
      taxOffice: "",
      city: "Gotham",
      district: "",
      address: "x",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors)).toEqual([
      "title",
      "taxNumber",
      "taxOffice",
      "city",
      "district",
      "address",
    ]);
    expect(r.errors.taxNumber).toContain("10 haneli VKN");
    expect(r.errors.taxNumber).toContain("11 haneli TCKN");
  });

  it("a missing or non-string field reads as empty, never throws", () => {
    const r = checkCorporateInvoice({ title: 42, taxNumber: null });
    expect(r.ok).toBe(false);
  });

  it("refuses values longer than the invoice takes", () => {
    const r = checkCorporateInvoice({ ...typed, title: "A".repeat(201) });
    expect(!r.ok && r.errors.title).toContain("200");
  });
});

describe("the web checkout's form (startCheckoutAction)", () => {
  const form = (over: Record<string, string | null> = {}) => ({
    corporate: "1",
    title: typed.title,
    taxNumber: typed.taxNumber,
    taxOffice: typed.taxOffice,
    city: typed.city,
    district: typed.district,
    address: typed.address,
    ...over,
  });

  it("without the box ticked nothing is read, whatever the fields say", () => {
    expect(
      parseCorporateInvoiceForm(form({ corporate: null, taxNumber: "x" })),
    ).toEqual({ ok: true, value: null });
    expect(parseCorporateInvoiceForm(form({ corporate: "0" }))).toEqual({
      ok: true,
      value: null,
    });
  });

  it("ticked: the cleaned buyer, or the first field to fix with its message", () => {
    const ok = parseCorporateInvoiceForm(form());
    expect(ok.ok && ok.value?.taxNumber).toBe(VKN);
    expect(parseCorporateInvoiceForm(form({ taxNumber: "123" }))).toMatchObject(
      { ok: false, field: "taxNumber" },
    );
    expect(parseCorporateInvoiceForm(form({ title: null }))).toMatchObject({
      ok: false,
      field: "title",
    });
  });
});

describe("a declined card's retry (reuse)", () => {
  const order = (invoiceBuyer: unknown) =>
    ({
      id: "ord-1",
      customerEmail: "eda@example.com",
      customerName: "Eda Mancuso",
      customerPhone: "05321234567",
      shippingAddress: "Moda Cad. 10, Kadıköy, İstanbul",
      status: "pending_payment",
      items: [
        {
          productId: "p1",
          productName: "Çekirdek",
          qty: 1,
          unitPriceMinor: 50_000,
          status: "pending",
        },
      ],
      totalMinor: 50_000,
      promoCode: "",
      channel: "web",
      invoiceBuyer,
    }) as unknown as AdminOrder;
  const base = {
    items: [{ productId: "p1", name: "Çekirdek", qty: 1 }],
    customerName: "Eda Mancuso",
    customerPhone: "05321234567",
    shippingAddress: "Moda Cad. 10, Kadıköy, İstanbul",
    promoCode: "",
  };
  const buyer = valueOf(typed);

  it("the same order is reused only when the corporate invoice did not change", () => {
    expect(orderMatchesSubmission(order({}), base)).toBe(true);
    expect(
      orderMatchesSubmission(order({}), { ...base, invoiceBuyer: null }),
    ).toBe(true);
    expect(
      orderMatchesSubmission(order(buyer), { ...base, invoiceBuyer: buyer }),
    ).toBe(true);
    // Added, removed or changed: a new order.
    expect(
      orderMatchesSubmission(order({}), { ...base, invoiceBuyer: buyer }),
    ).toBe(false);
    expect(orderMatchesSubmission(order(buyer), base)).toBe(false);
    expect(
      orderMatchesSubmission(order(buyer), {
        ...base,
        invoiceBuyer: { ...buyer, taxOffice: "Kadıköy" },
      }),
    ).toBe(false);
  });

  it("the basket key the browser keeps does not change with it", () => {
    expect(checkoutCartKey(base)).toBe(
      checkoutCartKey({ ...base, invoiceBuyer: buyer } as typeof base),
    );
  });

  it("sameCorporateInvoice", () => {
    expect(sameCorporateInvoice(null, null)).toBe(true);
    expect(sameCorporateInvoice(buyer, null)).toBe(false);
    expect(sameCorporateInvoice(buyer, { ...buyer })).toBe(true);
  });
});

describe("the stored value and the invoice plan", () => {
  const paidOrder = (invoiceBuyer: unknown) => ({
    id: "ord-1",
    orderNo: 10234,
    status: "completed",
    source: "",
    kind: "shop",
    fulfillment: "shipping",
    customerEmail: "eda@example.com",
    shippingAddress: "Moda Cad. No: 10 Kadıköy / İstanbul",
    items: [
      {
        productName: "Çekirdek",
        qty: 1,
        unitPriceMinor: 50_000,
        taxRatePct: 1,
      },
    ],
    subtotalMinor: 50_000,
    discountMinor: 0,
    shippingMinor: 0,
    totalMinor: 50_000,
    refunds: [],
    createdAt: "2026-11-30T08:00:00.000Z",
    paidAt: "2026-11-30T08:01:00.000Z",
    shippedAt: "2026-11-30T10:00:00.000Z",
    carrier: "Yurtiçi",
    invoiceBuyer,
  });
  const plan = (invoiceBuyer: unknown) =>
    planOrderInvoice({
      order: paidOrder(invoiceBuyer),
      payments: [{ provider: "paynkolay", status: "succeeded" }],
      couponSource: null,
      startAt: "2026-11-01T00:00:00+03:00",
      production: true,
      carriers: [{ name: "Yurtiçi", title: "Yurtiçi Kargo A.Ş.", vkn: VKN }],
      now: new Date("2026-11-30T12:00:00.000Z"),
    });
  const stored = valueOf(typed);

  it("orderCorporateInvoice: `{}`, absent, malformed or failing the rules is none", () => {
    expect(orderCorporateInvoice({})).toBeNull();
    expect(orderCorporateInvoice({ invoiceBuyer: {} })).toBeNull();
    expect(orderCorporateInvoice({ invoiceBuyer: "x" })).toBeNull();
    expect(orderCorporateInvoice({ invoiceBuyer: [] })).toBeNull();
    expect(
      orderCorporateInvoice({
        invoiceBuyer: { ...stored, taxNumber: "1234567891" },
      }),
    ).toBeNull();
    expect(orderCorporateInvoice({ invoiceBuyer: stored })).toEqual(stored);
  });

  it("the plan carries the company and bills its address (a parcel too: the parcel's address is where it went, not who pays)", () => {
    const p = plan(stored)!;
    expect(p.status).toBe("due");
    expect(p.buyer).toEqual({
      kind: "company",
      title: "Örnek Gıda Ticaret A.Ş.",
      taxNumber: VKN,
      taxOffice: "Tuzla",
    });
    expect(p.billing).toEqual({
      city: "İstanbul",
      district: "Kadıköy",
      address: "Caferağa Mah. Moda Cad. No: 10",
    });
  });

  it("without it the plan is what it was: no buyer, the parcel's own address", () => {
    const p = plan({})!;
    expect(p.buyer).toBeUndefined();
    expect(p.billing).toMatchObject({ city: "İstanbul", district: "Kadıköy" });
    expect(p.billing?.address).toContain("Moda Cad.");
  });

  it("invoiceBuyerFor: the wizard's buyer wins; else the checkout's; else the row's", () => {
    const p = plan(stored)!;
    const blank = {
      buyerKind: "consumer",
      buyerTitle: "",
      buyerTaxNumber: "",
      buyerTaxOffice: "",
      requestedBy: "",
    };
    expect(invoiceBuyerFor(blank, p)).toEqual(p.buyer);
    expect(
      invoiceBuyerFor({ ...blank, requestedBy: "owner@laffogato.net" }, p),
    ).toEqual({ kind: "consumer" });
    expect(invoiceBuyerFor(blank, plan({}))).toEqual({ kind: "consumer" });
    expect(invoiceBuyerFor(null, null)).toEqual({ kind: "consumer" });
  });

  it("a row with a TCKN reads as a company, and the panel calls it TCKN", () => {
    const row = {
      buyerKind: "company",
      buyerTitle: "Ayşe Yılmaz Kırtasiye",
      buyerTaxNumber: TCKN,
      buyerTaxOffice: "Tuzla",
    };
    expect(buyerOf(row).kind).toBe("company");
    expect(invoiceBuyerLines(row, "Eda").tax).toBe(`TCKN ${TCKN} · Tuzla V.D.`);
    expect(invoiceBuyerLines({ ...row, buyerTaxNumber: VKN }, "Eda").tax).toBe(
      `VKN ${VKN} · Tuzla V.D.`,
    );
  });
});

describe("a failed e-Fatura inbox lookup", () => {
  it("Paraşüt refusing it (4xx other than 429) is an e-Arşiv at once", () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(inboxLookupFallback(status, 0)).toBe("archive");
    }
  });

  it("a passing fault (no answer, 429, 5xx) retries, then is an e-Arşiv", () => {
    for (const status of [0, 429, 500, 502, 503]) {
      expect(inboxLookupFallback(status, 0)).toBe("retry");
      expect(inboxLookupFallback(status, INBOX_LOOKUP_RETRIES - 1)).toBe(
        "retry",
      );
      expect(inboxLookupFallback(status, INBOX_LOOKUP_RETRIES)).toBe("archive");
    }
  });
});
