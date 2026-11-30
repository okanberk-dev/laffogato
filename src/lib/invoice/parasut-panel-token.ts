// Pure apart from the one fetch it is handed (no "server-only", no
// database): the Paraşüt access token from the Asil panel (PT1,
// docs/EARSIV.md §1 "Paraşüt bağlantısı").
//
// Paraşüt turns off `grant_type=password` on 10 December 2026. The panel
// is connected to the same Paraşüt company the new way (OAuth with PKCE;
// its DevHub app's return address is fixed to the panel, so this site
// cannot do its own) and hands its access token to this site on a signed
// request:
//
//   POST {PANEL_URL}/api/panel/parasut/anahtar   {"companyId":"<firma>"}
//   200  {"accessToken","expiresAt" (ISO, UTC),"companyId"}
//   400 invalid · 401 unauthorized · 409 company_mismatch · 413 too_large
//   429 rate_limited (Retry-After 60) · 503 not_configured | not_connected |
//   refresh_failed · 500 server_error; every answer no-store.
//
// Signed exactly like the pings (KARAOKE_SYNC_SECRET, src/lib/panel/
// karaoke-sync-core.ts › signedHeaders): the signed text is the body sent.
// The refresh token stays in the panel and only the panel refreshes it.
// The Paraşüt data API (`{PARASUT_BASE_URL}/v4/{company}/…`) is unchanged.
//
// Nothing here writes the token, the password or the company number to a
// log, an error or an audit record: a log line carries the source, the
// HTTP status and the panel's error code, nothing else.

import {
  signedHeaders,
  type PanelSyncConfig,
} from "../panel/karaoke-sync-core";

export const PARASUT_TOKEN_PATH = "/api/panel/parasut/anahtar";

/**
 * 10 December 2026 00:00 in Istanbul (UTC+3 all year), the day Paraşüt
 * turns off the password login. Before it the password login is the
 * fallback when the panel cannot be reached; from it on there is none.
 */
export const PASSWORD_GRANT_ENDS_AT = Date.UTC(2026, 11, 9, 21, 0, 0);

/** A panel token is kept in memory until this long before it expires. */
export const PANEL_TOKEN_MARGIN_MS = 60_000;

const PANEL_TOKEN_TIMEOUT_MS = 10_000;

/** The error codes the panel answers with; anything else is logged as "-". */
const PANEL_ERRORS = new Set([
  "invalid",
  "unauthorized",
  "company_mismatch",
  "too_large",
  "rate_limited",
  "not_configured",
  "not_connected",
  "refresh_failed",
  "server_error",
]);

export type PanelTokenFailureCode =
  | "invalid"
  | "unauthorized"
  | "company_mismatch"
  | "too_large"
  | "rate_limited"
  | "not_configured"
  | "not_connected"
  | "refresh_failed"
  | "server_error"
  /** No route (404/405) or another status the contract does not name. */
  | "unexpected"
  /** A 200 whose body is not the contract's. */
  | "bad_answer"
  | "network"
  | "timeout"
  /** This site has no panel link (KARAOKE_SYNC_SECRET unset or short). */
  | "site_not_configured";

export type PanelTokenResult =
  | { ok: true; access: string; expiresAt: number }
  | {
      ok: false;
      /** HTTP status; 0 when no answer came. */
      status: number;
      code: PanelTokenFailureCode;
      /**
       * The panel could not be reached or failed on its side (no answer,
       * 5xx, 503, no route): the password login may stand in, before 10
       * December. A refusal (401 signature, 409 company, 400/413 body, 429)
       * is a configuration matter and never falls back.
       */
      fallback: boolean;
      /** Turkish, for the Faturalar card and the row's last error. */
      message: string;
    };

export type PanelTokenFailure = Extract<PanelTokenResult, { ok: false }>;

/** Whether the password login may still stand in at this instant. */
export function passwordFallbackOpen(nowMs: number): boolean {
  return nowMs < PASSWORD_GRANT_ENDS_AT;
}

const RETRY = "Fatura bekletiliyor, biraz sonra yeniden denenecek.";

function failure(
  status: number,
  code: PanelTokenFailureCode,
): PanelTokenFailure {
  switch (code) {
    case "unauthorized":
      return {
        ok: false,
        status,
        code,
        fallback: false,
        message:
          "Asil yönetim paneli bu sitenin imzasını reddetti: KARAOKE_SYNC_SECRET iki projede aynı mı ve sunucu saati doğru mu, denetle. " +
          RETRY,
      };
    case "company_mismatch":
      return {
        ok: false,
        status,
        code,
        fallback: false,
        message:
          "Asil yönetim paneli bu firma numarasına bağlı bir Paraşüt hesabı bulamadı: PARASUT_COMPANY_ID panelde bağlı Paraşüt hesabının firması olmalı. " +
          RETRY,
      };
    case "invalid":
    case "too_large":
      return {
        ok: false,
        status,
        code,
        fallback: false,
        message: `Asil yönetim paneli Paraşüt anahtarı isteğini geçersiz saydı (HTTP ${status}). ${RETRY}`,
      };
    case "rate_limited":
      return {
        ok: false,
        status,
        code,
        fallback: false,
        message: `Asil yönetim paneli çok sık Paraşüt anahtarı isteği aldı. ${RETRY}`,
      };
    case "not_connected":
      return {
        ok: false,
        status,
        code,
        fallback: true,
        message: `Asil yönetim panelinde Paraşüt hesabı bağlı değil: panelde "Paraşüt hesabını bağla". ${RETRY}`,
      };
    case "not_configured":
      return {
        ok: false,
        status,
        code,
        fallback: true,
        message: `Asil yönetim panelinde site bağlantısı (KARAOKE_SYNC_SECRET) tanımlı değil. ${RETRY}`,
      };
    case "site_not_configured":
      return {
        ok: false,
        status,
        code,
        fallback: true,
        message:
          "Bu sitede Asil yönetim paneli bağlantısı (KARAOKE_SYNC_SECRET, en az 32 karakter) tanımlı değil; Paraşüt anahtarı panelden alınamıyor.",
      };
    case "network":
    case "timeout":
      return {
        ok: false,
        status,
        code,
        fallback: true,
        message: `Asil yönetim paneline ulaşılamadı. ${RETRY}`,
      };
    default:
      return {
        ok: false,
        status,
        code,
        fallback: true,
        message: `Asil yönetim paneli Paraşüt anahtarını şu an veremedi (HTTP ${status}). ${RETRY}`,
      };
  }
}

/**
 * Why the password login stood in, in a few Turkish words and without the
 * "tried again" tail (the work went on): for the "sına" answer and the
 * last run's warning, so the operator sees the panel's own reason (e.g.
 * not_connected) well before 10 December, not only in the server log.
 */
export function panelFallbackReason(f: PanelTokenFailure): string {
  switch (f.code) {
    case "not_connected":
      return 'Asil yönetim panelinde Paraşüt hesabı bağlı değil (panelde "Paraşüt hesabını bağla")';
    case "not_configured":
      return "Asil yönetim panelinde site bağlantısı (KARAOKE_SYNC_SECRET) tanımlı değil";
    case "refresh_failed":
      return "Asil yönetim paneli Paraşüt anahtarını yenileyemedi (panelde Paraşüt bağlantısını denetle)";
    case "site_not_configured":
      return "bu sitede Asil yönetim paneli bağlantısı (KARAOKE_SYNC_SECRET, en az 32 karakter) tanımlı değil";
    case "network":
    case "timeout":
      return "Asil yönetim paneline ulaşılamadı";
    default:
      return f.status
        ? `Asil yönetim paneli Paraşüt anahtarını veremedi (HTTP ${f.status})`
        : "Asil yönetim paneli Paraşüt anahtarını veremedi";
  }
}

/** The last run's warning when the password login stood in. */
export function panelFallbackWarning(reason: string): string {
  return `Paraşüt anahtarı Asil yönetim panelinden alınamadı: ${reason}. Parola yedeğiyle giriş yapıldı; bu yedek 10 Aralık'ta kapanır, o güne dek paneldeki sorunu gider.`;
}

/** The panel link is off on this site. */
export function panelNotConfigured(): PanelTokenFailure {
  return failure(0, "site_not_configured");
}

function errorCode(body: string): string | null {
  try {
    const raw = (JSON.parse(body) as { error?: unknown })?.error;
    return typeof raw === "string" && PANEL_ERRORS.has(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** A failed answer's code, from the status and the panel's `error`. */
function classify(status: number, body: string): PanelTokenFailure {
  const code = errorCode(body);
  if (status === 401) return failure(status, "unauthorized");
  if (status === 409) return failure(status, "company_mismatch");
  if (status === 400) return failure(status, "invalid");
  if (status === 413) return failure(status, "too_large");
  if (status === 429) return failure(status, "rate_limited");
  if (
    status === 503 &&
    (code === "not_configured" ||
      code === "not_connected" ||
      code === "refresh_failed")
  ) {
    return failure(status, code);
  }
  if (status >= 500) {
    return failure(status, code === "server_error" ? code : "server_error");
  }
  if (status === 404 || status === 405) return failure(status, "unexpected");
  // Another 4xx the contract does not name: a refusal, not an outage.
  return { ...failure(status, "unexpected"), fallback: false };
}

/**
 * One signed request for the token. Never throws: a failure is a result
 * whose `fallback` says whether the password login may stand in.
 */
export async function fetchPanelToken(
  panel: PanelSyncConfig,
  companyId: string,
  opts: { fetch: typeof fetch; nowMs: number; timeoutMs?: number },
): Promise<PanelTokenResult> {
  const url = new URL(PARASUT_TOKEN_PATH, panel.panelUrl);
  const body = JSON.stringify({ companyId });
  let res: Response;
  try {
    res = await opts.fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...signedHeaders(panel.secret, "POST", url, body, opts.nowMs),
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(opts.timeoutMs ?? PANEL_TOKEN_TIMEOUT_MS),
    });
  } catch (e) {
    const name = (e as Error)?.name;
    return failure(
      0,
      name === "TimeoutError" || name === "AbortError" ? "timeout" : "network",
    );
  }
  let text = "";
  try {
    text = await res.text();
  } catch {
    return failure(res.status || 0, "network");
  }
  if (res.status !== 200) return classify(res.status, text);
  try {
    const j = JSON.parse(text) as {
      accessToken?: unknown;
      expiresAt?: unknown;
      companyId?: unknown;
    };
    const access = typeof j.accessToken === "string" ? j.accessToken : "";
    const expiresAt =
      typeof j.expiresAt === "string" ? Date.parse(j.expiresAt) : NaN;
    if (!access || !Number.isFinite(expiresAt)) {
      return failure(200, "bad_answer");
    }
    // The panel matched the company; an answer for another one is not ours.
    if (j.companyId !== undefined && String(j.companyId) !== companyId) {
      return failure(409, "company_mismatch");
    }
    return { ok: true, access, expiresAt };
  } catch {
    return failure(200, "bad_answer");
  }
}

export type TokenSource = "panel" | "parola";

/**
 * The one log line per token taken: the source, the HTTP status (0 when
 * none came) and the panel's error code. Never the token, the password or
 * the company number.
 */
export function tokenLogLine(
  source: TokenSource,
  status: number,
  code?: string | null,
): string {
  return `[parasut] anahtar kaynak=${source} durum=${status}${code ? ` neden=${code}` : ""}`;
}

/** The panel token cache: one entry per panel and company, in memory. */
export interface PanelTokenCache {
  get(key: string): { access: string; expiresAt: number } | undefined;
  set(key: string, value: { access: string; expiresAt: number }): void;
  delete(key: string): void;
}

/** This server instance's cache, shared by every client it builds. */
export const sharedPanelTokenCache: PanelTokenCache = new Map();

export function panelTokenCacheKey(
  panel: PanelSyncConfig,
  companyId: string,
): string {
  return `${panel.panelUrl}\n${companyId}`;
}

/**
 * The Faturalar card's "Paraşüt bağlantısı" line: where the token is
 * meant to come from, read from the configuration. What the last run
 * actually used is its summary's `tokenSource` and `warnings` (run.ts),
 * shown under it.
 */
export function tokenSourceText(
  cfg: { panel: PanelSyncConfig | null; passwordLogin: boolean },
  nowMs: number,
): string {
  const fallback = cfg.passwordLogin && passwordFallbackOpen(nowMs);
  if (cfg.panel) {
    return fallback
      ? "Asil yönetim paneli üzerinden; parola 10 Aralık'a dek yedek"
      : "Asil yönetim paneli üzerinden";
  }
  return fallback
    ? "parola (10 Aralık'a dek yedek); Asil yönetim paneli bağlantısı tanımlı değil"
    : "yok: Asil yönetim paneli bağlantısı (KARAOKE_SYNC_SECRET) tanımlı değil";
}
