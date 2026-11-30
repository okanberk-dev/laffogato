import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Kalemin şubeleri, panelin yazımı gerçek Postgres'te (S3b, 30 Kas 2026;
// docs/PANEL-MENU.md "Kalemin şubeleri" › Yazım):
//
// 1. Kalem açmada `branches: ["marina"]`: Tuzla'da listesiz satır, kalem
//    menüde; webde ve şubesiz uygulama menüsünde yok, `?branch=marina`'da
//    ve Marina masasında var; panelin okumasında `branches: ["marina"]`.
// 2. Kasanın anahtarıyla `isActive: true` listesiz satırı açmaz (409
//    `not_listed`), satır olduğu gibi kalır; kendi Tükendi'sini açar.
// 3. Panelin `{id, branch, listed}` yazımı: satır listelenir ya da
//    listeden çıkar, Satışta / Tükendi yerinde; `expect.listed` 409 `stale`;
//    kasanın anahtarı 403.
// 4. `branch`'sız menüye geri koyma listesiz ana şubeyi listelemez.
// 5. Satışa aç'ta da `expect.listed` (arada listeden çıkan şubede 409
//    `stale`); `branches`'la açılışın tekrarı ilk açılışın yazamadığı
//    Tuzla satırını yazar, sonraki geri koyma Tuzla'yı listelemez.
//
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/laf_test npm run test:sube
//
// Yerel bir veritabanı ister (satır yazar); yoksa atlanır. Şema
// `npm run db:migrate` ile (ya da db/schema.sql) önceden kurulmuş olmalı.
// Yalnız kendi kalemlerine bakar.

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

describe.skipIf(!local)("kalemin şubeleri yazımı, gerçek Postgres", () => {
  let pool: pg.Pool;
  const tag = `s3b${Date.now().toString(36)}`;
  const names = {
    /** Opened for Tuzla (no `branches`): not listed at Marina. */
    a: `Deneme S3b A ${tag}`,
    /** Opened for Marina only (`branches: ["marina"]`). */
    e: `Deneme S3b E ${tag}`,
  };
  const ids = new Map<string, string>();
  const idOf = (name: string) => ids.get(name) ?? "";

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
    for (const [key, name] of Object.entries(names)) {
      const res = await POST(
        signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
          requestId: crypto.randomUUID(),
          actor: "Selin",
          name,
          categoryKey: "dessert",
          priceMinor: 21000,
          ...(key === "e" ? { branches: ["marina"] } : {}),
        }),
      );
      expect(res.status).toBe(201);
      ids.set(name, (await res.json()).item.id);
    }
  });

  afterAll(async () => {
    delete process.env.LAFPOS_BRANCHES;
    await pool?.end();
  });

  async function rowAt(id: string, branch: string) {
    const { rows } = await pool.query(
      `select "isActive", listed, "updatedAt", "updatedBy"
         from public.menu_item_availability
        where "menuItemId" = $1 and branch = $2`,
      [id, branch],
    );
    return (rows[0] ?? null) as {
      isActive: boolean;
      listed: boolean;
      updatedAt: string;
      updatedBy: string;
    } | null;
  }

  async function onMenu(id: string) {
    const { rows } = await pool.query(
      `select "isActive" from public.menu_items where id = $1`,
      [id],
    );
    return (rows[0] as { isActive: boolean } | undefined)?.isActive;
  }

  /** Every customer face: this file's item names. */
  async function faces() {
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const ours = (list: string[]) => list.filter((n) => n.includes(tag)).sort();
    const site = async (branch: string) =>
      ours(
        Object.values(await listMenuForCustomerLive(branch)).flatMap((c) =>
          c.items.map((i) => i.name),
        ),
      );
    const app = async (branch: string) =>
      ours(
        (await readMobileMenu(branch, NOW)).menu.categories.flatMap((c) =>
          c.items.map((i) => i.name),
        ),
      );
    return {
      web: await site("tuzla"),
      qrMarina: await site("marina"),
      appPlain: await app("tuzla"),
      appMarina: await app("marina"),
    };
  }

  async function post(key: string, body: object) {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(signed(key, "POST", "/api/panel/menu", body));
    return { status: res.status, body: await res.json() };
  }

  it("branches ile açılan kalem yalnız Marina'da: webde ve şubesiz uygulamada yok, Marina'nın uygulamasında ve masasında var", async () => {
    const e = idOf(names.e);
    expect(await onMenu(e)).toBe(true);
    expect(await rowAt(e, "tuzla")).toMatchObject({
      listed: false,
      isActive: true,
    });
    expect(await rowAt(e, "marina")).toBeNull();
    // Tuzla's item: as before S3b.
    expect(await rowAt(idOf(names.a), "marina")).toMatchObject({
      listed: false,
    });
    expect(await rowAt(idOf(names.a), "tuzla")).toBeNull();

    const view = await faces();
    expect(view.web).toEqual([names.a]);
    expect(view.appPlain).toEqual([names.a]);
    expect(view.appMarina).toEqual([names.e]);
    expect(view.qrMarina).toEqual([names.e]);

    const { GET } = await import("@/app/api/panel/menu/route");
    const panel = await (
      await GET(signed(PANEL_KEY, "GET", "/api/panel/menu"))
    ).json();
    expect(panel.writes).toMatchObject({ listed: true, createBranches: true });
    expect(
      (panel.items as Array<{ id: string }>).find((i) => i.id === e),
    ).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["marina"],
    });
    const till = await (
      await GET(signed(LAFPOS_KEY, "GET", "/api/panel/menu"))
    ).json();
    expect(
      (till.items as Array<{ id: string }>).find((i) => i.id === e),
    ).toMatchObject({ isActive: true, listed: true });
  });

  it("kasanın Satışa aç'ı listesiz satırı açmaz: 409 not_listed, satır aynı", async () => {
    const a = idOf(names.a);
    const before = await rowAt(a, "marina");
    const res = await post(LAFPOS_KEY, {
      id: a,
      isActive: true,
      actor: "Ayşe",
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("not_listed");
    expect(res.body.item).toMatchObject({ id: a, listed: false });
    expect(await rowAt(a, "marina")).toEqual(before);

    // A till acting for Tuzla, Marina's item there: the same.
    process.env.LAFPOS_BRANCHES = "marina,tuzla";
    const e = idOf(names.e);
    const beforeE = await rowAt(e, "tuzla");
    const tuzla = await post(LAFPOS_KEY, {
      id: e,
      branch: "tuzla",
      isActive: true,
      actor: "Ayşe",
    });
    delete process.env.LAFPOS_BRANCHES;
    expect(tuzla.status).toBe(409);
    expect(tuzla.body.error).toBe("not_listed");
    expect(await rowAt(e, "tuzla")).toEqual(beforeE);
    expect((await faces()).web).toEqual([names.a]);

    // `listed` with the till's key: 403.
    const listed = await post(LAFPOS_KEY, {
      id: a,
      branch: "marina",
      listed: true,
      actor: "Ayşe",
    });
    expect(listed).toEqual({
      status: 403,
      body: { error: "forbidden", field: "listed" },
    });
    expect(await rowAt(a, "marina")).toEqual(before);
  });

  it("panelin listed yazımı: Marina'da listeler, expect.listed tutmazsa 409 stale; Tükendi yerinde kalır", async () => {
    const a = idOf(names.a);
    const stale = await post(PANEL_KEY, {
      id: a,
      branch: "marina",
      listed: true,
      actor: "Selin",
      expect: { listed: true },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("stale");
    expect(await rowAt(a, "marina")).toMatchObject({ listed: false });

    const listed = await post(PANEL_KEY, {
      id: a,
      branch: "marina",
      listed: true,
      actor: "Selin",
      expect: { listed: false },
    });
    expect(listed.status).toBe(200);
    expect(listed.body.item).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["tuzla", "marina"],
    });
    expect(await rowAt(a, "marina")).toMatchObject({
      listed: true,
      isActive: true,
      updatedBy: "panel:Selin",
    });
    expect((await faces()).qrMarina).toEqual([names.a, names.e].sort());

    // Marina's "Tükendi", then off and on its menu: still sold out.
    const closed = await post(LAFPOS_KEY, {
      id: a,
      isActive: false,
      actor: "Ayşe",
    });
    expect(closed.status).toBe(200);
    for (const value of [false, true]) {
      const res = await post(PANEL_KEY, {
        id: a,
        branch: "marina",
        listed: value,
        actor: "Selin",
      });
      expect(res.status).toBe(200);
      expect(await rowAt(a, "marina")).toMatchObject({
        listed: value,
        isActive: false,
      });
    }
    expect((await faces()).qrMarina).toEqual([names.e]);
    // Its own "Tükendi" opens with its own "Satışa aç".
    const reopened = await post(LAFPOS_KEY, {
      id: a,
      isActive: true,
      actor: "Ayşe",
    });
    expect(reopened.status).toBe(200);
    expect((await faces()).qrMarina).toEqual([names.a, names.e].sort());

    // Off Tuzla's menu: gone from the web and the app without a branch.
    const offTuzla = await post(PANEL_KEY, {
      id: a,
      branch: "tuzla",
      listed: false,
      actor: "Selin",
    });
    expect(offTuzla.status).toBe(200);
    expect(offTuzla.body.item).toMatchObject({
      listed: false,
      isActive: false,
      branches: ["marina"],
    });
    const view = await faces();
    expect(view.web).toEqual([]);
    expect(view.appPlain).toEqual([]);
    // Back for the next test.
    await post(PANEL_KEY, {
      id: a,
      branch: "tuzla",
      listed: true,
      actor: "Selin",
    });
    expect((await faces()).web).toEqual([names.a]);
  });

  it("branch'sız menüye geri koyma listesiz ana şubeyi listelemez", async () => {
    const e = idOf(names.e);
    await pool.query(
      `update public.menu_items set "isActive" = false where id = $1`,
      [e],
    );
    const res = await post(PANEL_KEY, {
      id: e,
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      onMenu: true,
      isActive: false,
      listed: false,
      branches: ["marina"],
    });
    expect(await onMenu(e)).toBe(true);
    expect(await rowAt(e, "tuzla")).toMatchObject({ listed: false });
    const view = await faces();
    expect(view.web).toEqual([names.a]);
    expect(view.appPlain).toEqual([names.a]);
    expect(view.appMarina).toContain(names.e);

    // The panel's plain "Satışa aç" (no branch) at Tuzla: 409 not_listed.
    const bare = await post(PANEL_KEY, {
      id: e,
      isActive: true,
      actor: "Selin",
    });
    expect(bare.status).toBe(409);
    expect(bare.body.error).toBe("not_listed");
    expect(await rowAt(e, "tuzla")).toMatchObject({ listed: false });
  });

  it("Satışa aç'ta expect.listed: arada listeden çıkan şubede 409 stale, satır aynı", async () => {
    const a = idOf(names.a);
    // Marina's "Tükendi", then off its menu by another writer.
    expect(
      (await post(LAFPOS_KEY, { id: a, isActive: false, actor: "Ayşe" }))
        .status,
    ).toBe(200);
    expect(
      (
        await post(PANEL_KEY, {
          id: a,
          branch: "marina",
          listed: false,
          actor: "Selin",
        })
      ).status,
    ).toBe(200);
    const stale = await post(PANEL_KEY, {
      id: a,
      branch: "marina",
      isActive: true,
      actor: "Selin",
      expect: { isActive: false, listed: true },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("stale");
    expect(await rowAt(a, "marina")).toMatchObject({
      listed: false,
      isActive: false,
    });
    const fresh = await post(PANEL_KEY, {
      id: a,
      branch: "marina",
      isActive: true,
      actor: "Selin",
      expect: { isActive: false, listed: false },
    });
    expect(fresh.status).toBe(200);
    expect(await rowAt(a, "marina")).toMatchObject({
      listed: true,
      isActive: true,
    });
  });

  it("branches'la açılışın tekrarı eksik Tuzla satırını yazar; sonraki geri koyma Tuzla'yı listelemez", async () => {
    const name = `Deneme S3b F ${tag}`;
    const requestId = crypto.randomUUID();
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const openIt = async () => {
      const res = await POST(
        signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
          requestId,
          actor: "Selin",
          name,
          categoryKey: "dessert",
          priceMinor: 21000,
          branches: ["marina"],
        }),
      );
      return { status: res.status, body: await res.json() };
    };
    const first = await openIt();
    expect(first.status).toBe(201);
    const f = first.body.item.id as string;
    // As if the first open's Tuzla insert had failed: a draft, no row.
    await pool.query(
      `delete from public.menu_item_availability where "menuItemId" = $1 and branch = 'tuzla'`,
      [f],
    );
    await pool.query(
      `update public.menu_items set "isActive" = false where id = $1`,
      [f],
    );
    const again = await openIt();
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      created: false,
      item: { id: f, onMenu: false, branches: ["marina"] },
    });
    expect(await rowAt(f, "tuzla")).toMatchObject({ listed: false });
    expect(await onMenu(f)).toBe(false);

    const reopened = await post(PANEL_KEY, {
      id: f,
      branch: "marina",
      isActive: true,
      actor: "Selin",
    });
    expect(reopened.status).toBe(200);
    expect(await rowAt(f, "tuzla")).toMatchObject({ listed: false });
    const view = await faces();
    expect(view.web).not.toContain(name);
    expect(view.appPlain).not.toContain(name);
    expect(view.appMarina).toContain(name);
  });
});
