import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Panelden kalem açma gerçek Postgres'te (29 Kas 2026,
// `POST /api/panel/menu/items`): sitenin kendi `createMenuItem`'ı, olay
// kaydındaki `requestId` ile tekrar, açılan kalemin panelin okumasında,
// uygulamanın menüsünde ve sitenin menüsünde görünmesi; kalem ana şubenin
// (Tuzla): Marina'da listesiz doğar (S3; okuma, `?branch=marina` menüsü,
// masa QR'ı).
//
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/laf_test npm run test:sube
//
// Yerel, boş bir veritabanı ister (satır yazar); yoksa atlanır. Şema
// `npm run db:migrate` ile önceden kurulmuş olmalı.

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

describe.skipIf(!local)("panelden kalem açma, gerçek Postgres", () => {
  let pool: pg.Pool;
  const tag = Date.now().toString(36);
  const name = `Deneme Latte ${tag}`;
  const draftName = `Deneme Taslak ${tag}`;
  const requestId = crypto.randomUUID();

  beforeAll(() => {
    process.env.DATABASE_URL = url;
    process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
    process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
    // Ping gitse de yerel, kapalı bir porta: gerçek panele hiçbir istek yok.
    process.env.PANEL_URL = "http://127.0.0.1:9";
    delete process.env.SITE_BRANCHES;
    pool = new pg.Pool({ connectionString: url });
  });

  afterAll(async () => {
    await pool?.end();
  });

  async function rowsNamed(n: string) {
    return (
      await pool.query(
        `select id, name, "categoryKey", "priceMinor", "priceMinorL", "isActive",
                "taxRatePct", hue, image, allergens, "sortOrder"
           from public.menu_items where name = $1`,
        [n],
      )
    ).rows;
  }

  it("açar, tekrarı 200 created:false, başka istekle aynı ad 409; olay kaydı requestId'yi taşır", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const body = {
      requestId,
      actor: "Selin",
      name,
      categoryKey: "espresso",
      priceMinor: 19000,
      priceMinorL: 21000,
      taxRatePct: null,
      onMenu: true,
    };
    const first = await POST(
      signed(PANEL_KEY, "POST", "/api/panel/menu/items", body),
    );
    expect(first.status).toBe(201);
    const opened = await first.json();
    expect(opened.created).toBe(true);
    expect(opened.item).toMatchObject({
      name,
      categoryKey: "espresso",
      priceMinor: 19000,
      priceMinorL: 21000,
      isActive: true,
      onMenu: true,
    });
    expect(opened.item.id).toMatch(/^mnu-\d{4,}$/);

    const [row] = await rowsNamed(name);
    expect(row).toMatchObject({
      id: opened.item.id,
      isActive: true,
      taxRatePct: null,
      hue: "cream",
      image: "",
      allergens: null,
    });
    const audit = (
      await pool.query(
        `select actor, action, payload from public.audit_logs
          where entity = 'menu_item' and "entityId" = $1`,
        [opened.item.id],
      )
    ).rows;
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      actor: "panel:Selin",
      action: "create",
      payload: { requestId, name, via: "panel" },
    });

    const again = await POST(
      signed(PANEL_KEY, "POST", "/api/panel/menu/items", body),
    );
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ item: opened.item, created: false });

    const other = await POST(
      signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
        ...body,
        requestId: crypto.randomUUID(),
        name: `  ${name.toLocaleUpperCase("tr-TR")} `,
      }),
    );
    expect(other.status).toBe(409);
    expect(await other.json()).toMatchObject({
      error: "duplicate_name",
      item: { id: opened.item.id },
    });
    expect(await rowsNamed(name)).toHaveLength(1);

    // Kasanın anahtarı: 403, hiçbir şey yazılmaz.
    const till = await POST(
      signed(LAFPOS_KEY, "POST", "/api/panel/menu/items", {
        ...body,
        requestId: crypto.randomUUID(),
        name: `${name} kasa`,
      }),
    );
    expect(till.status).toBe(403);
    expect(await rowsNamed(`${name} kasa`)).toHaveLength(0);
  });

  it("açılan kalem panelin okumasında, uygulamanın ve sitenin menüsünde; taslak yalnız okumada", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const draft = await POST(
      signed(PANEL_KEY, "POST", "/api/panel/menu/items", {
        requestId: crypto.randomUUID(),
        actor: "Selin",
        name: draftName,
        categoryKey: "dessert",
        priceMinor: 18000,
        onMenu: false,
      }),
    );
    expect(draft.status).toBe(201);
    expect((await draft.json()).item).toMatchObject({
      isActive: false,
      onMenu: false,
    });

    const { GET } = await import("@/app/api/panel/menu/route");
    const read = await (
      await GET(signed(PANEL_KEY, "GET", "/api/panel/menu"))
    ).json();
    const names = (read.items as { name: string }[]).map((i) => i.name);
    expect(names).toContain(name);
    expect(names).toContain(draftName);
    expect(read.homeBranch).toBe("tuzla");
    expect(read.writes.create).toBe(true);
    expect(read.categories[0]).toEqual({ key: "matcha", label: "Matcha Bar" });

    // Uygulamanın menüsü (`/api/mobile/v1/menu`'nün okuması) ve sitenin.
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const { menu } = await readMobileMenu("tuzla", new Date());
    const appNames = JSON.stringify(menu);
    expect(appNames).toContain(name);
    expect(appNames).not.toContain(draftName);
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const site = await listMenuForCustomerLive();
    expect(site.espresso?.items.map((i) => i.name)).toContain(name);
    expect(site.dessert?.items.map((i) => i.name)).not.toContain(draftName);
  });

  it("kalem Marina'da listesiz doğar (S3): şubenin satırı, imzalı okuma, ?branch=marina menüsü, masa QR'ı", async () => {
    const rows = (
      await pool.query(
        `select a.branch, a."isActive", a.listed, a."updatedBy", m.name
           from public.menu_item_availability a
           join public.menu_items m on m.id = a."menuItemId"
          where m.name = any($1)
          order by m.name, a.branch`,
        [[name, draftName]],
      )
    ).rows;
    // Taslak da; Tuzla'nın satırı yok (satışta). S3'ten (30 Kas 2026) beri
    // satır Tükendi değil, listesiz (Marina'nın Tükenenler'i dolmaz).
    // Adın sırasıyla: "Deneme Latte …", "Deneme Taslak …".
    expect(rows).toEqual([
      {
        branch: "marina",
        isActive: true,
        listed: false,
        updatedBy: "panel:Selin",
        name,
      },
      {
        branch: "marina",
        isActive: true,
        listed: false,
        updatedBy: "panel:Selin",
        name: draftName,
      },
    ]);

    const { GET } = await import("@/app/api/panel/menu/route");
    const readAt = async (query: string) =>
      (
        (
          await (
            await GET(signed(PANEL_KEY, "GET", `/api/panel/menu${query}`))
          ).json()
        ).items as { name: string }[]
      ).find((i) => i.name === name);
    expect(await readAt("?branch=marina")).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["tuzla"],
    });
    expect(await readAt("")).toMatchObject({
      isActive: true,
      onMenu: true,
      listed: true,
      branches: ["tuzla"],
    });
    // Marina'nın kasası kendi anahtarıyla da kapalı okur.
    const till = await (
      await GET(signed(LAFPOS_KEY, "GET", "/api/panel/menu"))
    ).json();
    expect(till.branch).toBe("marina");
    expect(
      (till.items as { name: string }[]).find((i) => i.name === name),
    ).toMatchObject({ isActive: false, onMenu: true });

    // Herkese açık menü: `?branch=marina` listesinde yok, şubesizde var.
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const marina = JSON.stringify(
      (await readMobileMenu("marina", new Date())).menu,
    );
    expect(marina).not.toContain(name);
    const tuzla = JSON.stringify(
      (await readMobileMenu("tuzla", new Date())).menu,
    );
    expect(tuzla).toContain(name);
    // Marina masasının QR menüsü şubenin listesini okur.
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const qr = await listMenuForCustomerLive("marina");
    expect(qr.espresso?.items.map((i) => i.name)).not.toContain(name);
  });
});
