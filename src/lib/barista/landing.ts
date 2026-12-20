import "server-only";

import { isActiveBarista } from "@/lib/admin/staff-members";
import { isDbUnreachable } from "@/lib/db/health";

import { BARISTA_PATH } from "./scan-core";

/** Where an ordinary member lands after signing in. */
export const MEMBER_HOME_PATH = "/uye/hesap";

/**
 * Where a member who has just signed in on the site goes when nothing asked
 * for a page (`?next=`): the barista panel for an account the panel has made
 * a barista (`staff_members`, /admin/kullanicilar; the app reads the same
 * row as `/me.staff.till`), the account page for everyone else.
 *
 * `?next=` still wins at every caller: a barista sent to sign in by the
 * checkout or the karaoke page is there as a guest and goes back to it.
 *
 * Never throws: a sign-in that has already set its cookie must not end on an
 * error page because the staff row could not be read. The account page is
 * the safe answer, and the panel is one link away from it.
 */
export async function memberHomePath(email: string): Promise<string> {
  try {
    if (await isActiveBarista(email)) return BARISTA_PATH;
  } catch (err) {
    if (!isDbUnreachable(err)) {
      console.error("[barista] staff row unreadable after sign-in", err);
    }
  }
  return MEMBER_HOME_PATH;
}
