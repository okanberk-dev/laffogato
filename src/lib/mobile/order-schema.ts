// Wire validation for `POST /orders` and `POST /orders/preview`
// (docs/API-MOBILE.md §3). Pure - no "server-only", no database. Every
// message is Turkish and safe to show as-is; the route hands the first one
// back in the `{ error, message }` body.

import { z } from "zod";

import {
  checkCorporateInvoice,
  CORPORATE_FIELD_ORDER,
  type CorporateInvoiceRequest,
} from "@/lib/invoice/corporate";

import { lineOptionsSchema, orderItemSizeSchema } from "./customization";
import { phoneField } from "./me-schema";
import { fulfillmentAllowed } from "./order-pricing";

/** Per-line quantity ceiling - mirrors `MAX_LINE_QTY` in the store. */
export const MAX_APP_LINE_QTY = 99;
/** A basket, not a wholesale order. */
export const MAX_APP_LINES = 30;

const id = (what: string) =>
  z
    .string({ error: `${what} geçersiz.` })
    .trim()
    .min(1, { error: `${what} eksik.` })
    .max(64, { error: `${what} geçersiz.` });

const qtySchema = z
  .number({ error: "Adet geçersiz." })
  .int({ error: "Adet tam sayı olmalı." })
  .min(1, { error: "Adet en az 1 olmalı." })
  .max(MAX_APP_LINE_QTY, {
    error: `Bir üründen en fazla ${MAX_APP_LINE_QTY} adet sipariş edebilirsin.`,
  });

// `.strict()` everywhere on this wire, matching me-schema.ts: a renamed field
// on the app side must fail loudly with a Turkish 400 instead of being
// dropped and silently treated as absent (`scheduledAt` for `scheduledFor`
// would have turned every scheduled order into an as-soon-as-possible one).
export const cafeLineSchema = z
  .object({
    menuItemId: id("Menü ürünü"),
    qty: qtySchema,
    size: orderItemSizeSchema,
    // `prefault` parses the fallback, so `options: {}` and a missing `options`
    // both come out with every field defaulted rather than as a bare `{}`.
    options: lineOptionsSchema.prefault({}),
  })
  .strict();

export const shopLineSchema = z
  .object({
    productId: id("Ürün"),
    variantId: id("Ürün seçeneği").optional(),
    qty: qtySchema,
    note: z
      .string({ error: "Satır notu geçersiz." })
      .trim()
      .max(120, { error: "Satır notu en fazla 120 karakter olabilir." })
      .default(""),
  })
  .strict();

export type CafeLineInput = z.infer<typeof cafeLineSchema>;
export type ShopLineInput = z.infer<typeof shopLineSchema>;
export type OrderLineInput = CafeLineInput | ShopLineInput;

export function isCafeLine(line: OrderLineInput): line is CafeLineInput {
  return "menuItemId" in line;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === "object" && raw !== null && !Array.isArray(raw);
}

/**
 * Every message on this wire is shown to the member as-is, and zod writes the
 * unknown-key one itself, in English. This is the only issue code the schemas
 * below cannot phrase themselves.
 */
function issueMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "unrecognized_keys") {
    return `Bilinmeyen alan: ${issue.keys.join(", ")}. Uygulamayı güncelle.`;
  }
  return issue.message;
}

/**
 * A line is a cafe line when it names a menu item, a shop line otherwise. The
 * two are told apart by key rather than a `z.union`, so a bad option on a
 * cafe line reports "Geçersiz süt seçimi." instead of a two-branch union
 * error the app could not show.
 */
const lineSchema = z.unknown().transform((raw, ctx): OrderLineInput => {
  if (!isRecord(raw)) {
    ctx.addIssue({ code: "custom", message: "Sepet satırı geçersiz." });
    return z.NEVER;
  }
  const schema = "menuItemId" in raw ? cafeLineSchema : shopLineSchema;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      ctx.addIssue({
        code: "custom",
        message: issueMessage(issue),
        path: issue.path,
      });
    }
    return z.NEVER;
  }
  return parsed.data;
});

export const inlineAddressSchema = z
  .object({
    title: z
      .string({ error: "Adres başlığı geçersiz." })
      .trim()
      .max(40, { error: "Adres başlığı en fazla 40 karakter olabilir." })
      .default(""),
    fullName: z
      .string({ error: "Alıcı adı geçersiz." })
      .trim()
      .min(2, { error: "Alıcı adı zorunlu." })
      .max(100, { error: "Alıcı adı çok uzun." }),
    // Normalised before it is checked, like the saved address (W1-04).
    phone: phoneField(
      z
        .string({ error: "Telefon geçersiz." })
        .trim()
        .min(7, { error: "Geçerli bir telefon gir." })
        .max(30, { error: "Telefon çok uzun." }),
    ),
    city: z
      .string({ error: "Şehir geçersiz." })
      .trim()
      .min(2, { error: "Şehir zorunlu." })
      .max(80, { error: "Şehir çok uzun." }),
    district: z
      .string({ error: "İlçe geçersiz." })
      .trim()
      .max(80, { error: "İlçe çok uzun." })
      .default(""),
    neighbourhood: z
      .string({ error: "Mahalle geçersiz." })
      .trim()
      .max(80, { error: "Mahalle çok uzun." })
      .default(""),
    line: z
      .string({ error: "Adres satırı geçersiz." })
      .trim()
      .min(5, { error: "Adres satırı zorunlu." })
      .max(200, { error: "Adres satırı çok uzun." }),
    note: z
      .string({ error: "Adres notu geçersiz." })
      .trim()
      .max(200, { error: "Adres notu en fazla 200 karakter olabilir." })
      .default(""),
  })
  .strict();

export const savedAddressSchema = z.object({ id: id("Adres") }).strict();

export type InlineAddressInput = z.infer<typeof inlineAddressSchema>;
export type OrderAddressInput =
  | z.infer<typeof savedAddressSchema>
  | InlineAddressInput
  | null;

/** `{ id }` picks a saved address, an object is typed inline, null is none. */
const addressSchema = z
  .unknown()
  .optional()
  .transform((raw, ctx): OrderAddressInput => {
    if (raw === undefined || raw === null) return null;
    if (!isRecord(raw)) {
      ctx.addIssue({ code: "custom", message: "Adres geçersiz." });
      return z.NEVER;
    }
    const schema = "id" in raw ? savedAddressSchema : inlineAddressSchema;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: issueMessage(issue),
          path: issue.path,
        });
      }
      return z.NEVER;
    }
    return parsed.data;
  });

/**
 * `corporateInvoice` (EF1, 30 Nov 2026, §3): the buyer of the order's
 * invoice when the member wants it cut to a company. Optional; absent or
 * null is the behaviour before it existed (the invoice goes to the member
 * as a final consumer). Every key is a string; the rules are the web
 * checkout's (`src/lib/invoice/corporate.ts`): `taxNumber` a 10-digit VKN
 * or an 11-digit TCKN with right check digits, `city` one of the 81
 * provinces. Unknown keys are refused like everywhere on this wire.
 */
const corporateInvoiceKeys = z
  .object({
    title: z.string({ error: "Şirket unvanı geçersiz." }),
    taxNumber: z.string({ error: "Vergi numarası geçersiz." }),
    taxOffice: z.string({ error: "Vergi dairesi geçersiz." }),
    city: z.string({ error: "Fatura ili geçersiz." }),
    district: z.string({ error: "Fatura ilçesi geçersiz." }),
    address: z.string({ error: "Fatura adresi geçersiz." }),
  })
  .strict();

export const corporateInvoiceSchema = z
  .unknown()
  .optional()
  .transform((raw, ctx): CorporateInvoiceRequest | null => {
    if (raw === undefined || raw === null) return null;
    if (!isRecord(raw)) {
      ctx.addIssue({
        code: "custom",
        message: "Kurumsal fatura bilgisi geçersiz.",
      });
      return z.NEVER;
    }
    const shape = corporateInvoiceKeys.safeParse(raw);
    if (!shape.success) {
      for (const issue of shape.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: issueMessage(issue),
          path: issue.path,
        });
      }
      return z.NEVER;
    }
    const checked = checkCorporateInvoice(shape.data);
    if (!checked.ok) {
      const field = CORPORATE_FIELD_ORDER.find((f) => checked.errors[f]);
      ctx.addIssue({
        code: "custom",
        message:
          (field && checked.errors[field]) ||
          "Kurumsal fatura bilgisi geçersiz.",
        path: field ? [field] : [],
      });
      return z.NEVER;
    }
    return checked.value;
  });

const orderFields = {
  kind: z.enum(["cafe", "shop"], { error: "Sipariş türü geçersiz." }),
  fulfillment: z.enum(["pickup", "delivery", "shipping", "table"], {
    error: "Teslimat türü geçersiz.",
  }),
  /**
   * The table's QR code, with `fulfillment: "table"` only (15 Eki 2026, §3).
   * Optional and "" by default, so every existing build orders exactly as
   * before. Whether it names an active table is the order path's question
   * (400 `invalid_table`, 409 `table_inactive`), not the schema's.
   */
  tableCode: z
    .string({ error: "Masa kodu geçersiz." })
    .trim()
    .max(16, { error: "Masa kodu geçersiz." })
    .default(""),
  lines: z
    .array(lineSchema, { error: "Sepet satırları geçersiz." })
    .min(1, { error: "Sepet boş." })
    .max(MAX_APP_LINES, {
      error: `Bir siparişte en fazla ${MAX_APP_LINES} satır olabilir.`,
    }),
  address: addressSchema,
  scheduledFor: z
    .union([
      z.literal(""),
      z.iso.datetime({ offset: true, error: "Planlanan saat geçersiz." }),
    ])
    .nullable()
    .default(null)
    .transform((v) => (v ? v : null)),
  promoCode: z
    .string({ error: "Promosyon kodu geçersiz." })
    .trim()
    .max(40, { error: "Promosyon kodu çok uzun." })
    .default(""),
  note: z
    .string({ error: "Sipariş notu geçersiz." })
    .trim()
    .max(500, { error: "Sipariş notu en fazla 500 karakter olabilir." })
    .default(""),
  /**
   * One checkout attempt's own id, generated by the app (docs/API-MOBILE.md §3).
   *
   * `POST /orders` had no way to tell a retry from a second order: the app
   * gives up on a request after its own timeout while the server is still
   * mailing the confirmation and opening the checkout session, and the member
   * taps "Tekrar dene". Carrying the same id makes the second POST answer with
   * the order the first one created instead of placing another. Optional, so an
   * older app build still orders (without the protection).
   *
   * Accepted on the preview body too - it is ignored there, and the app posts
   * one basket object to both endpoints.
   */
  clientOrderId: z
    .string({ error: "İstek kimliği geçersiz." })
    .trim()
    .max(64, { error: "İstek kimliği çok uzun." })
    .default(""),
  /**
   * Pay the whole order from the member's wallet (docs/API-MOBILE.md §18):
   * all of it or nothing - a short balance is 409 `insufficient_balance` and
   * no order is written. Optional and false by default, so every existing
   * build orders exactly as before. Accepted and ignored on the preview,
   * which posts the same basket object.
   */
  payWithWallet: z
    .boolean({ error: "Cüzdan seçimi geçersiz." })
    .default(false),
  /**
   * The total the member saw and agreed to, in kuruş. Honoured only with
   * `payWithWallet: true`: a wallet order is charged at once, so it never
   * reaches the "Tutar değişti" card a card checkout shows before paying.
   * When the server's total differs, the answer is 409 `total_changed` with
   * the new `totalMinor`, and nothing is written or charged. Optional; absent
   * is the behaviour before it existed.
   */
  expectedTotalMinor: z
    .number({ error: "Beklenen tutar geçersiz." })
    .int({ error: "Beklenen tutar kuruş cinsinden tam sayı olmalı." })
    .min(0, { error: "Beklenen tutar negatif olamaz." })
    .max(100_000_000, { error: "Beklenen tutar geçersiz." })
    .optional(),
  /**
   * The order's invoice to a company (EF1, §3); see `corporateInvoiceSchema`.
   * The preview posts the same basket and checks it the same way (a bad or
   * half-typed value is a 400 there too); it does not change the price.
   */
  corporateInvoice: corporateInvoiceSchema,
};

type OrderFieldsParsed = {
  kind: "cafe" | "shop";
  fulfillment: "pickup" | "delivery" | "shipping" | "table";
  lines: OrderLineInput[];
  address: OrderAddressInput;
  tableCode: string;
  scheduledFor: string | null;
};

/** Messages of the table rules below; exported for the tests. */
export const TABLE_ORDER_MESSAGES = {
  codeWithoutTable: "Masa kodu yalnız masaya siparişte gönderilir.",
  address: "Masaya siparişte adres gönderilmez.",
  scheduled: "Masaya sipariş planlanamaz; hemen hazırlanır.",
} as const;

/**
 * Rules that span fields. `kind` is what the basket says it is - the client's
 * `kind` must agree, so a stale app cannot ship a cappuccino.
 *
 * `requireAddress` separates the two callers. Placing an order needs somewhere
 * to send it; pricing one does not, because shipping is derived from
 * `fulfillment` and the settings alone (see `shippingModeFor`) and never from
 * the address. Demanding it on the preview meant the basket screen - which
 * runs before any address is picked - got a 400 for every shop basket and
 * every courier basket, and fell back to the device's own estimate under an
 * \"offline\" label while perfectly online.
 */
function crossFieldRules(
  v: OrderFieldsParsed,
  ctx: z.RefinementCtx,
  requireAddress: boolean,
): void {
  const cafe = v.lines.filter(isCafeLine).length;
  const shop = v.lines.length - cafe;
  if (cafe > 0 && shop > 0) {
    ctx.addIssue({
      code: "custom",
      message: "Kafe ürünleri ile mağaza ürünleri aynı siparişte verilemez.",
      path: ["lines"],
    });
    return;
  }
  const derived = cafe > 0 ? "cafe" : "shop";
  if (v.kind !== derived) {
    ctx.addIssue({
      code: "custom",
      message: "Sipariş türü sepetle uyuşmuyor.",
      path: ["kind"],
    });
    return;
  }
  if (!fulfillmentAllowed(v.kind, v.fulfillment)) {
    ctx.addIssue({
      code: "custom",
      message:
        v.kind === "cafe"
          ? "Kafe siparişi gel-al, kurye ya da masaya servis ile teslim edilir."
          : "Mağaza siparişi kargo ile gönderilir.",
      path: ["fulfillment"],
    });
    return;
  }
  if (v.fulfillment === "table") {
    // Brought to a table in the köşk, now: there is nowhere to deliver to
    // and nothing to schedule. Both are refused rather than ignored, so an
    // app that sends them learns it has the wrong idea of the order.
    if (v.address !== null) {
      ctx.addIssue({
        code: "custom",
        message: TABLE_ORDER_MESSAGES.address,
        path: ["address"],
      });
      return;
    }
    if (v.scheduledFor) {
      ctx.addIssue({
        code: "custom",
        message: TABLE_ORDER_MESSAGES.scheduled,
        path: ["scheduledFor"],
      });
    }
    return;
  }
  if (v.tableCode) {
    ctx.addIssue({
      code: "custom",
      message: TABLE_ORDER_MESSAGES.codeWithoutTable,
      path: ["tableCode"],
    });
    return;
  }
  if (requireAddress && v.fulfillment !== "pickup" && v.address === null) {
    ctx.addIssue({
      code: "custom",
      message: "Teslimat adresi gerekli.",
      path: ["address"],
    });
  }
}

/**
 * `POST /orders/preview` - the order body without the consent flag, and
 * without the address: the basket is priced before there is one.
 */
export const previewOrderBodySchema = z
  .object(orderFields)
  .strict()
  .superRefine((v, ctx) => crossFieldRules(v, ctx, false));

/** `POST /orders` - the same body, plus the distance-selling confirmation. */
export const placeOrderBodySchema = z
  .object({
    ...orderFields,
    legalConsent: z.literal(true, {
      error:
        "Ön Bilgilendirme Formu ve Mesafeli Satış Sözleşmesi'ni onaylaman gerekiyor.",
    }),
  })
  .strict()
  .superRefine((v, ctx) => crossFieldRules(v, ctx, true));

export type PreviewOrderBody = z.infer<typeof previewOrderBodySchema>;
export type PlaceOrderBody = z.infer<typeof placeOrderBodySchema>;

/** `POST /promo/preview` (contract §5). */
export const promoPreviewBodySchema = z.object({
  code: z
    .string({ error: "Kod geçersiz." })
    .trim()
    .min(1, { error: "Kod gir." })
    .max(40, { error: "Kod çok uzun." }),
  subtotalMinor: z
    .number({ error: "Ara toplam geçersiz." })
    .int({ error: "Ara toplam kuruş cinsinden tam sayı olmalı." })
    .min(0, { error: "Ara toplam negatif olamaz." })
    .max(100_000_000, { error: "Ara toplam geçersiz." }),
  /**
   * Optional: what the basket is. A free-drink coupon is cafe-only at the
   * till, so a preview that does not know the kind cannot promise it. Absent
   * (an older build), the coupon is treated as unusable rather than promised
   * and then dropped.
   */
  kind: z.enum(["cafe", "shop"]).optional(),
});

/**
 * The one message a `{ error: "invalid_body" }` response carries. Issues are
 * in document order, so the first one is the earliest field the app should
 * point at.
 */
export function firstIssueMessage(error: z.ZodError): string {
  const first = error.issues[0];
  return (first && issueMessage(first)) || "Sipariş bilgileri geçersiz.";
}
