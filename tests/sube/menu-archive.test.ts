import { beforeEach, describe, expect, it, vi } from "vitest";

import { auditActorLabel } from "@/lib/admin/karaoke-panel";
import {
  menuAuditSummary,
  menuList,
  toMenuListRow,
  type MenuListRow,
} from "@/lib/admin/menu-panel";
import type { AdminMenuItem } from "@/lib/admin/store";
import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  archiveConfirmText,
  archivedStamp,
  asArchivedView,
  isArchived,
  mayArchive,
  notArchived,
  planArchiveWrite,
} from "@/lib/panel/menu-archive-core";
import {
  PANEL_MENU_WRITES,
  parsePanelMenuChange,
  toPanelMenuItem,
} from "@/lib/panel/menu-link-core";

// Menüden kaldır (M-C1, S4, 30 Kas 2026; db/migrations/
// 20261130213000_menu_item_archived.sql, docs/PANEL-MENU.md "Menüden
// kaldır"): `menu_items."archivedAt"`. Çekirdek (menu-archive-core.ts),
// yazımda `archived` ve geçişleri, okumada `archived` ve `writes.archive`,
// kaldırılmışta `isActive: true` 409 `archived`, kasanın anahtarı 403,
// uygulamanın menüsü (kaldırılmamış kalemlerde bayt bayt aynı), sitenin
// listesinde Kaldırılanlar. Veri katmanı taklit; gerçek Postgres'te müşteri
// yüzleri ve sipariş fiyatı: menu-archive-db.test.ts.

const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  archiveMenuItem: vi.fn(),
  restoreMenuItem: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  listMenuItems: vi.fn(),
  listProducts: vi.fn(),
  getSettings: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso", "extras", "dessert"],
  MENU_CATEGORY_LABELS: {
    espresso: "Espresso",
    extras: "Ekstralar",
    dessert: "Tatlılar",
  },
}));
const availability = vi.hoisted(() => ({
  getBranchAvailability: vi.fn(),
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchAvailability: vi.fn(),
  writeBranchListed: vi.fn(),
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
const ARCHIVED_AT = new Date("2026-11-30T18:00:00.000Z");

const latte = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: STAMP,
  archivedAt: null as Date | null,
};
/** Taken off the menu: the flag off with it, as the site writes it. */
const pistachio = {
  ...latte,
  id: "mnu-0101",
  name: "Latte Fıstıklı",
  priceMinor: 19000,
  priceMinorL: 21000,
  isActive: false,
  sortOrder: 2,
  archivedAt: ARCHIVED_AT as Date | null,
};
/** Archived, its flag switched back on by mistake: still not sold. */
const stray = {
  ...latte,
  id: "mnu-0102",
  name: "Kaçak Kalem",
  isActive: true,
  sortOrder: 3,
  archivedAt: ARCHIVED_AT as Date | null,
};
/** An option's item (S8): its price prices an option; never archived. */
const extraShot = {
  ...latte,
  id: "mnu-0081",
  name: "Extra Shot",
  categoryKey: "extras",
  priceMinor: 5500,
  priceMinorL: 0,
  isActive: false,
  sortOrder: 1,
};

let items: Array<typeof latte> = [];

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
  items = [latte, pistachio, stray, extraShot].map((i) => ({ ...i }));
  store.listMenuItemsForPanel.mockImplementation(async () =>
    items.map((i) => ({ ...i })),
  );
  store.getMenuItemForPanel.mockImplementation(async (id: string) => {
    const found = items.find((i) => i.id === id);
    return found ? { ...found } : null;
  });
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  // The store's UPDATEs, on `items`: conditional as the SQL is.
  store.archiveMenuItem.mockImplementation(async (id: string, at: Date) => {
    const found = items.find((i) => i.id === id);
    if (!found || found.archivedAt !== null) return null;
    Object.assign(found, {
      archivedAt: at,
      isActive: false,
      updatedAt: at.toISOString(),
    });
    return { ...found };
  });
  store.restoreMenuItem.mockImplementation(async (id: string, at: Date) => {
    const found = items.find((i) => i.id === id);
    if (!found || found.archivedAt === null) return null;
    Object.assign(found, {
      archivedAt: null,
      isActive: true,
      updatedAt: at.toISOString(),
    });
    return { ...found };
  });
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
  prices.listBranchPrices.mockResolvedValue([]);
  audit.safeAudit.mockResolvedValue(true);
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.getBranchAvailability.mockResolvedValue(null);
  availability.listNotListedRows.mockResolvedValue([]);
});

async function post(who: "panel" | "lafpos", body: object) {
  const { POST } = await import("@/app/api/panel/menu/route");
  const res = await POST(signed(who, "POST", "/api/panel/menu", body));
  return { status: res.status, body: await res.json() };
}

function noWrite() {
  expect(store.archiveMenuItem).not.toHaveBeenCalled();
  expect(store.restoreMenuItem).not.toHaveBeenCalled();
  expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  expect(availability.writeBranchListed).not.toHaveBeenCalled();
  expect(audit.safeAudit).not.toHaveBeenCalled();
}

describe("çekirdek (menu-archive-core.ts)", () => {
  it("isArchived: null, yok ve boş metin kaldırılmamış; Date ve ISO metni kaldırılmış", () => {
    expect(isArchived({})).toBe(false);
    expect(isArchived({ archivedAt: null })).toBe(false);
    expect(isArchived({ archivedAt: undefined })).toBe(false);
    expect(isArchived({ archivedAt: "" })).toBe(false);
    expect(isArchived({ archivedAt: ARCHIVED_AT })).toBe(true);
    expect(isArchived({ archivedAt: ARCHIVED_AT.toISOString() })).toBe(true);
    expect(notArchived([latte, pistachio, stray]).map((i) => i.id)).toEqual([
      latte.id,
    ]);
  });

  it("archivedStamp: Date ve metin ISO olur; boş ve bozuk null", () => {
    expect(archivedStamp(ARCHIVED_AT)).toBe("2026-11-30T18:00:00.000Z");
    expect(archivedStamp("2026-11-30 21:00:00+03")).toBe(
      "2026-11-30T18:00:00.000Z",
    );
    expect(archivedStamp(null)).toBeNull();
    expect(archivedStamp("")).toBeNull();
    expect(archivedStamp("dün")).toBeNull();
    expect(archivedStamp(new Date(Number.NaN))).toBeNull();
  });

  it("asArchivedView: kaldırılmış kalem menüde değil ve satılmaz, bayrağı ne derse desin", () => {
    expect(
      asArchivedView({ ...stray, onMenu: true, isActive: true }),
    ).toMatchObject({ onMenu: false, isActive: false });
    const open = { ...latte, onMenu: true, isActive: true };
    expect(asArchivedView(open)).toBe(open);
  });

  it("planArchiveWrite: zaten öyleyse none; kaldırılmamışı geri koymak none (taslak açılmaz)", () => {
    expect(planArchiveWrite(latte, true)).toEqual({ kind: "archive" });
    expect(planArchiveWrite(pistachio, true)).toEqual({ kind: "none" });
    expect(planArchiveWrite(pistachio, false)).toEqual({ kind: "restore" });
    expect(planArchiveWrite(latte, false)).toEqual({ kind: "none" });
    // A draft (flag off, not archived): "geri koy" does not open it.
    const draft = { ...latte, isActive: false };
    expect(planArchiveWrite(draft, false)).toEqual({ kind: "none" });
  });

  it("mayArchive: seçenek kalemleri (S8) kaldırılmaz, ötekiler kaldırılır", () => {
    for (const id of ["mnu-0080", "mnu-0081", "mnu-0082"]) {
      expect(mayArchive(id)).toBe(false);
    }
    expect(mayArchive(latte.id)).toBe(true);
    expect(mayArchive(pistachio.id)).toBe(true);
  });

  it("onay metni tasarımdaki gibi", () => {
    expect(archiveConfirmText("Latte Fıstıklı")).toBe(
      "Latte Fıstıklı menüden kalkar: uygulamada, webde ve bütün kasalarda satılmaz. Geçmiş satışlar ve raporlar değişmez; Menüye geri koy ile dönersiniz.",
    );
  });
});

describe("yazımın ayrıştırması ve okumanın biçimi", () => {
  it("archived tek başına; satış alanı, branchPrice ya da listed ile 400 archived", () => {
    expect(
      parsePanelMenuChange({ id: "mnu-0007", archived: true, actor: "Selin" }),
    ).toEqual({
      ok: true,
      change: { id: "mnu-0007", archived: true, actor: "Selin" },
    });
    for (const extra of [
      { priceMinor: 14000 },
      { priceMinorL: 16000 },
      { isActive: true },
      { isActive: false },
      { name: "Latte" },
      { listed: true },
      { branchPrice: { priceMinor: 100, effectiveFrom: "2026-12-01T05:00Z" } },
    ]) {
      expect(
        parsePanelMenuChange({
          id: "mnu-0007",
          archived: true,
          actor: "Selin",
          ...extra,
        }),
      ).toEqual({ ok: false, field: "archived" });
    }
    for (const archived of ["true", 1, null]) {
      expect(
        parsePanelMenuChange({ id: "mnu-0007", archived, actor: "Selin" }),
      ).toEqual({ ok: false, field: "archived" });
    }
  });

  it("writes.archive duyurulur; öteki bayraklar aynı", () => {
    expect(PANEL_MENU_WRITES).toEqual({
      expect: true,
      branch: true,
      branchPrice: true,
      create: true,
      name: true,
      listed: true,
      createBranches: true,
      archive: true,
      category: true,
      // Tuzla'nın zamanlı fiyatı (3 Ara 2026, tests/sube-zamanli-fiyat).
      homeBranchPrice: true,
    });
  });

  it("toPanelMenuItem: archived en sonda; kaldırılmışta onMenu ve isActive false", () => {
    const content = { taxRatePct: 10, image: null, branches: ["tuzla"] };
    const open = toPanelMenuItem(
      { ...latte, onMenu: true },
      "Espresso",
      content,
    );
    expect(Object.keys(open).at(-1)).toBe("archived");
    expect(open).toMatchObject({ archived: false, onMenu: true });
    expect(
      toPanelMenuItem({ ...stray, onMenu: true }, "Espresso", content),
    ).toMatchObject({ archived: true, onMenu: false, isActive: false });
    // A reader before S4 (no column): not archived.
    const { archivedAt: _a, ...older } = latte;
    void _a;
    expect(toPanelMenuItem(older, "Espresso", content).archived).toBe(false);
  });
});

describe("GET /api/panel/menu: archived", () => {
  it("her kalemde archived; kaldırılmışta onMenu ve isActive false (bayrak açık olsa da); writes.archive", async () => {
    const { GET } = await import("@/app/api/panel/menu/route");
    for (const who of ["panel", "lafpos"] as const) {
      const body = await (
        await GET(signed(who, "GET", "/api/panel/menu"))
      ).json();
      expect(body.version).toBe(1);
      expect(body.writes).toMatchObject({ archive: true });
      const byId = new Map(
        (body.items as Array<Record<string, unknown>>).map((i) => [i.id, i]),
      );
      expect(byId.get(latte.id)).toMatchObject({
        archived: false,
        onMenu: true,
        isActive: true,
      });
      for (const id of [pistachio.id, stray.id]) {
        expect(byId.get(id)).toMatchObject({
          archived: true,
          onMenu: false,
          isActive: false,
        });
      }
      for (const item of body.items as Array<Record<string, unknown>>) {
        expect(Object.keys(item).at(-1)).toBe("archived");
        expect(item).not.toHaveProperty("archivedAt");
      }
    }
  });
});

describe("POST /api/panel/menu archived", () => {
  it("kaldır: tek UPDATE (archiveMenuItem), şube satırlarına ve fiyatlarına dokunulmaz, olay kaydı archive, fiyat listesi işaretlenir", async () => {
    const res = await post("panel", {
      id: latte.id,
      archived: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["item"]);
    expect(res.body.item).toMatchObject({
      id: latte.id,
      archived: true,
      onMenu: false,
      isActive: false,
    });
    expect(store.archiveMenuItem).toHaveBeenCalledTimes(1);
    expect(store.archiveMenuItem).toHaveBeenCalledWith(
      latte.id,
      expect.any(Date),
    );
    expect(store.restoreMenuItem).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(availability.writeBranchListed).not.toHaveBeenCalled();
    expect(prices.deleteFutureBranchPrice).not.toHaveBeenCalled();
    expect(prices.insertBranchPrice).not.toHaveBeenCalled();
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit).toHaveBeenCalledWith({
      action: "archive",
      entity: "menu_item",
      entityId: latte.id,
      actor: "panel:Selin",
      payload: { name: "Latte", archived: true, via: "panel" },
    });
  });

  it("zaten kaldırılmış: 200 ve kalem olduğu gibi, hiçbir şey yazılmaz", async () => {
    const res = await post("panel", {
      id: pistachio.id,
      archived: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ id: pistachio.id, archived: true });
    noWrite();
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
  });

  it("geri koy: archivedAt temizlenir, bayrak açılır; olay kaydı restore, eski an yükte", async () => {
    const res = await post("panel", {
      id: pistachio.id,
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      id: pistachio.id,
      archived: false,
      onMenu: true,
      isActive: true,
    });
    expect(store.restoreMenuItem).toHaveBeenCalledWith(
      pistachio.id,
      expect.any(Date),
    );
    expect(store.archiveMenuItem).not.toHaveBeenCalled();
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(audit.safeAudit).toHaveBeenCalledWith({
      action: "restore",
      entity: "menu_item",
      entityId: pistachio.id,
      actor: "panel:Selin",
      payload: {
        name: "Latte Fıstıklı",
        archived: false,
        archivedAt: "2026-11-30T18:00:00.000Z",
        via: "panel",
      },
    });
  });

  it("geri koyma, şubenin Tükendi'sini olduğu gibi bırakır (Marina'da tükenmişse tükenmiş döner)", async () => {
    process.env.LAFPOS_BRANCHES = "marina";
    const soldOut = {
      menuItemId: pistachio.id,
      branch: "marina",
      isActive: false,
      listed: true,
      updatedAt: STAMP,
      updatedBy: "lafpos:Ayşe",
    };
    availability.getBranchAvailability.mockImplementation(
      async (_id: string, branch: string) =>
        branch === "marina" ? soldOut : null,
    );
    const res = await post("panel", {
      id: pistachio.id,
      branch: "marina",
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      archived: false,
      onMenu: true,
      isActive: false,
    });
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
  });

  it("kaldırılmamış kalemi geri koymak: 200, taslak ya da Tükendi açılmaz", async () => {
    items = items.map((i) =>
      i.id === latte.id ? { ...i, isActive: false } : i,
    );
    const res = await post("panel", {
      id: latte.id,
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ archived: false, onMenu: false });
    noWrite();
  });

  it("arada yazım: UPDATE boş döner, yeniden okunan kalem verilir; kalem gitmişse 404", async () => {
    // Another request archived it between the read and the UPDATE.
    store.archiveMenuItem.mockImplementation(async (id: string) => {
      const found = items.find((i) => i.id === id);
      if (found) Object.assign(found, { archivedAt: ARCHIVED_AT });
      return null;
    });
    const res = await post("panel", {
      id: latte.id,
      archived: true,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ archived: true, onMenu: false });
    expect(audit.safeAudit).not.toHaveBeenCalled();
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
  });

  it("arada silinen kalem: 404", async () => {
    store.archiveMenuItem.mockImplementation(async (id: string) => {
      items = items.filter((i) => i.id !== id);
      return null;
    });
    const gone = await post("panel", {
      id: latte.id,
      archived: true,
      actor: "Selin",
    });
    expect(gone).toEqual({ status: 404, body: { error: "not_found" } });
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("kalem yoksa 404", async () => {
    const res = await post("panel", {
      id: "mnu-0999",
      archived: true,
      actor: "Selin",
    });
    expect(res).toEqual({ status: 404, body: { error: "not_found" } });
    noWrite();
  });

  it("kasanın anahtarı: 403 forbidden archived, kalem okunmaz", async () => {
    for (const archived of [true, false]) {
      const res = await post("lafpos", {
        id: latte.id,
        archived,
        actor: "Selin",
      });
      expect(res).toEqual({
        status: 403,
        body: { error: "forbidden", field: "archived" },
      });
    }
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    noWrite();
  });

  it("başka alanla birlikte: 400 field archived (iki anahtarda da), hiçbir şey okunmaz", async () => {
    for (const who of ["panel", "lafpos"] as const) {
      const res = await post(who, {
        id: latte.id,
        archived: true,
        isActive: false,
        actor: "Selin",
      });
      expect(res).toEqual({
        status: 400,
        body: { error: "invalid", field: "archived" },
      });
    }
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    noWrite();
  });

  it("seçenek kalemi kaldırılmaz: 400 field id", async () => {
    const res = await post("panel", {
      id: extraShot.id,
      archived: true,
      actor: "Selin",
    });
    expect(res).toEqual({
      status: 400,
      body: { error: "invalid", field: "id" },
    });
    noWrite();
  });

  it("geri koy, menüde aynı adla başka kalem varken: 409 duplicate_name, hiçbir şey yazılmaz", async () => {
    // Opened while Latte Fıstıklı was archived (the same-name rule does not
    // count an archived item); the case and the spaces differ.
    items.push({
      ...latte,
      id: "mnu-0110",
      name: "latte  FISTIKLI",
      sortOrder: 4,
    });
    const res = await post("panel", {
      id: pistachio.id,
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: "duplicate_name",
      item: { id: pistachio.id, archived: true, onMenu: false },
      same: { id: "mnu-0110", name: "latte  FISTIKLI" },
    });
    noWrite();
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
  });

  it("geri koy: aynı adı taşıyan öteki kalem de kaldırılmışsa engel değil", async () => {
    items = items.map((i) =>
      i.id === stray.id ? { ...i, name: "Latte Fıstıklı" } : i,
    );
    const res = await post("panel", {
      id: pistachio.id,
      archived: false,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ id: pistachio.id, archived: false });
    expect(store.restoreMenuItem).toHaveBeenCalledTimes(1);
  });

  it("Satışa aç ile Menüden kaldır yarışı: kalem açılmaz, panel 409 archived, olay kaydı yok", async () => {
    // A site-wide "Tükendi": the panel's "Satışa aç" reopens it.
    items = items.map((i) =>
      i.id === latte.id ? { ...i, isActive: false } : i,
    );
    store.setMenuItemSaleFields.mockImplementation(async (id: string) => {
      // "Menüden kaldır" landed after the route read the item: the store's
      // reopen (`"archivedAt" IS NULL`, menu-archive-store.test.ts) takes no
      // row.
      Object.assign(
        items.find((i) => i.id === id)!,
        {
          archivedAt: ARCHIVED_AT,
          isActive: false,
        },
      );
      return null;
    });
    const res = await post("panel", {
      id: latte.id,
      isActive: true,
      actor: "Selin",
    });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: "archived",
      item: { id: latte.id, archived: true, onMenu: false, isActive: false },
    });
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      latte.id,
      { isActive: true },
      { isActive: false },
    );
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("kaldırılmışta isActive true: panel 409 archived, kasa 409 site_closed; hiçbir şey yazılmaz", async () => {
    for (const id of [pistachio.id, stray.id]) {
      const panel = await post("panel", { id, isActive: true, actor: "Selin" });
      expect(panel.status).toBe(409);
      expect(panel.body.error).toBe("archived");
      expect(panel.body.item).toMatchObject({ id, archived: true });
      // Naming the branch and sending a price beside it: the same.
      const named = await post("panel", {
        id,
        branch: "tuzla",
        isActive: true,
        priceMinor: 20000,
        actor: "Selin",
      });
      expect(named.status).toBe(409);
      expect(named.body.error).toBe("archived");
      const till = await post("lafpos", { id, isActive: true, actor: "Ayşe" });
      expect(till.status).toBe(409);
      expect(till.body.error).toBe("site_closed");
    }
    noWrite();
  });

  it("kaldırılmışta Tükendi (isActive false) zaten öyle: 200, yazım yok", async () => {
    for (const who of ["panel", "lafpos"] as const) {
      const res = await post(who, {
        id: stray.id,
        isActive: false,
        actor: "Selin",
      });
      expect(res.status).toBe(200);
      expect(res.body.item).toMatchObject({ archived: true, isActive: false });
    }
    noWrite();
  });

  it("kaldırılmamış kalemde Satışta / Tükendi ve fiyat bugünkü gibi", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...latte,
      priceMinor: 14000,
    });
    const res = await post("panel", {
      id: latte.id,
      priceMinor: 14000,
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(latte.id, {
      priceMinor: 14000,
    });
    expect(res.body.item).toMatchObject({ archived: false });
  });

  it("ad: kaldırılmış kalemin adı başka kaleme yazılabilir (aynı ad kuralı menüdekilere bakar)", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...latte,
      name: "Latte Fıstıklı",
    });
    const res = await post("panel", {
      id: latte.id,
      name: "Latte Fıstıklı",
      actor: "Selin",
    });
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(latte.id, {
      name: "Latte Fıstıklı",
    });
  });
});

describe("GET /api/mobile/v1/menu: kaldırılmamış kalemlerde bayt bayt aynı, kaldırılmış yok", () => {
  const menuItem = (it: typeof latte) => ({
    ...it,
    desc: "",
    hue: "cream",
    tags: [],
    allergens: [],
    image: "",
    taxRatePct: null,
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

  it("sütunsuz satır (göçten önce) ile archivedAt null aynı yanıtı verir; kaldırılmış kalem (bayrağı açık da olsa) yok", async () => {
    for (const query of ["", "?branch=tuzla", "?branch=marina"]) {
      // Before the column: the rows have no key; the archived ones absent.
      store.listMenuItems.mockResolvedValue(
        [latte, extraShot].map((it) => {
          const { archivedAt: _a, ...rest } = menuItem(it);
          void _a;
          return rest;
        }),
      );
      const before = await menu(query);
      // After: the same rows with `archivedAt: null`, and two archived.
      store.listMenuItems.mockResolvedValue(
        [latte, extraShot, pistachio, stray].map(menuItem),
      );
      const after = await menu(query);
      expect(after.text).toBe(before.text);
      expect(after.etag).toBe(before.etag);
      expect(after.text).not.toContain("archived");
      expect(ids(after.text)).toContain(latte.id);
      expect(ids(after.text)).not.toContain(pistachio.id);
      expect(ids(after.text)).not.toContain(stray.id);
    }
  });
});

describe("sitenin paneli: Kaldırılanlar", () => {
  const row = (it: typeof latte): MenuListRow =>
    toMenuListRow({
      ...it,
      desc: "",
      hue: "cream",
      image: "",
      tags: [],
    } as unknown as AdminMenuItem);

  it("kaldırılmış kalem yalnız Kaldırılanlar'da; Tümü, Satışta ve Tükendi onu saymaz", () => {
    const rows = [latte, pistachio, stray, extraShot].map(row);
    expect(rows.find((r) => r.id === stray.id)).toMatchObject({
      archived: true,
      isActive: false,
    });
    expect(rows.find((r) => r.id === latte.id)).not.toHaveProperty("archived");
    const opts = (tab: "tumu" | "satista" | "tukendi" | "kaldirilanlar") => ({
      tab,
      filters: {},
      categoryKeys: ["espresso", "extras", "dessert"] as never,
    });
    const all = menuList(rows, opts("tumu"));
    expect(all.counts).toEqual({
      tumu: 2,
      satista: 1,
      tukendi: 1,
      kaldirilanlar: 2,
    });
    const ids = (r: ReturnType<typeof menuList>) =>
      r.groups.flatMap((g) => g.rows.map((x) => x.id)).sort();
    expect(ids(all)).toEqual([latte.id, extraShot.id].sort());
    expect(ids(menuList(rows, opts("tukendi")))).toEqual([extraShot.id]);
    expect(ids(menuList(rows, opts("kaldirilanlar")))).toEqual(
      [pistachio.id, stray.id].sort(),
    );
  });

  it("olay kaydı: kaldırma ve geri koyma menünün sözleriyle; panelin adı Asil yönetim paneli", () => {
    const money = (n: number) => `${n}`;
    expect(menuAuditSummary({ action: "archive", payload: {} }, money)).toBe(
      "Menüden kaldırıldı",
    );
    expect(menuAuditSummary({ action: "restore", payload: {} }, money)).toBe(
      "Menüye geri kondu",
    );
    expect(auditActorLabel("panel:Selin")).toBe("Asil yönetim paneli · Selin");
    expect(auditActorLabel("lafpos:Ayşe")).toBe("LafPOS · Ayşe");
  });
});
