import "server-only";

import { cache } from "react";
import { after } from "next/server";
import { isHandedOver, isStaleShipmentEvent } from "@/lib/mobile/geliver";

import type { DbError } from "@/lib/db";
import type { AnyOfCondition } from "@/lib/db/sql";

import {
  APP_ANNOUNCEMENT_KINDS,
  APP_POST_KINDS,
  APP_SLIDE_TONES,
  isAppSlideRoute,
  type AppAnnouncementKind,
  type AppPostKind,
  type AppSlideTone,
} from "./app-content-schema";

import { getDb, TABLES } from "@/lib/db";
import {
  DbQueryError,
  memoizeUntilRejected,
  publicRead,
  raiseDbError,
} from "@/lib/db/health";
import { nextSeq } from "@/lib/db/counters";
import { listBranchAvailability } from "@/lib/admin/menu-availability";
import { listBranchPrices } from "@/lib/admin/menu-branch-prices";
import {
  branchPricesByItem,
  priceAt,
  priceRowsQuery,
  splitPriceRows,
} from "@/lib/panel/branch-prices-core";
import { HOME_BRANCH } from "@/lib/panel/branches";
import {
  normalizeBranchHours,
  planBranchHours,
  type StoredBranchHours,
} from "@/lib/mobile/branch-hours";
import { pingPanelMenu } from "@/lib/panel/menu-ping";
import { isArchived, notArchived } from "@/lib/panel/menu-archive-core";
import {
  itemsSoldAtBranch,
  soldAtBranch,
} from "@/lib/panel/menu-availability-core";
import { deriveSku } from "@/lib/admin/sku";
import { variantStockTotal } from "@/lib/admin/stock-delta";
import {
  KARAOKE_COLLECTED,
  karaokeMoneyOf,
  type KaraokeRevenueRow,
} from "@/lib/admin/karaoke-money";
import {
  PANEL_AWAITING_REOPEN_READ_MAX,
  PANEL_CLOSED_READ_STATUSES,
  PANEL_ORDER_FULFILLMENTS,
  PANEL_ORDER_STALE_MS,
  panelOrderDueAt,
  type PanelClosedSourceRow,
  type PanelOrderSourceRow,
} from "@/lib/panel/orders-feed-core";
import {
  PANEL_SALES_STATUSES,
  paidAtTill,
  type PanelSalesBookingRow,
  type PanelSalesOrderRow,
} from "@/lib/panel/sales-export-core";
import {
  applyCustomerCoupon,
  couponAllowedForKind,
  redeemCustomerCoupon,
  releaseCustomerCoupon,
} from "@/lib/customer/coupons";
import {
  cancelNoticeDue,
  notifyOrderCancelled,
  notifyOrderPaid,
  notifyOrderRefunded,
  notifyOrderShipped,
  type OrderNoticeOutcome,
} from "@/lib/email/order-notices";
import {
  MENU_INVITE_DEFAULT,
  normalizeMenuInvite,
  type MenuInviteSettings,
} from "@/lib/email/menu-invite-core";
import {
  normalizeNotifyBranches,
  normalizeNotifyRoles,
  type OrderNotifyBranches,
} from "@/lib/email/staff-order-notice-core";
import { scheduleInvoiceWork } from "@/lib/invoice/hook";
import type { CorporateInvoiceRequest } from "@/lib/invoice/corporate";
import { automatedProvider } from "@/lib/invoice/invoice-core";
import {
  DEFAULT_MOBILE_APP_CONFIG,
  normalizeMobileAppConfig,
  type MobileAppConfig,
} from "@/lib/mobile/app-config";
import {
  OPTION_MENU_ITEM_IDS,
  optionPricesFromMenu,
  type LineOptions,
} from "@/lib/mobile/customization";
import {
  computeTotalsWithShipping,
  fulfillmentAllowed,
  normalizeScheduledFor,
  priceCafeLine,
  shippingModeFor,
  type ShippingMode,
} from "@/lib/mobile/order-pricing";
import type { CheckoutConfig } from "@/lib/utils/commerce";
import { priceLabel } from "@/lib/utils/format";
import {
  LEGAL_TAX_RATES,
  menuItemTaxRate,
  normalizeTaxRates,
  productTaxRate,
  shippingTaxRate,
  type TaxRates,
} from "@/lib/utils/kdv";
import {
  WALLET_PROVIDER,
  walletProviderRef,
  walletSpendFor,
} from "@/lib/mobile/wallet";
import {
  discountInstants,
  discountRefusal,
  liveDiscount,
  withoutEndedDiscount,
  type DiscountFields,
  type PricePoint,
} from "@/lib/shop/discount";
import {
  FOOD_LABEL_KEYS,
  foodLabelOf,
  type FoodLabelText,
} from "@/lib/shop/food-label";
import { viewIncludesKaraoke } from "./branch-filter";
import { imageVersion } from "./image-bytes";
import type { MoveOutcome } from "./list-order";
import { compareMenuRows } from "./menu-panel";
import {
  MENU_SALE_KEYS,
  placeTouched,
  touchedSaleFields,
  type MenuPlaceValues,
  type MenuSaleValues,
} from "./menu-sale-guard";
import {
  heroImagePath,
  menuImagePath,
  productImagePath,
  servedImage,
} from "./image-url";
import {
  MENU as SEED_MENU,
  PRESS as SEED_PRESS,
  STORY as SEED_STORY,
  type MenuCategory as DesignMenuCategory,
  type Product as DesignProduct,
} from "@/components/laffogato/data";

import type {
  PaymentProvider,
  ReturnConfirmation,
} from "@/lib/payment/provider";
import type { WeeklyHours } from "./days";
import type { AdminRole } from "./roles";
import {
  orderChannel,
  orderKind,
  type OrderChannel,
  type OrderFulfillment,
  type OrderKind,
} from "./order-channel";
import {
  ITEM_EDITABLE_ORDER_STATUSES,
  MANUAL_PROVIDER_PREFIX,
  isManualProvider,
  refundCapMinor,
  refundDestinationFor,
  type ManualPaymentMethod,
  type OrderAttention,
  type RefundDestination,
} from "./order-actions";
import {
  manualShippingMode,
  type ManualFulfillment,
} from "./manual-order-schema";
import {
  OPEN_ORDER_STATUSES,
  istanbulDayStartIso,
  type OrderListQuery,
} from "./order-filters";
import type { OrderAlertRow } from "./order-alerts-core";
import { ORDER_STATUS_LABELS } from "./order-ui";
import { ORDER_DETAILS_MESSAGES, emailMovesLedger } from "./order-details";
import { earnsStamp } from "@/lib/mobile/loyalty-core";
import {
  normalizeMenuAllergens,
  type MenuAllergen,
} from "@/lib/menu/allergens";

/**
 * Veri katmanı - yönetilen bir Postgres üzerinden çalışır (bugün Neon).
 * Sağlayıcıya özel bağımlılık yok; bkz. src/lib/db/index.ts.
 *
 * Public API'lerin tamamı async ve mevcut admin sayfalarıyla uyumlu kalır.
 * SEED verisi bir veritabanına bir kez yüklenir (`seedOnce`: tablo boş ve
 * `seed:<tablo>` işareti yoksa; insert'ler upsert/ignoreDuplicates ile
 * yarış-güvenli). Katalog (ürün, kategori, menü) üretimde hiç tohumlanmaz.
 * İç-içe alanlar (variants, items, refunds, ...) JSONB kolonlarda tutulur;
 * tarih alanları ISO-8601 metni olarak saklanır.
 */

export type ShopCategoryId = "beans" | "gift" | "gear" | "merch" | "pantry";

export interface AdminProductVariant {
  id: string;
  name: string;
  /** Delta on top of the parent product's priceMinor. Can be negative. */
  priceDeltaMinor: number;
  stock: number;
  sku: string;
  isActive: boolean;
}

/** Where a row's `backdrop` came from: the photo (recomputed on upload) or the operator. */
export type BackdropSource = "auto" | "manual";

/**
 * The scene columns `menu_items` and `products` share
 * (`db/migrations/20260924001000_backdrop_fields.sql`, glass round). Raw
 * column values: `backdrop` and `vessel` are free text in the table, and the
 * mobile mapper publishes only the keys `src/lib/backdrop/families.ts` knows.
 * On `products` they describe `images[0]`.
 */
export interface BackdropColumns {
  /** A product family key ("caramel"), or null: no pick, the app falls back to hue. */
  backdrop: string | null;
  backdropSource: BackdropSource;
  /** The body colour the automatic pick read (#RRGGBB), for the panel swatch; null = none. */
  backdropHex: string | null;
  /** The stored photo has transparency (a cutout). */
  photoCutout: boolean;
  /** The drawn vessel shape the operator chose ("tulip"), or null: from the category. */
  vessel: string | null;
}

/**
 * What a new row starts with, and what every row read before the migration
 * ran is taken to mean: no pick yet, nothing chosen by hand. The same values
 * as the columns' defaults.
 */
export const NO_BACKDROP: Readonly<BackdropColumns> = {
  backdrop: null,
  backdropSource: "auto",
  backdropHex: null,
  photoCutout: false,
  vessel: null,
};

/**
 * The label of a packaged food (src/lib/shop/food-label.ts,
 * 20261019170200_product_food_label.sql). Optional: a row read before the
 * migration ran has none of the keys, and every surface reads them through
 * `foodLabelOf` / `normalizeMenuAllergens`.
 */
export interface ProductFoodLabel extends Partial<FoodLabelText> {
  /** Ek-1 groups: null not entered, [] none of the fourteen. */
  allergens?: MenuAllergen[] | null;
}

export interface AdminProduct extends BackdropColumns, ProductFoodLabel {
  id: string;
  name: string;
  slug: string;
  sku: string;
  tag: string;
  /** Minor units (kuruş) - e.g. 32000 = 320,00 ₺ */
  priceMinor: number;
  /**
   * The price before a discount, struck out beside the sale price. 0 = none.
   * Shown only between `discountStartsAt` and `discountEndsAt` and only
   * above the sale price (`liveDiscount`, src/lib/shop/discount.ts); the
   * save takes it only as the lowest price of the ten days before the start.
   */
  compareAtPriceMinor: number;
  /** The discount's first and last instant (UTC ISO), or null: no discount. */
  discountStartsAt?: string | null;
  discountEndsAt?: string | null;
  /** Internal cost (margin calc); not shown to customers. */
  costMinor: number;
  desc: string;
  cat: ShopCategoryId;
  /** Hue token from PhotoSurface palette (cream, caramel, matcha, ...). */
  img: string;
  /** External image URLs (gallery). The customer card uses the first one
   *  if present, otherwise falls back to the SVG hue tile. */
  images: string[];
  /**
   * Item tags, same column shape and same vocabulary as `menu_items.tags`
   * (`signature` | `new` | `iced` | `nuts`). `nuts` is an ALLERGEN: it is
   * published by `GET /shop` and drawn by the app, and it is never hidden.
   */
  tags: string[];
  /**
   * The maker's name, as the operator writes it ("Sirena"). The app draws it
   * as the eyebrow above the product name on screen 13; '' draws nothing.
   * Published by `GET /shop` (contract §2, additive).
   */
  brand: string;
  /**
   * Tasting notes ("Kakao", "Kuru incir"), each a short chip on screen 13.
   * [] draws none, and the app prints the whole description as before.
   */
  notes: string[];
  stock: number;
  lowStockThreshold: number;
  /** Approximate shipping weight in grams. */
  weightGrams: number;
  /**
   * The product's own KDV rate (whole %), or null: its category's default
   * from `settings.taxRates`. Read through `productTaxRate()`. Optional
   * because a row written before the column existed has no key.
   */
  taxRatePct?: number | null;
  featured: boolean;
  isNew: boolean;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
  variants: AdminProductVariant[];
  updatedAt: string;
}

export interface AdminCategory {
  id: string;
  slug: ShopCategoryId;
  label: string;
  icon: string;
  sortOrder: number;
}

export type AdminOrderItemStatus = "pending" | "ready" | "cancelled";

/** Cup size of a cafe line; "single" when the menu item has one size only. */
export type OrderItemSize = "M" | "L" | "single";

export interface AdminOrderItem {
  productName: string;
  qty: number;
  unitPriceMinor: number;
  status: AdminOrderItemStatus;
  /**
   * What was actually taken from stock. Needed to give it back when the order
   * is cancelled - matching on `productName` would be guesswork the moment a
   * product is renamed. Absent on orders placed before this was recorded and
   * on manual admin orders that reference no catalogue product; those lines
   * are skipped rather than restored to the wrong SKU.
   */
  productId?: string;
  variantId?: string;
  /**
   * Cafe lines (mobile app, docs/API-MOBILE.md §3). A cafe line references a
   * `menu_items` row instead of a product, carries the chosen size and the
   * customisation the price was computed from, and a human-readable `detail`
   * ("M · yulaf · +1 shot") for receipts and the panel. All absent on shop
   * lines and on every order placed before the app existed.
   */
  menuItemId?: string;
  size?: OrderItemSize;
  options?: Record<string, unknown>;
  detail?: string;
  /**
   * Units of this line already given back to stock (a refund's "stoğa geri
   * al", or the release when the order was cancelled). Written by the SQL
   * functions `release_order_inventory` / `restock_order_lines` only, so a
   * line is never credited twice. Absent = none.
   */
  restockedQty?: number;
  /**
   * The KDV rate (whole %) this line was sold at, copied from the product or
   * menu item when the order was placed, so a rate changed in the panel later
   * never rewrites an old receipt. Absent on orders placed before
   * 20261017150000_kdv_rates.sql: those show no KDV split.
   */
  taxRatePct?: number;
}

export type {
  OrderChannel,
  OrderFulfillment,
  OrderKind,
} from "./order-channel";

export type AdminOrderStatus =
  | "pending_payment"
  | "paid"
  | "preparing"
  | "shipped"
  | "completed"
  | "cancelled"
  | "refunded";

export interface AdminRefund {
  id: string;
  amountMinor: number;
  reason: string;
  createdAt: string;
  /**
   * Where the money went, as the server decided it (`orderMoney`): the card
   * through the POS, the member's wallet, or nowhere (a record only, the
   * cash was handed back at the counter). Absent on entries written before.
   */
  destination?: RefundDestination;
  /**
   * The refund modal's one-time token. `reserve_order_refund_once` refuses a
   * second entry with the same token, so a double submit cannot refund twice.
   */
  token?: string;
  /**
   * The money went back outside this panel and is only recorded here: by
   * hand in PayNkolay's merchant panel ("PayNkolay'da iade ettim"), or found
   * in PayNkolay's own list ("PayNkolay'dan iadeyi bul"). No POS call was
   * made for it. Absent on refunds this panel sent.
   */
  outside?: RefundOutside;
}

export type RefundOutside = "paynkolay_panel" | "paynkolay_lookup";

/**
 * Distance-selling consent evidence captured at checkout.
 *
 * Mesafeli Sözleşmeler Yönetmeliği requires proof that the consumer confirmed
 * the Ön Bilgilendirme Formu and the Mesafeli Satış Sözleşmesi before ordering,
 * kept on a durable medium. Acquiring banks ask for the same record during a
 * virtual-POS review and when a chargeback is disputed.
 */
export interface OrderLegalConsent {
  /** ISO-8601 instant the customer ticked the box. */
  acceptedAt: string;
  /** Slugs of the documents shown at that moment. */
  documents: string[];
  /** Revision label of those documents (their "son güncelleme" date). */
  version: string;
  /**
   * The SHA-256 of each document's text exactly as shown, by slug (decision
   * D-VERSIONS-TABLE, 21 Ekim 2026). The label names a day, the hash the
   * text; the text itself is kept in `legal_doc_versions` under it and is
   * what the confirmation mail attaches and the order page downloads
   * (src/lib/legal/version-core.ts). Absent on orders placed before.
   */
  textHashes?: Record<string, string>;
  /**
   * The buyer's name and delivery address as the order was placed with
   * them (`withBuyerSnapshot`), printed by the confirmed contract's copy.
   * Absent on orders placed before 21 Ekim 2026.
   */
  buyer?: { name: string; address: string };
  /** Origin of the confirmation - evidence only. */
  ip?: string;
  userAgent?: string;
}

/**
 * The name and address an order is placed with, kept in its consent
 * (`legalConsent.buyer`, 21 Ekim 2026): the confirmed contract's copy
 * prints these, so a staff correction of the order's row afterwards does
 * not rewrite what the customer confirmed and was sent (ASK-OTH-2: the
 * filled table is stored with the order). No consent, nothing to add.
 */
export function withBuyerSnapshot(
  consent: OrderLegalConsent | undefined,
  buyer: { name: string; address: string },
): OrderLegalConsent | undefined {
  return consent ? { ...consent, buyer } : consent;
}

export interface AdminOrder {
  id: string;
  orderNo: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  internalNote: string;
  status: AdminOrderStatus;
  items: AdminOrderItem[];
  subtotalMinor: number;
  /** Positive minor units; 0 when no promo. */
  discountMinor: number;
  /** Promo code applied at checkout; empty when none. */
  promoCode: string;
  shippingMinor: number;
  /**
   * The shipping or courier fee's KDV rate when the order was written
   * (`settings.taxRates.shipping`), its own line on the invoice. Null or
   * absent on an order from before 18 Oct 2026, which reads as the legal
   * 20% (`orderShippingTaxRate`, src/lib/utils/kdv.ts).
   */
  shippingTaxRatePct?: number | null;
  totalMinor: number;
  refunds: AdminRefund[];
  createdAt: string;
  /**
   * ISO-8601 instant the order's stock and promo were given back, "" while
   * they are still held. Guards the release path against running twice.
   */
  stockReleasedAt?: string;
  /**
   * Consent evidence; `{}` on manual/admin orders and on orders placed before
   * the consent box existed.
   */
  legalConsent?: OrderLegalConsent | Record<string, never>;
  /** Fulfillment - recorded when the shop owner ships the order. */
  trackingNumber?: string;
  carrier?: string;
  shippedAt?: string;
  /**
   * The CARRIER's own milestone, written by the Geliver webhook
   * (`/api/webhooks/geliver`) - one of `preparing | shipped | in_transit |
   * delivered | returned | failed`, or "" while no webhook has ever fired.
   *
   * Separate from `status` on purpose: `status` is where the ORDER is in the
   * köşk's own machine (paid → preparing → shipped → completed) and the shop
   * owner drives it, while this is where the PARCEL is and the carrier drives
   * it. They disagree routinely - a parcel is `in_transit` for two days while
   * the order sits at `shipped` - and collapsing them would make one of the
   * two lie. The app reads this one (docs/API-MOBILE.md §3.1); until the
   * Geliver account exists it stays "" and the mapper derives what it can.
   */
  shipmentStatus?: string;
  /** The carrier's own tracking page, whole. Empty when it publishes none. */
  trackingUrl?: string;
  /** ISO-8601 instant the carrier last said anything. */
  shipmentUpdatedAt?: string;
  /**
   * Mobile app fields (docs/API-MOBILE.md §3). Every one is optional with a
   * database default describing a web shop order, so the existing order
   * machine keeps writing rows exactly as before and an old row reads as
   * `channel: "web", kind: "shop", fulfillment: "shipping"`. Read through
   * `orderChannel()` / `orderFulfillment()` rather than defaulting inline.
   */
  channel?: OrderChannel;
  kind?: OrderKind;
  fulfillment?: OrderFulfillment;
  /** ISO-8601 requested time; "" means as soon as possible. */
  scheduledFor?: string;
  /** Courier instructions ("Kapı kodu 4821"). */
  deliveryNote?: string;
  /** ISO-8601 instant the payment succeeded; "" while unpaid. */
  paidAt?: string;
  /**
   * ISO-8601 instants the order reached each later stage; "" until it does.
   * Stamped by `transitionOrder`, so the app's timeline and its notification
   * inbox can date a stage instead of falling back to `paidAt`. `shippedAt`
   * above is the same idea and predates them - the shipping form writes it too.
   */
  preparingAt?: string;
  completedAt?: string;
  /**
   * The app's id for the checkout attempt that produced this row; "" for web,
   * admin and older app orders. Unique per member while non-empty, which is
   * what makes a retried `POST /orders` return this order instead of a second.
   */
  clientOrderId?: string;
  /**
   * Table orders (`fulfillment: "table"`, docs/API-MOBILE.md §3): the code
   * and name of the table the order was placed at, copied when the order is
   * written - a table renamed or re-coded later does not rewrite the order.
   * "" on every other order. Read through `orderTable()`.
   */
  tableCode?: string;
  tableName?: string;
  /**
   * What needs a human on this order (`OrderAttention`), '' when nothing:
   * a payment the machine could not apply, or money still owed back after
   * a cancel. Drives the list's "Dikkat" filter and the order page's banner.
   */
  attention?: string;
  /** "manual" for an order typed into the panel, '' for every other. */
  source?: string;
  /**
   * Where the order is made (21 Kas 2026, src/lib/panel/branches.ts): the
   * table's branch for a table order, Tuzla for every other. Absent on a
   * row read before it: Tuzla (`branchOf`).
   */
  branch?: string;
  /**
   * The corporate invoice the customer asked for at checkout (EF1, 30 Nov
   * 2026; src/lib/invoice/corporate.ts): legal title, VKN or TCKN, tax
   * office and billing address. `{}` (the column's default) or absent on
   * every other order, which is invoiced to the final consumer as before.
   * Read through `orderCorporateInvoice()`, never directly.
   */
  invoiceBuyer?: CorporateInvoiceRequest | Record<string, never>;
}

export {
  ORDER_CHANNEL_LABELS,
  ORDER_FULFILLMENT_LABELS,
  ORDER_KIND_LABELS,
  orderChannel,
  orderFulfillment,
  orderKind,
  orderTable,
} from "./order-channel";

export type { DayOfWeek, OpeningHour, WeeklyHours } from "./days";
export { DAYS_OF_WEEK, DAY_LABELS } from "./days";

export interface AdminSettings {
  name: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  /** Legacy single-line display string (kept for footer back-compat). */
  openingHours: string;
  isShopOpen: boolean;
  heroImageUrl: string;

  /** Per-day open/close used by Visit page + footer table. */
  weeklyHours: WeeklyHours;

  /**
   * KDV defaults per kind of sale (`settings."taxRates"`, jsonb), always
   * normalised: a key the row lacks reads as the legal default. A product or
   * menu item with its own rate overrides its default. Prices are
   * KDV-included; these only split the KDV out (src/lib/utils/kdv.ts). The
   * old single `"taxRatePct"` column is no longer read.
   */
  taxRates: TaxRates;

  /**
   * The day the cafe menu's prices started to apply, as the Istanbul
   * calendar day "YYYY-MM-DD"; '' = not entered (src/lib/menu/price-list.ts).
   * /menu and /masa/<kod> print it under the menu (Fiyat Etiketi Yön.
   * m.5/2-d). Presentation only: no price is read from it.
   */
  menuPricesEffectiveDate: string;

  /**
   * The instant a cafe menu price last changed, here or from the köşk's
   * panel (ISO; '' = none recorded): the menu page says when the day above
   * is older (docs/PANEL-MENU.md). Never printed, never moves the day by
   * itself (OP-PRICE-LISTS: the day is the operator's).
   */
  menuPricesChangedAt: string;

  /** Flat shipping fee in minor units; suppressed above threshold. */
  shippingFlatMinor: number;
  shippingFreeThresholdMinor: number;

  /** SEO defaults. */
  seoTitle: string;
  seoOgImageUrl: string;
  /**
   * When false, robots.txt disallows every crawler and the sitemap is served
   * empty. Page-level meta stays as-is: making it conditional would force a
   * settings read into the root layout and turn every static page dynamic.
   */
  seoIndexable: boolean;

  /** Operational notifications email. */
  notificationEmail: string;

  /**
   * The staff "yeni sipariş" mail (`src/lib/email/staff-order-notice.ts`),
   * sent once when an order's payment is confirmed: the switch, the panel
   * roles whose active accounts receive it (env break-glass accounts by their
   * env role), and extra addresses, comma or newline separated. The
   * operations address above is always among the recipients while it is on.
   */
  orderNotifyEnabled: boolean;
  orderNotifyRoles: AdminRole[];
  orderNotifyEmails: string;
  /**
   * Per-branch recipients of that mail (2 Ara 2026): `{ [branch]: { roles,
   * emails } }`. A branch with an entry is mailed to its roles and addresses
   * alone (not the general ones above, not the operations address); a branch
   * without one uses the general list. `{}` (the default) is the one list.
   */
  orderNotifyBranches: OrderNotifyBranches;
  /**
   * Another branch's opening hours, as the köşk's panel wrote them through
   * the signed `POST /api/panel/hours` (4 Ara 2026; docs/PANEL-HOURS.md):
   * `{ [branch]: { weeklyHours, updatedAt } }`. A branch without an entry
   * goes by its line in src/lib/seo/branches.ts (Marina 10:00 - 23:00);
   * Tuzla's own week is `weeklyHours` above. Read through
   * `branchHoursView` (src/lib/mobile/branch-hours.ts).
   */
  branchHours: Record<string, StoredBranchHours>;
  /**
   * The automatic menu invitation (1 Oca 2027): on or off, and how many
   * weeks apart (src/lib/email/menu-invite-core.ts).
   */
  menuInvite: MenuInviteSettings;

  /**
   * Transactional e-mail sender (Resend). Resend only delivers from a domain
   * verified on the account, so when that domain moves the address has to move
   * with it - from here, not from a deploy. Empty address = fall back to
   * `EMAIL_FROM`, then to the built-in default.
   */
  emailFromName: string;
  emailFromAddress: string;
  /** Where a member's reply lands. Empty falls back to `email`. */
  emailReplyTo: string;

  /**
   * Mobile app (docs/API-MOBILE.md §3, §7). Courier fee charged on a cafe
   * `delivery` order; karaoke room hourly price and the number of guests the
   * room takes. All in minor units except the capacity.
   */
  courierFeeMinor: number;
  /**
   * How long a pickup ("Gel-al") order takes to get ready, in minutes: the
   * home page's order card says "Gel-al · N dk". Presentation only.
   */
  pickupReadyMinutes: number;
  karaokeHourlyMinor: number;
  karaokeCapacity: number;
  /**
   * Where a new karaoke request is mailed (`sendKaraokeOperatorEmail`), from
   * the app or the web. Empty falls back to `email`.
   */
  karaokeNotifyEmail: string;
  /**
   * Karaoke bookings are paid online when they are made (PayNkolay, operator
   * 16 Eki 2026) and confirm themselves once paid. Off: the old flow - a
   * request the staff confirm, paid at the venue. Applies to new bookings
   * only: from the web, and from app builds that opt in (`prepay: true`).
   */
  karaokePrepay: boolean;
  /**
   * The karaoke cancellation policy (operator, 17 Eki 2026; Ayarlar >
   * Karaoke): the free window in hours (0..72) and the share of the payment
   * a cancel inside it refunds (0..100). A booking keeps the policy it was
   * made under; a new one gets `effectiveKaraokeCancelPolicy`, which is the
   * default (2 / 0) until the app can print any other (karaoke-time.ts).
   * `karaokeCancelPolicyAt`: when the two last moved (ISO, '' = never).
   */
  karaokeFreeCancelHours: number;
  karaokeLateRefundPercent: number;
  karaokeCancelPolicyAt: string;

  /**
   * Everything else the app is configured with (/admin/mobil/ayarlar,
   * docs/API-MOBILE.md §10): one jsonb document, always normalised - a row
   * written before a key existed reads that key's default, never `undefined`.
   */
  mobileApp: MobileAppConfig;
}

// ─── Query helpers ─────────────────────────────────────────────────────────

// Every failed result goes through raiseDbError, which distinguishes a query
// the database rejected (fatal) from a database that was never reached
// (degradable). See src/lib/db/health.ts.
function rows<T>(
  res: { data: T[] | null; error: DbError | null; status: number },
  ctx: string,
): T[] {
  if (res.error) raiseDbError(ctx, res.error, res.status);
  return res.data ?? [];
}

function one<T>(
  res: { data: T | null; error: DbError | null; status: number },
  ctx: string,
): T | null {
  if (res.error) raiseDbError(ctx, res.error, res.status);
  return res.data;
}

function check(
  res: { error: DbError | null; status: number },
  ctx: string,
): void {
  if (res.error) raiseDbError(ctx, res.error, res.status);
}

async function countRows(table: string): Promise<number> {
  const sb = getDb();
  const { count, error, status } = await sb
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) raiseDbError(`count(${table})`, error, status);
  return count ?? 0;
}

/**
 * One row's `isActive` alone (and its `updatedAt`): a list's one-click
 * "Yayına al" / "Yayından kaldır". A narrow UPDATE, so a form left open in
 * another tab keeps every other field it is about to save. True when the
 * row was there.
 */
async function setRowActive(
  table: string,
  id: string,
  isActive: boolean,
  ctx: string,
): Promise<boolean> {
  const sb = getDb();
  const updated = rows<{ id: string }>(
    await sb
      .from(table)
      .update({ isActive, updatedAt: new Date().toISOString() })
      .eq("id", id)
      .select("id"),
    ctx,
  );
  return updated.length > 0;
}

/** The renumbering's step, and the forms' ceiling for "Sıra" (0-999). */
const LIST_SORT_STEP = 10;
const LIST_SORT_MAX = 999;

/**
 * The ↑ / ↓ buttons beside a list's rows: swaps a row with its neighbour in
 * the list's own order (`order`, as the panel draws it), then renumbers the
 * list 10, 20, 30… so equal or typed-in numbers cannot make a later move a
 * no-op; a list too long for that under the forms' 999 counts in ones, so
 * every row still has a number of its own. Only the rows whose number
 * changes are written. The home page's slides (moveHomeHeroSlide,
 * home-hero.ts) follow the same rule.
 */
async function moveRowInList(
  table: string,
  order: ReadonlyArray<{ id: string; sortOrder: number }>,
  id: string,
  direction: "up" | "down",
  ctx: string,
): Promise<MoveOutcome> {
  const list = [...order];
  const from = list.findIndex((r) => r.id === id);
  if (from === -1) return "not_found";
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= list.length) return "edge";
  [list[from], list[to]] = [list[to], list[from]];
  const step =
    list.length * LIST_SORT_STEP <= LIST_SORT_MAX ? LIST_SORT_STEP : 1;
  const sb = getDb();
  for (const [i, row] of list.entries()) {
    const sortOrder = Math.min(LIST_SORT_MAX, (i + 1) * step);
    if (row.sortOrder === sortOrder) continue;
    check(await sb.from(table).update({ sortOrder }).eq("id", row.id), ctx);
  }
  return "moved";
}

/**
 * A list's order for the ↑ / ↓ alone: ids and numbers, as the panel draws
 * the list (sortOrder, then createdAt), without the rows themselves (a
 * slide's uploaded image is a data URL of up to megabytes, admin audit
 * CAT-08).
 */
async function listOrder(
  table: string,
  ctx: string,
): Promise<Array<{ id: string; sortOrder: number }>> {
  const sb = getDb();
  return rows<{ id: string; sortOrder: number }>(
    await sb
      .from(table)
      .select("id, sortOrder")
      .order("sortOrder", { ascending: true })
      .order("createdAt", { ascending: true }),
    ctx,
  );
}

/**
 * Sets a counter to at least `seq`, never lower (`raise_counter`, admin
 * audit CAT-04). It used to write `seq` as is, so a seed run on an emptied
 * table put the counter back to the seed's size and the next new row got the
 * id of a deleted one, which old orders and stock moves still name.
 */
async function setCounter(id: string, seq: number): Promise<void> {
  const sb = getDb();
  const { error, status } = await sb.rpc("raise_counter", {
    counter_key: id,
    floor_seq: seq,
  });
  if (error) raiseDbError(`setCounter(${id})`, error, status);
}

/** The `counters` row that says a table's seed has been decided. */
function seedMarkerId(table: string): string {
  return `seed:${table}`;
}

/**
 * Whether the bundled shop categories may be written: never in a production
 * build, Vercel previews included (decision D17). A live shop starts from what
 * the operator enters. No products, menu items, orders or panel content are
 * bundled any more; only these five category shells.
 */
function catalogSeedAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

/**
 * Seeds `table` once per database (admin audit CAT-04, CON-01, D17). It used
 * to seed whenever the table was empty, once per server instance, so deleting
 * the last row brought the bundled rows back on the next cold start. Now the
 * first decision is written as a marker (`seed:<table>` in `counters`, and
 * 20261017200100_seed_markers.sql wrote them for every database already in
 * use): with it, an empty table stays empty. `allowed: false` writes the
 * marker without seeding.
 */
async function seedOnce(
  table: string,
  write: () => Promise<void>,
  { allowed = true }: { allowed?: boolean } = {},
): Promise<void> {
  if ((await countRows(table)) > 0) return;
  const sb = getDb();
  const marker = seedMarkerId(table);
  const decided = one<{ id: string }>(
    await sb
      .from(TABLES.counters)
      .select("id")
      .eq("id", marker)
      .maybeSingle(),
    `seedOnce.marker(${table})`,
  );
  if (decided) return;
  if (allowed) await write();
  check(
    await sb
      .from(TABLES.counters)
      .upsert(
        { id: marker, seq: 1 },
        { onConflict: "id", ignoreDuplicates: true },
      ),
    `seedOnce.mark(${table})`,
  );
}

// ─── ID + slug helpers ────────────────────────────────────────────────────

function slugifyId(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

const TR_DIACRITICS: Record<string, string> = {
  ç: "c",
  Ç: "c",
  ğ: "g",
  Ğ: "g",
  ı: "i",
  I: "i",
  i̇: "i",
  İ: "i",
  ö: "o",
  Ö: "o",
  ş: "s",
  Ş: "s",
  ü: "u",
  Ü: "u",
};

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[çÇğĞıIİöÖşŞüÜ]/g, (c) => TR_DIACRITICS[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

// ─── Seed (bir veritabanına bir kez - seedOnce) ────────────────────────────

function defaultWeeklyHours(): WeeklyHours {
  // Every day 09:00-01:00. The close time is EARLIER than the open time
  // because 01:00 belongs to the following morning - schema.org expresses that
  // by simply letting `closes` be the smaller value, and openingHoursLd()
  // passes it through untouched. (Its "24:00" → "23:59" mapping exists for the
  // old 10:00-24:00 schedule and no longer applies to any day here.)
  const everyDay = { open: "09:00", close: "01:00", closed: false };
  return {
    mon: { ...everyDay },
    tue: { ...everyDay },
    wed: { ...everyDay },
    thu: { ...everyDay },
    fri: { ...everyDay },
    sat: { ...everyDay },
    sun: { ...everyDay },
  };
}

function defaultSettings(): AdminSettings {
  return {
    name: "L'Affogato",
    tagline: "Drink it. Eat the cup.",
    phone: "+90 536 429 09 19",
    email: "info@laffogato.net",
    address:
      "Postane Mah. 29 Ekim Cad. No: 28 (Menemenci Cumhur’un yanı), 34940 Tuzla / İstanbul",
    openingHours: "Pzt-Pş 10:00-23:00 · Cu-Ct 10:00-24:00 · Pz 10:00-23:00",
    isShopOpen: true,
    heroImageUrl: "",
    weeklyHours: defaultWeeklyHours(),
    taxRates: { ...LEGAL_TAX_RATES },
    // 20261018210200_menu_prices_effective_date.sql gives the column the
    // same default: not entered until the operator says the day.
    menuPricesEffectiveDate: "",
    // 20261022120000_menu_prices_changed_at.sql: none recorded yet.
    menuPricesChangedAt: "",
    shippingFlatMinor: 4900,
    shippingFreeThresholdMinor: 50000,
    // Empty = the home page's keyword title (app/page.tsx HOME_TITLE). A
    // non-empty default here meant that title was never used.
    seoTitle: "",
    seoOgImageUrl: "",
    seoIndexable: true,
    notificationEmail: "",
    orderNotifyEnabled: true,
    orderNotifyRoles: ["owner", "manager", "cashier"],
    orderNotifyEmails: "",
    orderNotifyBranches: {},
    branchHours: {},
    menuInvite: MENU_INVITE_DEFAULT,
    emailFromName: "L'Affogato",
    emailFromAddress: "",
    emailReplyTo: "",
    courierFeeMinor: 5500,
    // 20261017173100_pickup_ready_minutes.sql gives the column the same
    // default: the 15 the home page's card always said.
    pickupReadyMinutes: 15,
    // ₺1.000 an hour (operator, 26 Eyl 2026); the live row is set by
    // 20260926090000_karaoke_price_and_notify.sql.
    karaokeHourlyMinor: 100000,
    karaokeCapacity: 8,
    // Empty: alerts go to the contact address, the company's own mailbox in
    // Türkiye. Never a personal inbox abroad (KVKK m.9; the Gmail address the
    // 26 Eyl migration wrote is cleared by 20261019160000).
    karaokeNotifyEmail: "",
    // 20261016063311_karaoke_prepay.sql gives the column the same default.
    karaokePrepay: true,
    // 20261018130000_karaoke_cancel_policy.sql gives the columns the same
    // defaults: the rule before the panel had one.
    karaokeFreeCancelHours: 2,
    karaokeLateRefundPercent: 0,
    karaokeCancelPolicyAt: "",
    // A fresh copy: the constant is frozen and callers may edit sections.
    mobileApp: normalizeMobileAppConfig(DEFAULT_MOBILE_APP_CONFIG),
  };
}

const ensureSeed = memoizeUntilRejected(async (): Promise<void> => {
  {
    const sb = getDb();

    const catalog = { allowed: catalogSeedAllowed() };

    await seedOnce(TABLES.categories, async () => {
      const seededCats: AdminCategory[] = [
        {
          id: slugifyId("cat", 1),
          slug: "beans",
          label: "Çekirdek",
          icon: "◉",
          sortOrder: 0,
        },
        {
          id: slugifyId("cat", 2),
          slug: "gift",
          label: "Hediye",
          icon: "◈",
          sortOrder: 1,
        },
        {
          id: slugifyId("cat", 3),
          slug: "gear",
          label: "Ekipman",
          icon: "◇",
          sortOrder: 2,
        },
        {
          id: slugifyId("cat", 4),
          slug: "merch",
          label: "Giyim",
          icon: "◐",
          sortOrder: 3,
        },
        {
          id: slugifyId("cat", 5),
          slug: "pantry",
          label: "Kiler",
          icon: "◇",
          sortOrder: 4,
        },
      ];
      check(
        await sb
          .from(TABLES.categories)
          .upsert(seededCats, { onConflict: "id", ignoreDuplicates: true }),
        "seed.categories",
      );
      await setCounter("cat", seededCats.length);
    }, catalog);

    // The one settings row is not a seed that can be emptied: every page
    // needs it, so it is written whenever it is missing.
    if ((await countRows(TABLES.settings)) === 0) {
      check(
        await sb
          .from(TABLES.settings)
          .upsert(
            { id: "main", ...defaultSettings() },
            { onConflict: "id", ignoreDuplicates: true },
          ),
        "seed.settings",
      );
    }
  }
});

// ─── Products ─────────────────────────────────────────────────────────────

export async function listProducts(): Promise<AdminProduct[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<AdminProduct>(
    await sb
      .from(TABLES.products)
      .select("*")
      .order("updatedAt", { ascending: false }),
    "listProducts",
  );
}

export async function getProduct(id: string): Promise<AdminProduct | null> {
  await ensureSeed();
  const sb = getDb();
  return one<AdminProduct>(
    await sb.from(TABLES.products).select("*").eq("id", id).maybeSingle(),
    "getProduct",
  );
}

/**
 * The columns the panel's product lists read (Ürünler, Kategoriler, Stok):
 * no photos, no description, no cost, no SEO. A stored upload is a data URL
 * of up to 2 MB, eight per product, and the lists handed every one of them
 * to a client component, so a phone loaded megabytes per visit, and the Stok
 * page gave Personel the cost of every product (admin audit CAT-07, CAT-08).
 */
export type ProductPanelView = Pick<
  AdminProduct,
  | "id"
  | "name"
  | "slug"
  | "sku"
  | "tag"
  | "cat"
  | "priceMinor"
  | "compareAtPriceMinor"
  | "discountStartsAt"
  | "discountEndsAt"
  | "stock"
  | "lowStockThreshold"
  | "featured"
  | "isNew"
  | "isActive"
  | "variants"
  | "updatedAt"
>;

export async function listProductsForPanel(): Promise<ProductPanelView[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<ProductPanelView>(
    await sb
      .from(TABLES.products)
      .select(
        "id, name, slug, sku, tag, cat, priceMinor, compareAtPriceMinor, discountStartsAt, discountEndsAt, stock, lowStockThreshold, featured, isNew, isActive, variants, updatedAt",
      )
      .order("updatedAt", { ascending: false }),
    "listProductsForPanel",
  );
}

/**
 * Each listed product's first photo as a served URL (`/gorsel/urun/<id>/0`
 * with its content stamp, or the pasted https:// address), keyed by id; a
 * product without a photo is left out. For one page of a list, so only
 * those rows' photos are read.
 */
export async function listProductThumbs(
  ids: readonly string[],
): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const sb = getDb();
  const found = rows<{ id: string; images: string[] | null }>(
    await sb.from(TABLES.products).select("id, images").in("id", ids),
    "listProductThumbs",
  );
  const out: Record<string, string> = {};
  for (const p of found) {
    const first = Array.isArray(p.images) ? p.images[0] : undefined;
    if (first) {
      out[p.id] = servedImage(
        first,
        productImagePath(p.id, 0, imageVersion(first)),
      );
    }
  }
  return out;
}

/**
 * What the product wizard saves. The scene columns are part of it: the save
 * action computes them from the first photo and the form's "Sahne" and "Kap
 * biçimi" fields (`src/lib/backdrop/scene.ts`), and `updateProduct` writes
 * them over the stored ones like every other field.
 */
export interface ProductInput extends BackdropColumns, ProductFoodLabel {
  name: string;
  slug: string;
  sku: string;
  tag: string;
  priceMinor: number;
  compareAtPriceMinor: number;
  /**
   * The discount's Istanbul days ("YYYY-MM-DD") as the form posts them, or
   * null. The store turns them into `discountStartsAt` / `discountEndsAt`
   * once the price history has allowed the compare-at price.
   */
  discountStartsOn?: string | null;
  discountEndsOn?: string | null;
  costMinor: number;
  desc: string;
  cat: ShopCategoryId;
  img: string;
  images: string[];
  tags: string[];
  brand: string;
  notes: string[];
  stock: number;
  lowStockThreshold: number;
  weightGrams: number;
  /** Own KDV rate, or null for the category default. Absent keeps the stored one. */
  taxRatePct?: number | null;
  featured: boolean;
  isNew: boolean;
  isActive: boolean;
  seoTitle: string;
  seoDescription: string;
  variants: ProductVariantInput[];
  /**
   * The product's stock when the form was opened (admin audit CAT-03). An
   * edit moves the stock by `stock - stockAtOpen`, never to `stock`: an
   * order taken while the form was open keeps its decrement. Absent or null
   * (a new product, a form from before this field) leaves the stock alone.
   * Read only for a product without variants; with variants the total
   * follows them.
   */
  stockAtOpen?: number | null;
  /**
   * The opened form's own token (admin audit CAT-03). The same form saved
   * again, after an answer that never arrived, does not move the stock
   * twice: the save takes off what this token already applied
   * (`product_form_saves`). Absent or null: every save is a change of its
   * own, as for a form from before this field.
   */
  saveToken?: string | null;
  /**
   * Sets the total of a product with variants to the stock of its active
   * variants (admin audit CAT-14). The total moves by deltas, so a unit sold
   * without a variant and then corrected on a variant on Stok takes it down
   * twice; the operator who counted the shelf ticks this in the form, the
   * only way to set it.
   */
  stockFromVariants?: boolean;
}

/** A variant as the product form posts it: the stored shape plus its snapshot. */
export interface ProductVariantInput extends AdminProductVariant {
  /** This variant's stock when the form was opened; null for a new row. */
  stockAtOpen?: number | null;
}

/**
 * Why a product save was refused after its other fields were written: a
 * stock change typed in the form would take a count below zero (orders were
 * taken while it was open), or a variant would sell under 1 kuruş. Price,
 * variants and stock are then unchanged. `stockNow` is what is stored now,
 * less what this form's earlier saves moved, so the form can measure the
 * next change from it.
 */
export interface ProductStockRefusal {
  refusal: {
    field: "stock" | "variants";
    message: string;
    stockNow: { stock: number; variants: Record<string, number> };
  };
}

/** The stock of each variant in a stored list, by id. */
function variantStockMap(list: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!Array.isArray(list)) return out;
  for (const v of list as Array<Partial<AdminProductVariant>>) {
    if (typeof v?.id === "string") out[v.id] = Number(v.stock) || 0;
  }
  return out;
}

/** The stored variant shape, without the form's snapshot. */
function storedVariant(v: ProductVariantInput): AdminProductVariant {
  return {
    id: v.id,
    name: v.name,
    priceDeltaMinor: v.priceDeltaMinor,
    stock: v.stock,
    sku: v.sku,
    isActive: v.isActive,
  };
}

async function uniqueSlug(
  candidate: string,
  ignoreId?: string,
): Promise<string> {
  const base = candidate || "urun";
  let attempt = base;
  let n = 1;
  const sb = getDb();
  // 20 deneme yeter - gerçekçi tekrar sayısı çok düşük.
  for (let i = 0; i < 20; i += 1) {
    let q = sb.from(TABLES.products).select("id").eq("slug", attempt);
    if (ignoreId) q = q.neq("id", ignoreId);
    const found = rows<{ id: string }>(await q.limit(1), "uniqueSlug");
    if (found.length === 0) return attempt;
    n += 1;
    attempt = `${base}-${n}`;
  }
  return attempt;
}

export async function createProduct(
  input: ProductInput,
): Promise<AdminProduct> {
  await ensureSeed();
  const sb = getDb();
  const seq = await nextSeq("prd");
  const id = slugifyId("prd", seq);
  const slug = await uniqueSlug(
    input.slug || slugify(input.name) || `urun-${seq}`,
  );
  const sku = input.sku || deriveSku(input.name, seq);
  const {
    stockAtOpen: _snapshot,
    saveToken: _token,
    stockFromVariants: _reset,
    discountStartsOn: _start,
    discountEndsOn: _end,
    ...fields
  } = input;
  const variants = fields.variants.map(storedVariant);
  const product: AdminProduct = {
    ...NO_BACKDROP,
    ...fields,
    ...foodLabelOf(fields),
    allergens:
      fields.allergens === undefined
        ? null
        : normalizeMenuAllergens(fields.allergens),
    // A new product has no price history, so no price before a discount
    // can be shown for it (Ticari Reklam Yön. m.14/3): the action refuses
    // a compare-at price first, and the row never carries one.
    compareAtPriceMinor: 0,
    discountStartsAt: null,
    discountEndsAt: null,
    id,
    slug,
    sku,
    variants,
    // With variants the total is theirs (admin audit CAT-14): a total left
    // at 0 beside stocked variants read "Stoksuz" and failed at the claim.
    stock: variants.length > 0 ? variantStockTotal(variants) : fields.stock,
    updatedAt: new Date().toISOString(),
  };
  check(await sb.from(TABLES.products).insert(product), "createProduct");
  return product;
}

/** What this form's earlier saves moved, as save_product_variants keeps it. */
interface FormSaveApplied {
  stock?: number;
  variants?: Record<string, number>;
}

/** What save_product_variants answers (see its migration). */
type SaveVariantsAnswer =
  | { error: "product" }
  | {
      error: "floor";
      variant: string;
      stock?: number;
      variants?: unknown;
      applied?: FormSaveApplied;
    }
  | {
      error: "negative";
      variant?: string;
      variantId?: string;
      stock: number;
      variants: unknown;
      applied?: FormSaveApplied;
    }
  | {
      error?: undefined;
      stockBefore: number;
      stockAfter: number;
      variants: AdminProductVariant[];
      moves: number;
    };

/** The note on the stock moves a product form save writes. */
export const PRODUCT_FORM_STOCK_NOTE = "Ürün formu";

/**
 * The counts a refused form measures its next change from: the stored ones
 * less what the same form's earlier saves already moved. A form whose
 * answer was lost moved the stock once; measured from the stored count, its
 * next save would move it again.
 */
function formStockBasis(
  stored: { stock: number; variants: unknown },
  applied: FormSaveApplied | undefined,
): { stock: number; variants: Record<string, number> } {
  const moved = applied?.variants ?? {};
  const variants = variantStockMap(stored.variants);
  let stock = (Number(stored.stock) || 0) - (Number(applied?.stock) || 0);
  if (Array.isArray(stored.variants)) {
    for (const v of stored.variants as Array<Partial<AdminProductVariant>>) {
      if (typeof v?.id !== "string") continue;
      const by = Number(moved[v.id]) || 0;
      variants[v.id] -= by;
      // The total moved with an active variant.
      if (v.isActive === true) stock -= by;
    }
  }
  return { stock, variants };
}

/**
 * Why a product save was refused before anything was written: the
 * compare-at price or its days (src/lib/shop/discount.ts). Answered under
 * `field`.
 */
export interface ProductDiscountRefusal {
  discountRefusal: { field: string; message: string };
}

/** The product's online price history, oldest first (Ticari Reklam Yön. m.14/3, m.14/5). */
export async function listProductPriceHistory(
  productId: string,
): Promise<PricePoint[]> {
  const sb = getDb();
  return rows<PricePoint>(
    await sb
      .from(TABLES.productPriceHistory)
      .select("priceMinor, startedAt")
      .eq("productId", productId)
      .order("startedAt", { ascending: true }),
    "listProductPriceHistory",
  );
}

export async function updateProduct(
  id: string,
  input: ProductInput,
  { actor = "system" }: { actor?: string } = {},
): Promise<
  AdminProduct | ProductStockRefusal | ProductDiscountRefusal | null
> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getProduct(id);
  if (!existing) return null;
  // The compare-at price is checked before anything is written: it must be
  // the lowest online price of the ten days before its start, so the
  // history decides, and a refusal leaves the whole row as stored. An
  // ended discount the form sends back unchanged is cleared, not refused.
  const now = new Date();
  const posted = withoutEndedDiscount(
    {
      compareAtPriceMinor: input.compareAtPriceMinor,
      startDay: input.discountStartsOn ?? null,
      endDay: input.discountEndsOn ?? null,
    },
    existing,
    now,
  );
  const discount = discountRefusal({
    priceMinor: input.priceMinor,
    ...posted,
    hasPricedVariants: input.variants.some(
      (v) => v.isActive && v.priceDeltaMinor !== 0,
    ),
    history:
      posted.compareAtPriceMinor > 0 ? await listProductPriceHistory(id) : [],
    stored: existing,
    now,
  });
  if (discount) return { discountRefusal: discount };
  // The discount was checked against this save's price, so it is written
  // with the price, after it: a save whose price and stock are refused
  // below (orders came in) keeps the stored discount, never a compare-at
  // price and a start day beside a price they were not checked against.
  // Ending one is written at once: dropping a badge misleads no one.
  const discountColumns = {
    compareAtPriceMinor: posted.compareAtPriceMinor,
    ...discountInstants(
      posted.compareAtPriceMinor,
      posted.startDay,
      posted.endDay,
    ),
  };
  const discountLater = posted.compareAtPriceMinor > 0;
  const slug = await uniqueSlug(
    input.slug || slugify(input.name) || existing.slug,
    id,
  );
  const {
    stock: _stock,
    variants: _variants,
    priceMinor: _price,
    stockAtOpen,
    saveToken,
    stockFromVariants,
    discountStartsOn: _start,
    discountEndsOn: _end,
    compareAtPriceMinor: _compare,
    ...rest
  } = input;
  const fields = {
    ...rest,
    ...(discountLater ? {} : discountColumns),
    // Only the label fields the form sent: an absent one keeps the stored
    // text, like `taxRatePct` below.
    ...Object.fromEntries(
      Object.entries(foodLabelOf(input)).filter(
        ([key]) => (input as unknown as Record<string, unknown>)[key] !== undefined,
      ),
    ),
    ...(input.allergens === undefined
      ? {}
      : { allergens: normalizeMenuAllergens(input.allergens) }),
    slug,
    // An empty field keeps the stored code; a product that never had one
    // gets the one its name and id imply (the wizard no longer prefills it).
    sku:
      input.sku ||
      existing.sku ||
      deriveSku(input.name, Number(id.replace(/\D/g, "")) || 0),
    updatedAt: new Date().toISOString(),
  };
  // Everything but price, variants and stock first. Those three are written
  // together below, under the row lock, and only as changes since the form
  // was opened (admin audit CAT-03): the form used to write the stock it had
  // read when it opened over every order taken since. A save of the same
  // form sent again (its answer lost after the write) moves the stock once:
  // the form's token tells the SQL what it already applied. An absent key
  // (taxRatePct) keeps the stored value.
  const patch = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  );
  const written = rows<{ id: string }>(
    await sb.from(TABLES.products).update(patch).eq("id", id).select("id"),
    "updateProduct",
  );
  if (written.length === 0) return null;

  const variants = input.variants.map((v) => ({
    id: v.id,
    name: v.name,
    priceDeltaMinor: v.priceDeltaMinor,
    sku: v.sku,
    isActive: v.isActive,
    // A stored variant moves by what was typed since the form opened; one
    // without a snapshot (a new row, an old form) keeps the stored count.
    stockDelta:
      typeof v.stockAtOpen === "number" ? v.stock - v.stockAtOpen : 0,
    initialStock: v.stock,
  }));
  const stockDelta =
    variants.length === 0 && typeof stockAtOpen === "number"
      ? input.stock - stockAtOpen
      : 0;
  const res = await sb.rpc("save_product_variants", {
    p_product_id: id,
    p_price_minor: input.priceMinor,
    p_variants: variants,
    p_stock_delta: stockDelta,
    p_note: PRODUCT_FORM_STOCK_NOTE,
    p_actor: actor,
    p_now: fields.updatedAt,
    p_save_token: saveToken ?? null,
    p_total_from_variants: stockFromVariants === true,
  });
  if (res.error) raiseDbError("updateProduct.stock", res.error, res.status);
  const answer = res.data as SaveVariantsAnswer;
  if (answer.error === "product") return null;
  if (answer.error === "floor") {
    // productFormSchema refuses this first (variantFloorError); the SQL
    // check holds the floor for any other caller.
    return {
      refusal: {
        field: "variants",
        message: `"${answer.variant}" varyantının fiyatı (satış fiyatı + fark) en az 0,01 TL olmalı.`,
        stockNow: formStockBasis(
          answer.stock === undefined
            ? existing
            : { stock: answer.stock, variants: answer.variants },
          answer.applied,
        ),
      },
    };
  }
  if (answer.error === "negative") {
    // The message names the count as it stands; the form gets the basis.
    const stored = {
      stock: Number(answer.stock) || 0,
      variants: variantStockMap(answer.variants),
    };
    const stockNow = formStockBasis(answer, answer.applied);
    const name = answer.variant;
    const now =
      name && answer.variantId !== undefined
        ? (stored.variants[answer.variantId] ?? 0)
        : stored.stock;
    return {
      refusal: {
        field: name ? "variants" : "stock",
        message: name
          ? `"${name}" stoğu bu arada değişti, şu an ${now} adet. Adedi kontrol edip yeniden kaydet.`
          : `Bu arada satış oldu, stok şu an ${now} adet. Adedi kontrol edip yeniden kaydet.`,
        stockNow,
      },
    };
  }
  if (discountLater) {
    const kept = rows<{ id: string }>(
      await sb
        .from(TABLES.products)
        .update(discountColumns)
        .eq("id", id)
        .select("id"),
      "updateProduct.discount",
    );
    if (kept.length === 0) return null;
  }
  return {
    ...existing,
    ...(patch as Partial<AdminProduct>),
    ...discountColumns,
    priceMinor: input.priceMinor,
    stock: answer.stockAfter,
    variants: answer.variants,
  };
}

/** Id, name and SKU of the given products: what an audit row names. */
export async function listProductLabels(
  ids: readonly string[],
): Promise<Array<{ id: string; name: string; sku: string }>> {
  if (ids.length === 0) return [];
  await ensureSeed();
  const sb = getDb();
  return rows<{ id: string; name: string; sku: string }>(
    await sb.from(TABLES.products).select("id, name, sku").in("id", ids),
    "listProductLabels",
  );
}

/**
 * The columns the CSV import reads and may change, for every product: no
 * photos (a stored upload is a data URL of up to 2 MB), no SEO, no cost.
 * Variants come along because a new price must keep every variant at 1
 * kuruş or more; tags because an allergen cell keeps the `nuts` tag (the
 * app's nut warning) in step with tree nuts; the food label because a cell
 * is compared with it.
 */
export type ProductImportView = ProductFoodLabel &
  Partial<Pick<AdminProduct, "tags">> &
  Pick<
    AdminProduct,
    | "id"
    | "name"
    | "slug"
    | "sku"
    | "tag"
    | "desc"
    | "cat"
    | "img"
    | "priceMinor"
    | "compareAtPriceMinor"
    | "stock"
    | "taxRatePct"
    | "isActive"
    | "brand"
    | "weightGrams"
    | "variants"
  >;

export async function listProductsForImport(): Promise<ProductImportView[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<ProductImportView>(
    await sb
      .from(TABLES.products)
      .select(
        `id, name, slug, sku, tag, desc, cat, img, priceMinor, compareAtPriceMinor, stock, taxRatePct, isActive, brand, weightGrams, variants, tags, allergens, ${FOOD_LABEL_KEYS.join(", ")}`,
      )
      .order("id", { ascending: true }),
    "listProductsForImport",
  );
}

/** The fields the CSV import writes on an existing product. Never `stock`. */
export type ProductImportPatch = Partial<
  Pick<
    AdminProduct,
    | "name"
    | "tag"
    | "desc"
    | "cat"
    | "priceMinor"
    | "compareAtPriceMinor"
    | "taxRatePct"
    | "isActive"
    | "brand"
    | "weightGrams"
    | "discountStartsAt"
    | "discountEndsAt"
    | "tags"
  >
> &
  ProductFoodLabel &
  Partial<BackdropColumns>;

/**
 * Writes only the given columns of one product, or answers null when the
 * row is gone. Stock is not among them on purpose: the import moves stock
 * by a delta through `adjustStock`, which records a stock move, so an order
 * taken in the meantime is not overwritten.
 */
export async function patchProductFromImport(
  id: string,
  patch: ProductImportPatch,
): Promise<{ id: string } | null> {
  await ensureSeed();
  const sb = getDb();
  const { stock: _ignored, ...safe } = patch as ProductImportPatch & {
    stock?: unknown;
  };
  const updated = rows<{ id: string }>(
    await sb
      .from(TABLES.products)
      .update({ ...safe, updatedAt: new Date().toISOString() })
      .eq("id", id)
      .select("id"),
    "patchProductFromImport",
  );
  return updated[0] ?? null;
}

export async function deleteProduct(id: string): Promise<boolean> {
  await ensureSeed();
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.products).delete().eq("id", id).select("id"),
    "deleteProduct",
  );
  return deleted.length > 0;
}

export type BulkProductOp =
  | { kind: "delete" }
  | { kind: "activate" }
  | { kind: "deactivate" }
  | { kind: "set_category"; cat: ShopCategoryId };

export interface BulkResult {
  updated: number;
}

export async function bulkUpdateProducts(
  ids: string[],
  op: BulkProductOp,
): Promise<BulkResult> {
  if (ids.length === 0) return { updated: 0 };
  await ensureSeed();
  const sb = getDb();
  const now = new Date().toISOString();

  if (op.kind === "delete") {
    const res = rows<{ id: string }>(
      await sb.from(TABLES.products).delete().in("id", ids).select("id"),
      "bulkUpdateProducts.delete",
    );
    return { updated: res.length };
  }

  if (op.kind === "activate") {
    const res = rows<{ id: string }>(
      await sb
        .from(TABLES.products)
        .update({ isActive: true, updatedAt: now })
        .in("id", ids)
        .eq("isActive", false)
        .select("id"),
      "bulkUpdateProducts.activate",
    );
    return { updated: res.length };
  }

  if (op.kind === "deactivate") {
    const res = rows<{ id: string }>(
      await sb
        .from(TABLES.products)
        .update({ isActive: false, updatedAt: now })
        .in("id", ids)
        .eq("isActive", true)
        .select("id"),
      "bulkUpdateProducts.deactivate",
    );
    return { updated: res.length };
  }

  // set_category
  const res = rows<{ id: string }>(
    await sb
      .from(TABLES.products)
      .update({ cat: op.cat, updatedAt: now })
      .in("id", ids)
      .neq("cat", op.cat)
      .select("id"),
    "bulkUpdateProducts.set_category",
  );
  return { updated: res.length };
}

// ─── Stock movements ──────────────────────────────────────────────────────

export type StockMoveReason =
  | "order_placed"
  | "order_cancelled"
  | "manual_adjust"
  | "refund_restock"
  | "seed";

export interface AdminStockMove {
  id: string;
  productId: string;
  productName: string;
  /** Negative for outgoing (sale), positive for incoming (restock/manual). */
  delta: number;
  /** Stock level AFTER this move was applied. */
  stockAfter: number;
  reason: StockMoveReason;
  note: string;
  /** Linked order id (for order_placed / refund_restock). */
  orderId?: string;
  /** Admin email or "system" / "customer". */
  actor: string;
  createdAt: string;
}

async function recordStockMove(
  input: Omit<AdminStockMove, "id" | "createdAt">,
): Promise<AdminStockMove> {
  const sb = getDb();
  const seq = await nextSeq("mov");
  const move: AdminStockMove = {
    id: `mov-${String(seq).padStart(6, "0")}`,
    createdAt: new Date().toISOString(),
    ...input,
  };
  check(await sb.from(TABLES.stockMoves).insert(move), "recordStockMove");
  return move;
}

/**
 * Which stock moves a ledger view holds. `fromIso` / `beforeIso` are UTC
 * instants (an Istanbul day's start, `istanbulDayStartIso`): `createdAt` is
 * stored as UTC ISO text, so comparing strings is chronological.
 */
export interface StockMoveFilter {
  productId?: string;
  reason?: StockMoveReason;
  fromIso?: string;
  beforeIso?: string;
}

function filterStockMoves<
  Q extends {
    eq(column: string, value: unknown): Q;
    gte(column: string, value: unknown): Q;
    lt(column: string, value: unknown): Q;
  },
>(q: Q, filter: StockMoveFilter | undefined): Q {
  let out = q;
  if (filter?.productId) out = out.eq("productId", filter.productId);
  if (filter?.reason) out = out.eq("reason", filter.reason);
  if (filter?.fromIso) out = out.gte("createdAt", filter.fromIso);
  if (filter?.beforeIso) out = out.lt("createdAt", filter.beforeIso);
  return out;
}

/**
 * Newest first. `limit` (default 500) and `offset` page through the whole
 * ledger: the Stok page used to stop at the newest 500 moves without saying
 * so (admin audit CAT-16).
 */
export async function listStockMoves(
  filter?: StockMoveFilter & { limit?: number; offset?: number },
): Promise<AdminStockMove[]> {
  await ensureSeed();
  const sb = getDb();
  let q = filterStockMoves(sb.from(TABLES.stockMoves).select("*"), filter)
    .order("createdAt", { ascending: false })
    .order("id", { ascending: false })
    .limit(filter?.limit ?? 500);
  if (filter?.offset) q = q.offset(filter.offset);
  return rows<AdminStockMove>(await q, "listStockMoves");
}

/** How many moves the same filter holds, for the ledger's count and pages. */
export async function countStockMoves(
  filter?: StockMoveFilter,
): Promise<number> {
  await ensureSeed();
  const sb = getDb();
  const { count, error, status } = await filterStockMoves(
    sb.from(TABLES.stockMoves).select("*", { count: "exact", head: true }),
    filter,
  );
  if (error) raiseDbError("countStockMoves", error, status);
  return count ?? 0;
}

export interface AdjustStockInput {
  productId: string;
  delta: number;
  note: string;
  actor: string;
}

export type AdjustStockResult =
  | { ok: true; move: AdminStockMove; product: AdminProduct }
  | { ok: false; error: string };

export async function adjustStock(
  input: AdjustStockInput,
): Promise<AdjustStockResult> {
  await ensureSeed();
  const sb = getDb();
  if (!Number.isFinite(input.delta) || input.delta === 0) {
    return { ok: false, error: "Geçerli bir değer gir (0 olamaz)." };
  }
  const product = await getProduct(input.productId);
  if (!product) return { ok: false, error: "Ürün bulunamadı." };

  // Applied inside the database, not read-modify-written here. Two adjustments
  // in flight - or one racing a customer's order, which decrements under a row
  // lock - used to lose a write, and the lost one was always the smaller
  // change, so the count drifted upward. Upward is the direction that oversells.
  const updatedAt = new Date().toISOString();
  const { data, error } = await sb.rpc("adjust_product_stock", {
    p_product_id: input.productId,
    p_delta: input.delta,
    p_now: updatedAt,
  });
  if (error) return { ok: false, error: error.message };
  const next = typeof data === "number" ? data : Number(data);
  if (next === -1) return { ok: false, error: "Ürün bulunamadı." };
  // A product with variants: its total follows them (admin audit CAT-14).
  if (next === -3) return { ok: false, error: VARIANT_PRODUCT_STOCK_ERROR };
  if (next === -2) {
    // Re-read so the message names the stock as it actually stands now.
    const fresh = await getProduct(input.productId);
    return {
      ok: false,
      error: `Stok eksiye düşemez (mevcut: ${fresh?.stock ?? product.stock}).`,
    };
  }

  const move = await recordStockMove({
    productId: product.id,
    productName: product.name,
    delta: input.delta,
    stockAfter: next,
    reason: "manual_adjust",
    note: input.note.trim().slice(0, 500),
    actor: input.actor,
  });
  return {
    ok: true,
    move,
    product: { ...product, stock: next, updatedAt },
  };
}

/** Why a product with variants is not adjusted as a whole. */
export const VARIANT_PRODUCT_STOCK_ERROR =
  "Bu ürünün varyantları var: listeden varyantı seç.";

export interface AdjustVariantStockInput extends AdjustStockInput {
  variantId: string;
}

export type AdjustVariantStockResult =
  | {
      ok: true;
      /** "Ürün · Varyant", as the stock move and the order line name it. */
      label: string;
      /** The variant's stock after the change. */
      variantStock: number;
      /** The product's total after the change. */
      stock: number;
    }
  | { ok: false; error: string };

/**
 * The Stok screen's correction of one variant (admin audit CAT-14, D16).
 * `adjust_variant_stock` moves the variant and, when it is active, the
 * product's total by the same delta, and writes the stock move, all under
 * the row lock the order claim takes.
 */
export async function adjustVariantStock(
  input: AdjustVariantStockInput,
): Promise<AdjustVariantStockResult> {
  await ensureSeed();
  if (!Number.isInteger(input.delta) || input.delta === 0) {
    return { ok: false, error: "Geçerli bir değer gir (0 olamaz)." };
  }
  const sb = getDb();
  const { data, error, status } = await sb.rpc("adjust_variant_stock", {
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_delta: input.delta,
    p_note: input.note.trim().slice(0, 500),
    p_actor: input.actor,
    p_now: new Date().toISOString(),
  });
  if (error) raiseDbError("adjustVariantStock", error, status);
  const answer = (data ?? {}) as {
    error?: "product" | "variant" | "negative";
    variantStock?: number;
    stock?: number;
    productName?: string;
    variantName?: string;
  };
  if (answer.error === "product") {
    return { ok: false, error: "Ürün bulunamadı." };
  }
  if (answer.error === "variant") {
    return { ok: false, error: "Varyant bulunamadı; sayfayı yenile." };
  }
  if (answer.error === "negative") {
    return {
      ok: false,
      error: `Stok eksiye düşemez (mevcut: ${Number(answer.variantStock) || 0}).`,
    };
  }
  return {
    ok: true,
    label: `${answer.productName ?? ""} · ${answer.variantName ?? ""}`,
    variantStock: Number(answer.variantStock) || 0,
    stock: Number(answer.stock) || 0,
  };
}

// ─── Categories ───────────────────────────────────────────────────────────

export async function listCategories(): Promise<AdminCategory[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<AdminCategory>(
    await sb
      .from(TABLES.categories)
      .select("*")
      .order("sortOrder", { ascending: true }),
    "listCategories",
  );
}

export async function getCategory(id: string): Promise<AdminCategory | null> {
  await ensureSeed();
  const sb = getDb();
  return one<AdminCategory>(
    await sb.from(TABLES.categories).select("*").eq("id", id).maybeSingle(),
    "getCategory",
  );
}

export interface CategoryInput {
  slug: ShopCategoryId;
  label: string;
  icon: string;
  sortOrder: number;
}

export async function createCategory(
  input: CategoryInput,
): Promise<AdminCategory> {
  await ensureSeed();
  const sb = getDb();
  const seq = await nextSeq("cat");
  const c: AdminCategory = { id: slugifyId("cat", seq), ...input };
  check(await sb.from(TABLES.categories).insert(c), "createCategory");
  return c;
}

export async function updateCategory(
  id: string,
  input: CategoryInput,
): Promise<AdminCategory | null> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getCategory(id);
  if (!existing) return null;
  const next: AdminCategory = { ...existing, ...input };
  check(
    await sb.from(TABLES.categories).update(next).eq("id", id),
    "updateCategory",
  );
  return next;
}

export async function deleteCategory(id: string): Promise<boolean> {
  await ensureSeed();
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.categories).delete().eq("id", id).select("id"),
    "deleteCategory",
  );
  return deleted.length > 0;
}

/**
 * Puts a just-deleted category back, id and all. For the panel's delete when
 * its after-check finds products left without a category (a twin deleted in
 * the same moment, or products moved in after the first check).
 */
export async function restoreCategory(category: AdminCategory): Promise<void> {
  const sb = getDb();
  check(
    await sb.from(TABLES.categories).insert({
      id: category.id,
      slug: category.slug,
      label: category.label,
      icon: category.icon,
      sortOrder: category.sortOrder,
    }),
    "restoreCategory",
  );
}

// ─── Orders ───────────────────────────────────────────────────────────────

/**
 * How many orders are still open: the sidebar badge, the same number the
 * "Açık" tab shows (`OPEN_ORDER_STATUSES`, lib/admin/order-filters.ts).
 *
 * A `head: true` count, not `listOrders().filter(...)`: the sidebar asks for
 * this every minute on every admin page, and paging every order row through
 * Node to length-check an array is the difference between a badge and a
 * second load on the pool.
 */
export async function countOpenOrders(): Promise<number> {
  const sb = getDb();
  const { count, error, status } = await sb
    .from(TABLES.orders)
    .select("*", { count: "exact", head: true })
    .in("status", [...OPEN_ORDER_STATUSES]);
  if (error) raiseDbError("countOpenOrders", error, status);
  return count ?? 0;
}

/**
 * How many orders arrived after the one the screen already knows about.
 *
 * The order list polls this with the highest `orderNo` it has rendered, so a
 * member ordering from the app while the page sits open turns into a visible
 * count without the list reordering itself under the operator's cursor. `0`
 * for a non-finite argument rather than a count of everything: a broken
 * client must not make the panel shout.
 */
export async function countOrdersAfter(
  orderNo: number,
  /** Only these statuses (the "Açık" tab's poll); every order when omitted. */
  statuses?: readonly AdminOrderStatus[],
  /**
   * Only this kind. The list asks for shop orders alone when the panel-wide
   * new-order alert is mounted: that alert already rings for cafe orders.
   */
  kind?: OrderKind,
): Promise<number> {
  if (!Number.isFinite(orderNo)) return 0;
  const sb = getDb();
  let q = sb
    .from(TABLES.orders)
    // `gte(n + 1)`, not `gt(n)`: the builder has no `gt`, and the sequence is
    // an integer so the two are the same predicate.
    .select("*", { count: "exact", head: true })
    .gte("orderNo", Math.trunc(orderNo) + 1);
  if (statuses) q = q.in("status", [...statuses]);
  if (kind) q = q.eq("kind", kind);
  const { count, error, status } = await q;
  if (error) raiseDbError("countOrdersAfter", error, status);
  return count ?? 0;
}

/**
 * The cafe orders the panel's new-order alert may ring for
 * (order-alerts-core.ts `ringsForOrder`, which the route applies again):
 * paid and not moved on, not typed into the panel, paid since `paidSince`
 * (ISO text, so the comparison is chronological). Every open panel asks
 * this every ten seconds, so it reads only the columns the counter card
 * shows - no name, e-mail, phone or address leaves the database - and lets
 * the `status` index find the handful of paid rows.
 */
export async function listOrderAlertRows(
  paidSince: string,
  limit: number,
): Promise<OrderAlertRow[]> {
  const sb = getDb();
  return rows<OrderAlertRow>(
    await sb
      .from(TABLES.orders)
      .select(
        "id, orderNo, status, kind, source, fulfillment, tableCode, tableName, branch, paidAt, totalMinor, items",
      )
      .eq("status", "paid")
      .eq("kind", "cafe")
      .neq("source", "manual")
      .gte("paidAt", paidSince)
      .order("paidAt", { ascending: false })
      .limit(Math.max(1, Math.min(100, Math.trunc(limit)))),
    "listOrderAlertRows",
  );
}

/**
 * The open café orders the köşk panel's bar screen shows
 * (src/lib/panel/orders-feed-core.ts `toPanelOrder`, which the route
 * applies to each): paid, being prepared, or a pickup order ready at the
 * counter, not typed into this panel, paid since `paidSince`, not forgotten
 * (`live`, `panelOrdersLiveSince`: a forgotten order must not use up the
 * limit and hide today's), up to `limit` per read. Two reads
 * rather than one with an OR: a table or courier order that left the
 * counter (`shipped`) is done for the bar and must not use up the limit.
 * Only the columns the screen shows, the customer's name for its first
 * word and the order note (`toPanelOrder` sends it for a table or gel-al
 * order only); no e-mail, phone or address leaves the database.
 */
export async function listPanelOpenOrderRows(
  paidSince: string,
  limit: number,
  live: { dueSince: string; readySince: string },
  branch: string = HOME_BRANCH,
): Promise<PanelOrderSourceRow[]> {
  const cap = Math.max(1, Math.min(500, Math.trunc(limit)));
  const columns =
    "id, orderNo, status, kind, source, fulfillment, tableCode, tableName, customerName, scheduledFor, paidAt, shippedAt, deliveryNote, totalMinor, items";
  const sb = getDb();
  const [open, ready] = await Promise.all([
    sb
      .from(TABLES.orders)
      .select(columns)
      .in("status", ["paid", "preparing"])
      .eq("kind", "cafe")
      .neq("source", "manual")
      // The caller's branch only (src/lib/panel/branches.ts).
      .eq("branch", branch)
      .gte("paidAt", paidSince)
      // Due by its planned time, else its payment ("" sorts first).
      .anyOf([
        { column: "scheduledFor", op: "gte", value: live.dueSince },
        { column: "paidAt", op: "gte", value: live.dueSince },
      ])
      .order("paidAt", { ascending: true })
      .limit(cap),
    sb
      .from(TABLES.orders)
      .select(columns)
      .eq("status", "shipped")
      .eq("kind", "cafe")
      .eq("fulfillment", "pickup")
      .neq("source", "manual")
      .eq("branch", branch)
      .gte("paidAt", paidSince)
      .anyOf([
        { column: "shippedAt", op: "gte", value: live.readySince },
        { column: "paidAt", op: "gte", value: live.readySince },
      ])
      .order("paidAt", { ascending: true })
      .limit(cap),
  ]);
  return [
    ...rows<PanelOrderSourceRow>(open, "listPanelOpenOrderRows"),
    ...rows<PanelOrderSourceRow>(ready, "listPanelOpenOrderRows"),
  ];
}

/**
 * Which of `orderIds` were settled at the till (`paidAtTill` in
 * sales-export-core.ts: a succeeded `manual:nakit` or `manual:kart` payment
 * row, the rule the sales export files them under `counter` by), for the
 * bar screen's `paidAtTill`. Reads the ids' succeeded payment rows (the
 * `orderId` index); only ids leave this function.
 */
export async function listPanelTillPaidOrderIds(
  orderIds: readonly string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < orderIds.length; i += 500) {
    const part = rows<{ orderId: string; provider: string; status: string }>(
      await getDb()
        .from(TABLES.paymentTransactions)
        .select("orderId, provider, status")
        .in("orderId", orderIds.slice(i, i + 500))
        .eq("status", "succeeded"),
      "listPanelTillPaidOrderIds",
    );
    for (const p of part) {
      const payment = {
        provider: String(p.provider),
        status: String(p.status),
      };
      if (paidAtTill([payment])) out.add(String(p.orderId));
    }
  }
  return out;
}

/**
 * The café orders of `branch` that left the bar screen with a known
 * outcome lately, for `closed` (orders-feed-core.ts `toPanelClosed`, which
 * the route applies): handed over, completed, cancelled or refunded, not
 * typed into this panel, a table, pickup or courier order, paid since
 * `paidSince` (the screen's own reach, `panelOrdersSince`: an order paid
 * earlier was never on it), and paid, handed over, completed or cancelled
 * since `leftSince` (`panelClosedSince`). The most recently paid first, up
 * to `limit`. The id, status and channel only: no customer, line or amount
 * leaves the database. One read on `orders_branch_kind_paid_idx`.
 */
export async function listPanelClosedOrderRows(
  paidSince: string,
  leftSince: string,
  limit: number,
  branch: string = HOME_BRANCH,
): Promise<PanelClosedSourceRow[]> {
  const cap = Math.max(1, Math.min(500, Math.trunc(limit)));
  return rows<PanelClosedSourceRow>(
    await getDb()
      .from(TABLES.orders)
      .select("id, status, kind, source, fulfillment, paidAt")
      .eq("branch", branch)
      .eq("kind", "cafe")
      .gte("paidAt", paidSince)
      .in("status", [...PANEL_CLOSED_READ_STATUSES])
      .neq("source", "manual")
      .in("fulfillment", [...PANEL_ORDER_FULFILLMENTS])
      // Left the screen within the window: the instants an order leaves
      // by. A cancel stamps `stockReleasedAt` (release_order_inventory).
      .anyOf([
        { column: "paidAt", op: "gte", value: leftSince },
        { column: "shippedAt", op: "gte", value: leftSince },
        { column: "completedAt", op: "gte", value: leftSince },
        { column: "stockReleasedAt", op: "gte", value: leftSince },
      ])
      .order("paidAt", { ascending: false })
      .limit(cap),
    "listPanelClosedOrderRows",
  );
}

/**
 * How many café orders the bar screen would show once paid are still
 * waiting for their payment, with a checkout opened at or after `since`
 * (ISO text; `panelAwaitingPaymentSince`): `pending_payment`, a table,
 * pickup or courier order, not typed into this panel (a manual order never
 * reaches the bar screen: `toPanelOrder` drops it). The köşk panel reads
 * it with the open orders (`awaitingPayment`, docs/PANEL-ORDERS.md) and
 * polls a little while it is above zero, in case the ping that comes with
 * the payment is lost.
 *
 * A checkout is the order's creation or a later reopen of its payment page
 * (`replayAppOrder`: "Şimdi öde", or the retry of a lost POST), which
 * leaves a `pending` payment row (`recordPendingCheckout`) and no other
 * mark. So: the orders created since the bound, by a `head: true` count,
 * plus the older ones with a pending payment row written since it (their
 * ids are read, never sent). The two sets are disjoint by `createdAt`.
 * Only the number leaves this function.
 */
export async function countPanelAwaitingPaymentOrders(
  since: string,
  branch: string = HOME_BRANCH,
): Promise<number> {
  const db = getDb();
  const recent = await db
    .from(TABLES.orders)
    .select("*", { count: "exact", head: true })
    .eq("status", "pending_payment")
    .eq("kind", "cafe")
    .neq("source", "manual")
    .in("fulfillment", [...PANEL_ORDER_FULFILLMENTS])
    .eq("branch", branch)
    .gte("createdAt", since);
  if (recent.error) {
    raiseDbError("countPanelAwaitingPaymentOrders", recent.error, recent.status);
  }
  const older = await db
    .from(TABLES.orders)
    .select("id")
    .eq("status", "pending_payment")
    .eq("kind", "cafe")
    .neq("source", "manual")
    .in("fulfillment", [...PANEL_ORDER_FULFILLMENTS])
    .eq("branch", branch)
    .lt("createdAt", since)
    .order("createdAt", { ascending: false })
    .limit(PANEL_AWAITING_REOPEN_READ_MAX);
  if (older.error) {
    raiseDbError("countPanelAwaitingPaymentOrders", older.error, older.status);
  }
  const ids = ((older.data as { id: string }[] | null) ?? []).map((r) =>
    String(r.id),
  );
  let reopened = 0;
  if (ids.length > 0) {
    const tx = await db
      .from(TABLES.paymentTransactions)
      .select("orderId")
      .in("orderId", ids)
      .eq("status", "pending")
      .gte("createdAt", since);
    if (tx.error) {
      raiseDbError("countPanelAwaitingPaymentOrders", tx.error, tx.status);
    }
    reopened = new Set(
      ((tx.data as { orderId: string }[] | null) ?? []).map((r) =>
        String(r.orderId),
      ),
    ).size;
  }
  return (recent.count ?? 0) + reopened;
}

/**
 * The orders a period of the köşk panel's sales export reads
 * (src/lib/panel/sales-export-core.ts `buildPanelSales`): the counted
 * statuses, placed between `since` and `until` (the period with a day of
 * margin either side), newest first. Money and lines only, and the promo
 * code the reward check needs; no customer column.
 */
export async function listPanelSalesOrderRows(
  since: string,
  until: string,
  limit: number,
): Promise<PanelSalesOrderRow[]> {
  return rows<PanelSalesOrderRow>(
    await getDb()
      .from(TABLES.orders)
      .select(
        "id, orderNo, status, kind, source, branch, createdAt, totalMinor, subtotalMinor, discountMinor, shippingMinor, shippingTaxRatePct, promoCode, refunds, items",
      )
      .in("status", [...PANEL_SALES_STATUSES])
      .gte("createdAt", since)
      .lt("createdAt", until)
      .order("orderNo", { ascending: false })
      .limit(Math.max(1, Math.trunc(limit))),
    "listPanelSalesOrderRows",
  );
}

/**
 * Every karaoke booking whose money reached the POS, as the sales export
 * reads it (`karaokeRevenueFrom`'s rows, with the rate it was sold at). The
 * room is one, booked by the hour: a few hundred rows a year.
 */
export async function listPanelSalesBookingRows(): Promise<
  PanelSalesBookingRow[]
> {
  return rows<PanelSalesBookingRow>(
    await getDb()
      .from(TABLES.karaokeReservations)
      .select(
        "paymentStatus, paidMinor, refundMinor, refundSettledMinor, paidAt, createdAt, taxRatePct",
      )
      .in("paymentStatus", [...KARAOKE_COLLECTED]),
    "listPanelSalesBookingRows",
  );
}

// There is deliberately no "every order, every column" reader any more (WP1).
// `listOrders()` had five callers and each one wanted a page, five rows or a
// few columns; reading the whole table with its jsonb was 596 ms and 27 MB
// per call at 20k orders. Read what the screen needs: `listRecentOrders`,
// `listOrdersFiltered`, or a projection like `reportOrders` below.

/**
 * The newest `limit` orders, whole rows.
 *
 * WP1: the dashboard used to read every order, every column,
 * including the items, refund ledger and consent evidence jsonb - to show
 * five of them. Measured on 20k orders: 596 ms and 27 MB per dashboard view,
 * against 1 ms for this (a walk down `orders_orderno_key`).
 */
export async function listRecentOrders(limit: number): Promise<AdminOrder[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<AdminOrder>(
    await sb
      .from(TABLES.orders)
      .select("*")
      .order("orderNo", { ascending: false })
      .limit(Math.max(1, Math.trunc(limit))),
    "listRecentOrders",
  );
}

/** What the order list filters on (lib/admin/order-filters.ts). */
export type { OrderListQuery };

/** The filter methods the order list's queries use, for `withOrderQuery`. */
interface OrderFilterable<Q> {
  eq(column: string, value: unknown): Q;
  neq(column: string, value: unknown): Q;
  gte(column: string, value: unknown): Q;
  lt(column: string, value: unknown): Q;
  in(column: string, values: readonly unknown[]): Q;
  anyOf(conditions: readonly AnyOfCondition[]): Q;
}

/**
 * The order list's filters as SQL, shared by the page query and the tab
 * counts so a tab's number is exactly what the tab then shows. Every value
 * was validated by parseOrderListParams; the search pattern is escaped
 * there (`%`, `_`).
 */
function withOrderQuery<Q extends OrderFilterable<Q>>(
  q: Q,
  query: OrderListQuery,
): Q {
  let out = q;
  if (query.search) {
    const conditions: AnyOfCondition[] = [
      { column: "customerName", op: "ilike", value: query.search.pattern },
      { column: "customerEmail", op: "ilike", value: query.search.pattern },
    ];
    if (query.search.orderNo !== null) {
      conditions.unshift({
        column: "orderNo",
        op: "eq",
        value: query.search.orderNo,
      });
    }
    out = out.anyOf(conditions);
  }
  if (query.statuses) out = out.in("status", query.statuses);
  if (query.channel === "manual") out = out.eq("source", "manual");
  else if (query.channel) {
    out = out.eq("channel", query.channel).neq("source", "manual");
  }
  if (query.kind) out = out.eq("kind", query.kind);
  if (query.fulfillment) out = out.eq("fulfillment", query.fulfillment);
  if (query.branch) out = out.eq("branch", query.branch);
  if (query.payment === "paid") out = out.neq("paidAt", "");
  else if (query.payment === "unpaid") out = out.eq("paidAt", "");
  else if (query.payment === "refunded") out = out.neq("refunds", []);
  // isReportableOrder's own rule, as a filter: what the reports count.
  else if (query.payment === "counted") {
    out = out.neq("status", "cancelled").neq("status", "pending_payment");
  }
  if (query.attention) out = out.neq("attention", "");
  if (query.fromIso) out = out.gte("createdAt", query.fromIso);
  if (query.beforeIso) out = out.lt("createdAt", query.beforeIso);
  return out;
}

export interface OrderListPage {
  orders: AdminOrder[];
  /** Rows matching the filters, across every page. */
  total: number;
}

/**
 * One numbered page of the order list, filtered and sorted.
 *
 * WP1 still holds: a page of rows, never the table. The sort column is one
 * of four the page allows (ORDER_SORT_COLUMNS); `orderNo` breaks ties so a
 * page boundary never splits or repeats an order.
 */
export async function listOrdersFiltered(input: {
  query: OrderListQuery;
  sort: {
    column: "orderNo" | "createdAt" | "totalMinor" | "customerName";
    ascending: boolean;
  };
  page: number;
  pageSize: number;
}): Promise<OrderListPage> {
  await ensureSeed();
  const sb = getDb();
  const size = Math.max(1, Math.trunc(input.pageSize));
  const page = Math.max(1, Math.trunc(input.page));
  let q = withOrderQuery(sb.from(TABLES.orders).select("*"), input.query).order(
    input.sort.column,
    { ascending: input.sort.ascending },
  );
  if (input.sort.column !== "orderNo") {
    q = q.order("orderNo", { ascending: false });
  }
  q = q.limit(size).offset((page - 1) * size);
  const countQ = withOrderQuery(
    sb.from(TABLES.orders).select("*", { count: "exact", head: true }),
    input.query,
  );
  const [orders, counted] = await Promise.all([
    q.then((r) => rows<AdminOrder>(r, "listOrdersFiltered")),
    countQ,
  ]);
  if (counted.error) {
    raiseDbError("listOrdersFiltered.count", counted.error, counted.status);
  }
  return { orders, total: counted.count ?? 0 };
}

/**
 * How many orders each status holds under the list's other filters (the
 * tab counts). One `head: true` count per status on `orders_status_idx`.
 */
export async function countOrdersByStatus(
  query: OrderListQuery,
): Promise<Record<AdminOrderStatus, number>> {
  const sb = getDb();
  const statuses: AdminOrderStatus[] = [
    "pending_payment",
    "paid",
    "preparing",
    "shipped",
    "completed",
    "cancelled",
    "refunded",
  ];
  const counts = await Promise.all(
    statuses.map(async (status) => {
      const res = await withOrderQuery(
        sb.from(TABLES.orders).select("*", { count: "exact", head: true }),
        { ...query, statuses: null },
      ).eq("status", status);
      if (res.error) raiseDbError("countOrdersByStatus", res.error, res.status);
      return res.count ?? 0;
    }),
  );
  return Object.fromEntries(statuses.map((s, i) => [s, counts[i]])) as Record<
    AdminOrderStatus,
    number
  >;
}

export interface CustomerSummary {
  email: string;
  name: string;
  phone: string;
  orderCount: number;
  lifetimeValueMinor: number;
  refundedMinor: number;
  lastOrderAt: string;
  firstOrderAt: string;
}

/** The order columns the customer roll-up reads. */
export type CustomerSummaryOrder = Pick<
  AdminOrder,
  | "customerEmail"
  | "customerName"
  | "customerPhone"
  | "status"
  | "totalMinor"
  | "refunds"
  | "createdAt"
>;

/**
 * The placeholder a closed account's rows point at (`anonymizedEmail` in
 * lib/mobile/me.ts: `deleted-<id>@anon.local`). Its orders keep the invoice
 * name and phone for fiscal retention, so a roll-up keyed on it listed the
 * closed member under their real name, found by a name search. Müşteriler
 * leaves these out (decision D13; in SQL, admin_customer_rows).
 */
export function isClosedAccountEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith("@anon.local");
}

/**
 * The customer roll-up rule, pure. Müşteriler runs it in SQL
 * (`admin_customer_rows`, db/migrations/20261019130000_admin_customer_list.sql,
 * lib/admin/customer-list.ts); this is the same rule in TypeScript, which the
 * database test holds the SQL to (tests/db-integration-customer-list.test.ts).
 *
 * Order count, lifetime value and refunds follow the reports' rule
 * ({@link isReportableOrder}): an abandoned checkout (`pending_payment`) and
 * a cancelled order are not money the customer spent. They used to count in
 * full, so after the one-page checkout every customer who opened the card
 * step and walked away carried that basket as lifetime value, and Müşteriler
 * disagreed with Raporlar. The profile itself still comes from every order:
 * someone who only ever abandoned a checkout is still a contact, shown with
 * 0 orders, and the last attempt still dates their activity.
 */
export function summarizeCustomers(
  orders: readonly CustomerSummaryOrder[],
): CustomerSummary[] {
  const byEmail = new Map<string, CustomerSummary>();
  for (const o of orders) {
    const email = o.customerEmail?.trim().toLowerCase();
    if (!email || email === "guest@laffogato.local") continue;
    if (isClosedAccountEmail(email)) continue;
    const counts = isReportableOrder(o);
    const valueHere = counts ? o.totalMinor : 0;
    const refundedHere = counts
      ? o.refunds.reduce((s, r) => s + r.amountMinor, 0)
      : 0;
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, {
        email,
        name: o.customerName,
        phone: o.customerPhone,
        orderCount: counts ? 1 : 0,
        lifetimeValueMinor: valueHere,
        refundedMinor: refundedHere,
        lastOrderAt: o.createdAt,
        firstOrderAt: o.createdAt,
      });
    } else {
      if (counts) existing.orderCount += 1;
      existing.lifetimeValueMinor += valueHere;
      existing.refundedMinor += refundedHere;
      if (o.createdAt > existing.lastOrderAt) {
        existing.lastOrderAt = o.createdAt;
        existing.name = o.customerName || existing.name;
        existing.phone = o.customerPhone || existing.phone;
      }
      if (o.createdAt < existing.firstOrderAt) {
        existing.firstOrderAt = o.createdAt;
      }
    }
  }
  return Array.from(byEmail.values()).sort((a, b) =>
    b.lastOrderAt.localeCompare(a.lastOrderAt),
  );
}

/**
 * A customer's lifetime figures from their own orders, by the same rule as
 * {@link summarizeCustomers} and the reports. For the customer detail page.
 */
export function customerLifetime(
  orders: ReadonlyArray<Pick<AdminOrder, "status" | "totalMinor" | "refunds">>,
): { orderCount: number; lifetimeValueMinor: number; refundedMinor: number } {
  let orderCount = 0;
  let lifetimeValueMinor = 0;
  let refundedMinor = 0;
  for (const o of orders) {
    if (!isReportableOrder(o)) continue;
    orderCount += 1;
    lifetimeValueMinor += o.totalMinor;
    refundedMinor += o.refunds.reduce((s, r) => s + r.amountMinor, 0);
  }
  return { orderCount, lifetimeValueMinor, refundedMinor };
}

/** The columns the loyalty view and the badge rules actually read. */
export type LoyaltyOrderRow = Pick<
  AdminOrder,
  "status" | "createdAt" | "items"
>;

/**
 * A member's orders, newest first.
 *
 * `limit` is pushed into SQL, not applied afterwards. Every `/me`, `/orders`
 * and `/notifications` call reads this, and the row carries the items jsonb,
 * the consent evidence and the refund ledger - a two-year regular's whole
 * history was being transferred and deserialised several times per app
 * foreground. Callers that genuinely need the lifetime history (loyalty
 * tiers, badges) read `customerLoyaltyOrders` instead, which projects the
 * three columns those rules use.
 *
 * The match is `lower("customerEmail") = lower($1)`, which is exactly the
 * expression `orders_email_idx` is built on. It used to be an `ILIKE`
 * prefilter finished in JavaScript; Postgres has no btree opclass for `~~*`,
 * so that index could never be chosen and every member order read was a
 * sequential scan of the whole table - including the one on the checkout
 * path.
 */
export async function customerOrdersByEmail(
  email: string,
  limit?: number,
): Promise<AdminOrder[]> {
  return readCustomerOrders<AdminOrder>(email, "*", limit);
}

/**
 * The lifetime history the loyalty tier and the badges need - three columns,
 * no `items`-sized company. There is no limit here on purpose: tiers count a
 * rolling year and `orders-50` counts a lifetime, so a page would be wrong.
 */
export async function customerLoyaltyOrders(
  email: string,
): Promise<LoyaltyOrderRow[]> {
  return readCustomerOrders<LoyaltyOrderRow>(email, "status, createdAt, items");
}

/** The columns {@link customerLifetime} reads. */
export type LifetimeOrderRow = Pick<
  AdminOrder,
  "status" | "totalMinor" | "refunds"
>;

/**
 * Every order of a customer, three columns: the member page's lifetime
 * figures count them all, while its history lists only the newest few
 * (admin audit ORD-30).
 */
export async function customerLifetimeOrders(
  email: string,
): Promise<LifetimeOrderRow[]> {
  return readCustomerOrders<LifetimeOrderRow>(
    email,
    "status, totalMinor, refunds",
  );
}

async function readCustomerOrders<T>(
  email: string,
  columns: string,
  limit?: number,
): Promise<T[]> {
  const needle = email.trim().toLowerCase();
  if (!needle) return [];
  await ensureSeed();
  const sb = getDb();
  let q = sb
    .from(TABLES.orders)
    .select(columns)
    .ieq("customerEmail", needle)
    .order("orderNo", { ascending: false });
  if (limit && limit > 0) q = q.limit(limit);
  return rows<T>(await q, "customerOrdersByEmail");
}

export async function getOrder(id: string): Promise<AdminOrder | null> {
  await ensureSeed();
  const sb = getDb();
  return one<AdminOrder>(
    await sb.from(TABLES.orders).select("*").eq("id", id).maybeSingle(),
    "getOrder",
  );
}

/**
 * Several orders by id, in no particular order; unknown ids are absent. For
 * the bulk tool, which decides per order (lib/admin/order-ops.ts).
 */
export async function getOrdersByIds(
  ids: readonly string[],
): Promise<AdminOrder[]> {
  if (ids.length === 0) return [];
  await ensureSeed();
  return rows<AdminOrder>(
    await getDb().from(TABLES.orders).select("*").in("id", ids.slice(0, 500)),
    "getOrdersByIds",
  );
}

/**
 * The statuses the bulk tool may set, and the transition that gets there.
 *
 * `paid` and `refunded` are deliberately missing. Money moves with a
 * `payment_transactions` row or a refund ledger entry, and a bulk button that
 * writes the status column writes neither - a bulk "ödendi" produced paid
 * orders nobody had paid for, with no `paidAt` and no stamp. Those two are
 * done one order at a time, from the order page.
 *
 * The bulk tool itself (`runBulkOrderAction`, lib/admin/order-ops.ts) sends
 * every id through the same `transitionOrder` / `cancelOrder` the order page
 * uses: a raw `update({ status }).in("id", ids)` once left a bulk cancel's
 * stock claimed, its coupon burned and its stamp standing.
 */
export const BULK_ORDER_TRANSITIONS: Partial<
  Record<AdminOrderStatus, OrderTransition>
> = {
  preparing: "start_preparing",
  shipped: "mark_shipped",
  completed: "complete",
  cancelled: "cancel",
};

export interface PlaceOrderItemInput {
  /** Stable product id - preferred match key. */
  productId?: string;
  /** Product name - fallback match key for legacy carts. */
  name: string;
  /** Selected variant id, if any. */
  variantId?: string;
  qty: number;
  /** Client-sent price - IGNORED for charging; only used to detect drift. */
  priceMinor?: number;
}

export interface PlaceOrderInput {
  items: PlaceOrderItemInput[];
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress?: string;
  promoCode?: string;
  /** Distance-selling consent captured on the checkout form. */
  legalConsent?: OrderLegalConsent;
  /** The corporate invoice asked for at checkout (EF1); absent: none. */
  invoiceBuyer?: CorporateInvoiceRequest | null;
}

export type PlaceOrderResult =
  | {
      ok: true;
      order: AdminOrder;
      priceAdjusted: boolean;
      promoDropped: boolean;
    }
  | {
      ok: false;
      reason: "out_of_stock";
      productName: string;
      available: number;
    }
  | { ok: false; reason: "empty" }
  | {
      ok: false;
      reason: "not_found";
      productName: string;
      /**
       * The product is there, but it is sold by its variants and the line
       * named none (`resolveOrderLines`). Still `not_found`, so a caller that
       * does not read this refuses the line as before; the web checkout, the
       * panel and the app's `invalid_line` say to pick a variant.
       */
      variantRequired?: true;
    }
  | { ok: false; reason: "qty_too_high"; productName: string; max: number }
  | { ok: false; reason: "shop_closed" };

/** Every way a shop order can be refused. */
export type PlaceOrderFailure = Exclude<PlaceOrderResult, { ok: true }>;

/** Per-line quantity ceiling. A retail cart, not a wholesale order. */
export const MAX_LINE_QTY = 99;

interface ResolvedLine {
  product: AdminProduct;
  variant: AdminProductVariant | null;
  qty: number;
  unitPriceMinor: number;
  label: string;
}

type ResolveLinesResult =
  | { ok: true; resolved: ResolvedLine[]; priceAdjusted: boolean }
  | { ok: false; result: PlaceOrderFailure };

/**
 * Resolves cart/manual lines against the DB. SECURITY: unit prices are taken
 * from the database (base price + active variant delta), never trusted from the
 * client. Stock is validated up-front for ALL lines (friendly fast path); the
 * atomic claim below closes the check→decrement race.
 */
async function resolveOrderLines(
  items: PlaceOrderItemInput[],
): Promise<ResolveLinesResult> {
  const sb = getDb();
  // A line over the cap used to be filtered out silently: the customer paid
  // for a cart that no longer contained what they asked for. Say so instead.
  const tooMany = items.find((it) => it.qty > MAX_LINE_QTY);
  if (tooMany) {
    return {
      ok: false,
      result: {
        ok: false,
        reason: "qty_too_high",
        productName: tooMany.name,
        max: MAX_LINE_QTY,
      },
    };
  }
  const cleanItems = items.filter((it) => it.qty > 0);
  if (cleanItems.length === 0) {
    return { ok: false, result: { ok: false, reason: "empty" } };
  }

  // Resolve each line against the DB by id (preferred) or name. Two filtered
  // reads merged by id avoids escaping issues with names in a combined .or().
  const ids = cleanItems.map((it) => it.productId).filter(Boolean) as string[];
  const names = cleanItems.map((it) => it.name);
  const [byIdDocs, byNameDocs] = await Promise.all([
    ids.length > 0
      ? rows<AdminProduct>(
          await sb.from(TABLES.products).select("*").in("id", ids),
          "placeOrder.byId",
        )
      : Promise.resolve([] as AdminProduct[]),
    names.length > 0
      ? rows<AdminProduct>(
          await sb.from(TABLES.products).select("*").in("name", names),
          "placeOrder.byName",
        )
      : Promise.resolve([] as AdminProduct[]),
  ]);
  const byId = new Map<string, AdminProduct>();
  const byName = new Map<string, AdminProduct>();
  for (const p of [...byIdDocs, ...byNameDocs]) {
    byId.set(p.id, p);
    byName.set(p.name, p);
  }

  const resolved: ResolvedLine[] = [];
  let priceAdjusted = false;

  for (const it of cleanItems) {
    const product =
      (it.productId ? byId.get(it.productId) : undefined) ??
      byName.get(it.name);
    if (!product || !product.isActive) {
      // Fall back to the id when no name is available (manual orders send no name).
      return {
        ok: false,
        result: {
          ok: false,
          reason: "not_found",
          productName: it.name || it.productId || "",
        },
      };
    }
    const variant = it.variantId
      ? (product.variants.find((v) => v.id === it.variantId && v.isActive) ??
        null)
      : null;
    // A chosen variant that no longer resolves to an active one must NOT silently
    // fall back to the base price/stock - reject the line so the stale selection
    // surfaces instead of mischarging.
    if (it.variantId && !variant) {
      return {
        ok: false,
        result: { ok: false, reason: "not_found", productName: product.name },
      };
    }
    // A product with an active variant is sold by its variants. A line that
    // named none was charged the base price and took its unit from the
    // product's total alone, which no variant gives back (the shop card's
    // quick add sent such lines). Refused before any stock is claimed.
    // Inactive variants are offered nowhere (the web, `/shop` and the panel
    // list the active ones), so a product whose variants are all inactive
    // is sold like one without variants.
    if (
      !variant &&
      Array.isArray(product.variants) &&
      product.variants.some((v) => v.isActive)
    ) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "not_found",
          productName: product.name,
          variantRequired: true,
        },
      };
    }
    // Server-authoritative price: base + variant delta.
    const unitPriceMinor = Math.max(
      0,
      product.priceMinor + (variant?.priceDeltaMinor ?? 0),
    );
    if (it.priceMinor !== undefined && it.priceMinor !== unitPriceMinor) {
      priceAdjusted = true;
    }
    // Stock check, as claim_order_stock makes it: a variant line needs both
    // the variant's stock and the product's total (admin audit CAT-14). The
    // check read the variant alone, so a line could pass here and fail at
    // the claim.
    const available = variant
      ? Math.min(variant.stock, product.stock)
      : product.stock;
    if (available < it.qty) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "out_of_stock",
          productName: variant
            ? `${product.name} · ${variant.name}`
            : product.name,
          available,
        },
      };
    }
    resolved.push({
      product,
      variant,
      qty: it.qty,
      unitPriceMinor,
      label: variant ? `${product.name} · ${variant.name}` : product.name,
    });
  }

  return { ok: true, resolved, priceAdjusted };
}

type ClaimStockResult =
  | { ok: true; stockAfters: number[] }
  | { ok: false; result: PlaceOrderFailure };

/**
 * Atomically claims stock for ALL lines in one transaction. The RPC checks +
 * decrements product stock (and the chosen variant's JSONB stock) under a row
 * lock and raises INSUFFICIENT_STOCK if any line can't be met, rolling back
 * every line - prevents overselling, all-or-nothing.
 */
async function claimOrderStock(
  resolved: ResolvedLine[],
): Promise<ClaimStockResult> {
  const sb = getDb();
  const claim = await sb.rpc("claim_order_stock", {
    p_lines: resolved.map((l) => ({
      productId: l.product.id,
      variantId: l.variant?.id ?? null,
      qty: l.qty,
    })),
    p_now: new Date().toISOString(),
  });
  if (claim.error) {
    const m = /INSUFFICIENT_STOCK:(.*)$/.exec(claim.error.message);
    if (m) {
      const pid = m[1].trim();
      const line = resolved.find((l) => l.product.id === pid) ?? resolved[0];
      return {
        ok: false,
        result: {
          ok: false,
          reason: "out_of_stock",
          productName: line.label,
          available: line.variant ? line.variant.stock : line.product.stock,
        },
      };
    }
    throw new Error(`placeOrder.claim: ${claim.error.message}`);
  }
  return { ok: true, stockAfters: (claim.data ?? []) as number[] };
}

/**
 * Hands back stock that was claimed for an order that never got written.
 *
 * Placement is a sequence of auto-commit statements: claim the stock, take the
 * counters, write the stock moves, insert the row. A failure anywhere after
 * the claim used to leave the units decremented forever - the sweep that
 * releases abandoned checkouts iterates `orders` rows, and there is no row to
 * find. Best-effort by design: it runs while another error is already on its
 * way up, and must not replace it.
 */
async function releaseClaimedStock(resolved: ResolvedLine[]): Promise<void> {
  if (resolved.length === 0) return;
  try {
    const { error } = await getDb().rpc("release_order_stock", {
      p_lines: resolved.map((l) => ({
        productId: l.product.id,
        variantId: l.variant?.id ?? null,
        qty: l.qty,
      })),
      p_now: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error(
      "[orders] releasing the stock of a failed order placement failed",
      err,
    );
  }
}

/** One stock movement per claimed line, using the post-claim product stock. */
async function recordOrderStockMoves(
  resolved: ResolvedLine[],
  stockAfters: number[],
  orderId: string,
  note: string,
  actor: string,
): Promise<void> {
  for (let i = 0; i < resolved.length; i += 1) {
    const line = resolved[i];
    const stockAfter =
      stockAfters[i] ?? Math.max(0, line.product.stock - line.qty);
    await recordStockMove({
      productId: line.product.id,
      productName: line.label,
      delta: -line.qty,
      stockAfter,
      reason: "order_placed",
      note,
      orderId,
      actor,
    });
  }
}

interface FinalizeOrderInput {
  orderId: string;
  orderNo: number;
  /** App idempotency key; absent on web and admin orders. */
  clientOrderId?: string;
  status: AdminOrderStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  internalNote: string;
  promoCode?: string;
  legalConsent?: OrderLegalConsent;
  /**
   * Mobile app columns (docs/API-MOBILE.md §3). All optional: the web path
   * leaves them out and the row takes the database defaults, so a web order
   * is byte-for-byte what it was before. The panel's manual order sets
   * `fulfillment` (Gel-al, Kurye, Kargo).
   */
  channel?: OrderChannel;
  kind?: OrderKind;
  fulfillment?: OrderFulfillment;
  scheduledFor?: string;
  deliveryNote?: string;
  /** Table orders only: the table snapshot (see `AdminOrder.tableCode`). */
  tableCode?: string;
  tableName?: string;
  /** The table's branch on a table order; absent: the column's default (Tuzla). */
  branch?: string;
  /** "manual" for the panel's manual order (`AdminOrder.source`). */
  source?: "manual";
  /**
   * The corporate invoice asked for at checkout (EF1). Written only when
   * present: an order without it leaves the column out of the insert, so
   * it is byte-for-byte the row it was before.
   */
  invoiceBuyer?: CorporateInvoiceRequest | null;
  /** How shipping is charged; the shop's settings when omitted. */
  shipping?: ShippingMode;
  /**
   * Pay the whole order from the member's wallet (docs/API-MOBILE.md §18).
   * The row and the spend are written by `wallet_place_order` in one
   * transaction; a balance that does not cover the total writes neither and
   * throws {@link WalletDeclinedError}. Ignored on a ₺0 order.
   */
  payWithWallet?: boolean;
  /**
   * With `payWithWallet`: the total the member agreed to. A different
   * server total writes nothing and throws {@link WalletTotalChangedError}.
   */
  expectedTotalMinor?: number;
}

/**
 * A wallet order whose server total is not the one the member agreed to.
 * Nothing was written or charged, and the claimed discount was handed back:
 * a wallet payment is taken at once, so it cannot be shown first.
 */
export class WalletTotalChangedError extends Error {
  constructor(readonly totalMinor: number) {
    super(`wallet order total changed to ${totalMinor}`);
    this.name = "WalletTotalChangedError";
  }
}

/**
 * The wallet could not cover the order: nothing was written, and whatever
 * discount the order claimed has been handed back. The caller answers 409
 * `insufficient_balance`.
 */
export class WalletDeclinedError extends Error {
  constructor(orderId: string) {
    super(`wallet balance does not cover order ${orderId}`);
    this.name = "WalletDeclinedError";
  }
}

/**
 * Order lines as they are written, from lines resolved against `products`.
 * Each carries the KDV rate it is sold at (the product's own, else its
 * category's default) - read at sale time and never again.
 */
function shopLineItems(
  resolved: ResolvedLine[],
  rates: TaxRates,
): AdminOrderItem[] {
  return resolved.map((line) => ({
    productName: line.label,
    qty: line.qty,
    unitPriceMinor: line.unitPriceMinor,
    status: "pending",
    productId: line.product.id,
    ...(line.variant ? { variantId: line.variant.id } : {}),
    taxRatePct: productTaxRate(line.product, rates),
  }));
}

/**
 * Builds + persists the order row from already-resolved lines. Promo is
 * re-validated against the authoritative subtotal; shipping + total come from
 * settings (single source of truth).
 */
async function finalizeOrder(
  resolved: ResolvedLine[],
  rates: TaxRates,
  f: FinalizeOrderInput,
): Promise<{ order: AdminOrder; promoDropped: boolean }> {
  return insertOrderRow(shopLineItems(resolved, rates), f);
}

/**
 * The write behind every order: claims the promo/coupon against the
 * authoritative subtotal, computes the totals and inserts the row. Shared by
 * the web checkout, the admin's manual order and the app, which differ only in
 * where their lines come from and how shipping is charged.
 */
async function insertOrderRow(
  items: AdminOrderItem[],
  f: FinalizeOrderInput,
): Promise<{ order: AdminOrder; promoDropped: boolean }> {
  const sb = getDb();
  const subtotalMinor = items.reduce(
    (s, it) => s + it.unitPriceMinor * it.qty,
    0,
  );

  // Promo is re-validated here against the authoritative subtotal. If the
  // customer applied a code at the cart preview but it expired / hit its limit
  // before submit, we drop it (no discount) AND flag `promoDropped` so the
  // caller can warn instead of silently charging full price.
  let promoCode = "";
  let discountMinor = 0;
  let promoDropped = false;
  if (f.promoCode && f.promoCode.trim()) {
    const code = f.promoCode.trim();
    let applied = false;
    // 1) A personal coupon owned by this member is tried first and claimed
    //    atomically (single-use) before any discount is honored.
    if (f.customerEmail) {
      const couponCheck = await applyCustomerCoupon(
        code,
        f.customerEmail,
        subtotalMinor,
      );
      // A free-drink coupon (loyalty / invite) pays for a drink at the cafe;
      // on a shop order it would be ₺280 off a bag of beans. Dropped with the
      // usual promoDropped flag so the app can say why. The rule itself lives
      // in coupon-utils so the preview cannot drift away from it again.
      if (
        couponCheck.ok &&
        couponCheck.coupon &&
        couponAllowedForKind(couponCheck.coupon, f.kind)
      ) {
        const claimed = await redeemCustomerCoupon(
          couponCheck.coupon.code,
          f.customerEmail,
          f.orderNo,
        );
        if (claimed) {
          promoCode = couponCheck.coupon.code;
          discountMinor = couponCheck.discountMinor ?? 0;
          applied = true;
        }
      }
    }
    // 2) Otherwise fall back to a global promo code (shared code input).
    if (!applied) {
      const promoCheck = await applyPromoCode(code, subtotalMinor);
      // The use is taken FIRST: the limit is enforced by the take, so a code
      // whose last use went to a concurrent checkout is dropped here rather
      // than discounted twice.
      if (promoCheck.ok && (await consumePromoUsage(promoCheck.promo.code))) {
        promoCode = promoCheck.promo.code;
        discountMinor = promoCheck.discountMinor;
        applied = true;
      }
    }
    if (!applied) promoDropped = true;
  }

  const settings = await getSettings();
  const cfg: CheckoutConfig = {
    shippingFlatMinor: settings.shippingFlatMinor,
    shippingFreeThresholdMinor: settings.shippingFreeThresholdMinor,
  };
  const totals = computeTotalsWithShipping(
    subtotalMinor,
    discountMinor,
    f.shipping ?? { mode: "settings" },
    cfg,
  );

  const createdAt = new Date().toISOString();
  const order: AdminOrder = {
    id: f.orderId,
    orderNo: f.orderNo,
    customerName: f.customerName,
    customerEmail: f.customerEmail,
    customerPhone: f.customerPhone,
    shippingAddress: f.shippingAddress,
    internalNote: f.internalNote,
    status: f.status,
    items,
    subtotalMinor: totals.subtotalMinor,
    discountMinor: totals.discountMinor,
    promoCode,
    shippingMinor: totals.shippingMinor,
    // The fee's own rate, read at sale time like each line's (web, app,
    // wallet and manual orders all land here). Stamped on a free-shipping
    // order too: it says what the rate was, not that a fee was charged.
    shippingTaxRatePct: shippingTaxRate(settings.taxRates),
    totalMinor: totals.totalMinor,
    refunds: [],
    createdAt,
    // An admin's manual order can START as settled (paid at the counter). It
    // got no paidAt, so once cancelled refundRefusal saw money that was taken
    // as never collected and refused to give it back.
    ...(f.status === "paid" || f.status === "preparing"
      ? { paidAt: createdAt }
      : {}),
    legalConsent: f.legalConsent ?? {},
    // Only the app sets these; a web/admin row keeps the column defaults.
    ...(f.channel ? { channel: f.channel } : {}),
    ...(f.kind ? { kind: f.kind } : {}),
    ...(f.fulfillment ? { fulfillment: f.fulfillment } : {}),
    ...(f.scheduledFor !== undefined ? { scheduledFor: f.scheduledFor } : {}),
    ...(f.deliveryNote !== undefined ? { deliveryNote: f.deliveryNote } : {}),
    ...(f.clientOrderId ? { clientOrderId: f.clientOrderId } : {}),
    ...(f.tableCode
      ? { tableCode: f.tableCode, tableName: f.tableName ?? "" }
      : {}),
    ...(f.branch ? { branch: f.branch } : {}),
    ...(f.source ? { source: f.source } : {}),
    ...(f.invoiceBuyer ? { invoiceBuyer: { ...f.invoiceBuyer } } : {}),
  };
  // The discount was claimed before the row existed - deliberately, so it
  // cannot be double-spent while the customer is on the POS page. If the row
  // never lands, the claim has to come back: a member's single-use coupon
  // was otherwise marked redeemed against an order number that does not
  // exist, and a shared code lost a use nobody ever received.
  const giveBackDiscount = async () => {
    if (!promoCode) return;
    // Never let the compensation replace the error that caused it.
    try {
      const returned = f.customerEmail
        ? await releaseCustomerCoupon(promoCode, f.customerEmail, f.orderNo)
        : false;
      if (!returned) await releasePromoUsage(promoCode);
      else await settleLoyaltyAfterRelease(f.customerEmail, f.orderNo);
    } catch (releaseErr) {
      console.error(
        `[orders] releasing ${promoCode} after a failed order insert failed`,
        releaseErr,
      );
    }
  };

  if (
    f.payWithWallet &&
    f.expectedTotalMinor !== undefined &&
    order.totalMinor !== f.expectedTotalMinor
  ) {
    // Before anything is written: the total is this server's own, from the
    // claimed discount and the database prices, so there is nothing to race.
    await giveBackDiscount();
    throw new WalletTotalChangedError(order.totalMinor);
  }

  if (f.payWithWallet && order.totalMinor > 0) {
    // The row and the wallet spend in ONE transaction (the SQL function), so
    // there is never an order the wallet did not pay for, nor a spend without
    // its order. The total it debits is this row's own `totalMinor`.
    let placed: boolean;
    try {
      const { data, error, status } = await sb.rpc<boolean | null>(
        "wallet_place_order",
        {
          p_order: order,
          p_title: `Sipariş #${order.orderNo}`,
          p_created_at: createdAt,
        },
      );
      if (error) raiseDbError("finalizeOrder.wallet", error, status);
      placed = data === true;
    } catch (err) {
      await giveBackDiscount();
      throw err;
    }
    if (!placed) {
      await giveBackDiscount();
      throw new WalletDeclinedError(order.id);
    }
    return { order, promoDropped };
  }

  try {
    check(await sb.from(TABLES.orders).insert(order), "finalizeOrder.insert");
  } catch (err) {
    await giveBackDiscount();
    throw err;
  }
  return { order, promoDropped };
}

/**
 * Creates an order from a customer cart. Status starts at `pending_payment`;
 * the payment webhook advances it. See {@link resolveOrderLines} for the
 * server-authoritative price + stock guarantees.
 */
/**
 * How long an unpaid order may hold its stock.
 *
 * Long enough for a slow 3-D Secure step and a retry, short enough that an
 * abandoned checkout does not keep the last unit of a product off the shelf
 * overnight.
 */
export const PENDING_ORDER_TTL_MINUTES = 45;

/**
 * The order a member's checkout attempt already produced, if any.
 *
 * `clientOrderId` is generated by the app once per attempt: the same id coming
 * back means the member's phone gave up on a slow response and retried, not
 * that they want a second latte. Scoped to the member as well as the id, so
 * one client's id can never reach another's order.
 */
export async function findAppOrderByClientId(
  customerEmail: string,
  clientOrderId: string,
): Promise<AdminOrder | null> {
  const key = clientOrderId.trim();
  const owner = customerEmail.trim().toLowerCase();
  if (!key || !owner) return null;
  await ensureSeed();
  const sb = getDb();
  const found = rows<AdminOrder>(
    await sb
      .from(TABLES.orders)
      .select("*")
      .eq("clientOrderId", key)
      .order("orderNo", { ascending: false })
      .limit(5),
    "findAppOrderByClientId",
  );
  return (
    found.find((o) => o.customerEmail?.trim().toLowerCase() === owner) ?? null
  );
}

/** How long a sweep waits for the POS before leaving an order for next time. */
const POS_LOOKUP_TIMEOUT_MS = 5_000;
/**
 * Past this age an unpaid order is cancelled even when the POS could not be
 * asked. A lookup that has failed for a day is an outage or a
 * misconfiguration, and stock must not stay held behind it forever; a payment
 * found afterwards still lands - as `order_not_open`, in front of a human
 * (applyPaymentSucceeded).
 */
const POS_LOOKUP_GIVE_UP_MS = 24 * 60 * 60_000;

type PendingVerdict = "paid" | "unpaid" | "unknown";

/**
 * The provider the sweeps ask, or null when none can be built (a deployment
 * without its POS configuration; tests). Resolved once per sweep. Lazily
 * imported: the payment modules have no business loading with the store.
 */
async function lookupProvider(): Promise<PaymentProvider | null> {
  try {
    const { getPaymentProvider } = await import("@/lib/payment");
    return getPaymentProvider();
  } catch {
    return null;
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Asks the POS whether a pending order was paid after all, and books the
 * payment when it was.
 *
 * The browser return is the only other way a payment lands, and it does not
 * always arrive: a closed tab, a dropped connection, a phone that locked on
 * the bank's 3-D Secure page. The sweep used to cancel on the clock alone and
 * hand the stock back while the money sat at the POS (docs/AUDIT.md §8,
 * docs/PAYNKOLAY.md §14.6/2).
 *
 * "unknown" - the POS could not be asked - is never read as "unpaid". A
 * provider that cannot be asked at all (the mock; no provider configured) has
 * nothing to add, and the order is judged on the clock as before.
 */
async function settlePendingFromProvider(
  order: AdminOrder,
  provider: PaymentProvider | null,
  { onAmountMismatch = "unpaid" }: { onAmountMismatch?: PendingVerdict } = {},
): Promise<PendingVerdict> {
  // The wallet first: an order whose spend exists WAS paid - the spend is
  // written with the row - even if the process died before marking it so.
  // It is booked now, and never cancelled here whatever the booking says:
  // cancelling would keep the member's money for an order nobody makes.
  const wallet = await settleWalletPayment(order.id);
  if (wallet) {
    if (!wallet.ok) {
      console.error(
        `[orders] wallet payment found but not booked order=${order.id}`,
        wallet.error,
      );
    }
    return "paid";
  }

  if (!provider?.lookupPayment) return "unpaid";

  let found: ReturnConfirmation | null;
  try {
    found = await withTimeout(
      provider.lookupPayment(order.id, new Date(order.createdAt)),
      POS_LOOKUP_TIMEOUT_MS,
    );
  } catch (err) {
    console.error(`[orders] POS lookup failed order=${order.id}`, err);
    return "unknown";
  }
  if (!found || found.status !== "succeeded") return "unpaid";

  const applied = await applyPaymentSucceeded({
    orderId: order.id,
    provider: provider.name,
    providerRef: found.providerRef,
    amountMinor: found.amountMinor,
    currency: found.currency,
    raw: found.raw,
    trxDate: found.trxDate,
  });
  if (!applied.ok) {
    console.error(
      `[orders] payment found at the POS but not booked order=${order.id}`,
      applied.error,
    );
    return "unknown";
  }
  // Collected, but not what the order costs: the order cannot advance, and
  // applyPaymentSucceeded has already put it in front of a human. It is
  // cancelled like any unpaid order, so its stock does not stay held while
  // that is sorted out - which is what the sweep always did with it.
  if (applied.reconcile === "amount_mismatch") return onAmountMismatch;
  return "paid";
}

/**
 * Asks the POS whether this pending order was already paid, booking the
 * payment when it was - the check the web checkout runs BEFORE it hands a
 * customer the old order's payment payload again.
 *
 * The scenario it closes: the customer pays at the bank, the browser's
 * return POST is lost, they press "öde" again and the same order is charged
 * a second time. `paid` means the money is there and booked (go to the
 * success page); `unpaid` means the POS knows nothing (the retry may reuse
 * the order); `unknown` means the POS could not be asked - the caller must
 * NOT reuse the order then. Short deadline (`POS_LOOKUP_TIMEOUT_MS`).
 */
export async function checkPendingOrderPaid(
  order: AdminOrder,
  provider: PaymentProvider | null,
): Promise<PendingVerdict> {
  // The POS collected a DIFFERENT amount: the sweep may cancel that order, but
  // a checkout retry must not hand out its payload again (the customer would
  // be charged on top of the wrong charge). "unknown" makes the caller open a
  // new order and leaves the mismatch with the human it was put in front of.
  return settlePendingFromProvider(order, provider, {
    onAmountMismatch: "unknown",
  });
}

/**
 * Cancels one unpaid order and returns what it held - after asking the POS.
 * The write is conditional on `pending_payment`, so a payment or a staff
 * action that lands in between wins. Resolves true when this call cancelled.
 *
 * `reason`: a cancel nobody pressed a button for gets a line on the order
 * page's timeline saying why (an audit `transition` row, actor `system`).
 * The 45-minute sweep writes none, as before.
 */
async function cancelUnpaidOrder(
  order: AdminOrder,
  provider: PaymentProvider | null,
  { giveUpOnUnknown, reason }: { giveUpOnUnknown: boolean; reason?: string },
): Promise<boolean> {
  const verdict = await settlePendingFromProvider(order, provider);
  if (verdict === "paid") return false;
  if (verdict === "unknown" && !giveUpOnUnknown) return false;
  const moved = rows<{ id: string }>(
    await getDb()
      .from(TABLES.orders)
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .eq("status", "pending_payment")
      .select("id"),
    "cancelUnpaidOrder",
  );
  if (moved.length === 0) return false;
  await releaseOrderInventory(order);
  if (reason) await auditUnpaidCancel(order, reason);
  return true;
}

/**
 * The timeline row for an unpaid order the system cancelled. Never throws:
 * the cancel has happened and the stock is back; the row only says why.
 * Lazily imported, like the unreconciled-payment row: the audit module
 * reads the admin session.
 */
async function auditUnpaidCancel(
  order: AdminOrder,
  reason: string,
): Promise<void> {
  try {
    const { safeAudit } = await import("./audit");
    await safeAudit({
      actor: "system",
      action: "transition",
      entity: "order",
      entityId: order.id,
      payload: {
        orderNo: order.orderNo,
        from: "pending_payment",
        to: "cancelled",
        reason,
      },
    });
  } catch (err) {
    console.error(
      `[orders] audit row for the unpaid cancel failed order=${order.id}`,
      err,
    );
  }
}

/**
 * Cancels checkouts that were never paid for, and returns what they held.
 *
 * There is no scheduler in this deployment, so the sweep runs at the start of
 * a checkout - the moment stock accuracy actually matters. It is bounded and
 * idempotent, and a failure here must never block the order being placed.
 * Each order is checked with the POS first (`settlePendingFromProvider`);
 * the checks run side by side, each bounded by POS_LOOKUP_TIMEOUT_MS.
 */
export async function expireStalePendingOrders(): Promise<number> {
  const now = Date.now();
  const cutoff = new Date(
    now - PENDING_ORDER_TTL_MINUTES * 60_000,
  ).toISOString();
  const stale = rows<AdminOrder>(
    await getDb()
      .from(TABLES.orders)
      .select("*")
      .eq("status", "pending_payment")
      // A manual "Ödeme bekleniyor" order (a phone order paid on delivery)
      // has no POS payment to wait for: the sweep used to cancel it after 45
      // minutes and hand its stock back without telling anyone.
      .neq("source", "manual")
      .lt("createdAt", cutoff)
      .order("createdAt", { ascending: true })
      .limit(20),
    "expireStalePendingOrders",
  );
  if (stale.length === 0) return 0;
  const provider = await lookupProvider();
  const outcomes = await Promise.allSettled(
    stale.map((order) =>
      cancelUnpaidOrder(order, provider, {
        giveUpOnUnknown:
          now - Date.parse(order.createdAt) >= POS_LOOKUP_GIVE_UP_MS,
      }),
    ),
  );
  let expired = 0;
  for (const outcome of outcomes) {
    if (outcome.status === "fulfilled") {
      if (outcome.value) expired += 1;
    } else {
      console.error("[orders] expiring a stale order failed", outcome.reason);
    }
  }
  return expired;
}

/**
 * Cancels the member's own earlier web checkouts that were never paid, so a
 * new attempt gets back what they held.
 *
 * A declined card sends the customer back to /odeme with the cart intact, and
 * the retry is a new order. The first one kept holding its stock and - worse -
 * its single-use coupon for 45 minutes, so the retry came back "kupon
 * uygulanamadı" (docs/AUDIT.md §8). The new checkout is the proof the old one
 * was abandoned, and it comes from the signed-in owner: the POS's return POST
 * carries no session cookie (SameSite=Lax), so cancelling there could be
 * forged against anyone's order id.
 *
 * The POS is still asked first: an order whose return never arrived may have
 * been paid, and is then booked instead. Only web orders: an app checkout
 * may be open in the phone's in-app browser at that very moment, and the app
 * has its own cap on unpaid orders (MAX_OPEN_ORDERS).
 */
export async function supersedeUnpaidWebOrders(
  customerEmail: string,
): Promise<number> {
  const email = customerEmail.trim();
  if (!email || email === "guest@laffogato.local") return 0;
  const open = rows<AdminOrder>(
    await getDb()
      .from(TABLES.orders)
      .select("*")
      .eq("customerEmail", email)
      .eq("status", "pending_payment")
      .order("createdAt", { ascending: true })
      .limit(10),
    "supersedeUnpaidWebOrders",
    // A manual order carries the customer's address too, and is not theirs
    // to supersede: it was typed into the panel and has no checkout behind it.
  ).filter(
    (order) => orderChannel(order) === "web" && order.source !== "manual",
  );
  if (open.length === 0) return 0;
  const provider = await lookupProvider();
  const outcomes = await Promise.allSettled(
    open.map((order) =>
      cancelUnpaidOrder(order, provider, { giveUpOnUnknown: false }),
    ),
  );
  return outcomes.filter((o) => o.status === "fulfilled" && o.value).length;
}

/**
 * Whether order `orderNo` is the member's own web checkout still waiting
 * for its payment.
 *
 * A single-use coupon is claimed when the order is created, before payment.
 * After a declined card the customer is back on /odeme with that order
 * pending, and the promo preview read the claim as "Bu kupon zaten
 * kullanıldı" - although the next order would release it first
 * (`supersedeUnpaidWebOrders`) and the retry may even pay for this very
 * order. The preview asks this before calling the coupon spent.
 */
export async function isOwnUnpaidWebOrder(
  customerEmail: string,
  orderNo: number,
): Promise<boolean> {
  const owner = customerEmail.trim().toLowerCase();
  if (!owner || !Number.isSafeInteger(orderNo) || orderNo <= 0) return false;
  await ensureSeed();
  const found = rows<AdminOrder>(
    await getDb()
      .from(TABLES.orders)
      .select("*")
      .eq("orderNo", orderNo)
      .limit(1),
    "isOwnUnpaidWebOrder",
  );
  const order = found[0];
  return (
    !!order &&
    order.status === "pending_payment" &&
    orderChannel(order) === "web" &&
    order.customerEmail.trim().toLowerCase() === owner
  );
}

/**
 * The timeline's reason for an unpaid order an account closure request
 * cancelled. It does not say the account was closed: `deleteMe` counts again
 * after the cancel, and the closure can still be refused then by another of
 * the member's orders (one the POS reported paid, could not be asked about,
 * or found at the bank's 3-D Secure step).
 */
export const ACCOUNT_CLOSED_CANCEL_REASON =
  "Hesap silme isteğiyle ödenmemiş sipariş iptal edildi";

/**
 * Whether the POS has a sale for this order in flight - started and not
 * finished, the customer on the bank's 3-D Secure step at this very moment
 * (`hasPaymentInFlight`) - or could not say. Either one holds the order: not
 * knowing is never "nothing there" (rule 29). Only a clear no lets the cancel
 * go ahead. Bounded like the payment lookup (POS_LOOKUP_TIMEOUT_MS); a
 * provider without the check has nothing in flight to report.
 */
async function saleInFlightAtPos(
  order: AdminOrder,
  provider: PaymentProvider,
): Promise<boolean> {
  if (!provider.hasPaymentInFlight) return false;
  try {
    const inFlight = await withTimeout(
      provider.hasPaymentInFlight(order.id, new Date(order.createdAt)),
      POS_LOOKUP_TIMEOUT_MS,
    );
    if (inFlight !== false) {
      console.info(
        `[orders] sale in flight at the POS, unpaid order left pending order=${order.id}`,
      );
    }
    return inFlight !== false;
  } catch (err) {
    console.error(`[orders] POS in-flight check failed order=${order.id}`, err);
    return true;
  }
}

/**
 * Cancels every order of this member still waiting for its payment - of any
 * age, from any channel - and returns what each held: the account is closing
 * (`deleteMe`, docs/API-MOBILE.md §4). Resolves to how many it cancelled.
 * `deleteMe` calls it only when no order holds the closure in any case (paid,
 * preparing, shipped, a panel order paid on delivery): a closure that is
 * refused anyway cancels nothing.
 *
 * An unpaid checkout used to hold the closure (409 `orders_in_progress`)
 * until the 45-minute sweep reached it, so a member who stopped on the
 * payment page and then deleted the account was refused (App Review
 * 5.1.1(v), 27 Oct 2026). Nothing was bought, so nothing is owed: the order
 * is closed the way the sweep closes it, stock and coupon handed back.
 *
 * Rule 29 holds here too: each order is asked about at the POS first
 * (`cancelUnpaidOrder`). A payment the POS reports is booked, the order is
 * paid, and it then holds the closure as it should. A POS that cannot be
 * asked leaves the order pending - and the closure waiting - unless the order
 * is older than POS_LOOKUP_GIVE_UP_MS, the sweep's own rule. A manual order
 * (a phone order paid on delivery) is a delivery the köşk owes, not an
 * abandoned checkout, and is left alone.
 *
 * The lookup sees only a finished sale. An order younger than
 * PENDING_ORDER_TTL_MINUTES may be at the bank's 3-D Secure step right now,
 * so the POS is first asked whether a sale is in flight (`saleInFlightAtPos`,
 * PayNkolay's STATUS NEW): if one is, or the POS cannot say, the order is
 * left pending - no cancel, no timeline row - and holds the closure until
 * the sale finishes or the sweep reaches the order. A provider without that
 * check is not asked, and the order goes on as before.
 *
 * A charge that completes afterwards anyway (a sale started after the check)
 * does not revive the order: `applyPaymentSucceeded` advances only a
 * `pending_payment` row; it records the money and flags the order
 * `order_not_open` for a refund. The card page starts no sale on a cancelled
 * order (`bridgeChargeGate`).
 */
export async function cancelUnpaidOrdersOfClosingAccount(
  customerEmail: string,
): Promise<number> {
  const needle = customerEmail.trim().toLowerCase();
  if (!needle) return 0;
  await ensureSeed();
  const open = rows<AdminOrder>(
    await getDb()
      .from(TABLES.orders)
      .select("*")
      // Case-insensitive, the way `customerOrdersByEmail` reads them back:
      // the count that follows must not find a row this missed.
      .ieq("customerEmail", needle)
      .eq("status", "pending_payment")
      .order("createdAt", { ascending: true })
      .limit(20),
    "cancelUnpaidOrdersOfClosingAccount",
  ).filter((order) => order.source !== "manual");
  if (open.length === 0) return 0;
  const provider = await lookupProvider();
  const now = Date.now();
  const outcomes = await Promise.allSettled(
    open.map(async (order) => {
      const age = now - Date.parse(order.createdAt);
      // Written so that an unreadable date (NaN) counts as young: the POS is
      // asked rather than the order assumed to be old.
      const young = !(age >= PENDING_ORDER_TTL_MINUTES * 60_000);
      if (young && provider && (await saleInFlightAtPos(order, provider))) {
        return false;
      }
      return cancelUnpaidOrder(order, provider, {
        giveUpOnUnknown: age >= POS_LOOKUP_GIVE_UP_MS,
        reason: ACCOUNT_CLOSED_CANCEL_REASON,
      });
    }),
  );
  let cancelled = 0;
  for (const outcome of outcomes) {
    if (outcome.status === "fulfilled") {
      if (outcome.value) cancelled += 1;
    } else {
      console.error(
        "[orders] cancelling an unpaid order at account closure failed",
        outcome.reason,
      );
    }
  }
  return cancelled;
}

export async function placeOrder(
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  await ensureSeed();

  // Reclaim stock from checkouts that were abandoned before this one started.
  // Never fatal: a customer's order must not fail because housekeeping did.
  try {
    await expireStalePendingOrders();
  } catch (err) {
    console.error("[orders] expiring stale pending orders failed", err);
  }

  // Refuse customer checkout while the shop is flagged closed in settings.
  // (Admin manual orders bypass this - see createManualOrder.)
  const settings = await getSettings();
  if (!settings.isShopOpen) {
    return { ok: false, reason: "shop_closed" };
  }

  // A retry after a declined card: the earlier unpaid order gives back its
  // coupon and stock before this one claims them. Never fatal either.
  if (input.customerEmail) {
    try {
      await supersedeUnpaidWebOrders(input.customerEmail);
    } catch (err) {
      console.error("[orders] superseding unpaid web orders failed", err);
    }
  }

  const resolveRes = await resolveOrderLines(input.items);
  if (!resolveRes.ok) return resolveRes.result;
  const { resolved, priceAdjusted } = resolveRes;

  const claimRes = await claimOrderStock(resolved);
  if (!claimRes.ok) return claimRes.result;

  // Everything past the claim is compensated on failure: without an `orders`
  // row the stale-checkout sweep has nothing to find, so a dropped connection
  // between the claim and the insert took the last unit off the shelf forever.
  let placed: { order: AdminOrder; promoDropped: boolean };
  try {
    const orderSeq = await nextSeq("ord");
    const orderNo = await nextSeq("orderNo");
    const orderId = slugifyId("ord", orderSeq);

    await recordOrderStockMoves(
      resolved,
      claimRes.stockAfters,
      orderId,
      `Sipariş #${orderNo}`,
      input.customerEmail ?? "customer",
    );

    const customerName = input.customerName?.trim() || "Misafir";
    const shippingAddress = input.shippingAddress?.trim() ?? "";
    placed = await finalizeOrder(resolved, settings.taxRates, {
      orderId,
      orderNo,
      status: "pending_payment",
      customerName,
      customerEmail: input.customerEmail?.trim() || "guest@laffogato.local",
      customerPhone: input.customerPhone?.trim() ?? "",
      shippingAddress,
      internalNote: "",
      promoCode: input.promoCode,
      legalConsent: withBuyerSnapshot(input.legalConsent, {
        name: customerName,
        address: shippingAddress,
      }),
      invoiceBuyer: input.invoiceBuyer ?? null,
    });
  } catch (err) {
    await releaseClaimedStock(resolved);
    throw err;
  }
  const { order, promoDropped } = placed;
  return { ok: true, order, priceAdjusted, promoDropped };
}

/** Manual orders may start in any of these states (admin records a real sale). */
export type ManualOrderStatus = "pending_payment" | "paid" | "preparing";

export interface CreateManualOrderInput {
  items: Array<{ productId: string; variantId?: string; qty: number }>;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress?: string;
  internalNote?: string;
  promoCode?: string;
  status: ManualOrderStatus;
  /**
   * How the order reaches the customer (admin audit ORD-01, karar D4);
   * Gel-al when omitted. It decides the delivery fee: nothing for Gel-al,
   * the courier fee for Kurye, the shop's shipping rule for Kargo.
   */
  fulfillment?: ManualFulfillment;
  /**
   * How the money was taken, for a paid or preparing start (karar D5):
   * written as the same `manual:<method>` payment row "Ödendi olarak
   * işaretle" writes. Never for an unpaid start.
   */
  paymentMethod?: ManualPaymentMethod | null;
  /** Admin email recorded as the stock-move actor. */
  actor: string;
  /**
   * The form's id for this attempt, one per page load. The same id again is
   * the same order: it is returned, not made a second time.
   */
  clientOrderId?: string;
}

export type ManualOrderResult =
  | (Extract<PlaceOrderResult, { ok: true }> & {
      /**
       * The payment row of a paid start: written, failed (the order stands,
       * the caller says so), or none owed.
       */
      payment: "recorded" | "failed" | "none";
      /** The attempt had already made this order; nothing was written now. */
      replay?: boolean;
    })
  | PlaceOrderFailure;

/** The manual order an attempt id already made, if any. */
async function findManualOrderByClientId(
  clientOrderId: string,
): Promise<AdminOrder | null> {
  const found = rows<AdminOrder>(
    await getDb()
      .from(TABLES.orders)
      .select("*")
      .eq("clientOrderId", clientOrderId)
      .eq("source", "manual")
      .limit(1),
    "findManualOrderByClientId",
  );
  return found[0] ?? null;
}

function manualReplay(order: AdminOrder): ManualOrderResult {
  return {
    ok: true,
    order,
    priceAdjusted: false,
    promoDropped: false,
    payment: "none",
    replay: true,
  };
}

/**
 * Creates an order entered by an admin (phone/in-store sale). Mirrors
 * {@link placeOrder} - prices resolved server-side, stock atomically claimed -
 * but the admin chooses the initial status and customer details directly.
 */
export async function createManualOrder(
  input: CreateManualOrderInput,
): Promise<ManualOrderResult> {
  await ensureSeed();
  // A manual order bypasses the shop's open switch (see placeOrder). The
  // settings give the KDV defaults and the courier fee; the shop's shipping
  // rule is applied by insertOrderRow.
  const settings = await getSettings();
  const fulfillment: ManualFulfillment = input.fulfillment ?? "pickup";

  // An answer lost on the way back (a dropped connection, a timeout after
  // the insert) left the operator a filled form and an enabled button, and
  // the second press made a second paid order: the stock claimed twice, a
  // second payment row. The same attempt id returns the order it made; two
  // posts in flight at once meet the unique index
  // (`orders_client_order_id_key`) and the second gets the first.
  const clientOrderId = input.clientOrderId?.trim() ?? "";
  if (clientOrderId) {
    const earlier = await findManualOrderByClientId(clientOrderId);
    if (earlier) return manualReplay(earlier);
  }

  const resolveRes = await resolveOrderLines(
    input.items.map((it) => ({
      productId: it.productId,
      variantId: it.variantId,
      name: "",
      qty: it.qty,
    })),
  );
  if (!resolveRes.ok) return resolveRes.result;
  const { resolved } = resolveRes;

  const claimRes = await claimOrderStock(resolved);
  if (!claimRes.ok) return claimRes.result;

  // Compensated on failure exactly like placeOrder: a manual order has no
  // pending_payment sweep to fall back on either (it may start `paid`), so a
  // throw between the claim and the insert took the units off the shelf for
  // good.
  let placed: { order: AdminOrder; promoDropped: boolean };
  try {
    const orderSeq = await nextSeq("ord");
    const orderNo = await nextSeq("orderNo");
    const orderId = slugifyId("ord", orderSeq);

    await recordOrderStockMoves(
      resolved,
      claimRes.stockAfters,
      orderId,
      `Manuel sipariş #${orderNo}`,
      input.actor || "admin",
    );

    placed = await finalizeOrder(resolved, settings.taxRates, {
      orderId,
      orderNo,
      status: input.status,
      customerName: input.customerName.trim() || "Müşteri",
      customerEmail: input.customerEmail?.trim() ?? "",
      customerPhone: input.customerPhone?.trim() ?? "",
      shippingAddress: input.shippingAddress?.trim() ?? "",
      internalNote: input.internalNote?.trim().slice(0, 2000) ?? "",
      promoCode: input.promoCode,
      // Every manual order used to be a parcel: a counter sale could only
      // be closed with an invented tracking number, and under the
      // free-shipping threshold it paid the flat shipping fee.
      fulfillment,
      shipping: manualShippingMode(fulfillment, settings),
      // No POS behind it: the stale-checkout sweep must leave it alone.
      source: "manual",
      ...(clientOrderId ? { clientOrderId } : {}),
    });
  } catch (err) {
    await releaseClaimedStock(resolved);
    if (clientOrderId && err instanceof DbQueryError && err.code === "23505") {
      const raced = await findManualOrderByClientId(clientOrderId);
      if (raced) return manualReplay(raced);
    }
    throw err;
  }
  const { order, promoDropped } = placed;

  // A paid start records how it was paid, like "Ödendi olarak işaretle":
  // the order page said "Bu siparişte ödeme kaydı yok." and cash, the
  // counter's card terminal and a transfer could not be told apart. After
  // the insert, and never fatal: the sale happened and its row is written.
  let payment: "recorded" | "failed" | "none" = "none";
  if (
    input.paymentMethod &&
    (order.status === "paid" || order.status === "preparing")
  ) {
    try {
      const row = await insertManualPaymentRow(
        order,
        input.paymentMethod,
        input.actor,
      );
      payment = row.error ? "failed" : "recorded";
      if (row.error) {
        console.error(
          `[orders] manual order ${order.id}: payment row not written`,
          row.error,
        );
      }
    } catch (err) {
      payment = "failed";
      console.error(
        `[orders] manual order ${order.id}: payment row not written`,
        err,
      );
    }
  }
  return { ok: true, order, priceAdjusted: false, promoDropped, payment };
}

// ── App orders (docs/API-MOBILE.md §3) ────────────────────────────────────

export interface AppCafeLineInput {
  menuItemId: string;
  qty: number;
  size: OrderItemSize;
  options: LineOptions;
}

export interface AppShopLineInput {
  productId: string;
  variantId?: string;
  qty: number;
  /** Grind choice etc.; shown on the line, no effect on price. */
  note?: string;
}

export type AppOrderLineInput = AppCafeLineInput | AppShopLineInput;

export function isAppCafeLine(
  line: AppOrderLineInput,
): line is AppCafeLineInput {
  return "menuItemId" in line;
}

export interface AppOrderInput {
  lines: AppOrderLineInput[];
  fulfillment: OrderFulfillment;
  customerName: string;
  /** The authenticated member's e-mail - never read from the request body. */
  customerEmail: string;
  customerPhone: string;
  /** Already formatted for the row; "" on a pickup. */
  shippingAddress: string;
  deliveryNote: string;
  /** ISO instant, or null/"" for as soon as possible. */
  scheduledFor: string | null;
  promoCode: string;
  legalConsent: OrderLegalConsent;
  /**
   * The app's own id for this checkout attempt; "" when it did not send one.
   * Stored on the row behind a partial unique index per member, so a retried
   * POST is recognised instead of placing a second order.
   */
  clientOrderId?: string;
  /**
   * Pay from the member's wallet (docs/API-MOBILE.md §18): all of it or
   * nothing. The caller has already checked that the wallet is enabled.
   */
  payWithWallet?: boolean;
  /** With `payWithWallet`: the total the member agreed to (§18). */
  expectedTotalMinor?: number;
  /**
   * `fulfillment: "table"` only: the ACTIVE table the caller resolved from
   * the request's code (`resolveActiveTable`). Snapshotted onto the row.
   */
  tableCode?: string;
  tableName?: string;
  /**
   * `fulfillment: "table"` only: the table's branch (`cafe_tables.branch`),
   * written onto the row; its "Satışta / Tükendi" prices the lines. Every
   * other order is Tuzla's.
   */
  branch?: string;
  /**
   * The corporate invoice the member asked for (`corporateInvoice`, EF1),
   * checked by the route; null or absent: none.
   */
  invoiceBuyer?: CorporateInvoiceRequest | null;
}

export type PlaceAppOrderResult =
  | { ok: true; order: AdminOrder; promoDropped: boolean }
  | Exclude<PlaceOrderResult, { ok: true }>
  | {
      ok: false;
      reason: "cafe_closed";
      /** The branch whose hours refused it (absent: Tuzla's, as before). */
      branch?: string;
      /** "HH:MM" that branch next opens; null or absent: not said. */
      opensAt?: string | null;
      /** The staff closed that branch by hand (its Açık / Kapalı switch). */
      manual?: true;
    }
  | { ok: false; reason: "insufficient_balance" }
  | { ok: false; reason: "total_changed"; totalMinor: number }
  | { ok: false; reason: "bad_line"; productName: string; message: string }
  | { ok: false; reason: "bad_request"; message: string };

/** Every way an app order can be refused. */
export type AppOrderFailure = Exclude<PlaceAppOrderResult, { ok: true }>;

type CafeLinesResult =
  | { ok: true; items: AdminOrderItem[] }
  | { ok: false; result: AppOrderFailure };

/**
 * Prices cafe lines against `menu_items`. SECURITY: the unit price is the
 * menu row's size price plus the option surcharges from the server-side
 * customisation table - nothing from the request. Cafe lines hold no stock,
 * so there is nothing to claim.
 *
 * At a branch other than home (a Marina table's order) the size price is
 * the branch's own where it has one in force now (23 Kas 2026,
 * branch-prices-core.ts `priceAtBranch`); the options stay the site's.
 * Every branch's base is the one in force now: a due Tuzla row not yet
 * folded into the item's columns (3 Ara 2026, `baseAt`).
 */
async function resolveCafeLines(
  lines: AppCafeLineInput[],
  rates: TaxRates,
  branch: string = HOME_BRANCH,
): Promise<CafeLinesResult> {
  const clean = lines.filter((l) => l.qty > 0);
  if (clean.length === 0) {
    return { ok: false, result: { ok: false, reason: "empty" } };
  }
  const ids = Array.from(new Set(clean.map((l) => l.menuItemId)));
  const sb = getDb();
  const now = new Date();
  // The basket's items and the three option items whose price is the
  // option's (S8, `optionPricesFromMenu`), in one read; the branch's
  // "Satışta / Tükendi" beside it (menu-availability-core.ts), and its own
  // prices (none at home).
  // The price rows are read BEFORE the items (3 Ara 2026): a scheduled
  // Tuzla price folded into the base between two parallel reads could
  // otherwise be seen as neither pending nor in the base, and the order
  // charged the old price. Rows first: a fold after it leaves the row
  // pending here and the item read sees the new base or the row; both
  // price the same.
  const priceRows = await listBranchPrices(branch, ids, priceRowsQuery(branch));
  const [docs, availability] = await Promise.all([
    sb
      .from(TABLES.menuItems)
      .select(
        "id, name, categoryKey, priceMinor, priceMinorL, isActive, taxRatePct, archivedAt",
      )
      .in("id", [...new Set([...ids, ...OPTION_MENU_ITEM_IDS])])
      .then((res) => rows<AdminMenuItem>(res, "placeAppOrder.menuItems")),
    listBranchAvailability(branch, ids),
  ]);
  const byId = new Map(docs.map((d) => [d.id, d]));
  const optionPrices = optionPricesFromMenu(docs);
  const split = splitPriceRows(priceRows, branch);
  const pricesById = branchPricesByItem(split.own);
  const homeById = branchPricesByItem(split.home);

  const items: AdminOrderItem[] = [];
  for (const line of clean) {
    const item = byId.get(line.menuItemId);
    if (!item) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "not_found",
          productName: line.menuItemId,
        },
      };
    }
    if (line.qty > MAX_LINE_QTY) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "qty_too_high",
          productName: item.name,
          max: MAX_LINE_QTY,
        },
      };
    }
    const price = priceAt(
      item,
      branch,
      pricesById.get(item.id),
      homeById.get(item.id),
      now,
    );
    const priced = priceCafeLine(
      {
        ...item,
        priceMinor: price.priceMinor,
        priceMinorL: price.priceMinorL,
        // S4: an archived item is not sold, whatever its flag says.
        isActive:
          !isArchived(item) && soldAtBranch(item, availability.get(item.id)),
      },
      line.size,
      line.options,
      optionPrices,
    );
    if (!priced.ok) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: "bad_line",
          productName: item.name,
          message: priced.message,
        },
      };
    }
    items.push({
      productName: item.name,
      qty: line.qty,
      unitPriceMinor: priced.unitPriceMinor,
      status: "pending",
      menuItemId: item.id,
      size: priced.size,
      options: { ...priced.options },
      detail: priced.detail,
      // The item's own rate, else the menu default: 10% for a yeme-içme
      // sale whether it is served, collected or couriered.
      taxRatePct: menuItemTaxRate(item, rates),
    });
  }
  return { ok: true, items };
}

function toPlaceOrderItem(line: AppShopLineInput): PlaceOrderItemInput {
  return {
    productId: line.productId,
    variantId: line.variantId,
    name: "",
    qty: line.qty,
  };
}

/**
 * Carries the app's per-line note (the grind) onto the written line. The
 * resolver keeps line order, and the app never sends a zero quantity, so the
 * two lists line up one to one; if they ever did not, the notes are dropped
 * rather than attached to the wrong product.
 */
function withShopNotes(
  items: AdminOrderItem[],
  lines: AppShopLineInput[],
): AdminOrderItem[] {
  const clean = lines.filter((l) => l.qty > 0);
  if (clean.length !== items.length) return items;
  return items.map((it, i) => {
    const note = clean[i].note?.trim();
    return note ? { ...it, detail: note.slice(0, 120) } : it;
  });
}

function splitAppLines(lines: AppOrderLineInput[]): {
  cafe: AppCafeLineInput[];
  shop: AppShopLineInput[];
} {
  const cafe: AppCafeLineInput[] = [];
  const shop: AppShopLineInput[] = [];
  for (const line of lines) {
    if (isAppCafeLine(line)) cafe.push(line);
    else shop.push(line);
  }
  return { cafe, shop };
}

const MIXED_BASKET_MSG =
  "Kafe ürünleri ile mağaza ürünleri aynı siparişte verilemez.";

export type AppOrderLinesResult =
  | { ok: true; items: AdminOrderItem[]; kind: OrderKind }
  | { ok: false; result: AppOrderFailure };

/**
 * Resolves and prices app lines WITHOUT claiming stock, a promo or a
 * sequence number - the basket preview (`POST /orders/preview`). Stock is
 * still checked so an out-of-stock line is reported before checkout.
 */
export async function previewAppOrderLines(
  lines: AppOrderLineInput[],
  rates: TaxRates,
  /** A table order's table branch; every other basket is Tuzla's. */
  branch: string = HOME_BRANCH,
): Promise<AppOrderLinesResult> {
  await ensureSeed();
  const { cafe, shop } = splitAppLines(lines);
  if (cafe.length > 0 && shop.length > 0) {
    return {
      ok: false,
      result: { ok: false, reason: "bad_request", message: MIXED_BASKET_MSG },
    };
  }
  if (cafe.length > 0) {
    const res = await resolveCafeLines(cafe, rates, branch);
    return res.ok
      ? { ok: true, items: res.items, kind: "cafe" }
      : { ok: false, result: res.result };
  }
  const res = await resolveOrderLines(shop.map(toPlaceOrderItem));
  if (!res.ok) return { ok: false, result: res.result };
  return {
    ok: true,
    items: withShopNotes(shopLineItems(res.resolved, rates), shop),
    kind: "shop",
  };
}

/**
 * Creates an order placed from the mobile app. Cafe lines are priced from
 * `menu_items` and hold no stock; shop lines go through exactly the web
 * checkout's resolve → atomic claim → stock-move path. Status starts at
 * `pending_payment`; the payment webhook advances it.
 */
export async function placeAppOrder(
  input: AppOrderInput,
): Promise<PlaceAppOrderResult> {
  await ensureSeed();

  // Same housekeeping as the web checkout - and just as non-fatal.
  try {
    await expireStalePendingOrders();
  } catch (err) {
    console.error("[orders] expiring stale pending orders failed", err);
  }

  const settings = await getSettings();
  const { cafe, shop } = splitAppLines(input.lines);
  if (cafe.length === 0 && shop.length === 0) {
    return { ok: false, reason: "empty" };
  }
  if (cafe.length > 0 && shop.length > 0) {
    return { ok: false, reason: "bad_request", message: MIXED_BASKET_MSG };
  }
  const kind: OrderKind = cafe.length > 0 ? "cafe" : "shop";
  // "Online mağaza açık" is the parcel shop's switch - the one the owner
  // unticks to pause shipping for a holiday. It used to refuse every app
  // order, so the house stayed open, the live-status card said "Şu an açık",
  // and every gel-al latte came back `shop_closed`. Cafe ordering has its own
  // switches (`mobileApp.ordering`, checked by the caller) and the venue's
  // hours and manual override below.
  if (kind === "shop" && !settings.isShopOpen) {
    return { ok: false, reason: "shop_closed" };
  }
  if (!fulfillmentAllowed(kind, input.fulfillment)) {
    return {
      ok: false,
      reason: "bad_request",
      message:
        kind === "cafe"
          ? "Kafe siparişi gel-al, kurye ya da masaya servis ile teslim edilir."
          : "Mağaza siparişi kargo ile gönderilir.",
    };
  }
  // The wire schema and the use-case already hold these; the store does not
  // write a table order it cannot attribute to a table, nor a scheduled one.
  const tableCode = (input.tableCode ?? "").trim();
  if (input.fulfillment === "table") {
    if (!tableCode) {
      return { ok: false, reason: "bad_request", message: "Masa kodu gerekli." };
    }
    if (input.scheduledFor) {
      return {
        ok: false,
        reason: "bad_request",
        message: "Masaya sipariş planlanamaz; hemen hazırlanır.",
      };
    }
  }
  const scheduled = normalizeScheduledFor(input.scheduledFor, new Date());
  if (!scheduled.ok) {
    return { ok: false, reason: "bad_request", message: scheduled.message };
  }

  // Where the order is made: the table's branch, else Tuzla's (branches.ts).
  const orderBranch =
    input.fulfillment === "table" && input.branch ? input.branch : HOME_BRANCH;

  if (kind === "cafe") {
    // The order's own branch must be open (1 Ara 2026): right now with ITS
    // OWN staff override, or by its posted hours at the requested time for a
    // scheduled order (an Açık override does not reach a later hour). A
    // Marina table goes by Marina's hours and Marina's switch, which Tuzla's
    // do not reach, nor Marina's Tuzla's (venue.ts `branchClosedForOrder`).
    // Imported lazily: the venue module reads settings from this store.
    const { getBranchOverride, branchClosedForOrder } =
      await import("@/lib/mobile/venue");
    const override = await getBranchOverride(orderBranch);
    const at = scheduled.value ? new Date(scheduled.value) : null;
    const closed = branchClosedForOrder(
      orderBranch,
      settings.weeklyHours,
      override,
      at,
      new Date(),
      settings.branchHours,
    );
    if (closed) {
      return {
        ok: false,
        reason: "cafe_closed",
        branch: closed.branch,
        opensAt: closed.opensAt,
        ...(closed.manual ? { manual: true as const } : {}),
      };
    }
  }

  const customerName = input.customerName.trim() || "Üye";
  // A table order goes across the room: no address is ever written for it.
  const shippingAddress =
    input.fulfillment === "table" ? "" : input.shippingAddress.trim();
  const common = {
    status: "pending_payment" as const,
    customerName,
    customerEmail: input.customerEmail.trim().toLowerCase(),
    customerPhone: input.customerPhone.trim(),
    shippingAddress,
    internalNote: "",
    promoCode: input.promoCode,
    legalConsent: withBuyerSnapshot(input.legalConsent, {
      name: customerName,
      address: shippingAddress,
    }),
    channel: "app" as const,
    kind,
    fulfillment: input.fulfillment,
    scheduledFor: scheduled.value,
    deliveryNote: input.deliveryNote.trim().slice(0, 500),
    shipping: shippingModeFor(input.fulfillment, settings),
    invoiceBuyer: input.invoiceBuyer ?? null,
    ...(input.fulfillment === "table"
      ? {
          tableCode,
          tableName: (input.tableName ?? "").trim().slice(0, 40),
          ...(input.branch ? { branch: input.branch } : {}),
        }
      : {}),
  };
  if (kind === "cafe") {
    const cafeRes = await resolveCafeLines(
      cafe,
      settings.taxRates,
      orderBranch,
    );
    if (!cafeRes.ok) return cafeRes.result;

    const orderSeq = await nextSeq("ord");
    const orderNo = await nextSeq("orderNo");
    const orderId = slugifyId("ord", orderSeq);
    try {
      const { order, promoDropped } = await insertOrderRow(cafeRes.items, {
        orderId,
        orderNo,
        clientOrderId: input.clientOrderId,
        payWithWallet: input.payWithWallet,
        expectedTotalMinor: input.expectedTotalMinor,
        ...common,
      });
      return { ok: true, order, promoDropped };
    } catch (err) {
      if (err instanceof WalletDeclinedError) {
        return { ok: false, reason: "insufficient_balance" };
      }
      if (err instanceof WalletTotalChangedError) {
        return { ok: false, reason: "total_changed", totalMinor: err.totalMinor };
      }
      throw err;
    }
  }

  const resolveRes = await resolveOrderLines(shop.map(toPlaceOrderItem));
  if (!resolveRes.ok) return resolveRes.result;
  const { resolved } = resolveRes;

  const claimRes = await claimOrderStock(resolved);
  if (!claimRes.ok) return claimRes.result;

  // A wallet order is refused by the balance only at the insert, which is an
  // everyday outcome rather than a fault. Its stock moves are therefore
  // written AFTER the row exists: written first, a short balance would leave
  // "Uygulama siparişi #…" sales in the stock ledger for an order that never
  // existed. A card order keeps the original order of writes.
  const walletPay = input.payWithWallet === true;
  const recordMoves = (orderId: string, orderNo: number) =>
    recordOrderStockMoves(
      resolved,
      claimRes.stockAfters,
      orderId,
      `Uygulama siparişi #${orderNo}`,
      common.customerEmail,
    );

  // Same compensation as the web checkout: nothing between the claim and the
  // insert may leave stock held by an order that does not exist.
  let placed: { order: AdminOrder; promoDropped: boolean };
  try {
    const orderSeq = await nextSeq("ord");
    const orderNo = await nextSeq("orderNo");
    const orderId = slugifyId("ord", orderSeq);
    if (!walletPay) await recordMoves(orderId, orderNo);
    placed = await insertOrderRow(
      withShopNotes(shopLineItems(resolved, settings.taxRates), shop),
      {
        orderId,
        orderNo,
        clientOrderId: input.clientOrderId,
        payWithWallet: walletPay,
        expectedTotalMinor: input.expectedTotalMinor,
        ...common,
      },
    );
  } catch (err) {
    await releaseClaimedStock(resolved);
    if (err instanceof WalletDeclinedError) {
      return { ok: false, reason: "insufficient_balance" };
    }
    if (err instanceof WalletTotalChangedError) {
      return { ok: false, reason: "total_changed", totalMinor: err.totalMinor };
    }
    throw err;
  }
  if (walletPay) {
    // The order exists and is paid for: a failed audit row must not hand its
    // stock back. Logged loudly instead, for a human to add the move.
    try {
      await recordMoves(placed.order.id, placed.order.orderNo);
    } catch (err) {
      console.error(
        `[orders] stock moves of wallet order ${placed.order.id} were not recorded`,
        err,
      );
    }
  }
  return { ok: true, order: placed.order, promoDropped: placed.promoDropped };
}

// ── Payment application ───────────────────────────────────────────────────

/** Why a payment arrived but could not be applied to its order. */
export type PaymentReconcileReason =
  | "amount_mismatch"
  | "order_not_open"
  | "duplicate_payment";

export type PaymentApplyResult =
  | { ok: true; reconcile?: PaymentReconcileReason }
  | { ok: false; error: string };

/**
 * Books a payment that arrived but could not be applied to its order.
 *
 * Both cases used to end at a `console.warn`: a confirmation for an order the
 * 45-minute sweep had already cancelled was recorded, the customer was mailed
 * "ödemen alındı", and the order stayed cancelled with nobody refunding
 * anything; an amount mismatch answered the provider with a 500 it retried
 * forever. The money is real either way, so it goes into the audit log where
 * a human finds it. Nothing refunds automatically - handing the drink over or
 * giving the money back is the venue's call, not this function's.
 */
async function noteUnreconciledPayment(
  order: AdminOrder,
  input: { provider: string; providerRef: string; amountMinor: number },
  reason: PaymentReconcileReason,
): Promise<void> {
  console.error(
    `[payment] UNRECONCILED order=${order.id} orderNo=${order.orderNo} ` +
      `reason=${reason} status=${order.status} expected=${order.totalMinor} ` +
      `collected=${input.amountMinor} provider=${input.provider} ref=${input.providerRef}`,
  );
  // The flag the order list's "Dikkat" filter and the order page's red
  // banner read. The audit row below says what exactly happened; this only
  // makes sure somebody opens it.
  await setOrderAttention(order.id, reason);
  try {
    // Lazily imported: the audit module reads the admin session, and a
    // bookkeeping failure must never turn a settled payment into an error.
    const { logAudit } = await import("./audit");
    await logAudit({
      actor: "system",
      action: "update",
      entity: "order",
      entityId: order.id,
      payload: {
        event: "payment_unreconciled",
        reason,
        orderNo: order.orderNo,
        status: order.status,
        expectedMinor: order.totalMinor,
        collectedMinor: input.amountMinor,
        provider: input.provider,
        providerRef: input.providerRef,
      },
    });
  } catch (err) {
    console.error(
      `[payment] audit row for the unreconciled payment failed order=${order.id}`,
      err,
    );
  }
}

/**
 * Sets (or with "" clears) what needs a human on this order. Never throws:
 * every caller has just written something that matters more - a payment, a
 * cancel - and a flag that did not land must not undo it.
 */
export async function setOrderAttention(
  orderId: string,
  attention: OrderAttention | "",
): Promise<boolean> {
  try {
    const { error } = await getDb()
      .from(TABLES.orders)
      .update({ attention })
      .eq("id", orderId);
    if (error) throw new Error(error.message);
    return true;
  } catch (err) {
    console.error(
      `[orders] attention flag not written order=${orderId} attention=${attention}`,
      err,
    );
    return false;
  }
}

/** Is there a succeeded transaction for this order under another reference? */
async function hasOtherSucceededPayment(
  orderId: string,
  input: { provider: string; providerRef: string },
): Promise<boolean> {
  const { data, error } = await getDb()
    .from(TABLES.paymentTransactions)
    .select("provider, providerRef")
    .eq("orderId", orderId)
    .eq("status", "succeeded");
  if (error) {
    // Unknown is not "no": log it and let the caller treat the confirmation
    // as the ordinary repeated one it most likely is.
    console.error(`[payment] duplicate check failed order=${orderId}`, error);
    return false;
  }
  return (
    (data as { provider: string; providerRef: string }[] | null) ?? []
  ).some(
    (t) => t.provider !== input.provider || t.providerRef !== input.providerRef,
  );
}

/**
 * Books the wallet payment of an order the wallet paid for, through the same
 * path a card confirmation takes - `paid`, the stamp, the invite, the
 * "ödemen alındı" e-mail. Null when the wallet did not pay this order.
 *
 * The amount is the spend row's, written in the same transaction as the order
 * from the row's own total, so it always matches. Idempotent like every
 * confirmation: one `payment_transactions` row per order (`wallet_<id>`).
 */
export async function settleWalletPayment(
  orderId: string,
): Promise<PaymentApplyResult | null> {
  const spend = await walletSpendFor(orderId);
  if (!spend) return null;
  return applyPaymentSucceeded({
    orderId,
    provider: WALLET_PROVIDER,
    providerRef: walletProviderRef(orderId),
    amountMinor: spend.amountMinor,
    currency: "TRY",
    raw: { source: "wallet" },
  });
}

/** How long after `paidAt` a repeated confirmation re-offers the customer's mail. */
const PAID_NOTICE_REOFFER_MS = 24 * 60 * 60_000;

/** Order states in which a repeated confirmation may re-offer the staff mail. */
const STAFF_NOTICE_STATES: ReadonlySet<string> = new Set([
  "paid",
  "preparing",
  "shipped",
  "completed",
]);

/**
 * Hands the staff "new order" mail to `after()`: sent once the response is
 * out, never awaited by the payment and never able to fail it. Outside a
 * request (a script, a test) there is nothing to run it after, and the mail
 * is skipped rather than sent from a promise nobody waits for.
 */
function scheduleStaffNewOrderNotice(orderId: string, provider: string): void {
  try {
    after(async () => {
      try {
        // Lazily: the notice module reads this store.
        const { notifyStaffNewOrder } =
          await import("@/lib/email/staff-order-notice");
        await notifyStaffNewOrder(orderId, { provider });
      } catch (err) {
        console.error(`[staff-order-notice] order=${orderId}`, err);
      }
    });
  } catch (err) {
    console.warn(
      `[staff-order-notice] not scheduled order=${orderId}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Hands the phone notification for a status move to `after()`
 * (src/lib/push/order-push.ts): after the response, never awaited by the
 * move and never able to fail it. Outside a request there is nothing to run
 * it after, and it is skipped, like the staff mail above.
 */
function scheduleOrderStagePush(
  orderId: string,
  from: AdminOrderStatus,
  to: AdminOrderStatus,
): void {
  try {
    after(async () => {
      try {
        // Lazily: the push module reads this store.
        const { notifyOrderStage } = await import("@/lib/push/order-push");
        await notifyOrderStage(orderId, from, to);
      } catch (err) {
        console.error(`[order-push] order=${orderId}`, err);
      }
    });
  } catch (err) {
    console.warn(
      `[order-push] not scheduled order=${orderId}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Records a successful payment and advances the order to `paid`. Idempotent:
 * the unique (provider, providerRef) index makes a duplicate insert a no-op
 * (23505) and the order update is guarded on `pending_payment`. Used by the
 * dev-only mock return handler (and reusable by a real provider webhook).
 */
export async function applyPaymentSucceeded(input: {
  orderId: string;
  provider: string;
  providerRef: string;
  amountMinor: number;
  currency: string;
  raw?: unknown;
  /**
   * The provider's calendar day for the transaction, `YYYY-MM-DD`
   * (`ReturnConfirmation.trxDate`). Kept on the row so a refund does not have
   * to search the provider for it; anything else is stored as ''.
   */
  trxDate?: string;
}): Promise<PaymentApplyResult> {
  const sb = getDb();

  // What the POS actually collected, against what the order costs.
  //
  // Nothing compared the two: a notification claiming ₺1 for a ₺500 order
  // marked it paid and sent the customer a confirmation. The transaction is
  // still recorded - the money did arrive and the row is the audit trail -
  // but the order does not advance, and the mismatch is logged loudly for a
  // human, because it means either a tampered notification or a real
  // short-collection that has to be reconciled by hand.
  const order = await getOrder(input.orderId);
  if (!order) return { ok: false, error: `order ${input.orderId} not found` };
  const shortfall = order.totalMinor - input.amountMinor;
  // One lira of slack for a provider that rounds its own way.
  const amountMatches = Math.abs(shortfall) <= 100;

  const ins = await sb.from(TABLES.paymentTransactions).insert({
    orderId: input.orderId,
    provider: input.provider,
    providerRef: input.providerRef,
    status: "succeeded",
    amountMinor: input.amountMinor,
    currency: input.currency,
    raw: input.raw ?? null,
    trxDate: isoDay(input.trxDate),
    createdAt: new Date().toISOString(),
  });
  // A clean insert means this is the FIRST confirmation; a 23505 is a duplicate
  // webhook/return - used below to tell a second charge from a replay.
  const isFirstConfirmation = !ins.error;
  if (ins.error && ins.error.code !== "23505") {
    return { ok: false, error: ins.error.message };
  }
  if (!amountMatches) {
    // Answered `ok` on purpose: the transaction row above IS the record, and a
    // failure here made the provider retry a notification that can never
    // succeed. The order still does not advance - a human reconciles it.
    await noteUnreconciledPayment(order, input, "amount_mismatch");
    return { ok: true, reconcile: "amount_mismatch" };
  }

  const paidAt = new Date().toISOString();
  const upd = await sb
    .from(TABLES.orders)
    .update({ status: "paid", paidAt })
    .eq("id", input.orderId)
    .eq("status", "pending_payment")
    .select("id");
  if (upd.error) return { ok: false, error: upd.error.message };
  // Zero rows means the order was no longer pending - expired to `cancelled`
  // by the stale sweep, or already paid. Loyalty must follow a payment that
  // actually advanced the order, never a late or repeated confirmation.
  const advanced = ((upd.data as { id: string }[] | null) ?? []).length > 0;

  // Not advancing has two very different causes. Either the order had already
  // moved on (a repeated confirmation, or staff starting it early) - harmless
  // - or the stale sweep cancelled it and handed its stock back while the
  // customer was still in the bank's 3-D Secure step, in which case we are
  // holding money for an order that will never be fulfilled.
  let unreconciled: PaymentReconcileReason | null = null;
  if (!advanced) {
    const current = await getOrder(input.orderId);
    if (current?.status === "cancelled" || current?.status === "refunded") {
      unreconciled = "order_not_open";
      await noteUnreconciledPayment(
        { ...order, status: current.status },
        input,
        "order_not_open",
      );
    } else if (
      isFirstConfirmation &&
      (await hasOtherSucceededPayment(input.orderId, input))
    ) {
      // A SECOND charge, not a repeated notification: a new reference on an
      // order another succeeded transaction already paid. PayNkolay allows
      // several attempts under one clientRefCode, and the bridge page can be
      // re-submitted from the browser's Back button. This used to pass as
      // "harmless" - the customer was charged twice and mailed "ödemen
      // alındı" twice, and nobody was told.
      unreconciled = "duplicate_payment";
      await noteUnreconciledPayment(
        { ...order, status: current?.status ?? order.status },
        input,
        "duplicate_payment",
      );
    } else {
      console.warn(
        `[payment] order ${input.orderId} was not pending — loyalty skipped`,
      );
      // A repeat of the confirmation that already paid it (the same
      // transaction again: the bank's return after the webhook, a replay):
      // the staff mail is offered again. The notice's own claim makes this a
      // no-op once one was sent or is being sent, so it only ever goes out
      // here if the first attempt reached nobody, and only while the order
      // is fresh. An order staff settled by hand is not a repeat and is not
      // re-announced.
      if (
        !isFirstConfirmation &&
        current &&
        STAFF_NOTICE_STATES.has(current.status)
      ) {
        scheduleStaffNewOrderNotice(order.id, input.provider);
      }
      // The same for the customer's "ödemen alındı": if the mail of the
      // confirmation that paid the order did not get out (the provider was
      // down for both attempts, the claim was released), the bank's return
      // arriving again is the next chance. The claim in `notifyOrderPaid`
      // makes this a no-op once one was sent or is being sent. Bounded by
      // the age of the payment: a replay weeks later is not news.
      if (
        !isFirstConfirmation &&
        current &&
        STAFF_NOTICE_STATES.has(current.status) &&
        Date.now() - Date.parse(current.paidAt ?? "") <= PAID_NOTICE_REOFFER_MS
      ) {
        await notifyOrderPaid(current);
      }
    }
  }

  // Loyalty follows the payment but must never undo it: a stamp that fails to
  // land is logged, the money stays recorded.
  if (advanced) {
    await awardLoyalty({ ...order, status: "paid", paidAt }, "payment");
    // The team's "yeni sipariş" mail: after the response, once per order
    // (the notice claims it; a repeated confirmation below may re-offer it).
    scheduleStaffNewOrderNotice(order.id, input.provider);
    // The e-Arşiv row (src/lib/invoice/hook.ts): after the response, a no-op
    // while EARSIV_MODE is off; never in the payment's way. Only for a
    // payment the run cuts itself: a wallet or zero-total order is invoiced
    // by hand, and it settles from the app's routes, whose 15 s limit the
    // hook's run would outlast (the daily run sees every order anyway).
    if (automatedProvider(input.provider)) {
      scheduleInvoiceWork(order.id);
    }
  }

  // "Ödemen alındı" - the customer's only order mail before shipping - goes
  // out when, and only when, THIS confirmation moved the order to paid. Not
  // for an order the sweep cancelled while the bank was asking (the customer
  // used to be told it was on its way while the row said otherwise), not for
  // a repeated or second confirmation, never twice (`notifyOrderPaid` claims
  // its row first). It never throws into the payment that just landed.
  if (advanced) {
    await notifyOrderPaid({ ...order, status: "paid", paidAt });
  }
  return unreconciled ? { ok: true, reconcile: unreconciled } : { ok: true };
}

/**
 * Records a refund the payment provider told us about, over its webhook.
 *
 * Distinct from `refundOrder`, which is the admin *initiating* a refund. Here
 * the money has already moved at the provider, so this only has to make the
 * order reflect it: append to the refund ledger and flip the status to
 * `refunded` **only** once the refunded total reaches the order total. A
 * partial refund leaves the order in its current state, which is what the
 * admin page, the reports and the customer's own order page all read.
 *
 * Idempotent on the provider reference: a retried webhook hits the unique
 * (provider, providerRef) index and returns without touching the order again.
 *
 * The ledger row is keyed on `${providerRef}:refund`, NOT on the bare
 * reference. `payment_txn_provider_ref_key` is (provider, "providerRef") with
 * no status column, and a provider may derive the same reference for a charge
 * and for its later refund - so the bare reference collided with the succeeded
 * row that is always inserted first, every provider-side refund was mistaken
 * for a duplicate notification, and the order silently stayed `paid` while
 * the money had left. Suffixing the refund gives the two events distinct
 * identities without a migration.
 *
 * Limitation worth naming: a notification that carries no per-refund id means
 * two SEPARATE partial refunds from the provider produce the same suffixed
 * reference and only the first is recorded. Partial refunds issued from the
 * admin panel go through `refundOrder`, which is unaffected.
 */
export async function recordProviderRefund(input: {
  orderId: string;
  provider: string;
  providerRef: string;
  amountMinor: number;
  currency: string;
  raw?: unknown;
}): Promise<PaymentApplyResult> {
  const sb = getDb();
  const refundRef = `${input.providerRef}:refund`;
  const ins = await sb.from(TABLES.paymentTransactions).insert({
    orderId: input.orderId,
    provider: input.provider,
    providerRef: refundRef,
    status: "refunded",
    amountMinor: input.amountMinor,
    currency: input.currency,
    raw: input.raw ?? null,
    createdAt: new Date().toISOString(),
  });
  if (ins.error) {
    // 23505 = duplicate notification; the ledger already has this refund.
    if (ins.error.code === "23505") return { ok: true };
    return { ok: false, error: ins.error.message };
  }

  const order = await getOrder(input.orderId);
  if (!order) return { ok: false, error: "Sipariş bulunamadı." };

  const already = order.refunds.reduce((sum, r) => sum + r.amountMinor, 0);
  // Never record more than the order is worth, however the provider reports it.
  const amount = Math.min(
    Math.max(0, input.amountMinor),
    Math.max(0, order.totalMinor - already),
  );
  if (amount === 0) return { ok: true };

  const refunds = [
    ...order.refunds,
    {
      id: `rfn-${order.refunds.length + 1}-${input.providerRef}`,
      amountMinor: amount,
      reason: `Sağlayıcı iadesi (${input.provider})`,
      createdAt: new Date().toISOString(),
    },
  ];
  const fullyRefunded =
    refunds.reduce((sum, r) => sum + r.amountMinor, 0) >= order.totalMinor;

  const upd = await sb
    .from(TABLES.orders)
    .update({ refunds, status: fullyRefunded ? "refunded" : order.status })
    .eq("id", input.orderId);
  if (upd.error) return { ok: false, error: upd.error.message };
  scheduleInvoiceWork(input.orderId);
  // Same rule as the admin path: after every refund the order keeps only the
  // stamps its remaining goods earn (none once fully refunded). Without this
  // a member could farm stamps by ordering and refunding through the
  // provider, in full or in parts.
  await reverseLoyalty(
    { ...order, refunds, status: fullyRefunded ? "refunded" : order.status },
    "provider-refund",
    { full: fullyRefunded },
  );
  // The provider has already moved the money back to the card it came from.
  await notifyOrderRefunded(
    {
      ...order,
      refunds,
      status: fullyRefunded ? "refunded" : order.status,
    },
    refunds[refunds.length - 1],
    { viaCard: true },
  );
  return { ok: true };
}

/** `YYYY-MM-DD` or ''. The column never holds a half-read provider date. */
function isoDay(value: string | undefined): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? (value as string) : "";
}

/**
 * The payment a refund goes back through: the latest succeeded payment row
 * of the order - its provider reference, what was collected, and the
 * provider's day for it ('' on rows written before the column existed) so
 * the refund need not look it up.
 *
 * Manual rows (`manual:<method>`, "Ödendi olarak işaretle") are skipped: the
 * cash was taken at the counter, there is no card to send it back to, and
 * asking the POS to refund `manual-<id>` would be refused at best.
 */
export async function getOrderPaymentRef(orderId: string): Promise<{
  provider: string;
  providerRef: string;
  amountMinor: number;
  trxDate: string;
} | null> {
  const sb = getDb();
  const res = await sb
    .from(TABLES.paymentTransactions)
    .select("provider, providerRef, amountMinor, trxDate")
    .eq("orderId", orderId)
    .eq("status", "succeeded")
    .order("createdAt", { ascending: false })
    .limit(20);
  if (res.error) throw new Error(`getOrderPaymentRef: ${res.error.message}`);
  const row = (
    (res.data ?? []) as Array<{
      provider: string;
      providerRef: string;
      amountMinor?: number | null;
      trxDate?: string | null;
    }>
  ).find((r) => !isManualProvider(r.provider));
  return row
    ? {
        provider: row.provider,
        providerRef: row.providerRef,
        amountMinor: Number(row.amountMinor ?? 0),
        trxDate: isoDay(row.trxDate ?? ""),
      }
    : null;
}

/** One row of an order's payment ledger, as the order page lists it. */
export interface OrderPaymentRow {
  provider: string;
  providerRef: string;
  status: string;
  amountMinor: number;
  currency: string;
  trxDate: string;
  createdAt: string;
}

/**
 * Every payment row of an order, newest first: the card charge, a wallet
 * spend, a manual "ödendi", a provider refund. `raw` stays in the database:
 * it is the provider's own answer and has no business in a page payload.
 */
export async function listPaymentTransactions(
  orderId: string,
): Promise<OrderPaymentRow[]> {
  const res = await getDb()
    .from(TABLES.paymentTransactions)
    .select(
      "provider, providerRef, status, amountMinor, currency, trxDate, createdAt",
    )
    .eq("orderId", orderId)
    .order("createdAt", { ascending: false })
    .limit(50);
  return rows<OrderPaymentRow>(res, "listPaymentTransactions").map((r) => ({
    ...r,
    amountMinor: Number(r.amountMinor ?? 0),
    trxDate: isoDay(r.trxDate ?? ""),
  }));
}

/** One customer mail of an order (`order_notice_emails`), as the page lists it. */
export interface OrderNoticeRow {
  kind: string;
  status: string;
  error: string;
  createdAt: string;
  sentAt: string;
}

/** An order's mails, newest first: what went out, what is still sending. */
export async function listOrderNotices(
  orderId: string,
): Promise<OrderNoticeRow[]> {
  const res = await getDb()
    .from(TABLES.orderNoticeEmails)
    .select("kind, status, error, createdAt, sentAt")
    .eq("orderId", orderId)
    .order("createdAt", { ascending: false })
    .limit(50);
  return rows<OrderNoticeRow>(res, "listOrderNotices");
}

/** What the money side of an order comes to, for the rules and the page. */
export interface OrderMoney {
  /** Money was ever taken: `paidAt`, or a succeeded payment row. */
  collected: boolean;
  /**
   * What the succeeded payment rows add up to; null when there are none (a
   * counter sale entered as paid). Caps every refund (`refundCapMinor`).
   */
  collectedMinor: number | null;
  /** Where a refund would go now (`refundDestinationFor`). */
  destination: RefundDestination;
}

function moneyFrom(
  order: Pick<AdminOrder, "paidAt">,
  succeeded: ReadonlyArray<{ provider: string; amountMinor: number }>,
): OrderMoney {
  const refundVia = succeeded.find((r) => !isManualProvider(r.provider));
  return {
    collected: Boolean(order.paidAt) || succeeded.length > 0,
    collectedMinor:
      succeeded.length > 0
        ? succeeded.reduce((sum, r) => sum + Number(r.amountMinor ?? 0), 0)
        : null,
    destination: refundDestinationFor(refundVia?.provider ?? null),
  };
}

/** The order's money facts, from its payment rows (newest first). */
export function orderMoneyFromRows(
  order: Pick<AdminOrder, "paidAt">,
  transactions: ReadonlyArray<OrderPaymentRow>,
): OrderMoney {
  return moneyFrom(
    order,
    transactions.filter((t) => t.status === "succeeded"),
  );
}

/** The order's money facts, read now. */
export async function orderMoney(order: AdminOrder): Promise<OrderMoney> {
  const res = await getDb()
    .from(TABLES.paymentTransactions)
    .select("provider, amountMinor, createdAt")
    .eq("orderId", order.id)
    .eq("status", "succeeded")
    .order("createdAt", { ascending: false })
    .limit(50);
  if (res.error) throw new Error(`orderMoney: ${res.error.message}`);
  return moneyFrom(
    order,
    (res.data ?? []) as Array<{ provider: string; amountMinor: number }>,
  );
}

/**
 * The money facts of a page of orders in one query, for the list's row
 * menus (which cancel needs the refund role, which can be refunded).
 */
export async function listOrderMoney(
  orders: readonly AdminOrder[],
): Promise<Map<string, OrderMoney>> {
  const out = new Map<string, OrderMoney>();
  if (orders.length === 0) return out;
  const res = await getDb()
    .from(TABLES.paymentTransactions)
    .select("orderId, provider, amountMinor, createdAt")
    .in(
      "orderId",
      orders.map((o) => o.id),
    )
    .eq("status", "succeeded")
    .order("createdAt", { ascending: false });
  const byOrder = new Map<
    string,
    Array<{ provider: string; amountMinor: number }>
  >();
  for (const r of rows<{
    orderId: string;
    provider: string;
    amountMinor: number;
  }>(res, "listOrderMoney")) {
    const list = byOrder.get(r.orderId) ?? [];
    list.push(r);
    byOrder.set(r.orderId, list);
  }
  for (const o of orders) out.set(o.id, moneyFrom(o, byOrder.get(o.id) ?? []));
  return out;
}

export type OrderTransition =
  "start_preparing" | "mark_shipped" | "complete" | "cancel" | "mark_paid";

const TRANSITION_MAP: Record<
  OrderTransition,
  {
    from: AdminOrderStatus[];
    to: AdminOrderStatus;
  }
> = {
  mark_paid: { from: ["pending_payment"], to: "paid" },
  start_preparing: { from: ["paid", "pending_payment"], to: "preparing" },
  mark_shipped: { from: ["preparing", "paid"], to: "shipped" },
  complete: { from: ["shipped", "preparing"], to: "completed" },
  cancel: {
    from: ["pending_payment", "paid", "preparing", "shipped"],
    to: "cancelled",
  },
};

/**
 * The column that dates each stage. `paid` is absent because `paidAt` is only
 * written when the transition actually settles the order (see `settles`
 * below); a card payment stamped it long before staff touched the panel.
 */
const STAGE_INSTANT_COLUMN: Partial<
  Record<AdminOrderStatus, "preparingAt" | "shippedAt" | "completedAt">
> = {
  preparing: "preparingAt",
  shipped: "shippedAt",
  completed: "completedAt",
};

export function availableTransitions(
  status: AdminOrderStatus,
): OrderTransition[] {
  return (
    Object.entries(TRANSITION_MAP) as Array<
      [OrderTransition, (typeof TRANSITION_MAP)[OrderTransition]]
    >
  )
    .filter(([, { from }]) => from.includes(status))
    .map(([t]) => t);
}

export interface TransitionResult {
  ok: boolean;
  order?: AdminOrder;
  error?: string;
  /** The customer mail this move triggered: paid, shipped or cancelled. */
  mail?: OrderNoticeOutcome;
  /** A cancel's stock and coupon release (absent when it did not run). */
  release?: InventoryRelease;
  /** Something that did not go through after the status moved. */
  warnings?: string[];
}

/** What giving an order's inventory back came to. */
export interface InventoryRelease {
  /** This call released; false when an earlier call already had. */
  released: boolean;
  /** Units credited back to stock. */
  units: number;
  /** The lines credited, for the stock movement log. */
  lines: ReleasedLine[];
}

/** One line `release_order_inventory` / `restock_order_lines` credited. */
export interface ReleasedLine {
  index: number;
  productId: string;
  productName: string;
  qty: number;
  stockAfter: number;
}

/**
 * One stock movement per credited line. Best-effort: the stock itself was
 * credited in the same SQL transaction as the claim, and a log row that did
 * not land must not turn that into an error.
 */
async function recordReleasedMoves(
  order: Pick<AdminOrder, "id" | "orderNo">,
  lines: readonly ReleasedLine[],
  reason: StockMoveReason,
  note: string,
  actor: string,
): Promise<void> {
  for (const line of lines) {
    try {
      await recordStockMove({
        productId: line.productId,
        productName: line.productName,
        delta: line.qty,
        stockAfter: line.stockAfter,
        reason,
        note,
        orderId: order.id,
        actor,
      });
    } catch (err) {
      console.error(
        `[orders] stock move not logged order=${order.id} product=${line.productId}`,
        err,
      );
    }
  }
}

function releasedLines(data: unknown): ReleasedLine[] {
  const lines = (data as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(lines)) return [];
  return lines.map((l: Record<string, unknown>) => ({
    index: Number(l.index ?? -1),
    productId: String(l.productId ?? ""),
    productName: String(l.productName ?? ""),
    qty: Number(l.qty ?? 0),
    stockAfter: Number(l.stockAfter ?? 0),
  }));
}

/**
 * Gives back everything an order took, when it will never be fulfilled.
 *
 * Placing an order claims stock, burns the customer's single-use coupon and
 * takes one use of a promo code - all before payment, so nothing can be
 * double-spent while the customer is on the POS page. Cancelling used to
 * reverse none of it: a cancelled order held its stock forever (the shop read
 * as sold out while the shelf was full), and the customer's coupon was gone
 * for an order they never paid for.
 *
 * The claim (`stockReleasedAt`) and the stock credit are ONE SQL function
 * (`release_order_inventory`). They used to be two statements: when the
 * credit failed, the marker was already set, the order already cancelled,
 * and the stock was never given back by anything. Now a failure leaves the
 * marker empty, and "Stoğu geri al" on the order page runs this again.
 *
 * Every line is credited what it has not given back yet - a line marked
 * "İptal" on its own changes no stock, so skipping cancelled lines lost
 * them. `restock: false` (a parcel already with the carrier) claims the
 * marker and gives the coupon back, but no units.
 */
async function releaseOrderInventory(
  order: AdminOrder,
  {
    restock = true,
    actor = "system",
  }: { restock?: boolean; actor?: string } = {},
): Promise<InventoryRelease> {
  const now = new Date().toISOString();
  const { data, error, status } = await getDb().rpc<unknown>(
    "release_order_inventory",
    { p_order_id: order.id, p_restock: restock, p_now: now },
  );
  if (error) raiseDbError("releaseOrderInventory", error, status);
  // NULL: another call already released this order.
  if (!data) return { released: false, units: 0, lines: [] };
  const lines = releasedLines(data);
  await recordReleasedMoves(
    order,
    lines,
    "order_cancelled",
    `Sipariş #${order.orderNo} iptal edildi`,
    actor,
  );

  if (order.promoCode) {
    // A personal coupon is returned to its owner; a shared promo gets its use
    // back. Only one of the two can have been applied.
    const returned = order.customerEmail
      ? await releaseCustomerCoupon(
          order.promoCode,
          order.customerEmail,
          order.orderNo,
        )
      : false;
    if (!returned) await releasePromoUsage(order.promoCode);
    else await settleLoyaltyAfterRelease(order.customerEmail, order.orderNo);
  }
  return {
    released: true,
    units: lines.reduce((sum, l) => sum + l.qty, 0),
    lines,
  };
}

/**
 * "Stoğu geri al": the release of a cancelled order whose first attempt did
 * not go through (the marker is still empty). A no-op for any other order.
 */
export async function retryOrderRelease(
  id: string,
  actor: string,
): Promise<
  { ok: true; release: InventoryRelease } | { ok: false; error: string }
> {
  await ensureSeed();
  const order = await getOrder(id);
  if (!order) return { ok: false, error: "Sipariş bulunamadı." };
  if (order.status !== "cancelled" || order.stockReleasedAt) {
    return { ok: false, error: "Bu siparişin stoğu zaten geri alınmış." };
  }
  return { ok: true, release: await releaseOrderInventory(order, { actor }) };
}

/**
 * Gives chosen lines back to stock (the refund modal's "stoğa geri al"):
 * `[{index, qty}]`, each capped by the SQL at what that line has not given
 * back yet, so two refunds of one line cannot both credit it.
 */
export async function restockOrderLines(
  order: Pick<AdminOrder, "id" | "orderNo">,
  lines: ReadonlyArray<{ index: number; qty: number }>,
  actor: string,
): Promise<ReleasedLine[]> {
  if (lines.length === 0) return [];
  const { data, error, status } = await getDb().rpc<unknown>(
    "restock_order_lines",
    {
      p_order_id: order.id,
      p_lines: lines.map((l) => ({ index: l.index, qty: l.qty })),
      p_now: new Date().toISOString(),
    },
  );
  if (error) raiseDbError("restockOrderLines", error, status);
  const credited = releasedLines(data);
  await recordReleasedMoves(
    order,
    credited,
    "refund_restock",
    `Sipariş #${order.orderNo} iadesi`,
    actor,
  );
  return credited;
}

/**
 * A coupon handed back by an order that was never paid is unused again. If
 * it is a free drink or a milestone gift whose stamps a refund or a cancel
 * took back while this order held it, the settlement then could not take it
 * (a held coupon reads as used) and left the debt on the ledger. Settle
 * again now, or the member keeps a reward for stamps they no longer have.
 * A no-op when nothing is owed.
 *
 * Lazily imported and best-effort, like the other loyalty hooks: the cancel
 * must go through whatever happens here.
 */
async function settleLoyaltyAfterRelease(
  email: string,
  orderNo: number,
): Promise<void> {
  try {
    const { settleLoyaltyDebt } = await import("@/lib/mobile/loyalty");
    await settleLoyaltyDebt(email);
  } catch (err) {
    console.error(
      `[loyalty] settlement after coupon release failed orderNo=${orderNo}`,
      err,
    );
  }
}

/**
 * Moves an order one step through the machine, and does what the step owes:
 * a cancel gives the inventory back, takes the stamps back and tells the
 * buyer; settling by hand stamps and mails "ödemen alındı"; shipping mails
 * the tracking number. The result says which mail went out (`mail`) and
 * what the release came to, so the panel can tell the operator.
 *
 * `restock: false` cancels without crediting stock (a parcel that already
 * left). Everything after the status write is best-effort and reported in
 * `warnings`: the status HAS moved, and an error there used to drop the
 * operator on the error page with the stamps and the mail never handled.
 *
 * `paymentReceived`: "Hazırlamaya başla" on an UNPAID order settles it
 * (paidAt, the stamp, "ödemen alındı"). The button never said so, so the
 * move is refused unless the caller says the money was taken.
 *
 * `expectStatus`: the status the caller decided from (lib/admin/order-ops.ts
 * reads the order, its money and the role first). Without it a payment that
 * landed in between was cancelled from `paid` by a decision made for an
 * unpaid order: no refund role asked, no "iade bekliyor" flag.
 */
export async function transitionOrder(
  id: string,
  transition: OrderTransition,
  opts: {
    restock?: boolean;
    actor?: string;
    paymentReceived?: boolean;
    expectStatus?: AdminOrderStatus;
  } = {},
): Promise<TransitionResult> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getOrder(id);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  const map = TRANSITION_MAP[transition];
  if (!map) return { ok: false, error: "Geçersiz işlem." };
  if (opts.expectStatus && existing.status !== opts.expectStatus) {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  if (!map.from.includes(existing.status)) {
    return {
      ok: false,
      error: `Bu işlem "${ORDER_STATUS_LABELS[existing.status] ?? existing.status}" durumundaki siparişte yapılamaz.`,
    };
  }
  if (
    transition === "start_preparing" &&
    existing.status === "pending_payment" &&
    opts.paymentReceived !== true
  ) {
    return {
      ok: false,
      error:
        'Ödemesi alınmamış sipariş hazırlanamaz. Önce "Ödendi olarak işaretle".',
    };
  }
  // Settling by hand is still settling. "Ödendi olarak işaretle" - the cash
  // pickup paid at the counter - used to write the status column and nothing
  // else: no `paidAt`, and no stamp, while the app told the member their app
  // cafe order had earned one. Same for staff who skip straight to
  // "Hazırlanıyor" on an unpaid order.
  const settles =
    !existing.paidAt &&
    existing.status === "pending_payment" &&
    (map.to === "paid" || map.to === "preparing");
  const paidAt = new Date().toISOString();
  // The instant this stage was reached. Only stamped the first time, so
  // re-reaching a stage (paid → preparing → paid is not possible, but
  // shipped → completed → shipped by hand would be) keeps the original.
  const stageColumn = STAGE_INSTANT_COLUMN[map.to];
  const patch: Record<string, string> = { status: map.to };
  if (settles) patch.paidAt = paidAt;
  if (stageColumn && !existing[stageColumn]) patch[stageColumn] = paidAt;
  // Conditional on the status the decision above was made from. A click on a
  // stale screen used to overwrite whatever had happened since - a payment
  // the POS lookup booked, or the sweep's cancel whose stock was already
  // handed back, which a "Hazırlanıyor" then revived with nothing on the
  // shelf behind it.
  const moved = rows<{ id: string }>(
    await sb
      .from(TABLES.orders)
      .update(patch)
      .eq("id", id)
      .eq("status", existing.status)
      .select("id"),
    "transitionOrder",
  );
  if (moved.length === 0) {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  const warnings: string[] = [];
  let mail: OrderNoticeOutcome | undefined;
  let release: InventoryRelease | undefined;
  if (map.to === "cancelled") {
    try {
      release = await releaseOrderInventory(existing, {
        restock: opts.restock !== false,
        actor: opts.actor,
      });
    } catch (err) {
      // The SQL function rolled back whole: the marker is still empty and
      // "Stoğu geri al" on the order page tries again.
      console.error(`[orders] release after cancel failed order=${id}`, err);
      warnings.push(
        "stok ve kupon geri alınamadı, 'Stoğu geri al' ile tekrar dene",
      );
    }
    await reverseLoyalty(existing, "cancelled", { full: true });
    mail = await noticeCancelled(
      { ...existing, status: "cancelled" },
      {
        unpaidAttempt:
          existing.status === "pending_payment" && !existing.paidAt,
      },
    );
  } else if (settles) {
    // Idempotent on the order id, so a later payment webhook for the same
    // order does not hand out a second stamp.
    await awardLoyalty({ ...existing, status: map.to, paidAt }, "transition");
    // Settled by hand is paid all the same: the customer's one order mail
    // goes out now, once (a later POS confirmation finds it claimed).
    mail = await notifyOrderPaid({ ...existing, status: map.to, paidAt });
  }
  const nextOrder = { ...existing, ...patch, status: map.to };
  // Paid, ready/served/handed over, completed or cancelled: the e-Arşiv run
  // looks at the order after the response (a no-op while EARSIV_MODE is
  // off; it never delays or fails the transition).
  scheduleInvoiceWork(id);
  // "Kargoya ver" after the tracking number was typed: the parcel has left,
  // and this is the moment the buyer is owed the number. Sent once per
  // number, so the tracking form having sent it already is a no-op here.
  if (map.to === "shipped") mail = await notifyOrderShipped(nextOrder);
  scheduleOrderStagePush(id, existing.status, map.to);
  return {
    ok: true,
    order: nextOrder,
    ...(mail ? { mail } : {}),
    ...(release ? { release } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

/**
 * The seller's cancellation, told to the buyer (a shop order only; see
 * `order-notices.ts`). Whether money was taken decides which sentence the
 * mail carries: the refund to come, or "no payment on record". A failed
 * lookup says neither rather than guess about somebody's card.
 */
async function noticeCancelled(
  order: AdminOrder,
  { unpaidAttempt = false }: { unpaidAttempt?: boolean } = {},
): Promise<OrderNoticeOutcome> {
  if (!cancelNoticeDue(order)) return "not_due";
  let collected: boolean | null = Boolean(order.paidAt) || null;
  if (collected === null) {
    try {
      collected = await orderWasCollected(order);
    } catch (err) {
      console.error(
        `[order-notice] payment lookup failed order=${order.id}; the cancellation mail stays silent on payment`,
        err,
      );
    }
  }
  // An attempt whose payment never completed was never an order for the
  // customer: no mail went out for it (orders are mailed once paid,
  // `notifyOrderPaid`) and it is not in their profile. Cancelling it says
  // nothing - unless the POS shows money was taken after all, which the
  // customer must hear about.
  if (unpaidAttempt && collected !== true) return "not_due";
  return notifyOrderCancelled(order, { collected });
}

/**
 * Awards the stamp a paid app cafe order earns, and settles the invite that
 * order was the first of.
 *
 * Lazily imported because the loyalty module reads orders from this one (a
 * static import would be a cycle), and best-effort because a stamp that fails
 * to land must never undo a payment. The hook is idempotent on the order id,
 * so a retried webhook - or a webhook arriving after staff already marked the
 * order paid - is harmless.
 */
async function awardLoyalty(order: AdminOrder, why: string): Promise<void> {
  try {
    const { onOrderPaid } = await import("@/lib/mobile/loyalty");
    await onOrderPaid(order);
  } catch (err) {
    console.error(
      `[loyalty] onOrderPaid failed order=${order.id} orderNo=${order.orderNo} (${why})`,
      err,
    );
  }
}

/**
 * Takes back the stamps an app order no longer earns: all of them when the
 * order is undone (`full`), otherwise the ones its refunds took the goods
 * below (`onOrderReversed` re-derives the target from `order.refunds`, so the
 * caller passes the order with the refund it just recorded).
 *
 * Best-effort and lazily imported for the same reasons the earning hook is:
 * loyalty reads orders from this module, and a bookkeeping failure must not
 * block the refund itself.
 */
async function reverseLoyalty(
  order: AdminOrder,
  why: string,
  opts: { full: boolean },
): Promise<void> {
  try {
    const { onOrderReversed } = await import("@/lib/mobile/loyalty");
    await onOrderReversed(order, opts);
  } catch (err) {
    console.error(
      `[loyalty] reversal failed order=${order.id} orderNo=${order.orderNo} (${why})`,
      err,
    );
  }
}

export async function setOrderInternalNote(
  id: string,
  note: string,
): Promise<AdminOrder | null> {
  await ensureSeed();
  const sb = getDb();
  const trimmed = note.slice(0, 2000);
  const existing = await getOrder(id);
  if (!existing) return null;
  check(
    await sb.from(TABLES.orders).update({ internalNote: trimmed }).eq("id", id),
    "setOrderInternalNote",
  );
  return { ...existing, internalNote: trimmed };
}

/** The statuses whose parcel has left: the tracking form corrects these only. */
export const TRACKING_EDITABLE_STATUSES: readonly AdminOrderStatus[] = [
  "shipped",
  "completed",
];

export type TrackingWrite =
  | { ok: true; order: AdminOrder; mail: OrderNoticeOutcome }
  | { ok: false; error: string };

/**
 * Corrects the carrier or the tracking number of a parcel that has already
 * left. A new number is a new "kargoya verildi" mail (one per number); the
 * same number saved again is not. `mail` says which.
 *
 * Refused on any other status: the form used to be open on unpaid,
 * cancelled and refunded orders, a number typed there stamped `shippedAt`
 * and the app showed "Kargoda" for an order that will never ship. Before
 * the parcel leaves, "Kargoya ver" takes the number and moves the status in
 * one step (`shipParcel`). The write is conditional on the status it read.
 */
export async function setOrderTracking(
  id: string,
  trackingNumber: string,
  carrier: string,
): Promise<TrackingWrite> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getOrder(id);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  if (!TRACKING_EDITABLE_STATUSES.includes(existing.status)) {
    return {
      ok: false,
      error:
        'Kargo bilgisi yalnız yola çıkmış siparişte düzeltilir. Önce "Kargoya ver".',
    };
  }
  const tn = trackingNumber.trim().slice(0, 120);
  const ca = carrier.trim().slice(0, 80);
  if (!tn) return { ok: false, error: "Takip numarasını yaz." };
  const shippedAt = existing.shippedAt || new Date().toISOString();
  const written = rows<{ id: string }>(
    await sb
      .from(TABLES.orders)
      .update({ trackingNumber: tn, carrier: ca, shippedAt })
      .eq("id", id)
      .eq("status", existing.status)
      .select("id"),
    "setOrderTracking",
  );
  if (written.length === 0) {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  const updated = { ...existing, trackingNumber: tn, carrier: ca, shippedAt };
  // A corrected number is a new notice for the buyer; a re-save of the same
  // number is not (one mail per number, `shipmentNoticeKind`).
  const mail = await notifyOrderShipped(updated);
  return { ok: true, order: updated, mail };
}

/**
 * "Kargoya ver" for a parcel: the carrier and the tracking number, then
 * the move to `shipped`, in one step - the number is what the buyer's
 * "kargoya verildi" mail carries, and shipping without it sent no mail and
 * showed "Kargoda" in the app with nothing to track.
 *
 * The number is written first, guarded on the status the decision was made
 * from; `transitionOrder` then stamps `shippedAt` and sends the one mail.
 * If the move is refused (the order changed meanwhile), the old values are
 * put back so a preparing order does not carry a number.
 */
export async function shipParcel(
  id: string,
  input: { carrier: string; trackingNumber: string; actor?: string },
): Promise<TransitionResult> {
  await ensureSeed();
  const existing = await getOrder(id);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  if (!TRANSITION_MAP.mark_shipped.from.includes(existing.status)) {
    return {
      ok: false,
      error: `Bu işlem "${ORDER_STATUS_LABELS[existing.status] ?? existing.status}" durumundaki siparişte yapılamaz.`,
    };
  }
  const tn = input.trackingNumber.trim().slice(0, 120);
  const ca = input.carrier.trim().slice(0, 80);
  if (!tn) return { ok: false, error: "Takip numarasını yaz." };
  const written = rows<{ id: string }>(
    await getDb()
      .from(TABLES.orders)
      .update({ trackingNumber: tn, carrier: ca })
      .eq("id", id)
      .eq("status", existing.status)
      .select("id"),
    "shipParcel",
  );
  if (written.length === 0) {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  const res = await transitionOrder(id, "mark_shipped", { actor: input.actor });
  if (!res.ok) {
    try {
      check(
        await getDb()
          .from(TABLES.orders)
          .update({
            trackingNumber: existing.trackingNumber ?? "",
            carrier: existing.carrier ?? "",
          })
          .eq("id", id)
          .eq("status", existing.status),
        "shipParcel.revert",
      );
    } catch (err) {
      console.error(`[orders] tracking not reverted order=${id}`, err);
    }
  }
  return res;
}

/** What the Geliver webhook's write came to - the route answers each differently. */
export type ShipmentWrite =
  | { outcome: "applied"; order: AdminOrder }
  | { outcome: "stale"; order: AdminOrder }
  | { outcome: "unknown" };

/**
 * The carrier's own milestone, written by the Geliver webhook.
 *
 * Addressed by TRACKING NUMBER rather than by order id, because that is the
 * only identifier Geliver and this database share - the köşk's order id never
 * leaves this side. Should two orders ever carry the same number (a panel
 * typo), the NEWEST one is the parcel's: `maybeSingle` used to answer that
 * case with a PGRST116 error that read as "no order", so the update was
 * dropped with a 200 and nobody knew.
 *
 * `outcome: "unknown"` - no order carries that number. Not an error: a parcel
 * the köşk did not send is somebody else's webhook, and the route answers 200
 * either way so the sender stops retrying.
 *
 * `outcome: "stale"` - the event is OLDER than what is already stored.
 * Webhooks are not delivered in order: a retried SHIPPED can land after the
 * DELIVERED that followed it, and writing it would move the parcel backwards
 * on the phone. Decided in `isStaleShipmentEvent` (pure, tested); when
 * either side has no timestamp the event is applied, because "cannot prove it
 * is old" must not become "silently dropped".
 *
 * It deliberately does NOT move `orders.status`. Whether a delivered parcel
 * completes the order is the shop owner's decision in /admin/siparisler, and a
 * carrier's scan is not authority to close a sale - a parcel marked delivered
 * to a neighbour is still an open order.
 */
export async function setOrderShipmentStatus(
  trackingNumber: string,
  status: string,
  trackingUrl: string,
  updatedAt: string,
): Promise<ShipmentWrite> {
  await ensureSeed();
  const sb = getDb();
  const tn = trackingNumber.trim().slice(0, 120);
  if (!tn) return { outcome: "unknown" };
  const res = await sb
    .from(TABLES.orders)
    .select("*")
    .eq("trackingNumber", tn)
    .order("createdAt", { ascending: false })
    .limit(1);
  check(res, "setOrderShipmentStatus.lookup");
  const existing = ((res.data ?? []) as AdminOrder[])[0];
  if (!existing) return { outcome: "unknown" };

  const incomingAt = updatedAt.trim().slice(0, 40);
  if (isStaleShipmentEvent(existing.shipmentUpdatedAt ?? "", incomingAt)) {
    return { outcome: "stale", order: existing };
  }
  const patch = {
    shipmentStatus: status.trim().slice(0, 40),
    // An empty url never blanks one the panel already holds: Geliver sends
    // the page when it has one and says nothing when it does not.
    trackingUrl:
      trackingUrl.trim().slice(0, 500) || (existing.trackingUrl ?? ""),
    // The carrier's own instant when it sent one; the moment we heard it
    // otherwise - never "", or the next event could not be ordered against it.
    shipmentUpdatedAt: incomingAt || new Date().toISOString(),
  };
  check(
    await sb.from(TABLES.orders).update(patch).eq("id", existing.id),
    "setOrderShipmentStatus",
  );
  const updated = { ...existing, ...patch };
  // The carrier's own word that it has the parcel. Usually the panel's
  // tracking form got there first and this is a replay of the same number
  // (one notice per number); when it did not, this is the one that tells
  // the buyer, and it can carry the carrier's page.
  if (isHandedOver(patch.shipmentStatus)) await notifyOrderShipped(updated);
  return { outcome: "applied", order: updated };
}

export interface OrderDetailsInput {
  customerName: string;
  /** Left out: the stored e-mail stays (the form did not offer the field). */
  customerEmail?: string;
  customerPhone: string;
  shippingAddress: string;
}

export type OrderDetailsResult =
  | { ok: true; before: AdminOrder; order: AdminOrder }
  | { ok: false; error: string };

/**
 * Whether loyalty stamps or a member coupon are filed under this order's
 * e-mail. A cancel or refund finds them by the order's e-mail as it is
 * then (`onOrderReversed`, `releaseCustomerCoupon`), so an order moved to
 * another address left them with the old one and took back nothing: the
 * member kept the stamps of a refunded order, and a spent coupon was never
 * given back (admin audit ORD-16).
 *
 * A paid app cafe order that earns a stamp counts before its row is there:
 * the stamp is written just after the payment, under the e-mail the order
 * had then. A coupon is claimed when the order is placed, unpaid ones too.
 */
export async function orderEmailLedgerHeld(
  order: AdminOrder,
): Promise<boolean> {
  const paid = Boolean(order.paidAt) || order.status !== "pending_payment";
  if (
    paid &&
    orderChannel(order) === "app" &&
    orderKind(order) === "cafe" &&
    earnsStamp(order)
  ) {
    return true;
  }
  const sb = getDb();
  const stamps = rows<{ id: string }>(
    await sb
      .from(TABLES.loyaltyStamps)
      .select("id")
      .eq("orderId", order.id)
      .limit(1),
    "orderEmailLedgerHeld.stamps",
  );
  if (stamps.length > 0) return true;
  if (!order.promoCode || !(order.orderNo > 0)) return false;
  const coupons = rows<{ id: string }>(
    await sb
      .from(TABLES.customerCoupons)
      .select("id")
      .eq("redeemedOrderNo", order.orderNo)
      .limit(1),
    "orderEmailLedgerHeld.coupon",
  );
  return coupons.length > 0;
}

/**
 * Admin edit of an order's customer + delivery fields (no totals change).
 *
 * `refuse` is asked about the order as stored and stops the save with its
 * answer (who may change the e-mail, a closed order: lib/admin/
 * order-details.ts). An e-mail that would leave stamps or a member coupon
 * under the old address is refused here whoever asks
 * (`orderEmailLedgerHeld`). The write is conditional on the status and
 * e-mail those answers were given for, so an order completed, paid or moved
 * in between is "changed", never overwritten. `before` is the order as it
 * was: the caller's audit row keeps the old values.
 */
export async function updateOrderDetails(
  id: string,
  input: OrderDetailsInput,
  refuse?: (existing: AdminOrder) => string | null,
): Promise<OrderDetailsResult> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getOrder(id);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  const refusal = refuse?.(existing) ?? null;
  if (refusal) return { ok: false, error: refusal };
  if (
    emailMovesLedger(existing.customerEmail, input.customerEmail) &&
    (await orderEmailLedgerHeld(existing))
  ) {
    return { ok: false, error: ORDER_DETAILS_MESSAGES.emailLedger };
  }
  const update = {
    customerName: input.customerName.trim().slice(0, 120),
    ...(input.customerEmail !== undefined
      ? { customerEmail: input.customerEmail.trim().slice(0, 160) }
      : {}),
    customerPhone: input.customerPhone.trim().slice(0, 40),
    shippingAddress: input.shippingAddress.trim().slice(0, 600),
  };
  const written = rows<{ id: string }>(
    await sb
      .from(TABLES.orders)
      .update(update)
      .eq("id", id)
      .eq("status", existing.status)
      .eq("customerEmail", existing.customerEmail ?? "")
      .select("id"),
    "updateOrderDetails",
  );
  if (written.length === 0) {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  return { ok: true, before: existing, order: { ...existing, ...update } };
}

/**
 * One line's status ("Bekliyor", "Hazır", "İptal"), written in place by
 * `set_order_item_status`, and only while the order is live (paid,
 * preparing, shipped, completed). Null when refused: an unknown order or
 * line, or an order that is unpaid, cancelled or refunded.
 *
 * The line's stock is not touched: an "İptal" line is given back when the
 * order is cancelled (`release_order_inventory` credits every line), or
 * from the refund modal.
 */
export async function setOrderItemStatus(
  orderId: string,
  itemIndex: number,
  status: AdminOrderItemStatus,
): Promise<AdminOrder | null> {
  await ensureSeed();
  if (!Number.isInteger(itemIndex) || itemIndex < 0) return null;
  const existing = await getOrder(orderId);
  if (!existing) return null;
  const {
    data,
    error,
    status: httpStatus,
  } = await getDb().rpc<AdminOrderItem[] | null>("set_order_item_status", {
    p_order_id: orderId,
    p_index: itemIndex,
    p_status: status,
    p_allowed: [...ITEM_EDITABLE_ORDER_STATUSES],
  });
  if (error) raiseDbError("setOrderItemStatus", error, httpStatus);
  if (!data) return null;
  return { ...existing, items: data };
}

/**
 * "Ödendi olarak işaretle": the money was taken outside the POS (cash at the
 * counter, the counter's card terminal, a bank transfer).
 *
 * A `manual:<method>` payment row is written FIRST, so a card payment that
 * lands afterwards for the same order (the customer was still on the bank's
 * 3-D Secure page) meets an order another succeeded payment already paid,
 * and is flagged as a duplicate charge instead of passing as a harmless
 * repeat. Refunds skip manual rows (`getOrderPaymentRef`): that money goes
 * back by hand. If the move to `paid` is then refused, the row is taken
 * back. The POS check for a card order is the caller's (order-ops.ts).
 */
/**
 * The `manual:<method>` payment row of money taken outside the POS, for the
 * order's whole total. `error` is null once the row is there (a 23505 is an
 * earlier attempt's row, which stands for this one). Shared by "Ödendi
 * olarak işaretle" and a manual order that starts paid.
 */
async function insertManualPaymentRow(
  order: Pick<AdminOrder, "id" | "totalMinor">,
  method: ManualPaymentMethod,
  actor?: string,
): Promise<{ provider: string; providerRef: string; error: string | null }> {
  const provider = `${MANUAL_PROVIDER_PREFIX}${method}`;
  const providerRef = `manual-${order.id}`;
  const ins = await getDb()
    .from(TABLES.paymentTransactions)
    .insert({
      orderId: order.id,
      provider,
      providerRef,
      status: "succeeded",
      amountMinor: order.totalMinor,
      currency: "TRY",
      raw: { source: "admin", method, actor: actor ?? "" },
      trxDate: "",
      createdAt: new Date().toISOString(),
    });
  const error =
    ins.error && ins.error.code !== "23505" ? ins.error.message : null;
  return { provider, providerRef, error };
}

export async function markOrderPaidManually(
  id: string,
  method: ManualPaymentMethod,
  actor?: string,
): Promise<TransitionResult> {
  await ensureSeed();
  const existing = await getOrder(id);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  if (existing.status !== "pending_payment") {
    return {
      ok: false,
      error: "Sipariş bu arada değişti. Sayfa yenilendi, tekrar bak.",
    };
  }
  const { provider, providerRef, error } = await insertManualPaymentRow(
    existing,
    method,
    actor,
  );
  if (error) {
    return { ok: false, error: `Ödeme kaydı yazılamadı: ${error}` };
  }
  const res = await transitionOrder(id, "mark_paid", { actor });
  if (!res.ok) {
    try {
      check(
        await getDb()
          .from(TABLES.paymentTransactions)
          .delete()
          .eq("orderId", id)
          .eq("provider", provider)
          .eq("providerRef", providerRef),
        "markOrderPaidManually.undo",
      );
    } catch (err) {
      console.error(
        `[orders] manual payment row left behind order=${id}; the order was not marked paid`,
        err,
      );
    }
  }
  return res;
}

/** What asking the POS about a pending order came to. */
export type PosCheckVerdict =
  | PendingVerdict
  /** The order is not waiting for a payment (any more). */
  | "not_pending"
  /** A manual order: there is no POS payment to ask about. */
  | "manual";

/**
 * Asks the POS whether this pending order was paid after all, and books the
 * payment when it was ("POS'tan kontrol et", and before an admin cancel or
 * a manual "ödendi" - CLAUDE.md rule 29: an unreachable POS is never "not
 * paid").
 *
 * `purpose: "cancel"` reads a payment of the WRONG amount as unpaid, the way
 * the sweep does: the order cannot go ahead, it is cancelled, and the money
 * shows as collected so it can be refunded. For "pay", the same case is
 * "unknown": a manual "ödendi" on top of a wrong card charge is wrong.
 */
export async function checkOrderWithPos(
  order: AdminOrder,
  purpose: "check" | "pay" | "cancel" = "check",
): Promise<PosCheckVerdict> {
  if (order.status !== "pending_payment") return "not_pending";
  if (order.source === "manual") return "manual";
  const provider = await lookupProvider();
  // No provider could be built: nobody was asked, so nothing is known.
  if (!provider) return "unknown";
  return purpose === "cancel"
    ? settlePendingFromProvider(order, provider)
    : checkPendingOrderPaid(order, provider);
}

export interface RefundInput {
  amountMinor: number;
  reason: string;
  /** The refund modal's one-time token (`AdminRefund.token`). */
  token?: string;
  /** Where the money goes, as the server decided (`orderMoney`). */
  destination?: RefundDestination;
  /** Recorded only: the money went back outside the panel. */
  outside?: RefundOutside;
  /**
   * What was collected (`OrderMoney.collectedMinor`): the refund cap when
   * the POS took less than the order total. Omitted or null: the total.
   */
  collectedMinor?: number | null;
}

export type RefundResult =
  | { ok: true; order: AdminOrder; refund: AdminRefund }
  | { ok: false; error: string; duplicate?: boolean };

/**
 * Why a refund of `amountMinor` cannot be issued against `order`, or `null`
 * when it can. Pure, and run BEFORE the POS is asked for the money: the admin
 * action used to call `provider.refund` first and only then learn here that
 * the order was unpaid or the amount too large - the card was credited, the
 * ledger refused, and the two were out of step for good.
 *
 * `collected` is whether money was ever taken (`paidAt`, or a succeeded
 * payment transaction). A cancelled order that WAS paid is refundable: the
 * cancel dialog promises "iade ayrıca başlatılır", and refusing it left the
 * customer's money with the shop with no way to give it back.
 *
 * `collectedMinor` caps the refund at what was actually collected: the
 * order total used to be the cap, and a POS that took ₺1 for a ₺500 order
 * (an amount mismatch) could be asked to send back ₺500.
 */
export function refundRefusal(
  order: Pick<AdminOrder, "status" | "totalMinor" | "refunds">,
  amountMinor: number,
  collected: boolean,
  collectedMinor: number | null = null,
): string | null {
  if (order.status === "cancelled" && !collected) {
    return "İptal edilen, ödemesi alınmamış siparişe iade yapılamaz.";
  }
  // Nothing was ever collected on an order still awaiting payment, so there is
  // nothing to give back - recording one would invent a negative in the
  // reports and, on a real POS, attempt a refund against no transaction.
  if (order.status === "pending_payment") {
    return "Ödemesi alınmamış siparişe iade yapılamaz; siparişi iptal edin.";
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return "İade tutarı pozitif olmalı.";
  }
  const already = order.refunds.reduce((s, r) => s + r.amountMinor, 0);
  const cap = collected
    ? refundCapMinor(order, collected, collectedMinor)
    : order.totalMinor;
  const remaining = Math.max(0, cap - already);
  if (amountMinor > remaining) {
    return cap < order.totalMinor
      ? `İade tutarı tahsil edilen tutarı aşıyor (iade edilebilir: ${priceLabel(remaining)}).`
      : `İade tutarı kalan bakiyeyi aşıyor (kalan: ${priceLabel(remaining)}).`;
  }
  return null;
}

/**
 * Was money ever collected on this order? `paidAt`, or any succeeded payment
 * row - a manual "ödendi" too: the cash was taken, it just cannot go back to
 * a card.
 */
export async function orderWasCollected(order: AdminOrder): Promise<boolean> {
  if (order.paidAt) return true;
  return (await orderMoney(order)).collected;
}

/**
 * Step 1 of a refund: write the ledger entry, if it still fits.
 *
 * `reserve_order_refund_once` appends the entry in ONE UPDATE whose WHERE
 * checks the remaining balance against what was collected and the modal's
 * one-time token, so two refunds submitted together cannot both fit where
 * only one does, and the same modal submitted twice records once. Called
 * BEFORE the POS: if the POS then refuses, {@link releaseRefund} takes the
 * entry back (token included, so a retry may run); if it accepts,
 * {@link finalizeRefund} settles the status and the stamp.
 */
export async function reserveRefund(
  orderId: string,
  input: RefundInput,
): Promise<RefundResult> {
  await ensureSeed();
  const existing = await getOrder(orderId);
  if (!existing) return { ok: false, error: "Sipariş bulunamadı." };
  const token = (input.token ?? "").trim().slice(0, 64);
  if (token && existing.refunds.some((r) => r.token === token)) {
    return {
      ok: false,
      duplicate: true,
      error: "Bu iade zaten kaydedildi. Sayfa yenilendi, iadeler bölümüne bak.",
    };
  }
  const collected = await orderWasCollected(existing);
  const refusal = refundRefusal(
    existing,
    input.amountMinor,
    collected,
    input.collectedMinor ?? null,
  );
  if (refusal) return { ok: false, error: refusal };
  const refund: AdminRefund = {
    id: `rfn-${existing.refunds.length + 1}-${Date.now()}`,
    amountMinor: input.amountMinor,
    reason: input.reason.slice(0, 500),
    createdAt: new Date().toISOString(),
    ...(input.destination ? { destination: input.destination } : {}),
    ...(input.outside ? { outside: input.outside } : {}),
    ...(token ? { token } : {}),
  };
  const { data, error, status } = await getDb().rpc<AdminRefund[] | null>(
    "reserve_order_refund_once",
    {
      p_order_id: orderId,
      p_refund: refund,
      // The same cap refundRefusal just applied; a row with no collected
      // signal at all (status says paid, nothing else does) keeps the total.
      p_cap: collected
        ? refundCapMinor(existing, collected, input.collectedMinor ?? null)
        : existing.totalMinor,
    },
  );
  if (error) raiseDbError("reserveRefund", error, status);
  if (!data) {
    // Another refund landed between the check above and this write - or the
    // same modal was submitted twice and the first one is in.
    const fresh = token ? await getOrder(orderId) : null;
    if (fresh?.refunds.some((r) => r.token === token)) {
      return {
        ok: false,
        duplicate: true,
        error:
          "Bu iade zaten kaydedildi. Sayfa yenilendi, iadeler bölümüne bak.",
      };
    }
    return {
      ok: false,
      error:
        "İade tutarı kalan bakiyeyi aşıyor - bu siparişe az önce başka bir iade kaydedildi. Sayfayı yenileyip tekrar dene.",
    };
  }
  return { ok: true, order: { ...existing, refunds: data }, refund };
}

/** Takes back a reserved entry the POS then refused. */
export async function releaseRefund(
  orderId: string,
  refundId: string,
): Promise<void> {
  const { error, status } = await getDb().rpc("drop_order_refund", {
    p_order_id: orderId,
    p_refund_id: refundId,
  });
  if (error) raiseDbError("releaseRefund", error, status);
}

/** What the buyer is told about a refund `finalizeRefund` settles. */
export interface RefundNotice {
  refund: AdminRefund;
  /** The POS returned it to the card; false for a refund booked by hand. */
  viaCard: boolean;
}

/** A settled refund: the order as it now stands, and the buyer's mail. */
export interface FinalizedRefund {
  order: AdminOrder;
  /** null when no notice was asked for. */
  mail: OrderNoticeOutcome | null;
}

/**
 * Step 2: the money moved. A fully refunded order becomes `refunded` - unless
 * it was cancelled, which already did that and must stay out of the reports.
 * After EVERY refund, partial ones included, the order's stamps are brought
 * down to what its remaining goods earn (none once fully refunded or
 * cancelled; a retry or a cancelled order's refund is a no-op there).
 *
 * With `notice`, the buyer is told first (a shop order only, once per refund
 * entry): the money has moved whatever the bookkeeping below then does.
 */
export async function finalizeRefund(
  order: AdminOrder,
  notice?: RefundNotice,
): Promise<FinalizedRefund> {
  let mail: OrderNoticeOutcome | null = null;
  // A refund on an invoiced order needs a return document by hand: the
  // e-Arşiv run flags it after the response (src/lib/invoice/run.ts).
  scheduleInvoiceWork(order.id);
  if (notice) {
    mail = await notifyOrderRefunded(order, notice.refund, {
      viaCard: notice.viaCard,
    });
  }
  const refunded = order.refunds.reduce((s, r) => s + r.amountMinor, 0);
  const fullyRefunded = refunded >= order.totalMinor;
  const wasCancelled = order.status === "cancelled";
  if (!fullyRefunded || wasCancelled) {
    // A partial refund keeps the stamps of the goods that were kept; a
    // cancelled order keeps none (its cancel already took them back).
    const why = wasCancelled ? "cancelled-refund" : "partial-refund";
    await reverseLoyalty(order, why, { full: wasCancelled });
    return { order, mail };
  }
  check(
    await getDb()
      .from(TABLES.orders)
      .update({ status: "refunded" })
      .eq("id", order.id),
    "finalizeRefund",
  );
  // A fully refunded order keeps nothing: the stamps it earned go back too.
  await reverseLoyalty({ ...order, status: "refunded" }, "refunded", {
    full: true,
  });
  return { order: { ...order, status: "refunded" }, mail };
}

/**
 * A refund with no POS in the middle (nothing was charged through one):
 * reserve and finalize in one go.
 */
export async function refundOrder(
  orderId: string,
  input: RefundInput,
): Promise<RefundResult> {
  const reserved = await reserveRefund(orderId, input);
  if (!reserved.ok) return reserved;
  const { order } = await finalizeRefund(reserved.order, {
    refund: reserved.refund,
    viaCard: false,
  });
  return { ok: true, order, refund: reserved.refund };
}

// ─── Settings ─────────────────────────────────────────────────────────────

/**
 * Settings for public, presentational rendering (footer, opening hours, SEO).
 *
 * Degrades to the defaults with the shop forced CLOSED, so a database outage
 * can never leave checkout looking open. Commerce and admin must keep calling
 * `getSettings()`, which throws - deciding tax, shipping or whether an order
 * may be placed from fallback values would be a real financial error.
 *
 * Memoised per request (`React.cache`, WP1): the home page's metadata and its
 * body, and the /odeme and /uye layouts and their pages, each asked for the
 * same row in the same render. Scoped to one request - nothing is shared
 * between visitors, and outside a render (actions, route handlers) it reads
 * every time.
 */
export const getPublicSettings = cache(
  async (): Promise<AdminSettings> =>
    publicRead("getPublicSettings", publicSettingsFallback(), () =>
      getSettings(),
    ),
);

/**
 * What a presentation read of the settings shows when the database cannot
 * be reached: the defaults, with the shop closed. Shared with the cached
 * reader (src/lib/seo/site-data.ts) so both fall back to the same thing.
 */
export function publicSettingsFallback(): AdminSettings {
  return { ...defaultSettings(), isShopOpen: false };
}

export async function getSettings(): Promise<AdminSettings> {
  await ensureSeed();
  const sb = getDb();
  const doc = one<Record<string, unknown>>(
    await sb.from(TABLES.settings).select("*").eq("id", "main").maybeSingle(),
    "getSettings",
  );
  if (!doc) return defaultSettings();
  const { id: _id, ...rest } = doc;
  void _id;
  // A row seeded before a settings column existed reads that column from the
  // migration default once the column lands; keys the driver did not return
  // at all (a partial select in a test executor) fall back to the same
  // defaults here, so callers never see `undefined` for a number field.
  // The app config is a jsonb document, so a shallow spread cannot fill a
  // missing nested key - it is normalised leaf by leaf instead.
  return {
    ...defaultSettings(),
    ...rest,
    mobileApp: normalizeMobileAppConfig(rest.mobileApp),
    // jsonb as well: every key filled, a bad value reads as the legal rate.
    taxRates: normalizeTaxRates(rest.taxRates),
    // jsonb from the row: only known roles reach the recipient list.
    orderNotifyRoles: normalizeNotifyRoles(
      rest.orderNotifyRoles ?? defaultSettings().orderNotifyRoles,
    ),
    // jsonb too: a damaged value reads as {} (every branch on the general
    // list); the unknown branch ids are ignored where the list is chosen.
    orderNotifyBranches: normalizeNotifyBranches(rest.orderNotifyBranches),
    // jsonb too: a damaged entry is dropped (that branch goes by its
    // default hours); Tuzla's entry is never read.
    branchHours: normalizeBranchHours(rest.branchHours),
    menuInvite: normalizeMenuInvite(rest.menuInvite),
    // Online prepayment cannot be switched off (OP-KARAOKE-PREPAY): a row
    // saved before the lock may still say false, and the request mode it
    // would run is gone from the legal texts.
    karaokePrepay: true,
  } as AdminSettings;
}

export async function updateSettings(
  input: Partial<AdminSettings>,
): Promise<AdminSettings> {
  await ensureSeed();
  const sb = getDb();
  const menuRateBefore =
    input.taxRates === undefined ? undefined : await readMenuRate();
  check(
    await sb
      .from(TABLES.settings)
      .upsert({ id: "main", ...input }, { onConflict: "id" }),
    "updateSettings",
  );
  const after = await getSettings();
  if (menuRateBefore !== undefined) {
    pingIfMenuRateMoved(menuRateBefore, after.taxRates);
  }
  return after;
}

/** What a branch's hours write did (`writeBranchHours`). */
export interface BranchHoursWrite {
  /** The week before and after (Tuzla: `weeklyHours`; else the entry). */
  before: WeeklyHours | null;
  after: WeeklyHours | null;
  /** False when the week was already that: nothing written. */
  changed: boolean;
  settings: AdminSettings;
}

/**
 * Sets one branch's opening hours (4 Ara 2026; the signed
 * `POST /api/panel/hours`, docs/PANEL-HOURS.md), as `planBranchHours`
 * decides: Tuzla's week is `settings.weeklyHours`, another branch's its
 * entry in `settings.branchHours` (`null` takes it out).
 *
 * Read, then the whole column written: two writes for two branches in the
 * same instant could lose one. The panel writes one branch per owner's
 * save and reads the result back; a lost write shows there and is sent
 * again.
 */
export async function writeBranchHours(
  branch: string,
  weeklyHours: WeeklyHours | null,
  now: Date = new Date(),
): Promise<BranchHoursWrite> {
  const before = await getSettings();
  const plan = planBranchHours(before, branch, weeklyHours, now);
  if (!plan.update) {
    return {
      before: plan.before,
      after: plan.before,
      changed: false,
      settings: before,
    };
  }
  const settings = await updateSettings(plan.update);
  return { before: plan.before, after: plan.after, changed: true, settings };
}

/**
 * The rate a menu item without its own rate is sold at
 * (`menuItemTaxRate`): the panel read's `taxRatePct` for each such item
 * (docs/PANEL-MENU.md "İçerik alanları"). Null when it cannot be read: the
 * save goes on, and the change is then pinged as if it moved.
 */
async function readMenuRate(): Promise<number | null> {
  try {
    return menuItemTaxRate({}, (await getSettings()).taxRates);
  } catch {
    return null;
  }
}

/**
 * Tells the köşk's panel the menu changed when the settings' menu rate did
 * (S2 inceleme, 30 Kas 2026). That rate is in the panel read, but a
 * settings write expires `pub:site`, not `pub:menu`, so the data layer's
 * hook (src/lib/db/index.ts) sends no `menu.changed` for it and no item's
 * `updatedAt` moves. Only here, only for that rate: the tag map and the
 * tills' menu marker stay as they are. The ping never throws, and a lost
 * one costs the panel's next pull, never the save.
 */
function pingIfMenuRateMoved(
  before: number | null,
  rates: AdminSettings["taxRates"],
): void {
  try {
    if (before !== null && menuItemTaxRate({}, rates) === before) return;
    pingPanelMenu();
  } catch (err) {
    console.error("[menu] the panel could not be told the rate moved", err);
  }
}

// ─── Dashboard stats ──────────────────────────────────────────────────────

/** A product at or under its low-stock line, for the dashboard. */
export interface LowStockRow {
  id: string;
  name: string;
  stock: number;
  lowStockThreshold: number;
}

/**
 * What the dashboard's tiles and lists count. Every figure is the count of
 * a list a tile opens, read by the same rule, so the number on the tile is
 * the number of rows behind it. No money: the revenue tile reads the
 * report's buckets (`dashboardRevenue`) and only for the roles that may see
 * reports (admin audit SHE-14).
 */
export interface DashboardStats {
  /** `OPEN_ORDER_STATUSES`: the "Açık" tab's and the sidebar badge's set. */
  openOrderCount: number;
  /** The open orders per status, in `OPEN_ORDER_STATUSES` order. */
  openByStatus: Array<{ status: AdminOrderStatus; count: number }>;
  /** The open orders by kind (`orderKind`): the bar's and the shop's. */
  openByKind: { cafe: number; shop: number };
  /**
   * When the café order that has waited longest for the bar was paid (its
   * `paidAt`, else `createdAt`): paid or being prepared, so still to be
   * made. Null when the bar has nothing waiting. A shop parcel waits days
   * for its carrier by design and is not counted.
   */
  oldestCafeWaitingAt: string | null;
  /** Orders flagged for a person (`attention`): the list's Dikkat filter. */
  attentionOrderCount: number;
  /** Stock 0, active or not: the product list's "Stokta yok". */
  outOfStockCount: number;
  /** Active products at or under their line, the emptiest first. */
  lowStock: LowStockRow[];
  /** How many active products are at or under their line. */
  lowStockCount: number;
}

/** The product columns the dashboard's stock figures read. */
export type DashboardProduct = LowStockRow & { isActive: boolean };

/**
 * The pure half of the dashboard's stock figures, exported for tests. A
 * product counts as low at or under its own line (`stock <=
 * lowStockThreshold`), sold out included: the shelf the shift has to fill
 * first comes first.
 */
export function dashboardStockFrom(
  products: readonly DashboardProduct[],
  limit = 5,
): Pick<DashboardStats, "outOfStockCount" | "lowStock" | "lowStockCount"> {
  const low = products
    .filter((p) => p.isActive && p.stock <= p.lowStockThreshold)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, "tr"));
  return {
    outOfStockCount: products.filter((p) => p.stock === 0).length,
    lowStock: low.slice(0, limit).map((p) => ({
      id: p.id,
      name: p.name,
      stock: p.stock,
      lowStockThreshold: p.lowStockThreshold,
    })),
    lowStockCount: low.length,
  };
}

/** The open order columns the dashboard reads: no money, no customer. */
export type DashboardOpenOrder = Pick<AdminOrder, "status"> &
  Partial<Pick<AdminOrder, "kind" | "paidAt" | "createdAt" | "scheduledFor">>;

/**
 * The pure half of the dashboard's open order figures, exported for tests:
 * the count by status and by kind, and since when the café order that has
 * waited longest at the bar has been due. Due is the bar screen's own
 * rule (`panelOrderDueAt`: the planned time, else the payment): a pre-order
 * paid at 08:00 for 14:00 does not wait from 08:00, and one not due yet
 * does not wait at all. One the bar screen has dropped as forgotten (24
 * hours) does not keep the tile orange for good (review of #231).
 */
export function dashboardOpenFrom(
  open: readonly DashboardOpenOrder[],
  now: Date = new Date(),
): Pick<
  DashboardStats,
  "openOrderCount" | "openByStatus" | "openByKind" | "oldestCafeWaitingAt"
> {
  let cafe = 0;
  let oldest: number | null = null;
  const nowMs = now.getTime();
  for (const o of open) {
    if (orderKind(o) !== "cafe") continue;
    cafe += 1;
    if (o.status !== "paid" && o.status !== "preparing") continue;
    const due =
      panelOrderDueAt(o) ??
      (Number.isFinite(Date.parse(o.createdAt ?? ""))
        ? Date.parse(o.createdAt ?? "")
        : null);
    if (due === null || due > nowMs) continue;
    if (nowMs - due > PANEL_ORDER_STALE_MS) continue;
    if (oldest === null || due < oldest) oldest = due;
  }
  return {
    openOrderCount: open.length,
    openByStatus: OPEN_ORDER_STATUSES.map((status) => ({
      status,
      count: open.filter((o) => o.status === status).length,
    })),
    openByKind: { cafe, shop: open.length - cafe },
    oldestCafeWaitingAt: oldest === null ? null : new Date(oldest).toISOString(),
  };
}

export async function getDashboardStats(): Promise<DashboardStats> {
  await ensureSeed();
  const sb = getDb();
  const ctx = "getDashboardStats";

  // The tiles for products and categories went (a shift has nothing to do
  // with how many there are), and with them two counts and the read of
  // every paid order's total that the revenue tile used to make for staff
  // as well.
  const [open, attentionOrderCount, products] = await Promise.all([
    sb
      .from(TABLES.orders)
      .select("status, kind, paidAt, createdAt, scheduledFor")
      .in("status", [...OPEN_ORDER_STATUSES])
      .then((r) => rows<DashboardOpenOrder>(r, `${ctx}.open`)),
    sb
      .from(TABLES.orders)
      .select("*", { count: "exact", head: true })
      .neq("attention", "")
      .then((r) => {
        if (r.error) raiseDbError(`${ctx}.attention`, r.error, r.status);
        return r.count ?? 0;
      }),
    sb
      .from(TABLES.products)
      .select("id, name, stock, lowStockThreshold, isActive")
      .then((r) => rows<DashboardProduct>(r, `${ctx}.stock`)),
  ]);

  return {
    ...dashboardOpenFrom(open),
    attentionOrderCount,
    ...dashboardStockFrom(products),
  };
}

// ─── Public read for customer site ────────────────────────────────────────

/**
 * The label fields a product page shows: only those entered (an empty one
 * is left out, so nothing reads as "none"). Allergens keep the menu's
 * three states: absent not entered, [] none of the fourteen.
 */
function designFoodLabel(p: AdminProduct): Partial<DesignProduct> {
  const label = foodLabelOf(p);
  const out: Partial<DesignProduct> = Object.fromEntries(
    Object.entries(label).filter(([, value]) => value !== ""),
  );
  const allergens = normalizeMenuAllergens(p.allergens);
  if (allergens !== null) out.allergens = allergens;
  return out;
}

export function toDesignProduct(
  p: AdminProduct,
  now: Date = new Date(),
): DesignProduct {
  return shopProductAt(toShopListing(p), now);
}

/**
 * A product as the site lists it, minus what depends on the hour: the
 * mapped product without its "was" price, and the discount's fields to
 * work that out from (`shopProductAt`). What the cached shop list
 * (src/lib/seo/site-data.ts) stores, so a discount starts and ends on the
 * minute however long the entry is kept.
 */
export interface ShopListing {
  product: DesignProduct;
  discount: DiscountFields;
}

/**
 * The product at `now`: a "was" price only while its discount runs and only
 * above the sale price; without dates, or out of them, it is shown nowhere
 * (Ticari Reklam Yön. m.14/1, m.14/3; src/lib/shop/discount.ts).
 */
export function shopProductAt(
  listing: ShopListing,
  now: Date = new Date(),
): DesignProduct {
  const discount = liveDiscount(listing.discount, now);
  return {
    ...listing.product,
    compareAtPrice: discount
      ? priceLabel(discount.compareAtPriceMinor)
      : undefined,
    ...(discount
      ? { discountStartsAt: discount.startsAt, discountEndsAt: discount.endsAt }
      : {}),
    compareAtPriceMinor: discount?.compareAtPriceMinor,
  };
}

/** `toDesignProduct` before the clock is read (see `ShopListing`). */
export function toShopListing(p: AdminProduct): ShopListing {
  return {
    product: designProductBase(p),
    discount: {
      priceMinor: p.priceMinor,
      compareAtPriceMinor: p.compareAtPriceMinor,
      discountStartsAt: p.discountStartsAt ?? null,
      discountEndsAt: p.discountEndsAt ?? null,
    },
  };
}

function designProductBase(p: AdminProduct): DesignProduct {
  return {
    id: p.id,
    name: p.name,
    tag: p.tag,
    price: priceLabel(p.priceMinor),
    desc: p.desc,
    cat: p.cat,
    img: p.img,
    featured: p.featured || undefined,
    isNew: p.isNew || undefined,
    // The allergen tags the app already reads from `GET /shop`; the PDP draws
    // its allergen row from them. Guarded for the same deploy-order reason as
    // the mobile mapper.
    tags: Array.isArray(p.tags) && p.tags.length > 0 ? [...p.tags] : undefined,
    // Rich fields for the PDP + cart.
    slug: p.slug,
    sku: p.sku,
    // Uploaded images are served from /gorsel/urun/... rather than inlined as
    // base64, with the content stamp that lets a cache keep them forever:
    // see src/lib/admin/image-url.ts.
    images:
      p.images.length > 0
        ? p.images.map((img, i) =>
            servedImage(img, productImagePath(p.id, i, imageVersion(img))),
          )
        : undefined,
    stock: p.stock,
    lowStockThreshold: p.lowStockThreshold,
    weightGrams: p.weightGrams,
    priceMinor: p.priceMinor,
    // The maker and the tasting notes the product page's details read
    // (product-facts.ts); empty sends nothing.
    brand: typeof p.brand === "string" && p.brand.trim() ? p.brand.trim() : undefined,
    notes:
      Array.isArray(p.notes) && p.notes.some((n) => typeof n === "string" && n.trim())
        ? p.notes
            .filter((n): n is string => typeof n === "string")
            .map((n) => n.trim())
            .filter(Boolean)
        : undefined,
    ...designFoodLabel(p),
    seoTitle: p.seoTitle || undefined,
    seoDescription: p.seoDescription || undefined,
    variants: p.variants
      .filter((v) => v.isActive)
      .map((v) => ({
        id: v.id,
        name: v.name,
        priceDelta: v.priceDeltaMinor / 100,
        stock: v.stock,
        isActive: v.isActive,
      })),
  };
}

export async function listShopProducts(): Promise<DesignProduct[]> {
  // Falls back to an EMPTY shop, never to the bundled seed products: a price or
  // a stock count from the seed would be fiction, and the shop must not sell
  // against fiction. An empty shop plus the outage banner is honest.
  return publicRead("listShopProducts", [] as DesignProduct[], async () => {
    const now = new Date();
    return (await listShopListingsLive()).map((l) => shopProductAt(l, now));
  });
}

/**
 * The active products as `ShopListing`s, without the outage fallback:
 * uploaded photos as served paths (never base64), no "was" price yet.
 * Throws when the database cannot be reached. The cached shop list
 * (src/lib/seo/site-data.ts) stores this.
 */
export async function listShopListingsLive(): Promise<ShopListing[]> {
  const all = await listProducts();
  return all.filter((p) => p.isActive).map((p) => toShopListing(p));
}

/**
 * Single active product by slug - for the PDP (/magaza/urun/<slug>).
 *
 * Memoised per request (WP1): the product page's `generateMetadata` and its
 * body both read the product, which was two identical queries per view.
 * Display only - checkout re-reads prices and stock with its own query.
 */
export const getShopProductBySlug = cache(
  async (slug: string): Promise<DesignProduct | null> =>
    publicRead("getShopProductBySlug", null, () =>
      getShopProductBySlugLive(slug),
    ),
);

/**
 * `getShopProductBySlug` without the outage fallback: an unreachable database
 * throws instead of reading as "no such product". For a caller that keeps
 * what it gets - the product's link-preview card, cached an hour - where a
 * fallback stored during a blip would outlive the blip.
 */
export async function getShopProductBySlugLive(
  slug: string,
): Promise<DesignProduct | null> {
  await ensureSeed();
  const sb = getDb();
  const doc = one<AdminProduct>(
    await sb
      .from(TABLES.products)
      .select("*")
      .eq("slug", slug)
      .eq("isActive", true)
      .maybeSingle(),
    "getShopProductBySlug",
  );
  if (!doc) return null;
  return toDesignProduct(doc);
}

/** Up to `limit` other active products sharing the category (for cross-sell). */
export async function listRelatedShopProducts(
  cat: ShopCategoryId,
  excludeId: string,
  limit = 4,
): Promise<DesignProduct[]> {
  return publicRead("listRelatedShopProducts", [] as DesignProduct[], () =>
    listRelatedShopProductsLive(cat, excludeId, limit),
  );
}

async function listRelatedShopProductsLive(
  cat: ShopCategoryId,
  excludeId: string,
  limit: number,
): Promise<DesignProduct[]> {
  await ensureSeed();
  const sb = getDb();
  const docs = rows<AdminProduct>(
    await sb
      .from(TABLES.products)
      .select("*")
      .eq("cat", cat)
      .eq("isActive", true)
      .neq("id", excludeId)
      .limit(limit),
    "listRelatedShopProducts",
  );
  return docs.map((p) => toDesignProduct(p));
}

// ─── Cafe menu items ──────────────────────────────────────────────────────

export type MenuCategoryKey =
  | "matcha"
  | "espresso"
  | "ice-coffee"
  | "cold"
  | "hot"
  | "frappe"
  | "smoothie"
  | "frozen"
  | "ice-tea"
  | "dessert"
  | "snack"
  | "extras";

export const MENU_CATEGORY_KEYS: MenuCategoryKey[] = [
  "matcha",
  "espresso",
  "ice-coffee",
  "cold",
  "hot",
  "frappe",
  "smoothie",
  "frozen",
  "ice-tea",
  "dessert",
  "snack",
  "extras",
];

export interface AdminMenuItem extends BackdropColumns {
  id: string;
  categoryKey: MenuCategoryKey;
  name: string;
  desc: string;
  /** Minor units (kuruş) - e.g. 13000 = 130,00 ₺. M size when two sizes exist. */
  priceMinor: number;
  /** L (large) price in minor units. 0 means the item has a single size. */
  priceMinorL: number;
  /** Hue token from PhotoSurface palette (used by MenuPlate). */
  hue: string;
  /** Site-relative product photo, e.g. "/menu/matcha-latte.webp". Empty = drawn fallback. */
  image: string;
  /**
   * The app's tags only: signature, new, iced, nuts (`menuTagsFromForm`).
   * A row saved while the field was free text may still hold another word
   * the app never showed; the edit form names it and the next save drops it.
   */
  tags: string[];
  /**
   * The item's own KDV rate (whole %), or null: the menu default from
   * `settings.taxRates`. Read through `menuItemTaxRate()`. Optional because a
   * row written before the column existed has no key.
   */
  taxRatePct?: number | null;
  /**
   * The TGK Ek-1 allergen groups the item contains (src/lib/menu/allergens.ts):
   * null = not entered yet, [] = none of the fourteen. Optional because a row
   * read before the column existed has no key; read it through
   * `normalizeMenuAllergens()`.
   */
  allergens?: MenuAllergen[] | null;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
  /**
   * When the item was taken off the menu at every branch ("Menüden kaldır",
   * S4, 30 Kas 2026; `timestamptz`, so `pg` hands a Date), or null. Read it
   * through `isArchived()` (src/lib/panel/menu-archive-core.ts). Optional:
   * a row read before the column existed has no key. Written only by
   * `archiveMenuItem` / `restoreMenuItem`, never by the item's form.
   */
  archivedAt?: string | Date | null;
}

export async function listMenuItems(): Promise<AdminMenuItem[]> {
  await ensureSeed();
  const sb = getDb();
  const docs = rows<AdminMenuItem>(
    await sb.from(TABLES.menuItems).select("*"),
    "listMenuItems",
  );
  return docs.sort((a, b) => {
    const aIdx = MENU_CATEGORY_KEYS.indexOf(a.categoryKey);
    const bIdx = MENU_CATEGORY_KEYS.indexOf(b.categoryKey);
    if (aIdx !== bIdx) return aIdx - bIdx;
    return a.sortOrder - b.sortOrder;
  });
}

/**
 * The columns of a menu item the köşk's panel reads (menu-link-core
 * `toPanelMenuItem`), and nothing else: not the photo, a data URL of up to
 * 2 MB that every panel read and write would otherwise carry. Since S2
 * (30 Kas 2026) also the short content columns: the description, the tags,
 * the allergens and the item's own KDV rate (resolved against the settings
 * by the route, `menuItemTaxRate`). The photo's address comes from
 * menu-panel-images.ts, which does not select a data URL either.
 */
const MENU_PANEL_FIELDS = [
  "id",
  "name",
  "categoryKey",
  "priceMinor",
  "priceMinorL",
  "isActive",
  "sortOrder",
  "updatedAt",
  "desc",
  "tags",
  "allergens",
  "taxRatePct",
  // S4: whether the item was taken off the menu (`archived` in the read).
  "archivedAt",
] as const;

const MENU_PANEL_COLUMNS = MENU_PANEL_FIELDS.join(", ");

/** A menu item as the panel link reads and writes it. */
export type MenuItemPanelView = Pick<
  AdminMenuItem,
  (typeof MENU_PANEL_FIELDS)[number]
>;

/** Every menu item in the panel's columns, unsorted (the route sorts). */
export async function listMenuItemsForPanel(): Promise<MenuItemPanelView[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<MenuItemPanelView>(
    await sb.from(TABLES.menuItems).select(MENU_PANEL_COLUMNS),
    "listMenuItemsForPanel",
  );
}

/** One menu item in the panel's columns, or null. */
export async function getMenuItemForPanel(
  id: string,
): Promise<MenuItemPanelView | null> {
  await ensureSeed();
  const sb = getDb();
  return one<MenuItemPanelView>(
    await sb
      .from(TABLES.menuItems)
      .select(MENU_PANEL_COLUMNS)
      .eq("id", id)
      .maybeSingle(),
    "getMenuItemForPanel",
  );
}

/**
 * The menu list's ↑ / ↓: within the item's own category, in the order the
 * list draws it (menu-panel.ts compareMenuRows). Reads the three columns it
 * needs, not the photos (data URLs of up to 2 MB, admin audit CAT-08).
 */
export async function moveMenuItem(
  id: string,
  direction: "up" | "down",
): Promise<MoveOutcome> {
  await ensureSeed();
  const sb = getDb();
  const target = one<{ categoryKey: string }>(
    await sb
      .from(TABLES.menuItems)
      .select("categoryKey")
      .eq("id", id)
      .maybeSingle(),
    "moveMenuItem.read",
  );
  if (!target) return "not_found";
  // The list's Tümü leaves archived items out (S4, Kaldırılanlar): a move
  // swaps with the neighbour the operator sees, not a hidden one.
  const siblings = notArchived(
    rows<{
      id: string;
      name: string;
      sortOrder: number;
      archivedAt: string | Date | null;
    }>(
      await sb
        .from(TABLES.menuItems)
        .select("id, name, sortOrder, archivedAt")
        .eq("categoryKey", target.categoryKey),
      "moveMenuItem.list",
    ),
  ).sort(compareMenuRows);
  return moveRowInList(
    TABLES.menuItems,
    siblings,
    id,
    direction,
    "moveMenuItem",
  );
}

export async function getMenuItem(id: string): Promise<AdminMenuItem | null> {
  await ensureSeed();
  const sb = getDb();
  return one<AdminMenuItem>(
    await sb.from(TABLES.menuItems).select("*").eq("id", id).maybeSingle(),
    "getMenuItem",
  );
}

/**
 * The names of the given menu items, without their photos. For the bulk
 * tool's audit row, read before the write: after a bulk delete the names
 * are gone and the row is the only record of what was removed (admin audit
 * CAT-20).
 */
export async function listMenuItemLabels(
  ids: readonly string[],
): Promise<Array<{ id: string; name: string }>> {
  if (ids.length === 0) return [];
  await ensureSeed();
  const sb = getDb();
  return rows<{ id: string; name: string }>(
    await sb.from(TABLES.menuItems).select("id, name").in("id", ids),
    "listMenuItemLabels",
  );
}

/**
 * What the menu item form saves, scene columns included (computed by the
 * save action from the photo and the form, `src/lib/backdrop/scene.ts`).
 */
export interface MenuItemInput extends BackdropColumns {
  categoryKey: MenuCategoryKey;
  name: string;
  desc: string;
  priceMinor: number;
  priceMinorL: number;
  hue: string;
  image: string;
  tags: string[];
  /** Own KDV rate, or null for the menu default. Absent keeps the stored one. */
  taxRatePct?: number | null;
  /** Allergens, null = not entered. Absent keeps the stored ones. */
  allergens?: MenuAllergen[] | null;
  isActive: boolean;
  sortOrder: number;
}

export async function createMenuItem(
  input: MenuItemInput,
): Promise<AdminMenuItem> {
  await ensureSeed();
  const sb = getDb();
  const seq = await nextSeq("mnu");
  const item: AdminMenuItem = {
    id: slugifyId("mnu", seq),
    ...NO_BACKDROP,
    ...input,
    updatedAt: new Date().toISOString(),
  };
  check(await sb.from(TABLES.menuItems).insert(item), "createMenuItem");
  return item;
}

/**
 * The menu item form's save. `loaded`: the sale fields as the form loaded
 * them (src/lib/admin/menu-sale-guard.ts). With it, a sale field the
 * operator did not touch stays out of the UPDATE (the panel, LafPOS or the
 * list's "Tükendi" may have moved it since), and a touched one is written
 * only while the row still holds the loaded value; when it does not, nothing
 * is written and the answer is "stale". Without it (a tab opened before the
 * guard), the whole row is written as before. Null: the item is gone.
 */
export async function updateMenuItem(
  id: string,
  input: MenuItemInput,
  loaded?: MenuSaleValues | null,
  loadedPlace?: MenuPlaceValues | null,
): Promise<AdminMenuItem | null | "stale"> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getMenuItem(id);
  if (!existing) return null;
  const next: AdminMenuItem = {
    ...existing,
    ...input,
    updatedAt: new Date().toISOString(),
  };
  // The form never moves "Menüden kaldır" (S4): an archive or a restore the
  // panel wrote while the form was open is not put back by this save.
  const { archivedAt: _archivedAt, ...row } = next;
  void _archivedAt;
  if (!loaded) {
    check(
      await sb.from(TABLES.menuItems).update(row).eq("id", id),
      "updateMenuItem",
    );
    return next;
  }
  const touched = touchedSaleFields(loaded, input);
  const write: Partial<AdminMenuItem> = { ...row };
  // The category and its Sıra (the panel moves them too, S5): untouched, the
  // pair stays out of the UPDATE; touched, it is written only while the row
  // still holds the loaded category.
  const placeMoved = !!loadedPlace && placeTouched(loadedPlace, input);
  if (loadedPlace && !placeMoved) {
    delete write.categoryKey;
    delete write.sortOrder;
  }
  for (const key of MENU_SALE_KEYS) {
    if (!touched.includes(key)) delete write[key];
  }
  let update = sb.from(TABLES.menuItems).update(write).eq("id", id);
  for (const key of touched) update = update.eq(key, loaded[key]);
  if (loadedPlace && placeMoved) {
    update = update.eq("categoryKey", loadedPlace.categoryKey);
  }
  const done = rows<{ id: string }>(
    await update.select("id"),
    "updateMenuItem",
  );
  if (done.length === 0) return "stale";
  // An untouched sale field as it was read: this save did not write it.
  return next;
}

/**
 * The sale fields of a menu item: what the köşk's panel may change. Since
 * 1 Ara 2026 (S5) also its category, which the panel writes with the item's
 * place in it (`sortOrder`, the end of the new category): the two in one
 * UPDATE so the item is never in a category at another's Sıra. The category
 * is a key the caller has checked against `MENU_CATEGORY_KEYS`.
 */
export type MenuItemSaleFields = Partial<
  Pick<
    AdminMenuItem,
    "priceMinor" | "priceMinorL" | "isActive" | "name" | "sortOrder"
  >
> & { categoryKey?: string };

/**
 * Writes only an item's sale fields - its prices, whether it is on the
 * menu and, since 29 Kas 2026, its name (the panel's rename) and, since
 * 1 Ara 2026, its category with its place there - in one UPDATE of those
 * columns. The köşk's panel changes them
 * (src/app/api/panel/menu/route.ts) while someone here may be saving the
 * same item's name or photo; reading the whole row and writing it back
 * would put back what the other wrote. `where`: the write is conditional
 * on those columns' values (the panel's `expect`). Answers the item in the
 * panel's columns, the photo left in the database; null when the item is
 * gone or, with `where`, no longer holds those values, or when `isActive:
 * true` meets an archived item (S4).
 */
export async function setMenuItemSaleFields(
  id: string,
  fields: MenuItemSaleFields,
  where?: MenuItemSaleFields | null,
): Promise<MenuItemPanelView | null> {
  await ensureSeed();
  const sb = getDb();
  let update = sb
    .from(TABLES.menuItems)
    .update({ ...fields, updatedAt: new Date().toISOString() })
    .eq("id", id);
  // The write's `expect` (menu-link-core `saleWriteGuard`): only while the
  // columns still hold what the route read a moment ago.
  if (where?.priceMinor !== undefined) {
    update = update.eq("priceMinor", where.priceMinor);
  }
  if (where?.priceMinorL !== undefined) {
    update = update.eq("priceMinorL", where.priceMinorL);
  }
  if (where?.isActive !== undefined) {
    update = update.eq("isActive", where.isActive);
  }
  if (where?.name !== undefined) {
    update = update.eq("name", where.name);
  }
  if (where?.categoryKey !== undefined) {
    update = update.eq("categoryKey", where.categoryKey);
  }
  // S4: the menu's flag opens only on an item not archived ("Menüye geri
  // koy", `restoreMenuItem`, is the way back). A "Menüden kaldır" landing
  // between the route's read and this UPDATE leaves the row untouched: null.
  if (fields.isActive === true) {
    update = update.eq("archivedAt", null);
  }
  const updated = rows<MenuItemPanelView>(
    await update.select(MENU_PANEL_COLUMNS),
    "setMenuItemSaleFields",
  );
  return updated[0] ?? null;
}

/**
 * "Menüden kaldır" (S4, M-C1): `"archivedAt"` set and the menu's flag off,
 * in one UPDATE, only while the item is not archived. Answers the item in
 * the panel's columns; null when it is gone or already archived (a write
 * in between: the caller reads again). The branch rows and prices stay.
 */
export async function archiveMenuItem(
  id: string,
  at: Date = new Date(),
): Promise<MenuItemPanelView | null> {
  await ensureSeed();
  const sb = getDb();
  const stamp = at.toISOString();
  const updated = rows<MenuItemPanelView>(
    await sb
      .from(TABLES.menuItems)
      .update({ archivedAt: stamp, isActive: false, updatedAt: stamp })
      .eq("id", id)
      .eq("archivedAt", null)
      .select(MENU_PANEL_COLUMNS),
    "archiveMenuItem",
  );
  return updated[0] ?? null;
}

/**
 * "Menüye geri koy" (S4, M-C1): `"archivedAt"` cleared and the menu's flag
 * on, in one UPDATE, only while the item is archived. Each branch's own
 * rows ("Tükendi", not listed) and prices hold again as they were. Null
 * when the item is gone or not archived (a write in between).
 */
export async function restoreMenuItem(
  id: string,
  at: Date = new Date(),
): Promise<MenuItemPanelView | null> {
  await ensureSeed();
  const sb = getDb();
  const updated = rows<MenuItemPanelView>(
    await sb
      .from(TABLES.menuItems)
      .update({ archivedAt: null, isActive: true, updatedAt: at.toISOString() })
      .eq("id", id)
      .neq("archivedAt", null)
      .select(MENU_PANEL_COLUMNS),
    "restoreMenuItem",
  );
  return updated[0] ?? null;
}

/**
 * Records that a menu price changed at `at` (settings."menuPricesChangedAt"),
 * from this panel or the köşk's: the menu page then says when the price
 * list's day is older. Never throws: it runs after the price was written,
 * and a lost mark costs a reminder, not a price.
 */
export async function markMenuPricesChanged(at: Date): Promise<void> {
  try {
    await updateSettings({ menuPricesChangedAt: at.toISOString() });
  } catch (err) {
    console.error("[menu] the price change could not be marked", err);
  }
}

/**
 * Deletes an item for good, only one taken off the menu first ("Sil" is
 * Kaldırılanlar's alone, S4): an item still on the menu (or only sold out)
 * is left as it is and the answer is false.
 */
export async function deleteMenuItem(id: string): Promise<boolean> {
  await ensureSeed();
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb
      .from(TABLES.menuItems)
      .delete()
      .eq("id", id)
      .neq("archivedAt", null)
      .select("id"),
    "deleteMenuItem",
  );
  return deleted.length > 0;
}

export type BulkMenuOp =
  | { kind: "delete" }
  | { kind: "activate" }
  | { kind: "deactivate" }
  | { kind: "set_category"; categoryKey: MenuCategoryKey };

export async function bulkUpdateMenuItems(
  ids: string[],
  op: BulkMenuOp,
): Promise<BulkResult> {
  if (ids.length === 0) return { updated: 0 };
  await ensureSeed();
  const sb = getDb();
  const now = new Date().toISOString();

  // S4: only archived items are deleted ("Sil" is Kaldırılanlar's alone).
  if (op.kind === "delete") {
    const res = rows<{ id: string }>(
      await sb
        .from(TABLES.menuItems)
        .delete()
        .in("id", ids)
        .neq("archivedAt", null)
        .select("id"),
      "bulkUpdateMenuItems.delete",
    );
    return { updated: res.length };
  }

  // S4: an archived item goes back with "Menüye geri koy", not "Satışa aç".
  if (op.kind === "activate") {
    const res = rows<{ id: string }>(
      await sb
        .from(TABLES.menuItems)
        .update({ isActive: true, updatedAt: now })
        .in("id", ids)
        .eq("isActive", false)
        .eq("archivedAt", null)
        .select("id"),
      "bulkUpdateMenuItems.activate",
    );
    return { updated: res.length };
  }

  if (op.kind === "deactivate") {
    const res = rows<{ id: string }>(
      await sb
        .from(TABLES.menuItems)
        .update({ isActive: false, updatedAt: now })
        .in("id", ids)
        .eq("isActive", true)
        .select("id"),
      "bulkUpdateMenuItems.deactivate",
    );
    return { updated: res.length };
  }

  const res = rows<{ id: string }>(
    await sb
      .from(TABLES.menuItems)
      .update({ categoryKey: op.categoryKey, updatedAt: now })
      .in("id", ids)
      .neq("categoryKey", op.categoryKey)
      .select("id"),
    "bulkUpdateMenuItems.set_category",
  );
  return { updated: res.length };
}

/**
 * The bundled cafe menu with every price replaced by a hyphen.
 *
 * The menu is a view-only listing, so its structure is still worth showing
 * during an outage - but a price from the bundled seed may be out of date, and
 * showing a wrong price to someone standing at the counter is worse than
 * showing none.
 */
export function menuWithoutPrices(): Record<string, DesignMenuCategory> {
  const out: Record<string, DesignMenuCategory> = {};
  for (const key of MENU_CATEGORY_KEYS) {
    const meta = SEED_MENU[key];
    if (!meta) continue;
    out[key] = {
      ...meta,
      items: meta.items.map((it) => ({
        ...it,
        price: "-",
        ...(it.priceL ? { priceL: "-" } : {}),
      })),
    };
  }
  return out;
}

export async function listMenuForCustomer(
  branch: string = HOME_BRANCH,
): Promise<Record<string, DesignMenuCategory>> {
  return publicRead("listMenuForCustomer", menuWithoutPrices(), () =>
    listMenuForCustomerLive(branch),
  );
}

/**
 * `listMenuForCustomer` without the outage fallback (throws instead).
 * `branch`: whose "Satışta / Tükendi" (menu-availability-core.ts) and,
 * at a branch other than home, whose prices (branch-prices-core.ts): the
 * site's pages are Tuzla's, a table's QR menu its table's. Every branch's
 * base is the one in force (a due Tuzla row not yet folded in, 3 Ara 2026,
 * `baseAt`). `at`: the instant the prices are those of (ISO; "" or absent:
 * now). The cached reader passes the branch's latest price instant
 * (site-data.ts `listSiteMenu`), which prices the same as now and keys the
 * cache.
 */
export async function listMenuForCustomerLive(
  branch: string = HOME_BRANCH,
  at: string = "",
): Promise<Record<string, DesignMenuCategory>> {
  const [items, availability, prices] = await Promise.all([
    listMenuItems(),
    listBranchAvailability(branch),
    listBranchPrices(branch, undefined, priceRowsQuery(branch)),
  ]);
  const when = at && Number.isFinite(Date.parse(at)) ? new Date(at) : new Date();
  const split = splitPriceRows(prices, branch);
  const byItem = branchPricesByItem(split.own);
  const homeByItem = branchPricesByItem(split.home);
  // S4: an archived item is not sold, whatever its flag says.
  const onMenu = notArchived(items);
  const all = itemsSoldAtBranch(
    onMenu.map((it) => {
      const price = priceAt(
        it,
        branch,
        byItem.get(it.id),
        homeByItem.get(it.id),
        when,
      );
      return {
        ...it,
        priceMinor: price.priceMinor,
        priceMinorL: price.priceMinorL,
      };
    }),
    availability,
  );
  const out: Record<string, DesignMenuCategory> = {};
  for (const key of MENU_CATEGORY_KEYS) {
    const meta = SEED_MENU[key];
    const activeItems = all
      .filter((it) => it.categoryKey === key && it.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((it) => ({
        name: it.name,
        desc: it.desc,
        price: priceLabel(it.priceMinor),
        ...(it.priceMinorL > 0 ? { priceL: priceLabel(it.priceMinorL) } : {}),
        ...(it.tags.length > 0 ? { tags: [...it.tags] } : {}),
        // Left out until the operator has entered them (null): the page
        // then shows nothing next to the item rather than "yok".
        ...allergensField(it.allergens),
        hue: it.hue,
        ...(it.image
          ? {
              image: servedImage(
                it.image,
                menuImagePath(it.id, imageVersion(it.image)),
              ),
            }
          : {}),
      }));
    out[key] = {
      title: meta.title,
      sub: meta.sub,
      italian: meta.italian,
      note: meta.note,
      items: activeItems,
    };
  }
  return out;
}

function allergensField(raw: unknown): { allergens?: MenuAllergen[] } {
  const allergens = normalizeMenuAllergens(raw);
  return allergens === null ? {} : { allergens };
}

export const MENU_CATEGORY_LABELS: Record<MenuCategoryKey, string> = {
  matcha: SEED_MENU.matcha.title,
  espresso: SEED_MENU.espresso.title,
  "ice-coffee": SEED_MENU["ice-coffee"].title,
  cold: SEED_MENU.cold.title,
  hot: SEED_MENU.hot.title,
  frappe: SEED_MENU.frappe.title,
  smoothie: SEED_MENU.smoothie.title,
  frozen: SEED_MENU.frozen.title,
  "ice-tea": SEED_MENU["ice-tea"].title,
  dessert: SEED_MENU.dessert.title,
  snack: SEED_MENU.snack.title,
  extras: SEED_MENU.extras.title,
};

// ─── Promo codes ──────────────────────────────────────────────────────────

export type PromoDiscountKind = "pct" | "fixed";

export interface AdminPromo {
  id: string;
  code: string;
  kind: PromoDiscountKind;
  value: number;
  minSubtotalMinor: number;
  usageLimit: number;
  usageCount: number;
  expiresAt: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listPromos(): Promise<AdminPromo[]> {
  await ensureSeed();
  const sb = getDb();
  return rows<AdminPromo>(
    await sb
      .from(TABLES.promos)
      .select("*")
      .order("createdAt", { ascending: false }),
    "listPromos",
  );
}

export async function getPromo(id: string): Promise<AdminPromo | null> {
  await ensureSeed();
  const sb = getDb();
  return one<AdminPromo>(
    await sb.from(TABLES.promos).select("*").eq("id", id).maybeSingle(),
    "getPromo",
  );
}

export interface PromoInput {
  code: string;
  kind: PromoDiscountKind;
  value: number;
  minSubtotalMinor: number;
  usageLimit: number;
  expiresAt: string;
  isActive: boolean;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export type PromoMutationResult =
  | { ok: true; promo: AdminPromo }
  | { ok: false; error: string };

export async function createPromo(
  input: PromoInput,
): Promise<PromoMutationResult> {
  await ensureSeed();
  const code = normalizeCode(input.code);
  if (!code) return { ok: false, error: "Kod boş olamaz." };
  const sb = getDb();
  const conflict = one<{ id: string }>(
    await sb.from(TABLES.promos).select("id").eq("code", code).maybeSingle(),
    "createPromo.conflict",
  );
  if (conflict) return { ok: false, error: "Bu kod zaten kullanılıyor." };
  const seq = await nextSeq("prm");
  const now = new Date().toISOString();
  const promo: AdminPromo = {
    id: `prm-${String(seq).padStart(4, "0")}`,
    code,
    kind: input.kind,
    value: input.value,
    minSubtotalMinor: input.minSubtotalMinor,
    usageLimit: input.usageLimit,
    usageCount: 0,
    expiresAt: input.expiresAt,
    isActive: input.isActive,
    createdAt: now,
    updatedAt: now,
  };
  check(await sb.from(TABLES.promos).insert(promo), "createPromo.insert");
  return { ok: true, promo };
}

export async function updatePromo(
  id: string,
  input: PromoInput,
): Promise<PromoMutationResult> {
  await ensureSeed();
  const sb = getDb();
  const existing = await getPromo(id);
  if (!existing) return { ok: false, error: "Kod bulunamadı." };
  const code = normalizeCode(input.code);
  if (!code) return { ok: false, error: "Kod boş olamaz." };
  const conflict = one<{ id: string }>(
    await sb
      .from(TABLES.promos)
      .select("id")
      .eq("code", code)
      .neq("id", id)
      .maybeSingle(),
    "updatePromo.conflict",
  );
  if (conflict) return { ok: false, error: "Başka bir kod aynı koda sahip." };
  // The form's fields only. The whole row read above used to go back,
  // `usageCount` included: a redemption (redeem_promo) or a cancellation
  // (release_promo_usage) that landed between that read and this write was
  // overwritten, and a limited code could be used past its limit.
  const updated = rows<AdminPromo>(
    await sb
      .from(TABLES.promos)
      .update({
        code,
        kind: input.kind,
        value: input.value,
        minSubtotalMinor: input.minSubtotalMinor,
        usageLimit: input.usageLimit,
        expiresAt: input.expiresAt,
        isActive: input.isActive,
        updatedAt: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*"),
    "updatePromo.update",
  );
  const promo = updated[0];
  if (!promo) return { ok: false, error: "Kod bulunamadı." };
  return { ok: true, promo };
}

/** The list's Aktif / Pasif switch; null when the code is gone. */
export async function setPromoActive(
  id: string,
  isActive: boolean,
): Promise<AdminPromo | null> {
  await ensureSeed();
  const sb = getDb();
  const updated = rows<AdminPromo>(
    await sb
      .from(TABLES.promos)
      .update({ isActive, updatedAt: new Date().toISOString() })
      .eq("id", id)
      .select("*"),
    "setPromoActive",
  );
  return updated[0] ?? null;
}

export async function deletePromo(id: string): Promise<boolean> {
  await ensureSeed();
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.promos).delete().eq("id", id).select("id"),
    "deletePromo",
  );
  return deleted.length > 0;
}

export type PromoApplyResult =
  | { ok: true; promo: AdminPromo; discountMinor: number }
  | { ok: false; error: string };

export async function applyPromoCode(
  code: string,
  subtotalMinor: number,
): Promise<PromoApplyResult> {
  await ensureSeed();
  const needle = normalizeCode(code);
  if (!needle) return { ok: false, error: "Kod gir." };
  const sb = getDb();
  const promo = one<AdminPromo>(
    await sb.from(TABLES.promos).select("*").eq("code", needle).maybeSingle(),
    "applyPromoCode",
  );
  if (!promo) return { ok: false, error: "Geçersiz kod." };
  if (!promo.isActive) return { ok: false, error: "Bu kod kapalı." };
  // parsePublishInstant reads a stored bare "YYYY-MM-DDTHH:mm" (promos saved
  // before expiry was normalised to UTC) as Istanbul time, and fails closed on
  // text that is not a time.
  if (promo.expiresAt) {
    const expires = parsePublishInstant(promo.expiresAt);
    if (expires === null || expires < Date.now()) {
      return { ok: false, error: "Kodun süresi doldu." };
    }
  }
  if (promo.usageLimit > 0 && promo.usageCount >= promo.usageLimit) {
    return { ok: false, error: "Kod kullanım limiti doldu." };
  }
  if (subtotalMinor < promo.minSubtotalMinor) {
    return {
      ok: false,
      error: `Bu koda uygulanabilmek için en az ${priceLabel(promo.minSubtotalMinor)} alışveriş gerek.`,
    };
  }
  let discountMinor =
    promo.kind === "pct"
      ? Math.floor((subtotalMinor * promo.value) / 100)
      : Math.min(promo.value, subtotalMinor);
  if (discountMinor < 0) discountMinor = 0;
  if (discountMinor > subtotalMinor) discountMinor = subtotalMinor;
  return { ok: true, promo, discountMinor };
}

/**
 * Takes one use of a promo code, enforcing the limit in the same statement.
 *
 * `applyPromoCode` checks the limit in a separate read, so two checkouts
 * racing on the last use of a code both passed that check and both
 * incremented. Returns false when the code was already exhausted or switched
 * off - the caller must then not honour the discount.
 */
async function consumePromoUsage(code: string): Promise<boolean> {
  await ensureSeed();
  const needle = normalizeCode(code);
  const sb = getDb();
  const { data, error } = await sb.rpc("redeem_promo", {
    promo_code: needle,
    p_now: new Date().toISOString(),
  });
  if (error) throw new Error(`consumePromoUsage: ${error.message}`);
  return data === true;
}

/** Gives a use back when the order that took it is cancelled. */
async function releasePromoUsage(code: string): Promise<void> {
  const needle = normalizeCode(code);
  if (!needle) return;
  const sb = getDb();
  const { error } = await sb.rpc("release_promo_usage", {
    promo_code: needle,
    p_now: new Date().toISOString(),
  });
  if (error) throw new Error(`releasePromoUsage: ${error.message}`);
}

// ─── Analytics aggregations ───────────────────────────────────────────────

export type BucketGranularity = "day" | "week" | "month";

const BUCKET_GRANULARITIES: readonly BucketGranularity[] = [
  "day",
  "week",
  "month",
];

/**
 * The report's `?g=` as a granularity; anything else is the default "day".
 * An unknown value used to draw the daily chart with no tab marked.
 */
export function parseGranularity(raw: unknown): BucketGranularity {
  return typeof raw === "string" &&
    (BUCKET_GRANULARITIES as readonly string[]).includes(raw)
    ? (raw as BucketGranularity)
    : "day";
}

/**
 * Whether an order is revenue.
 *
 * Only `cancelled` used to be skipped, so every `pending_payment` row counted
 * - and every app order starts there, for up to 45 minutes. Twenty members
 * opening checkout during a campaign and abandoning at the POS page added
 * twenty orders and their full totals to "Net ciro". Money is booked when it
 * has been collected: paid, preparing, shipped, completed, or refunded (whose
 * refund ledger is subtracted separately).
 */
export function isReportableOrder(o: Pick<AdminOrder, "status">): boolean {
  return o.status !== "cancelled" && o.status !== "pending_payment";
}

export interface RevenueBucket {
  bucket: string;
  label: string;
  /** Net of refunds, clamped per order (the chart's default line). */
  revenueMinor: number;
  orderCount: number;
  /** What the counted orders were placed for (Raporlar's "Brüt ciro"). */
  grossMinor: number;
  /** Refunds on the counted orders (Raporlar's "İade"). */
  refundedMinor: number;
  /**
   * The part of `grossMinor` that is prepaid karaoke, when the buckets carry
   * it ({@link withKaraokeBuckets}): the basket figure leaves it out, a
   * booking is not an order.
   */
  karaokeGrossMinor?: number;
  /** The part of `revenueMinor` that is prepaid karaoke. */
  karaokeNetMinor?: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Report buckets are cut at the venue's midnight, not the server's. Vercel
 * runs in UTC, so an order placed at 01:30 in Tuzla used to land in the
 * previous day's bar. Turkey has been fixed at UTC+03:00 since 2016 (no DST),
 * the same constant `publish-window.ts` and the campaign scheduler use. Every
 * helper below takes a "wall" date - the Istanbul wall-clock time carried in
 * the UTC fields - and reads it only with the getUTC* / setUTC* family, so
 * the result no longer depends on the machine's TZ.
 */
const REPORT_TZ_OFFSET_MS = 3 * 60 * 60 * 1000;

function istanbulWall(d: Date): Date {
  return new Date(d.getTime() + REPORT_TZ_OFFSET_MS);
}

function startOfWeek(d: Date): Date {
  const x = new Date(d);
  const day = (x.getUTCDay() + 6) % 7;
  x.setUTCHours(0, 0, 0, 0);
  x.setUTCDate(x.getUTCDate() - day);
  return x;
}

function isoWeek(d: Date): { year: number; week: number } {
  const target = new Date(d);
  target.setUTCHours(0, 0, 0, 0);
  target.setUTCDate(target.getUTCDate() + 3 - ((target.getUTCDay() + 6) % 7));
  const week1 = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const diff = (target.getTime() - week1.getTime()) / (24 * 60 * 60 * 1000);
  const week = 1 + Math.round((diff - 3 + ((week1.getUTCDay() + 6) % 7)) / 7);
  return { year: target.getUTCFullYear(), week };
}

function bucketKey(d: Date, g: BucketGranularity): string {
  if (g === "day") {
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  }
  if (g === "week") {
    const { year, week } = isoWeek(d);
    return `${year}-W${pad2(week)}`;
  }
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

function bucketLabel(d: Date, g: BucketGranularity): string {
  if (g === "day") {
    return `${pad2(d.getUTCDate())} ${MONTH_SHORT[d.getUTCMonth()]}`;
  }
  if (g === "week") {
    const start = startOfWeek(d);
    return `${pad2(start.getUTCDate())} ${MONTH_SHORT[start.getUTCMonth()]}`;
  }
  return `${MONTH_SHORT[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}

const MONTH_SHORT = [
  "Oca",
  "Şub",
  "Mar",
  "Nis",
  "May",
  "Haz",
  "Tem",
  "Ağu",
  "Eyl",
  "Eki",
  "Kas",
  "Ara",
];

/**
 * The orders the reports read, projected to the columns they use.
 *
 * WP1: /admin/raporlar read the whole orders table three times per view (headline,
 * buckets, top products) - three full reads of every column of every order,
 * serialised over the instance's single connection. Measured on 20k orders:
 * ~1.8 s and 3 x 27 MB, against ~0.28 s for the three projections. Only
 * `topProducts` asks for `items`, the heavy column.
 */
async function reportOrders<K extends keyof AdminOrder>(
  columns: readonly K[],
  ctx: string,
  /** Only orders placed at or after this instant (`reportPeriodSince`). */
  since?: string,
  /** Only this branch's orders (`?sube=`, branch-filter.ts); null: all. */
  branch: string | null = null,
): Promise<Pick<AdminOrder, K>[]> {
  await ensureSeed();
  let q = getDb().from(TABLES.orders).select(columns.join(", "));
  if (since) q = q.gte("createdAt", since);
  if (branch) q = q.eq("branch", branch);
  return rows<Pick<AdminOrder, K>>(
    await q.order("orderNo", { ascending: false }),
    ctx,
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Where a report period starts in the database: the köşk's midnight of the
 * period's first bucket, as a UTC instant, one day early. The day is a
 * margin, not part of the period: which bucket an order falls in is still
 * decided by {@link reportPeriodFilter}, so a `createdAt` written with an
 * offset cannot slip out of the read. Exported for tests.
 */
export function reportPeriodSince(
  granularity: BucketGranularity,
  count: number,
  now: Date,
): string {
  const start = istanbulWall(now);
  start.setUTCHours(0, 0, 0, 0);
  const steps = Math.max(0, count - 1);
  if (granularity === "day") {
    start.setUTCDate(start.getUTCDate() - steps);
  } else if (granularity === "week") {
    const monday = startOfWeek(start);
    start.setTime(monday.getTime());
    start.setUTCDate(start.getUTCDate() - 7 * steps);
  } else {
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - steps);
  }
  return new Date(start.getTime() - REPORT_TZ_OFFSET_MS - DAY_MS).toISOString();
}

/**
 * Whether an instant falls in the report's period: the same buckets the
 * chart draws ({@link bucketRevenue}), cut at the köşk's midnight. The
 * headline tiles and the top list used to read every order ever placed
 * beside a "30 gün" switch (admin audit SYS-16).
 */
export function reportPeriodFilter(
  granularity: BucketGranularity,
  count: number,
  now: Date,
): (createdAt: string) => boolean {
  const keys = new Set(
    bucketRevenue([], granularity, count, now).map((b) => b.bucket),
  );
  return (createdAt) => {
    const at = new Date(createdAt);
    if (Number.isNaN(at.getTime())) return false;
    return keys.has(bucketKey(istanbulWall(at), granularity));
  };
}

/** What {@link bucketRevenue} reads from an order. */
export type RevenueOrder = Pick<
  AdminOrder,
  "status" | "createdAt" | "totalMinor" | "refunds"
>;

/** Net revenue and reportable orders over a stretch of time. */
export interface RevenuePace {
  revenueMinor: number;
  orderCount: number;
  /** The part of `revenueMinor` that is prepaid karaoke, when added. */
  karaokeNetMinor?: number;
}

/** The dashboard's money: the 14 day buckets and last week's pace. */
export interface DashboardRevenue {
  /** The last 14 days, today last: Raporlar's daily buckets. */
  buckets: RevenueBucket[];
  /**
   * The same weekday a week ago, from its midnight to the clock time it is
   * now: what today is measured against. A café's Saturday is not its
   * Friday, and half a day is not a whole one.
   */
  lastWeek: RevenuePace;
}

/**
 * The pure half of {@link dashboardRevenue}'s comparison, exported for
 * tests: the orders placed on the köşk's day `daysAgo` days back, up to
 * the clock time of `now`, counted as the buckets count them (reportable,
 * net of refunds). Istanbul has no summer time, so a day is 24 hours.
 */
export function revenuePaceAt(
  orders: readonly RevenueOrder[],
  now: Date,
  daysAgo: number,
): RevenuePace {
  const wall = istanbulWall(now);
  const midnight = new Date(wall);
  midnight.setUTCHours(0, 0, 0, 0);
  const elapsed = wall.getTime() - midnight.getTime();
  const from = midnight.getTime() - REPORT_TZ_OFFSET_MS - daysAgo * DAY_MS;
  const to = from + elapsed;
  const pace: RevenuePace = { revenueMinor: 0, orderCount: 0 };
  for (const o of orders) {
    if (!isReportableOrder(o)) continue;
    const at = Date.parse(o.createdAt);
    if (!Number.isFinite(at) || at < from || at > to) continue;
    const refunded = o.refunds.reduce((r, entry) => r + entry.amountMinor, 0);
    pace.revenueMinor += Math.max(0, o.totalMinor - refunded);
    pace.orderCount += 1;
  }
  return pace;
}

/**
 * The dashboard's revenue in one read: the last 14 days' buckets (the
 * report's rule) and the same weekday last week up to this clock time,
 * which falls inside those 14 days. Only for the roles that may see
 * reports; the page does not call it for the others (decision D1).
 */
export async function dashboardRevenue(
  now: Date = new Date(),
): Promise<DashboardRevenue> {
  const [orders, bookings] = await Promise.all([
    reportOrders(
      ["status", "createdAt", "totalMinor", "refunds"],
      "dashboardRevenue",
      reportPeriodSince("day", 14, now),
    ),
    karaokeRevenueRows("dashboardRevenue"),
  ]);
  // Prepaid karaoke is online revenue too (22 Kas 2026): the same days on
  // Raporlar carry it, and so does the day today is measured against.
  const lastWeek: RevenuePace = revenuePaceAt(orders, now, 7);
  const lastWeekKaraoke = karaokePaceAt(bookings, now, 7);
  lastWeek.revenueMinor += lastWeekKaraoke;
  lastWeek.karaokeNetMinor = lastWeekKaraoke;
  return {
    buckets: withKaraokeBuckets(
      bucketRevenue(orders, "day", 14, now),
      bookings,
      "day",
    ),
    lastWeek,
  };
}

/**
 * The order revenue of a period, bucket by bucket: the pure half of the
 * reports' reads ({@link reportsOverview}, {@link dashboardRevenue}).
 *
 * Month steps start from the 1st: `setMonth(m - 1)` on 31 October is
 * "31 September", which JavaScript rolls over to 1 October - so on the 29th,
 * 30th and 31st the monthly report showed the current month twice and dropped
 * the one before it.
 */
export function bucketRevenue(
  orders: RevenueOrder[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
): RevenueBucket[] {
  const today = istanbulWall(now);
  const buckets: RevenueBucket[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    if (granularity === "day") d.setUTCDate(d.getUTCDate() - i);
    else if (granularity === "week") d.setUTCDate(d.getUTCDate() - i * 7);
    else {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - i);
    }
    buckets.push({
      bucket: bucketKey(d, granularity),
      label: bucketLabel(d, granularity),
      revenueMinor: 0,
      orderCount: 0,
      grossMinor: 0,
      refundedMinor: 0,
    });
  }
  const byKey = new Map(buckets.map((b) => [b.bucket, b]));

  for (const o of orders) {
    if (!isReportableOrder(o)) continue;
    const k = bucketKey(istanbulWall(new Date(o.createdAt)), granularity);
    const slot = byKey.get(k);
    if (slot) {
      // Net of refunds, like the dashboard figure. A refund is booked against
      // the order's own bucket rather than the day it was issued: the two
      // numbers have to agree, and the order date is what the reports group by.
      const refunded = o.refunds.reduce((r, entry) => r + entry.amountMinor, 0);
      slot.revenueMinor += Math.max(0, o.totalMinor - refunded);
      slot.orderCount += 1;
      // The same order's gross and refunds, as headlineFrom sums them: a
      // bucket's figures add up to the strip's above the chart.
      slot.grossMinor += o.totalMinor;
      slot.refundedMinor += refunded;
    }
  }
  return buckets;
}

export interface TopProductRow {
  productName: string;
  /** Units sold in the period; a fully refunded order's lines not counted. */
  qty: number;
  /**
   * Line value at list price (unit price x quantity, the promo discount not
   * taken off), less each order's refunds in proportion: an order refunded
   * by a quarter keeps three quarters of every line. The page says
   * "liste fiyatıyla".
   */
  revenueMinor: number;
}

/** What {@link topProductsFrom} reads from an order. */
export type TopProductOrder = Pick<
  AdminOrder,
  "status" | "createdAt" | "totalMinor" | "refunds" | "items"
>;

export async function topProducts(
  granularity: BucketGranularity,
  count: number,
  limit = 5,
  /** One branch's orders (`?sube=`); null: every branch. */
  branch: string | null = null,
): Promise<TopProductRow[]> {
  const now = new Date();
  const orders = await reportOrders(
    ["status", "createdAt", "totalMinor", "refunds", "items"],
    "topProducts",
    reportPeriodSince(granularity, count, now),
    branch,
  );
  return topProductsFrom(orders, granularity, count, now, limit);
}

/**
 * The pure half of {@link topProducts}, exported for tests.
 *
 * The list summed every order ever placed, fully refunded ones included,
 * while the tiles beside it took refunds off (admin audit SYS-16). Now it
 * reads the period the page shows and nets refunds the way the tiles do,
 * per order. An order's refunds are not tied to its lines: they come off
 * the lines marked "İptal" first (those are not counted, and their money
 * is what a refund usually hands back), and only what was refunded beyond
 * them comes off the standing lines, in proportion. Sorted by that
 * revenue, the page's bars are drawn by it too.
 */
export function topProductsFrom(
  orders: readonly TopProductOrder[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
  limit = 5,
): TopProductRow[] {
  const inPeriod = reportPeriodFilter(granularity, count, now);
  const tally = new Map<string, TopProductRow>();
  for (const o of orders) {
    if (!isReportableOrder(o) || !inPeriod(o.createdAt)) continue;
    const lines = o.items ?? [];
    const refunded = (o.refunds ?? []).reduce((r, x) => r + x.amountMinor, 0);
    const cancelledMinor = lines.reduce(
      (s, it) =>
        it.status === "cancelled" ? s + it.unitPriceMinor * it.qty : s,
      0,
    );
    // What the standing lines were charged, and what of it the order kept.
    const standingMinor = o.totalMinor - Math.min(refunded, cancelledMinor);
    const kept =
      refunded <= 0
        ? 1
        : standingMinor > 0
          ? Math.max(0, o.totalMinor - refunded) / standingMinor
          : 0;
    if (kept === 0) continue;
    for (const it of lines) {
      if (it.status === "cancelled") continue;
      const value = it.unitPriceMinor * it.qty * kept;
      const row = tally.get(it.productName);
      if (row) {
        row.qty += it.qty;
        row.revenueMinor += value;
      } else {
        tally.set(it.productName, {
          productName: it.productName,
          qty: it.qty,
          revenueMinor: value,
        });
      }
    }
  }
  return Array.from(tally.values())
    .map((row) => ({ ...row, revenueMinor: Math.round(row.revenueMinor) }))
    .sort(
      (a, b) =>
        b.revenueMinor - a.revenueMinor ||
        b.qty - a.qty ||
        a.productName.localeCompare(b.productName, "tr"),
    )
    .slice(0, limit);
}

export interface AnalyticsHeadline {
  /** What the counted orders were placed for, refunds not taken off. */
  grossRevenueMinor: number;
  /** Gross minus refunds, clamped per order like the chart's buckets. */
  netRevenueMinor: number;
  totalOrders: number;
  /** Gross per counted order. */
  averageOrderMinor: number;
  /** Refunds on the counted orders: the difference between gross and net. */
  refundedMinor: number;
}

/**
 * The report's tiles for the period the page shows (the chart's buckets).
 * They used to sum every order ever placed beside a "30 gün" switch, so
 * this month's chart sat under the café's whole history (admin audit
 * SYS-16).
 */
export async function analyticsHeadline(
  granularity: BucketGranularity,
  count: number,
): Promise<AnalyticsHeadline> {
  const now = new Date();
  const orders = await reportOrders(
    ["status", "createdAt", "totalMinor", "refunds"],
    "analyticsHeadline",
    reportPeriodSince(granularity, count, now),
  );
  const inPeriod = reportPeriodFilter(granularity, count, now);
  return headlineFrom(orders.filter((o) => inPeriod(o.createdAt)));
}

/** A period's tiles and the same length of time just before it. */
export interface AnalyticsCompared {
  current: AnalyticsHeadline;
  /**
   * The `count` buckets before the period's first, cut at the same point
   * of its last bucket as now is of today's: "önceki 30 gün" for the last
   * 30 days, the 12 weeks before the last 12, and so on.
   */
  previous: AnalyticsHeadline;
}

/**
 * The end of the previous period: now, `count` days, weeks or calendar
 * months back on the köşk's clock (a 31st is the shorter month's last
 * day). The current period runs up to now, its last bucket only partly
 * gone; the previous one has to stop at the same point, or every figure
 * reads as a fall on a Monday morning or the 1st of a month (review of
 * #231: "Son 12 hafta" showed a red %8 for flat sales).
 */
export function previousPeriodEnd(
  granularity: BucketGranularity,
  count: number,
  now: Date,
): Date {
  if (granularity === "day") return new Date(now.getTime() - count * DAY_MS);
  if (granularity === "week") {
    return new Date(now.getTime() - count * 7 * DAY_MS);
  }
  const wall = istanbulWall(now);
  const target = new Date(
    Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth() - count, 1),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(wall.getUTCDate(), lastDay));
  target.setUTCHours(
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    wall.getUTCSeconds(),
    wall.getUTCMilliseconds(),
  );
  return new Date(target.getTime() - REPORT_TZ_OFFSET_MS);
}

/**
 * {@link analyticsHeadline} and the period before it, from the orders of
 * twice the period ({@link reportsOverview} reads them once): every figure
 * on Raporlar is read against the same stretch of time just before it
 * (Innex, 22 Eki 2026), cut at the same point ({@link previousPeriodEnd}).
 */
export function comparedHeadlines(
  orders: readonly RevenueOrder[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
): AnalyticsCompared {
  const inCurrent = reportPeriodFilter(granularity, count, now);
  const inBoth = reportPeriodFilter(granularity, count * 2, now);
  const end = previousPeriodEnd(granularity, count, now).getTime();
  return {
    current: headlineFrom(orders.filter((o) => inCurrent(o.createdAt))),
    previous: headlineFrom(
      orders.filter(
        (o) =>
          inBoth(o.createdAt) &&
          !inCurrent(o.createdAt) &&
          Date.parse(o.createdAt) <= end,
      ),
    ),
  };
}

/**
 * The pure half of {@link analyticsHeadline}, exported for tests.
 *
 * The page said "Net ciro" over a figure that was gross (refunded orders in
 * at their full total), with a refund line beside it that also summed the
 * refunds of cancelled orders the gross never counted. Both figures now read
 * the same orders ({@link isReportableOrder}), and net is gross minus those
 * refunds, per order as {@link bucketRevenue} books it, so the headline and
 * the chart agree.
 */
export function headlineFrom(
  orders: ReadonlyArray<Pick<AdminOrder, "status" | "totalMinor" | "refunds">>,
): AnalyticsHeadline {
  let grossRevenueMinor = 0;
  let netRevenueMinor = 0;
  let refundedMinor = 0;
  let totalOrders = 0;
  for (const o of orders) {
    if (!isReportableOrder(o)) continue;
    const refunded = o.refunds.reduce((r, x) => r + x.amountMinor, 0);
    totalOrders += 1;
    grossRevenueMinor += o.totalMinor;
    refundedMinor += refunded;
    netRevenueMinor += Math.max(0, o.totalMinor - refunded);
  }
  return {
    grossRevenueMinor,
    netRevenueMinor,
    totalOrders,
    averageOrderMinor:
      totalOrders > 0 ? Math.round(grossRevenueMinor / totalOrders) : 0,
    refundedMinor,
  };
}

export type { KaraokeRevenueRow } from "./karaoke-money";

export interface KaraokeRevenue {
  /** Everything the POS collected for bookings, refunds not taken off. */
  collectedMinor: number;
  /** Paid back in full (`refunded`). */
  refundedMinor: number;
  /** Collected minus refunded: what the köşk keeps. */
  netMinor: number;
  /** Bookings whose money is still with the köşk (paid or refund pending). */
  paidCount: number;
  /** Part of net whose refund was started and is not settled yet. */
  refundPendingMinor: number;
  /** Net in the chart's period (same buckets as the order revenue). */
  periodNetMinor: number;
  periodCount: number;
}

/**
 * Prepaid karaoke (16 Eki 2026) in the reports. The reports read only
 * `orders`, so the money collected for bookings was in no figure.
 *
 * Read from `karaoke_reservations`: `paidMinor` of every booking the POS
 * collected, minus what was refunded: the whole payment (a `refunded` row
 * nets to 0), or a late cancel's share (`refundMinor`, P2a), whose kept part
 * is the köşk's revenue. A `refunding` row still counts in full, but for
 * what had already gone back by hand before an hour sold again made it owe
 * more (`refundSettledMinor`): the money owed has not gone back (CLAUDE.md
 * rule 29) and is shown apart as "iadesi bekleyen". The period figure books
 * a payment in the bucket of its `paidAt`, and its refund against that same
 * bucket, as the order chart does. Counted by {@link karaokeRevenueFrom}.
 *
 * The read: every booking whose money reached the POS.
 */
async function karaokeRevenueRows(ctx: string): Promise<KaraokeRevenueRow[]> {
  return rows<KaraokeRevenueRow>(
    await getDb()
      .from(TABLES.karaokeReservations)
      .select(
        "paymentStatus, paidMinor, refundMinor, refundSettledMinor, paidAt, createdAt",
      )
      .in("paymentStatus", [...KARAOKE_COLLECTED]),
    ctx,
  );
}

// ─── Prepaid karaoke inside the order reports (22 Kas 2026) ───────────────
//
// Operator: "raporlarda karaoke cirosu online'da gözükmüyor". Raporlar read
// only `orders`, so a booking paid by card on the site was online revenue
// that sat in no tile and no bar of the chart, only in its own card at the
// foot of the page. It is in "Net ciro", "Brüt ciro" and "İade" now, booked
// as `karaokeRevenueFrom` books it (on the day it was paid, its refund
// against that same day). "Sipariş" and "Ortalama sepet" stay the orders'
// own: a booking is not an order. A booking taken at the köşk (`desk`,
// nothing collected by the POS) is not online revenue and is not counted;
// its money is rung up at the till.

/** What prepaid karaoke adds to a report figure. */
export interface KaraokeShare {
  /** What the POS collected for bookings (inside "Brüt ciro"). */
  grossMinor: number;
  /** What the köşk keeps of it (inside "Net ciro"). */
  netMinor: number;
  /** Collected and given back (inside "İade"). */
  refundedMinor: number;
  /** Bookings whose money, or a part of it, is still with the köşk. */
  count: number;
}

interface KaraokeEntry {
  at: Date;
  paid: number;
  kept: number;
}

/** A collected booking on the instant the reports book it at: its payment. */
function karaokeEntries(
  bookings: readonly KaraokeRevenueRow[],
): KaraokeEntry[] {
  const out: KaraokeEntry[] = [];
  for (const r of bookings) {
    const money = karaokeMoneyOf(r);
    if (!money) continue;
    const at = new Date(r.paidAt || r.createdAt);
    if (Number.isNaN(at.getTime())) continue;
    out.push({ at, paid: money.paidMinor, kept: money.keptMinor });
  }
  return out;
}

function addToShare(share: KaraokeShare, e: KaraokeEntry): void {
  share.grossMinor += e.paid;
  share.netMinor += e.kept;
  share.refundedMinor += e.paid - e.kept;
  // As the karaoke card counts them: a booking paid back in full is none.
  if (e.kept > 0) share.count += 1;
}

/**
 * The order buckets with prepaid karaoke added: collected into gross, kept
 * into net, the difference into refunds. `orderCount` is untouched, and the
 * karaoke part rides along so a figure per order can leave it out.
 */
export function withKaraokeBuckets(
  buckets: readonly RevenueBucket[],
  bookings: readonly KaraokeRevenueRow[],
  granularity: BucketGranularity,
): RevenueBucket[] {
  const out = buckets.map((b) => ({
    ...b,
    karaokeGrossMinor: 0,
    karaokeNetMinor: 0,
  }));
  const byKey = new Map(out.map((b) => [b.bucket, b]));
  for (const e of karaokeEntries(bookings)) {
    const slot = byKey.get(bucketKey(istanbulWall(e.at), granularity));
    if (!slot) continue;
    slot.grossMinor += e.paid;
    slot.revenueMinor += e.kept;
    slot.refundedMinor += e.paid - e.kept;
    slot.karaokeGrossMinor += e.paid;
    slot.karaokeNetMinor += e.kept;
  }
  return out;
}

/**
 * Prepaid karaoke of the period and of the same stretch just before it,
 * cut as {@link comparedHeadlines} cuts the orders.
 */
export function karaokeShares(
  bookings: readonly KaraokeRevenueRow[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
): { current: KaraokeShare; previous: KaraokeShare } {
  const inCurrent = reportPeriodFilter(granularity, count, now);
  const inBoth = reportPeriodFilter(granularity, count * 2, now);
  const end = previousPeriodEnd(granularity, count, now).getTime();
  const current: KaraokeShare = {
    grossMinor: 0,
    netMinor: 0,
    refundedMinor: 0,
    count: 0,
  };
  const previous: KaraokeShare = { ...current };
  for (const e of karaokeEntries(bookings)) {
    const iso = e.at.toISOString();
    if (inCurrent(iso)) addToShare(current, e);
    else if (inBoth(iso) && e.at.getTime() <= end) addToShare(previous, e);
  }
  return { current, previous };
}

/**
 * A headline with prepaid karaoke in its money. The order count and the
 * basket (gross per order) stay the orders' own.
 */
export function headlineWithKaraoke(
  headline: AnalyticsHeadline,
  share: KaraokeShare,
): AnalyticsHeadline {
  return {
    ...headline,
    grossRevenueMinor: headline.grossRevenueMinor + share.grossMinor,
    netRevenueMinor: headline.netRevenueMinor + share.netMinor,
    refundedMinor: headline.refundedMinor + share.refundedMinor,
  };
}

/**
 * What prepaid karaoke adds to {@link revenuePaceAt}: kept money of the
 * bookings paid on the köşk's day `daysAgo` days back, up to the clock time
 * of `now`.
 */
export function karaokePaceAt(
  bookings: readonly KaraokeRevenueRow[],
  now: Date,
  daysAgo: number,
): number {
  const wall = istanbulWall(now);
  const midnight = new Date(wall);
  midnight.setUTCHours(0, 0, 0, 0);
  const elapsed = wall.getTime() - midnight.getTime();
  const from = midnight.getTime() - REPORT_TZ_OFFSET_MS - daysAgo * DAY_MS;
  const to = from + elapsed;
  let kept = 0;
  for (const e of karaokeEntries(bookings)) {
    const at = e.at.getTime();
    if (at >= from && at <= to) kept += e.kept;
  }
  return kept;
}

/** Everything Raporlar draws but the top list, from two reads. */
export interface ReportsOverview {
  /** The tiles, prepaid karaoke inside their money. */
  compared: AnalyticsCompared;
  /** The chart's buckets, prepaid karaoke inside their money. */
  buckets: RevenueBucket[];
  /** The karaoke card: the period's and all time's figures. */
  karaoke: KaraokeRevenue;
  /** How much of the tiles is karaoke, for the line that says so. */
  karaokeShare: { current: KaraokeShare; previous: KaraokeShare };
}

/**
 * Raporlar's figures for a period: the orders of twice the period (the
 * tiles' comparison) and the collected bookings, read once each.
 *
 * `branch` narrows them to one branch (`?sube=`, 4 Dec 2026): its orders,
 * and the karaoke room's bookings only at the room's branch (Tuzla); at
 * another branch there is no karaoke to add. Null reads every branch.
 */
export async function reportsOverview(
  granularity: BucketGranularity,
  count: number,
  branch: string | null = null,
): Promise<ReportsOverview> {
  const now = new Date();
  const [orders, bookings] = await Promise.all([
    reportOrders(
      ["status", "createdAt", "totalMinor", "refunds"],
      "reportsOverview",
      reportPeriodSince(granularity, count * 2, now),
      branch,
    ),
    viewIncludesKaraoke(branch)
      ? karaokeRevenueRows("reportsOverview")
      : Promise.resolve([]),
  ]);
  return reportsOverviewFrom(orders, bookings, granularity, count, now);
}

/** The pure half of {@link reportsOverview}. */
export function reportsOverviewFrom(
  orders: readonly RevenueOrder[],
  bookings: readonly KaraokeRevenueRow[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
): ReportsOverview {
  const karaokeShare = karaokeShares(bookings, granularity, count, now);
  const compared = comparedHeadlines(orders, granularity, count, now);
  return {
    compared: {
      current: headlineWithKaraoke(compared.current, karaokeShare.current),
      previous: headlineWithKaraoke(compared.previous, karaokeShare.previous),
    },
    buckets: withKaraokeBuckets(
      bucketRevenue([...orders], granularity, count, now),
      bookings,
      granularity,
    ),
    karaoke: karaokeRevenueFrom(bookings, granularity, count, now),
    karaokeShare,
  };
}

/** The karaoke card's figures, from {@link karaokeRevenueRows}' read. */
export function karaokeRevenueFrom(
  bookings: readonly KaraokeRevenueRow[],
  granularity: BucketGranularity,
  count: number,
  now: Date,
): KaraokeRevenue {
  const period = new Set(
    bucketRevenue([], granularity, count, now).map((b) => b.bucket),
  );
  const out: KaraokeRevenue = {
    collectedMinor: 0,
    refundedMinor: 0,
    netMinor: 0,
    paidCount: 0,
    refundPendingMinor: 0,
    periodNetMinor: 0,
    periodCount: 0,
  };
  for (const r of bookings) {
    const money = karaokeMoneyOf(r);
    if (!money) continue;
    const { paidMinor: paid, keptMinor: kept } = money;
    out.collectedMinor += paid;
    out.refundedMinor += paid - kept;
    out.netMinor += kept;
    if (kept > 0) out.paidCount += 1;
    out.refundPendingMinor += money.refundPendingMinor;
    const at = new Date(r.paidAt || r.createdAt);
    if (Number.isNaN(at.getTime())) continue;
    if (period.has(bucketKey(istanbulWall(at), granularity)) && kept > 0) {
      out.periodNetMinor += kept;
      out.periodCount += 1;
    }
  }
  return out;
}

// ─── Gün sonu (admin UI v2, UI-18) ────────────────────────────────────────

/** An order as the Gün sonu sheet counts it. */
export type DayCloseOrder = RevenueOrder &
  Pick<
    AdminOrder,
    "id" | "orderNo" | "channel" | "kind" | "source" | "branch"
  >;

/** An order that carries a refund: the day's refunds are read off its ledger. */
export type DayCloseRefundedOrder = Pick<
  AdminOrder,
  "id" | "orderNo" | "refunds" | "branch"
>;

/** A booking on the day's calendar, as far as the evening's tally goes. */
export interface DayCloseBooking {
  id: string;
  date: string;
  startHour: number;
  hours: number;
  status: string;
  paymentStatus?: string | null;
  updatedAt: string;
}

/** A booking whose money reached the POS: `karaokeRevenueFrom`'s rows, with the refund's day. */
export type DayCloseKaraokeMoney = KaraokeRevenueRow & {
  id: string;
  refundedAt?: string | null;
  /** The refunds recorded by hand, each with its amount and instant. */
  refundSteps?: Array<{ minor: number; at: string }> | null;
};

/** A loyalty ledger row, without the member (the sheet names nobody). */
export interface DayCloseStamp {
  kind: string;
  delta: number;
  source: string;
  orderId: string;
  createdAt: string;
}

export type DayCloseStockMove = Pick<
  AdminStockMove,
  "productId" | "productName" | "delta" | "stockAfter" | "reason" | "createdAt"
>;

/** Everything the Gün sonu sheet reads, for one Istanbul day. */
export interface DayCloseRows {
  /**
   * Orders placed in the day, read with a day's margin on each side, as the
   * reports read theirs (`reportPeriodSince`): which day an order belongs
   * to is decided by `reportPeriodFilter`, not by the SQL bound.
   */
  orders: DayCloseOrder[];
  /** Every order with a refund; the day's refunds are those dated in it. */
  refunded: DayCloseRefundedOrder[];
  /** The karaoke bookings on the day's calendar. */
  bookings: DayCloseBooking[];
  /** The bookings whose money reached the POS (`karaokeRevenueFrom`'s read). */
  karaokeMoney: DayCloseKaraokeMoney[];
  /** The loyalty ledger rows written in the day. */
  stamps: DayCloseStamp[];
  /** The stock moves of the day, oldest first. */
  stockMoves: DayCloseStockMove[];
}

/**
 * The one read of the Gün sonu sheet (`/admin/raporlar/gun-sonu`): the rows
 * of one Istanbul day (`day` = "YYYY-MM-DD"), for owner and manager only
 * (the page's `requireRole("reports")`). Money is counted by the report
 * functions above (`headlineFrom`, `reportPeriodFilter`,
 * `karaokeRevenueFrom`) in `lib/admin/day-close.ts`, so the sheet and
 * Raporlar never disagree about the same day. No customer column is read:
 * not the name, the e-mail or the phone of an order, a booking or a stamp.
 */
export async function dayCloseRows(day: string): Promise<DayCloseRows> {
  await ensureSeed();
  const sb = getDb();
  const ctx = "dayCloseRows";
  const start = istanbulDayStartIso(day);
  const end = istanbulDayStartIso(day, 1);
  const [orders, refunded, bookings, karaokeMoney, stamps, stockMoves] =
    await Promise.all([
      sb
        .from(TABLES.orders)
        .select(
          "id, orderNo, status, createdAt, totalMinor, refunds, channel, kind, source, branch",
        )
        .gte("createdAt", istanbulDayStartIso(day, -1))
        .lt("createdAt", istanbulDayStartIso(day, 2))
        .order("orderNo", { ascending: true })
        .then((r) => rows<DayCloseOrder>(r, `${ctx}.orders`)),
      sb
        .from(TABLES.orders)
        .select("id, orderNo, refunds, branch")
        .neq("refunds", [])
        .then((r) => rows<DayCloseRefundedOrder>(r, `${ctx}.refunds`)),
      sb
        .from(TABLES.karaokeReservations)
        .select("id, date, startHour, hours, status, paymentStatus, updatedAt")
        .eq("date", day)
        .then((r) => rows<DayCloseBooking>(r, `${ctx}.bookings`)),
      sb
        .from(TABLES.karaokeReservations)
        .select(
          "id, paymentStatus, paidMinor, refundMinor, refundSettledMinor, refundSteps, paidAt, createdAt, refundedAt",
        )
        .in("paymentStatus", [...KARAOKE_COLLECTED])
        .then((r) => rows<DayCloseKaraokeMoney>(r, `${ctx}.karaokeMoney`)),
      sb
        .from(TABLES.loyaltyStamps)
        .select("kind, delta, source, orderId, createdAt")
        .gte("createdAt", start)
        .lt("createdAt", end)
        .then((r) => rows<DayCloseStamp>(r, `${ctx}.stamps`)),
      sb
        .from(TABLES.stockMoves)
        .select("productId, productName, delta, stockAfter, reason, createdAt")
        .gte("createdAt", start)
        .lt("createdAt", end)
        .order("createdAt", { ascending: true })
        .then((r) => rows<DayCloseStockMove>(r, `${ctx}.stock`)),
    ]);
  return { orders, refunded, bookings, karaokeMoney, stamps, stockMoves };
}

// ─── Shop hero slides ─────────────────────────────────────────────────────

export interface AdminShopHeroSlide {
  id: string;
  /** H1 başlık (italik serif olarak render edilir, son kelime script vurgu alabilir). */
  title: string;
  /** Başlığın altındaki küçük yazı; eyebrow tarzı veya küçük açıklama. */
  subtitle: string;
  /** Arkadaki görsel URL'si (full-width). Boşsa altın gradient fallback render edilir. */
  imageUrl: string;
  /** CTA buton yazısı - boşsa buton render edilmez. */
  ctaLabel: string;
  /** CTA hedef URL - full URL veya yerel "/odeme" gibi. */
  ctaHref: string;
  /** Metin teması: arka plan koyu görsel ise "light", aydınlık ise "dark". */
  textTheme: "light" | "dark";
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function listShopHeroSlides(): Promise<AdminShopHeroSlide[]> {
  const sb = getDb();
  return rows<AdminShopHeroSlide>(
    await sb
      .from(TABLES.shopHeroSlides)
      .select("*")
      .order("sortOrder", { ascending: true })
      .order("createdAt", { ascending: true }),
    "listShopHeroSlides",
  );
}

export async function listActiveShopHeroSlides(): Promise<
  AdminShopHeroSlide[]
> {
  return publicRead(
    "listActiveShopHeroSlides",
    [],
    listActiveShopHeroSlidesLive,
  );
}

/** `listActiveShopHeroSlides` without the outage fallback (throws instead). */
export async function listActiveShopHeroSlidesLive(): Promise<
  AdminShopHeroSlide[]
> {
  const all = await listShopHeroSlides();
  return all
    .filter((s) => s.isActive)
    .map((s) => ({
      ...s,
      imageUrl: servedImage(
        s.imageUrl,
        heroImagePath(s.id, imageVersion(s.imageUrl)),
      ),
    }));
}

export async function getShopHeroSlide(
  id: string,
): Promise<AdminShopHeroSlide | null> {
  const sb = getDb();
  return one<AdminShopHeroSlide>(
    await sb.from(TABLES.shopHeroSlides).select("*").eq("id", id).maybeSingle(),
    "getShopHeroSlide",
  );
}

export interface ShopHeroSlideInput {
  title: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  textTheme: "light" | "dark";
  sortOrder: number;
  isActive: boolean;
}

function normalizeSlide(input: ShopHeroSlideInput): ShopHeroSlideInput {
  return {
    title: input.title.trim().slice(0, 120),
    subtitle: input.subtitle.trim().slice(0, 300),
    /* 4 MB clamp - yeterli data URL'i ve normal CDN URL'lerini kapsar.
       Hero görseli için 1920px JPEG @ 0.85 kalite tipik olarak ~600-1500KB
       base64 boyutuna ulaşır; sabit 500 char limiti URL'i kesip görseli
       bozardı. */
    imageUrl: input.imageUrl.trim().slice(0, 4 * 1024 * 1024),
    ctaLabel: input.ctaLabel.trim().slice(0, 40),
    ctaHref: input.ctaHref.trim().slice(0, 200),
    textTheme: input.textTheme === "dark" ? "dark" : "light",
    sortOrder: Number.isFinite(input.sortOrder)
      ? Math.max(0, Math.floor(input.sortOrder))
      : 0,
    isActive: !!input.isActive,
  };
}

export async function createShopHeroSlide(
  input: ShopHeroSlideInput,
): Promise<AdminShopHeroSlide> {
  const sb = getDb();
  const now = new Date().toISOString();
  const slide: AdminShopHeroSlide = {
    id: `shero-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...normalizeSlide(input),
    createdAt: now,
    updatedAt: now,
  };
  check(
    await sb.from(TABLES.shopHeroSlides).insert(slide),
    "createShopHeroSlide",
  );
  return slide;
}

export async function updateShopHeroSlide(
  id: string,
  input: ShopHeroSlideInput,
): Promise<AdminShopHeroSlide | null> {
  const sb = getDb();
  const update = {
    ...normalizeSlide(input),
    updatedAt: new Date().toISOString(),
  };
  check(
    await sb.from(TABLES.shopHeroSlides).update(update).eq("id", id),
    "updateShopHeroSlide",
  );
  return getShopHeroSlide(id);
}

/** True when a slide was removed (false: it was already gone). */
export async function deleteShopHeroSlide(id: string): Promise<boolean> {
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.shopHeroSlides).delete().eq("id", id).select("id"),
    "deleteShopHeroSlide",
  );
  return deleted.length > 0;
}

/** The list's "Yayına al" / "Yayından kaldır": true when the slide was there. */
export async function setShopHeroSlideActive(
  id: string,
  isActive: boolean,
): Promise<boolean> {
  return setRowActive(
    TABLES.shopHeroSlides,
    id,
    isActive,
    "setShopHeroSlideActive",
  );
}

/** The list's ↑ / ↓, in the shop's order. */
export async function moveShopHeroSlide(
  id: string,
  direction: "up" | "down",
): Promise<MoveOutcome> {
  return moveRowInList(
    TABLES.shopHeroSlides,
    await listOrder(TABLES.shopHeroSlides, "moveShopHeroSlide"),
    id,
    direction,
    "moveShopHeroSlide",
  );
}

// ─── Editorial content (reels / press / story) ─────────────────
//
// All five are simple sortable + toggleable lists. A single generic factory
// gives each one a seed-on-first-read + CRUD surface backed by the database, so
// the admin panel can manage what used to be hardcoded in data.ts. The
// customer SPA reads the *Active* lists via page.tsx props.

interface ContentRowBase {
  id: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

function contentResource<Row extends ContentRowBase>(
  table: string,
  seed: Row[],
  idPrefix: string,
) {
  const ensure = memoizeUntilRejected(async (): Promise<void> => {
    await seedOnce(table, async () => {
      const sb = getDb();
      check(
        await sb.from(table).upsert(
          seed.map((s) => ({ ...s })),
          {
            onConflict: "id",
            ignoreDuplicates: true,
          },
        ),
        `seed.${table}`,
      );
    });
  });

  type Input = Omit<Row, "id" | "createdAt" | "updatedAt">;

  const list = async (): Promise<Row[]> => {
    await ensure();
    const sb = getDb();
    return rows<Row>(
      await sb
        .from(table)
        .select("*")
        .order("sortOrder", { ascending: true })
        .order("createdAt", { ascending: true }),
      `list.${table}`,
    );
  };

  const listActive = async (): Promise<Row[]> =>
    (await list()).filter((r) => r.isActive);

  const get = async (id: string): Promise<Row | null> => {
    await ensure();
    const sb = getDb();
    return one<Row>(
      await sb.from(table).select("*").eq("id", id).maybeSingle(),
      `get.${table}`,
    );
  };

  const create = async (input: Input): Promise<Row> => {
    await ensure();
    const sb = getDb();
    const now = new Date().toISOString();
    const row = {
      ...(input as object),
      id: `${idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: now,
      updatedAt: now,
    } as Row;
    check(await sb.from(table).insert(row), `create.${table}`);
    return row;
  };

  const update = async (id: string, input: Input): Promise<Row | null> => {
    await ensure();
    const sb = getDb();
    check(
      await sb
        .from(table)
        .update({ ...(input as object), updatedAt: new Date().toISOString() })
        .eq("id", id),
      `update.${table}`,
    );
    return get(id);
  };

  /** True when a row was removed (false: it was already gone). */
  const remove = async (id: string): Promise<boolean> => {
    await ensure();
    const sb = getDb();
    const deleted = rows<{ id: string }>(
      await sb.from(table).delete().eq("id", id).select("id"),
      `delete.${table}`,
    );
    return deleted.length > 0;
  };

  return { list, listActive, get, create, update, remove };
}

// ── Press ────────────────────────────────────────────────────────────────--
export interface AdminPress extends ContentRowBase {
  name: string;
  quote: string;
}
export interface PressInput {
  name: string;
  quote: string;
  sortOrder: number;
  isActive: boolean;
}
const SEED_PRESS_ROWS: AdminPress[] = SEED_PRESS.map((p, i) => ({
  id: `press-${String(i + 1).padStart(3, "0")}`,
  name: p.name,
  quote: p.quote,
  sortOrder: i,
  isActive: true,
  createdAt: "",
  updatedAt: "",
}));
const pressResource = contentResource<AdminPress>(
  TABLES.press,
  SEED_PRESS_ROWS,
  "press",
);
export const listPress = pressResource.list;
export const listActivePress = (): Promise<AdminPress[]> =>
  publicRead("listActivePress", pressFallback(), listActivePressLive);
/** `listActivePress` without the outage fallback (throws instead). */
export const listActivePressLive = (): Promise<AdminPress[]> =>
  pressResource.listActive();
/** The bundled press quotes an outage shows. */
export const pressFallback = (): AdminPress[] =>
  SEED_PRESS_ROWS.filter((r) => r.isActive);
export const createPress = (i: PressInput) => pressResource.create(i);
export const updatePress = (id: string, i: PressInput) =>
  pressResource.update(id, i);
export const deletePress = pressResource.remove;

// ── Story timeline ──────────────────────────────────────────────────────--
export interface AdminStoryEvent extends ContentRowBase {
  year: string;
  title: string;
  body: string;
}
export interface StoryEventInput {
  year: string;
  title: string;
  body: string;
  sortOrder: number;
  isActive: boolean;
}
const SEED_STORY_ROWS: AdminStoryEvent[] = SEED_STORY.heritage.map((e, i) => ({
  id: `story-${String(i + 1).padStart(3, "0")}`,
  year: e.y,
  title: e.t,
  body: e.d,
  sortOrder: i,
  isActive: true,
  createdAt: "",
  updatedAt: "",
}));
const storyResource = contentResource<AdminStoryEvent>(
  TABLES.storyTimeline,
  SEED_STORY_ROWS,
  "story",
);
export const listStoryEvents = storyResource.list;
export const listActiveStoryEvents = (): Promise<AdminStoryEvent[]> =>
  publicRead("listActiveStoryEvents", storyFallback(), listActiveStoryLive);
/** `listActiveStoryEvents` without the outage fallback (throws instead). */
export const listActiveStoryLive = (): Promise<AdminStoryEvent[]> =>
  storyResource.listActive();
/** The bundled timeline an outage shows. */
export const storyFallback = (): AdminStoryEvent[] =>
  SEED_STORY_ROWS.filter((r) => r.isActive);
export const createStoryEvent = (i: StoryEventInput) => storyResource.create(i);
export const updateStoryEvent = (id: string, i: StoryEventInput) =>
  storyResource.update(id, i);
export const deleteStoryEvent = storyResource.remove;

// ─── Mobile app home content ──────────────────────────────────────────────
//
// The app's home screen carries a hero carousel and an announcements strip.
// Both are editorial: swapping a seasonal slide must not require an app store
// submission, so they live here and the app reads them over the API.
//
// Kept separate from `shop_hero_slides`, which is web-shaped (a full-width
// image, an absolute ctaHref). The app paints a brand `tone` and takes an
// OPTIONAL https image on top of it, and it needs a route KEY rather than a
// URL - CMS text must never be able to drive native navigation directly.

// The tones, routes, kinds and their labels live in a client-safe module and
// are re-exported here, so server code can keep importing them from the store
// while "use client" forms import them WITHOUT dragging `server-only` and `pg`
// into the browser bundle. See src/lib/admin/app-content-schema.ts.
export {
  APP_SLIDE_TONES,
  APP_SLIDE_TONE_LABELS,
  APP_SLIDE_ROUTES,
  APP_SLIDE_ROUTE_LABELS,
  isAppSlideRoute,
  APP_ANNOUNCEMENT_KINDS,
  APP_ANNOUNCEMENT_KIND_LABELS,
  APP_POST_KINDS,
  APP_POST_KIND_LABELS,
} from "./app-content-schema";
export type {
  AppSlideTone,
  AppSlideRoute,
  AppAnnouncementKind,
  AppPostKind,
} from "./app-content-schema";

export interface AdminAppSlide {
  id: string;
  /** Small kicker above the headline, e.g. "EVİN İMZASI". */
  eyebrow: string;
  title: string;
  body: string;
  /** Empty means the slide renders without a call to action. */
  ctaLabel: string;
  ctaRoute: string;
  tone: AppSlideTone;
  /** Absolute https URL painted over the tone, or "" for a plain ground. */
  image: string;
  sortOrder: number;
  isActive: boolean;
  /** ISO-8601; empty means unbounded. */
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAppAnnouncement {
  id: string;
  kind: AppAnnouncementKind;
  title: string;
  body: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Seed order is chosen so the burgundy slide never neighbours a green one:
 * premium → paper → brand → inverse. Burgundy against green measures 1.23:1
 * and the two blur into one another; the app's carousel shows the edges of
 * neighbouring slides, so the ordering matters visually.
 */
// Publish windows live in ./publish-window, which carries no "server-only":
// the /admin/mobil forms are client components and render the same instants.
export {
  isPublishWindowOpen,
  normalizePublishInstant,
  parsePublishInstant,
  toDateTimeLocalInput,
} from "./publish-window";
import {
  isPublishWindowOpen,
  normalizePublishInstant,
  parsePublishInstant,
} from "./publish-window";

export async function listAppSlides(): Promise<AdminAppSlide[]> {
  const sb = getDb();
  return rows<AdminAppSlide>(
    await sb
      .from(TABLES.appHeroSlides)
      .select("*")
      .order("sortOrder", { ascending: true })
      .order("createdAt", { ascending: true }),
    "listAppSlides",
  );
}

/** What the mobile API serves: active, in-window, in order. */
export async function listActiveAppSlides(): Promise<AdminAppSlide[]> {
  return publicRead("listActiveAppSlides", [], async () => {
    const all = await listAppSlides();
    return all.filter((s) => s.isActive && isPublishWindowOpen(s));
  });
}

export async function getAppSlide(id: string): Promise<AdminAppSlide | null> {
  const sb = getDb();
  return one<AdminAppSlide>(
    await sb.from(TABLES.appHeroSlides).select("*").eq("id", id).maybeSingle(),
    "getAppSlide",
  );
}

export interface AppSlideInput {
  eyebrow: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaRoute: string;
  tone: AppSlideTone;
  image: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
}

function normalizeAppSlide(input: AppSlideInput): AppSlideInput {
  const route = input.ctaRoute.trim();
  return {
    eyebrow: input.eyebrow.trim().slice(0, 32),
    title: input.title.trim().slice(0, 80),
    body: input.body.trim().slice(0, 240),
    ctaLabel: input.ctaLabel.trim().slice(0, 32),
    // Fail closed: an unrecognised route becomes "no action" rather than
    // reaching the app as an unknown target.
    ctaRoute: isAppSlideRoute(route) ? route : "",
    tone: APP_SLIDE_TONES.includes(input.tone) ? input.tone : "paper",
    // Same parse as a post's picture: the phone fetches this URL on every
    // home-screen load, so a data: blob or a bare path is stored as "" (plain
    // tone) rather than shipped to every device.
    image: safeHttpsUrl(input.image),
    sortOrder: Number.isFinite(input.sortOrder)
      ? Math.max(0, Math.floor(input.sortOrder))
      : 0,
    isActive: !!input.isActive,
    startsAt: normalizePublishInstant(input.startsAt),
    endsAt: normalizePublishInstant(input.endsAt),
  };
}

export async function createAppSlide(
  input: AppSlideInput,
): Promise<AdminAppSlide> {
  const sb = getDb();
  const now = new Date().toISOString();
  const slide: AdminAppSlide = {
    id: `aslide-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...normalizeAppSlide(input),
    createdAt: now,
    updatedAt: now,
  };
  check(await sb.from(TABLES.appHeroSlides).insert(slide), "createAppSlide");
  return slide;
}

export async function updateAppSlide(
  id: string,
  input: AppSlideInput,
): Promise<AdminAppSlide | null> {
  const sb = getDb();
  check(
    await sb
      .from(TABLES.appHeroSlides)
      .update({
        ...normalizeAppSlide(input),
        updatedAt: new Date().toISOString(),
      })
      .eq("id", id),
    "updateAppSlide",
  );
  return getAppSlide(id);
}

/** True when a slide was removed (false: it was already gone). */
export async function deleteAppSlide(id: string): Promise<boolean> {
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.appHeroSlides).delete().eq("id", id).select("id"),
    "deleteAppSlide",
  );
  return deleted.length > 0;
}

/** The list's "Yayına al" / "Yayından kaldır": true when the slide was there. */
export async function setAppSlideActive(
  id: string,
  isActive: boolean,
): Promise<boolean> {
  return setRowActive(TABLES.appHeroSlides, id, isActive, "setAppSlideActive");
}

/** The list's ↑ / ↓, in the app's order. */
export async function moveAppSlide(
  id: string,
  direction: "up" | "down",
): Promise<MoveOutcome> {
  return moveRowInList(
    TABLES.appHeroSlides,
    await listOrder(TABLES.appHeroSlides, "moveAppSlide"),
    id,
    direction,
    "moveAppSlide",
  );
}

// ─── Mobile app posts: campaigns, collaborations, events ──────────────────
//
// Image-first cards in a horizontally scrollable strip below the hero. Unlike a
// hero slide, a post may point OUTWARD - at an Instagram collaboration or a
// ticket page - which is why its destination is a validated https URL opened in
// an in-app browser rather than a route key resolved natively.

export interface AdminAppPost {
  id: string;
  kind: AppPostKind;
  title: string;
  body: string;
  /** Absolute https URL, or a data: URL uploaded from the panel. */
  image: string;
  /** Optional outward link. https only. */
  linkUrl: string;
  linkLabel: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Id of the campaign e-mail opened for this post, or "" - the column's
   * default (migration 20260908150000). Set once by `setAppPostEmailCampaign`
   * and never cleared, so no later save can mail the members twice. Optional
   * in the type only so a post assembled in memory need not carry it; a row
   * read from the table always does.
   */
  emailCampaignId?: string;
}

export interface AppPostInput {
  kind: AppPostKind;
  title: string;
  body: string;
  image: string;
  linkUrl: string;
  linkLabel: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
}

/**
 * Fails closed on anything that is not plainly an https URL.
 *
 * This is the one field where panel text becomes a destination, so the check is
 * a parse rather than a pattern: `new URL` rejects the malformed cases a regex
 * waves through, and the protocol test rejects `javascript:` and `data:` - the
 * two that turn a link into an injection.
 */
function safeHttpsUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString().slice(0, 2048) : "";
  } catch {
    return "";
  }
}

function normalizeAppPost(input: AppPostInput): AppPostInput {
  return {
    kind: APP_POST_KINDS.includes(input.kind) ? input.kind : "campaign",
    title: input.title.trim().slice(0, 80),
    body: input.body.trim().slice(0, 280),
    // The image goes through the same parse as the link. The form promises
    // "https ile başlayan tam adres", and a promise the store does not enforce
    // is a promise the panel breaks the first time someone pastes a path.
    image: safeHttpsUrl(input.image),
    linkUrl: safeHttpsUrl(input.linkUrl),
    linkLabel: input.linkLabel.trim().slice(0, 32),
    sortOrder: Number.isFinite(input.sortOrder)
      ? Math.max(0, Math.floor(input.sortOrder))
      : 0,
    isActive: !!input.isActive,
    startsAt: normalizePublishInstant(input.startsAt),
    endsAt: normalizePublishInstant(input.endsAt),
  };
}

export async function listAppPosts(): Promise<AdminAppPost[]> {
  const sb = getDb();
  return rows<AdminAppPost>(
    await sb
      .from(TABLES.appPosts)
      .select("*")
      .order("sortOrder", { ascending: true })
      .order("createdAt", { ascending: true }),
    "listAppPosts",
  );
}

/** What the mobile API serves: active, in-window, in order. */
export async function listActiveAppPosts(): Promise<AdminAppPost[]> {
  return publicRead("listActiveAppPosts", [], async () => {
    const all = await listAppPosts();
    return all.filter((p) => p.isActive && isPublishWindowOpen(p));
  });
}

export async function getAppPost(id: string): Promise<AdminAppPost | null> {
  const sb = getDb();
  return one<AdminAppPost>(
    await sb.from(TABLES.appPosts).select("*").eq("id", id).maybeSingle(),
    "getAppPost",
  );
}

export async function createAppPost(
  input: AppPostInput,
): Promise<AdminAppPost> {
  const sb = getDb();
  const now = new Date().toISOString();
  const post: AdminAppPost = {
    id: `apost-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...normalizeAppPost(input),
    createdAt: now,
    updatedAt: now,
  };
  check(await sb.from(TABLES.appPosts).insert(post), "createAppPost");
  return post;
}

export async function updateAppPost(
  id: string,
  input: AppPostInput,
): Promise<AdminAppPost | null> {
  const sb = getDb();
  check(
    await sb
      .from(TABLES.appPosts)
      .update({
        ...normalizeAppPost(input),
        updatedAt: new Date().toISOString(),
      })
      .eq("id", id),
    "updateAppPost",
  );
  return getAppPost(id);
}

/**
 * Marks the post as having its campaign e-mail (`campaign_emails.id`).
 *
 * The mark is the post hook's idempotency: it is written BEFORE the campaign
 * is queued and never cleared by a later save, so editing a post can never
 * mail the members a second time (docs/EMAIL-RESEND.md §7). Conditional on
 * the column still being empty; false means the post is gone or another save
 * marked it first - the caller must then not send.
 */
export async function setAppPostEmailCampaign(
  id: string,
  campaignId: string,
): Promise<boolean> {
  const sb = getDb();
  const res = await sb
    .from(TABLES.appPosts)
    .update({ emailCampaignId: campaignId })
    .eq("id", id)
    .eq("emailCampaignId", "")
    .select("id");
  return rows<{ id: string }>(res, "setAppPostEmailCampaign").length > 0;
}

/** True when a post was removed (false: it was already gone). */
export async function deleteAppPost(id: string): Promise<boolean> {
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.appPosts).delete().eq("id", id).select("id"),
    "deleteAppPost",
  );
  return deleted.length > 0;
}

/**
 * The list's "Yayına al" / "Yayından kaldır": true when the post was there.
 * It writes `isActive` alone and never mails: a post's e-mail goes out only
 * from its form (updatePostAction's hook).
 */
export async function setAppPostActive(
  id: string,
  isActive: boolean,
): Promise<boolean> {
  return setRowActive(TABLES.appPosts, id, isActive, "setAppPostActive");
}

/** The list's ↑ / ↓, in the app's order. */
export async function moveAppPost(
  id: string,
  direction: "up" | "down",
): Promise<MoveOutcome> {
  return moveRowInList(
    TABLES.appPosts,
    await listOrder(TABLES.appPosts, "moveAppPost"),
    id,
    direction,
    "moveAppPost",
  );
}

export async function listAppAnnouncements(): Promise<AdminAppAnnouncement[]> {
  const sb = getDb();
  return rows<AdminAppAnnouncement>(
    await sb
      .from(TABLES.appAnnouncements)
      .select("*")
      .order("sortOrder", { ascending: true })
      .order("createdAt", { ascending: true }),
    "listAppAnnouncements",
  );
}

export async function listActiveAppAnnouncements(): Promise<
  AdminAppAnnouncement[]
> {
  return publicRead("listActiveAppAnnouncements", [], async () => {
    const all = await listAppAnnouncements();
    return all.filter((a) => a.isActive && isPublishWindowOpen(a));
  });
}

export async function getAppAnnouncement(
  id: string,
): Promise<AdminAppAnnouncement | null> {
  const sb = getDb();
  return one<AdminAppAnnouncement>(
    await sb
      .from(TABLES.appAnnouncements)
      .select("*")
      .eq("id", id)
      .maybeSingle(),
    "getAppAnnouncement",
  );
}

export interface AppAnnouncementInput {
  kind: AppAnnouncementKind;
  title: string;
  body: string;
  sortOrder: number;
  isActive: boolean;
  startsAt: string;
  endsAt: string;
}

function normalizeAppAnnouncement(
  input: AppAnnouncementInput,
): AppAnnouncementInput {
  return {
    kind: APP_ANNOUNCEMENT_KINDS.includes(input.kind) ? input.kind : "info",
    title: input.title.trim().slice(0, 80),
    body: input.body.trim().slice(0, 200),
    sortOrder: Number.isFinite(input.sortOrder)
      ? Math.max(0, Math.floor(input.sortOrder))
      : 0,
    isActive: !!input.isActive,
    startsAt: normalizePublishInstant(input.startsAt),
    endsAt: normalizePublishInstant(input.endsAt),
  };
}

export async function createAppAnnouncement(
  input: AppAnnouncementInput,
): Promise<AdminAppAnnouncement> {
  const sb = getDb();
  const now = new Date().toISOString();
  const row: AdminAppAnnouncement = {
    id: `aann-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ...normalizeAppAnnouncement(input),
    createdAt: now,
    updatedAt: now,
  };
  check(
    await sb.from(TABLES.appAnnouncements).insert(row),
    "createAppAnnouncement",
  );
  return row;
}

export async function updateAppAnnouncement(
  id: string,
  input: AppAnnouncementInput,
): Promise<AdminAppAnnouncement | null> {
  const sb = getDb();
  check(
    await sb
      .from(TABLES.appAnnouncements)
      .update({
        ...normalizeAppAnnouncement(input),
        updatedAt: new Date().toISOString(),
      })
      .eq("id", id),
    "updateAppAnnouncement",
  );
  return getAppAnnouncement(id);
}

/** True when an announcement was removed (false: it was already gone). */
export async function deleteAppAnnouncement(id: string): Promise<boolean> {
  const sb = getDb();
  const deleted = rows<{ id: string }>(
    await sb.from(TABLES.appAnnouncements).delete().eq("id", id).select("id"),
    "deleteAppAnnouncement",
  );
  return deleted.length > 0;
}

/** The list's "Yayına al" / "Yayından kaldır": true when it was there. */
export async function setAppAnnouncementActive(
  id: string,
  isActive: boolean,
): Promise<boolean> {
  return setRowActive(
    TABLES.appAnnouncements,
    id,
    isActive,
    "setAppAnnouncementActive",
  );
}

/** The list's ↑ / ↓, in the app's order. */
export async function moveAppAnnouncement(
  id: string,
  direction: "up" | "down",
): Promise<MoveOutcome> {
  return moveRowInList(
    TABLES.appAnnouncements,
    await listOrder(TABLES.appAnnouncements, "moveAppAnnouncement"),
    id,
    direction,
    "moveAppAnnouncement",
  );
}
