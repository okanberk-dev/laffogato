// Pure (no I/O, no "server-only"): the e-Arşiv settings, read from the
// environment the caller hands in (docs/EARSIV.md "Ortam değişkenleri").
// The values themselves never leave the server: the panel shows the mode,
// which names are missing and what is wrong, never a value.

export type EarsivMode = "off" | "draft" | "live";

export const PARASUT_ENV = [
  "PARASUT_CLIENT_ID",
  "PARASUT_CLIENT_SECRET",
  "PARASUT_USERNAME",
  "PARASUT_PASSWORD",
  "PARASUT_COMPANY_ID",
] as const;

export const DEFAULT_PARASUT_BASE_URL = "https://api.parasut.com";

/** Which Paraşüt company the data API is asked about, and where. */
export interface ParasutApi {
  companyId: string;
  /** No trailing slash; https only. */
  baseUrl: string;
}

/**
 * The password login (grant_type=password) with its old API client. Paraşüt
 * closes it on 10 Dec 2026; a branch's OAuth connection (oauth.ts) is used
 * before it, and it stays only as the way in until every branch is
 * connected (access-core.ts).
 */
export interface ParasutConfig extends ParasutApi {
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
}

export interface EarsivConfig {
  /** Never "off": an off feature has no config. */
  mode: "draft" | "live";
  /**
   * ISO instant (UTC). Only orders paid, and karaoke evenings ending, at or
   * after it are invoiced here: everything before was cut by hand.
   */
  startAt: string;
  /**
   * The password login's credentials, null when any of its five variables
   * is not set. Not required any more: a connected branch needs none.
   */
  parasut: ParasutConfig | null;
  /** Paraşüt's data API. No trailing slash; https only. */
  baseUrl: string;
  /** Paraşüt kasa/banka account for PayNkolay collections; null: none. */
  paymentAccountId: number | null;
}

export interface EarsivConfigStatus {
  mode: EarsivMode;
  /** Null when off, or when something below is wrong. */
  config: EarsivConfig | null;
  /** Required variables that are not set (names only). */
  missing: string[];
  /**
   * The password login's variables that are not set (names only). Not a
   * problem by itself: whether Paraşüt can be reached at all is asked of
   * the connections too (access.ts `earsivAccessProblems`).
   */
  legacyMissing: string[];
  /** Turkish sentences, one per problem. */
  errors: string[];
}

type Env = Record<string, string | undefined>;

/** Türkiye keeps UTC+3 all year (CLAUDE.md rule 22). */
const ISTANBUL_OFFSET_MS = 3 * 60 * 60_000;

/**
 * EARSIV_START_AT as an instant (epoch ms), or null when it is not one.
 *
 * Written the way the operator thinks of it, on the köşk's clock: a day
 * ("2026-10-23" or "23.10.2026") is that day's midnight in Istanbul, and a
 * time may follow ("2026-10-23 09:30", "23.10.2026 09:30"). A value with its
 * own zone ("2026-10-23T00:00:00+03:00", "...Z") is taken as written. Never
 * read in the server's zone (UTC on Vercel), which would start three hours
 * late; a date that does not exist (31.02.2026) is refused, not rolled over.
 */
export function parseEarsivStart(raw: string): number | null {
  const text = raw.trim();
  const zoned =
    /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.exec(
      text,
    );
  if (zoned) {
    const at = Date.parse(text);
    const [year, month, day] = zoned.slice(1, 4).map(Number) as [
      number,
      number,
      number,
    ];
    return Number.isFinite(at) && realDay(year, month, day) ? at : null;
  }
  const m =
    /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\.(\d{1,2})\.(\d{4}))(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      text,
    );
  if (!m) return null;
  const year = Number(m[1] ?? m[6]);
  const month = Number(m[2] ?? m[5]);
  const day = Number(m[3] ?? m[4]);
  const hour = Number(m[7] ?? 0);
  const minute = Number(m[8] ?? 0);
  const second = Number(m[9] ?? 0);
  if (!realDay(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  return (
    Date.UTC(year, month - 1, day, hour, minute, second) - ISTANBUL_OFFSET_MS
  );
}

/** False for 31.02.2026 or month 13, which Date would roll into another day. */
function realDay(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function value(env: Env, name: string): string {
  return String(env[name] ?? "").trim();
}

/**
 * The company's page in Paraşüt's web app ("Paraşüt'ü aç" on a draft), or
 * null without a numeric company id. Only the company's address is known
 * (docs/EARSIV.md §1): a draft is found there under Satışlar > Faturalar by
 * its description (`invoiceMarker`).
 */
export function parasutAppUrl(
  env: Env,
  /** The company a row's records were made in (its branch's own account). */
  companyId?: string | null,
): string | null {
  const own = String(companyId ?? "").trim();
  const id = /^\d{1,12}$/.test(own) ? own : value(env, "PARASUT_COMPANY_ID");
  return /^\d{1,12}$/.test(id) ? `https://uygulama.parasut.com/${id}/` : null;
}

/** PARASUT_BASE_URL as it is used; null when it is not an https address. */
export function parasutBaseUrl(env: Env): string | null {
  const base = (
    value(env, "PARASUT_BASE_URL") || DEFAULT_PARASUT_BASE_URL
  ).replace(/\/+$/, "");
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base) ? base : null;
}

/**
 * The mode, what is missing and what is wrong. A mode other than off with
 * any problem has no config, so nothing is invoiced until it is fixed: an
 * unset EARSIV_START_AT would otherwise invoice orders that were already
 * cut by hand.
 */
export function earsivConfigStatus(env: Env): EarsivConfigStatus {
  const raw = value(env, "EARSIV_MODE").toLowerCase();
  const errors: string[] = [];
  let mode: EarsivMode = "off";
  if (raw === "draft" || raw === "live") mode = raw;
  else if (raw !== "" && raw !== "off") {
    errors.push(
      `EARSIV_MODE "${raw.slice(0, 20)}" tanınmıyor; off, draft ya da live olmalı. Kapalı sayıldı.`,
    );
  }
  if (mode === "off") {
    return { mode, config: null, missing: [], legacyMissing: [], errors };
  }

  // The password login is one way in, an OAuth connection the other: its
  // variables missing is no longer a reason to stop.
  const legacyMissing: string[] = PARASUT_ENV.filter(
    (name) => !value(env, name),
  );
  const missing: string[] = [];
  const startRaw = value(env, "EARSIV_START_AT");
  let startAt = "";
  if (!startRaw) {
    missing.push("EARSIV_START_AT");
  } else {
    const ms = parseEarsivStart(startRaw);
    if (ms === null) {
      errors.push(
        "EARSIV_START_AT bir gün olmalı, örneğin 2026-10-23 ya da 23.10.2026 (İstanbul saatiyle o günün başı).",
      );
    } else {
      startAt = new Date(ms).toISOString();
    }
  }
  const base = parasutBaseUrl(env);
  if (base === null) {
    errors.push(
      "PARASUT_BASE_URL https ile başlayan bir sunucu adresi olmalı.",
    );
  }
  const accountRaw = value(env, "EARSIV_PAYMENT_ACCOUNT_ID");
  let paymentAccountId: number | null = null;
  if (accountRaw) {
    if (/^[1-9]\d{0,14}$/.test(accountRaw))
      paymentAccountId = Number(accountRaw);
    else
      errors.push(
        "EARSIV_PAYMENT_ACCOUNT_ID Paraşüt'teki hesabın sayı kimliği olmalı.",
      );
  }
  if (missing.length > 0) {
    errors.push(`Eksik ortam değişkeni: ${missing.join(", ")}.`);
  }
  if (errors.length > 0 || base === null) {
    return { mode, config: null, missing, legacyMissing, errors };
  }
  return {
    mode,
    missing,
    legacyMissing,
    errors,
    config: {
      mode,
      startAt,
      paymentAccountId,
      baseUrl: base,
      parasut: parasutReadConfig(env),
    },
  };
}

/**
 * Paraşüt's credentials alone, whatever EARSIV_MODE says: enough to read an
 * invoice that was already issued (its PDF). Turning the automation off, or
 * a later mistake in EARSIV_START_AT, must not lock members and the panel
 * out of invoices cut while it was on. Null when a credential is missing or
 * the base URL is not https.
 */
export function parasutReadConfig(env: Env): ParasutConfig | null {
  if (PARASUT_ENV.some((name) => !value(env, name))) return null;
  const base = parasutBaseUrl(env);
  if (base === null) return null;
  return {
    clientId: value(env, "PARASUT_CLIENT_ID"),
    clientSecret: value(env, "PARASUT_CLIENT_SECRET"),
    username: value(env, "PARASUT_USERNAME"),
    // A password may well begin or end with a space: kept as given.
    password: String(env.PARASUT_PASSWORD ?? ""),
    companyId: value(env, "PARASUT_COMPANY_ID"),
    baseUrl: base,
  };
}

/** The config, or null when the feature is off or misconfigured. */
export function earsivConfig(env: Env): EarsivConfig | null {
  return earsivConfigStatus(env).config;
}

/** Turkish name of a mode, for the panel. */
export const EARSIV_MODE_LABELS: Record<EarsivMode, string> = {
  off: "Kapalı",
  draft: "Taslak (resmileştirmez)",
  live: "Canlı",
};
