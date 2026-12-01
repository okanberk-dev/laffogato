"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { safeAudit } from "@/lib/admin/audit";
import { getAdminSession, signOutAdmin } from "@/lib/admin/auth";

/**
 * Çıkış. The cookie goes first and unconditionally: the audit row used to be
 * written before it, and `logAudit` throws when its insert fails, so with the
 * database down the operator pressed Çıkış, saw an error and the panel stayed
 * signed in on a shared köşk device. The row is the record of the logout, not
 * a condition of it.
 */
export async function logoutAction() {
  // Who is leaving, read while the cookie is still there. A lookup that cannot
  // reach the database leaves the row out; it never keeps the session open.
  let email: string | null = null;
  try {
    email = (await getAdminSession())?.email ?? null;
  } catch {
    email = null;
  }
  // The cookie goes, then the session is revoked on the server (SHE-27).
  // Never throws for the database, and never holds the response (whose
  // Set-Cookie deletes the cookie) past REVOCATION_WAIT_MS. A list it could
  // not write is noted on the row, so the owner can see that a copy of that
  // cookie would still pass until it expires. The row itself is written after
  // the response (`after()`): a hanging database delays nobody's sign-out.
  const writeRow = async (revoked: boolean) => {
    if (!email) return;
    await safeAudit({
      action: "logout",
      entity: "auth",
      // Lower-case, as the sign-in's row: Kullanıcılar reads both by address.
      entityId: email.toLowerCase(),
      actor: email,
      ...(revoked
        ? {}
        : { payload: { revoked: false, note: "oturum iptali yazılamadı" } }),
    });
  };
  const outcome = await signOutAdmin({ onLateOutcome: writeRow });
  // "pending": the write finishes after the response and writeRow hears it.
  if (outcome !== "pending") {
    after(() => writeRow(outcome !== "not-written"));
  }
  redirect("/admin/giris");
}
