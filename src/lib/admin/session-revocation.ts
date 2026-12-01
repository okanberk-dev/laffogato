import "server-only";

import { getDb, TABLES } from "@/lib/db";

import {
  revocationPurgeCutoff,
  type RevocationRead,
  type RevocationRow,
} from "./session-revocation-core";

// The record of signed-out panel sessions (`admin_session_revocations`,
// SHE-27, 2 Ara 2026). Rules in session-revocation-core.ts. Neither function
// here throws: a sign-out is never undone by the database, and a session
// check decides what an unreadable list means (sessionStanding).

const TABLE = TABLES.adminSessionRevocations;

/**
 * Whether the cookie with this digest was signed out. Never rejects: a
 * database that does not answer is `{ unreadable: true }`, so it can be
 * read beside the account (Promise.all) without an unhandled rejection.
 */
export async function readRevocation(
  tokenHash: string,
): Promise<RevocationRead> {
  try {
    const { data, error } = await getDb()
      .from(TABLE)
      .select("tokenHash")
      .eq("tokenHash", tokenHash)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { revoked: data !== null && data !== undefined };
  } catch (err) {
    console.error("[admin-auth] oturum iptal listesi okunamadı", errText(err));
    return { unreadable: true };
  }
}

/**
 * Records a signed-out session (once: a second sign-out of a copy changes
 * nothing), then deletes the rows whose cookie has expired. True when the
 * row is written; false when it could not be (logged without the address
 * or the token). The sweep's failure does not count: the row is in.
 */
export async function recordRevocation(
  row: RevocationRow,
  nowMs: number,
): Promise<boolean> {
  try {
    const { error } = await getDb()
      .from(TABLE)
      .upsert(row, { onConflict: "tokenHash", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error("[admin-auth] çıkış: oturum iptali yazılamadı", errText(err));
    return false;
  }
  await purgeExpiredRevocations(nowMs).catch((err) =>
    console.error(
      "[admin-auth] süresi geçmiş iptaller silinemedi",
      errText(err),
    ),
  );
  return true;
}

/**
 * Deletes the rows whose cookie has expired (on every sign-out and in the
 * daily cron). Throws when the database does not answer; the callers log.
 */
export async function purgeExpiredRevocations(
  nowMs: number = Date.now(),
): Promise<{ purged: number }> {
  const { data, error } = await getDb()
    .from(TABLE)
    .delete()
    .lt("expiresAt", revocationPurgeCutoff(nowMs))
    .select("tokenHash");
  if (error)
    throw new Error(`admin-session-revocations.purge: ${error.message}`);
  return { purged: Array.isArray(data) ? data.length : 0 };
}

/** The message alone: an error object can carry the statement's values. */
function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
