// Pure (no I/O, no "server-only"): the rules of connecting a Paraşüt account
// with OAuth 2.0 Authorization Code + PKCE (docs/EARSIV.md §1). The köşk's
// panel made the same move on 24 Nov 2026 (RiosenBeq/lafmaliyet
// src/lib/parasut/oidc.ts); the rules are the same on purpose, so the two
// behave alike against the one identity server. Fetching, the database and
// the sealing live in oauth.ts, oauth-store.ts and oauth-box.ts.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { PARASUT_CALLBACK_PATH } from "./oauth-paths";

export { PARASUT_CALLBACK_PATH, PARASUT_CONNECT_PATH } from "./oauth-paths";

/**
 * The day Paraşüt closes the user-name-and-password login
 * (grant_type=password). From then on only a connected account works.
 */
export const PASSWORD_GRANT_ENDS = "2026-12-10";
/** The same day, as the panel prints it. */
export const PASSWORD_GRANT_ENDS_LABEL = "10 Aralık 2026";

/**
 * Paraşüt's identity server (Keycloak, realm "parasut"). The discovery
 * document is at `{issuer}/.well-known/openid-configuration`.
 */
export const DEFAULT_PARASUT_ISSUER = "https://id.parasut.com/realms/parasut";
/**
 * `offline_access`: without it the refresh token is tied to the browser
 * session at Paraşüt and dies with it, hours later. With it the token lives
 * 30 days from its last use.
 */
export const DEFAULT_PARASUT_SCOPE = "openid offline_access";
/** A connection being made is good for this long, once. */
export const CONNECT_TTL_MS = 10 * 60_000;
/** Paraşüt's refresh token dies this many days after its last use. */
export const REFRESH_MAX_DAYS = 30;
/** The panel starts warning this many days before that. */
export const REFRESH_WARN_DAYS = 23;
/** An access token with less than this left is refreshed first. */
export const ACCESS_MARGIN_MS = 120_000;
/** The daily keep-alive leaves a session refreshed more recently than this. */
export const KEEPALIVE_MIN_AGE_MS = 12 * 60 * 60_000;

const DAY_MS = 24 * 60 * 60_000;

// ─── PKCE and state ────────────────────────────────────────────────────────

const b64url = (b: Buffer) => b.toString("base64url");

/** RFC 7636 §4.1: 32 random bytes are 43 base64url characters. */
export function createVerifier(): string {
  return b64url(randomBytes(32));
}

/** RFC 7636 §4.2, S256: BASE64URL(SHA256(ASCII(verifier))). */
export function challengeOf(verifier: string): string {
  return b64url(createHash("sha256").update(verifier, "ascii").digest());
}

/** The `state` Paraşüt hands back: what ties the return to its request. */
export function createState(): string {
  return b64url(randomBytes(32));
}

/** How a pending request is named in the database: never the state itself. */
export function stateHash(state: string): string {
  return createHash("sha256").update(state, "utf8").digest("hex");
}

/** Constant-time for equal lengths (rule 2). */
export function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// ─── Endpoints ─────────────────────────────────────────────────────────────

export interface ParasutEndpoints {
  issuer: string;
  authorizeUrl: string;
  tokenUrl: string;
}

/** "id.parasut.com" and "api.parasut.com" are one site; nothing else is. */
export function sameSite(a: string, b: string): boolean {
  const tail = (h: string) => h.toLowerCase().split(".").slice(-2).join(".");
  return a.toLowerCase() === b.toLowerCase() || tail(a) === tail(b);
}

function endpointUrl(label: string, raw: unknown, issuerHost: string): string {
  if (typeof raw !== "string" || !raw) {
    throw new Error(`Paraşüt keşif belgesinde ${label} yok.`);
  }
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`Paraşüt keşif belgesindeki ${label} adresi okunamadı.`);
  }
  if (u.protocol !== "https:") {
    throw new Error(`Paraşüt ${label} adresi https değil.`);
  }
  if (u.username || u.password) {
    throw new Error(`Paraşüt ${label} adresi kullanıcı bilgisi içeriyor.`);
  }
  if (!sameSite(u.hostname, issuerHost)) {
    throw new Error(
      `Paraşüt ${label} adresi başka bir alan adına (${u.hostname}) işaret ediyor.`,
    );
  }
  return u.toString();
}

/**
 * The two addresses out of the discovery document. An address that is not
 * https, carries credentials or points off the issuer's own site is refused:
 * the document must not be able to send the client secret elsewhere.
 */
export function readDiscovery(doc: unknown, issuer: string): ParasutEndpoints {
  const d = (doc ?? {}) as {
    issuer?: unknown;
    authorization_endpoint?: unknown;
    token_endpoint?: unknown;
  };
  const issuerHost = new URL(issuer).hostname;
  return {
    issuer: typeof d.issuer === "string" && d.issuer ? d.issuer : issuer,
    authorizeUrl: endpointUrl(
      "authorization_endpoint",
      d.authorization_endpoint,
      issuerHost,
    ),
    tokenUrl: endpointUrl("token_endpoint", d.token_endpoint, issuerHost),
  };
}

/**
 * Keycloak's standard addresses, for when the discovery document cannot be
 * read: Cloudflare answers `.well-known` on id.parasut.com with 403 to
 * servers (seen from Vercel on 24 Nov 2026), while the two endpoints are
 * open. Only for an https issuer shaped like a Keycloak realm; null for
 * anything else, and the discovery error is shown as it is.
 */
export function keycloakEndpoints(issuer: string): ParasutEndpoints | null {
  let u: URL;
  try {
    u = new URL(issuer);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    return null;
  if (!/^\/realms\/[^/]+\/?$/.test(u.pathname)) return null;
  const base = `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  return {
    issuer: base,
    authorizeUrl: `${base}/protocol/openid-connect/auth`,
    tokenUrl: `${base}/protocol/openid-connect/token`,
  };
}

/** Paraşüt's consent screen: Authorization Code + PKCE (S256). */
export function authorizeRequestUrl(x: {
  authorizeUrl: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  challenge: string;
}): string {
  const url = new URL(x.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", x.clientId);
  url.searchParams.set("redirect_uri", x.redirectUri);
  url.searchParams.set("scope", x.scope);
  url.searchParams.set("state", x.state);
  url.searchParams.set("code_challenge", x.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

// ─── Settings from the environment ─────────────────────────────────────────

type Env = Record<string, string | undefined>;

/**
 * The optional variables, the same names and defaults as the panel's:
 * PARASUT_ISSUER, PARASUT_AUTHORIZE_URL, PARASUT_TOKEN_URL, PARASUT_SCOPE,
 * PARASUT_REDIRECT_URI. None is required.
 */
export interface OidcSettings {
  issuer: string;
  /** Null: read from the discovery document (or Keycloak's standard). */
  authorizeUrl: string | null;
  tokenUrl: string | null;
  scope: string;
  /** Must equal DevHub's "Redirect URL" letter for letter. */
  redirectUri: string;
  /**
   * Optional variables that are set but are not https addresses (names
   * only). They are ignored: a running session keeps refreshing with the
   * defaults, and only a new connection refuses to start until it is fixed.
   */
  invalid: string[];
}

function readHttps(
  env: Env,
  name: string,
): { value: string | null; invalid: boolean } {
  const raw = String(env[name] ?? "").trim();
  if (!raw) return { value: null, invalid: false };
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password) {
      return { value: null, invalid: true };
    }
    return { value: u.toString().replace(/\/+$/, ""), invalid: false };
  } catch {
    return { value: null, invalid: true };
  }
}

/** `siteUrl` is the site's own address (NEXT_PUBLIC_SITE_URL), no slash at the end. */
export function oidcSettings(env: Env, siteUrl: string): OidcSettings {
  const invalid: string[] = [];
  const https = (name: string): string | null => {
    const r = readHttps(env, name);
    if (r.invalid) invalid.push(name);
    return r.value;
  };
  const issuer = https("PARASUT_ISSUER") ?? DEFAULT_PARASUT_ISSUER;
  const authorizeUrl = https("PARASUT_AUTHORIZE_URL");
  const tokenUrl = https("PARASUT_TOKEN_URL");
  const redirectUri =
    https("PARASUT_REDIRECT_URI") ??
    `${siteUrl.replace(/\/+$/, "")}${PARASUT_CALLBACK_PATH}`;
  return {
    issuer,
    authorizeUrl,
    tokenUrl,
    scope: String(env.PARASUT_SCOPE ?? "").trim() || DEFAULT_PARASUT_SCOPE,
    redirectUri,
    invalid,
  };
}

/** A sentence naming the mistyped variables, or null when none is. */
export function oidcSettingsProblem(
  settings: Pick<OidcSettings, "invalid">,
  only?: readonly string[],
): string | null {
  const bad = only
    ? settings.invalid.filter((name) => only.includes(name))
    : settings.invalid;
  return bad.length > 0
    ? `${bad.join(", ")} https ile başlayan bir adres değil. Vercel'de düzelt ya da boş bırak, sonra yeniden yayına al.`
    : null;
}

/**
 * What DevHub's "Redirect URL" box takes: it prints `https://` itself, so
 * the copy button hands over the rest.
 */
export function devhubRedirectValue(redirectUri: string): string {
  return redirectUri.replace(/^https:\/\//i, "");
}

// ─── The stored session ────────────────────────────────────────────────────

/** A branch's session as it is sealed into parasut_connections.session. */
export interface StoredSession {
  access: string;
  refresh: string;
  /** epoch ms */
  expiresAt: number;
  /** A session taken for another client or identity server is not this one's. */
  clientId: string;
  issuer: string;
}

export interface TokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
}

/**
 * The token endpoint's answer as a session. `keepRefresh` is the refresh
 * token just used: kept when the answer carries no new one (a server that
 * does not rotate). Null when there is no access token or no refresh token
 * at all.
 */
export function sessionFrom(
  json: TokenResponse,
  owner: Pick<StoredSession, "clientId" | "issuer">,
  now: number,
  keepRefresh = "",
): StoredSession | null {
  const access = typeof json.access_token === "string" ? json.access_token : "";
  const refresh =
    typeof json.refresh_token === "string" && json.refresh_token
      ? json.refresh_token
      : keepRefresh;
  if (!access || !refresh) return null;
  const seconds = Number(json.expires_in);
  return {
    access,
    refresh,
    expiresAt:
      now + (Number.isFinite(seconds) && seconds > 0 ? seconds : 300) * 1000,
    ...owner,
  };
}

export function parseSession(plain: string | null): StoredSession | null {
  if (!plain) return null;
  try {
    const s = JSON.parse(plain) as Partial<StoredSession>;
    return typeof s.access === "string" &&
      typeof s.refresh === "string" &&
      s.refresh !== "" &&
      typeof s.expiresAt === "number" &&
      typeof s.clientId === "string" &&
      typeof s.issuer === "string"
      ? (s as StoredSession)
      : null;
  } catch {
    return null;
  }
}

/** Whether the access token can still be used without a refresh. */
export function sessionFresh(
  session: Pick<StoredSession, "expiresAt"> | null,
  now: number,
): boolean {
  return Boolean(session && session.expiresAt - now > ACCESS_MARGIN_MS);
}

/** The token endpoint's `error` code out of a refused answer, '' when none. */
export function tokenErrorCode(body: string): string {
  try {
    const code = (JSON.parse(body) as { error?: unknown }).error;
    return typeof code === "string" ? code.slice(0, 60) : "";
  } catch {
    return "";
  }
}

/** Days since the last refresh; null when it was never refreshed. */
export function refreshAgeDays(refreshedAt: string, now: number): number | null {
  const at = Date.parse(refreshedAt);
  return Number.isFinite(at) ? Math.max(0, (now - at) / DAY_MS) : null;
}

/** Whole days until the password login closes (0 on the day; negative after). */
export function daysUntilPasswordGrantEnds(today: string): number {
  const end = Date.parse(`${PASSWORD_GRANT_ENDS}T00:00:00Z`);
  const day = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(day) ? Math.round((end - day) / DAY_MS) : 0;
}

// ─── The form ──────────────────────────────────────────────────────────────

/** One pasted value: no blanks inside; may be empty. */
const pasted = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} çok uzun.`)
    .refine(
      (v) => !/\s/.test(v),
      `${label} boşluk içeremez; DevHub'daki değeri olduğu gibi yapıştır.`,
    );

/**
 * "Paraşüt bağlantısı" › a branch's three values. An empty Client Secret
 * means "keep the one on file" (it is never shown again once saved).
 */
export const connectionSettingsInput = z.object({
  branch: z.string().trim().min(1, "Şube seçilmedi."),
  clientId: pasted("Client ID", 200),
  clientSecret: pasted("Client Secret", 500),
  companyId: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || /^\d{1,12}$/.test(v),
      "Firma numarası yalnız rakamdan oluşur (Paraşüt adresindeki sayı).",
    ),
});
export type ConnectionSettingsInput = z.output<typeof connectionSettingsInput>;

/** What is on file for a branch, as the plan below needs it. */
export interface SettingsOnFile {
  clientId: string;
  /** A secret is stored and can be opened. */
  hasSecret: boolean;
  companyId: string;
  connected: boolean;
}

export type SettingsPlan =
  | {
      ok: true;
      /** Nothing typed and nothing kept: the branch's row goes. */
      remove: boolean;
      clientId: string;
      /** '' keeps the secret on file. */
      clientSecret: string;
      companyId: string;
      /** The client changed: the session on file is the old client's. */
      forgetSession: boolean;
      changed: Array<"clientId" | "clientSecret" | "companyId">;
    }
  | { ok: false; error: string; field: "clientId" | "clientSecret" | "companyId" };

/**
 * What saving the form does. All three empty removes the branch's own
 * settings (it then uses the home branch's account). Otherwise all three are
 * needed; a new Client ID needs its own secret, because the one on file is
 * the old client's.
 */
export function planConnectionSettings(
  before: SettingsOnFile | null,
  input: Pick<ConnectionSettingsInput, "clientId" | "clientSecret" | "companyId">,
): SettingsPlan {
  const { clientId, clientSecret, companyId } = input;
  if (!clientId && !companyId && !clientSecret) {
    return {
      ok: true,
      remove: true,
      clientId: "",
      clientSecret: "",
      companyId: "",
      forgetSession: true,
      changed: before
        ? (["clientId", "clientSecret", "companyId"] as const).filter((k) =>
            k === "clientSecret" ? before.hasSecret : Boolean(before[k]),
          )
        : [],
    };
  }
  if (!clientId) {
    return {
      ok: false,
      field: "clientId",
      error: "Client ID boş olamaz (DevHub'daki uygulamanın client_id'si).",
    };
  }
  if (!companyId) {
    return {
      ok: false,
      field: "companyId",
      error:
        "Firma numarası boş olamaz (Paraşüt'e girince adres çubuğundaki sayı).",
    };
  }
  const clientChanged = clientId !== (before?.clientId ?? "");
  if (!clientSecret && (clientChanged || !before?.hasSecret)) {
    return {
      ok: false,
      field: "clientSecret",
      error: clientChanged && before?.hasSecret
        ? "Client ID değişince o uygulamanın Client Secret'ını da gir; kayıtlı olan önceki uygulamanın."
        : "Client Secret boş olamaz (DevHub'daki uygulamanın client_secret'ı).",
    };
  }
  const changed: Array<"clientId" | "clientSecret" | "companyId"> = [];
  if (clientChanged) changed.push("clientId");
  if (clientSecret) changed.push("clientSecret");
  if (companyId !== (before?.companyId ?? "")) changed.push("companyId");
  return {
    ok: true,
    remove: false,
    clientId,
    clientSecret,
    companyId,
    forgetSession: clientChanged || Boolean(clientSecret),
    changed,
  };
}
