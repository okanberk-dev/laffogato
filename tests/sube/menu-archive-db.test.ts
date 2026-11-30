import { readFileSync } from "node:fs";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Menüden kaldır gerçek Postgres'te (M-C1, S4, 30 Kas 2026;
// docs/PANEL-MENU.md "Menüden kaldır"):
//
// 1. Panelin `{id, archived: true}` yazımı: `"archivedAt"` ve bayrak tek
//    UPDATE'te; kalem webde, Marina masasının QR menüsünde, uygulamanın iki
//    şubedeki menüsünde ve sipariş fiyatlamasında (resolveCafeLines, sepet
//    önizlemesi) yok; Marina'nın şube fiyatı satırı silinmez.
// 2. Bayrak yanlışlıkla açılsa da (elle UPDATE) hiçbir müşteri yüzünde ve
//    fiyatlamada yok; panelin okumasında `archived: true`, `onMenu: false`.
// 3. Kaldırılmışta `isActive: true`: panel 409 `archived`, kasa 409
//    `site_closed`; kasanın `archived`'ı 403; yeniden kaldırmak değişiklik
//    yapmaz.
// 4. Geri koyma: her yüzde yeniden, Marina'nın fiyatıyla; olay kaydında
//    `archive` ve `restore`.
// 5. Sil yalnız kaldırılmış kalemi siler (tek ve toplu).
// 6. Göç yeniden koşunca hata vermez ve hiçbir satırı değiştirmez.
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
const MIGRATION = "20261130213000_menu_item_archived.sql";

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

describe.skipIf(!local)("menüden kaldır, gerçek Postgres", () => {
  let pool: pg.Pool;
  const tag = `s4${Date.now().toString(36)}`;
  const names = {
    /** Archived and put back. */
    a: `Deneme S4 A ${tag}`,
    /** Stays on the menu until the delete step. */
    b: `Deneme S4 B ${tag}`,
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
    for (const name of Object.values(names)) {
      const res = await POST(
        signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
          requestId: crypto.randomUUID(),
          actor: "Selin",
          name,
          categoryKey: "dessert",
          priceMinor: 21000,
          // Every branch's (S3b): sold at Tuzla and Marina.
          branches: ["tuzla", "marina"],
        }),
      );
      expect(res.status).toBe(201);
      ids.set(name, (await res.json()).item.id);
    }
    // Marina's own price for A, in force since yesterday.
    await pool.query(
      `insert into public.menu_item_branch_prices
         ("menuItemId", branch, "priceMinor", "priceMinorL", "effectiveFrom", "createdAt", "createdBy")
       values ($1, 'marina', 23000, 0, $2, $2, 'panel:Selin')`,
      [
        idOf(names.a),
        new Date(Date.now() - 86_400_000)
          .toISOString()
          .replace(/\.\d{3}Z$/, ".000Z"),
      ],
    );
  });

  afterAll(async () => {
    delete process.env.LAFPOS_BRANCHES;
    await pool?.end();
  });

  async function stored(id: string) {
    const { rows } = await pool.query(
      `select "isActive", "archivedAt" from public.menu_items where id = $1`,
      [id],
    );
    return (rows[0] ?? null) as {
      isActive: boolean;
      archivedAt: Date | null;
    } | null;
  }

  async function marinaPriceRows(id: string) {
    const { rows } = await pool.query(
      `select "priceMinor" from public.menu_item_branch_prices
        where "menuItemId" = $1 and branch = 'marina'`,
      [id],
    );
    return rows.length;
  }

  /** Every customer face: this file's item names (and Marina's prices). */
  async function faces() {
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const ours = (list: string[]) => list.filter((n) => n.includes(tag)).sort();
    const site = async (branch: string) =>
      Object.values(await listMenuForCustomerLive(branch))
        .flatMap((c) => c.items)
        .filter((i) => i.name.includes(tag));
    const app = async (branch: string) =>
      ours(
        (await readMobileMenu(branch, new Date())).menu.categories.flatMap(
          (c) => c.items.map((i) => i.name),
        ),
      );
    const qr = await site("marina");
    return {
      web: ours((await site("tuzla")).map((i) => i.name)),
      qrMarina: ours(qr.map((i) => i.name)),
      qrMarinaPrice: qr.find((i) => i.name === names.a)?.price ?? null,
      appTuzla: await app("tuzla"),
      appMarina: await app("marina"),
    };
  }

  /** The basket preview's pricing (resolveCafeLines) of one A at `branch`. */
  async function priceA(branch: string) {
    const { previewAppOrderLines } = await import("@/lib/admin/store");
    return previewAppOrderLines(
      [
        {
          menuItemId: idOf(names.a),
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
      RATES,
      branch,
    );
  }

  async function post(key: string, body: object) {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(signed(key, "POST", "/api/panel/menu", body));
    return { status: res.status, body: await res.json() };
  }

  async function panelItem(key: string, id: string) {
    const { GET } = await import("@/app/api/panel/menu/route");
    const body = await (
      await GET(signed(key, "GET", "/api/panel/menu"))
    ).json();
    return (body.items as Array<{ id: string }>).find((i) => i.id === id);
  }

  it("önce: iki kalem her yüzde, fiyatlama satar", async () => {
    const both = [names.a, names.b].sort();
    const view = await faces();
    expect(view.web).toEqual(both);
    expect(view.qrMarina).toEqual(both);
    expect(view.appTuzla).toEqual(both);
    expect(view.appMarina).toEqual(both);
    expect((await priceA("tuzla")).ok).toBe(true);
    const marina = await priceA("marina");
    expect(marina.ok && marina.items[0]?.unitPriceMinor).toBe(23000);
  });

  it("kaldır: archivedAt ve bayrak tek yazımda; hiçbir müşteri yüzünde ve fiyatlamada yok; şube fiyatı satırı durur", async () => {
    const a = idOf(names.a);
    const res = await post(PANEL_KEY, {
      id: a,
      archived: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      id: a,
      archived: true,
      onMenu: false,
      isActive: false,
    });
    const row = await stored(a);
    expect(row?.isActive).toBe(false);
    expect(row?.archivedAt).toBeInstanceOf(Date);
    expect(await marinaPriceRows(a)).toBe(1);

    const view = await faces();
    expect(view.web).toEqual([names.b]);
    expect(view.qrMarina).toEqual([names.b]);
    expect(view.appTuzla).toEqual([names.b]);
    expect(view.appMarina).toEqual([names.b]);
    expect((await priceA("tuzla")).ok).toBe(false);
    expect((await priceA("marina")).ok).toBe(false);
  });

  it("bayrak yanlışlıkla açılsa da satılmaz; panelin ve kasanın okuması kaldırılmış der", async () => {
    const a = idOf(names.a);
    await pool.query(
      `update public.menu_items set "isActive" = true where id = $1`,
      [a],
    );
    const view = await faces();
    expect(view.web).toEqual([names.b]);
    expect(view.qrMarina).toEqual([names.b]);
    expect(view.appTuzla).toEqual([names.b]);
    expect(view.appMarina).toEqual([names.b]);
    expect((await priceA("tuzla")).ok).toBe(false);
    for (const key of [PANEL_KEY, LAFPOS_KEY]) {
      expect(await panelItem(key, a)).toMatchObject({
        archived: true,
        onMenu: false,
        isActive: false,
      });
    }
    await pool.query(
      `update public.menu_items set "isActive" = false where id = $1`,
      [a],
    );
  });

  it("kaldırılmışta Satışa aç: panel 409 archived, kasa 409 site_closed; kasanın archived'ı 403; yeniden kaldırmak değişiklik yapmaz", async () => {
    const a = idOf(names.a);
    const before = await stored(a);
    const panel = await post(PANEL_KEY, {
      id: a,
      isActive: true,
      actor: "Selin",
    });
    expect(panel.status).toBe(409);
    expect(panel.body.error).toBe("archived");
    const till = await post(LAFPOS_KEY, {
      id: a,
      isActive: true,
      actor: "Ayşe",
    });
    expect(till.status).toBe(409);
    expect(till.body.error).toBe("site_closed");
    const forbidden = await post(LAFPOS_KEY, {
      id: a,
      archived: false,
      actor: "Ayşe",
    });
    expect(forbidden).toEqual({
      status: 403,
      body: { error: "forbidden", field: "archived" },
    });
    const again = await post(PANEL_KEY, {
      id: a,
      archived: true,
      actor: "Selin",
    });
    expect(again.status).toBe(200);
    expect(again.body.item).toMatchObject({ archived: true });
    expect(await stored(a)).toEqual(before);
  });

  it("geri koy: her yüzde yeniden, Marina'nın fiyatıyla; olay kaydında archive ve restore", async () => {
    const a = idOf(names.a);
    const res = await post(PANEL_KEY, {
      id: a,
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      archived: false,
      onMenu: true,
      isActive: true,
    });
    expect(await stored(a)).toEqual({ isActive: true, archivedAt: null });
    const both = [names.a, names.b].sort();
    const view = await faces();
    expect(view.web).toEqual(both);
    expect(view.qrMarina).toEqual(both);
    expect(view.appTuzla).toEqual(both);
    expect(view.appMarina).toEqual(both);
    const marina = await priceA("marina");
    expect(marina.ok && marina.items[0]?.unitPriceMinor).toBe(23000);

    const { rows } = await pool.query(
      `select action, actor from public.audit_logs
        where entity = 'menu_item' and "entityId" = $1
          and action in ('archive', 'restore')
        order by "createdAt"`,
      [a],
    );
    expect(rows).toEqual([
      { action: "archive", actor: "panel:Selin" },
      { action: "restore", actor: "panel:Selin" },
    ]);
  });

  it("Sil yalnız kaldırılmış kalemi siler (tek ve toplu)", async () => {
    const { deleteMenuItem, bulkUpdateMenuItems, archiveMenuItem } =
      await import("@/lib/admin/store");
    const b = idOf(names.b);
    expect(await deleteMenuItem(b)).toBe(false);
    expect(await bulkUpdateMenuItems([b], { kind: "delete" })).toEqual({
      updated: 0,
    });
    expect(await stored(b)).not.toBeNull();
    expect(await archiveMenuItem(b)).not.toBeNull();
    // An archived item is no "Satışa aç" either.
    expect(await bulkUpdateMenuItems([b], { kind: "activate" })).toEqual({
      updated: 0,
    });
    expect(await deleteMenuItem(b)).toBe(true);
    expect(await stored(b)).toBeNull();
  });

  it("göç yeniden koşunca hata vermez, hiçbir satır değişmez", async () => {
    const a = idOf(names.a);
    await post(PANEL_KEY, { id: a, archived: true, actor: "Selin" });
    const snapshot = async () =>
      (
        await pool.query(
          `select id, "isActive", "archivedAt", "updatedAt"
             from public.menu_items order by id`,
        )
      ).rows;
    const before = await snapshot();
    const sql = readFileSync(
      new URL(`../../db/migrations/${MIGRATION}`, import.meta.url),
      "utf8",
    );
    await pool.query(sql);
    await pool.query(sql);
    expect(await snapshot()).toEqual(before);
    expect((await stored(a))?.archivedAt).toBeInstanceOf(Date);
  });
});
