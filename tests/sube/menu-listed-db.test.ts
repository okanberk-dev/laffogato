import { readFileSync } from "node:fs";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Kalemin şubeleri gerçek Postgres'te (Ş-E3, S3, 30 Kas 2026;
// db/migrations/20261130140000_menu_item_listed.sql):
//
// 1. Geri doldurma: panelin açtığı kalemin öteki şubedeki "Tükendi" satırı
//    (S3 öncesi kodun yazdığı biçimde) listesiz olur; kasanın sonradan
//    açtığı ya da açıp yeniden kapattığı satıra, olay kaydı olmayan açılışın
//    satırına dokunulmaz. Önce ve sonra her müşteri yüzü (web, uygulama iki
//    şubede, masa QR'ı) ve kasanın okumasındaki `isActive` aynı. Panelin
//    kendi sonradan yazdığı satır da (aynı yazan, damgası olay kaydından
//    sonra) dokunulmaz. Adım kendi `_migrations` satırına bağlıdır: paket
//    sonraki bir göçle yeniden uygulanınca hiçbir satıra dokunmaz.
// 2. Marina'ya özel kalem (Tuzla'da listesiz): webde ve şubesiz uygulama
//    menüsünde yok; `?branch=marina`'da ve Marina masasında var; panelin
//    okumasında `branches: ["marina"]`.
// 3. Geri alma cümlesi: listesiz satır Tükendi olur (eski kod sütunu
//    okumaz, kalemi satışa çıkarmaz).
//
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/laf_test npm run test:sube
//
// Yerel bir veritabanı ister (satır yazar); yoksa atlanır. Şema
// `npm run db:migrate` ile (ya da db/schema.sql) önceden kurulmuş olmalı.
// Yalnız kendi kalemlerine bakar: aynı veritabanında öteki dosyalar da
// kalem açar.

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
const MIGRATION_NAME = "20261130140000_menu_item_listed.sql";
const MIGRATION = new URL(
  `../../db/migrations/${MIGRATION_NAME}`,
  import.meta.url,
);
const NOW = new Date("2026-12-01T09:00:00.000Z");

function signed(
  key: string,
  method: "GET" | "POST",
  path: string,
  body?: object,
): Request {
  const target = new URL(path, BASE);
  const raw = body === undefined ? "" : JSON.stringify(body);
  return new Request(target, {
    method,
    headers: {
      ...signedHeaders(key, method, target, raw),
      ...(raw ? { "content-type": "application/json" } : {}),
    },
    ...(raw ? { body: raw } : {}),
  });
}

describe.skipIf(!local)("kalemin şubeleri, gerçek Postgres", () => {
  let pool: pg.Pool;
  const tag = `s3${Date.now().toString(36)}`;
  /** Name → id of the items this file opens. */
  const ids = new Map<string, string>();
  const names = {
    /** Opened by the panel, the Marina row untouched since: backfilled. */
    a: `Deneme S3 A ${tag}`,
    /** Marina's till opened it later: Marina's own, left alone. */
    b: `Deneme S3 B ${tag}`,
    /** Opened, then closed again by Marina's till: a real "Tükendi". */
    c: `Deneme S3 C ${tag}`,
    /**
     * Opened by the site's own form (no panel `create` audit row, as when
     * the open's audit row could not be written), closed at Marina by the
     * panel's signed write: the row stays a "Tükendi".
     */
    d: `Deneme S3 D ${tag}`,
    /** Marina-only (P5 writes such rows; here by hand). */
    e: `Deneme S3 E ${tag}`,
    /**
     * Opened by the panel, then opened and closed again at Marina by the
     * same panel actor: written by the open's actor but after its audit
     * row, a real "Tükendi" (only the stamp tells it apart).
     */
    f: `Deneme S3 F ${tag}`,
  };
  const mine = () => [...ids.values()];

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
    process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
    // Ping gitse de yerel, kapalı bir porta: gerçek panele hiçbir istek yok.
    process.env.PANEL_URL = "http://127.0.0.1:9";
    delete process.env.SITE_BRANCHES;
    delete process.env.LAFPOS_BRANCHES;
    pool = new pg.Pool({ connectionString: url });

    const { POST } = await import("@/app/api/panel/menu/items/route");
    const { createMenuItem, NO_BACKDROP } = await import("@/lib/admin/store");
    for (const [key, name] of Object.entries(names)) {
      if (key === "d") {
        const item = await createMenuItem({
          ...NO_BACKDROP,
          categoryKey: "espresso",
          name,
          desc: "",
          priceMinor: 19000,
          priceMinorL: 0,
          hue: "cream",
          image: "",
          tags: [],
          taxRatePct: null,
          allergens: null,
          isActive: true,
          sortOrder: 99,
        });
        ids.set(name, item.id);
        await pool.query(
          `insert into public.menu_item_availability
             ("menuItemId", branch, "isActive", "updatedAt", "updatedBy")
           values ($1, 'marina', false, '2026-11-29T10:00:00.000Z', 'panel:Selin')`,
          [item.id],
        );
        continue;
      }
      const res = await POST(
        signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
          requestId: crypto.randomUUID(),
          actor: "Selin",
          name,
          categoryKey: key === "e" ? "dessert" : "espresso",
          priceMinor: 19000,
        }),
      );
      expect(res.status).toBe(201);
      ids.set(name, (await res.json()).item.id);
    }
  });

  afterAll(async () => {
    await pool?.end();
  });

  const idOf = (name: string) => ids.get(name) ?? "";

  /** Puts the Marina rows back as the code before S3 wrote them. */
  async function beforeS3() {
    await pool.query(
      `update public.menu_item_availability
          set listed = true, "isActive" = false
        where "menuItemId" = any($1) and branch = 'marina'`,
      [
        [
          idOf(names.a),
          idOf(names.b),
          idOf(names.c),
          idOf(names.d),
          idOf(names.f),
        ],
      ],
    );
    // B: Marina's till opened it an hour later.
    await pool.query(
      `update public.menu_item_availability
          set "isActive" = true, "updatedBy" = 'lafpos:Ayşe',
              "updatedAt" = to_char((now() + interval '1 hour') at time zone 'utc',
                                    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        where "menuItemId" = $1 and branch = 'marina'`,
      [idOf(names.b)],
    );
    // C: opened and closed again by Marina's till.
    await pool.query(
      `update public.menu_item_availability
          set "isActive" = false, "updatedBy" = 'lafpos:Ayşe',
              "updatedAt" = to_char((now() + interval '2 hours') at time zone 'utc',
                                    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        where "menuItemId" = $1 and branch = 'marina'`,
      [idOf(names.c)],
    );
    // F: the panel's own later "Tükendi" at Marina (same actor as the open).
    await pool.query(
      `update public.menu_item_availability
          set "isActive" = false, "updatedBy" = 'panel:Selin',
              "updatedAt" = to_char((now() + interval '3 hours') at time zone 'utc',
                                    'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        where "menuItemId" = $1 and branch = 'marina'`,
      [idOf(names.f)],
    );
    // E: Marina-only: listed at Marina (no row), not at Tuzla.
    await pool.query(
      `delete from public.menu_item_availability where "menuItemId" = $1`,
      [idOf(names.e)],
    );
  }

  /**
   * The migration as db:migrate runs it: the body, then its `_migrations`
   * row, in one transaction. The test database was built from
   * db/schema.sql, which already recorded the file, so a first run takes
   * that row out first (other files never see it gone: one transaction).
   */
  async function migrate(first: boolean) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      if (first) {
        await client.query("delete from public._migrations where name = $1", [
          MIGRATION_NAME,
        ]);
      }
      await client.query(readFileSync(MIGRATION, "utf8"));
      await client.query(
        "insert into public._migrations (name) values ($1) on conflict (name) do nothing",
        [MIGRATION_NAME],
      );
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  }

  async function rowsOf() {
    return (
      await pool.query(
        `select "menuItemId", branch, "isActive", listed, "updatedAt", "updatedBy"
           from public.menu_item_availability
          where "menuItemId" = any($1)
          order by "menuItemId", branch`,
        [mine()],
      )
    ).rows as Array<{
      menuItemId: string;
      branch: string;
      isActive: boolean;
      listed: boolean;
      updatedAt: string;
      updatedBy: string;
    }>;
  }

  /** Every face's view of this file's items: names, or id → isActive. */
  async function faces() {
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const { GET } = await import("@/app/api/panel/menu/route");
    const ours = (list: string[]) => list.filter((n) => n.includes(tag)).sort();
    const site = async (branch: string) =>
      ours(
        Object.values(await listMenuForCustomerLive(branch)).flatMap((c) =>
          c.items.map((i) => i.name),
        ),
      );
    const app = async (branch: string) => {
      const { menu } = await readMobileMenu(branch, NOW);
      return menu.categories
        .flatMap((c) => c.items)
        .filter((i) => i.name.includes(tag))
        .sort((x, y) => (x.id < y.id ? -1 : 1));
    };
    const read = async (key: string, query = "") => {
      const body = await (
        await GET(signed(key, "GET", `/api/panel/menu${query}`))
      ).json();
      return Object.fromEntries(
        (body.items as Array<{ id: string; isActive: boolean }>)
          .filter((i) => mine().includes(i.id))
          .map((i) => [i.id, i.isActive]),
      );
    };
    return {
      web: await site("tuzla"),
      qrMarina: await site("marina"),
      appPlain: await app("tuzla"),
      appMarina: await app("marina"),
      panel: await read(PANEL_KEY),
      panelMarina: await read(PANEL_KEY, "?branch=marina"),
      tillMarina: await read(LAFPOS_KEY),
    };
  }

  it("geri doldurma: yalnız açılıştan beri dokunulmamış satır listesiz olur; her yüz aynı görünür; bir kez koşar", async () => {
    await beforeS3();
    // E's Tuzla row comes in the next test: here it is on sale everywhere.
    const before = await faces();
    const rowsBefore = await rowsOf();
    // Today: A, C, D, F closed at Marina; B (and E, rowless yet) open there;
    // all on the web.
    expect(before.web).toEqual(Object.values(names).sort());
    expect(before.qrMarina).toEqual([names.b, names.e].sort());

    await migrate(true);

    const after = await faces();
    expect(after).toEqual(before);
    const rowsAfter = await rowsOf();
    const at = (name: string) =>
      rowsAfter.find(
        (r) => r.menuItemId === idOf(name) && r.branch === "marina",
      );
    const was = (name: string) =>
      rowsBefore.find(
        (r) => r.menuItemId === idOf(name) && r.branch === "marina",
      );
    expect(at(names.a)).toEqual({
      ...was(names.a),
      isActive: true,
      listed: false,
    });
    expect(at(names.b)).toEqual(was(names.b));
    expect(at(names.c)).toEqual(was(names.c));
    expect(at(names.d)).toEqual(was(names.d));
    expect(at(names.f)).toEqual(was(names.f));

    // The till's read tells A apart from a "Tükendi" (C), and the panel's
    // read gives A's branches.
    const { GET } = await import("@/app/api/panel/menu/route");
    const till = await (
      await GET(signed(LAFPOS_KEY, "GET", "/api/panel/menu"))
    ).json();
    const tillItem = (name: string) =>
      (till.items as Array<{ id: string }>).find((i) => i.id === idOf(name));
    expect(tillItem(names.a)).toMatchObject({
      isActive: false,
      listed: false,
      branches: ["tuzla"],
    });
    expect(tillItem(names.c)).toMatchObject({
      isActive: false,
      listed: true,
      branches: ["tuzla", "marina"],
    });

    // Once only: the bundle re-applied by a later migration's deploy
    // leaves every row alone, even one a later writer set back to listed and
    // closed without moving its stamps (as the open left it).
    await migrate(false);
    expect(await rowsOf()).toEqual(rowsAfter);
    await pool.query(
      `update public.menu_item_availability
          set listed = true, "isActive" = false
        where "menuItemId" = $1 and branch = 'marina'`,
      [idOf(names.a)],
    );
    await migrate(false);
    expect(
      (await rowsOf()).find(
        (r) => r.menuItemId === idOf(names.a) && r.branch === "marina",
      ),
    ).toMatchObject({ listed: true, isActive: false });
    // Back as the step left it, for the tests below.
    await pool.query(
      `update public.menu_item_availability
          set listed = false, "isActive" = true
        where "menuItemId" = $1 and branch = 'marina'`,
      [idOf(names.a)],
    );
    expect(await rowsOf()).toEqual(rowsAfter);
  });

  it("Marina'ya özel kalem: webde ve şubesiz uygulamada yok; Marina'nın uygulamasında, masasında ve kasasında var", async () => {
    const e = idOf(names.e);
    await pool.query(
      `insert into public.menu_item_availability
         ("menuItemId", branch, "isActive", "updatedAt", "updatedBy", listed)
       values ($1, 'tuzla', true, '2026-11-30T10:00:00.000Z', 'panel:Selin', false)
       on conflict ("menuItemId", branch) do update
         set listed = false, "isActive" = true`,
      [e],
    );
    const view = await faces();
    expect(view.web).not.toContain(names.e);
    expect(view.appPlain.map((i) => i.id)).not.toContain(e);
    expect(view.appMarina.map((i) => i.id)).toContain(e);
    expect(view.qrMarina).toContain(names.e);
    expect(view.panel[e]).toBe(false);
    expect(view.panelMarina[e]).toBe(true);
    expect(view.tillMarina[e]).toBe(true);

    const { GET } = await import("@/app/api/panel/menu/route");
    const panel = await (
      await GET(signed(PANEL_KEY, "GET", "/api/panel/menu"))
    ).json();
    expect(
      (panel.items as Array<{ id: string }>).find((i) => i.id === e),
    ).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["marina"],
    });

    // A Tuzla order (the web's, the app's without a table) cannot buy it.
    const { listBranchAvailability } =
      await import("@/lib/admin/menu-availability");
    const { soldAtBranch } = await import("@/lib/panel/menu-availability-core");
    const tuzla = await listBranchAvailability("tuzla", [e]);
    const marina = await listBranchAvailability("marina", [e]);
    expect(soldAtBranch({ isActive: true }, tuzla.get(e))).toBe(false);
    expect(soldAtBranch({ isActive: true }, marina.get(e))).toBe(true);
  });

  it("geri alma cümlesi: listesiz satırlar Tükendi olur (eski kod da satmaz)", async () => {
    // The migration's rollback, on this file's items only (other files
    // share the database).
    await pool.query(
      `update public.menu_item_availability
          set "isActive" = false
        where listed = false and "menuItemId" = any($1)`,
      [mine()],
    );
    const rows = await rowsOf();
    for (const r of rows.filter((x) => !x.listed)) {
      expect(r.isActive).toBe(false);
    }
    // The old rule (no `listed`): E is not sold at Tuzla, A not at Marina.
    const old = (id: string, branch: string) => {
      const r = rows.find((x) => x.menuItemId === id && x.branch === branch);
      return r ? r.isActive : true;
    };
    expect(old(idOf(names.e), "tuzla")).toBe(false);
    expect(old(idOf(names.a), "marina")).toBe(false);
  });
});
