import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Ayrı bağlantılarla (her biri kendi pg.Pool'u) satır kilidinin sınaması:
// uygulamanın havuzu tek bağlantılı olduğu için fold-db.test.ts'teki eş
// zamanlı çağrılar kilitte değil havuzda sıraya girer. Yerel, şeması kurulu,
// atılabilir bir veritabanı ister; yoksa (CI'da) atlanır.
const url = process.env.TEST_DATABASE_URL ?? "";
const local = (() => {
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
})();
const iso = (ms: number) => new Date(ms).toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!local)("apply_due_home_price across separate connections", () => {
  const pools: pg.Pool[] = [];
  const conn = () => {
    const p = new pg.Pool({ connectionString: url, max: 1 });
    pools.push(p);
    return p;
  };
  let admin: pg.Pool;
  const tag = `k${Date.now().toString(36)}`;
  let n = 0;
  beforeAll(() => {
    admin = conn();
  });
  afterAll(async () => {
    await Promise.all(pools.map((p) => p.end()));
  });
  const q = async (p: pg.Pool, t: string, a: unknown[] = []) => (await p.query(t, a)).rows;
  async function item(m: number, l: number) {
    const id = `mnu-${tag}${n++}`;
    await q(admin, `insert into public.menu_items (id,"categoryKey",name,"priceMinor","priceMinorL","isActive","sortOrder","updatedAt") values ($1,'espresso',$1,$2,$3,true,70,'')`, [id, m, l]);
    return id;
  }
  async function row(id: string, from: string, m: number, l: number) {
    await q(admin, `insert into public.menu_item_branch_prices ("menuItemId",branch,"priceMinor","priceMinorL","effectiveFrom","createdAt","createdBy") values ($1,'tuzla',$2,$3,$4,$4,'panel:T')`, [id, m, l, from]);
  }
  const fold = (p: pg.Pool, id: string, now: string) =>
    q(p, `select * from public.apply_due_home_price(p_item => $1, p_branch => 'tuzla', p_now => $2, p_applied_at => $2)`, [id, now]);
  const base = async (id: string) => (await q(admin, `select "priceMinor","priceMinorL" from public.menu_items where id=$1`, [id]))[0];
  async function slow(id: string, ms: number) {
    const fn = `__slow_${id.replace(/[^a-z0-9]/g, "")}`;
    await q(admin, `create function public.${fn}() returns trigger language plpgsql as $$ begin perform pg_sleep(${ms / 1000}); return new; end $$`);
    await q(admin, `create trigger ${fn} before update on public.menu_items for each row when (new.id = '${id}' and new."updatedAt" like '20%') execute function public.${fn}()`);
    return async () => {
      await q(admin, `drop trigger ${fn} on public.menu_items`);
      await q(admin, `drop function public.${fn}()`);
    };
  }

  it("different clocks, truly concurrent: A (old now) holds the lock, B (new now) waits, newest wins", async () => {
    const now = Date.now();
    const r1 = iso(now - 120_000);
    const r2 = iso(now - 60_000);
    for (const first of ["A", "B"] as const) {
      const id = await item(13000, 0);
      await row(id, r1, 13500, 0);
      await row(id, r2, 14500, 0);
      const drop = await slow(id, 500);
      const a = conn();
      const b = conn();
      const runA = () => fold(a, id, iso(Date.parse(r1) + 1000));
      const runB = () => fold(b, id, iso(now));
      if (first === "A") {
        const pa = runA();
        await sleep(100);
        const pb = runB();
        await Promise.all([pa, pb]);
      } else {
        const pb = runB();
        await sleep(100);
        const pa = runA();
        await Promise.all([pa, pb]);
      }
      await drop();
      expect(await base(id)).toEqual({ priceMinor: 14500, priceMinorL: 0 });
    }
  });

  it("reader on another connection during the fold sees pending row + old base (resolves to the new price)", async () => {
    const id = await item(13000, 0);
    await row(id, iso(Date.now() - 5000), 17000, 0);
    const drop = await slow(id, 800);
    const f = conn();
    const p = fold(f, id, iso(Date.now()));
    await sleep(200);
    const r = conn();
    const t0 = Date.now();
    const rows = await q(r, `select "appliedAt" from public.menu_item_branch_prices where "menuItemId"=$1`, [id]);
    const items = await q(r, `select "priceMinor" from public.menu_items where id=$1`, [id]);
    expect(items[0].priceMinor).toBe(13000); // not blocked: the old base
    const waited = Date.now() - t0;
    await p;
    await drop();
    expect(rows[0].appliedAt).toBeNull();
    expect(waited).toBeLessThan(300);
  });

  it("manual base write (conditional on the old base, as the admin form / panel expect) during the fold", async () => {
    const id = await item(13000, 0);
    await row(id, iso(Date.now() - 5000), 17000, 0);
    const drop = await slow(id, 600);
    const f = conn();
    const m = conn();
    const p = fold(f, id, iso(Date.now()));
    await sleep(150);
    const t0 = Date.now();
    const upd = await q(m, `update public.menu_items set "priceMinor"=15000, "updatedAt"='x' where id=$1 and "priceMinor"=13000 returning id`, [id]);
    expect(Date.now() - t0).toBeGreaterThan(200); // waited for the fold
    await p;
    await drop();
    expect(upd.length).toBe(0); // stale: guarded write refused
    // plain manual write during the fold waits and wins
    const id2 = await item(13000, 0);
    await row(id2, iso(Date.now() - 5000), 17000, 0);
    const drop2 = await slow(id2, 600);
    const p2 = fold(conn(), id2, iso(Date.now()));
    await sleep(150);
    await q(conn(), `update public.menu_items set "priceMinor"=15000, "updatedAt"='x' where id=$1`, [id2]);
    await p2;
    await drop2();
    expect(await base(id2)).toEqual({ priceMinor: 15000, priceMinorL: 0 });
  });

  it("FK insert of a branch row does not wait on the fold (FOR NO KEY UPDATE)", async () => {
    const id = await item(13000, 0);
    await row(id, iso(Date.now() - 5000), 17000, 0);
    const drop = await slow(id, 600);
    const p = fold(conn(), id, iso(Date.now()));
    await sleep(150);
    const t0 = Date.now();
    await q(conn(), `insert into public.menu_item_branch_prices ("menuItemId",branch,"priceMinor","priceMinorL","effectiveFrom","createdAt","createdBy") values ($1,'marina',15000,0,$2,$2,'panel:T')`, [id, iso(Date.now() + 3_600_000)]);
    const waited = Date.now() - t0;
    await p;
    await drop();
    expect(waited).toBeLessThan(300);
  });

  it("row equal-instant / earlier than applied, L handling, single size, null price", async () => {
    const id = await item(13000, 15000);
    const t = Date.now();
    await row(id, iso(t - 60_000), 14000, 0);
    let r = await fold(admin, id, iso(t));
    expect(await base(id)).toEqual({ priceMinor: 14000, priceMinorL: 15000 });
    await row(id, iso(t - 120_000), 19000, 19500); // earlier than applied
    r = await fold(admin, id, iso(t));
    expect(await base(id)).toEqual({ priceMinor: 14000, priceMinorL: 15000 });
    const s = await item(18000, 0);
    await row(s, iso(t - 60_000), 18500, 0);
    await fold(admin, s, iso(t));
    expect(await base(s)).toEqual({ priceMinor: 18500, priceMinorL: 0 });
    const same = await item(13000, 0);
    await row(same, iso(t - 60_000), 13000, 0);
    r = await fold(admin, same, iso(t));
    expect((r as { written: boolean }[])[0].written).toBe(false);
    // future row untouched
    const fut = await item(13000, 0);
    await row(fut, iso(t + 60_000), 20000, 0);
    expect(await fold(admin, fut, iso(t))).toEqual([]);
    expect(await fold(admin, "mnu-nope", iso(t))).toEqual([]);
  });
});
