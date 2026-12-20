// Pure rules of the barista panel (/barista, 19 Ara 2026). NO "server-only",
// NO database: the panel's screen reads them in the browser and the tests
// call them directly. The server stays the authority (`redeemCounterToken`,
// `staffStampSchema`); these only keep a request the server will refuse from
// being sent, as the app's scanner does (lafmobil `src/lib/till.ts`).

import {
  COUNTER_CODE_LENGTH,
  MAX_COUNTER_STAMPS,
  MIN_COUNTER_STAMPS,
  normalizeCounterCode,
} from "@/lib/mobile/counter-core";

/** Where a barista lands after signing in, and the panel's own address. */
export const BARISTA_PATH = "/barista";

/** The stepper's range: the till's own (`redeemCounterToken`). */
export const BARISTA_STAMPS = {
  min: MIN_COUNTER_STAMPS,
  max: MAX_COUNTER_STAMPS,
} as const;

/** The code printed under the member's QR. */
export const BARISTA_CODE_LENGTH = COUNTER_CODE_LENGTH;

/** What a barista types, as the till reads it. */
export const normalizeBaristaCode = normalizeCounterCode;

/** Keeps a stamp count inside the till's range; a non-number is the minimum. */
export function clampBaristaStamps(n: number): number {
  if (!Number.isFinite(n)) return BARISTA_STAMPS.min;
  return Math.min(
    BARISTA_STAMPS.max,
    Math.max(BARISTA_STAMPS.min, Math.trunc(n)),
  );
}

/**
 * The longest scanned value the till takes (`staffStampSchema`: `value`
 * trimmed, 1-200). The member's QR is 26 characters today; the bound is the
 * server's, not the token's.
 */
export const BARISTA_TOKEN_MAX = 200;

/** Printable ASCII with no space: every token the site has minted. */
const TOKEN_CHARS = /^[\x21-\x7E]+$/;

/**
 * A table's QR (`https://laffogato.net/masa/<kod>`, docs/API-MOBILE.md §22)
 * or the app's own link to one. The same test as the app's
 * (lafmobil `src/lib/table/code.ts` `isTableUrl`).
 */
export function isTableQr(raw: string): boolean {
  return /^(?:https:\/\/(?:www\.)?laffogato\.net\/masa(?:[/?#]|$)|laffogato:\/\/masa(?:[/?#]|$))/i.test(
    raw.trim(),
  );
}

export type BaristaScan =
  | { ok: true; value: string }
  | { ok: false; reason: "table" | "not_ours" };

/**
 * The scanned QR as the till may post it, or why it never leaves the phone.
 *
 * The camera reads whatever QR is held in front of it - a menu link, a
 * Wi-Fi sign, a vCard - and the server reads nothing but its own tokens. A
 * value longer than the server accepts or with characters no token has
 * (spaces, line breaks, non-ASCII) is refused here. A table's QR passes those
 * tests but is a link, not a member's code: the screen says what it is
 * instead of posting it under the barista's session.
 */
export function baristaScanOf(raw: string): BaristaScan {
  const value = (raw ?? "").trim();
  if (isTableQr(value)) return { ok: false, reason: "table" };
  if (!value || value.length > BARISTA_TOKEN_MAX || !TOKEN_CHARS.test(value)) {
    return { ok: false, reason: "not_ours" };
  }
  return { ok: true, value };
}

/** The screen's sentences for a QR it refuses without asking the server. */
export const BARISTA_SCAN_REFUSAL: Record<"table" | "not_ours", string> = {
  table:
    "Bu bir masa QR kodu; damga için değil. Üyenin uygulamadaki kasa kodunu okut.",
  not_ours:
    "Bu QR bir kasa kodu değil. Üyenin uygulamadaki kasa kodunu okut.",
};
