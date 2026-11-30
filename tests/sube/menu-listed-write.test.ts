import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  planListedWrite,
  reopenRowTo,
  type BranchAvailability,
} from "@/lib/panel/menu-availability-core";
import {
  branchesNotListedAtOpen,
  parsePanelMenuCreate,
} from "@/lib/panel/menu-create-core";
import {
  PANEL_MENU_WRITES,
  parsePanelMenuChange,
} from "@/lib/panel/menu-link-core";

// Kalemin şubeleri, panelin yazımı (S3b, 30 Kas 2026; docs/PANEL-MENU.md
// "Kalemin şubeleri" › Yazım): `POST /api/panel/menu` `{id, branch, listed}`
// (yalnız panelin anahtarı, `expect.listed`), kalem açmada `branches`, ve
// güvenlik ön koşulu: kasanın anahtarı listesiz satırı açmaz (409
// `not_listed`), `branch`'sız menüye geri koyma listesiz şubeyi listelemez.
// Veri katmanı bellekte taklit; gerçek Postgres'te: menu-listed-write-db.test.ts.

type AvRow = BranchAvailability;

interface Item {
  id: string;
  name: string;
  categoryKey: string;
  priceMinor: number;
  priceMinorL: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
  [key: string]: unknown;
}

const db = vi.hoisted(() => ({
  items: [] as Item[],
  rows: [] as AvRow[],
  audit: [] as Array<{
    action: string;
    entity: string;
    entityId: string;
    actor: string;
    payload: Record<string, unknown>;
  }>,
  seq: 200,
}));

const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  createMenuItem: vi.fn(),
  listMenuItems: vi.fn(),
  listProducts: vi.fn(),
  getSettings: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso", "dessert"],
  MENU_CATEGORY_LABELS: { espresso: "Espresso", dessert: "Tatlılar" },
  NO_BACKDROP: {
    backdrop: null,
    backdropSource: "auto",
    backdropHex: null,
    photoCutout: false,
    vessel: null,
  },
}));
const availability = vi.hoisted(() => ({
  getBranchAvailability: vi.fn(),
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchAvailability: vi.fn(),
  writeBranchListed: vi.fn(),
  writeBranchNotListed: vi.fn(),
}));
const prices = vi.hoisted(() => ({
  listBranchPrices: vi.fn(),
  insertBranchPrice: vi.fn(),
  deleteFutureBranchPrice: vi.fn(),
}));
const audit = vi.hoisted(() => ({
  safeAudit: vi.fn(),
  listAuditLogs: vi.fn(),
}));

vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/menu-panel-images", () => panelImages);
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);
vi.mock("@/lib/admin/audit", () => audit);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";
const STAMP = "2026-11-20T08:00:00.000Z";
const ROW_STAMP = "2026-11-29T10:00:00.000Z";
const WRITE_STAMP = "2026-11-30T12:00:00.000Z";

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

/** Sold at both branches (no row). */
const latte: Item = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: STAMP,
};
/** Opened by the panel for Tuzla: not listed at Marina. */
const pistachio: Item = {
  id: "mnu-0101",
  name: "Fıstıklı Latte",
  categoryKey: "espresso",
  priceMinor: 19000,
  priceMinorL: 21000,
  isActive: true,
  sortOrder: 2,
  updatedAt: STAMP,
};
/** Marina-only: not listed at Tuzla. */
const marinaCake: Item = {
  id: "mnu-0102",
  name: "Marina Cheesecake",
  categoryKey: "dessert",
  priceMinor: 21000,
  priceMinorL: 0,
  isActive: true,
  sortOrder: 1,
  updatedAt: STAMP,
};
/** Sold out at Tuzla (a real "Tükendi"). */
const cake: Item = {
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
  listed: boolean,
): AvRow => ({
  menuItemId,
  branch,
  isActive,
  updatedAt: ROW_STAMP,
  updatedBy: "panel:Selin",
  listed,
});

const find = (id: string, branch: string) =>
  db.rows.find((r) => r.menuItemId === id && r.branch === branch) ?? null;

function put(next: AvRow) {
  db.rows = [
    ...db.rows.filter(
      (r) => !(r.menuItemId === next.menuItemId && r.branch === next.branch),
    ),
    next,
  ];
}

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
  db.items = [latte, pistachio, marinaCake, cake].map((i) => ({ ...i }));
  db.rows = [
    row(pistachio.id, "marina", true, false),
    row(marinaCake.id, "tuzla", true, false),
    row(cake.id, "tuzla", false, true),
  ];
  db.audit = [];
  db.seq = 200;
  store.listMenuItemsForPanel.mockImplementation(async () =>
    db.items.map((i) => ({ ...i })),
  );
  store.getMenuItemForPanel.mockImplementation(async (id: string) => {
    const it = db.items.find((i) => i.id === id);
    return it ? { ...it } : null;
  });
  store.setMenuItemSaleFields.mockImplementation(
    async (id: string, fields: Partial<Item>, where?: Partial<Item> | null) => {
      const it = db.items.find((i) => i.id === id);
      if (!it) return null;
      if (where?.isActive !== undefined && it.isActive !== where.isActive) {
        return null;
      }
      Object.assign(it, fields, { updatedAt: WRITE_STAMP });
      return { ...it };
    },
  );
  store.createMenuItem.mockImplementation(
    async (input: Record<string, unknown>) => {
      db.seq += 1;
      const it = {
        id: `mnu-${String(db.seq).padStart(4, "0")}`,
        ...input,
        updatedAt: ROW_STAMP,
      } as Item;
      db.items.push(it);
      return { ...it };
    },
  );
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
  prices.listBranchPrices.mockResolvedValue([]);
  audit.safeAudit.mockImplementation(async (input: (typeof db.audit)[0]) => {
    db.audit.push(input);
    return true;
  });
  audit.listAuditLogs.mockImplementation(
    async (filter: { entityId?: string; action?: string }) =>
      db.audit.filter(
        (r) =>
          (!filter.entityId || r.entityId === filter.entityId) &&
          (!filter.action || r.action === filter.action),
      ),
  );
  availability.listBranchAvailability.mockImplementation(
    async (branch: string, ids?: string[]) =>
      new Map(
        db.rows
          .filter(
            (r) => r.branch === branch && (!ids || ids.includes(r.menuItemId)),
          )
          .map((r) => [r.menuItemId, r]),
      ),
  );
  availability.getBranchAvailability.mockImplementation(
    async (id: string, branch: string) => find(id, branch),
  );
  availability.listNotListedRows.mockImplementation(async (ids?: string[]) =>
    db.rows.filter((r) => !r.listed && (!ids || ids.includes(r.menuItemId))),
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
        updatedAt: WRITE_STAMP,
        updatedBy,
        listed: true,
      };
      put(written);
      return { ok: true, row: written };
    },
  );
  availability.writeBranchListed.mockImplementation(
    async (
      menuItemId: string,
      branch: string,
      listed: boolean,
      updatedBy: string,
      seen: AvRow | null,
    ) => {
      const now = find(menuItemId, branch);
      if (
        (seen === null && now !== null) ||
        (seen !== null &&
          (now === null ||
            now.updatedAt !== seen.updatedAt ||
            now.isActive !== seen.isActive ||
            now.listed !== seen.listed))
      ) {
        return { ok: false, reason: "stale" };
      }
      const written = {
        menuItemId,
        branch,
        isActive: seen ? seen.isActive : true,
        updatedAt: WRITE_STAMP,
        updatedBy,
        listed,
      };
      put(written);
      return { ok: true, row: written };
    },
  );
  availability.writeBranchNotListed.mockImplementation(
    async (menuItemId: string, branch: string, updatedBy: string) => {
      if (find(menuItemId, branch)) return { ok: false, reason: "stale" };
      const written = {
        menuItemId,
        branch,
        isActive: true,
        updatedAt: ROW_STAMP,
        updatedBy,
        listed: false,
      };
      put(written);
      return { ok: true, row: written };
    },
  );
});

afterEach(() => {
  process.env = { ...env };
});

async function post(who: "panel" | "lafpos", body: object) {
  const { POST } = await import("@/app/api/panel/menu/route");
  const res = await POST(signed(who, "POST", "/api/panel/menu", body));
  return { status: res.status, body: await res.json() };
}

async function open(body: Record<string, unknown>) {
  const { POST } = await import("@/app/api/panel/menu/items/route");
  const res = await POST(
    signed("panel", "POST", "/api/panel/menu/items", {
      requestId: "7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f",
      actor: "Selin",
      name: "Marina Tiramisu",
      categoryKey: "dessert",
      priceMinor: 22000,
      ...body,
    }),
  );
  return { status: res.status, body: await res.json() };
}

function nothingWritten() {
  expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  expect(availability.writeBranchListed).not.toHaveBeenCalled();
  expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  expect(audit.safeAudit).not.toHaveBeenCalled();
}

describe("çekirdek", () => {
  it("writes: listed ve createBranches duyurulur (ekleme)", () => {
    expect(PANEL_MENU_WRITES).toMatchObject({
      expect: true,
      branch: true,
      branchPrice: true,
      create: true,
      name: true,
      listed: true,
      createBranches: true,
    });
  });

  it("ayrıştırma: listed tek başına; satış alanı ya da branchPrice ile 400 listed; expect.listed", () => {
    expect(
      parsePanelMenuChange({ id: "mnu-0101", listed: true, actor: "Selin" }),
    ).toEqual({
      ok: true,
      change: { id: "mnu-0101", listed: true, actor: "Selin" },
    });
    expect(
      parsePanelMenuChange({
        id: "mnu-0101",
        listed: false,
        actor: "Selin",
        expect: { listed: true },
      }),
    ).toMatchObject({ ok: true, change: { expect: { listed: true } } });
    for (const extra of [
      { isActive: true },
      { priceMinor: 100 },
      { priceMinorL: 0 },
      { name: "X" },
      { branchPrice: { priceMinor: 100, effectiveFrom: STAMP } },
    ]) {
      expect(
        parsePanelMenuChange({
          id: "mnu-0101",
          listed: true,
          actor: "Selin",
          ...extra,
        }),
      ).toEqual({ ok: false, field: "listed" });
    }
    expect(
      parsePanelMenuChange({ id: "mnu-0101", listed: "yes", actor: "Selin" }),
    ).toEqual({ ok: false, field: "listed" });
    expect(
      parsePanelMenuChange({
        id: "mnu-0101",
        listed: true,
        actor: "Selin",
        expect: { listed: "x" },
      }),
    ).toEqual({ ok: false, field: "expect" });
  });

  it("planListedWrite ve reopenRowTo", () => {
    expect(planListedWrite(null, true)).toEqual({ kind: "none" });
    expect(planListedWrite(null, false)).toEqual({
      kind: "write",
      listed: false,
    });
    expect(planListedWrite({ isActive: false, listed: true }, false)).toEqual({
      kind: "write",
      listed: false,
    });
    expect(planListedWrite({ isActive: true, listed: false }, true)).toEqual({
      kind: "write",
      listed: true,
    });
    expect(planListedWrite({ isActive: true, listed: false }, false)).toEqual({
      kind: "none",
    });
    // Reopen: closed and listed opens; not listed only with mayList.
    expect(reopenRowTo(null, false)).toBeNull();
    expect(reopenRowTo({ isActive: false, listed: true }, false)).toBe(true);
    expect(reopenRowTo({ isActive: true, listed: true }, true)).toBeNull();
    expect(reopenRowTo({ isActive: true, listed: false }, false)).toBeNull();
    expect(reopenRowTo({ isActive: true, listed: false }, true)).toBe(true);
  });

  it("kalem açma: branches bilinen şubeler, en az bir; verilmezse bugünkü gibi", () => {
    const base = {
      requestId: "7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f",
      actor: "Selin",
      name: "X",
      categoryKey: "espresso",
      priceMinor: 100,
    };
    const keys = ["espresso"];
    const parsed = parsePanelMenuCreate(base, keys, ["tuzla", "marina"]);
    expect(parsed.ok && parsed.create.branches).toBeUndefined();
    const marina = parsePanelMenuCreate(
      { ...base, branches: ["marina", "marina"] },
      keys,
      ["tuzla", "marina"],
    );
    expect(marina.ok && marina.create.branches).toEqual(["marina"]);
    for (const branches of [[], ["kadikoy"], "marina", [1], null]) {
      expect(
        parsePanelMenuCreate({ ...base, branches }, keys, ["tuzla", "marina"]),
      ).toEqual({ ok: false, field: "branches" });
    }
    expect(branchesNotListedAtOpen({}, undefined)).toEqual(["marina"]);
    expect(branchesNotListedAtOpen({}, ["marina"])).toEqual(["tuzla"]);
    expect(branchesNotListedAtOpen({}, ["tuzla", "marina"])).toEqual([]);
    expect(
      branchesNotListedAtOpen({ SITE_BRANCHES: "tuzla,marina,kadikoy" }, [
        "kadikoy",
      ]),
    ).toEqual(["tuzla", "marina"]);
  });
});

describe("POST /api/panel/menu `{id, branch, listed}`", () => {
  it("panelin anahtarıyla 200: kalem Marina'da listelenir, Satışta yerinde, yanıt güncel kalem", async () => {
    const res = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      listed: true,
      actor: "Selin",
      expect: { listed: false },
    });
    expect(res.status).toBe(200);
    expect(availability.writeBranchListed).toHaveBeenCalledWith(
      pistachio.id,
      "marina",
      true,
      "panel:Selin",
      expect.objectContaining({ listed: false, isActive: true }),
    );
    expect(res.body.item).toMatchObject({
      id: pistachio.id,
      isActive: true,
      onMenu: true,
      listed: true,
      branches: ["tuzla", "marina"],
    });
    expect(find(pistachio.id, "marina")).toMatchObject({
      listed: true,
      isActive: true,
    });
    expect(db.audit).toEqual([
      expect.objectContaining({
        action: "update",
        entityId: pistachio.id,
        actor: "panel:Selin",
        payload: {
          name: pistachio.name,
          branch: "marina",
          listed: true,
          via: "panel",
        },
      }),
    ]);
    // The price list's date and the item's own columns are not touched.
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  });

  it("menüden çıkarma: satırsız kalemde listesiz satır açılır; Tükendi satırı Tükendi kalır", async () => {
    const res = await post("panel", {
      id: latte.id,
      branch: "marina",
      listed: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(availability.writeBranchListed).toHaveBeenCalledWith(
      latte.id,
      "marina",
      false,
      "panel:Selin",
      null,
    );
    expect(res.body.item).toMatchObject({
      isActive: false,
      listed: false,
      branches: ["tuzla"],
    });
    // Tuzla's "Tükendi": off and on its menu, still sold out there.
    await post("panel", {
      id: cake.id,
      branch: "tuzla",
      listed: false,
      actor: "Selin",
    });
    expect(find(cake.id, "tuzla")).toMatchObject({
      isActive: false,
      listed: false,
    });
    const back = await post("panel", {
      id: cake.id,
      branch: "tuzla",
      listed: true,
      actor: "Selin",
    });
    expect(back.body.item).toMatchObject({ isActive: false, listed: true });
  });

  it("zaten öyleyse hiçbir şey yazılmaz, expect okunmaz (200)", async () => {
    const res = await post("panel", {
      id: pistachio.id,
      branch: "tuzla",
      listed: true,
      actor: "Selin",
      expect: { listed: false },
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ listed: true });
    nothingWritten();
  });

  it("expect.listed tutmuyor: 409 stale, güncel kalemle, hiçbir şey yazılmaz", async () => {
    const res = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      listed: true,
      actor: "Selin",
      expect: { listed: true },
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("stale");
    expect(res.body.item).toMatchObject({
      id: pistachio.id,
      listed: false,
      branches: ["tuzla"],
    });
    nothingWritten();
  });

  it("Satışa aç'ta da expect.listed okunur: arada listeden çıkan şubede 409 stale; fiyat yazımında okunmaz", async () => {
    // A read Marina listed and sold out; B took it off Marina's menu since.
    put(row(latte.id, "marina", false, false));
    const stale = await post("panel", {
      id: latte.id,
      branch: "marina",
      isActive: true,
      actor: "Selin",
      expect: { isActive: false, listed: true },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("stale");
    expect(stale.body.item).toMatchObject({
      id: latte.id,
      listed: false,
      branches: ["tuzla"],
    });
    nothingWritten();
    expect(find(latte.id, "marina")).toMatchObject({ listed: false });

    // Read as it is: the named branch's "Satışa aç" lists it.
    const fresh = await post("panel", {
      id: latte.id,
      branch: "marina",
      isActive: true,
      actor: "Selin",
      expect: { isActive: false, listed: false },
    });
    expect(fresh.status).toBe(200);
    expect(fresh.body.item).toMatchObject({ isActive: true, listed: true });

    // A price does not touch `listed`: its `expect.listed` is not read.
    const price = await post("panel", {
      id: latte.id,
      priceMinor: 13500,
      actor: "Selin",
      expect: { priceMinor: 13000, listed: false },
    });
    expect(price.status).toBe(200);
    expect(price.body.item).toMatchObject({ priceMinor: 13500 });
  });

  it("okuma ile yazım arasında satır değişti: 409 stale; kalem silindi: 404", async () => {
    availability.writeBranchListed.mockResolvedValueOnce({
      ok: false,
      reason: "stale",
    });
    const stale = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      listed: true,
      actor: "Selin",
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe("stale");
    availability.writeBranchListed.mockResolvedValueOnce({
      ok: false,
      reason: "gone",
    });
    const gone = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      listed: true,
      actor: "Selin",
    });
    expect(gone.status).toBe(404);
    const missing = await post("panel", {
      id: "mnu-9999",
      branch: "marina",
      listed: true,
      actor: "Selin",
    });
    expect(missing).toEqual({ status: 404, body: { error: "not_found" } });
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("LafPOS'un anahtarıyla 403 field listed (şubesi için de), hiçbir şey okunmaz", async () => {
    for (const body of [
      { id: pistachio.id, branch: "marina", listed: true, actor: "Selin" },
      { id: pistachio.id, listed: false, actor: "Selin" },
    ]) {
      const res = await post("lafpos", body);
      expect(res).toEqual({
        status: 403,
        body: { error: "forbidden", field: "listed" },
      });
    }
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("branch söylenmezse 400 field branch; listed başka alanla 400 field listed; seçenek kalemi 400 field id", async () => {
    expect(
      await post("panel", { id: pistachio.id, listed: true, actor: "Selin" }),
    ).toEqual({ status: 400, body: { error: "invalid", field: "branch" } });
    expect(
      await post("panel", {
        id: pistachio.id,
        branch: "",
        listed: true,
        actor: "Selin",
      }),
    ).toEqual({ status: 400, body: { error: "invalid", field: "branch" } });
    expect(
      await post("panel", {
        id: pistachio.id,
        branch: "marina",
        listed: true,
        isActive: true,
        actor: "Selin",
      }),
    ).toEqual({ status: 400, body: { error: "invalid", field: "listed" } });
    expect(
      await post("panel", {
        id: pistachio.id,
        branch: "kadikoy",
        listed: true,
        actor: "Selin",
      }),
    ).toEqual({ status: 400, body: { error: "invalid", field: "branch" } });
    const { OPTION_MENU_ITEM_IDS } = await import("@/lib/mobile/customization");
    const option = OPTION_MENU_ITEM_IDS[0];
    if (option) {
      expect(
        await post("panel", {
          id: option,
          branch: "marina",
          listed: false,
          actor: "Selin",
        }),
      ).toEqual({ status: 400, body: { error: "invalid", field: "id" } });
    }
    nothingWritten();
  });
});

describe("güvenlik ön koşulu: listesiz satır kendiliğinden listelenmez", () => {
  it("LafPOS isActive:true listesiz satırda 409 not_listed (Tuzla kasası da: Marina'ya özel kalem)", async () => {
    process.env.LAFPOS_BRANCHES = "marina,tuzla";
    for (const body of [
      { id: pistachio.id, isActive: true, actor: "Ayşe" },
      { id: marinaCake.id, branch: "tuzla", isActive: true, actor: "Ayşe" },
    ]) {
      const res = await post("lafpos", body);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe("not_listed");
      expect(res.body.item).toMatchObject({ isActive: false, listed: false });
    }
    nothingWritten();
    // Its own "Tükendi" still opens with its own "Satışa aç".
    const own = await post("lafpos", {
      id: cake.id,
      branch: "tuzla",
      isActive: true,
      actor: "Ayşe",
    });
    expect(own.status).toBe(200);
    expect(own.body.item).toMatchObject({ isActive: true, listed: true });
  });

  it("panel branch'sız isActive:true listesiz ana şubede 409 not_listed; şubeyi söyleyince listeler", async () => {
    const bare = await post("panel", {
      id: marinaCake.id,
      isActive: true,
      actor: "Selin",
    });
    expect(bare.status).toBe(409);
    expect(bare.body.error).toBe("not_listed");
    nothingWritten();
    const named = await post("panel", {
      id: marinaCake.id,
      branch: "tuzla",
      isActive: true,
      actor: "Selin",
    });
    expect(named.status).toBe(200);
    expect(availability.writeBranchAvailability).toHaveBeenCalledWith(
      marinaCake.id,
      "tuzla",
      true,
      "panel:Selin",
      expect.objectContaining({ listed: false }),
    );
    expect(named.body.item).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["tuzla", "marina"],
    });
  });

  it("branch'sız menüye geri koyma listesiz ana şubeyi listelemez: menüye döner, Tuzla'da yok", async () => {
    db.items.find((i) => i.id === marinaCake.id)!.isActive = false;
    const res = await post("panel", {
      id: marinaCake.id,
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      marinaCake.id,
      { isActive: true },
      { isActive: false },
    );
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(find(marinaCake.id, "tuzla")).toMatchObject({ listed: false });
    expect(res.body.item).toMatchObject({
      onMenu: true,
      isActive: false,
      listed: false,
      branches: ["marina"],
    });
    expect(db.audit[0]?.payload).toMatchObject({ onMenu: true });
  });

  it("branch'sız geri koyma, listeli ve kapalı ana şube satırını bugünkü gibi açar", async () => {
    db.items.find((i) => i.id === cake.id)!.isActive = false;
    const res = await post("panel", {
      id: cake.id,
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(availability.writeBranchAvailability).toHaveBeenCalledWith(
      cake.id,
      "tuzla",
      true,
      "panel:Selin",
      expect.objectContaining({ listed: true, isActive: false }),
    );
    expect(res.body.item).toMatchObject({ onMenu: true, isActive: true });
  });

  it("şubeyi söyleyen geri koyma o şubede listeler", async () => {
    db.items.find((i) => i.id === marinaCake.id)!.isActive = false;
    const res = await post("panel", {
      id: marinaCake.id,
      branch: "tuzla",
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(availability.writeBranchAvailability).toHaveBeenCalledWith(
      marinaCake.id,
      "tuzla",
      true,
      "panel:Selin",
      expect.objectContaining({ listed: false }),
    );
    expect(res.body.item).toMatchObject({
      onMenu: true,
      isActive: true,
      listed: true,
    });
  });

  it("eski panel (yeni alanları göndermeyen): fiyat ve Tükendi bugünkü gibi", async () => {
    const closed = await post("panel", {
      id: latte.id,
      isActive: false,
      actor: "Selin",
    });
    expect(closed.status).toBe(200);
    expect(availability.writeBranchAvailability).toHaveBeenCalledWith(
      latte.id,
      "tuzla",
      false,
      "panel:Selin",
      null,
    );
    const price = await post("panel", {
      id: latte.id,
      priceMinor: 13500,
      actor: "Selin",
      expect: { priceMinor: 13000 },
    });
    expect(price.status).toBe(200);
    expect(price.body.item).toMatchObject({ priceMinor: 13500 });
    expect(availability.writeBranchListed).not.toHaveBeenCalled();
  });
});

describe("POST /api/panel/menu/items `branches`", () => {
  it("verilmezse bugünkü gibi: ana şubede listeli, ötekilerde listesiz", async () => {
    const res = await open({});
    expect(res.status).toBe(201);
    const id = res.body.item.id as string;
    expect(store.createMenuItem).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true }),
    );
    expect(db.rows.filter((r) => r.menuItemId === id)).toEqual([
      expect.objectContaining({ branch: "marina", listed: false }),
    ]);
    expect(res.body).toMatchObject({
      created: true,
      otherBranchesClosed: true,
      item: { listed: true, isActive: true, branches: ["tuzla"] },
    });
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
    expect(db.audit[0]?.payload).not.toHaveProperty("branches");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("branches: ['marina']: yalnız Marina'da listeli; önce taslak, Tuzla satırından sonra menüye", async () => {
    const res = await open({ branches: ["marina"] });
    expect(res.status).toBe(201);
    const id = res.body.item.id as string;
    // Opened as a draft, put on the menu after Tuzla's row.
    expect(store.createMenuItem).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: false }),
    );
    expect(availability.writeBranchNotListed).toHaveBeenCalledWith(
      id,
      "tuzla",
      "panel:Selin",
    );
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      id,
      { isActive: true },
      { isActive: false },
    );
    expect(
      availability.writeBranchNotListed.mock.invocationCallOrder[0]!,
    ).toBeLessThan(store.setMenuItemSaleFields.mock.invocationCallOrder[0]!);
    expect(db.rows.filter((r) => r.menuItemId === id)).toEqual([
      expect.objectContaining({ branch: "tuzla", listed: false }),
    ]);
    expect(res.body).toMatchObject({
      created: true,
      otherBranchesClosed: true,
      item: {
        onMenu: true,
        isActive: false,
        listed: false,
        branches: ["marina"],
      },
    });
    // Tuzla's printed list did not change.
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(db.audit[0]?.payload).toMatchObject({
      branches: ["marina"],
      closedBranches: ["tuzla"],
      // On the menu in the end (the audit row is written after).
      onMenu: true,
    });

    // The panel's reads: Tuzla's has it off, Marina's has it on sale.
    const { GET } = await import("@/app/api/panel/menu/route");
    const tuzla = await (
      await GET(signed("panel", "GET", "/api/panel/menu"))
    ).json();
    const marina = await (
      await GET(signed("panel", "GET", "/api/panel/menu?branch=marina"))
    ).json();
    const of = (body: { items: Array<{ id: string }> }) =>
      body.items.find((i) => i.id === id);
    expect(of(tuzla)).toMatchObject({ isActive: false, listed: false });
    expect(of(marina)).toMatchObject({
      isActive: true,
      listed: true,
      branches: ["marina"],
    });
  });

  it("Tuzla satırı yazılamazsa kalem taslak kalır (webde hiç görünmez)", async () => {
    availability.writeBranchNotListed.mockResolvedValueOnce({
      ok: false,
      reason: "stale",
    });
    const res = await open({ branches: ["marina"] });
    expect(res.status).toBe(201);
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(res.body).toMatchObject({
      otherBranchesClosed: false,
      item: { onMenu: false, isActive: false },
    });
  });

  it("branches iki şube: hiçbir satır yazılmaz; taslak istenirse taslak kalır", async () => {
    const both = await open({ branches: ["tuzla", "marina"] });
    expect(both.status).toBe(201);
    expect(availability.writeBranchNotListed).not.toHaveBeenCalled();
    expect(both.body.item).toMatchObject({
      isActive: true,
      branches: ["tuzla", "marina"],
    });
    const draft = await open({
      requestId: "8f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f",
      name: "Marina Taslak",
      branches: ["marina"],
      onMenu: false,
    });
    expect(draft.status).toBe(201);
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(draft.body.item).toMatchObject({
      onMenu: false,
      branches: ["marina"],
    });
  });

  it("aynı istek iki kez: ikincisi 200 created:false, satır yazmaz (branches ne olursa olsun)", async () => {
    const first = await open({ branches: ["marina"] });
    expect(first.status).toBe(201);
    const rowsAfter = [...db.rows];
    availability.writeBranchNotListed.mockClear();
    const again = await open({ branches: ["tuzla", "marina"] });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      created: false,
      item: { id: first.body.item.id, branches: ["marina"] },
    });
    expect(availability.writeBranchNotListed).not.toHaveBeenCalled();
    expect(db.rows).toEqual(rowsAfter);
  });

  it("tekrar, ilk açılışın yazamadığı Tuzla satırını yazar; taslak kalır, sonraki geri koyma Tuzla'yı listelemez", async () => {
    availability.writeBranchNotListed.mockImplementationOnce(async () => ({
      ok: false,
      reason: "stale",
    }));
    const first = await open({ branches: ["marina"] });
    expect(first.status).toBe(201);
    const id = first.body.item.id as string;
    expect(first.body).toMatchObject({
      otherBranchesClosed: false,
      item: { onMenu: false, branches: ["tuzla", "marina"] },
    });
    expect(find(id, "tuzla")).toBeNull();

    // The same request again, its body's branches aside: the first open's.
    const again = await open({ branches: ["tuzla", "marina"] });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      created: false,
      item: { id, onMenu: false, listed: false, branches: ["marina"] },
    });
    expect(find(id, "tuzla")).toMatchObject({
      listed: false,
      updatedBy: "panel:Selin",
    });
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(db.audit.at(-1)).toMatchObject({
      action: "update",
      entityId: id,
      payload: {
        closedBranches: ["tuzla"],
        requestId: "7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f",
        via: "panel",
      },
    });

    // A third: every row in place, nothing written.
    availability.writeBranchNotListed.mockClear();
    const third = await open({ branches: ["marina"] });
    expect(third.status).toBe(200);
    expect(availability.writeBranchNotListed).not.toHaveBeenCalled();

    // Put on the menu for Marina: Tuzla's row stays not listed.
    const reopened = await post("panel", {
      id,
      branch: "marina",
      isActive: true,
      actor: "Selin",
    });
    expect(reopened.status).toBe(200);
    expect(reopened.body.item).toMatchObject({
      onMenu: true,
      isActive: true,
      branches: ["marina"],
    });
    expect(find(id, "tuzla")).toMatchObject({ listed: false });
  });

  it("branches'sız açılışın tekrarı bugünkü gibi satır yazmaz", async () => {
    availability.writeBranchNotListed.mockImplementationOnce(async () => ({
      ok: false,
      reason: "stale",
    }));
    const first = await open({});
    expect(first.body.otherBranchesClosed).toBe(false);
    const again = await open({});
    expect(again.status).toBe(200);
    expect(availability.writeBranchNotListed).toHaveBeenCalledTimes(1);
    expect(availability.getBranchAvailability).not.toHaveBeenCalledWith(
      first.body.item.id,
      "marina",
    );
  });

  it("bozuk branches 400 field branches, hiçbir şey açılmaz", async () => {
    for (const branches of [[], ["kadikoy"], ["Marina"]]) {
      const res = await open({ branches });
      expect(res).toEqual({
        status: 400,
        body: { error: "invalid", field: "branches" },
      });
    }
    expect(store.createMenuItem).not.toHaveBeenCalled();
  });
});

describe("GET /api/mobile/v1/menu: biçim aynı; Marina'ya açılan kalem yalnız ?branch=marina'da", () => {
  it("panelin Marina için açtığı kalem şubesiz ve Tuzla yanıtında yok, Marina'da var; anahtarlar aynı", async () => {
    const opened = await open({ branches: ["marina"] });
    const id = opened.body.item.id as string;
    store.listMenuItems.mockImplementation(async () =>
      db.items.map((it) => ({
        desc: "",
        hue: "cream",
        tags: [],
        allergens: [],
        image: "",
        taxRatePct: null,
        ...it,
      })),
    );
    const { GET } = await import("@/app/api/mobile/v1/menu/route");
    const ids = async (query: string) => {
      const res = await GET(new Request(`${BASE}/api/mobile/v1/menu${query}`));
      expect(res.status).toBe(200);
      const body = JSON.parse(await res.text());
      expect(Object.keys(body).sort()).toEqual([
        "categories",
        "customization",
        "updatedAt",
      ]);
      return (body.categories as { items: { id: string }[] }[]).flatMap((c) =>
        c.items.map((i) => i.id),
      );
    };
    expect(await ids("")).not.toContain(id);
    expect(await ids("?branch=tuzla")).not.toContain(id);
    expect(await ids("?branch=marina")).toContain(id);
  });
});
