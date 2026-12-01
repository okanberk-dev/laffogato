import { createHmac } from "node:crypto";

// Signing out revokes that session on the server (SHE-27, 2 Ara 2026). The
// rules, with no database: what is stored for a signed-out cookie, and how a
// session check reads the list. The record is session-revocation.ts; the
// session check is sessionFromToken (auth.ts).

/** The four signed fields of a session cookie (auth.ts `SignedSession`). */
export interface RevocableSession {
  email: string;
  role: string;
  /** Epoch milliseconds, an integer. */
  expiresAt: number;
  fingerprint: string;
}

/**
 * What `admin_session_revocations` stores for a session: an HMAC-SHA256
 * (hex) under the session key of the session's four signed fields, read
 * back from a cookie whose signature has been checked, not of the cookie's
 * text. Every text the signature check accepts for one session (a copy, or
 * the same session spelt another way) has the same digest, so a sign-out
 * cannot be dodged by re-spelling the copy (review of #326: an upper-case
 * signature, a leading zero on the expiry). The signature check also
 * refuses those spellings (auth.ts `verifyToken`); this keeps the list
 * right even if it ever loosens. Another session of the same account has
 * another expiry, so another digest. The digest says nothing about the
 * cookie, and without the key nobody holding the table can check a guess.
 */
export function revocationKey(
  session: RevocableSession,
  sessionKey: Buffer,
): string {
  return createHmac("sha256", sessionKey)
    .update(
      `revoke|${session.email}|${session.role}|${Math.trunc(session.expiresAt)}|${session.fingerprint}`,
    )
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
  /** The signed session, as the signature check read it. */
  session: RevocableSession;
  sessionKey: Buffer;
  nowMs: number;
}): RevocationRow {
  return {
    tokenHash: revocationKey(input.session, input.sessionKey),
    email: input.session.email.trim().toLowerCase(),
    expiresAt: new Date(input.session.expiresAt).toISOString(),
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
