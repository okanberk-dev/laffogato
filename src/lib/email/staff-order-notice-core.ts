// Pure half of the staff "new order" e-mail: who receives it and what it
// says. NO "server-only", NO database - tests call these directly, and the
// server half (`staff-order-notice.ts`) only fetches the rows they read.

import {
  ORDER_CHANNEL_LABELS,
  ORDER_KIND_LABELS,
  orderChannel,
  orderFulfillment,
  orderKind,
  orderPlaceLabel,
} from "@/lib/admin/order-channel";
import {
  ADMIN_ROLES,
  canAccess,
  isAdminRole,
  type AdminRole,
} from "@/lib/admin/roles";
import { HOME_BRANCH, isBranchId, siteBranches } from "@/lib/panel/branches";
import { formatTRYMinor } from "@/lib/utils/commerce";

/** What Ayarlar → Bildirimler starts with (and the migration's default). */
export const DEFAULT_ORDER_NOTIFY_ROLES: AdminRole[] = [
  "owner",
  "manager",
  "cashier",
];

/** How many extra addresses the panel keeps; a list, not a newsletter. */
export const MAX_ORDER_NOTIFY_EMAILS = 20;

const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

export function isNotifyEmail(value: string): boolean {
  return value.length <= 254 && EMAIL_RE.test(value);
}

// Personal webmail, every one hosted abroad. Staff mail carries customer
// data (a first name and the order; the deletion request: name and e-mail),
// and keeping it in such an inbox is a transfer abroad that the KVKK
// Aydınlatma Metni (§14, §15) does not name and no standard contract covers
// (KVKK m.9/1, m.9/4; LEGAL-REDLINES §15.6). A company domain is trusted: its
// host cannot be read from the address (operator step 3 there).
const CONSUMER_MAILBOX_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "msn.com",
  "ymail.com",
  "rocketmail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "ya.ru",
  "mail.ru",
  "proton.me",
  "protonmail.com",
  "pm.me",
]);
const CONSUMER_MAILBOX_FAMILIES =
  /^(?:hotmail|outlook|live|windowslive|yahoo|yandex|gmx)\.[a-z]{2,}(?:\.[a-z]{2})?$/;

/** True for a personal webmail address (Gmail, Hotmail, iCloud...). */
export function isConsumerMailbox(email: string): boolean {
  const at = String(email ?? "").lastIndexOf("@");
  if (at < 0) return false;
  const domain = String(email)
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return (
    CONSUMER_MAILBOX_DOMAINS.has(domain) ||
    CONSUMER_MAILBOX_FAMILIES.test(domain)
  );
}

/**
 * The stored role list as the code may trust it: known roles only, each once,
 * in the panel's order. Anything that is not an array (a hand-edited row, a
 * row from before the column) reads as the default.
 */
export function normalizeNotifyRoles(raw: unknown): AdminRole[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ORDER_NOTIFY_ROLES];
  const wanted = new Set(
    raw.filter((r): r is string => typeof r === "string").filter(isAdminRole),
  );
  return ADMIN_ROLES.filter((r) => wanted.has(r));
}

/**
 * The extra-addresses textarea, split on commas, semicolons and line breaks,
 * lower-cased, de-duplicated. `invalid` is what the panel refuses to save.
 */
export function parseNotifyEmails(raw: string): {
  valid: string[];
  invalid: string[];
} {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of String(raw ?? "").split(/[,;\n\r]+/)) {
    const value = part.trim().toLowerCase();
    if (!value) continue;
    if (!isNotifyEmail(value)) {
      invalid.push(value);
      continue;
    }
    if (!valid.includes(value)) valid.push(value);
  }
  return { valid, invalid };
}

export interface NotifyAccount {
  email: string;
  role: AdminRole;
  /** Panel rows only; an env break-glass account is always active. */
  isActive?: boolean;
}

export interface StaffRecipient {
  email: string;
  /** The button target: the order itself when the role may open it. */
  canOpenOrders: boolean;
}

export interface RecipientSources {
  enabled: boolean;
  roles: readonly AdminRole[];
  /** `settings.orderNotifyEmails`, raw. */
  extraEmails: string;
  /** `settings.notificationEmail` (Ayarlar → "Operasyon e-postası"). */
  notificationEmail: string;
  /** `admin_users` rows. */
  panelUsers: readonly NotifyAccount[];
  /** `ADMIN_USERS` / `ADMIN_EMAIL` break-glass accounts. */
  envAdmins: readonly NotifyAccount[];
}

/**
 * One branch's own recipient list (`settings."orderNotifyBranches"[branch]`):
 * the panel roles and the extra addresses (one per line, as the general
 * field stores them). The general list and the operations address play no
 * part in an order of a branch that has an entry.
 */
export interface BranchNotifyEntry {
  roles: AdminRole[];
  emails: string;
}

/** `settings."orderNotifyBranches"`: branch id to its own list. */
export type OrderNotifyBranches = Record<string, BranchNotifyEntry>;

/**
 * The stored `orderNotifyBranches` as the code may trust it. Anything that is
 * not an object (a row from before the column, hand-edited JSON, a JSON
 * string that does not parse) reads as `{}`: every branch uses the general
 * list, today's behaviour. An entry is kept only when its key is a branch id
 * and its `roles` is an array; any other entry is dropped, so a damaged one
 * falls back to the general list instead of mailing a default role set.
 * Roles are filtered like `normalizeNotifyRoles`; addresses are re-read by
 * `parseNotifyEmails` (invalid ones dropped, at most
 * `MAX_ORDER_NOTIFY_EMAILS`) and stored one per line.
 *
 * Whether the branch is one the site knows is NOT decided here (a branch
 * dropped from SITE_BRANCHES for a moment must not lose its entry on the
 * next save); `recipientSourcesForBranch` ignores the unknown ones.
 */
export function normalizeNotifyBranches(raw: unknown): OrderNotifyBranches {
  let value: unknown = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: OrderNotifyBranches = {};
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!isBranchId(id)) continue;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const { roles, emails } = entry as { roles?: unknown; emails?: unknown };
    if (!Array.isArray(roles)) continue;
    out[id] = {
      roles: normalizeNotifyRoles(roles),
      emails:
        typeof emails === "string"
          ? parseNotifyEmails(emails)
              .valid.slice(0, MAX_ORDER_NOTIFY_EMAILS)
              .join("\n")
          : "",
    };
  }
  return out;
}

/** The settings the recipient choice reads; nothing else. */
export interface RecipientSettings {
  orderNotifyEnabled: boolean;
  orderNotifyRoles: unknown;
  orderNotifyEmails?: string;
  notificationEmail?: string;
  orderNotifyBranches?: unknown;
}

/**
 * The part of `RecipientSources` the settings decide, for an order of
 * `branch`.
 *
 * A branch with an entry in `orderNotifyBranches` gets only that entry's
 * roles and addresses: the general roles, the general extra addresses and the
 * operations address do not reach it (the operations address is the general
 * list's, empty here). A branch without an entry gets the general list, as
 * before branches had lists. `orderNotifyEnabled` stays the one switch.
 *
 * `branch` empty or missing is `HOME_BRANCH` (a row from before branches).
 * Entries of branches the site does not know (`known`, default
 * `siteBranches(process.env)`) are ignored, and so is an order of an unknown
 * branch: both read the general list.
 */
export function recipientSourcesForBranch(
  settings: RecipientSettings,
  branch: string | null | undefined,
  known: readonly string[] = siteBranches(process.env),
): Pick<
  RecipientSources,
  "enabled" | "roles" | "extraEmails" | "notificationEmail"
> {
  const id =
    String(branch ?? "")
      .trim()
      .toLowerCase() || HOME_BRANCH;
  const entry = known.includes(id)
    ? normalizeNotifyBranches(settings.orderNotifyBranches)[id]
    : undefined;
  if (entry) {
    return {
      enabled: settings.orderNotifyEnabled,
      roles: entry.roles,
      extraEmails: entry.emails,
      notificationEmail: "",
    };
  }
  return {
    enabled: settings.orderNotifyEnabled,
    roles: normalizeNotifyRoles(settings.orderNotifyRoles),
    extraEmails: settings.orderNotifyEmails ?? "",
    notificationEmail: settings.notificationEmail ?? "",
  };
}

/**
 * Who is mailed when an order is paid.
 *
 * The role an account has is decided exactly as the login decides it: an
 * ACTIVE panel row wins; an inactive or missing row leaves the env
 * break-glass record (if any) in charge. A deactivated panel user is
 * therefore never mailed under the panel role, and a demoted manager stops
 * receiving it with their demotion.
 *
 * The extra addresses and the operations address carry no role; they get the
 * order link (the panel's own login still decides what they can see).
 * Addresses are compared lower-case, and each appears once. A personal
 * webmail inbox (`isConsumerMailbox`) is never mailed, from any source: the
 * panel refuses one in Bildirimler, but an env admin or a panel login may
 * still be a Gmail address.
 */
export function resolveStaffRecipients(
  src: RecipientSources,
): StaffRecipient[] {
  if (!src.enabled) return [];
  const roles = new Set(src.roles);
  const out = new Map<string, StaffRecipient>();
  const norm = (e: string) =>
    String(e ?? "")
      .trim()
      .toLowerCase();

  const activePanel = new Map<string, AdminRole>();
  for (const u of src.panelUsers) {
    const email = norm(u.email);
    if (email && u.isActive !== false) activePanel.set(email, u.role);
  }
  const consider = (email: string, role: AdminRole) => {
    if (!roles.has(role) || !isNotifyEmail(email) || out.has(email)) return;
    if (isConsumerMailbox(email)) return;
    out.set(email, { email, canOpenOrders: canAccess("orders", role) });
  };
  for (const [email, role] of activePanel) consider(email, role);
  for (const a of src.envAdmins) {
    const email = norm(a.email);
    // The active panel row decides this account's role (see above).
    if (!email || activePanel.has(email)) continue;
    consider(email, a.role);
  }

  const loose = [
    ...parseNotifyEmails(src.extraEmails).valid,
    norm(src.notificationEmail),
  ];
  for (const email of loose) {
    if (!email || out.has(email) || !isNotifyEmail(email)) continue;
    if (isConsumerMailbox(email)) continue;
    out.set(email, { email, canOpenOrders: true });
  }
  return [...out.values()];
}

/** The slice of an order the notice is built from - and nothing more. */
export interface StaffNoticeOrder {
  id: string;
  orderNo: number;
  customerName: string;
  channel?: string;
  kind?: string;
  fulfillment?: string;
  tableCode?: string;
  tableName?: string;
  /** Where it was made (orders.branch); absent: Tuzla, a row from before. */
  branch?: string;
  scheduledFor?: string;
  deliveryNote?: string;
  totalMinor: number;
  items: Array<{
    productName: string;
    qty: number;
    detail?: string;
    /** A café line's options; only its `note` (to the barista) is read. */
    options?: Readonly<Record<string, unknown>> | null;
  }>;
}

/** The provider that confirmed the payment, as the team reads it. */
export function paymentMethodLabel(provider: string): string {
  switch (provider) {
    case "paynkolay":
      return "Kart (PayNkolay)";
    case "wallet":
      return "Cüzdan";
    case "free":
      return "Ödeme yok (kupon tutarı karşıladı)";
    default:
      return provider ? `Kart (${provider})` : "Kart";
  }
}

/**
 * First word of the name only: the kitchen needs a name to call, no more.
 * A "name" that is really an address or a number (a checkout that fell back
 * to the e-mail, a phone typed into the name field) is dropped, not mailed.
 */
export function firstName(full: string): string {
  const first =
    String(full ?? "")
      .trim()
      .split(/\s+/)[0] ?? "";
  if (first.includes("@") || /\d{3,}/.test(first)) return "";
  return first.slice(0, 40);
}

function istanbulDateTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(t));
}

export interface StaffNoticeContent {
  subject: string;
  summary: string;
  label: string;
  title: string;
  subtitle: string;
  rows: Array<{ label: string; value: string }>;
  note?: { label: string; text: string };
  footnote: string;
}

/**
 * The mail's words, from the order alone.
 *
 * Deliberately minimal (KVKK m.4 ölçülülük): the member's first name to call
 * out, what to make, where it goes. No surname, phone, e-mail or address -
 * the panel holds those for whoever is allowed to open the order. A courier
 * or cargo order's note is left out as well, because the order path writes
 * the address note (door codes, floor) into the same field; the panel shows
 * it. The note of a table or gel-al order is only ever the member's own.
 */
export function buildStaffNoticeContent(
  order: StaffNoticeOrder,
  provider: string,
): StaffNoticeContent {
  const channel = orderChannel(order);
  const kind = orderKind(order);
  const fulfillment = orderFulfillment(order);
  // "Tuzla · Masa 4" / "Marina · Masa 4" (1 Ara 2026): the same table name
  // in two branches used to read the same ("Masa: 4"), so one bar made it
  // twice or neither did. Gel-al, kurye and kargo read as before.
  const where = orderPlaceLabel(order);
  const total = formatTRYMinor(order.totalMinor);
  const scheduled = order.scheduledFor
    ? istanbulDateTime(order.scheduledFor)
    : "";
  // One row per line: the template escapes values and keeps no line breaks.
  // A line's note is the member's word to the barista ("şurupsuz"), never
  // an address: it rides on every fulfilment.
  const itemRows = (order.items ?? []).map((it) => {
    const detail = String(it.detail ?? "").trim();
    const lineNote =
      typeof it.options?.note === "string" ? it.options.note.trim() : "";
    return {
      label: "Ürün",
      value: `${it.qty} × ${it.productName}${detail ? ` (${detail})` : ""}${
        lineNote ? ` · Not: ${lineNote}` : ""
      }`,
    };
  });
  const name = firstName(order.customerName);
  const noteAllowed = fulfillment === "table" || fulfillment === "pickup";
  const note = noteAllowed ? String(order.deliveryNote ?? "").trim() : "";

  return {
    subject: `Yeni sipariş #${order.orderNo} · ${where} · ${total}`,
    summary: `${ORDER_CHANNEL_LABELS[channel]} · ${where} · ${total}`,
    label: "SİPARİŞ · ÖDENDİ",
    title: `Yeni sipariş #${order.orderNo}`,
    subtitle: `${ORDER_CHANNEL_LABELS[channel]} · ${ORDER_KIND_LABELS[kind]} · ${where}`,
    rows: [
      { label: "Sipariş", value: `#${order.orderNo}` },
      { label: "Kanal", value: ORDER_CHANNEL_LABELS[channel] },
      { label: "Tür", value: ORDER_KIND_LABELS[kind] },
      { label: "Teslimat", value: where },
      { label: "Planlanan saat", value: scheduled },
      ...itemRows,
      { label: "Müşteri", value: name },
      { label: "Toplam", value: total },
      { label: "Ödeme", value: paymentMethodLabel(provider) },
    ],
    ...(note ? { note: { label: "MÜŞTERİNİN NOTU", text: note } } : {}),
    footnote:
      "Ödeme alındı. Müşterinin iletişim bilgileri yalnız panelde, yetkisi olanlara görünür.",
  };
}

/**
 * One key per provider request: the order, a digest of WHO it goes to (so a
 * changed recipient list is a new request, not a 409 from the provider), and
 * the batch number. A retry of the same request carries the same key, and
 * Resend answers it from its record instead of mailing anyone twice.
 */
export function staffNoticeIdempotencyKey(
  orderId: string,
  recipientsDigest: string,
  batch: number,
): string {
  return `order-${orderId}-staff-new-${recipientsDigest}-b${batch}`;
}
