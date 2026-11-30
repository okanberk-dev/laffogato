// Pure and client-safe: the corporate invoice a customer asks for at
// checkout (web `/odeme`, app `POST /api/mobile/v1/orders`
// `corporateInvoice`; EF1, 30 Nov 2026, docs/EARSIV.md §10).
//
// The customer names the buyer: a legal title, a tax number (a company's
// 10-digit VKN or a sole proprietor's 11-digit TCKN), a tax office and the
// billing address. The order keeps it (`orders."invoiceBuyer"`); the
// invoice run cuts the order's invoice to that buyer: an e-Fatura when the
// number is registered at GİB as an e-Fatura user (Paraşüt
// `e_invoice_inbox_checks`), an e-Arşiv when it answers no; a lookup that
// fails waits for a person, never an e-Arşiv (VUK 509 GT). An order without it is
// invoiced exactly as before (final consumer).
//
// The browser checks with these functions as the customer types; the
// server checks again with the same ones (CLAUDE.md rule 3).

import { provinceOf } from "./address-core";
import { cleanTaxOffice, isValidVkn } from "./vkn";

/** What the order stores, every value cleaned and checked. */
export interface CorporateInvoiceRequest {
  /** Legal title ("Örnek Gıda Ticaret A.Ş.", or the proprietor's trade name). */
  title: string;
  /** 10-digit VKN or 11-digit TCKN, digits only. */
  taxNumber: string;
  /** Without "V.D." (the invoice prints it). */
  taxOffice: string;
  /** Province in its official spelling (one of the 81). */
  city: string;
  district: string;
  /** Street, building, door; phone numbers are not expected here. */
  address: string;
}

export type CorporateInvoiceField = keyof CorporateInvoiceRequest;

export const CORPORATE_TITLE_MIN = 3;
export const CORPORATE_TITLE_MAX = 200;
export const CORPORATE_OFFICE_MAX = 100;
export const CORPORATE_DISTRICT_MAX = 80;
export const CORPORATE_ADDRESS_MIN = 5;
export const CORPORATE_ADDRESS_MAX = 300;

/**
 * A TCKN with both check digits right (NVİ's algorithm). GİB's final
 * consumer placeholder (11111111111) is not a buyer's number.
 */
export function isValidTckn(tckn: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tckn)) return false;
  if (tckn === "11111111111") return false;
  const d = tckn.split("").map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const d10 = (((odd * 7 - even) % 10) + 10) % 10;
  if (d10 !== d[9]) return false;
  const d11 = d.slice(0, 10).reduce((s, n) => s + n, 0) % 10;
  return d11 === d[10];
}

/** A buyer's tax number on an invoice: a VKN (10) or a TCKN (11). */
export function isValidTaxNumber(value: string): boolean {
  return value.length === 10 ? isValidVkn(value) : isValidTckn(value);
}

/** Digits only: "123 456 7890" and "1234567890" are the same number. */
export function cleanTaxNumber(value: string): string {
  return value.replace(/[\s.-]/g, "");
}

function tidy(value: unknown, max: number): string {
  return typeof value === "string"
    ? value
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max + 1)
    : "";
}

export const CORPORATE_MESSAGES = {
  title: "Şirket unvanını yaz (en az 3 karakter).",
  titleLong: `Unvan en çok ${CORPORATE_TITLE_MAX} karakter olabilir.`,
  taxNumber:
    "Vergi numarası geçersiz: şirket için 10 haneli VKN, şahıs şirketi için 11 haneli TCKN yaz.",
  taxOffice: "Vergi dairesini yaz.",
  taxOfficeLong: `Vergi dairesi en çok ${CORPORATE_OFFICE_MAX} karakter olabilir.`,
  city: "Fatura ilini yaz (ör. İstanbul).",
  district: "Fatura ilçesini yaz.",
  districtLong: `İlçe en çok ${CORPORATE_DISTRICT_MAX} karakter olabilir.`,
  address: "Fatura adresini yaz (mahalle, cadde, bina no).",
  addressLong: `Fatura adresi en çok ${CORPORATE_ADDRESS_MAX} karakter olabilir.`,
} as const;

export type CorporateInvoiceCheck =
  | { ok: true; value: CorporateInvoiceRequest }
  | {
      ok: false;
      errors: Partial<Record<CorporateInvoiceField, string>>;
    };

/**
 * The fields as typed (any of them missing or not a string reads as empty),
 * cleaned and checked. Errors name each field that is not good enough, in
 * the form's order.
 */
export function checkCorporateInvoice(
  raw: Partial<Record<CorporateInvoiceField, unknown>>,
): CorporateInvoiceCheck {
  const title = tidy(raw.title, CORPORATE_TITLE_MAX);
  const taxNumber = cleanTaxNumber(tidy(raw.taxNumber, 40));
  const taxOffice = cleanTaxOffice(tidy(raw.taxOffice, CORPORATE_OFFICE_MAX));
  const cityTyped = tidy(raw.city, 60);
  const city = provinceOf(cityTyped);
  const district = tidy(raw.district, CORPORATE_DISTRICT_MAX);
  const address = tidy(raw.address, CORPORATE_ADDRESS_MAX);

  const errors: Partial<Record<CorporateInvoiceField, string>> = {};
  if (title.length < CORPORATE_TITLE_MIN)
    errors.title = CORPORATE_MESSAGES.title;
  else if (title.length > CORPORATE_TITLE_MAX)
    errors.title = CORPORATE_MESSAGES.titleLong;
  if (!isValidTaxNumber(taxNumber))
    errors.taxNumber = CORPORATE_MESSAGES.taxNumber;
  if (taxOffice.length < 2) errors.taxOffice = CORPORATE_MESSAGES.taxOffice;
  else if (taxOffice.length > CORPORATE_OFFICE_MAX)
    errors.taxOffice = CORPORATE_MESSAGES.taxOfficeLong;
  if (!city) errors.city = CORPORATE_MESSAGES.city;
  if (district.length < 2) errors.district = CORPORATE_MESSAGES.district;
  else if (district.length > CORPORATE_DISTRICT_MAX)
    errors.district = CORPORATE_MESSAGES.districtLong;
  if (address.length < CORPORATE_ADDRESS_MIN)
    errors.address = CORPORATE_MESSAGES.address;
  else if (address.length > CORPORATE_ADDRESS_MAX)
    errors.address = CORPORATE_MESSAGES.addressLong;

  if (Object.keys(errors).length > 0 || !city) return { ok: false, errors };
  return {
    ok: true,
    value: { title, taxNumber, taxOffice, city, district, address },
  };
}

/** The form's order: the first field to point at when several are wrong. */
export const CORPORATE_FIELD_ORDER: readonly CorporateInvoiceField[] = [
  "title",
  "taxNumber",
  "taxOffice",
  "city",
  "district",
  "address",
];

/**
 * The corporate buyer an order carries, or null: an order from before EF1,
 * one placed without it, or a stored value that no longer checks out (it
 * is then invoiced as before, to the final consumer, never half-filled).
 */
export function orderCorporateInvoice(order: {
  invoiceBuyer?: unknown;
}): CorporateInvoiceRequest | null {
  const raw = order.invoiceBuyer;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Partial<Record<CorporateInvoiceField, unknown>>;
  if (!r.title && !r.taxNumber) return null;
  const checked = checkCorporateInvoice(r);
  return checked.ok ? checked.value : null;
}

/**
 * Whether two requests ask for the same invoice: a declined card's retry
 * reuses the pending order only when nothing about the buyer changed.
 */
export function sameCorporateInvoice(
  a: CorporateInvoiceRequest | null,
  b: CorporateInvoiceRequest | null,
): boolean {
  if (!a || !b) return a === b;
  return CORPORATE_FIELD_ORDER.every((k) => a[k] === b[k]);
}
