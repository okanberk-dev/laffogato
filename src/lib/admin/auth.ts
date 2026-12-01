import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";

import bcrypt from "bcryptjs";

import { getDb, TABLES } from "@/lib/db";

import { noteAdminActivity } from "./activity";
import { forgetListSearches } from "./list-search-core";
import { clearLoginLimit, clientIp, reserveLoginAttempt } from "./rate-limit";
import {
  ADMIN_COOKIE_PATH,
  ADMIN_PENDING_COOKIE,
  ADMIN_PENDING_MAX_AGE_SECONDS,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  LEGACY_ADMIN_COOKIE_PATH,
  LEGACY_ADMIN_PENDING_COOKIE,
  LEGACY_ADMIN_SESSION_COOKIE,
  adminCookieOptions,
} from "./session-cookie";
import {
  ADMIN_ROLES,
  canAccess,
  deniedPathFor,
  isAdminRole,
  type AdminRole,
  type AdminSection,
} from "./roles";
import { adminSessionKey } from "./session-key";
import { readRevocation, recordRevocation } from "./session-revocation";
import {
  revocationKey,
  revocationRow,
  sessionStanding,
} from "./session-revocation-core";
import { has2FA, verifyToken as verify2FAToken } from "./twofa";
import {
  anyAdminUserExists,
  resolveAdminUser,
  verifyAdminPassword,
} from "./users";

// Path `/admin`, not the whole origin: session-cookie.ts.
const COOKIE_NAME = ADMIN_SESSION_COOKIE;
const PENDING_COOKIE_NAME = ADMIN_PENDING_COOKIE;
const COOKIE_MAX_AGE_SECONDS = ADMIN_SESSION_MAX_AGE_SECONDS;
const PENDING_MAX_AGE_SECONDS = ADMIN_PENDING_MAX_AGE_SECONDS;

const secureCookies = () => process.env.NODE_ENV === "production";

type CookieJar = Awaited<ReturnType<typeof cookies>>;

/** Expires a panel cookie: same name and path, or the browser keeps it. */
function expireAdminCookie(jar: CookieJar, name: string): void {
  jar.delete({ name, path: ADMIN_COOKIE_PATH });
}

/**
 * Expires the whole-origin cookies of before 21 Eki 2026. The proxy does
 * this on a page view; sign-in and sign-out do it too, because they answer a
 * POST, where the proxy leaves the cookies to the action.
 */
function expireLegacyAdminCookies(jar: CookieJar): void {
  for (const name of [
    LEGACY_ADMIN_SESSION_COOKIE,
    LEGACY_ADMIN_PENDING_COOKIE,
  ]) {
    jar.delete({ name, path: LEGACY_ADMIN_COOKIE_PATH });
  }
}

const VALID_ROLES: AdminRole[] = ADMIN_ROLES;

export interface AdminSession {
  email: string;
  role: AdminRole;
  expiresAt: number;
}

/** What the signed cookie carries: the session plus the credential it was issued for. */
interface SignedSession extends AdminSession {
  fingerprint: string;
}

interface AdminUserRecord {
  email: string;
  password: string;
  role: AdminRole;
}

/**
 * A bcrypt hash of nothing anybody knows. Compared against when the database
 * has no row for the typed address, so "unknown email" and "wrong password"
 * cost the same wall-clock time - otherwise the login page answers, in
 * milliseconds, which addresses are real.
 */
const DUMMY_HASH =
  "$2a$10$invalidhashforuserenumprotection000000000000000000000";

/**
 * Resolves the list of admin users from env. Two sources:
 *   - ADMIN_USERS (JSON array of {email,password,role})
 *   - Legacy ADMIN_EMAIL + ADMIN_PASSWORD (role = "owner")
 * The two are merged with ADMIN_USERS taking precedence on conflicts.
 *
 * These are the BREAK-GLASS accounts. Day-to-day users live in `admin_users`
 * (see src/lib/admin/users.ts) and win on conflict; env stays so an owner who
 * loses panel access can still get in without a redeploy.
 */
function loadEnvAdminUsers(): AdminUserRecord[] {
  const out: AdminUserRecord[] = [];
  const raw = process.env.ADMIN_USERS;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const email = String((item as Record<string, unknown>).email ?? "")
            .trim()
            .toLowerCase();
          const password = String(
            (item as Record<string, unknown>).password ?? "",
          );
          const role = String(
            (item as Record<string, unknown>).role ?? "owner",
          ) as AdminRole;
          if (email && password && VALID_ROLES.includes(role)) {
            out.push({ email, password, role });
          }
        }
      }
    } catch {
      // ignore - fall back to single-user env below
    }
  }
  const fallbackEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const fallbackPassword = process.env.ADMIN_PASSWORD;
  if (
    fallbackEmail &&
    fallbackPassword &&
    !out.some((u) => u.email === fallbackEmail)
  ) {
    out.push({
      email: fallbackEmail,
      password: fallbackPassword,
      role: "owner",
    });
  }
  return out;
}

/**
 * The break-glass accounts' addresses and roles - never their passwords. For
 * the staff "new order" e-mail, which mails the roles Ayarlar names.
 */
export function listEnvAdminContacts(): { email: string; role: AdminRole }[] {
  return loadEnvAdminUsers().map(({ email, role }) => ({ email, role }));
}

function getSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "ADMIN_SESSION_SECRET is not configured - set it in .env.local",
    );
  }
  return secret;
}

/** The cookies' signing key (session-key.ts; changing it signed everyone out once). */
function sessionKey(): Buffer {
  return adminSessionKey(getSecret());
}

/**
 * A short, keyed digest of the credential a session was issued for: the
 * bcrypt hash of a panel account, or the password of an env (break-glass)
 * account. It goes into the cookie and is compared against the account as it
 * is NOW on every request, so resetting an admin's password signs out every
 * session that was opened with the old one - including a stolen cookie.
 * Keyed with the session secret, so the cookie reveals nothing about the hash.
 */
function credentialFingerprint(source: "db" | "env", material: string): string {
  return createHmac("sha256", getSecret())
    .update(`fp|${source}|${material}`)
    .digest("hex")
    .slice(0, 24);
}

function signToken(session: SignedSession): string {
  const payload = `${session.email}|${session.role}|${session.expiresAt}|${session.fingerprint}`;
  const sig = createHmac("sha256", sessionKey()).update(payload).digest("hex");
  return `${payload}|${sig}`;
}

/** An HMAC-SHA256 signature as signToken writes it: 64 lower-case hex. */
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;

function verifyToken(token: string): SignedSession | null {
  const parts = token.split("|");
  // Five segments (email|role|exp|fingerprint|sig). The four-segment tokens
  // issued before the fingerprint existed are refused, so every admin signs
  // in once after this deploy - the only way to make sessions that predate
  // it revocable.
  if (parts.length !== 5) return null;
  const [email, roleRaw, expiresAtStr, fingerprint, sig] = parts;
  const role = roleRaw as AdminRole;
  const expiresAt = Number(expiresAtStr);
  // Only the spelling signToken writes: an integer expiry with no leading
  // zero, sign or exponent, and a lower-case hex signature. Number() and
  // Buffer.from(hex) are lenient (" 0017…", "1.7e12", "ABCD…", a stray
  // trailing character), so without this one session had endless cookie
  // texts that all passed - and a sign-out could be dodged by re-spelling
  // the copy (review of #326). Every cookie ever issued is already in this
  // form: nobody signs in again.
  if (
    !email ||
    !fingerprint ||
    !VALID_ROLES.includes(role) ||
    !Number.isSafeInteger(expiresAt) ||
    String(expiresAt) !== expiresAtStr ||
    !SIGNATURE_PATTERN.test(sig) ||
    expiresAt < Date.now()
  ) {
    return null;
  }

  const expected = createHmac("sha256", sessionKey())
    .update(`${email}|${role}|${expiresAt}|${fingerprint}`)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "hex");
  const expBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  return { email, role, expiresAt, fingerprint };
}

/** The code `AdminSessionUnavailableError` carries (`err.code`). */
export const ADMIN_SESSION_UNAVAILABLE = "ADMIN_SESSION_UNAVAILABLE";

/**
 * The panel could not check the account behind a validly signed session:
 * the database did not answer. That is NOT "signed out". Treating it as
 * signed out (the lookup used to swallow the error and answer null) sent
 * the operator to /admin/giris in the middle of a save, the form and
 * everything typed in it gone, on every one-second database stumble.
 *
 * Thrown by `getAdminSession`, `requireRole` and `sessionFromToken`, for
 * panel (database) accounts only: an env break-glass account's open session
 * still stands with the database down. (A new sign-in needs the database
 * all the same: the 2FA read throws rather than skip the second factor.)
 * Nothing is granted while it stands.
 *
 * Where it lands:
 * - a page (requireRole): app/admin/error.tsx, the panel's "Tekrar dene".
 * - a panel Server Action: the form's withPanelCatch answer, form intact.
 * - app/admin/layout.tsx reads the session too, and admin/error.tsx does
 *   not catch its own segment's layout: the layout catches this error
 *   (`isAdminSessionUnavailable`) and renders the shell with a notice.
 *
 * Test with `isAdminSessionUnavailable`, not `instanceof`: Next may load a
 * module once per bundle layer (the same reason as `isDbUnreachable`).
 */
export class AdminSessionUnavailableError extends Error {
  readonly code = ADMIN_SESSION_UNAVAILABLE;

  constructor(cause: unknown) {
    super("Admin session: the panel account could not be looked up", {
      cause,
    });
    this.name = "AdminSessionUnavailableError";
    Object.defineProperty(this, "__adminSessionUnavailable", {
      value: true,
      enumerable: false,
    });
  }
}

export function isAdminSessionUnavailable(
  err: unknown,
): err is AdminSessionUnavailableError {
  return (
    typeof err === "object" &&
    err !== null &&
    ((err as { __adminSessionUnavailable?: boolean })
      .__adminSessionUnavailable === true ||
      (err as { code?: unknown }).code === ADMIN_SESSION_UNAVAILABLE)
  );
}

/**
 * The active panel row for an address, or null when there is none (or it
 * is inactive). THROWS when the database does not answer, unlike
 * `resolveAdminUser` (users.ts), which the login keeps for the break-glass
 * path: a session check that cannot see the row must not read as "no row".
 */
async function lookupPanelAccount(
  needle: string,
): Promise<{ email: string; role: AdminRole; passwordHash: string } | null> {
  const { data, error } = await getDb()
    .from(TABLES.adminUsers)
    .select("*")
    .eq("email", needle)
    .maybeSingle();
  if (error) throw new Error(`admin-auth.lookup: ${error.message}`);
  const row = data as Record<string, unknown> | null;
  if (!row || row.isActive === false) return null;
  const role = String(row.role ?? "");
  return {
    email: String(row.email ?? needle),
    // Same reading as users.ts: an unknown role is the least privileged one.
    role: isAdminRole(role) ? role : "cashier",
    passwordHash: String(row.passwordHash ?? ""),
  };
}

/** Which credential an account stands on: its panel row or the env record. */
type CredentialSource = "db" | "env";

interface CurrentAccount {
  email: string;
  role: AdminRole;
  fingerprint: string;
  source: CredentialSource;
  /**
   * The panel row could not be read and this is the env record standing in
   * for it: a session issued for the panel row cannot be judged here.
   */
  outage?: true;
}

/**
 * The account behind an address as it stands NOW - the same precedence the
 * login uses: an active panel row wins; an inactive or missing row falls back
 * to the env break-glass record; neither means no account.
 *
 * This is what makes a session revocable. The cookie used to be trusted on
 * its own for seven days: deactivating a user, demoting a manager to cashier
 * or resetting a password changed nothing until it expired.
 *
 * With the database unreachable an env address still resolves (the env owner
 * must reach the panel during an outage); any other address throws
 * AdminSessionUnavailableError instead of reading as "no account".
 */
async function currentAccount(email: string): Promise<CurrentAccount | null> {
  const needle = email.trim().toLowerCase();
  const env = loadEnvAdminUsers().find((u) => u.email === needle);
  const envAccount = env
    ? {
        email: env.email,
        role: env.role,
        fingerprint: credentialFingerprint("env", env.password),
        source: "env" as const,
      }
    : null;
  let dbUser: Awaited<ReturnType<typeof lookupPanelAccount>>;
  try {
    dbUser = await lookupPanelAccount(needle);
  } catch (err) {
    if (!envAccount) throw new AdminSessionUnavailableError(err);
    console.error("[admin-auth] account lookup failed", err);
    return { ...envAccount, outage: true };
  }
  if (dbUser) {
    return {
      email: dbUser.email,
      role: dbUser.role,
      fingerprint: credentialFingerprint("db", dbUser.passwordHash),
      source: "db",
    };
  }
  return envAccount;
}

/**
 * Equality whose timing says nothing about either value - including its
 * LENGTH. The early `length !== length` return this used to make answered a
 * wrong-length guess faster than a right-length one, which leaks how long the
 * env admin password is. Both sides are hashed to 32 bytes first, so
 * `timingSafeEqual` always compares equal-sized buffers.
 */
function constantTimeEqual(a: string, b: string): boolean {
  const aDigest = createHash("sha256").update(a).digest();
  const bDigest = createHash("sha256").update(b).digest();
  return timingSafeEqual(aDigest, bDigest);
}

export interface SignInResult {
  ok: boolean;
  error?: string;
  needs2FA?: boolean;
  /** Role of the signed-in account - the login page redirects on it. */
  role?: AdminRole;
  /**
   * Refused by the rate limiter, the credentials never checked. The login
   * action writes no `login_fail` audit row for these: an unauthenticated
   * caller hammering a locked key could otherwise fill `audit_logs`.
   */
  throttled?: boolean;
  /**
   * The credentials were right but the account could not be read back to
   * issue the session (the database stumbled in between). Not a failed
   * login: no `login_fail` row either.
   */
  unavailable?: boolean;
}

/** The answer when the session cannot be issued for an unreadable account. */
const SIGN_IN_UNAVAILABLE =
  "Giriş şu an tamamlanamadı. Biraz sonra tekrar dene.";

export async function signInAdmin(
  email: string,
  password: string,
): Promise<SignInResult> {
  const envUsers = loadEnvAdminUsers();

  const ip = await clientIp();

  // Counted BEFORE the credentials are checked (reserveLoginAttempt): a
  // burst sent in parallel used to pass the check all at once and get every
  // guess verified. A success clears the key below.
  // Per address across every account first (credential stuffing, password
  // spraying), then this address + account.
  const perAddress = await reserveLoginAttempt("admin-login-ip", ip, "*");
  const limit = perAddress.blocked
    ? perAddress
    : await reserveLoginAttempt("admin-login", ip, email);
  // A guess nobody counted is never checked. With the database down the
  // break-glass env passwords were compared with no budget at all; no
  // sign-in can finish without the database anyway (the 2FA read, the
  // session's account read), so waiting costs the operator nothing.
  if (perAddress.uncounted || limit.uncounted) {
    return { ok: false, unavailable: true, error: SIGN_IN_UNAVAILABLE };
  }
  if (limit.blocked) {
    return {
      ok: false,
      throttled: true,
      error: `Çok fazla başarısız deneme. ${limit.retryAfterSeconds} saniye sonra tekrar dene.`,
    };
  }

  const needle = email.trim().toLowerCase();

  // The database is asked first and wins: a role changed or an account
  // deactivated in the panel takes effect on the next login. A row that is not
  // active does NOT shadow the env record - env is the break-glass path, and
  // an owner locked out of the panel has to be able to get back in.
  const dbUser = await resolveAdminUser(needle);
  let matched: {
    email: string;
    role: AdminRole;
    source: CredentialSource;
  } | null = null;
  if (dbUser) {
    if (await verifyAdminPassword(dbUser, password)) {
      matched = { email: dbUser.email, role: dbUser.role, source: "db" };
    }
  } else {
    // Same cost as the bcrypt branch above, so the database's answer about
    // this address does not leak through the response time.
    await bcrypt.compare(password, DUMMY_HASH);
    // Run timingSafeEqual against every user so the per-request work is
    // constant regardless of whether an email exists.
    for (const u of envUsers) {
      const emailOk = constantTimeEqual(needle, u.email);
      const passOk = constantTimeEqual(password, u.password);
      if (emailOk && passOk) {
        matched = { email: u.email, role: u.role, source: "env" };
      }
    }
  }

  if (!matched && envUsers.length === 0 && !(await anyAdminUserExists())) {
    return {
      ok: false,
      error: "Admin kimlik bilgileri yapılandırılmamış (env eksik).",
    };
  }

  if (!matched) {
    // This attempt was already counted by the reservation above.
    if (limit.remaining === 0) {
      return {
        ok: false,
        error:
          "E-posta veya şifre hatalı. Çok fazla başarısız deneme - bir süre sonra tekrar dene.",
      };
    }
    return {
      ok: false,
      error:
        limit.remaining > 1
          ? `E-posta veya şifre hatalı. (${limit.remaining} hak kaldı.)`
          : "E-posta veya şifre hatalı. (Son hak - sonraki yanlış denemede kilitlenirsin.)",
    };
  }

  await clearLoginLimit("admin-login", ip, email);

  const cookieStore = await cookies();

  // If the account has 2FA enrolled, we don't issue the real session
  // cookie yet - we set a short-lived "pending" cookie and the login
  // page sends the user to /admin/iki-asama where they have to enter
  // the 6-digit code.
  if (await has2FA(matched.email)) {
    const pending = signPendingToken(matched);
    cookieStore.set(
      PENDING_COOKIE_NAME,
      pending,
      adminCookieOptions(PENDING_MAX_AGE_SECONDS, secureCookies()),
    );
    return { ok: true, needs2FA: true, role: matched.role };
  }

  let account: CurrentAccount | null;
  try {
    account = await currentAccount(matched.email);
  } catch (err) {
    if (!isAdminSessionUnavailable(err)) throw err;
    return { ok: false, unavailable: true, error: SIGN_IN_UNAVAILABLE };
  }
  // The session stands on the credential that was checked. The panel
  // password matched, then the row went unreadable: the env record standing
  // in for it is another credential (and maybe another role), so no session
  // is issued on it.
  if (account && account.source !== matched.source) {
    return account.outage
      ? { ok: false, unavailable: true, error: SIGN_IN_UNAVAILABLE }
      : { ok: false, error: "Giriş başarısız." };
  }
  if (!account) {
    return { ok: false, error: "Giriş başarısız." };
  }
  await setActiveSession(account, cookieStore);
  return { ok: true, role: account.role };
}

interface PendingAuthSession {
  email: string;
  role: AdminRole;
  /** The credential the password step checked; the 2FA step issues on it. */
  source: CredentialSource;
  expiresAt: number;
}

function signPendingToken(user: {
  email: string;
  role: AdminRole;
  source: CredentialSource;
}): string {
  const expiresAt = Date.now() + PENDING_MAX_AGE_SECONDS * 1000;
  const payload = `pending|${user.email}|${user.role}|${user.source}|${expiresAt}`;
  const sig = createHmac("sha256", sessionKey()).update(payload).digest("hex");
  return `${payload}|${sig}`;
}

function verifyPendingToken(token: string): PendingAuthSession | null {
  const parts = token.split("|");
  // Six segments: the source joined the token, so a pending cookie from
  // before it (five segments, at most five minutes old) means signing in
  // again.
  if (parts.length !== 6 || parts[0] !== "pending") return null;
  const [, email, roleRaw, sourceRaw, expiresAtStr, sig] = parts;
  const role = roleRaw as AdminRole;
  const expiresAt = Number(expiresAtStr);
  if (sourceRaw !== "db" && sourceRaw !== "env") return null;
  const source: CredentialSource = sourceRaw;
  if (
    !email ||
    !VALID_ROLES.includes(role) ||
    !Number.isFinite(expiresAt) ||
    expiresAt < Date.now()
  ) {
    return null;
  }
  const expected = createHmac("sha256", sessionKey())
    .update(`pending|${email}|${role}|${source}|${expiresAt}`)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "hex");
  const expBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  return { email, role, source, expiresAt };
}

async function setActiveSession(
  account: CurrentAccount,
  cookieStore: CookieJar,
): Promise<void> {
  const session: SignedSession = {
    email: account.email,
    role: account.role,
    expiresAt: Date.now() + COOKIE_MAX_AGE_SECONDS * 1000,
    fingerprint: account.fingerprint,
  };
  cookieStore.set(
    COOKIE_NAME,
    signToken(session),
    adminCookieOptions(COOKIE_MAX_AGE_SECONDS, secureCookies()),
  );
  expireAdminCookie(cookieStore, PENDING_COOKIE_NAME);
  expireLegacyAdminCookies(cookieStore);
}

export async function getPendingSession(): Promise<PendingAuthSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(PENDING_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifyPendingToken(token);
  } catch {
    return null;
  }
}

export interface TwoFAResult {
  ok: boolean;
  error?: string;
  /** Role of the signed-in account - the 2FA step redirects on it. */
  role?: AdminRole;
}

export async function complete2FA(token: string): Promise<TwoFAResult> {
  const pending = await getPendingSession();
  if (!pending) {
    return { ok: false, error: "Oturum süresi doldu. Yeniden giriş yap." };
  }

  // A 6-digit code is a 1-in-a-million guess, and the pending cookie lives
  // long enough to try a great many of them. The password behind it is
  // already rate-limited; the second factor was not, which made it the
  // cheaper of the two to attack.
  //
  // Two budgets, both counted before the code is checked: this address +
  // account, and the account alone. The per-address one is what a person
  // mistyping meets; the account one stops an attacker who has the password
  // from rotating addresses to keep guessing six digits.
  const ip = await clientIp();
  const perAddress = await reserveLoginAttempt("admin-2fa", ip, pending.email);
  const perAccount = perAddress.blocked
    ? perAddress
    : await reserveLoginAttempt("admin-2fa-account", "*", pending.email);
  const limit = perAddress.blocked ? perAddress : perAccount;
  if (limit.blocked) {
    return {
      ok: false,
      error: `Çok fazla hatalı kod. ${limit.retryAfterSeconds} saniye sonra tekrar dene.`,
    };
  }

  if (!(await verify2FAToken(pending.email, token))) {
    return {
      ok: false,
      error:
        perAddress.remaining === 0 || perAccount.remaining === 0
          ? "Doğrulama kodu yanlış. Çok fazla hatalı kod - bir süre sonra tekrar dene."
          : "Doğrulama kodu yanlış.",
    };
  }

  // The account may have been deactivated or re-keyed in the five minutes
  // since the password step; the session is issued for it as it is now, and
  // only on the credential that step checked. A panel password whose row is
  // unreadable now (or was deactivated meanwhile) does not get the env
  // record of the same address: that is another credential, and its cookie
  // would outlive the panel row's revocation.
  let account: CurrentAccount | null;
  try {
    account = await currentAccount(pending.email);
    if (account?.outage && account.source !== pending.source) {
      throw new AdminSessionUnavailableError(
        new Error("panel row unreadable; the env record cannot stand in"),
      );
    }
  } catch (err) {
    if (!isAdminSessionUnavailable(err)) throw err;
    // The code is spent; the next one works once the database answers.
    return {
      ok: false,
      error: "Giriş şu an tamamlanamadı. Biraz sonra yeni kodla tekrar dene.",
    };
  }
  if (!account || account.source !== pending.source) {
    return { ok: false, error: "Oturum süresi doldu. Yeniden giriş yap." };
  }
  await clearLoginLimit("admin-2fa", ip, pending.email);
  await clearLoginLimit("admin-2fa-account", "*", pending.email);
  const cookieStore = await cookies();
  await setActiveSession(account, cookieStore);
  return { ok: true, role: account.role };
}

export async function cancelPending2FA(): Promise<void> {
  const cookieStore = await cookies();
  expireAdminCookie(cookieStore, PENDING_COOKIE_NAME);
  cookieStore.delete({
    name: LEGACY_ADMIN_PENDING_COOKIE,
    path: LEGACY_ADMIN_COOKIE_PATH,
  });
}

/**
 * Server gate for admin sections. Call at the top of a page (or
 * server action) to enforce that the current session has access; on
 * deny it redirects to the role's landing page with `?denied=1`.
 * Throws AdminSessionUnavailableError when the account cannot be read:
 * the operator is not signed out by a database stumble.
 */
export async function requireRole(
  section: AdminSection,
): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/giris");
  }
  if (!canAccess(section, session.role)) {
    // A role without dashboard access cannot be sent to /admin on denial: that
    // page would deny it too and the two redirects would bounce forever. The
    // role's own landing page is, with the flag joined to its query.
    redirect(deniedPathFor(session.role));
  }
  return session;
}

/**
 * What a sign-out did on the server: `revoked` the session is on the
 * revocation list; `not-written` the list could not be written (the cookie
 * is gone all the same); `pending` the database did not answer within
 * `REVOCATION_WAIT_MS` and the write goes on after the response (`after()`;
 * `onLateOutcome` hears how it ended); `no-session` there was no validly
 * signed session cookie to revoke.
 */
export type SignOutOutcome =
  "revoked" | "not-written" | "pending" | "no-session";

/**
 * How long a sign-out waits for the revocation row before it answers. The
 * cookie's deletion rides on the response, so a database that hangs (no
 * refusal, a 15-second connection timeout) must not hold it: on a shared
 * köşk device the person closes the tab and the cookie stays (SHE-M02).
 * Past this the write finishes in `after()`.
 */
export const REVOCATION_WAIT_MS = 2_500;

/**
 * Çıkış. The cookie goes first, unconditionally and with no database (SHE-M02:
 * with the database down the operator must still be able to sign out on a
 * shared köşk device). Then the session itself is revoked on the server
 * (SHE-27, 2 Ara 2026): its digest goes on `admin_session_revocations`, and
 * `sessionFromToken` refuses every copy of this cookie from then on. Only
 * this session: the same account's other sessions stay open. A list that
 * cannot be written does not undo the sign-out; the caller notes it in the
 * logout's audit row. The response waits at most `REVOCATION_WAIT_MS` for
 * the write; a slower one goes on in `after()` and reports to
 * `onLateOutcome` (true: written).
 */
export async function signOutAdmin(
  options: { onLateOutcome?: (written: boolean) => unknown } = {},
): Promise<SignOutOutcome> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  expireAdminCookie(cookieStore, COOKIE_NAME);
  // A session from before the panel path still rides with this POST (the
  // proxy moves it on page views only): it goes too, or the next page view
  // would move it back and sign the person in again.
  expireLegacyAdminCookies(cookieStore);
  // The lists' remembered search texts go with the session: the next person
  // on a shared device does not find them under the box.
  forgetListSearches(cookieStore);

  // A value that is not a valid, unexpired session is refused by the
  // signature check on its own: nothing to record.
  let signed: SignedSession | null = null;
  let key: Buffer | null = null;
  try {
    signed = token ? verifyToken(token) : null;
    key = signed ? sessionKey() : null;
  } catch {
    signed = null;
  }
  if (!signed || !key) return "no-session";
  const now = Date.now();
  // recordRevocation never rejects.
  const write = recordRevocation(
    revocationRow({ session: signed, sessionKey: key, nowMs: now }),
    now,
  );
  const written = await settleWithin(write, REVOCATION_WAIT_MS);
  if (written === "late") {
    after(async () => {
      const ok = await write;
      try {
        await options.onLateOutcome?.(ok);
      } catch (err) {
        console.error(
          "[admin-auth] çıkış: geç iptal bildirimi düştü",
          err instanceof Error ? err.message : String(err),
        );
      }
    });
    return "pending";
  }
  return written ? "revoked" : "not-written";
}

/** The promise's value, or "late" when it has not settled within `ms`. */
async function settleWithin<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | "late"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The signed-in admin, checked against the account as it is NOW: the cookie's
 * signature proves who it was issued to; the account decides whether that
 * still stands (active, same credential) and which role applies. A demoted
 * manager is a cashier on their next click, a deactivated user or a reset
 * password is signed out everywhere.
 *
 * Memoised per request (`cache`): the layout, the page and the audit logger
 * all ask, and each ask is a database read.
 *
 * Null means signed out. An account the database could not be asked about
 * is not that: AdminSessionUnavailableError propagates (see its comment for
 * where it lands). Anything else (no request scope, no session secret)
 * still reads as signed out.
 */
export const getAdminSession = cache(async (): Promise<AdminSession | null> => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    const session = await sessionFromToken(token);
    // Kullanıcılar's "Şu an aktif": written after the response, once a
    // minute at most, and never in this request's way (activity.ts).
    if (session) noteAdminActivity(session.email);
    return session;
  } catch (err) {
    if (isAdminSessionUnavailable(err)) throw err;
    return null;
  }
});

/**
 * Exported for tests: signature first, then the account as it stands and
 * the revocation list (read side by side), then the verdict
 * (`sessionStanding`, session-revocation-core.ts):
 * - fingerprint no longer matches: signed out (unavailable when only the
 *   env record could stand in for an unreadable panel row);
 * - this cookie value was signed out (SHE-27): signed out;
 * - the list unreadable: a panel account throws AdminSessionUnavailableError
 *   (not "signed out", the cookie stays), an env break-glass account's
 *   session stands, as through any outage.
 */
export async function sessionFromToken(
  token: string,
): Promise<AdminSession | null> {
  const signed = verifyToken(token);
  if (!signed) return null;
  // readRevocation never rejects, so a throwing account read leaves no
  // unhandled rejection behind.
  const [account, revocation] = await Promise.all([
    currentAccount(signed.email),
    readRevocation(revocationKey(signed, sessionKey())),
  ]);
  if (!account) return null;
  const standing = sessionStanding({
    source: account.source,
    outage: account.outage === true,
    fingerprintMatches: constantTimeEqual(
      account.fingerprint,
      signed.fingerprint,
    ),
    revocation,
  });
  if (standing === "unavailable") {
    // A fingerprint the env record cannot vouch for (the panel row was
    // unreadable), or a panel account whose sign-outs cannot be read:
    // nothing says it was revoked, nothing says it was not.
    throw new AdminSessionUnavailableError(
      new Error(
        account.outage
          ? "panel row unreadable; env record cannot vouch"
          : "session revocation list unreadable",
      ),
    );
  }
  if (standing === "signed-out") return null;
  return {
    email: account.email,
    role: account.role,
    expiresAt: signed.expiresAt,
  };
}

/**
 * Signature-only read for `proxy.ts`, which decides nothing but whether to
 * redirect a page view to the login screen, and for the panel's background
 * polls (`/admin/siparisler/uyari`, the nav badges, the köşk chip), which
 * use it only to answer "nothing changed" with no data in it.
 * Authorisation - every page, every server action and every answer that
 * carries data - goes through getAdminSession / requireRole.
 *
 * It does not read the revocation list: a signed-out copy passes here and
 * is refused by the page (requireRole sends it to /admin/giris, which the
 * proxy lets through and which renders the form, since getAdminSession is
 * null there too), the same path as a session whose fingerprint fell.
 */
export function readSessionFromCookieValue(
  value: string | undefined,
): AdminSession | null {
  if (!value) return null;
  const signed = verifyToken(value);
  return signed
    ? { email: signed.email, role: signed.role, expiresAt: signed.expiresAt }
    : null;
}

export const ADMIN_COOKIE_NAME = COOKIE_NAME;
