// Pure rules of the till code (docs/API-MOBILE.md §17, §21). NO
// "server-only", NO database: the server's `redeemCounterToken`
// (`counter.ts`) and the barista panel's own screen (/barista) read the same
// numbers, so the stepper and the eight-character button cannot drift from
// what the server accepts.

/** The fewest and most stamps one scan may give. */
export const MIN_COUNTER_STAMPS = 1;
export const MAX_COUNTER_STAMPS = 5;

/** The code printed under the member's QR. */
export const COUNTER_CODE_LENGTH = 8;

/** Accepts what a cashier types: spaces, dashes and lower case all normalise away. */
export function normalizeCounterCode(raw: string): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * The till's answer once something may have been given (ORD-12, ORD-M02):
 * the code burned, or a stamp insert sent, and then something failed. The
 * barista panel's screen says it too when its action does not come back.
 */
export const COUNTER_MAYBE_STAMPED =
  "Damga verilmiş olabilir, üyenin kartını kontrol et.";
