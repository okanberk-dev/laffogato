import { createHmac } from "node:crypto";

// Signing out revokes that session on the server (SHE-27, 2 Ara 2026). The
// rules, with no database: what is stored for a signed-out cookie, and how a
// session check reads the list. The record is session-revocation.ts; the
// session check is sessionFromToken (auth.ts).

/**
 * What `admin_session_revocations` stores for a cookie: an HMAC-SHA256 (hex)
 * of its whole value under the session key. A copy of the cookie is the
 * same value, so it has the same digest; another session of the same
 * account is another value. The digest says nothing about the cookie, and
 * without the key nobody holding the table can check a guess against it.
 */
export function revocationKey(token: string, sessionKey: Buffer): string {
  return createHmac("sha256", sessionKey)
    .update(`revoke|${token}`)
    .digest("hex");
}

/** The revocation list as one session check read it. */
export type RevocationRead =
  | { revoked: boolean }
  /** The database did not answer: the list could not be read. */
  | { unreadable: true };

/** How a validly signed session stands once its account and the list are read. */
export type SessionStanding = "valid" | "signed-out" | "unavailable";

/**
 * The verdict on a validly signed, unexpired cookie (auth.ts).
 *
 * - The account's credential no longer matches the cookie's fingerprint:
 *   signed out, unless the panel row was unreadable and only the env record
 *   could be asked (`outage`): then nobody can say (unavailable).
 * - The cookie was signed out: signed out.
 * - The list could not be read: a panel (database) account is unavailable,
 *   never "signed out" and never "valid" (AdminSessionUnavailableError, the
 *   cookie stays and the panel shows "Tekrar dene"); an env break-glass
 *   account's session stands, as it does through any outage (the env owner
 *   must reach the panel with the database down).
 */
export function sessionStanding(input: {
  source: "db" | "env";
  outage: boolean;
  fingerprintMatches: boolean;
  revocation: RevocationRead;
}): SessionStanding {
  if (!input.fingerprintMatches) {
    return input.outage ? "unavailable" : "signed-out";
  }
  if ("revoked" in input.revocation) {
    return input.revocation.revoked ? "signed-out" : "valid";
  }
  return input.source === "env" ? "valid" : "unavailable";
}

/** The row written when a session signs out. */
export interface RevocationRow {
  tokenHash: string;
  email: string;
  expiresAt: string;
  revokedAt: string;
}

export function revocationRow(input: {
  token: string;
  sessionKey: Buffer;
  email: string;
  /** The cookie's own expiry, epoch milliseconds. */
  expiresAtMs: number;
  nowMs: number;
}): RevocationRow {
  return {
    tokenHash: revocationKey(input.token, input.sessionKey),
    email: input.email.trim().toLowerCase(),
    expiresAt: new Date(input.expiresAtMs).toISOString(),
    revokedAt: new Date(input.nowMs).toISOString(),
  };
}

/**
 * Rows whose `expiresAt` is before this are deleted: their cookie has
 * expired, and the signature check refuses it on its own.
 */
export function revocationPurgeCutoff(nowMs: number): string {
  return new Date(nowMs).toISOString();
}
