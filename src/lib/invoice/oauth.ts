import "server-only";

import { branchLabel, HOME_BRANCH, siteBranches } from "@/lib/panel/branches";

import {
  accessLabel,
  chooseAccess,
  type AccessChoice,
  type ConnectionState,
  type LegacyState,
} from "./access-core";
import { earsivConfigStatus, PARASUT_ENV, parasutReadConfig } from "./config";
import { istanbulDay, maskText } from "./invoice-core";
import { oauthBoxReady, openOAuth, sealOAuth } from "./oauth-box";
import {
  authorizeRequestUrl,
  challengeOf,
  CONNECT_TTL_MS,
  createState,
  createVerifier,
  daysUntilPasswordGrantEnds,
  devhubRedirectValue,
  KEEPALIVE_MIN_AGE_MS,
  keycloakEndpoints,
  oidcSettings,
  oidcSettingsProblem,
  parseSession,
  planConnectionSettings,
  readDiscovery,
  REFRESH_WARN_DAYS,
  refreshAgeDays,
  sameToken,
  sessionFresh,
  sessionFrom,
  stateHash,
  tokenErrorCode,
  type ConnectionSettingsInput,
  type OidcSettings,
  type ParasutEndpoints,
  type StoredSession,
  type TokenResponse,
} from "./oauth-core";
import type { ConnectionRow, OAuthStore } from "./oauth-store";
import {
  ParasutAuthError,
  ParasutError,
  ParasutNotConnectedError,
  ParasutRevokedError,
  type AccessTokenSource,
} from "./parasut-client";

/**
 * A branch's Paraşüt account, connected with OAuth 2.0 Authorization Code +
 * PKCE against id.parasut.com (docs/EARSIV.md §1). The köşk's panel made
 * the same move on 24 Nov 2026 (RiosenBeq/lafmaliyet
 * src/server/parasut/connect.ts, client.ts); this is that pattern on the
 * site's own data layer, one row per branch.
 *
 * - The site is a server: the permission is given once, in a browser. An
 *   admin presses "Paraşüt hesabını bağla", goes through Paraşüt's own
 *   sign-in and consent, and the code that comes back is changed for a
 *   refresh token here. The site never sees the Paraşüt password.
 * - A connection being made is found only by the SHA-256 of its `state`,
 *   is used once (deleted as it is read) and is good for 10 minutes. The
 *   PKCE verifier and the admin who started it are in its sealed value; the
 *   return is finished only in that admin's session.
 * - The session (access and refresh token) is sealed in the branch's row.
 *   A refresh runs once at a time: one flight per branch inside a process,
 *   and the row locked (SELECT … FOR UPDATE) across processes, because the
 *   refresh token is single-use. Whoever waited reads what the first one
 *   stored instead of spending the same token.
 * - `invalid_grant` (the permission was stopped, the secret renewed, 30
 *   days without a refresh) deletes the session and the panel says
 *   "yeniden bağla". Any other failure (the network, a 5xx) leaves it be.
 * - Nothing here logs, returns or puts in an address a token, a secret or
 *   an authorisation code. The one thing in an address is `state`.
 * - One branch's row is one lock: connecting, refreshing or losing one
 *   branch never touches another.
 */

export interface OAuthDeps {
  store: OAuthStore;
  env: Record<string, string | undefined>;
  /** The site's own address (NEXT_PUBLIC_SITE_URL), no slash at the end. */
  siteUrl: string;
  fetch?: typeof fetch;
  /** epoch ms */
  now?: () => number;
}

/** A refusal a person reads on the panel: nothing was changed. */
export class ParasutConnectError extends Error {}

const DISCOVERY_TTL_MS = 6 * 60 * 60_000;
const DISCOVERY_TIMEOUT_MS = 10_000;
const DISCOVERY_MAX_BYTES = 64 * 1024;
const TOKEN_TIMEOUT_MS = 15_000;

const nowOf = (deps: Pick<OAuthDeps, "now">) => (deps.now ?? Date.now)();
const fetchOf = (deps: Pick<OAuthDeps, "fetch">): typeof fetch =>
  deps.fetch ?? ((...a) => fetch(...a));

function timedOut(err: unknown): boolean {
  const name = (err as Error | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

// ─── Endpoints ─────────────────────────────────────────────────────────────

let discovered: { at: number; key: string; value: ParasutEndpoints } | null =
  null;

async function discover(
  issuer: string,
  deps: Pick<OAuthDeps, "fetch">,
): Promise<ParasutEndpoints> {
  const url = `${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`;
  let res: Response;
  try {
    res = await fetchOf(deps)(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
    });
  } catch (err) {
    throw new Error(
      timedOut(err)
        ? `Paraşüt kimlik sunucusu ${DISCOVERY_TIMEOUT_MS / 1000} saniyede yanıt vermedi.`
        : "Paraşüt kimlik sunucusuna ulaşılamadı.",
    );
  }
  if (!res.ok) {
    throw new Error(`Paraşüt keşif belgesi okunamadı (HTTP ${res.status}).`);
  }
  const text = (await res.text()).slice(0, DISCOVERY_MAX_BYTES);
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error("Paraşüt keşif belgesi JSON değil.");
  }
  return readDiscovery(doc, issuer);
}

/**
 * The authorisation and token addresses. Both given by hand
 * (PARASUT_AUTHORIZE_URL, PARASUT_TOKEN_URL): used as they are. Otherwise
 * the discovery document, kept for six hours; when it cannot be read,
 * Keycloak's standard addresses under the issuer.
 */
export async function parasutEndpoints(
  settings: OidcSettings,
  deps: Pick<OAuthDeps, "fetch" | "now">,
): Promise<ParasutEndpoints> {
  if (settings.authorizeUrl && settings.tokenUrl) {
    return {
      issuer: settings.issuer,
      authorizeUrl: settings.authorizeUrl,
      tokenUrl: settings.tokenUrl,
    };
  }
  const key = `${settings.issuer}|${settings.authorizeUrl ?? ""}|${settings.tokenUrl ?? ""}`;
  const now = nowOf(deps);
  if (
    discovered &&
    discovered.key === key &&
    now - discovered.at < DISCOVERY_TTL_MS
  ) {
    return discovered.value;
  }
  let found: ParasutEndpoints;
  try {
    found = await discover(settings.issuer, deps);
  } catch (err) {
    const standard = keycloakEndpoints(settings.issuer);
    if (!standard) throw err;
    found = standard;
  }
  const value: ParasutEndpoints = {
    ...found,
    authorizeUrl: settings.authorizeUrl ?? found.authorizeUrl,
    tokenUrl: settings.tokenUrl ?? found.tokenUrl,
  };
  discovered = { at: now, key, value };
  return value;
}

/** Makes the next call read the discovery document again (tests). */
export function forgetDiscovery(): void {
  discovered = null;
}

// ─── The token endpoint ────────────────────────────────────────────────────

interface ClientOnFile {
  clientId: string;
  clientSecret: string;
  companyId: string;
}

/**
 * One POST to the token endpoint. The client is confidential ("Bir
 * sunucudan" in DevHub), so its secret goes in the body.
 *
 * - `invalid_grant`: ParasutRevokedError (the caller deletes the session).
 * - Any other 400 / 401: ParasutAuthError (wrong client or secret). Not
 *   retried, the session is kept.
 * - The network, a timeout, a 429 or a 5xx: a plain ParasutError. Nothing
 *   is known about the token; it is kept.
 */
async function postToken(
  client: Pick<ClientOnFile, "clientId" | "clientSecret">,
  settings: OidcSettings,
  params: Record<string, string>,
  deps: Pick<OAuthDeps, "fetch" | "now">,
): Promise<TokenResponse> {
  const label =
    params.grant_type === "refresh_token" ? "oturum yenileme" : "yetki kodu";
  // A mistyped address is never posted a secret.
  const problem = oidcSettingsProblem(settings, [
    "PARASUT_ISSUER",
    "PARASUT_TOKEN_URL",
  ]);
  if (problem) throw new ParasutAuthError(problem, 0);
  let tokenUrl: string;
  try {
    tokenUrl = (await parasutEndpoints(settings, deps)).tokenUrl;
  } catch (err) {
    throw new ParasutError(
      err instanceof Error ? err.message : "Paraşüt keşif belgesi okunamadı.",
      0,
    );
  }
  let res: Response;
  try {
    res = await fetchOf(deps)(tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: client.clientId,
        client_secret: client.clientSecret,
        ...params,
      }).toString(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch (err) {
    throw new ParasutError(
      timedOut(err)
        ? `Paraşüt kimlik sunucusu ${TOKEN_TIMEOUT_MS / 1000} saniye içinde yanıt vermedi (${label}).`
        : `Paraşüt kimlik sunucusuna bağlanılamadı (${label}).`,
      0,
    );
  }
  const body = await res.text();
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      const code = tokenErrorCode(body);
      if (code === "invalid_grant") {
        throw new ParasutRevokedError(
          "Paraşüt erişimi sona ermiş (invalid_grant).",
          res.status,
        );
      }
      throw new ParasutAuthError(
        `Paraşüt bağlantıyı reddetti (${code || `HTTP ${res.status}`}): Client ID ve Client Secret DevHub'dakiyle aynı mı?`,
        res.status,
      );
    }
    throw new ParasutError(
      res.status === 429
        ? "Paraşüt kimlik sunucusu istek sınırına takıldı; biraz sonra yeniden denenecek."
        : `Paraşüt kimlik sunucusu şu an yanıt vermiyor (HTTP ${res.status}); biraz sonra yeniden denenecek.`,
      res.status,
    );
  }
  try {
    return JSON.parse(body) as TokenResponse;
  } catch {
    throw new ParasutError("Paraşüt'ün belirteç yanıtı okunamadı.", res.status);
  }
}

// ─── A branch's row, opened ────────────────────────────────────────────────

type Env = OAuthDeps["env"];

/** The client on file; null when a value is missing or the secret does not open. */
function clientOf(row: ConnectionRow | null, env: Env): ClientOnFile | null {
  if (!row || !row.clientId || !row.companyId || !row.clientSecret) return null;
  const clientSecret = openOAuth(
    "client-secret",
    row.branch,
    row.clientSecret,
    env,
  );
  return clientSecret
    ? { clientId: row.clientId, clientSecret, companyId: row.companyId }
    : null;
}

/** The session on file, when it opens and is this client's and this issuer's. */
function sessionOf(
  row: ConnectionRow | null,
  issuer: string,
  env: Env,
): StoredSession | null {
  if (!row || !row.session) return null;
  const session = parseSession(
    openOAuth("session", row.branch, row.session, env),
  );
  return session &&
    session.clientId === row.clientId &&
    session.issuer === issuer
    ? session
    : null;
}

const DISCONNECTED = {
  session: "",
  connectedAt: "",
  connectedBy: "",
  refreshedAt: "",
} as const;

function revokedText(branch: string): string {
  return `${branchLabel(branch)} şubesinin Paraşüt erişimi sona ermiş (izin Paraşüt'te durdurulmuş, Client Secret yenilenmiş ya da 30 gün yenilenmemiş). Faturalar › Paraşüt bağlantısı'ndan yeniden bağla.`;
}

function notConnectedText(branch: string): string {
  return `${branchLabel(branch)} şubesinin Paraşüt hesabı bağlı değil. Faturalar › Paraşüt bağlantısı'ndan hesabı bağla.`;
}

// ─── The access token ──────────────────────────────────────────────────────

/** One refresh per branch at a time inside this process, per store. */
const flights = new WeakMap<OAuthStore, Map<string, Promise<StoredSession>>>();

/**
 * A connected branch's access token, for ParasutClient (`deps.auth`). Reads
 * the session once, hands its access token out while it is good, refreshes
 * it when it is about to end or when Paraşüt refused it (`force`).
 */
export class OAuthTokenSource implements AccessTokenSource {
  private session: StoredSession | null = null;

  constructor(
    private readonly branch: string,
    private readonly deps: OAuthDeps,
  ) {}

  private async load(): Promise<StoredSession | null> {
    const row = await this.deps.store.connection(this.branch);
    if (!clientOf(row, this.deps.env)) return null;
    const { issuer } = oidcSettings(this.deps.env, this.deps.siteUrl);
    return sessionOf(row, issuer, this.deps.env);
  }

  async accessToken(force = false): Promise<string> {
    if (!force) {
      this.session ??= await this.load();
      if (sessionFresh(this.session, nowOf(this.deps))) {
        return this.session!.access;
      }
    }
    this.session = await this.refreshOnce(this.session?.access ?? null);
    return this.session.access;
  }

  /**
   * Refreshes now, whatever is left of the access token: the daily
   * keep-alive, so the 30 days never run out on a quiet month.
   */
  async refreshNow(): Promise<void> {
    this.session = await this.load();
    if (!this.session) {
      throw new ParasutNotConnectedError(notConnectedText(this.branch));
    }
    this.session = await this.refreshOnce(this.session.access);
  }

  private refreshOnce(stale: string | null): Promise<StoredSession> {
    let byBranch = flights.get(this.deps.store);
    if (!byBranch) {
      byBranch = new Map();
      flights.set(this.deps.store, byBranch);
    }
    const running = byBranch.get(this.branch);
    if (running) return running;
    const map = byBranch;
    const flight = this.refresh(stale).finally(() => {
      if (map.get(this.branch) === flight) map.delete(this.branch);
    });
    map.set(this.branch, flight);
    return flight;
  }

  private async refresh(stale: string | null): Promise<StoredSession> {
    const { store, env, siteUrl } = this.deps;
    const settings = oidcSettings(env, siteUrl);
    const branch = this.branch;
    let outcome:
      | { kind: "ok"; session: StoredSession }
      | { kind: "none" }
      | { kind: "revoked" };
    try {
      outcome = await store.withLockedConnection(
        branch,
        async (row, update) => {
          const client = clientOf(row, env);
          const current = client ? sessionOf(row, settings.issuer, env) : null;
          if (!client || !current) return { kind: "none" as const };
          // Someone refreshed while this one waited for the row: theirs.
          if (
            current.access !== stale &&
            sessionFresh(current, nowOf(this.deps))
          ) {
            return { kind: "ok" as const, session: current };
          }
          try {
            const json = await postToken(
              client,
              settings,
              { grant_type: "refresh_token", refresh_token: current.refresh },
              this.deps,
            );
            const now = nowOf(this.deps);
            const next = sessionFrom(
              json,
              { clientId: client.clientId, issuer: settings.issuer },
              now,
              current.refresh,
            );
            if (!next) {
              throw new ParasutError(
                "Paraşüt'ün belirteç yanıtı okunamadı.",
                0,
              );
            }
            // At once, under the lock: the refresh token just spent is gone
            // at Paraşüt.
            await update({
              session: sealOAuth("session", branch, JSON.stringify(next), env),
              refreshedAt: new Date(now).toISOString(),
              lastError: "",
              lastErrorAt: "",
            });
            return { kind: "ok" as const, session: next };
          } catch (err) {
            if (err instanceof ParasutRevokedError) {
              // Kept by returning: a throw here would take the delete back.
              await update({
                ...DISCONNECTED,
                lastError: revokedText(branch),
                lastErrorAt: new Date(nowOf(this.deps)).toISOString(),
              });
              return { kind: "revoked" as const };
            }
            throw err;
          }
        },
      );
    } catch (err) {
      // The session is as it was. What went wrong is noted for the panel
      // (never a token; the texts are this file's own).
      if (err instanceof ParasutError) {
        await store
          .patchConnection(branch, {
            lastError: maskText(err.message).slice(0, 300),
            lastErrorAt: new Date(nowOf(this.deps)).toISOString(),
          })
          .catch(() => undefined);
      }
      throw err;
    }
    if (outcome.kind === "ok") return outcome.session;
    throw new ParasutNotConnectedError(
      outcome.kind === "revoked"
        ? revokedText(branch)
        : notConnectedText(branch),
    );
  }
}

// ─── Connecting ────────────────────────────────────────────────────────────

/** What a connection being made keeps, sealed, until Paraşüt sends the admin back. */
interface Pending {
  state: string;
  verifier: string;
  /** As sent to Paraşüt: the code is changed with the very same address. */
  redirectUri: string;
  branch: string;
  /** The client the consent was asked for. */
  clientId: string;
  /** The admin who started it; the return is finished in their session only. */
  by: string;
  /** epoch ms */
  at: number;
}

function parsePending(plain: string | null): Pending | null {
  if (!plain) return null;
  try {
    const p = JSON.parse(plain) as Partial<Pending>;
    return typeof p.state === "string" &&
      typeof p.verifier === "string" &&
      typeof p.redirectUri === "string" &&
      typeof p.branch === "string" &&
      typeof p.clientId === "string" &&
      typeof p.by === "string" &&
      typeof p.at === "number"
      ? (p as Pending)
      : null;
  } catch {
    return null;
  }
}

function knownBranch(env: Env, branch: string): boolean {
  return siteBranches(env).includes(branch);
}

/**
 * Starts a connection: makes the PKCE verifier and the state, keeps them
 * (sealed, under the state's hash) with the branch and the admin, and
 * answers Paraşüt's consent address. The caller has checked the admin's
 * session, role and the request's origin (baglan/route.ts). A branch's
 * earlier request is replaced; another branch's is left alone.
 */
export async function startParasutConnect(
  branch: string,
  by: string,
  deps: OAuthDeps,
): Promise<string> {
  const { store, env, siteUrl } = deps;
  if (!knownBranch(env, branch)) {
    throw new ParasutConnectError(
      "Şube tanınmıyor; sayfayı yenileyip tekrar dene.",
    );
  }
  if (!oauthBoxReady(env)) {
    throw new ParasutConnectError(
      "ADMIN_SESSION_SECRET en az 32 karakter olmalı; Paraşüt bağlantısı onsuz saklanamaz.",
    );
  }
  const row = await store.connection(branch);
  const client = clientOf(row, env);
  if (!client) {
    throw new ParasutConnectError(
      row?.clientSecret && row.clientId && row.companyId
        ? "Kayıtlı Client Secret okunamıyor (ADMIN_SESSION_SECRET değişmiş). Client Secret'ı yeniden girip kaydet, sonra bağla."
        : "Önce Client ID, Client Secret ve firma numarasını girip kaydet.",
    );
  }
  const settings = oidcSettings(env, siteUrl);
  const problem = oidcSettingsProblem(settings);
  if (problem) throw new ParasutConnectError(problem);
  let authorizeUrl: string;
  try {
    authorizeUrl = (await parasutEndpoints(settings, deps)).authorizeUrl;
  } catch (err) {
    throw new ParasutConnectError(
      err instanceof Error ? err.message : "Paraşüt keşif belgesi okunamadı.",
    );
  }
  const verifier = createVerifier();
  const state = createState();
  const now = nowOf(deps);
  const hash = stateHash(state);
  const pending: Pending = {
    state,
    verifier,
    redirectUri: settings.redirectUri,
    branch,
    clientId: client.clientId,
    by,
    at: now,
  };
  const nowIso = new Date(now).toISOString();
  // Requests nobody came back for, and this branch's earlier one.
  await store.dropExpiredRequests(nowIso);
  await store.dropRequests(branch);
  await store.putRequest({
    stateHash: hash,
    branch,
    sealed: sealOAuth("connect-request", hash, JSON.stringify(pending), env),
    createdAt: nowIso,
    expiresAt: new Date(now + CONNECT_TTL_MS).toISOString(),
  });
  return authorizeRequestUrl({
    authorizeUrl,
    clientId: client.clientId,
    redirectUri: settings.redirectUri,
    scope: settings.scope,
    state,
    challenge: challengeOf(verifier),
  });
}

/**
 * Finishes a connection: the request is found only by the state that came
 * back and is deleted as it is read. A state nobody stored, a stale one, a
 * second use, another admin's session, settings changed meanwhile: the code
 * is not used. Then the code is changed for the tokens and the session is
 * written to the branch the request was started for.
 */
export async function finishParasutConnect(
  input: { code: string | null; state: string | null },
  session: { email: string },
  deps: OAuthDeps,
): Promise<{ branch: string; companyId: string }> {
  const { store, env, siteUrl } = deps;
  if (!input.state) {
    throw new ParasutConnectError(
      "Bağlanma isteği doğrulanamadı (state yok). Yeniden dene.",
    );
  }
  const hash = stateHash(input.state);
  const stored = await store.takeRequest(hash);
  const now = nowOf(deps);
  const pending = stored
    ? parsePending(openOAuth("connect-request", hash, stored.sealed, env))
    : null;
  if (
    !stored ||
    !pending ||
    !(Date.parse(stored.expiresAt) > now) ||
    now - pending.at > CONNECT_TTL_MS
  ) {
    throw new ParasutConnectError(
      "Bağlanma isteği bulunamadı ya da süresi doldu (10 dakika). Yeniden dene.",
    );
  }
  // The row is named by the state's hash; the sealed value carries the
  // state itself and the branch (a row moved under another key is refused).
  if (
    !sameToken(input.state, pending.state) ||
    pending.branch !== stored.branch
  ) {
    throw new ParasutConnectError(
      "Bağlanma isteği doğrulanamadı (state eşleşmedi). Yeniden dene.",
    );
  }
  if (pending.by !== session.email) {
    throw new ParasutConnectError(
      "Bağlanma isteği başka bir oturumda başlatılmış. Faturalar › Paraşüt bağlantısı'ndan yeniden dene.",
    );
  }
  if (!input.code) {
    throw new ParasutConnectError("Paraşüt bir yetki kodu döndürmedi.");
  }
  const branch = pending.branch;
  if (!knownBranch(env, branch)) {
    throw new ParasutConnectError("Şube artık tanınmıyor. Yeniden dene.");
  }
  const settings = oidcSettings(env, siteUrl);
  const client = clientOf(await store.connection(branch), env);
  if (!client || client.clientId !== pending.clientId) {
    throw new ParasutConnectError(
      "Bu arada şubenin Paraşüt ayarları değişti; bağlantı yazılmadı. Yeniden bağla.",
    );
  }
  let json: TokenResponse;
  try {
    json = await postToken(
      client,
      settings,
      {
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: pending.redirectUri,
        code_verifier: pending.verifier,
      },
      deps,
    );
  } catch (err) {
    if (err instanceof ParasutRevokedError) {
      throw new ParasutConnectError(
        "Paraşüt yetki kodunu kabul etmedi (süresi dolmuş ya da kullanılmış). Yeniden bağla.",
      );
    }
    throw err instanceof ParasutError
      ? new ParasutConnectError(maskText(err.message))
      : err;
  }
  const at = nowOf(deps);
  const next = sessionFrom(
    json,
    { clientId: client.clientId, issuer: settings.issuer },
    at,
  );
  if (!next) {
    throw new ParasutConnectError(
      "Paraşüt yenileme belirteci vermedi; site faturaları kendiliğinden kesemez. DevHub'daki uygulamanın çevrimdışı erişime (offline_access) izin verdiğini kontrol et.",
    );
  }
  // Under the row's lock: a refresh of the old session still on its way
  // finishes first and this lands on top of it.
  const written = await store.withLockedConnection(
    branch,
    async (row, update) => {
      if (!row || row.clientId !== client.clientId) return false;
      const iso = new Date(at).toISOString();
      await update({
        session: sealOAuth("session", branch, JSON.stringify(next), env),
        connectedAt: iso,
        connectedBy: pending.by,
        refreshedAt: iso,
        lastError: "",
        lastErrorAt: "",
      });
      return true;
    },
  );
  if (!written) {
    throw new ParasutConnectError(
      "Bu arada şubenin Paraşüt ayarları değişti; bağlantı yazılmadı. Yeniden bağla.",
    );
  }
  return { branch, companyId: client.companyId };
}

// ─── Settings ──────────────────────────────────────────────────────────────

export type SaveSettingsResult =
  | {
      ok: true;
      removed: boolean;
      /** The session on file was the old client's and is gone. */
      disconnected: boolean;
      changed: string[];
    }
  | { ok: false; error: string; field?: string };

/** Saves a branch's Client ID, Client Secret and company number. */
export async function saveConnectionSettings(
  input: ConnectionSettingsInput,
  by: string,
  deps: OAuthDeps,
): Promise<SaveSettingsResult> {
  const { store, env, siteUrl } = deps;
  const branch = input.branch;
  if (!knownBranch(env, branch)) {
    return { ok: false, error: "Şube tanınmıyor; sayfayı yenileyip tekrar dene." };
  }
  if (!oauthBoxReady(env)) {
    return {
      ok: false,
      error:
        "ADMIN_SESSION_SECRET en az 32 karakter olmalı; Client Secret onsuz saklanamaz.",
    };
  }
  const row = await store.connection(branch);
  const onFile = row?.clientSecret
    ? openOAuth("client-secret", branch, row.clientSecret, env)
    : null;
  // The same secret typed again changes nothing: the session stays.
  const typed =
    input.clientSecret && onFile && sameToken(input.clientSecret, onFile)
      ? ""
      : input.clientSecret;
  const { issuer } = oidcSettings(env, siteUrl);
  const connected = Boolean(sessionOf(row, issuer, env));
  const plan = planConnectionSettings(
    row
      ? {
          clientId: row.clientId,
          hasSecret: onFile !== null,
          companyId: row.companyId,
          connected,
        }
      : null,
    { clientId: input.clientId, clientSecret: typed, companyId: input.companyId },
  );
  if (!plan.ok) return plan;
  if (plan.remove) {
    if (row) {
      await store.deleteConnection(branch);
      await store.dropRequests(branch);
    }
    return {
      ok: true,
      removed: true,
      disconnected: connected,
      changed: plan.changed,
    };
  }
  await store.saveConnection(branch, {
    clientId: plan.clientId,
    companyId: plan.companyId,
    updatedBy: by,
    ...(plan.clientSecret
      ? {
          clientSecret: sealOAuth(
            "client-secret",
            branch,
            plan.clientSecret,
            env,
          ),
        }
      : {}),
    ...(plan.forgetSession
      ? { ...DISCONNECTED, lastError: "", lastErrorAt: "" }
      : {}),
  });
  if (plan.forgetSession) await store.dropRequests(branch);
  return {
    ok: true,
    removed: false,
    disconnected: plan.forgetSession && connected,
    changed: plan.changed,
  };
}

/**
 * "Bağlantıyı kes": the session on file goes; the settings stay. Paraşüt's
 * own permission is stopped in Paraşüt (Profilim › Uygulama Entegrasyonları).
 */
export async function disconnectParasut(
  branch: string,
  deps: OAuthDeps,
): Promise<void> {
  await deps.store.patchConnection(branch, {
    ...DISCONNECTED,
    lastError: "",
    lastErrorAt: "",
  });
  await deps.store.dropRequests(branch);
}

// ─── What is connected ─────────────────────────────────────────────────────

/** Every row as the choice of an account needs it (access-core.ts). */
export function connectionStates(
  rows: readonly ConnectionRow[],
  env: Env,
  siteUrl: string,
): ConnectionState[] {
  const { issuer } = oidcSettings(env, siteUrl);
  return rows.map((row) => ({
    branch: row.branch,
    configured: Boolean(row.clientId && row.companyId),
    companyId: row.companyId,
    connected:
      clientOf(row, env) !== null && sessionOf(row, issuer, env) !== null,
  }));
}

/** The password login from the environment, as the choice needs it. */
export function legacyState(env: Env): LegacyState {
  const cfg = parasutReadConfig(env);
  return {
    available: cfg !== null,
    companyId: cfg?.companyId ?? String(env.PARASUT_COMPANY_ID ?? "").trim(),
  };
}

/** The password login's variables that are not set (names only). */
export function legacyMissing(env: Env): string[] {
  return PARASUT_ENV.filter((name) => !String(env[name] ?? "").trim());
}

/** One branch on the panel's card. Carries no secret and no token. */
export interface BranchConnectionView {
  branch: string;
  label: string;
  home: boolean;
  clientId: string;
  hasSecret: boolean;
  /** A secret is on file but does not open: ADMIN_SESSION_SECRET changed. */
  secretUnreadable: boolean;
  companyId: string;
  connected: boolean;
  connectedAt: string;
  connectedBy: string;
  refreshedAt: string;
  /** Nothing refreshed it for 23 days: the 30 are running out. */
  stale: boolean;
  lastError: string;
  lastErrorAt: string;
  /** What an invoice of this branch would be cut with now. */
  using: AccessChoice;
  usingLabel: string;
  /** Other branches with the same Client ID / the same company. */
  sharesClientWith: string[];
  sharesCompanyWith: string[];
}

export interface ConnectionsView {
  /** False: ADMIN_SESSION_SECRET is too short, nothing can be stored. */
  ready: boolean;
  /** What DevHub's "Redirect URL" must be. */
  redirectUri: string;
  /** The same without `https://`, as DevHub's box takes it. */
  redirectCopy: string;
  /** A mistyped optional variable, or null. */
  settingsProblem: string | null;
  branches: BranchConnectionView[];
  legacy: { available: boolean; missing: string[] };
  /** Whole days until the password login closes; negative after. */
  daysLeft: number;
}

/** Everything the "Paraşüt bağlantısı" card shows. */
export async function connectionsView(
  deps: OAuthDeps,
): Promise<ConnectionsView> {
  const { store, env, siteUrl } = deps;
  const settings = oidcSettings(env, siteUrl);
  const rows = await store.connections();
  const states = connectionStates(rows, env, siteUrl);
  const legacy = legacyState(env);
  const missing = legacyMissing(env);
  const now = nowOf(deps);
  const branches = siteBranches(env).map((branch): BranchConnectionView => {
    const row = rows.find((r) => r.branch === branch) ?? null;
    const state = states.find((s) => s.branch === branch) ?? null;
    const secret = row?.clientSecret
      ? openOAuth("client-secret", branch, row.clientSecret, env)
      : null;
    const using = chooseAccess({
      branch,
      home: HOME_BRANCH,
      connections: states,
      legacy,
      legacyMissing: missing,
    });
    const age = row ? refreshAgeDays(row.refreshedAt, now) : null;
    const others = rows.filter((r) => r.branch !== branch);
    return {
      branch,
      label: branchLabel(branch),
      home: branch === HOME_BRANCH,
      clientId: row?.clientId ?? "",
      hasSecret: secret !== null,
      secretUnreadable: Boolean(row?.clientSecret) && secret === null,
      companyId: row?.companyId ?? "",
      connected: Boolean(state?.connected),
      connectedAt: row?.connectedAt ?? "",
      connectedBy: row?.connectedBy ?? "",
      refreshedAt: row?.refreshedAt ?? "",
      stale: Boolean(state?.connected) && age !== null && age > REFRESH_WARN_DAYS,
      lastError: row?.lastError ?? "",
      lastErrorAt: row?.lastErrorAt ?? "",
      using,
      usingLabel: accessLabel(using, branch),
      sharesClientWith: row?.clientId
        ? others
            .filter((r) => r.clientId === row.clientId)
            .map((r) => branchLabel(r.branch))
        : [],
      sharesCompanyWith: row?.companyId
        ? others
            .filter((r) => r.companyId === row.companyId)
            .map((r) => branchLabel(r.branch))
        : [],
    };
  });
  return {
    ready: oauthBoxReady(env),
    redirectUri: settings.redirectUri,
    redirectCopy: devhubRedirectValue(settings.redirectUri),
    settingsProblem: oidcSettingsProblem(settings),
    branches,
    legacy: { available: legacy.available, missing },
    daysLeft: daysUntilPasswordGrantEnds(istanbulDay(new Date(now))),
  };
}

// ─── Keeping the sessions alive ────────────────────────────────────────────

export interface KeepAliveResult {
  /** Branch ids, never anything of a token. */
  refreshed: string[];
  skipped: string[];
  failed: string[];
  disconnected: string[];
}

/**
 * The daily cron's step: Paraşüt's refresh token dies 30 days after its
 * last use, so every connected branch's is used once a day, invoices or
 * not. Each branch on its own: one failing or dropping out leaves the
 * others refreshed. With EARSIV_MODE off it sends nothing, like everything
 * automatic (docs/EARSIV.md).
 */
export async function keepParasutSessionsAlive(
  deps: OAuthDeps,
): Promise<KeepAliveResult> {
  const out: KeepAliveResult = {
    refreshed: [],
    skipped: [],
    failed: [],
    disconnected: [],
  };
  if (earsivConfigStatus(deps.env).mode === "off") return out;
  const now = nowOf(deps);
  for (const row of await deps.store.connections()) {
    if (!row.session) continue;
    const at = Date.parse(row.refreshedAt);
    if (Number.isFinite(at) && now - at < KEEPALIVE_MIN_AGE_MS) {
      out.skipped.push(row.branch);
      continue;
    }
    try {
      await new OAuthTokenSource(row.branch, deps).refreshNow();
      out.refreshed.push(row.branch);
    } catch (err) {
      (err instanceof ParasutNotConnectedError
        ? out.disconnected
        : out.failed
      ).push(row.branch);
      console.warn(
        `[earsiv] keep-alive ${row.branch}: ${maskText(err instanceof Error ? err.message : "error").slice(0, 200)}`,
      );
    }
  }
  return out;
}

/** The production wiring. */
export async function productionOAuthDeps(): Promise<OAuthDeps> {
  const [{ dbOAuthStore }, { SITE }] = await Promise.all([
    import("./oauth-store"),
    import("@/lib/seo/site"),
  ]);
  return { store: dbOAuthStore, env: process.env, siteUrl: SITE.url };
}
