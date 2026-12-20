import { describe, expect, it } from "vitest";

import {
  BARISTA_CODE_LENGTH,
  BARISTA_PATH,
  BARISTA_STAMPS,
  BARISTA_TOKEN_MAX,
  baristaScanOf,
  clampBaristaStamps,
  isTableQr,
  normalizeBaristaCode,
} from "@/lib/barista/scan-core";
import {
  COUNTER_CODE_LENGTH,
  MAX_COUNTER_STAMPS,
  MIN_COUNTER_STAMPS,
} from "@/lib/mobile/counter-core";

// Barista panelinin saf kuralları (src/lib/barista/scan-core.ts): sunucunun
// reddedeceği bir isteği ekran göndermez, uygulamanın okutucusu gibi
// (lafmobil src/lib/till.ts).

describe("the till's numbers", () => {
  it("are the server's own, not a copy", () => {
    expect(BARISTA_STAMPS).toEqual({
      min: MIN_COUNTER_STAMPS,
      max: MAX_COUNTER_STAMPS,
    });
    expect(BARISTA_STAMPS).toEqual({ min: 1, max: 5 });
    expect(BARISTA_CODE_LENGTH).toBe(COUNTER_CODE_LENGTH);
    expect(BARISTA_CODE_LENGTH).toBe(8);
    expect(BARISTA_PATH).toBe("/barista");
  });

  it("keeps the stepper inside 1-5", () => {
    expect(clampBaristaStamps(0)).toBe(1);
    expect(clampBaristaStamps(-3)).toBe(1);
    expect(clampBaristaStamps(3)).toBe(3);
    expect(clampBaristaStamps(3.9)).toBe(3);
    expect(clampBaristaStamps(9)).toBe(5);
    expect(clampBaristaStamps(Number.NaN)).toBe(1);
  });

  it("reads a typed code as the till does", () => {
    expect(normalizeBaristaCode(" k7p4-2m9x ")).toBe("K7P42M9X");
    expect(normalizeBaristaCode("K7P4 2M9X")).toHaveLength(8);
  });
});

describe("baristaScanOf", () => {
  it("passes a member's QR as it was read", () => {
    expect(baristaScanOf("  UYETOKEN0001AAAAAAAAAAAAAA ")).toEqual({
      ok: true,
      value: "UYETOKEN0001AAAAAAAAAAAAAA",
    });
    // base64url-shaped tokens of older deploys too
    expect(baristaScanOf("aB-_9xYz")).toEqual({ ok: true, value: "aB-_9xYz" });
  });

  it("answers a table's QR without sending it", () => {
    for (const raw of [
      "https://laffogato.net/masa/ABCDEFGHJK",
      "https://www.laffogato.net/masa/ABCDEFGHJK",
      "HTTPS://LAFFOGATO.NET/MASA/abc",
      "https://laffogato.net/masa",
      "laffogato://masa/ABCDEFGHJK",
    ]) {
      expect(isTableQr(raw)).toBe(true);
      expect(baristaScanOf(raw)).toEqual({ ok: false, reason: "table" });
    }
    expect(isTableQr("https://laffogato.net/masalar")).toBe(false);
    expect(isTableQr("https://example.com/masa/x")).toBe(false);
  });

  it("refuses what cannot be one of ours", () => {
    for (const raw of [
      "",
      "   ",
      "WIFI:S:Kafe;T:WPA;P:sifre 123;;",
      "BEGIN:VCARD\nFN:Eda\nEND:VCARD",
      "ÇAY-KODU",
      "x".repeat(BARISTA_TOKEN_MAX + 1),
    ]) {
      expect(baristaScanOf(raw)).toEqual({ ok: false, reason: "not_ours" });
    }
    expect(baristaScanOf("x".repeat(BARISTA_TOKEN_MAX)).ok).toBe(true);
  });
});
