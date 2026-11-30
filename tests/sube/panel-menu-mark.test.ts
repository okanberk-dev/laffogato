import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Panelin menü işareti (29 Kas 2026; lafmaliyet
// docs/planlar/kasa-menu-panelden.md §3.5 taşıyıcı A, S1): panel bir şubenin
// menüsünü yazınca imzalı `POST /api/panel/menu/mark {branch}` atar, site o
// şubenin işaretini oynatır, kasanın 20 sn'lik sürüm sinyali
// (`GET /api/pos/orders/version`) yanıtında `panel` olarak görür. Veri
// katmanı taklit ve her okuma sayılır (neon-uyanma.test.ts kalıbı); Data
// Cache bellekte bir taklit, etiket düşürme dahil.

const store = vi.hoisted(() => ({
  countPanelAwaitingPaymentOrders: vi.fn(),
  listPanelOpenOrderRows: vi.fn(),
  listPanelClosedOrderRows: vi.fn(),
  listPanelTillPaidOrderIds: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso", "dessert"],
  MENU_CATEGORY_LABELS: { espresso: "Espresso", dessert: "Tatlılar" },
}));
const calls = vi.hoisted(() => ({ listOpenTableCalls: vi.fn() }));
const availability = vi.hoisted(() => ({
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
}));
const branchPrices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));

/** Bellekte Data Cache: anahtar, etiketler, etiket düşürme. */
const cache = vi.hoisted(() => {
  const entries = new Map<string, { body: string; tags: string[] }>();
  const expired: string[] = [];
  return {
    on: true,
    entries,
    expired,
    expire(tag: string) {
      expired.push(tag);
      for (const [key, entry] of entries) {
        if (entry.tags.includes(tag)) entries.delete(key);
      }
    },
    unstable_cache<T>(
      cb: () => Promise<T>,
      keyParts: string[],
      opts?: { tags?: string[] },
    ) {
      return async (): Promise<T> => {
        const key = JSON.stringify(keyParts);
        const hit = entries.get(key);
        if (hit) return JSON.parse(hit.body) as T;
        const value = await cb();
        entries.set(key, {
          body: JSON.stringify(value),
          tags: opts?.tags ?? [],
        });
        return value;
      };
    },
  };
});

vi.mock("next/cache", () => ({
  unstable_cache: cache.unstable_cache,
  revalidateTag: (tag: string) => {
    // Önbellek kapalıyken (LAF_DATA_CACHE=off) düşürülecek bir şey yok
    if (cache.on) cache.expire(tag);
  },
}));
vi.mock("@/lib/cache/presentation", () => ({
  presentationCacheEnabled: () => cache.on,
  presentationCacheKey: (name: string) => [name, "test"],
  presentationCache:
    <T>(name: string, fn: () => Promise<T>, tags: string[]) =>
    () =>
      cache.on ? cache.unstable_cache(fn, ["pc", name], { tags })() : fn(),
}));
vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/table-calls", () => calls);
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => branchPrices);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";
const MIN = 60_000;
const T0 = Date.parse("2026-11-29T09:00:00.000Z");

type Who = "panel" | "lafpos";

/** İmzalı bir istek; `raw` gövdenin kendisi (bozuk JSON da olabilir). */
function signed(
  who: Who,
  method: "GET" | "POST",
  path: string,
  raw = "",
): Request {
  const url = new URL(path, BASE);
  const key = who === "panel" ? PANEL_KEY : LAFPOS_KEY;
  return new Request(url, {
    method,
    headers: {
      ...signedHeaders(key, method, url, raw),
      ...(raw ? { "content-type": "application/json" } : {}),
    },
    ...(raw ? { body: raw } : {}),
  });
}

async function mark(who: Who, body: unknown, raw?: string) {
  const { POST } = await import("@/app/api/panel/menu/mark/route");
  const res = await POST(
    signed(who, "POST", "/api/panel/menu/mark", raw ?? JSON.stringify(body)),
  );
  return { status: res.status, body: await res.json(), res };
}

type Signal = {
  version: string;
  karaoke: string;
  menu?: string;
  panel?: string;
};

async function version(branch: string): Promise<Signal> {
  const { GET } = await import("@/app/api/pos/orders/version/route");
  const res = await GET(
    signed("lafpos", "GET", `/api/pos/orders/version?branch=${branch}`),
  );
  expect(res.status).toBe(200);
  return (await res.json()) as Signal;
}

/** Veritabanına giden her okuma (veri katmanı çağrısı). */
const COUNTED = [
  store.countPanelAwaitingPaymentOrders,
  store.listPanelOpenOrderRows,
  store.listPanelClosedOrderRows,
  store.listPanelTillPaidOrderIds,
  store.listMenuItemsForPanel,
  calls.listOpenTableCalls,
  availability.listBranchAvailability,
  branchPrices.listBranchPrices,
];

function dbReads(): number {
  return COUNTED.reduce((n, fn) => n + fn.mock.calls.length, 0);
}

/** İşaretler yapılır ve şubelerin özetleri saklanır; sayaç sıfırlanır. */
async function settle() {
  await version("marina");
  await version("tuzla");
  vi.setSystemTime(Date.now() + MIN);
  await version("marina");
  await version("tuzla");
  for (const fn of COUNTED) fn.mockClear();
}

const env = { ...process.env };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  // İki şubenin sinyalini de aynı anahtarla sorabilmek için
  process.env.LAFPOS_BRANCHES = "marina,tuzla";
  delete process.env.SITE_BRANCHES;
  cache.on = true;
  cache.entries.clear();
  cache.expired.length = 0;
  for (const fn of COUNTED) fn.mockReset();
  store.countPanelAwaitingPaymentOrders.mockResolvedValue(0);
  store.listPanelOpenOrderRows.mockResolvedValue([]);
  store.listPanelClosedOrderRows.mockResolvedValue([]);
  store.listPanelTillPaidOrderIds.mockResolvedValue(new Set());
  store.listMenuItemsForPanel.mockResolvedValue([]);
  calls.listOpenTableCalls.mockResolvedValue([]);
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.listNotListedRows.mockResolvedValue([]);
  branchPrices.listBranchPrices.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  process.env = { ...env };
});

describe("POST /api/panel/menu/mark: kim, hangi şube", () => {
  it("panelin anahtarı 200 {ok: true}; yanıt imzalayan değeri adlandırır", async () => {
    const r = await mark("panel", { branch: "marina" });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(r.res.headers.get("x-laf-anahtar")).toBe("simdiki");
    expect(r.res.headers.get("cache-control")).toBe("no-store");
    expect(cache.expired).toEqual(["pos:panel-menu:marina"]);
  });

  it("kasanın anahtarı 403, gövde ayrıştırılmadan; hiçbir işaret düşmez", async () => {
    const r = await mark("lafpos", { branch: "marina" });
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ error: "forbidden" });
    // Bozuk gövde de 403 (400 değil): gövdeye hiç bakılmaz
    const bad = await mark("lafpos", null, "{bozuk");
    expect(bad.status).toBe(403);
    expect(cache.expired).toEqual([]);
  });

  it("kasanın önceki anahtarı da 403", async () => {
    const OLD = "lafpos-old-key-for-tests-0123456789-abcdef";
    process.env.LAFPOS_SYNC_SECRET =
      "lafpos-new-key-for-tests-0123456789-abcdef";
    process.env.LAFPOS_SYNC_SECRET_ONCEKI = OLD;
    const { POST } = await import("@/app/api/panel/menu/mark/route");
    const url = new URL("/api/panel/menu/mark", BASE);
    const raw = JSON.stringify({ branch: "marina" });
    const res = await POST(
      new Request(url, {
        method: "POST",
        headers: signedHeaders(OLD, "POST", url, raw),
        body: raw,
      }),
    );
    expect(res.status).toBe(403);
  });

  it("imzasız ya da yanlış imzalı 401", async () => {
    const { POST } = await import("@/app/api/panel/menu/mark/route");
    const raw = JSON.stringify({ branch: "marina" });
    const plain = await POST(
      new Request(`${BASE}/api/panel/menu/mark`, { method: "POST", body: raw }),
    );
    expect(plain.status).toBe(401);
    expect(await plain.json()).toEqual({ error: "unauthorized" });
    // Başka gövdeye atılmış imza
    const url = new URL("/api/panel/menu/mark", BASE);
    const moved = await POST(
      new Request(url, {
        method: "POST",
        headers: signedHeaders(
          PANEL_KEY,
          "POST",
          url,
          JSON.stringify({ branch: "tuzla" }),
        ),
        body: raw,
      }),
    );
    expect(moved.status).toBe(401);
    expect(cache.expired).toEqual([]);
  });

  it("panelin anahtarı yoksa 503 not_configured (kasanınki olsa da)", async () => {
    delete process.env.KARAOKE_SYNC_SECRET;
    const r = await mark("panel", { branch: "marina" });
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: "not_configured" });
  });

  it("bilinmeyen ya da bozuk şube 400 field: branch", async () => {
    for (const branch of ["ankara", "Marina", "m", 7, ["marina"]]) {
      const r = await mark("panel", { branch });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "invalid", field: "branch" });
    }
    expect(cache.expired).toEqual([]);
  });

  it("SITE_BRANCHES'a eklenen şube işaretlenir", async () => {
    process.env.SITE_BRANCHES = "tuzla,marina,kadikoy";
    const r = await mark("panel", { branch: "kadikoy" });
    expect(r.status).toBe(200);
    expect(cache.expired).toEqual(["pos:panel-menu:kadikoy"]);
  });

  it("şube söylenmezse panelin varsayılanı (Tuzla); bilinmeyen alan yok sayılır", async () => {
    const r = await mark("panel", { at: "2026-11-29T09:00:00Z" });
    expect(r.status).toBe(200);
    expect(cache.expired).toEqual(["pos:panel-menu:tuzla"]);
  });

  it("bozuk gövde 400 field: body; 1 KB'tan büyük 413", async () => {
    for (const raw of ["{bozuk", "[]", '"marina"', "null"]) {
      const r = await mark("panel", null, raw);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "invalid", field: "body" });
    }
    const big = await mark("panel", {
      branch: "marina",
      pad: "x".repeat(1100),
    });
    expect(big.status).toBe(413);
    expect(big.body).toEqual({ error: "too_large" });
    expect(cache.expired).toEqual([]);
  });
});

describe("GET /api/pos/orders/version: `panel` alanı", () => {
  it("işaret yalnız adı geçen şubede oynar; öteki alanlar aynı kalır", async () => {
    await settle();
    const marina1 = await version("marina");
    const tuzla1 = await version("tuzla");
    expect(typeof marina1.panel).toBe("string");
    expect(typeof tuzla1.panel).toBe("string");
    expect(marina1.panel).not.toBe(tuzla1.panel);
    // Durdukça aynı
    expect((await version("marina")).panel).toBe(marina1.panel);

    vi.setSystemTime(Date.now() + MIN);
    expect((await mark("panel", { branch: "marina" })).status).toBe(200);
    const marina2 = await version("marina");
    const tuzla2 = await version("tuzla");
    expect(marina2.panel).not.toBe(marina1.panel);
    expect(tuzla2.panel).toBe(tuzla1.panel);
    // Eski kasa yalnız bildiği alanları okur: onlar oynamaz
    expect({ ...marina2, panel: "" }).toEqual({ ...marina1, panel: "" });
    expect(tuzla2).toEqual(tuzla1);
    expect(Object.keys(marina2).sort()).toEqual(
      ["karaoke", "menu", "panel", "version"].sort(),
    );

    // Tuzla'nın işareti de yalnız Tuzla'yı oynatır
    expect((await mark("panel", { branch: "tuzla" })).status).toBe(200);
    expect((await version("marina")).panel).toBe(marina2.panel);
    expect((await version("tuzla")).panel).not.toBe(tuzla1.panel);
  });

  it("işaret ve sinyal veritabanına gitmez", async () => {
    await settle();
    await version("marina");
    expect(dbReads()).toBe(0);
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 20_000);
      expect((await mark("panel", { branch: "marina" })).status).toBe(200);
      await version("marina");
      await version("tuzla");
    }
    expect(dbReads()).toBe(0);
  });

  it("menü yazımı (pub:menu) panel işaretini oynatmaz, işaret `menu`'yü oynatmaz", async () => {
    await settle();
    const before = await version("marina");
    cache.expire("pub:menu");
    vi.setSystemTime(Date.now() + MIN);
    const afterMenu = await version("marina");
    expect(afterMenu.panel).toBe(before.panel);
    // `menu` şubenin özetidir: menü değişmediyse özet de aynı
    expect(afterMenu.menu).toBe(before.menu);
    await mark("panel", { branch: "marina" });
    const afterMark = await version("marina");
    expect(afterMark.menu).toBe(before.menu);
    expect(afterMark.panel).not.toBe(before.panel);
  });

  it("aynı istek iki kez: ikisi de 200, zararsız; öteki şube oynamaz", async () => {
    await settle();
    const tuzla = await version("tuzla");
    const marina = await version("marina");
    const { POST } = await import("@/app/api/panel/menu/mark/route");
    const url = new URL("/api/panel/menu/mark", BASE);
    const raw = JSON.stringify({ branch: "marina" });
    const headers = {
      ...signedHeaders(PANEL_KEY, "POST", url, raw),
      "content-type": "application/json",
    };
    const first = await POST(
      new Request(url, { method: "POST", headers, body: raw }),
    );
    const again = await POST(
      new Request(url, { method: "POST", headers, body: raw }),
    );
    expect(first.status).toBe(200);
    expect(again.status).toBe(200);
    const after = await version("marina");
    expect(after.panel).not.toBe(marina.panel);
    expect(typeof after.panel).toBe("string");
    expect(await version("tuzla")).toEqual(tuzla);
    expect(dbReads()).toBe(0);
  });

  it("önbellek yoksa alan yok; işaret yine 200 ve zararsız", async () => {
    cache.on = false;
    expect((await mark("panel", { branch: "marina" })).status).toBe(200);
    const signal = await version("marina");
    expect(signal).not.toHaveProperty("panel");
    expect(signal).not.toHaveProperty("menu");
    expect(typeof signal.version).toBe("string");
  });

  it("kasa başka şubenin sinyalini soramaz (403), işareti okumadan", async () => {
    process.env.LAFPOS_BRANCHES = "marina";
    const { GET } = await import("@/app/api/pos/orders/version/route");
    const res = await GET(
      signed("lafpos", "GET", "/api/pos/orders/version?branch=tuzla"),
    );
    expect(res.status).toBe(403);
    expect(cache.entries.size).toBe(0);
  });
});
