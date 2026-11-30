// Client-safe order channel vocabulary (no server-only). Imported by the
// orders list (a client component) and re-exported from the store for server
// callers, so both read the same defaults for rows written before the columns
// existed. Contract: docs/API-MOBILE.md §3.

import { HOME_BRANCH, branchLabel, branchOf } from "@/lib/panel/branches";

import { tableLabel } from "./table-calls-core";

/** Where the order came from. Absent on rows written before the app: "web". */
export type OrderChannel = "web" | "app";
/** What the order is: shop goods shipped by courier, or cafe drinks/food. */
export type OrderKind = "shop" | "cafe";
/**
 * How the order reaches the customer. Absent on older rows: "shipping".
 * `table`: an app cafe order brought to a table in the köşk, named by the
 * table's QR code (docs/API-MOBILE.md §3, 15 Eki 2026).
 */
export type OrderFulfillment = "shipping" | "pickup" | "delivery" | "table";

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  web: "Web",
  app: "Uygulama",
};

export const ORDER_KIND_LABELS: Record<OrderKind, string> = {
  shop: "Mağaza",
  cafe: "Kafe",
};

export const ORDER_FULFILLMENT_LABELS: Record<OrderFulfillment, string> = {
  shipping: "Kargo",
  pickup: "Gel-al",
  delivery: "Kurye",
  table: "Masaya servis",
};

/** Channel of an order, defaulting rows written before the column existed. */
export function orderChannel(order: { channel?: string }): OrderChannel {
  return order.channel === "app" ? "app" : "web";
}

/** Kind of an order, defaulting rows written before the column existed. */
export function orderKind(order: { kind?: string }): OrderKind {
  return order.kind === "cafe" ? "cafe" : "shop";
}

/** Fulfillment of an order, defaulting rows written before the column existed. */
export function orderFulfillment(order: {
  fulfillment?: string;
}): OrderFulfillment {
  return order.fulfillment === "pickup" ||
    order.fulfillment === "delivery" ||
    order.fulfillment === "table"
    ? order.fulfillment
    : "shipping";
}

/**
 * `shipped` means three different things and the app already says so: a pickup
 * order is ready at the counter, a delivery order is with the courier, only a
 * shop parcel is with the carrier. The panel used to call all three "Kargoda",
 * so pressing "Kargoya ver" told a member their coffee had shipped.
 */
export function shippedStatusLabel(fulfillment: OrderFulfillment): string {
  if (fulfillment === "pickup") return "Hazır";
  if (fulfillment === "delivery") return "Kuryede";
  if (fulfillment === "table") return "Masada";
  return "Kargoda";
}

/** The button that moves an order into `shipped`, in its own vocabulary. */
export function markShippedLabel(fulfillment: OrderFulfillment): string {
  if (fulfillment === "pickup") return "Teslime hazır";
  if (fulfillment === "delivery") return "Kuryeye ver";
  if (fulfillment === "table") return "Masaya götürüldü";
  return "Kargoya ver";
}

/**
 * The table an order was placed at, from its snapshot columns; null for
 * every order that is not a table order (and for rows written before the
 * columns existed).
 */
export function orderTable(order: {
  fulfillment?: string;
  tableCode?: string;
  tableName?: string;
}): { code: string; name: string } | null {
  if (order.fulfillment !== "table") return null;
  const code = String(order.tableCode ?? "").trim();
  if (!code) return null;
  return { code, name: String(order.tableName ?? "").trim() };
}

/**
 * The branch an order was made at, as its own column says: the table's
 * branch for a table order, Tuzla for every other (and for a row from before
 * branches; src/lib/panel/branches.ts `branchOf`).
 */
export function orderBranch(order: { branch?: unknown }): string {
  return branchOf(order);
}

/**
 * Where an order goes, with its branch, in the words the staff e-mail, the
 * order badge and the new-order alert share (Genel denetim, 1 Ara 2026):
 * "Tuzla · Masa 4", "Marina · Masa 4". Both branches can have a "Masa 4";
 * without the branch one of them was made twice or not at all. A table is
 * printed as the bar screen prints it (`tableLabel`: "Masa 4", a name that
 * already says "Masa ..." kept as it is). An order that is not at a table
 * keeps its fulfilment ("Gel-al", "Kurye", "Kargo"), with the branch only
 * when it is not Tuzla's: every such order is Tuzla's today.
 */
export function orderPlaceLabel(order: {
  fulfillment?: string;
  tableCode?: string;
  tableName?: string;
  branch?: unknown;
}): string {
  const branch = orderBranch(order);
  const table = orderTable(order);
  if (table) return `${branchLabel(branch)} · ${tableLabel(table)}`;
  const how = ORDER_FULFILLMENT_LABELS[orderFulfillment(order)];
  return branch === HOME_BRANCH ? how : `${branchLabel(branch)} · ${how}`;
}
