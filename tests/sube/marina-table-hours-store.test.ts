import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";

// Genel denetim (1 Ara 2026), bulgu 1: Marina'nın masa siparişi Tuzla'nın
// saatine ve elle "Şimdi açık / kapalı"sına bağlıydı. Şimdi sipariş kendi
// şubesinin saatine bakar (Marina: src/lib/seo/branches.ts, 10:00 - 23:00) ve
// KENDİ elle anahtarına (DN-site-a: her şubenin kendi satırı): Tuzla'nın
// seçimi yalnız Tuzla'nın siparişine, Marina'nınki yalnız Marina'nınkine
// uygulanır.
//
// `placeAppOrder`'ın gerçek kodu koşar; veritabanı bellekte, şubenin Canlı
// durum anahtarı (`getBranchOverride`) taklit; her okuma `venue.reads`'e
// şube kimliğiyle yazılır. Saat kapısını geçen sipariş, boş menüde
// `not_found` ile döner: kapı onu reddetmedi demektir (yazım yok).

const availability = vi.hoisted(() => ({
  listBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);

type Override = "auto" | "open" | "closed";
const venue = vi.hoisted(() => ({
  /** Şubenin elle anahtarı; yazılmamış şube "auto". */
  overrides: {} as Record<string, Override>,
  /** Hangi şubelerin anahtarı okundu, sırayla. */
  reads: [] as string[],
}));
vi.mock("@/lib/mobile/venue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mobile/venue")>();
  return {
    ...actual,
    getBranchOverride: async (branch: string) => {
      venue.reads.push(branch);
      return venue.overrides[branch] ?? "auto";
    },
  };
});

/** Tuzla köşkü: her gün 09:00 - 01:00 (ayarlar › saatler). */
const TUZLA_DAY = { open: "09:00", close: "01:00", closed: false };
const TUZLA_HOURS = Object.fromEntries(
  ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [
    d,
    { ...TUZLA_DAY },
  ]),
);

const fake = vi.hoisted(() => ({ writes: [] as string[] }));

async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text } = query;
  if (text.startsWith("SELECT count(*)")) {
    return { rows: [{ count: 1 }], rowCount: 1 };
  }
  if (/^SELECT .* FROM "settings"/.test(text)) {
    return {
      rows: [{ id: "main", weeklyHours: TUZLA_HOURS }],
      rowCount: 1,
    };
  }
  // No stale checkout to expire, and an empty menu: an order that passes
  // the hours comes back `not_found` before anything is written.
  if (/^SELECT .* FROM "(orders|menu_items)"/.test(text)) {
    return { rows: [], rowCount: 0 };
  }
  fake.writes.push(text);
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

/** An instant at `hhmm` on 1 Ara 2026 (Salı), köşkün saatiyle (UTC+3). */
function istanbul(hhmm: string, day = 1): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2026, 11, day, h - 3, m));
}

function order(
  over: Partial<{
    fulfillment: "table" | "pickup";
    branch: string;
    scheduledFor: string | null;
  }> = {},
) {
  const fulfillment = over.fulfillment ?? "table";
  return {
    lines: [
      {
        menuItemId: "mnu-0007",
        qty: 1,
        size: "single" as const,
        options: {
          milk: "normal" as const,
          roast: "intense" as const,
          sugar: 0,
          syrup: "none" as const,
          extraShot: false,
          note: "",
        },
      },
    ],
    fulfillment,
    customerName: "Eda",
    customerEmail: "eda@example.com",
    customerPhone: "",
    shippingAddress: "",
    deliveryNote: "",
    scheduledFor: over.scheduledFor ?? null,
    promoCode: "",
    legalConsent: {
      acceptedAt: "2026-12-01T10:00:00.000Z",
      documents: [],
      version: "",
    },
    ...(fulfillment === "table"
      ? {
          tableCode: "ABCDEF1234",
          tableName: "4",
          ...(over.branch ? { branch: over.branch } : {}),
        }
      : {}),
  };
}

async function place(at: Date, input: ReturnType<typeof order>) {
  vi.setSystemTime(at);
  const { placeAppOrder } = await import("@/lib/admin/store");
  return placeAppOrder(input);
}

/** The hours let it through: it reached pricing (empty menu here). */
function passedHours(r: { ok: boolean; reason?: string }) {
  expect(r.ok).toBe(false);
  expect(r.reason).toBe("not_found");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  venue.overrides = {};
  venue.reads = [];
  fake.writes = [];
  availability.listBranchAvailability.mockReset();
  availability.listBranchAvailability.mockResolvedValue(new Map());
  prices.listBranchPrices.mockReset();
  prices.listBranchPrices.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  // No path above writes anything: refused or not, nothing reaches a row.
  expect(fake.writes).toEqual([]);
});

describe("Marina masası kendi saatine bakar", () => {
  it("Tuzla 'Kapalı' iken Marina masası Marina saatinde kabul edilir; Tuzla'nın Canlı durum'u okunmaz", async () => {
    venue.overrides = { tuzla: "closed" };
    passedHours(await place(istanbul("14:00"), order({ branch: "marina" })));
    expect(venue.reads).toEqual(["marina"]);
  });

  it("23:30'da Tuzla açıkken Marina masası reddedilir, açılış 10:00", async () => {
    const r = await place(istanbul("23:30"), order({ branch: "marina" }));
    expect(r).toEqual({
      ok: false,
      reason: "cafe_closed",
      branch: "marina",
      opensAt: "10:00",
    });
    // Tuzla'nın masası aynı anda açık (köşk 01:00'e dek).
    passedHours(await place(istanbul("23:30"), order({ branch: "tuzla" })));
  });

  it("Tuzla'da elle 'Açık' Marina'yı saat dışında açmaz", async () => {
    venue.overrides = { tuzla: "open" };
    for (const t of ["23:30", "03:00", "09:30"]) {
      const r = await place(istanbul(t), order({ branch: "marina" }));
      expect(r).toMatchObject({ ok: false, reason: "cafe_closed" });
    }
    // Tuzla'yı açar: 03:00'te köşkün masası kabul.
    passedHours(await place(istanbul("03:00"), order({ branch: "tuzla" })));
  });

  it("Marina 10:00'da açılır, 23:00'te kapanır", async () => {
    passedHours(await place(istanbul("10:00"), order({ branch: "marina" })));
    passedHours(await place(istanbul("22:59"), order({ branch: "marina" })));
    expect(
      await place(istanbul("23:00"), order({ branch: "marina" })),
    ).toMatchObject({ reason: "cafe_closed", opensAt: "10:00" });
    expect(
      await place(istanbul("09:59"), order({ branch: "marina" })),
    ).toMatchObject({ reason: "cafe_closed", opensAt: "10:00" });
  });
});

describe("Marina'nın kendi elle anahtarı (DN-site-a)", () => {
  it("Marina elle kapalı → Marina masası reddedilir (açılış saati söylenmez, `manual`), aynı anda Tuzla masası ve gel-al'ı açık", async () => {
    venue.overrides = { marina: "closed" };
    expect(await place(istanbul("14:00"), order({ branch: "marina" }))).toEqual(
      {
        ok: false,
        reason: "cafe_closed",
        branch: "marina",
        opensAt: null,
        manual: true,
      },
    );
    passedHours(await place(istanbul("14:00"), order({ branch: "tuzla" })));
    passedHours(await place(istanbul("14:00"), order()));
    passedHours(
      await place(istanbul("14:00"), order({ fulfillment: "pickup" })),
    );
    // Her sipariş kendi şubesinin anahtarını okur.
    expect(venue.reads).toEqual(["marina", "tuzla", "tuzla", "tuzla"]);
  });

  it("Marina elle kapalı: kendi saatinde de, dışında da kapalı", async () => {
    venue.overrides = { marina: "closed" };
    for (const t of ["10:00", "14:00", "22:59", "23:30"]) {
      expect(
        await place(istanbul(t), order({ branch: "marina" })),
        t,
      ).toMatchObject({ reason: "cafe_closed", manual: true });
    }
  });

  it("Marina elle açık saat dışında kabul eder; Tuzla'nın saatini değiştirmez", async () => {
    venue.overrides = { marina: "open" };
    passedHours(await place(istanbul("23:30"), order({ branch: "marina" })));
    passedHours(await place(istanbul("04:00"), order({ branch: "marina" })));
    // Tuzla 04:00'te saatince kapalı; Marina'nın Açık'ı onu açmaz.
    expect(
      await place(istanbul("04:00"), order({ branch: "tuzla" })),
    ).toMatchObject({ reason: "cafe_closed", branch: "tuzla" });
  });

  it("Marina 'saatlere göre'ye dönünce eskisi gibi", async () => {
    venue.overrides = { marina: "auto" };
    passedHours(await place(istanbul("14:00"), order({ branch: "marina" })));
    expect(
      await place(istanbul("23:30"), order({ branch: "marina" })),
    ).toMatchObject({ reason: "cafe_closed", opensAt: "10:00" });
  });
});

describe("Tuzla'nın siparişi bugünkü gibi", () => {
  it("elle 'Kapalı' Tuzla'nın masasını ve gel-al'ını reddeder (şube adı yok: eski metin)", async () => {
    venue.overrides = { tuzla: "closed" };
    for (const input of [
      order({ branch: "tuzla" }),
      order(), // şubesiz masa: Tuzla
      order({ fulfillment: "pickup" }),
    ]) {
      const r = await place(istanbul("14:00"), input);
      expect(r).toEqual({
        ok: false,
        reason: "cafe_closed",
        branch: "tuzla",
        opensAt: null,
      });
    }
    expect(venue.reads).toEqual(["tuzla", "tuzla", "tuzla"]);
  });

  it("saatleri: 02:00'de kapalı, 00:30'da açık (gece yarısını aşan gün)", async () => {
    expect(
      await place(istanbul("02:00"), order({ fulfillment: "pickup" })),
    ).toMatchObject({ reason: "cafe_closed", branch: "tuzla" });
    passedHours(
      await place(istanbul("00:30"), order({ fulfillment: "pickup" })),
    );
  });

  it("planlı gel-al saatine göre; elle 'Açık' kapalı bir saate planlananı açmaz", async () => {
    venue.overrides = { tuzla: "open" };
    const at = istanbul("12:00");
    const r = await place(
      at,
      order({
        fulfillment: "pickup",
        scheduledFor: istanbul("04:00", 2).toISOString(),
      }),
    );
    expect(r).toMatchObject({ ok: false, reason: "cafe_closed" });
  });
});
