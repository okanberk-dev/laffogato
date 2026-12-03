import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Tuzla'nın zamanlı fiyatı gerçek Postgres'te: okuyucuların SQL'i, tabana
// işlemenin tek işlemi (`apply_due_home_price`, db/migrations/
// 20261203130000_apply_due_home_price.sql), aynı anda koşular, işlem
// ortasında hata, işlem sürerken okuyan ve elle yazan, imzalı uç.
//
//   TEST_DATABASE_URL=postgres://localhost/laf_test npm run test:sube-zamanli-fiyat
//
// Yerel, şeması kurulu (`npm run db:migrate`), atılabilir bir veritabanı ister
// (satır, tetikleyici yazar); yoksa atlanır (CI'da atlanır).

const url = process.env.TEST_DATABASE_URL ?? "";
const local = (() => {
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
})();

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";
const MIN = 60_000;
const HOUR = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();
/** Whole seconds: what the panel sends and the table's check takes. */
const sec = (ms: number) => iso(Math.floor(ms / 1000) * 1000);

const RATES = {
  menu: 10,
  karaoke: 20,
  beans: 1,
  pantry: 1,
  gift: 20,
  gear: 20,
  merch: 20,
  shipping: 20,
};
const OPTS = {
  milk: "normal" as const,
  roast: "intense" as const,
  sugar: 0,
  syrup: "none" as const,
  extraShot: false,
  note: "",
};

function signed(
  who: "panel" | "lafpos",
  method: "GET" | "POST",
  path: string,
  body?: object,
) {
  const u = new URL(path, BASE);
  const raw = body === undefined ? "" : JSON.stringify(body);
  const key = who === "panel" ? PANEL_KEY : LAFPOS_KEY;
  return new Request(u, {
    method,
    headers: {
      ...signedHeaders(key, method, u, raw),
      ...(raw ? { "content-type": "application/json" } : {}),
    },
    ...(raw ? { body: raw } : {}),
  });
}

describe.skipIf(!local)("Tuzla'nın zamanlı fiyatı, gerçek Postgres", () => {
  let pool: pg.Pool;
  let sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>;
  const tag = `z${Date.now().toString(36)}`;
  let n = 0;
  const nextId = () => `mnu-${tag}${(n++).toString(36)}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
    process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
    pool = new pg.Pool({ connectionString: url });
    sql = async (text, params = []) =>
      (await pool.query(text, params)).rows as never;
  });

  afterAll(async () => {
    await pool?.end();
  });

  async function item(name: string, m: number, l: number): Promise<string> {
    const id = nextId();
    await sql(
      `insert into public.menu_items (id, "categoryKey", name, "priceMinor", "priceMinorL", "isActive", "sortOrder", "updatedAt")
       values ($1, 'espresso', $2, $3, $4, true, 50, '2026-11-20T08:00:00.000Z')`,
      [id, `${name} ${tag}`, m, l],
    );
    return id;
  }
  async function row(
    id: string,
    branch: string,
    from: string,
    m: number | null,
    l: number,
  ) {
    await sql(
      `insert into public.menu_item_branch_prices ("menuItemId", branch, "priceMinor", "priceMinorL", "effectiveFrom", "createdAt", "createdBy")
       values ($1, $2, $3, $4, $5, $6, 'panel:Test')`,
      [id, branch, m, l, from, iso(Date.now())],
    );
  }
  const base = async (id: string) =>
    (
      await sql<{ priceMinor: number; priceMinorL: number }>(
        `select "priceMinor", "priceMinorL" from public.menu_items where id = $1`,
        [id],
      )
    )[0];
  const applied = async (id: string) =>
    (
      await sql<{ effectiveFrom: string; appliedAt: string | null }>(
        `select "effectiveFrom", "appliedAt" from public.menu_item_branch_prices
          where "menuItemId" = $1 and branch = 'tuzla' order by "effectiveFrom"`,
        [id],
      )
    ).map((r) => r.appliedAt !== null);
  async function unit(
    id: string,
    size: "M" | "L" | "single",
    branch = "tuzla",
  ) {
    const { previewAppOrderLines } = await import("@/lib/admin/store");
    const r = await previewAppOrderLines(
      [{ menuItemId: id, qty: 1, size, options: OPTS }],
      RATES,
      branch,
    );
    return r.ok ? r.items[0]?.unitPriceMinor : null;
  }
  /** A trigger on one item's menu_items UPDATE, dropped by the caller. */
  async function onUpdate(id: string, body: string) {
    await sql(
      `create or replace function public.__zf_${tag}() returns trigger language plpgsql as $$ begin ${body} end $$`,
    );
    await sql(
      `create trigger __zf_${tag} before update on public.menu_items for each row when (new.id = '${id}') execute function public.__zf_${tag}()`,
    );
    return async () => {
      await sql(`drop trigger if exists __zf_${tag} on public.menu_items`);
      await sql(`drop function if exists public.__zf_${tag}()`);
    };
  }

  it("okuyucular işlemeden önce zamanlı fiyatı verir; işleme tek kez, L 0 tabanın L'si", async () => {
    const { listBranchPrices } = await import("@/lib/admin/menu-branch-prices");
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    const now = Date.now();
    const A = await item("Latte", 13000, 15000);
    const B = await item("Cake", 18000, 0);
    await row(A, "tuzla", iso(now - HOUR), 14000, 16000);
    await row(A, "tuzla", iso(now + HOUR), 15000, 0);
    await row(B, "marina", iso(now - 2 * HOUR), 19000, 0);
    await row(B, "tuzla", iso(now - HOUR), 18500, 0);

    const tz = await listBranchPrices("tuzla", [A, B], { pendingOnly: true });
    expect(tz.every((r) => r.branch === "tuzla" && !r.appliedAt)).toBe(true);
    expect(tz).toHaveLength(3);
    const mr = await listBranchPrices("marina", [A, B], {
      withPendingHome: true,
    });
    expect(mr).toHaveLength(4);

    expect(await unit(A, "L")).toBe(16000);
    expect(await unit(A, "M")).toBe(14000);
    expect(await unit(A, "L", "marina")).toBe(16000);
    // Marina'nın kendi satırı Tuzla'nın yeni tabanından önce gelir.
    expect(await unit(B, "single", "marina")).toBe(19000);
    expect(await unit(B, "single")).toBe(18500);
    const mob = await readMobileMenu("tuzla", new Date());
    const mA = mob.menu.categories
      .flatMap((c) => c.items)
      .find((i) => i.id === A);
    expect(mA).toMatchObject({ priceMinor: 14000, priceLargeMinor: 16000 });
    const web = Object.values(await listMenuForCustomerLive("tuzla"))
      .flatMap((c) => c.items)
      .find((i) => i.name === `Latte ${tag}`);
    expect(web?.price).toContain("140");

    const first = await applyDueHomePrices(new Date(), [A, B]);
    expect(first.filter((r) => r.written)).toHaveLength(2);
    expect(await base(A)).toEqual({ priceMinor: 14000, priceMinorL: 16000 });
    expect(await base(B)).toEqual({ priceMinor: 18500, priceMinorL: 0 });
    expect(await applied(A)).toEqual([true, false]);
    expect(await applyDueHomePrices(new Date(), [A, B])).toEqual([]);
    expect(await unit(A, "L")).toBe(16000);
    // L 0: tabanın L'si kalır.
    const C = await item("Mocha", 13000, 15000);
    await row(C, "tuzla", iso(now - MIN), 13500, 0);
    await applyDueHomePrices(new Date(), [C]);
    expect(await base(C)).toEqual({ priceMinor: 13500, priceMinorL: 15000 });
    const audits = await sql<{ actor: string; payload: unknown }>(
      `select actor, payload from public.audit_logs where "entityId" = $1`,
      [A],
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actor: "panel:Test",
      payload: expect.objectContaining({
        priceMinor: 14000,
        priceMinorL: 16000,
        branch: "tuzla",
        scheduledFrom: iso(now - HOUR),
      }),
    });
  });

  it("aynı anda üç koşu: tek yazım, tek olay kaydı; en yeni satır", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    const now = Date.now();
    const D = await item("Flat", 13000, 15000);
    await row(D, "tuzla", iso(now - 2 * HOUR), 13500, 0);
    await row(D, "tuzla", iso(now - HOUR), 14500, 0);
    const runs = await Promise.all([
      applyDueHomePrices(new Date(), [D]),
      applyDueHomePrices(new Date(), [D]),
      applyDueHomePrices(new Date(), [D]),
    ]);
    expect(runs.flat().filter((r) => r.written)).toHaveLength(1);
    expect(await base(D)).toEqual({ priceMinor: 14500, priceMinorL: 15000 });
    expect(await applied(D)).toEqual([true, true]);
    const audits = await sql(
      `select 1 from public.audit_logs where "entityId" = $1`,
      [D],
    );
    expect(audits).toHaveLength(1);
  });

  it("farklı saatli iki koşu: eski satır hiçbir sırada yenisinin üstüne yazılmaz", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    const now = Date.now();
    const r1 = iso(now - 2 * MIN);
    const r2 = iso(now - MIN);
    for (const order of ["parallel", "new-first", "old-first"] as const) {
      const E = await item(`Cortado ${order}`, 13000, 0);
      await row(E, "tuzla", r1, 13500, 0);
      await row(E, "tuzla", r2, 14500, 0);
      // A: yalnız r1'in geldiği saat; B: ikisinin de.
      const A = () => applyDueHomePrices(new Date(Date.parse(r1) + 1000), [E]);
      const B = () => applyDueHomePrices(new Date(now), [E]);
      if (order === "parallel") await Promise.all([A(), B()]);
      else if (order === "new-first") await B().then(A);
      else await A().then(B);
      expect(await base(E)).toEqual({ priceMinor: 14500, priceMinorL: 0 });
      expect(await applied(E)).toEqual([true, true]);
    }
  });

  it("işlem ortasında hata: hiçbir şey yazılmaz, satır bekler, okuyucular zamanlı fiyatı verir, sonra işlenir", async () => {
    const { applyDueHomePrices, safeApplyDueHomePrices } =
      await import("@/lib/admin/home-prices");
    const F = await item("Ristretto", 13000, 0);
    await row(F, "tuzla", iso(Date.now() - 10_000), 16000, 0);
    expect(await unit(F, "single")).toBe(16000);
    const drop = await onUpdate(F, "raise exception 'transient';");
    const log = console.error;
    console.error = () => {};
    try {
      expect(await safeApplyDueHomePrices(new Date(), [F])).toEqual([]);
    } finally {
      console.error = log;
      await drop();
    }
    expect(await applied(F)).toEqual([false]);
    expect(await base(F)).toEqual({ priceMinor: 13000, priceMinorL: 0 });
    expect(await unit(F, "single")).toBe(16000);
    const again = await applyDueHomePrices(new Date(), [F]);
    expect(again.filter((r) => r.written)).toHaveLength(1);
    expect(await base(F)).toEqual({ priceMinor: 16000, priceMinorL: 0 });
  });

  it("işlem sürerken: başka bağlantı eski tabanı değil zamanlı fiyatı görür; elle yazım bekler ve kazanır", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    const G = await item("Cappuccino", 13000, 0);
    await row(G, "tuzla", iso(Date.now() - 5000), 17000, 0);
    const drop = await onUpdate(G, "perform pg_sleep(1); return new;");
    try {
      const fold = applyDueHomePrices(new Date(), [G]);
      await new Promise((r) => setTimeout(r, 400));
      // The fold holds the item's row; its marks are not committed yet.
      expect(await applied(G)).toEqual([false]);
      expect(await unit(G, "single")).toBe(17000);
      // A manual base write now waits for the fold, then lands over it.
      const manual = setMenuItemSaleFields(G, { priceMinor: 20000 });
      await fold;
      await manual;
    } finally {
      await drop();
    }
    expect(await base(G)).toEqual({ priceMinor: 20000, priceMinorL: 0 });
    expect(await applied(G)).toEqual([true]);
    expect(await unit(G, "single")).toBe(20000);
  });

  it("imzalı uç: okuma işler; Tuzla'ya yazım, tekrar, şubesiz 400, iptal, Hemen, işlenmişten eski 409", async () => {
    const { GET, POST } = await import("@/app/api/panel/menu/route");
    const now = Date.now();
    const H = await item("Macchiato", 13000, 15000);
    await row(H, "tuzla", iso(now - MIN), 13900, 0);
    const g = await GET(signed("panel", "GET", "/api/panel/menu?branch=tuzla"));
    expect(g.status).toBe(200);
    const gb = await g.json();
    expect(gb.writes.homeBranchPrice).toBe(true);
    expect(gb.items.find((i: { id: string }) => i.id === H)).toMatchObject({
      priceMinor: 13900,
      priceMinorL: 15000,
    });
    expect(await base(H)).toEqual({ priceMinor: 13900, priceMinorL: 15000 });

    const later = sec(now + 2 * HOUR);
    const body = {
      id: H,
      branch: "tuzla",
      actor: "Ayşe",
      branchPrice: {
        priceMinor: 14200,
        priceMinorL: 16200,
        effectiveFrom: later,
      },
    };
    const p1 = await POST(signed("panel", "POST", "/api/panel/menu", body));
    expect(p1.status).toBe(200);
    const b1 = await p1.json();
    expect(b1.item).toMatchObject({ priceMinor: 13900 });
    expect(
      b1.branchPrices.map((r: { appliedAt: unknown }) => r.appliedAt),
    ).toEqual([expect.any(String), null]);
    const p2 = await POST(signed("panel", "POST", "/api/panel/menu", body));
    expect(p2.status).toBe(200);
    expect(await p2.json()).toEqual(b1);
    const { branch: _b, ...noBranch } = body;
    void _b;
    const p3 = await POST(signed("panel", "POST", "/api/panel/menu", noBranch));
    expect(p3.status).toBe(400);
    expect(await p3.json()).toEqual({ error: "invalid", field: "branch" });
    const c1 = await POST(
      signed("panel", "POST", "/api/panel/menu", {
        id: H,
        branch: "tuzla",
        actor: "Ayşe",
        branchPrice: { effectiveFrom: later, cancel: true },
      }),
    );
    expect(c1.status).toBe(200);
    expect((await c1.json()).branchPrices).toHaveLength(1);

    const hemen = sec(Date.now() - 1000);
    const hemenBody = {
      id: H,
      branch: "tuzla",
      actor: "Ayşe",
      branchPrice: { priceMinor: 14400, effectiveFrom: hemen },
    };
    const h1 = await POST(
      signed("panel", "POST", "/api/panel/menu", hemenBody),
    );
    expect(h1.status).toBe(200);
    expect((await h1.json()).item).toMatchObject({ priceMinor: 14400 });
    expect(await base(H)).toEqual({ priceMinor: 14400, priceMinorL: 15000 });
    const h2 = await POST(
      signed("panel", "POST", "/api/panel/menu", hemenBody),
    );
    expect(h2.status).toBe(200);

    // Within the five minutes, earlier than the row just folded in.
    const earlier = sec(Date.now() - 2 * MIN);
    const h3 = await POST(
      signed("panel", "POST", "/api/panel/menu", {
        id: H,
        branch: "tuzla",
        actor: "Ayşe",
        branchPrice: { priceMinor: 15500, effectiveFrom: earlier },
      }),
    );
    expect(h3.status).toBe(409);
    const h3b = await h3.json();
    expect(h3b.error).toBe("stale");
    expect(h3b.item).toMatchObject({ priceMinor: 14400 });
    expect(await base(H)).toEqual({ priceMinor: 14400, priceMinorL: 15000 });
    expect(
      await sql(
        `select 1 from public.menu_item_branch_prices where "menuItemId" = $1 and "effectiveFrom" = $2`,
        [H, earlier],
      ),
    ).toHaveLength(0);

    // Marina'nın kasası: kendi satırı yok, Tuzla'nın tabanı.
    const gl = await GET(
      signed("lafpos", "GET", "/api/panel/menu?branch=marina"),
    );
    const gle = (await gl.json()).items.find((i: { id: string }) => i.id === H);
    expect(gle).toMatchObject({
      priceMinor: 14400,
      basePriceMinor: 14400,
      priceFrom: null,
    });
  });
});
