import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

/**
 * What the Paraşüt connection keeps in the database, encrypted at rest
 * (docs/EARSIV.md §5): a branch's Client Secret, its session (the access
 * and refresh tokens) and a connection being made (the PKCE verifier). A
 * database dump, a backup or a read through a query bug yields ciphertext.
 *
 * - **Cipher:** AES-256-GCM (authenticated), a fresh 96-bit IV per seal.
 * - **Key:** HKDF-SHA256 from `ADMIN_SESSION_SECRET` (already required for
 *   the panel, at least 32 characters, only in the deployment's
 *   environment), under this module's own salt and one label per purpose:
 *   the keys are not the cookie's signing key and not each other. No new
 *   variable in Vercel.
 * - **Binding:** the purpose and the scope (the branch, or the pending
 *   request's hash) are the GCM associated data. A sealed value copied into
 *   another branch's row, or into another column, does not open there.
 * - **A changed `ADMIN_SESSION_SECRET`** opens nothing sealed before: the
 *   panel then says the Client Secret must be typed again and the account
 *   connected again. Nothing else is lost.
 *
 * Format: `po1.<iv>.<ciphertext>.<tag>`, base64url parts.
 */

const FORMAT = "po1";
const HKDF_SALT = "laffogato-parasut-oauth-v1";
const MIN_SECRET_LENGTH = 32;

export type OAuthBoxPurpose = "client-secret" | "session" | "connect-request";

type Env = Record<string, string | undefined>;

function keyFor(purpose: OAuthBoxPurpose, env: Env): Buffer | null {
  const secret = String(env.ADMIN_SESSION_SECRET ?? "");
  if (secret.length < MIN_SECRET_LENGTH) return null;
  return Buffer.from(
    hkdfSync("sha256", secret, HKDF_SALT, `parasut-oauth|${purpose}`, 32),
  );
}

function aad(purpose: OAuthBoxPurpose, scope: string): Buffer {
  return Buffer.from(`${HKDF_SALT}|${purpose}|${scope}`, "utf8");
}

/** Whether anything can be sealed: `ADMIN_SESSION_SECRET` is long enough. */
export function oauthBoxReady(env: Env = process.env): boolean {
  return keyFor("session", env) !== null;
}

/** Throws when there is no key: a secret is never stored in the clear. */
export function sealOAuth(
  purpose: OAuthBoxPurpose,
  scope: string,
  plain: string,
  env: Env = process.env,
): string {
  const key = keyFor(purpose, env);
  if (!key) {
    throw new Error(
      "ADMIN_SESSION_SECRET en az 32 karakter olmalı; Paraşüt bağlantısı onsuz saklanamaz.",
    );
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(purpose, scope));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    FORMAT,
    iv.toString("base64url"),
    data.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
  ].join(".");
}

/** Null for anything that does not open: tampered, moved, another key. */
export function openOAuth(
  purpose: OAuthBoxPurpose,
  scope: string,
  sealed: string,
  env: Env = process.env,
): string | null {
  const key = keyFor(purpose, env);
  if (!key || !sealed) return null;
  const parts = sealed.split(".");
  if (parts.length !== 4 || parts[0] !== FORMAT) return null;
  try {
    const [iv, data, tag] = parts
      .slice(1)
      .map((p) => Buffer.from(p, "base64url"));
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad(purpose, scope));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8",
    );
  } catch {
    return null;
  }
}
