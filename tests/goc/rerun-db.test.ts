import { readFileSync } from "node:fs";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Göçlerin yeniden koşusu, gerçek Postgres'te (30 Kas 2026; docs/DATABASE.md
// "Veri göçü bir kez koşar").
//
// Olay: site #311'in yayını yeni bir göç getirdi, uygulama db/schema.sql
// paketinin tamamını yeniden koştu ve 22 Eylül'ün iki ad göçü sahibin o gece
// panelden İngilizce yaptığı 24 kalemi yeniden Türkçeye çevirdi. Bu dosya:
//
// 1. 0922 ad göçleri ilk koşuda adları çevirir; paketin yeniden koşusunda
//    sahibin adına (eski İngilizce adla aynı olsa da) dokunmaz.
// 2. Paketin tamamı yeniden koşunca hiçbir tablonun tek satırı değişmez:
//    her korumalı göcün eşleşeceği satırlar önceden yazılır, öncesi ve
//    sonrası tablo tablo karşılaştırılır (franchise başvuruları dahil).
// 3. Uygulamanın kendi uygulaması (src/lib/db/bootstrap.ts): boş
//    veritabanında her göç koşar ve kaydedilir; var olan veritabanında
//    yalnız kaydı olmayan göç koşar, öncekiler koşmaz; bir göç düşerse
//    hiçbir şey kalmaz.
//
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres npm run test:goc
//
// TEST_DATABASE_URL yerel bir sunucuyu göstermeli; dosya orada kendi geçici
// veritabanlarını açar (goc_<etiket>_*) ve sonunda siler. Yoksa atlanır.

const url = process.env.TEST_DATABASE_URL ?? "";
const local = (() => {
  try {
    return ["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
})();

const BUNDLE = readFileSync(
  new URL("../../db/schema.sql", import.meta.url),
  "utf8",
);
const migrationText = (file: string) =>
  readFileSync(new URL(`../../db/migrations/${file}`, import.meta.url), "utf8");

const NAMES_1 = "20260922120000_turkish_catalogue_names.sql";
const NAMES_2 = "20260922130000_turkish_menu_names_pass2.sql";

const unquote = (s: string) => s.replace(/''/g, "'");

/** [id, Turkish name, old English name] of every menu row the two files rename. */
function menuRenames(): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (const file of [NAMES_1, NAMES_2]) {
    const re =
      /update public\.menu_items\s+set name = '((?:[^']|'')*)'\s+where id = '(mnu-\d+)'\s+and name = '((?:[^']|'')*)'/g;
    for (const m of migrationText(file).matchAll(re)) {
      out.push([m[2], unquote(m[1]), unquote(m[3])]);
    }
  }
  return out;
}

/** [id, Turkish label, old English label] of the six category titles. */
function categoryRenames(): [string, string, string][] {
  const re =
    /update public\.categories set label = '([^']+)' where \(id = '([^']+)' or slug = '[^']+'\) and label = '([^']+)'/g;
  return [...migrationText(NAMES_2).matchAll(re)].map((m) => [
    m[2],
    m[1],
    m[3],
  ]);
}

describe.skipIf(!local)("göçlerin yeniden koşusu, gerçek Postgres", () => {
  const tag = Date.now().toString(36);
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  const created: { name: string; pool: pg.Pool }[] = [];

  /** A new, empty database on the same local server. */
  async function freshDatabase(label: string): Promise<pg.Pool> {
    const name = `goc_${tag}_${label}`;
    await admin.query(`create database ${name}`);
    const target = new URL(url);
    target.pathname = `/${name}`;
    const pool = new pg.Pool({ connectionString: target.toString(), max: 2 });
    created.push({ name, pool });
    return pool;
  }

  async function inTransaction<T>(
    pool: pg.Pool,
    work: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const result = await work(client);
      await client.query("commit");
      return result;
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  }

  /** What the app did on 30 Nov: the whole bundle, in one transaction. */
  const replayBundle = (pool: pg.Pool) =>
    inTransaction(pool, (client) => client.query(BUNDLE));

  /** Every row of every table, one digest per table. */
  async function snapshot(pool: pg.Pool): Promise<Record<string, string>> {
    const tables = (
      await pool.query<{ name: string }>(
        `select tablename as name from pg_tables
          where schemaname = 'public' order by tablename`,
      )
    ).rows.map((r) => r.name);
    const out: Record<string, string> = {};
    for (const table of tables) {
      const res = await pool.query<{ digest: string; n: number }>(
        `select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as digest,
                count(*)::int as n
           from public.${table} t`,
      );
      out[table] = `${res.rows[0].n}:${res.rows[0].digest}`;
    }
    return out;
  }

  async function menuNames(pool: pg.Pool, ids: string[]) {
    const rows = (
      await pool.query<{ id: string; name: string }>(
        "select id, name from public.menu_items where id = any($1) order by id",
        [ids],
      )
    ).rows;
    return Object.fromEntries(rows.map((r) => [r.id, r.name]));
  }

  let bootstrap: typeof import("@/lib/db/bootstrap");
  let schema: typeof import("@/lib/db/schema-sql");

  beforeAll(async () => {
    bootstrap = await import("@/lib/db/bootstrap");
    schema = await import("@/lib/db/schema-sql");
  });

  afterAll(async () => {
    for (const { name, pool } of created) {
      await pool.end();
      await admin.query(`drop database if exists ${name} with (force)`);
    }
    await admin.end();
  });

  it("0922 ad göçleri ilk koşuda çevirir, paketin yeniden koşusunda sahibin adına dokunmaz", async () => {
    const menu = menuRenames();
    const categories = categoryRenames();
    // The two files: 12 + 25 menu items, 6 category titles.
    expect(menu).toHaveLength(37);
    expect(categories).toHaveLength(6);
    const ids = menu.map(([id]) => id);

    const pool = await freshDatabase("names");
    const before = schema.MIGRATIONS.filter((m) => m.name < NAMES_1);
    await inTransaction(pool, (c) =>
      bootstrap.applyMissingMigrations(c, before),
    );

    // The September rows, still carrying the seed's English names.
    for (const [id, , english] of menu) {
      await pool.query(
        `insert into public.menu_items (id, "categoryKey", name) values ($1, 'espresso', $2)`,
        [id, english],
      );
    }
    for (const [id, , english] of categories) {
      await pool.query(
        "insert into public.categories (id, slug, label) values ($1, $1, $2)",
        [id, english],
      );
    }

    // First run (db:migrate's order): the names become Turkish.
    const ran = await inTransaction(pool, (c) =>
      bootstrap.applyMissingMigrations(c, schema.MIGRATIONS),
    );
    expect(ran).toContain(NAMES_1);
    expect(ran).toContain(NAMES_2);
    expect(await menuNames(pool, ids)).toEqual(
      Object.fromEntries(menu.map(([id, turkish]) => [id, turkish])),
    );

    // 30 Nov 00:04: the owner renames them in the panel, some back to the
    // very English name the migration matched on.
    for (const [id, , english] of menu) {
      await pool.query("update public.menu_items set name = $2 where id = $1", [
        id,
        english,
      ]);
    }
    for (const [id, , english] of categories) {
      await pool.query(
        "update public.categories set label = $2 where id = $1",
        [id, english],
      );
    }

    // A deploy that replays the whole bundle (site #311 did) changes none.
    await replayBundle(pool);
    expect(await menuNames(pool, ids)).toEqual(
      Object.fromEntries(menu.map(([id, , english]) => [id, english])),
    );
    const labels = (
      await pool.query<{ id: string; label: string }>(
        "select id, label from public.categories where id = any($1)",
        [categories.map(([id]) => id)],
      )
    ).rows;
    expect(Object.fromEntries(labels.map((r) => [r.id, r.label]))).toEqual(
      Object.fromEntries(categories.map(([id, , english]) => [id, english])),
    );
  });

  it("paketin tamamı yeniden koşunca hiçbir tablonun satırı değişmez", async () => {
    const pool = await freshDatabase("replay");
    await replayBundle(pool); // a hand apply on an empty database
    const q = (text: string, params: unknown[] = []) =>
      pool.query(text, params);
    const emDash = String.fromCharCode(8212);
    const enDash = String.fromCharCode(8211);

    // Rows each guarded data step would match again if it ran.
    for (const [id, , english] of menuRenames()) {
      await q(
        `insert into public.menu_items (id, "categoryKey", name) values ($1, 'espresso', $2)`,
        [id, english],
      );
    }
    for (const [id, , english] of categoryRenames()) {
      await q(
        "insert into public.categories (id, slug, label) values ($1, $1, $2)",
        [id, english],
      );
    }
    // 20260923140000 (nut tag), 20260923230500 (dash), 20261017120000 and
    // 20261124150000 (photos), 20261122090000 (pre-branch sold out).
    await q(
      `insert into public.menu_items (id, "categoryKey", name, tags) values ('mnu-0082', 'extras', 'Alternatif Süt', '[]')`,
    );
    await q(
      `insert into public.menu_items (id, "categoryKey", name, "desc") values ('mnu-0010', 'espresso', 'Cappuccino', $1)`,
      [`Espresso, buharlı süt ve bol köpük ${emDash} eşit üç katman.`],
    );
    await q(
      `insert into public.menu_items (id, "categoryKey", name, image) values ('mnu-0004', 'espresso', 'L''Affogato', '')`,
    );
    await q(
      `insert into public.menu_items (id, "categoryKey", name, image) values ('mnu-0001', 'matcha', 'Matcha Latte', '/owner/matcha.webp')`,
    );
    await q(
      `insert into public.menu_items (id, "categoryKey", name, "isActive") values ('mnu-goc-off', 'dessert', 'Cheesecake', false)`,
    );
    await q(
      `insert into public.audit_logs (id, actor, action, entity, "entityId", payload, "createdAt")
       values ('aud-goc-1', 'panel:Ayşe', 'update', 'menu_item', 'mnu-goc-off', '{"isActive": false, "via": "panel"}', '2026-11-30T00:00:00.000Z')`,
    );

    // 20260922120000, 20260923140000, 20260923230500, 20261019170300.
    await q(
      `insert into public.products (id, slug, name, tags) values
         ('prd-0001', 'sirena', 'Sirena - Espresso Blend', '[]'),
         ('prd-0011', 'cantucci', 'Cantucci - Bronte Pistachio', '[]'),
         ('prd-0002', 'notturna', $1, '[]')`,
      [`Notturna ${emDash} Filtre Lotu`],
    );
    await q(
      `insert into public.products (id, slug, name, "compareAtPriceMinor") values ('prd-0005', 'matcha', 'Uji Matcha', 90000)`,
    );
    await q(
      `delete from public.product_price_history where "productId" = 'prd-0005'`,
    );

    // 20260901180000, 20260901190000, 20260926100000, and the guarded
    // 20260926090000, 20261019150000, 20261019160000.
    await q(
      `insert into public.settings (id, email, address, phone, "weeklyHours", "seoTitle",
                                    "karaokeHourlyMinor", "karaokeNotifyEmail", "taxRates")
       values ('main', 'tuzla@laffogato.it', 'Postane Mah. 29 Ekim Cad.', '+90 216 459 30 60',
               $1, 'L''Affogato - Tuzla', 5000, 'bizimfutbol9@gmail.com', '{"beans": 1}')`,
      [
        JSON.stringify({
          mon: { open: "10:00", close: "23:00", closed: false },
          fri: { open: "10:00", close: "24:00", closed: false },
          sun: { open: "10:00", close: "23:00", closed: false },
        }),
      ],
    );

    // 20260923141000, 20260923230500.
    await q(
      `insert into public.press (id, name, "isActive") values ('press-001', 'Monocle', true)`,
    );
    await q(
      `insert into public.story_timeline (id, year, title) values ('st-goc', '2008', $1)`,
      [`Sicily ${emDash} Bronte pistacchio anlaşması`],
    );
    await q(
      `insert into public.app_posts (id, body) values ('apost-001', $1)`,
      [
        `Hafta içi 09:00${enDash}11:00 arası espresso bazlı içeceklerde ikinci kahve yarı fiyatına.`,
      ],
    );

    // 20261017100000 (manual order source), 20261019150000 (KDV 1 lines).
    await q(
      `insert into public.orders (id, "orderNo", source, items)
       values ('ord-goc-1', 900001, '', '[{"productName": "Kup", "qty": 1, "taxRatePct": 1}]')`,
    );
    await q(
      `insert into public.audit_logs (id, actor, action, entity, "entityId", payload, "createdAt")
       values ('aud-goc-2', 'admin', 'create', 'order', 'ord-goc-1', '{"manual": true}', '2026-11-30T00:00:00.000Z')`,
    );

    // 20261122090000 (a pre-branch LafPOS table code at Tuzla).
    const { generateTableCode } = await import("@/lib/admin/cafe-tables-core");
    const code = generateTableCode();
    await q(
      `insert into public.cafe_tables (id, code, name, branch) values ('tbl-goc', $1, 'M1', 'tuzla')`,
      [code],
    );
    await q(
      `insert into public.audit_logs (id, actor, action, entity, "entityId", payload, "createdAt")
       values ('aud-goc-3', 'lafpos', 'create', 'cafe_table', 'tbl-goc', $1, '2026-11-20T00:00:00.000Z')`,
      [JSON.stringify({ via: "lafpos", code })],
    );

    // 20260826120000 dropped this table on every replay until now.
    await q(
      `insert into public.franchise_applications
         (id, name, email, phone, city, "locationStatus", budget, experience, timeline, "createdAt", "updatedAt")
       values ('frn-0001', 'Ada Yılmaz', 'ada@example.test', '05000000000', 'İzmir',
               'ready', 'undecided', 'none', '0-3', '2026-11-25T10:00:00.000Z', '2026-11-25T10:00:00.000Z')`,
    );

    const before = await snapshot(pool);
    await replayBundle(pool);
    const after = await snapshot(pool);
    expect(after).toEqual(before);
    expect(before.franchise_applications.startsWith("1:")).toBe(true);
  });

  it("bootstrap: boş veritabanında her göç koşar ve kaydedilir", async () => {
    const pool = await freshDatabase("empty");
    expect(await bootstrap.schemaIsFresh(pool)).toBe(false);
    await bootstrap.ensureSchema(pool);
    expect(await bootstrap.schemaIsFresh(pool)).toBe(true);

    const recorded = (
      await pool.query<{ name: string }>(
        "select name from public._migrations order by name",
      )
    ).rows.map((r) => r.name);
    expect(recorded).toEqual(schema.MIGRATION_NAMES);

    // The same schema as a hand apply of db/schema.sql.
    const bundled = await freshDatabase("bundled");
    await replayBundle(bundled);
    const columns = async (p: pg.Pool) =>
      (
        await p.query<{ c: string }>(
          `select table_name || '.' || column_name || ':' || data_type as c
             from information_schema.columns
            where table_schema = 'public'
            order by 1`,
        )
      ).rows.map((r) => r.c);
    expect(await columns(pool)).toEqual(await columns(bundled));
  });

  it("bootstrap: var olan veritabanında yalnız kaydı olmayan göç koşar", async () => {
    const pool = await freshDatabase("existing");
    await bootstrap.ensureSchema(pool);
    const last = schema.MIGRATION_NAMES[schema.MIGRATION_NAMES.length - 1];

    // A deploy brings `last`; the database has everything before it.
    await pool.query("delete from public._migrations where name = $1", [last]);
    // A sentinel only the first migration creates: a replay of the earlier
    // files (the old bootstrap) would put it back.
    await pool.query("drop index public.products_cat_idx");
    await pool.query(
      `insert into public.menu_items (id, "categoryKey", name) values ('mnu-0022', 'ice-coffee', 'Iced Americano')`,
    );
    expect(await bootstrap.schemaIsFresh(pool)).toBe(false);

    await bootstrap.ensureSchema(pool);

    expect(await bootstrap.schemaIsFresh(pool)).toBe(true);
    const lastRow = await pool.query(
      "select 1 from public._migrations where name = $1",
      [last],
    );
    expect(lastRow.rowCount).toBe(1);
    const sentinel = await pool.query<{ present: boolean }>(
      "select to_regclass('public.products_cat_idx') is not null as present",
    );
    expect(sentinel.rows[0].present).toBe(false);
    expect(await menuNames(pool, ["mnu-0022"])).toEqual({
      "mnu-0022": "Iced Americano",
    });

    // Up to date: a second call runs nothing at all.
    await pool.query("drop index if exists public.menu_items_cat_idx");
    await bootstrap.ensureSchema(pool);
    const second = await pool.query<{ present: boolean }>(
      "select to_regclass('public.menu_items_cat_idx') is not null as present",
    );
    expect(second.rows[0].present).toBe(false);
  });

  it("applyMissingMigrations: sırayla, bir kez, kaydederek; düşen göç iz bırakmaz", async () => {
    const pool = await freshDatabase("unit");
    const a = {
      name: "a.sql",
      sql: "create table t (x int); insert into t values (1);",
    };
    const b = { name: "b.sql", sql: "insert into t values (2);" };
    const c = { name: "c.sql", sql: "insert into t values (3);" };
    const bad = {
      name: "d.sql",
      sql: "insert into t values (4); select * from missing_table;",
    };
    const rows = async () =>
      (await pool.query<{ x: number }>("select x from t order by x")).rows.map(
        (r) => r.x,
      );
    const recorded = async () =>
      (
        await pool.query<{ name: string }>(
          "select name from public._migrations order by name",
        )
      ).rows.map((r) => r.name);

    expect(
      await inTransaction(pool, (cl) =>
        bootstrap.applyMissingMigrations(cl, [a, b]),
      ),
    ).toEqual(["a.sql", "b.sql"]);
    expect(await rows()).toEqual([1, 2]);
    expect(await recorded()).toEqual(["a.sql", "b.sql"]);

    expect(
      await inTransaction(pool, (cl) =>
        bootstrap.applyMissingMigrations(cl, [a, b, c]),
      ),
    ).toEqual(["c.sql"]);
    expect(await rows()).toEqual([1, 2, 3]);

    await expect(
      inTransaction(pool, (cl) =>
        bootstrap.applyMissingMigrations(cl, [a, b, c, bad]),
      ),
    ).rejects.toMatchObject({ code: "42P01" });
    expect(await rows()).toEqual([1, 2, 3]);
    expect(await recorded()).toEqual(["a.sql", "b.sql", "c.sql"]);
  });

  it("applyMissingMigrations: kayıtlıdan eski dosya yine koşar, sonda ve uyarıyla", async () => {
    const pool = await freshDatabase("late");
    const a = { name: "a.sql", sql: "create table t (x int);" };
    const b = { name: "b.sql", sql: "insert into t values (2);" };
    const c = { name: "c.sql", sql: "insert into t values (3);" };
    await inTransaction(pool, (cl) =>
      bootstrap.applyMissingMigrations(cl, [a, c]),
    );

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(
        await inTransaction(pool, (cl) =>
          bootstrap.applyMissingMigrations(cl, [a, b, c]),
        ),
      ).toEqual(["b.sql"]);
      expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([
        expect.stringContaining("sıra dışı göç: b.sql"),
      ]);
    } finally {
      warn.mockRestore();
    }
    const order = await pool.query<{ x: number }>(
      "select x from t order by ctid",
    );
    // b ran after c: live order differs from filename order.
    expect(order.rows.map((r) => r.x)).toEqual([3, 2]);
  });
});
