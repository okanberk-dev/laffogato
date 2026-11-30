import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  itemAtBranch,
  itemsSoldAtBranch,
  listedBranches,
  notListedBranches,
  notListedByItem,
  planAvailabilityWrite,
  soldAtBranch,
  soldOutBranches,
  type BranchAvailability,
} from "@/lib/panel/menu-availability-core";
import {
  PANEL_MENU_VERSION,
  PANEL_MENU_WRITES,
  toPanelMenuItem,
} from "@/lib/panel/menu-link-core";

// Kalemin şubeleri (Ş-E3, S3, 30 Kas 2026; db/migrations/
// 20261130140000_menu_item_listed.sql, docs/PANEL-MENU.md "Kalemin
// şubeleri"): `menu_item_availability.listed`. Kural (menu-availability-core
// `soldAtBranch`), panelin okumasında `listed` ve `branches`, yazımın
// listesiz kalemdeki davranışı, uygulamanın menüsü (biçim ve bayt aynı;
// Marina'ya özel kalem şubesiz yanıtta yok). Veri katmanı taklit; gerçek
// Postgres'te geri doldurma ve müşteri yüzleri: menu-listed-db.test.ts.

const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  listMenuItems: vi.fn(),
  listProducts: vi.fn(),
  getSettings: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso", "dessert"],
  MENU_CATEGORY_LABELS: { espresso: "Espresso", dessert: "Tatlılar" },
}));
const availability = vi.hoisted(() => ({
  getBranchAvailability: vi.fn(),
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({
  listBranchPrices: vi.fn(),
  insertBranchPrice: vi.fn(),
  deleteFutureBranchPrice: vi.fn(),
}));
const audit = vi.hoisted(() => ({ safeAudit: vi.fn() }));

vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/menu-panel-images", () => panelImages);
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);
vi.mock("@/lib/admin/audit", () => audit);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";

function signed(
  who: "panel" | "lafpos",
  method: "GET" | "POST",
  path: string,
  body?: object,
): Request {
  const url = new URL(path, BASE);
  const raw = body === undefined ? "" : JSON.stringify(body);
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

const STAMP = "2026-11-20T08:00:00.000Z";

/** Sold at both branches (no row). */
const latte = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: STAMP,
};
/** Opened by the panel for Tuzla (29 Kas 2026): not listed at Marina. */
const pistachio = {
  id: "mnu-0101",
  name: "Fıstıklı Latte",
  categoryKey: "espresso",
  priceMinor: 19000,
  priceMinorL: 21000,
  isActive: true,
  sortOrder: 2,
  updatedAt: STAMP,
};
/** Marina-only (P5 writes such rows; here by hand): not listed at Tuzla. */
const marinaCake = {
  id: "mnu-0102",
  name: "Marina Cheesecake",
  categoryKey: "dessert",
  priceMinor: 21000,
  priceMinorL: 0,
  isActive: true,
  sortOrder: 1,
  updatedAt: STAMP,
};
/** Sold out at Marina (a real "Tükendi"). */
const cake = {
  id: "mnu-0059",
  name: "Cheesecake",
  categoryKey: "dessert",
  priceMinor: 18000,
  priceMinorL: 0,
  isActive: true,
  sortOrder: 2,
  updatedAt: STAMP,
};

const row = (
  menuItemId: string,
  branch: string,
  isActive: boolean,
  listed?: boolean,
): BranchAvailability =>
  ({
    menuItemId,
    branch,
    isActive,
    updatedAt: "2026-11-29T10:00:00.000Z",
    updatedBy: "panel:Selin",
    ...(listed === undefined ? {} : { listed }),
  }) as BranchAvailability;

/** The rows a database holds: today's (a "Tükendi"), and S3's not listed. */
let rows: BranchAvailability[] = [];

const env = { ...process.env };

beforeEach(() => {
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.LAFPOS_SYNC_SECRET_ONCEKI;
  delete process.env.LAFPOS_BRANCHES;
  delete process.env.SITE_BRANCHES;
  for (const group of [store, availability, prices, audit, panelImages]) {
    for (const fn of Object.values(group)) {
      if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
    }
  }
  rows = [
    row(pistachio.id, "marina", true, false),
    row(marinaCake.id, "tuzla", true, false),
    row(cake.id, "marina", false, true),
  ];
  const items = [latte, pistachio, marinaCake, cake];
  store.listMenuItemsForPanel.mockImplementation(async () =>
    items.map((i) => ({ ...i })),
  );
  store.getMenuItemForPanel.mockImplementation(
    async (id: string) => items.find((i) => i.id === id) ?? null,
  );
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  store.setMenuItemSaleFields.mockResolvedValue({});
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
  prices.listBranchPrices.mockResolvedValue([]);
  audit.safeAudit.mockResolvedValue(true);
  availability.listBranchAvailability.mockImplementation(
    async (branch: string, ids?: string[]) =>
      new Map(
        rows
          .filter(
            (r) => r.branch === branch && (!ids || ids.includes(r.menuItemId)),
          )
          .map((r) => [r.menuItemId, r]),
      ),
  );
  availability.getBranchAvailability.mockImplementation(
    async (id: string, branch: string) =>
      rows.find((r) => r.menuItemId === id && r.branch === branch) ?? null,
  );
  availability.listNotListedRows.mockImplementation(async (ids?: string[]) =>
    rows.filter(
      (r) => r.listed === false && (!ids || ids.includes(r.menuItemId)),
    ),
  );
  availability.writeBranchAvailability.mockImplementation(
    async (
      menuItemId: string,
      branch: string,
      isActive: boolean,
      updatedBy: string,
    ) => {
      const written = {
        menuItemId,
        branch,
        isActive,
        updatedAt: "2026-11-30T10:00:00.000Z",
        updatedBy,
        listed: true,
      };
      rows = [
        ...rows.filter(
          (r) => !(r.menuItemId === menuItemId && r.branch === branch),
        ),
        written,
      ];
      return { ok: true, row: written };
    },
  );
});

afterEach(() => {
  process.env = { ...env };
});

describe("kural: menüde, şubede listeli ve şubede tükenmemiş", () => {
  const item = { id: "x", isActive: true, updatedAt: STAMP };

  it("satır yoksa ya da `listed` yoksa bugünkü kural; listesiz satış dışı", () => {
    expect(soldAtBranch(item, null)).toBe(true);
    // An older row (before the column): read as listed.
    expect(soldAtBranch(item, { isActive: true })).toBe(true);
    expect(soldAtBranch(item, { isActive: false })).toBe(false);
    expect(soldAtBranch(item, { isActive: true, listed: true })).toBe(true);
    // Not listed: not sold, whatever "Satışta" says.
    expect(soldAtBranch(item, { isActive: true, listed: false })).toBe(false);
    expect(soldAtBranch(item, { isActive: false, listed: false })).toBe(false);
    expect(
      soldAtBranch({ isActive: false }, { isActive: true, listed: true }),
    ).toBe(false);
  });

  it("itemAtBranch `listed` taşır; itemsSoldAtBranch listesizi atar", () => {
    expect(itemAtBranch(item, row("x", "marina", true, false))).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
    });
    expect(itemAtBranch(item, null)).toMatchObject({
      isActive: true,
      listed: true,
    });
    const list = [
      { id: "a", isActive: true },
      { id: "b", isActive: true },
      { id: "c", isActive: true },
    ];
    const byId = new Map([
      ["b", { isActive: true, listed: false }],
      ["c", { isActive: false }],
    ]);
    expect(itemsSoldAtBranch(list, byId).map((i) => i.id)).toEqual(["a"]);
  });

  it("şubeler: bilinen şubeler, listesiz olanlar hariç, sırayla", () => {
    expect(listedBranches(["tuzla", "marina"], undefined)).toEqual([
      "tuzla",
      "marina",
    ]);
    expect(listedBranches(["tuzla", "marina"], new Set(["marina"]))).toEqual([
      "tuzla",
    ]);
    expect(listedBranches(["tuzla", "marina"], ["tuzla", "kadikoy"])).toEqual([
      "marina",
    ]);
    const byItem = notListedByItem([
      row("a", "marina", true, false),
      row("a", "tuzla", false, true),
      row("b", "tuzla", true, false),
    ]);
    expect([...(byItem.get("a") ?? [])]).toEqual(["marina"]);
    expect([...(byItem.get("b") ?? [])]).toEqual(["tuzla"]);
  });

  it("sitenin paneli: listesiz satır Tükendi sayılmaz, ayrı yazılır", () => {
    const itemRows = [
      row("a", "marina", true, false),
      row("a", "kadikoy", false, true),
    ];
    expect(soldOutBranches(itemRows, ["tuzla", "marina", "kadikoy"])).toEqual([
      "kadikoy",
    ]);
    expect(notListedBranches(itemRows, ["tuzla", "marina", "kadikoy"])).toEqual(
      ["marina"],
    );
  });

  it("yazım: listesizi kapatmak hiçbir şey yazmaz; açmak yalnız şubeyi söyleyen panelle listeler (S3b)", () => {
    const unlisted = { isActive: true, listed: false };
    for (const caller of ["panel", "lafpos"] as const) {
      for (const mayList of [false, true]) {
        expect(
          planAvailabilityWrite(
            { onMenu: true, branchRow: unlisted },
            false,
            caller,
            mayList,
          ),
        ).toEqual({ kind: "none" });
      }
      // No right to list (the default): 409 not_listed.
      expect(
        planAvailabilityWrite(
          { onMenu: true, branchRow: unlisted },
          true,
          caller,
        ),
      ).toEqual({ kind: "not_listed" });
    }
    expect(
      planAvailabilityWrite(
        { onMenu: true, branchRow: unlisted },
        true,
        "panel",
        true,
      ),
    ).toEqual({ kind: "branch", isActive: true });
    // LafPOS's key never lists, whatever it says.
    expect(
      planAvailabilityWrite(
        { onMenu: true, branchRow: unlisted },
        true,
        "lafpos",
        true,
      ),
    ).toEqual({ kind: "not_listed" });
    // Off the menu: as before.
    expect(
      planAvailabilityWrite(
        { onMenu: false, branchRow: unlisted },
        true,
        "lafpos",
      ),
    ).toEqual({ kind: "site_closed" });
    expect(
      planAvailabilityWrite(
        { onMenu: false, branchRow: unlisted },
        true,
        "panel",
      ),
    ).toEqual({ kind: "reopen" });
  });
});

async function read(who: "panel" | "lafpos", query = "") {
  const { GET } = await import("@/app/api/panel/menu/route");
  const res = await GET(signed(who, "GET", `/api/panel/menu${query}`));
  expect(res.status).toBe(200);
  const body = await res.json();
  return {
    body,
    byId: new Map(
      (body.items as Array<Record<string, unknown> & { id: string }>).map(
        (i) => [i.id, i],
      ),
    ),
  };
}

describe("GET /api/panel/menu: kalemin şubeleri", () => {
  it("her kalemde `listed` ve `branches`, içerik alanlarının ardında; version 1, writes S3b'nin bayraklarıyla", async () => {
    for (const who of ["panel", "lafpos"] as const) {
      const { body } = await read(who);
      expect(body.version).toBe(1);
      expect(PANEL_MENU_VERSION).toBe(1);
      // S3b announces the panel's write (menu-listed-write.test.ts).
      expect(body.writes).toEqual(PANEL_MENU_WRITES);
      expect(body.writes).toMatchObject({ listed: true, createBranches: true });
      for (const item of body.items as Record<string, unknown>[]) {
        const keys = Object.keys(item);
        // S4's `archived` comes after them (tests/sube/menu-archive.test.ts).
        expect(keys.slice(-8)).toEqual([
          "taxRatePct",
          "image",
          "desc",
          "allergens",
          "tags",
          "listed",
          "branches",
          "archived",
        ]);
      }
    }
  });

  it("panelin okuması (Tuzla): şubeler kalem kalem", async () => {
    const { byId } = await read("panel");
    expect(byId.get(latte.id)).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["tuzla", "marina"],
    });
    expect(byId.get(pistachio.id)).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["tuzla"],
    });
    // Marina-only: on the menu, not Tuzla's.
    expect(byId.get(marinaCake.id)).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["marina"],
    });
    // Sold out at Marina is still Marina's item.
    expect(byId.get(cake.id)).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["tuzla", "marina"],
    });
    // One read of the not listed rows, every branch's.
    expect(availability.listNotListedRows).toHaveBeenCalledWith();
  });

  it("Marina'nın kasası: Tuzla'nın kalemi listesiz (eski kasa isActive:false'u Tükendi okur, bugünkü gibi); gerçek Tükendi listeli", async () => {
    const { body, byId } = await read("lafpos");
    expect(body.branch).toBe("marina");
    expect(byId.get(pistachio.id)).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["tuzla"],
    });
    expect(byId.get(cake.id)).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: true,
    });
    expect(byId.get(marinaCake.id)).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["marina"],
    });
  });

  it("listesiz satır yokken (bugünkü veri) her kalem her şubede listeli, eski alanlar aynı", async () => {
    rows = [row(cake.id, "marina", false)];
    const { byId } = await read("lafpos");
    for (const item of byId.values()) {
      expect(item.listed).toBe(true);
      expect(item.branches).toEqual(["tuzla", "marina"]);
    }
    expect(byId.get(cake.id)).toMatchObject({ isActive: false, onMenu: true });
    expect(byId.get(latte.id)).toMatchObject({ isActive: true, onMenu: true });
  });

  it("SITE_BRANCHES sırası ve bilinmeyen şubenin satırı", async () => {
    process.env.SITE_BRANCHES = "tuzla,marina,kadikoy";
    rows = [
      row(pistachio.id, "marina", true, false),
      row(pistachio.id, "kadikoy", true, false),
      row(latte.id, "ankara", true, false),
    ];
    const { byId } = await read("panel");
    expect(byId.get(pistachio.id)?.branches).toEqual(["tuzla"]);
    expect(byId.get(latte.id)?.branches).toEqual([
      "tuzla",
      "marina",
      "kadikoy",
    ]);
  });

  it("150 kalemde yanıtın büyümesi ölçülür", () => {
    const shaped = (withS3: boolean) =>
      Array.from({ length: 150 }, (_, i) => {
        const item = toPanelMenuItem(
          { ...latte, id: `mnu-${String(i).padStart(4, "0")}` },
          "Espresso",
          {
            taxRatePct: 10,
            image: null,
            branches: i % 10 === 0 ? ["tuzla"] : ["tuzla", "marina"],
          },
        );
        if (withS3) return item;
        const copy: Record<string, unknown> = { ...item };
        delete copy.listed;
        delete copy.branches;
        return copy;
      });
    const before = Buffer.byteLength(JSON.stringify(shaped(false)), "utf8");
    const after = Buffer.byteLength(JSON.stringify(shaped(true)), "utf8");
    console.log(
      `[S3 boyut] 150 kalem: eski ${before} B, yeni ${after} B, fark +${after - before} B`,
    );
    expect(after - before).toBeLessThan(150 * 45);
  });
});

describe("POST /api/panel/menu: listesiz kalem", () => {
  async function post(who: "panel" | "lafpos", body: object) {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(signed(who, "POST", "/api/panel/menu", body));
    return { status: res.status, body: await res.json() };
  }

  it("`listed` kasanın anahtarıyla 403 (S3b; panelin yazımı menu-listed-write.test.ts), hiçbir şey yazılmaz", async () => {
    const res = await post("lafpos", {
      id: pistachio.id,
      branch: "marina",
      listed: true,
      actor: "Selin",
    });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "forbidden", field: "listed" });
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  });

  it("Marina'nın kasası Tükendi derse hiçbir şey yazılmaz (zaten satışta değil)", async () => {
    const res = await post("lafpos", {
      id: pistachio.id,
      isActive: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ isActive: false, listed: false });
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  });

  it("Marina'nın kasasının Satışa aç'ı listesiz kalemi listelemez: 409 not_listed (S3b), hiçbir şey yazılmaz", async () => {
    for (const body of [
      { id: pistachio.id, isActive: true, actor: "Selin" },
      { id: pistachio.id, branch: "marina", isActive: true, actor: "Selin" },
    ]) {
      const res = await post("lafpos", body);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe("not_listed");
      expect(res.body.item).toMatchObject({
        id: pistachio.id,
        isActive: false,
        listed: false,
        branches: ["tuzla"],
      });
    }
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("menüden kalkmış listesiz kalemi panel açınca menüye ve şubenin menüsüne koyar", async () => {
    store.getMenuItemForPanel.mockImplementation(async (id: string) =>
      id === pistachio.id ? { ...pistachio, isActive: false } : null,
    );
    const res = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      pistachio.id,
      { isActive: true },
      { isActive: false },
    );
    expect(availability.writeBranchAvailability).toHaveBeenCalledWith(
      pistachio.id,
      "marina",
      true,
      "panel:Selin",
      expect.objectContaining({ listed: false }),
    );
  });
});

describe("GET /api/mobile/v1/menu: biçim aynı, Marina'ya özel kalem şubesizde yok", () => {
  const menuItem = (it: typeof latte) => ({
    ...it,
    desc: "",
    hue: "cream",
    tags: [],
    allergens: [],
    image: "",
    taxRatePct: null,
  });

  beforeEach(() => {
    store.listMenuItems.mockResolvedValue(
      [latte, pistachio, marinaCake, cake].map(menuItem),
    );
  });

  async function menu(query = "") {
    const { GET } = await import("@/app/api/mobile/v1/menu/route");
    const res = await GET(new Request(`${BASE}/api/mobile/v1/menu${query}`));
    expect(res.status).toBe(200);
    return { text: await res.text(), etag: res.headers.get("etag") };
  }

  const ids = (text: string) =>
    (
      JSON.parse(text) as { categories: { items: { id: string }[] }[] }
    ).categories.flatMap((c) => c.items.map((i) => i.id));

  it("bugünkü veriyle (listesiz satır yok) yanıt bayt bayt aynı: sütunsuz satır ile listed:true satır", async () => {
    // Today's rows as the code before S3 read them (no `listed`), and the
    // same rows after the column (`listed` true, the default).
    const today = [row(cake.id, "marina", false), row(latte.id, "tuzla", true)];
    for (const query of ["", "?branch=tuzla", "?branch=marina"]) {
      rows = today;
      const before = await menu(query);
      rows = today.map((r) => ({ ...r, listed: true }));
      const after = await menu(query);
      expect(after.text).toBe(before.text);
      expect(after.etag).toBe(before.etag);
      // The shape: no field added.
      const body = JSON.parse(after.text);
      expect(Object.keys(body).sort()).toEqual([
        "categories",
        "customization",
        "updatedAt",
      ]);
      expect(after.text).not.toContain('"listed"');
      expect(after.text).not.toContain('"branches"');
    }
    // Today's rule: every item but the one sold out at Marina, everywhere.
    rows = today;
    expect(ids((await menu()).text).sort()).toEqual(
      [latte.id, pistachio.id, marinaCake.id, cake.id].sort(),
    );
    expect(ids((await menu("?branch=marina")).text)).not.toContain(cake.id);
  });

  it("Marina'ya özel kalem: şubesiz ve ?branch=tuzla yanıtta yok, ?branch=marina'da var", async () => {
    const plain = ids((await menu()).text);
    expect(plain).not.toContain(marinaCake.id);
    expect(plain).toContain(pistachio.id);
    expect(ids((await menu("?branch=tuzla")).text)).toEqual(plain);
    const marina = ids((await menu("?branch=marina")).text);
    expect(marina).toContain(marinaCake.id);
    // Tuzla's item the panel opened is not Marina's; the real "Tükendi"
    // is left out as before.
    expect(marina).not.toContain(pistachio.id);
    expect(marina).not.toContain(cake.id);
    expect(marina).toContain(latte.id);
  });

  it("listesiz satır, yazımı olmayan Tükendi ile aynı yanıtı verir (geri doldurma müşteriye görünmez)", async () => {
    // Before the data step: the panel's open wrote a "Tükendi" at Marina.
    rows = [row(pistachio.id, "marina", false)];
    const before = await menu("?branch=marina");
    // After: the same row, not listed and open, stamps unmoved.
    rows = [row(pistachio.id, "marina", true, false)];
    const after = await menu("?branch=marina");
    expect(after.text).toBe(before.text);
    expect(after.etag).toBe(before.etag);
  });
});
