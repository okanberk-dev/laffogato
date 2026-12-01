import "server-only";

import type { DbError } from "@/lib/db";

import {
  cancelUnpaidOrdersOfClosingAccount,
  customerOrdersByEmail,
  getMenuItem,
  getSettings,
  type AdminOrder,
  type AdminOrderStatus,
} from "@/lib/admin/store";
import { isActiveBarista } from "@/lib/admin/staff-members";
import { appendConsentChanges } from "@/lib/customer/consent-ledger";
import { forgetDevicesOf } from "@/lib/push/devices";
import { getDeletionRequest } from "@/lib/customer/deletion-request";
import {
  getCardUserKey,
  getCustomerByEmail,
  getSealedCardUserKey,
  updateCustomerProfile,
  updateNotificationPrefs,
  usualColumnValue,
  type CustomerUsual,
  type NotificationPrefs,
  type PublicCustomer,
} from "@/lib/customer/store";
import { getDb, TABLES } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import { getPaymentProvider } from "@/lib/payment";
import { queueCardPurge } from "@/lib/payment/card-purge";
import { PaynkolayPaymentProvider } from "@/lib/payment/paynkolay";
import {
  subscribeNewsletter,
  unsubscribeNewsletterByEmail,
} from "@/lib/newsletter/store";
import {
  deleteSupabaseIdentity,
  type IdentityDeletion,
} from "@/lib/supabase/admin";

import {
  identitySkipReason,
  planIdentityClosure,
  shouldClearRecordedId,
  type IdentityClosurePlan,
} from "./identity-closure-core";
import { getInviteSummary } from "./invite";
import { getLoyalty } from "./loyalty";
import { toMe, type MeResponse } from "./me-mapper";
import { listMilestoneGrants } from "./milestones";
import { milestoneRoadmap, perksByTier } from "./milestones-core";

/**
 * `/me` behind the route handlers (docs/API-MOBILE.md §4): assembling the
 * response, applying a PATCH, and the account-deletion anonymisation the app
 * stores require.
 */

function checkErr(error: DbError | null, ctx: string): void {
  if (error) raiseDbError(ctx, error, error.code === "" ? 0 : 400);
}

/** The full `/me` body for an authenticated member. */
export async function buildMe(customer: PublicCustomer): Promise<MeResponse> {
  // Read once and shared with the loyalty block, which used to read the same
  // row again (WP1: one round trip of nine, on a pool of one connection).
  const settingsRead = getSettings();
  const [loyalty, invite, grants, settings, till] = await Promise.all([
    settingsRead.then((s) => getLoyalty(customer.email, s.mobileApp.loyalty)),
    getInviteSummary(customer),
    // The road map is an addition to /me, never a reason for it to fail: if
    // the milestone table cannot be read (a deploy ahead of its migration),
    // the road is left out and the rest of the member's page still loads.
    listMilestoneGrants(customer.email).catch((err: unknown) => {
      console.error("[me] milestone grants unavailable", err);
      return null;
    }),
    settingsRead,
    // Like the road map: the till flag never fails /me. Unreadable (a deploy
    // ahead of its migration) means no till, which is the safe answer.
    isActiveBarista(customer.email).catch((err: unknown) => {
      console.error("[me] staff flag unavailable", err);
      return false;
    }),
  ]);
  return toMe(
    customer,
    {
      ...loyalty,
      // Karar 175: the road map of milestone gifts, and each tier's perks -
      // only those the server applies.
      ...(grants
        ? { milestones: milestoneRoadmap(loyalty.lifetimeStamps, grants) }
        : {}),
      perksByTier: perksByTier(settings.mobileApp.karaoke.oroDiscountPct),
    },
    invite,
    { till },
  );
}

export interface MePatch {
  name?: string;
  phone?: string;
  birthday?: string;
  notificationPrefs?: Partial<NotificationPrefs>;
  /** `null` clears the usual; `undefined` leaves it alone. */
  usual?: CustomerUsual | null;
}

export type UpdateMeResult =
  | { ok: true; customer: PublicCustomer }
  | { ok: false; error: "unknown_menu_item" | "not_found" };

/**
 * The caller's IP for the newsletter consent record: the one the route hands
 * over, else the request headers (this runs inside a route handler), else "".
 */
async function consentIp(given?: string): Promise<string> {
  if (given !== undefined) return given;
  try {
    const { clientIp } = await import("@/lib/admin/rate-limit");
    return await clientIp();
  } catch {
    return "";
  }
}

/**
 * Applies a `PATCH /me`. Profile fields go through the same store functions
 * the site's account page uses, so length limits and the KVKK consent
 * timestamp behave identically on both surfaces. A usual that points at a
 * menu item that no longer exists (or is inactive) is refused rather than
 * stored - it would fail at order time anyway.
 *
 * The `newsletter` toggle also lands on the bulletin list, exactly as the
 * site's account page does (`uye/actions.ts`): the app used to write only
 * the jsonb flag, so an app subscriber had no row there and therefore no
 * unsubscribe token - and campaign mail could not lawfully reach them.
 */
export async function updateMe(
  customer: PublicCustomer,
  patch: MePatch,
  ctx: { ip?: string } = {},
): Promise<UpdateMeResult> {
  const email = customer.email;

  if (
    patch.name !== undefined ||
    patch.phone !== undefined ||
    patch.birthday !== undefined
  ) {
    const updated = await updateCustomerProfile(email, {
      name: patch.name ?? customer.name,
      phone: patch.phone ?? customer.phone,
      birthday: patch.birthday ?? customer.birthday,
    });
    if (!updated) return { ok: false, error: "not_found" };
  }

  if (patch.notificationPrefs) {
    const updated = await updateNotificationPrefs(
      email,
      {
        ...customer.notificationPrefs,
        ...patch.notificationPrefs,
      },
      { source: "app-account", ip: await consentIp(ctx.ip) },
    );
    if (!updated) return { ok: false, error: "not_found" };

    // Best-effort, like the site: the preference itself is already saved.
    const wantsNewsletter = patch.notificationPrefs.newsletter;
    try {
      if (wantsNewsletter === true) {
        // App members are Supabase-confirmed (auth refuses an unconfirmed
        // existing address), so this is normally a subscription on the spot;
        // an unverified row is stored pending like the website's.
        await subscribeNewsletter(
          email,
          patch.name ?? customer.name,
          "account",
          { at: new Date().toISOString(), ip: await consentIp(ctx.ip) },
          { confirmed: customer.emailVerified },
        );
      } else if (wantsNewsletter === false) {
        await unsubscribeNewsletterByEmail(email);
      }
    } catch (err) {
      console.error("[updateMe] bülten listesi güncellenemedi", err);
    }
  }

  if (patch.usual !== undefined) {
    if (patch.usual !== null) {
      const item = await getMenuItem(patch.usual.menuItemId);
      if (!item || !item.isActive) {
        return { ok: false, error: "unknown_menu_item" };
      }
    }
    const { error } = await getDb()
      .from(TABLES.customers)
      .update({
        usual: usualColumnValue(patch.usual),
        updatedAt: new Date().toISOString(),
      })
      .eq("email", email);
    checkErr(error, "updateMe.usual");
  }

  const fresh = await getCustomerByEmail(email);
  return fresh
    ? { ok: true, customer: fresh }
    : { ok: false, error: "not_found" };
}

/** Where an anonymised member's row points after `DELETE /me`. */
export function anonymizedEmail(customerId: string): string {
  return `deleted-${customerId}@anon.local`;
}

/**
 * Statuses that mean the member still has something running with us: the
 * orders the 409 `orders_in_progress` counts.
 *
 * Üyelik Sözleşmesi §14 promises that a closure request lands *after* an
 * order in flight, an unfinished return or an open dispute is settled - so
 * the API refuses rather than anonymising the buyer of an order the kitchen
 * is about to hand over. `paid` is on the list with the other three: it is
 * "Sipariş alındı", the most in-flight an order gets.
 *
 * `pending_payment` stays on the list, but since 27 Oct 2026 an unpaid
 * checkout does not hold the closure by itself. `deleteMe` reads the orders
 * first and refuses at once, cancelling nothing, when one holds the closure
 * whatever its payment state ({@link holdsClosure}: paid, preparing,
 * shipped, or a panel order paid on delivery). Otherwise it cancels the
 * member's unpaid checkouts (`cancelUnpaidOrdersOfClosingAccount`) and
 * counts again. What is still pending by then is not known to be unpaid -
 * the POS could not be asked (rule 29), or a sale is still at the bank's
 * 3-D Secure step - and holds the closure.
 */
export const IN_PROGRESS_ORDER_STATUSES: readonly AdminOrderStatus[] = [
  "pending_payment",
  "paid",
  "preparing",
  "shipped",
];

/**
 * An order that holds the closure whatever happens to the member's unpaid
 * checkouts: one already paid for, being prepared or on its way (`paid`,
 * `preparing`, `shipped`), and a panel order paid on delivery
 * (`pending_payment` with `source: "manual"`), which the closure never
 * cancels. `deleteMe` refuses on it before it touches anything.
 */
export function holdsClosure(
  order: Pick<AdminOrder, "status" | "source">,
): boolean {
  switch (order.status) {
    case "paid":
    case "preparing":
    case "shipped":
      return true;
    case "pending_payment":
      return order.source === "manual";
    default:
      return false;
  }
}

/** The 409's count: every order still in progress, unpaid ones included. */
function inProgressCount(orders: readonly AdminOrder[]): number {
  return orders.filter((o) => IN_PROGRESS_ORDER_STATUSES.includes(o.status))
    .length;
}

/**
 * Every place a member's e-mail is stored outside their own row.
 *
 * Kept as data so the set itself can be tested: forgetting a table here is a
 * silent privacy leak, not a crash. `orders` is the one that matters most -
 * the row is retained for the books, but its address must be rewritten,
 * because `deleteMe` frees the e-mail for re-registration and `GET /orders`
 * is keyed on it.
 *
 * `op` says what the row deserves. A record that exists only to serve the
 * member - a newsletter subscription - has no reason to survive them and is
 * deleted outright; everything the books or the operator still need is kept
 * with the address rewritten to the placeholder.
 */
export const ANON_SWEEPS: ReadonlyArray<{
  table: string;
  column: string;
  caseInsensitive?: boolean;
  op?: "update" | "delete";
  patch: (anon: string) => Record<string, unknown>;
  /** Extra equality filters, e.g. a member's rows only. */
  only?: Record<string, string | boolean>;
}> = [
  {
    table: TABLES.orders,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    table: TABLES.loyaltyStamps,
    column: "customerEmail",
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    table: TABLES.customerCoupons,
    column: "customerEmail",
    patch: (anon) => ({ customerEmail: anon, isActive: false }),
  },
  {
    table: TABLES.karaokeReservations,
    column: "customerEmail",
    // A guest booking with the same address is not this account's: an
    // account can be opened with any address and closed unverified.
    only: { guest: false },
    // The contact the web form collected goes too (krk-legal additions[52]):
    // the booking stays for the books, the person does not. The consent
    // record (`legalConsent`: time, IP, revision) is kept - MSY m.20 asks for
    // it for three years.
    patch: (anon) => ({
      customerEmail: anon,
      customerName: "",
      contactEmail: "",
      contactPhone: "",
    }),
  },
  {
    table: TABLES.invites,
    column: "inviteeEmail",
    patch: (anon) => ({ inviteeEmail: anon }),
  },
  {
    table: TABLES.invites,
    column: "inviterEmail",
    patch: (anon) => ({ inviterEmail: anon }),
  },
  {
    // Every app order writes the buyer's e-mail as the actor of its stock
    // moves, so the admin's stock ledger kept naming a closed account.
    table: TABLES.stockMoves,
    column: "actor",
    caseInsensitive: true,
    patch: (anon) => ({ actor: anon }),
  },
  {
    // The bulletin list is not a book entry: it holds the address, the name
    // and the consent evidence for messages that will never be sent again.
    // Anonymising it would leave a subscription nobody owns; the row goes.
    // The withdrawal itself is recorded on the member row (marketingConsentAt
    // cleared, every notification pref off).
    table: TABLES.newsletterSubscribers,
    column: "email",
    caseInsensitive: true,
    op: "delete",
    patch: () => ({}),
  },
  {
    // The till QR tokens kept the address until some later till scan
    // happened to run `purgeStale` - and an unexpired one could still be
    // redeemed for the closed account. Anonymised like the rest, and expired
    // on the spot: the till reads `expiresAt <= now` as expired, and the next
    // purge removes the row (`expiresAt < cutoff`).
    table: TABLES.counterTokens,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon, expiresAt: "" }),
  },
  {
    // Milestone gifts (karar 175) are keyed on the address, and `/me` and the
    // inbox read them back by it. Left alone, whoever next registered the
    // address was told "10 kahve oldu! ... kuponlarına eklendi" about a coupon
    // that went to the closed account (and was deactivated with it). The
    // placeholder is unique per customer, so the (member, milestone) key
    // cannot collide.
    table: TABLES.customerMilestoneRewards,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    // "Bu yorumu bildir" reports: the reported words stay for the operator's
    // review until the ninety-day sweep, but no longer point at the address.
    table: TABLES.falReports,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    // fA'L's R12 consent (karar 177) is read back by the address. Left alone,
    // whoever next registered it would be treated as having agreed to send
    // their photo abroad - a consent somebody else gave. Closing the account
    // is also a withdrawal: `revokedAt` starts the three years the proof is
    // kept for (Veri Saklama ve İmha Politikası), under the placeholder.
    table: TABLES.featureConsents,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({
      customerEmail: anon,
      revokedAt: new Date().toISOString(),
    }),
  },
  {
    // fA'L's usage record: the next owner of the address must not inherit
    // today's count against the daily limit.
    table: TABLES.falReadings,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    // "Garson çağır" (20261106120000): the call stays for the panel until
    // the thirty-day sweep (an open one is still a guest at a table), but
    // no longer points at the address.
    table: TABLES.tableCalls,
    column: "customerEmail",
    caseInsensitive: true,
    patch: (anon) => ({ customerEmail: anon }),
  },
  {
    // The barista grant is keyed on the address. Left alone, whoever next
    // registered it would open the app with the till already in hand - a
    // permission the panel gave somebody else. The row goes; the audit log
    // keeps who granted and who revoked.
    table: TABLES.staffMembers,
    column: "email",
    caseInsensitive: true,
    op: "delete",
    patch: () => ({}),
  },
];

/**
 * A booking the member will not come to. Anonymising it alone left the room
 * held on the karaoke board for a nameless, uncontactable guest, so the future
 * ones are cancelled first - while the rows still carry the real address.
 *
 * A booking paid online is refunded in full on the way (hesap-silme; the
 * business keeps no money for an evening nobody will have), each POS call
 * bounded; what the POS does not settle on the spot is still cancelled and
 * put in front of a person (`cancelKaraokeForClosedAccount`). Never fatal:
 * the account closes either way.
 */
async function cancelFutureKaraoke(
  email: string,
  now: Date,
  opts: {
    windowAt?: Date;
    roomUsed?: readonly string[];
    roomUseUnknown?: boolean;
  },
): Promise<void> {
  try {
    const { cancelKaraokeForClosedAccount } = await import("./karaoke-payment");
    await cancelKaraokeForClosedAccount(email.trim().toLowerCase(), now, opts);
  } catch (err) {
    console.error(
      "[deleteMe] karaoke cancel failed",
      err instanceof Error ? err.message : "unknown error",
    );
  }
}

/**
 * The member's own karaoke booking ids, read BEFORE the anonymiser rewrites
 * the address: their payment payloads are redacted with the orders'
 * (`redactPaymentPayloads`). Guest bookings that carry the same address are
 * not the account's and are not touched.
 */
async function karaokeIdsOf(email: string): Promise<string[]> {
  try {
    const { listMine } = await import("./karaoke");
    return (await listMine(email)).map((r) => r.id);
  } catch (err) {
    console.error(
      "[deleteMe] karaoke ids not read",
      err instanceof Error ? err.message : "unknown error",
    );
    return [];
  }
}

/** `%` and `_` are LIKE wildcards; an address may legitimately contain both. */
function likeLiteral(raw: string): string {
  return raw.replace(/[%_\\]/g, (c) => `\\${c}`);
}

/**
 * The failed-login counters keyed on this address.
 *
 * `bucketKey` in `@/lib/admin/rate-limit` is `purpose::ip::email`, so the row
 * carries the member's address AND the IP they were last seen from. It is a
 * throttle, not evidence: a closed account has nothing left to throttle, and
 * the address is about to belong to somebody else.
 */
async function purgeAuthAttempts(email: string): Promise<void> {
  const { error } = await getDb()
    .from(TABLES.authAttempts)
    .delete()
    .ilike("key", `%::${likeLiteral(email.trim().toLowerCase())}`);
  if (error)
    console.error(`[deleteMe] auth attempt purge failed: ${error.message}`);
}

/** Redacted payloads keep the shape a jsonb column expects. */
export function redactedPayload(at: string): Record<string, unknown> {
  return { redacted: true, redactedAt: at };
}

/**
 * The provider's own callback bodies for this member's orders.
 *
 * `payment_transactions.raw` is whatever the POS posted - buyer name, address,
 * masked card, IP - stored verbatim for the audit trail and never read back by
 * this codebase. The fiscal record is the order and its invoice; the
 * reconciliation record is `provider`, `providerRef`, `status` and
 * `amountMinor`, all of which stay. The payload itself has no reason to
 * outlive the account, so it is emptied.
 */
async function redactPaymentPayloads(
  orderIds: readonly string[],
  at: string,
): Promise<void> {
  const db = getDb();
  // `in` lists go into one statement; chunked so a long history cannot build a
  // query with thousands of bind parameters.
  for (let i = 0; i < orderIds.length; i += 100) {
    const chunk = orderIds.slice(i, i + 100);
    const { error } = await db
      .from(TABLES.paymentTransactions)
      .update({ raw: redactedPayload(at) })
      .in("orderId", chunk);
    if (error)
      console.error(`[deleteMe] payment redaction failed: ${error.message}`);
  }
}

/** The Supabase user this row is linked to, or "" when it never was. */
/**
 * Asks PayNkolay to delete the cards it stores for this member (docs/
 * PAYNKOLAY.md §16) before the key that points at them is cleared below.
 *
 * Best effort here, certain in the end: a POS that cannot be reached must
 * not keep a member from closing their account, so on any failure the
 * member key moves, sealed, to the purge queue (`card_vault_purges`, §16.3)
 * and the daily run deletes the cards. The key itself never reaches a log.
 */
/** Hesap kapanırken POS'taki kart silmenin üst süresi (ms). */
const SAVED_CARD_DELETE_DEADLINE_MS = 6_000;

async function deleteSavedCardsAtPos(email: string): Promise<void> {
  try {
    const key = await getCardUserKey(email);
    if (!key) return;
    const provider = getPaymentProvider();
    if (!(provider instanceof PaynkolayPaymentProvider)) {
      throw new Error("payment provider is not PayNkolay");
    }
    // Hesap kapatma bu uca bağlı kalmaz: POS yavaşsa kartlar kuyruğa alınır
    // ve anonimleştirme yine yapılır (uç `maxDuration = 15`).
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      provider.deleteAllSavedCards(key),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("POS card deletion timed out")),
          SAVED_CARD_DELETE_DEADLINE_MS,
        );
      }),
    ]).finally(() => clearTimeout(timer));
    return;
  } catch (err) {
    console.error(
      "[deleteMe] saved cards not deleted at the POS; queued for the daily purge:",
      err instanceof Error ? err.message : "unknown error",
    );
  }
  // Read again: `getCardUserKey` may have just moved the stored value to
  // its current sealed form.
  const stored = await getSealedCardUserKey(email).catch(() => null);
  if (stored) await queueCardPurge(stored.customerId, stored.stored);
}

/**
 * The Supabase user this row is linked to: "" when it never was, null when the
 * row could not be read (an unreadable row is not an unlinked one, see
 * `planIdentityClosure`).
 */
async function linkedIdentityId(email: string): Promise<string | null> {
  const { data, error } = await getDb()
    .from(TABLES.customers)
    .select("supabaseUserId")
    .eq("email", email)
    .maybeSingle();
  if (error) {
    console.error(`[deleteMe] identity lookup failed: ${error.message}`);
    return null;
  }
  return ((data as { supabaseUserId?: string } | null)?.supabaseUserId ?? "")
    .toString()
    .trim();
}

export type DeleteMeResult =
  | { ok: true; identity: IdentityDeletion }
  | { ok: false; error: "orders_in_progress"; count: number };

export interface DeleteMeOptions {
  /**
   * Who is closing the account. `admin`: the panel's "Hesabı sil", on the
   * member's behalf. The consent history then records the withdrawal as the
   * panel's act, with no IP or User-Agent, the way the admin customer form
   * does (`adminUpdateCustomer`): the request is the admin's, and its IP is
   * neither the member's evidence nor the member's data. The admin's
   * identity is in the audit row the action writes.
   */
  by?: "member" | "admin";
  /**
   * The Supabase user the request was signed in as. Only the app's DELETE /me
   * has one (`requireMobileCustomer` returns it); the panel's "Hesabı sil"
   * passes none. Used only when the member row carries no identity link of its
   * own: then this identity is the one deleted, and the closed row records it
   * (`planIdentityClosure`). A linked row's own id always wins.
   */
  bearerIdentityId?: string;
  /**
   * The member's web deletion request this closure answers (its ISO stamp),
   * read by the caller before this function blanks it. Each karaoke booking's
   * rule is judged at that instant, not at the closure (ASK-Y3-4 (d)): the
   * team's delay does not shorten the member's window. Refunds happen now.
   * The member's own deletion (the app's DELETE /me) passes none: deleteMe
   * reads the open request itself, since this closure answers it too.
   */
  deletionRequestedAt?: string;
  /**
   * Bookings whose start came after that request and whose room the panel
   * user recorded as used: they keep the payment
   * (`cancelKaraokeForClosedAccount`).
   */
  karaokeRoomUsed?: readonly string[];
}

/**
 * `DELETE /me`: the member row stays (orders reference it, and invoices must
 * be kept for the statutory period) but every personal field is blanked and
 * the account is closed. The e-mail is replaced with a unique placeholder so
 * the address can register again later; the invite code is released.
 *
 * Refused, not queued, while an order is in flight - Üyelik Sözleşmesi §14 and
 * the `hesap-silme` document both say the closure waits for it, and the member
 * would otherwise lose sight of an order they have already paid for. An
 * order that was never paid is not in flight, and it is cancelled - but only
 * on the way to a closure: (1) an order that holds the closure in any case
 * ({@link holdsClosure}) refuses it at once, with nothing cancelled and no
 * timeline row written; (2) otherwise the unpaid checkouts are cancelled,
 * each asked about at the POS first; (3) the orders are counted again, and
 * anything still in progress refuses as before (see
 * IN_PROGRESS_ORDER_STATUSES). The 409's count is every in-progress order at
 * the moment it is refused.
 *
 * The sign-in identity goes too: `deleteSupabaseIdentity` removes the Supabase
 * user when the deployment holds a service-role key, so the old password stops
 * working and a genuinely new sign-up gets a genuinely new account. Where the
 * key is absent the identity survives, and `supabaseUserId` is deliberately
 * LEFT on the closed row - `ensureCustomerForSupabaseUser` reads it as "this
 * identity belonged to a closed account" and refuses, instead of opening a
 * fresh membership (welcome coupon included) for whoever still knows the
 * password.
 *
 * Which identity: the row's own link when it has one, else - on the app's
 * DELETE /me only - the signed-in identity of the request
 * (`bearerIdentityId`), since a verified token names the member's identity
 * even where the row never recorded it. Such a row gets that id written in the
 * statement that closes it, so the closed row refuses the identity from the
 * first instant (a later write would leave a window in which the same token
 * could open a new membership), and the id goes back to "" only when the
 * identity was actually deleted. Rules: `./identity-closure-core`.
 */
export async function deleteMe(
  customer: PublicCustomer,
  {
    by = "member",
    bearerIdentityId,
    deletionRequestedAt,
    karaokeRoomUsed = [],
  }: DeleteMeOptions = {},
): Promise<DeleteMeResult> {
  const at = new Date();
  const now = at.toISOString();

  // (1) An order that holds the closure whatever its payment state (paid,
  // preparing, shipped, a panel order paid on delivery) refuses it at once,
  // before anything is touched: a closure that is refused anyway must not
  // cancel the member's unpaid checkouts on the way, nor write their
  // timeline rows. The count is the same as the one below.
  const before = await customerOrdersByEmail(customer.email);
  if (before.some(holdsClosure)) {
    return {
      ok: false,
      error: "orders_in_progress",
      count: inProgressCount(before),
    };
  }

  // (2) The member's own checkouts that were never paid are cancelled before
  // the count, whatever their age (docs/API-MOBILE.md §4, since 27 Oct 2026).
  // A member who stopped on the payment page and then deleted the account was
  // refused until the 45-minute sweep reached that order; App Review's tester
  // does exactly that (5.1.1(v)). Each is asked about at the POS first (rule
  // 29): one the POS says was paid is booked, one whose sale is still at the
  // bank's 3-D Secure step stays pending, and either then holds the closure
  // below. A failure here leaves the orders pending and the count refuses:
  // nothing is closed over an order nobody could settle.
  try {
    await cancelUnpaidOrdersOfClosingAccount(customer.email);
  } catch (err) {
    console.error("[deleteMe] cancelling unpaid orders failed", err);
  }

  // (3) Counted again: what the cancel left pending, booked as paid, or what
  // arrived in between still holds the closure.
  const orders = await customerOrdersByEmail(customer.email);
  const inProgress = inProgressCount(orders);
  if (inProgress > 0) {
    return { ok: false, error: "orders_in_progress", count: inProgress };
  }

  const identityPlan = planIdentityClosure({
    rowId: await linkedIdentityId(customer.email),
    bearerId: bearerIdentityId,
  });
  if (identityPlan.differs) {
    // PII rule: neither id. Only the row's is deleted (the plan says why).
    console.warn(
      "[deleteMe] the row's identity differs from the signed-in one; only the row's is deleted",
    );
  }
  // The member deleting in the app while a web request is open answers that
  // request too (the row below blanks it): hesap-silme §8 judges its karaoke
  // at the request, as the panel's closure would have. Read before the
  // closure touches anything; an unreadable request throws (the app may
  // retry) rather than being judged now.
  const requestedAt =
    deletionRequestedAt ??
    (by === "member"
      ? (await getDeletionRequest(customer.email))?.requestedAt
      : undefined);
  const requested = Date.parse(requestedAt ?? "");
  const windowAt = Number.isFinite(requested) ? new Date(requested) : null;
  await cancelFutureKaraoke(customer.email, at, {
    ...(windowAt ? { windowAt } : {}),
    roomUsed: karaokeRoomUsed,
    // Nobody in the app is asked whether a room was used since the request.
    ...(windowAt && by === "member" ? { roomUseUnknown: true } : {}),
  });
  const karaokeIds = await karaokeIdsOf(customer.email);
  await deleteSavedCardsAtPos(customer.email);
  const { error } = await getDb()
    .from(TABLES.customers)
    .update({
      email: anonymizedEmail(customer.id),
      name: "",
      phone: "",
      birthday: "",
      addresses: [],
      wishlist: [],
      notificationPrefs: {
        orderUpdates: false,
        marketing: false,
        newsletter: false,
      },
      marketingConsentAt: "",
      // The campaign-mail unsubscribe link must not outlive the account.
      unsubToken: "",
      passwordHash: "",
      verifyToken: "",
      verifyExpires: "",
      resetToken: "",
      resetExpires: "",
      // supabaseUserId is NOT cleared - see the note above: it is the record
      // that this identity belongs to a closed account. A row that had no
      // link gets the signed-in identity here, in the closing statement
      // itself (`recordOnRow`), and loses it again below only if that
      // identity is deleted.
      ...(identityPlan.recordOnRow
        ? { supabaseUserId: identityPlan.recordOnRow }
        : {}),
      // The saved-card key points at cards held by the provider. A closed
      // account keeps none of it, and re-registering the address must not
      // hand the next person the previous member's cards.
      cardUserKey: "",
      inviteCode: "",
      invitedBy: "",
      usual: usualColumnValue(null),
      // A web deletion request (/uye/hesap/sil) is answered by this very
      // closure, from the panel or from the app: the open request goes,
      // and the member's free-text reason is personal data like the rest.
      deletionRequestedAt: null,
      deletionReason: "",
      isActive: false,
      updatedAt: now,
    })
    .eq("email", customer.email);
  checkErr(error, "deleteMe");

  // The phones that were told about this member's orders: a closed
  // account keeps no push token (docs/API-MOBILE.md §23). Best effort: the
  // closure has happened, and the retention sweep removes a leftover.
  try {
    await forgetDevicesOf(customer.email);
  } catch (err) {
    console.error("[delete-me] push devices not removed", err);
  }

  // "Pazarlama izni geri alınmış sayılır" (hesap-silme §5): the withdrawal
  // goes into the consent history under the address it was given for. That
  // history is one of the records the same document keeps after closure
  // ("elektronik ileti onay kayıtları"), for the published three years.
  await appendConsentChanges(
    customer.email,
    customer.notificationPrefs,
    { marketing: false, newsletter: false },
    by === "admin"
      ? { source: "account-deletion", now: at, ip: "" }
      : { source: "account-deletion", now: at },
  );

  // The same address sits in the loyalty ledger, the invite graph, the
  // karaoke book, the coupon table - and on every order.
  //
  // Orders are KEPT (fiscal retention) but their address is rewritten to the
  // same placeholder. Leaving the live address on them was a leak, not a
  // retention policy: `deleteMe` frees the e-mail for re-registration and
  // `listAppOrders` keys on it, so whoever next signed up with that address
  // was handed the deleted member's order history, delivery addresses
  // included. The placeholder is unique per customer id, so the operator can
  // still group a closed member's orders for the books.
  //
  // Best-effort per table: a failure here must not leave the account itself
  // un-anonymised.
  const anon = anonymizedEmail(customer.id);
  const db = getDb();
  const sweeps: Array<PromiseLike<{ error: DbError | null }>> = ANON_SWEEPS.map(
    (sweep) => {
      let q =
        sweep.op === "delete"
          ? db.from(sweep.table).delete()
          : db.from(sweep.table).update(sweep.patch(anon));
      for (const [col, value] of Object.entries(sweep.only ?? {})) {
        q = q.eq(col, value);
      }
      // `ilike`, not `eq`, where the column is written with whatever case the
      // caller captured - `customerOrdersByEmail` reads orders that way too,
      // and an `eq` sweep would leave `Ayse@…` behind for `ayse@…` to inherit.
      return sweep.caseInsensitive
        ? q.ilike(sweep.column, likeLiteral(customer.email))
        : q.eq(sweep.column, customer.email);
    },
  );

  for (const sweep of sweeps) {
    const res = await sweep;
    if (res.error)
      console.error(`[deleteMe] sweep failed: ${res.error.message}`);
  }

  await purgeAuthAttempts(customer.email);
  await redactPaymentPayloads([...orders.map((o) => o.id), ...karaokeIds], now);

  const identity = await deleteSupabaseIdentity(identityPlan.target);
  if (identity === "skipped") logIdentitySkip(identityPlan);
  await forgetRecordedIdentity(customer.id, identityPlan, identity);
  return { ok: true, identity };
}

/**
 * Takes the signed-in identity's id back off a row that was never linked once
 * that identity has been deleted: the column ends as it was (""). Conditional
 * on the id still being the one written here. Never fatal and never logs an
 * id: a failure leaves the id of a user that no longer exists on a closed
 * row, which refuses nothing that could sign in.
 */
async function forgetRecordedIdentity(
  customerId: string,
  plan: IdentityClosurePlan,
  outcome: IdentityDeletion,
): Promise<void> {
  if (!shouldClearRecordedId(plan, outcome)) return;
  try {
    const { error } = await getDb()
      .from(TABLES.customers)
      .update({ supabaseUserId: "" })
      .eq("id", customerId)
      .eq("supabaseUserId", plan.recordOnRow);
    if (error) {
      console.error(
        `[deleteMe] recorded identity not cleared: ${error.message}`,
      );
    }
  } catch (err) {
    console.error(
      "[deleteMe] recorded identity not cleared:",
      err instanceof Error ? err.message : "unknown error",
    );
  }
}

/**
 * Says out loud why a closed account's sign-in identity was left in place.
 *
 * `skipped` is a supported outcome (the closed row still refuses the identity,
 * see `ensureCustomerForSupabaseUser`), but it used to be silent - and a
 * deployment without the service-role key skips EVERY deletion, leaving the
 * e-mail and name in Supabase, with nothing on any screen or log to say so.
 * PII rule: neither the address nor the id is written, only the reason.
 */
function logIdentitySkip(plan: IdentityClosurePlan): void {
  console.warn(`[deleteMe] identity skipped: ${identitySkipReason(plan)}`);
}
