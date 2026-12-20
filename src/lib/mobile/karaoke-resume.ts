import "server-only";

import { paymentStatusOf, type KaraokeReservation } from "./karaoke-core";
import { formatReservationDate, formatReservationTime } from "./karaoke-format";
import { karaokeLinkId } from "./karaoke-link";
import { getReservation, listMine } from "./karaoke";
import { ownsReservation } from "./karaoke-payment";
import {
  istanbulTimeLabel,
  KARAOKE_PAYMENT_REOPEN_MINUTES,
  mayReopenPayment,
} from "./karaoke-time";

/**
 * The unpaid hold a visitor left on the card page, for the band on
 * `/karaoke` that takes them back to it (20 Ara 2026).
 *
 * Operator, after a day with one paid booking and three holds that lapsed
 * unpaid: whoever closed the bank's page and came back to /karaoke found
 * their own hour "dolu" for up to 45 minutes (the hold keeps it until the
 * sweep, karaoke-time.ts), with nothing saying it was theirs or that it
 * could still be paid. The booking's own page has had "Ödemeyi tamamla"
 * since the prepayment went in (`mayReopenPayment`); this only points at
 * it. No mail, no scheduler: the site has none, and one that ran often
 * would keep the database awake (CLAUDE.md "Vercel kullanım sınırı").
 *
 * Read only for a member, or for a browser that holds the cookie below, so
 * an ordinary visit to /karaoke reads nothing more than before.
 */

/**
 * The cookie the booking form sets beside the guest link cookie: the same
 * signed token, scoped to /karaoke and kept only while a new payment page
 * can be opened. The link cookie itself is scoped to /rezervasyon and is
 * never sent here (karaoke-link.ts).
 */
export const KARAOKE_PENDING_COOKIE = "laffogato_karaoke_pending";
export const KARAOKE_PENDING_PATH = "/karaoke";
export const KARAOKE_PENDING_MAX_AGE_S = KARAOKE_PAYMENT_REOPEN_MINUTES * 60;

/** What the band prints: all of it already in words. */
export interface KaraokeResumeHold {
  /** "20 Aralık 2026, 20:00 - 22:00" */
  when: string;
  /** "14:32": the last moment a new payment page opens. */
  payUntil: string;
  /** The booking's own page, where "Ödemeyi tamamla" is. */
  href: string;
}

/** Can a new payment page still be opened for this hold? */
export function isResumable(r: KaraokeReservation, now: Date): boolean {
  return (
    paymentStatusOf(r) === "pending" &&
    r.status === "requested" &&
    r.totalMinor > 0 &&
    mayReopenPayment(r, now)
  );
}

function toHold(r: KaraokeReservation, href: string): KaraokeResumeHold {
  const until = new Date(
    Date.parse(r.createdAt) + KARAOKE_PAYMENT_REOPEN_MINUTES * 60_000,
  ).toISOString();
  return {
    when: `${formatReservationDate(r.date)}, ${formatReservationTime(r.startHour, r.hours)}`,
    payUntil: istanbulTimeLabel(until),
    href,
  };
}

/**
 * The newest hold this visitor can still pay: a verified member's own, or
 * the one the pending cookie's signed token names. Null otherwise, and on
 * any failure - the band is a convenience and never stands in the way of
 * the booking form.
 */
export async function findResumableHold(args: {
  customer: { email: string; emailVerified: boolean } | null;
  pendingToken: string | null;
  now: Date;
}): Promise<KaraokeResumeHold | null> {
  const { customer, pendingToken, now } = args;
  try {
    if (customer?.emailVerified) {
      const mine = (await listMine(customer.email))
        .filter(
          (r) =>
            ownsReservation({ kind: "member", customer }, r, now) &&
            isResumable(r, now),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (mine[0]) {
        return toHold(
          mine[0],
          `/uye/hesap/karaoke/${encodeURIComponent(mine[0].id)}`,
        );
      }
    }
    const id = karaokeLinkId(pendingToken);
    if (pendingToken && id) {
      const r = await getReservation(id);
      if (
        r &&
        ownsReservation({ kind: "link", token: pendingToken }, r, now) &&
        isResumable(r, now)
      ) {
        // The link cookie (path /rezervasyon) opens the booking there; the
        // token stays out of the address.
        return toHold(r, `/rezervasyon?ref=${encodeURIComponent(r.id)}`);
      }
    }
  } catch (err) {
    console.error(
      "[karaoke] resumable hold lookup failed",
      err instanceof Error ? err.message : "unknown error",
    );
  }
  return null;
}
