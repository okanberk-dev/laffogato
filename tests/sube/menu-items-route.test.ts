import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  branchesClosedAtOpen,
  findSameName,
  menuNameKey,
  openedByRequest,
  parsePanelMenuCreate,
  sortOrderAtEnd,
} from "@/lib/panel/menu-create-core";
import { CATALOG_MONEY_MAX_MINOR } from "@/lib/utils/format";

// Panelden kalem açma (29 Kas 2026, `POST /api/panel/menu/items`,
// docs/PANEL-MENU.md "Kalem açma"). Veri katmanı bellekte taklit: açılan
// kalem okumada görünür, olay kaydı `requestId`'yi taşır. Gerçek Postgres'te
// ve herkese açık menüde: menu-items-db.test.ts.

interface Row {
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

interface AuditRow {
  action: string;
  entity: string;
  entityId: string;
  actor: string;
  payload: Record<string, unknown>;
}

const db = vi.hoisted(() => ({
  items: [] as Row[],
  audit: [] as AuditRow[],
  /**
   * `menu_item_availability`: one branch's "Satışta / Tükendi" per item and,
   * since S3 (30 Kas 2026), whether the branch lists it.
   */
  rows: [] as Array<{
    menuItemId: string;
    branch: string;
    isActive: boolean;
    updatedAt: string;
    updatedBy: string;
    listed: boolean;
  }>,
  seq: 100,
}));

// İçerik alanları (S2, 30 Kas 2026): oranın ayarı ve görsel adresleri.
const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getSettings: vi.fn(),
  createMenuItem: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  getMenuItemForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  MENU_CATEGORY_KEYS: ["matcha", "espresso", "dessert"],
  MENU_CATEGORY_LABELS: {
    matcha: "Matcha Bar",
    espresso: "Espresso",
    dessert: "Tatlılar",
  },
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
  writeBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchNotListed: vi.fn(),
}));
const branchPrices = vi.hoisted(() => ({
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
vi.mock("@/lib/admin/menu-branch-prices", () => branchPrices);
vi.mock("@/lib/admin/audit", () => audit);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const OTHER_KEY = "other-key-for-tests-0123456789-abcdefghijk";
const BASE = "https://laffogato.net";
const PATH = "/api/panel/menu/items";

const REQUEST_ID = "7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f";

/** A body the endpoint takes: the contract's example, invented figures. */
function open(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    requestId: REQUEST_ID,
    actor: "Selin",
    name: "Fıstıklı Latte",
    categoryKey: "espresso",
    priceMinor: 19000,
    priceMinorL: 21000,
    taxRatePct: null,
    onMenu: true,
    ...extra,
  };
}

function signedRaw(
  key: string,
  method: "GET" | "POST",
  path: string,
  raw: string,
): Request {
  const url = new URL(path, BASE);
  return new Request(url, {
    method,
    headers: {
      ...signedHeaders(key, method, url, raw),
      ...(raw ? { "content-type": "application/json" } : {}),
    },
    ...(raw ? { body: raw } : {}),
  });
}

function post(key: string, body: unknown): Request {
  return signedRaw(key, "POST", PATH, JSON.stringify(body));
}

const env = { ...process.env };

beforeEach(() => {
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.LAFPOS_SYNC_SECRET_ONCEKI;
  delete process.env.LAFPOS_BRANCHES;
  delete process.env.SITE_BRANCHES;
  for (const group of [store, availability, branchPrices, audit]) {
    for (const fn of Object.values(group)) {
      if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
    }
  }
  db.items = [
    {
      id: "mnu-0007",
      name: "Latte",
      categoryKey: "espresso",
      priceMinor: 13000,
      priceMinorL: 15000,
      isActive: true,
      sortOrder: 4,
      updatedAt: "2026-11-20T08:00:00.000Z",
    },
    {
      id: "mnu-0011",
      name: "Iced Latte",
      categoryKey: "espresso",
      priceMinor: 14000,
      priceMinorL: 0,
      isActive: true,
      sortOrder: 9,
      updatedAt: "2026-11-20T08:00:00.000Z",
    },
    {
      id: "mnu-0059",
      name: "Cheesecake",
      categoryKey: "dessert",
      priceMinor: 18000,
      priceMinorL: 0,
      isActive: false,
      sortOrder: 1,
      updatedAt: "2026-11-20T08:00:00.000Z",
    },
  ];
  db.audit = [];
  db.rows = [];
  db.seq = 100;
  store.listMenuItemsForPanel.mockImplementation(async () =>
    db.items.map((row) => ({ ...row })),
  );
  store.createMenuItem.mockImplementation(
    async (input: Record<string, unknown>) => {
      db.seq += 1;
      const row = {
        id: `mnu-${String(db.seq).padStart(4, "0")}`,
        ...input,
        updatedAt: "2026-11-29T10:00:00.000Z",
      } as Row;
      db.items.push(row);
      return row;
    },
  );
  audit.safeAudit.mockImplementation(async (input: AuditRow) => {
    db.audit.push({ ...input, payload: { ...input.payload } });
    return true;
  });
  audit.listAuditLogs.mockImplementation(
    async (filter: { entity?: string; entityId?: string; action?: string }) =>
      db.audit.filter(
        (row) =>
          (!filter.entity || row.entity === filter.entity) &&
          (!filter.entityId || row.entityId === filter.entityId) &&
          (!filter.action || row.action === filter.action),
      ),
  );
  availability.getBranchAvailability.mockImplementation(
    async (id: string, branch: string) =>
      db.rows.find((r) => r.menuItemId === id && r.branch === branch) ?? null,
  );
  availability.listBranchAvailability.mockImplementation(
    async (branch: string) =>
      new Map(
        db.rows
          .filter((r) => r.branch === branch)
          .map((r) => [r.menuItemId, r]),
      ),
  );
  availability.writeBranchAvailability.mockImplementation(
    async (
      menuItemId: string,
      branch: string,
      isActive: boolean,
      updatedBy: string,
    ) => {
      if (
        db.rows.some((r) => r.menuItemId === menuItemId && r.branch === branch)
      ) {
        return { ok: false, reason: "stale" };
      }
      const row = {
        menuItemId,
        branch,
        isActive,
        updatedAt: "2026-11-29T10:00:00.000Z",
        updatedBy,
        listed: true,
      };
      db.rows.push(row);
      return { ok: true, row };
    },
  );
  // S3: the open writes "not listed" rows; the read lists them.
  availability.writeBranchNotListed.mockImplementation(
    async (menuItemId: string, branch: string, updatedBy: string) => {
      if (
        db.rows.some((r) => r.menuItemId === menuItemId && r.branch === branch)
      ) {
        return { ok: false, reason: "stale" };
      }
      const row = {
        menuItemId,
        branch,
        isActive: true,
        updatedAt: "2026-11-29T10:00:00.000Z",
        updatedBy,
        listed: false,
      };
      db.rows.push(row);
      return { ok: true, row };
    },
  );
  availability.listNotListedRows.mockImplementation(async (ids?: string[]) =>
    db.rows.filter((r) => !r.listed && (!ids || ids.includes(r.menuItemId))),
  );
  branchPrices.listBranchPrices.mockResolvedValue([]);
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
});

afterEach(() => {
  process.env = { ...env };
});

/** Nothing was read for an open, nothing was written. */
function nothingWritten() {
  expect(store.createMenuItem).not.toHaveBeenCalled();
  expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
  expect(audit.safeAudit).not.toHaveBeenCalled();
}

describe("POST /api/panel/menu/items: kim açabilir", () => {
  it("imzasız istek 401, sahte anahtar 401; hiçbir şey okunmaz ve yazılmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const unsigned = await POST(
      new Request(new URL(PATH, BASE), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(open()),
      }),
    );
    expect(unsigned.status).toBe(401);
    expect(await unsigned.json()).toEqual({ error: "unauthorized" });
    const forged = await POST(post(OTHER_KEY, open()));
    expect(forged.status).toBe(401);
    expect(store.listMenuItemsForPanel).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("kasanın anahtarı 403, gövde ayrıştırılmadan: bozuk gövdede de 403, hiçbir şey okunmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(LAFPOS_KEY, open()));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(res.headers.get("x-laf-anahtar")).toBeNull();
    const broken = await POST(signedRaw(LAFPOS_KEY, "POST", PATH, "{nope"));
    expect(broken.status).toBe(403);
    expect(store.listMenuItemsForPanel).not.toHaveBeenCalled();
    expect(audit.listAuditLogs).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("kasanın önceki anahtarı da 403", async () => {
    const previous = "lafpos-previous-for-tests-0123456789-abcd";
    process.env.LAFPOS_SYNC_SECRET_ONCEKI = previous;
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(previous, open()));
    expect(res.status).toBe(403);
    nothingWritten();
  });

  it("panelin anahtarı 201: kalem açılır, yanıt okumadaki biçim ve hangi anahtar", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(201);
    expect(res.headers.get("x-laf-anahtar")).toBe("simdiki");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({
      created: true,
      otherBranchesClosed: true,
      item: {
        id: "mnu-0101",
        name: "Fıstıklı Latte",
        categoryKey: "espresso",
        categoryLabel: "Espresso",
        priceMinor: 19000,
        priceMinorL: 21000,
        isActive: true,
        onMenu: true,
        sortOrder: 10,
        updatedAt: "2026-11-29T10:00:00.000Z",
        // İçerik alanları (S2, 30 Kas 2026): oran kalemde yok, ayarın
        // menü oranı; görsel, açıklama, alerjen ve etiket yok.
        taxRatePct: 10,
        image: null,
        desc: null,
        allergens: [],
        tags: [],
        // Kalemin şubeleri (S3, 30 Kas 2026): Tuzla'da listeli, yalnız
        // Tuzla'nın menüsünde.
        listed: true,
        branches: ["tuzla"],
        // Menüden kaldır (S4, 30 Kas 2026): kalemin şubelerinin ardında.
        archived: false,
      },
    });
    expect(store.createMenuItem).toHaveBeenCalledTimes(1);
  });

  it("panelin anahtarı yoksa 503 not_configured (kasanınki olsa da)", async () => {
    delete process.env.KARAOKE_SYNC_SECRET;
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(LAFPOS_KEY, open()));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured" });
    nothingWritten();
  });

  it("4 KB'tan büyük gövde 413", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open({ desc: "x".repeat(5000) })));
    expect(res.status).toBe(413);
    nothingWritten();
  });
});

describe("POST /api/panel/menu/items: şema", () => {
  const refusals: Array<[string, Record<string, unknown>, string]> = [
    ["requestId UUID değil", { requestId: "abc" }, "requestId"],
    ["requestId yok", { requestId: undefined }, "requestId"],
    ["actor boş", { actor: "   " }, "actor"],
    ["actor 80'den uzun", { actor: "a".repeat(81) }, "actor"],
    ["ad yalnız boşluk", { name: "   " }, "name"],
    ["ad 120'den uzun", { name: "L".repeat(121) }, "name"],
    ["ad metin değil", { name: 12 }, "name"],
    ["sitenin bilmediği kategori", { categoryKey: "pizza" }, "categoryKey"],
    ["fiyat 0", { priceMinor: 0 }, "priceMinor"],
    ["fiyat kuruş değil", { priceMinor: 190.5 }, "priceMinor"],
    ["fiyat metin", { priceMinor: "19000" }, "priceMinor"],
    [
      "fiyat sınırın üstünde",
      { priceMinor: CATALOG_MONEY_MAX_MINOR + 1 },
      "priceMinor",
    ],
    ["L eksi", { priceMinorL: -1 }, "priceMinorL"],
    [
      "L sınırın üstünde",
      { priceMinorL: CATALOG_MONEY_MAX_MINOR + 1 },
      "priceMinorL",
    ],
    ["KDV kesirli", { taxRatePct: 10.5 }, "taxRatePct"],
    ["KDV 100'ün üstünde", { taxRatePct: 101 }, "taxRatePct"],
    ["KDV metin", { taxRatePct: "10" }, "taxRatePct"],
    ["onMenu boolean değil", { onMenu: "evet" }, "onMenu"],
    ["açıklama 500'den uzun", { desc: "a".repeat(501) }, "desc"],
    ["bilinmeyen alan", { isActive: true }, "isActive"],
    ["şube alanı yok", { branch: "marina" }, "branch"],
  ];

  it.each(refusals)("%s: 400 field", async (_label, change, field) => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open(change)));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid", field });
    nothingWritten();
  });

  it("nesne olmayan ya da bozuk gövde: 400 field body", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    for (const raw of ["{nope", "[]", '"Latte"', "null"]) {
      const res = await POST(signedRaw(PANEL_KEY, "POST", PATH, raw));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid", field: "body" });
    }
    nothingWritten();
  });

  it("ad kırpılır; varsayılanlar sitenin formununki, sıra kategorinin sonu", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post(PANEL_KEY, {
        requestId: REQUEST_ID.toUpperCase(),
        actor: " Selin ",
        name: "  Matcha  Tonik ",
        categoryKey: "matcha",
        priceMinor: 16000,
      }),
    );
    expect(res.status).toBe(201);
    expect(store.createMenuItem).toHaveBeenCalledWith({
      ...store.NO_BACKDROP,
      categoryKey: "matcha",
      // Kırpılır; içteki boşluk sitenin formundaki gibi kalır.
      name: "Matcha  Tonik",
      desc: "",
      priceMinor: 16000,
      priceMinorL: 0,
      hue: "cream",
      image: "",
      tags: [],
      taxRatePct: null,
      allergens: null,
      isActive: true,
      // Boş kategorinin ilk kalemi formun varsayılanı gibi 0.
      sortOrder: 0,
    });
    expect(db.audit[0]).toMatchObject({
      actor: "panel:Selin",
      payload: { requestId: REQUEST_ID },
    });
  });

  it("KDV oranı ve açıklama yazılır", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post(PANEL_KEY, open({ taxRatePct: 20, desc: "  Antep fıstığı  " })),
    );
    expect(res.status).toBe(201);
    expect(store.createMenuItem).toHaveBeenCalledWith(
      expect.objectContaining({
        taxRatePct: 20,
        desc: "Antep fıstığı",
        sortOrder: 10,
      }),
    );
  });
});

describe("POST /api/panel/menu/items: aynı ad ve tekrar", () => {
  it("aynı ad 409 duplicate_name: Türkçe harf ve boşluk katlanır, kalem döner", async () => {
    db.items.push({
      id: "mnu-0090",
      name: "Fıstıklı Latte",
      categoryKey: "espresso",
      priceMinor: 18500,
      priceMinorL: 0,
      isActive: true,
      sortOrder: 11,
      updatedAt: "2026-11-25T08:00:00.000Z",
    });
    const { POST } = await import("@/app/api/panel/menu/items/route");
    for (const name of [
      "  FISTIKLI   latte ",
      "fıstıklı latte",
      "Fıstıklı\tLatte",
    ]) {
      const res = await POST(post(PANEL_KEY, open({ name })));
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.error).toBe("duplicate_name");
      expect(body.item).toMatchObject({ id: "mnu-0090", priceMinor: 18500 });
    }
    // İngilizce "I": büyük harfle yazılan sitedekini bulur.
    const iced = await POST(post(PANEL_KEY, open({ name: "ICED LATTE" })));
    expect(iced.status).toBe(409);
    expect((await iced.json()).item.id).toBe("mnu-0011");
    nothingWritten();
  });

  it("menüde olmayan (Tükendi değil, menüden kalkmış) kalemin adı da dolu sayılır", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post(PANEL_KEY, open({ name: "cheesecake", categoryKey: "dessert" })),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.item).toMatchObject({
      id: "mnu-0059",
      isActive: false,
      onMenu: false,
    });
    nothingWritten();
  });

  it("aynı requestId ikinci kez: 200 created:false, aynı kalem, ikinci yazım yok", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const first = await POST(post(PANEL_KEY, open()));
    expect(first.status).toBe(201);
    const opened = (await first.json()).item;

    // İlk yanıt kayboldu, panel aynı isteği yeniden gönderir.
    const again = await POST(post(PANEL_KEY, open()));
    expect(again.status).toBe(200);
    expect(again.headers.get("x-laf-anahtar")).toBe("simdiki");
    expect(await again.json()).toEqual({ item: opened, created: false });
    expect(audit.listAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "menu_item",
        entityId: opened.id,
        action: "create",
      }),
    );
    // Büyük harfli UUID aynı istektir.
    const upper = await POST(
      post(PANEL_KEY, open({ requestId: REQUEST_ID.toUpperCase() })),
    );
    expect(upper.status).toBe(200);
    expect(store.createMenuItem).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
  });

  it("başka requestId ile aynı ad 409 (ilk açılış başka istekti)", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    expect((await POST(post(PANEL_KEY, open()))).status).toBe(201);
    const other = await POST(
      post(
        PANEL_KEY,
        open({ requestId: "0b7e8c52-1f3d-4a6e-8b9c-2d4f6a8b0c1e" }),
      ),
    );
    expect(other.status).toBe(409);
    expect((await other.json()).error).toBe("duplicate_name");
    expect(store.createMenuItem).toHaveBeenCalledTimes(1);
  });

  it("aynı adın açılış kaydında requestId yoksa (sitenin formu açtı) 409", async () => {
    db.items.push({
      id: "mnu-0090",
      name: "Fıstıklı Latte",
      categoryKey: "espresso",
      priceMinor: 18500,
      priceMinorL: 0,
      isActive: true,
      sortOrder: 11,
      updatedAt: "2026-11-25T08:00:00.000Z",
    });
    db.audit.push({
      action: "create",
      entity: "menu_item",
      entityId: "mnu-0090",
      actor: "patron@example.com",
      payload: { name: "Fıstıklı Latte", categoryKey: "espresso" },
    });
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(409);
    nothingWritten();
  });
});

describe("POST /api/panel/menu/items: yazımdan sonra", () => {
  it("olay kaydı: create, panel:<ad>, requestId; fiyat listesi işareti düşer", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open({ taxRatePct: 10 })));
    expect(res.status).toBe(201);
    expect(audit.safeAudit).toHaveBeenCalledWith({
      action: "create",
      entity: "menu_item",
      entityId: "mnu-0101",
      actor: "panel:Selin",
      payload: {
        name: "Fıstıklı Latte",
        categoryKey: "espresso",
        priceMinor: 19000,
        priceMinorL: 21000,
        taxRatePct: 10,
        onMenu: true,
        requestId: REQUEST_ID,
        closedBranches: ["marina"],
        via: "panel",
      },
    });
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
  });

  it("onMenu:false taslak açar: menüde değil, fiyat listesi işareti düşmez", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open({ onMenu: false })));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.item).toMatchObject({ isActive: false, onMenu: false });
    expect(store.createMenuItem).toHaveBeenCalledWith(
      expect.objectContaining({ isActive: false }),
    );
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(db.audit[0].payload.onMenu).toBe(false);
  });

  it("olay kaydı yazılamasa da kalem açılmış sayılır (201)", async () => {
    audit.safeAudit.mockResolvedValue(false);
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(201);
  });

  it("veritabanı okunamaz ya da yazılamazsa 503 unavailable", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    store.listMenuItemsForPanel.mockRejectedValueOnce(new Error("down"));
    const read = await POST(post(PANEL_KEY, open()));
    expect(read.status).toBe(503);
    expect(await read.json()).toEqual({ error: "unavailable" });
    store.createMenuItem.mockRejectedValueOnce(new Error("down"));
    const write = await POST(post(PANEL_KEY, open()));
    expect(write.status).toBe(503);
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("açılan kalem okumada görünür; okuma homeBranch, categories ve writes.create duyurur", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const { GET } = await import("@/app/api/panel/menu/route");
    expect((await POST(post(PANEL_KEY, open()))).status).toBe(201);
    const res = await GET(signedRaw(PANEL_KEY, "GET", "/api/panel/menu", ""));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.version).toBe(1);
    expect(body.homeBranch).toBe("tuzla");
    expect(body.categories).toEqual([
      { key: "matcha", label: "Matcha Bar" },
      { key: "espresso", label: "Espresso" },
      { key: "dessert", label: "Tatlılar" },
    ]);
    expect(body.writes).toEqual({
      expect: true,
      branch: true,
      branchPrice: true,
      create: true,
      name: true,
      // S3b: kalemin şubeleri (tests/sube/menu-listed-write.test.ts).
      listed: true,
      createBranches: true,
      // Menüden kaldır (S4, tests/sube/menu-archive.test.ts).
      archive: true,
      // Kalemin kategorisi (S5, tests/sube/menu-category-route.test.ts).
      category: true,
      // Tuzla'nın zamanlı fiyatı (3 Ara 2026, tests/sube-zamanli-fiyat).
      homeBranchPrice: true,
    });
    const ids = (body.items as { id: string }[]).map((i) => i.id);
    // Menünün sırası: Latte (4), Iced Latte (9), yeni kalem (10), sonra tatlı.
    expect(ids).toEqual(["mnu-0007", "mnu-0011", "mnu-0101", "mnu-0059"]);
  });

  it("kasanın anahtarıyla okuma da yeni alanları alır, zararsız", async () => {
    const { GET } = await import("@/app/api/panel/menu/route");
    const res = await GET(signedRaw(LAFPOS_KEY, "GET", "/api/panel/menu", ""));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.branch).toBe("marina");
    expect(body.homeBranch).toBe("tuzla");
    expect(body.categories).toHaveLength(3);
    expect(body.writes.create).toBe(true);
  });
});

describe("POST /api/panel/menu/items: kalem ana şubenin (29 Kas 2026)", () => {
  it("açılan kalem öteki şubede listesiz doğar (S3; Tükendi değil), ana şubede açık", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const { GET } = await import("@/app/api/panel/menu/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.otherBranchesClosed).toBe(true);
    // Yanıttaki kalem ana şubenin: satışta.
    expect(body.item).toMatchObject({ isActive: true, onMenu: true });
    // S3 (30 Kas 2026): "Tükendi" satırı değil, listesiz satır.
    expect(availability.writeBranchAvailability).not.toHaveBeenCalled();
    expect(availability.writeBranchNotListed).toHaveBeenCalledTimes(1);
    expect(availability.writeBranchNotListed).toHaveBeenCalledWith(
      "mnu-0101",
      "marina",
      "panel:Selin",
    );
    const itemIn = async (path: string) => {
      const read = await (
        await GET(signedRaw(PANEL_KEY, "GET", path, ""))
      ).json();
      return (read.items as { id: string }[]).find((i) => i.id === "mnu-0101");
    };
    expect(await itemIn("/api/panel/menu?branch=marina")).toMatchObject({
      isActive: false,
      onMenu: true,
      listed: false,
      branches: ["tuzla"],
    });
    expect(await itemIn("/api/panel/menu")).toMatchObject({
      isActive: true,
      onMenu: true,
      listed: true,
      branches: ["tuzla"],
    });
  });

  it("sitenin bildiği her öteki şubede listesiz (SITE_BRANCHES)", async () => {
    process.env.SITE_BRANCHES = "tuzla,marina,kadikoy";
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(201);
    expect((await res.json()).item.branches).toEqual(["tuzla"]);
    expect(db.rows.map((r) => [r.branch, r.listed, r.isActive])).toEqual([
      ["marina", false, true],
      ["kadikoy", false, true],
    ]);
    expect(db.audit[0].payload.closedBranches).toEqual(["marina", "kadikoy"]);
  });

  it("onMenu:false taslakta da öteki şubelerde listesiz", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open({ onMenu: false })));
    expect(res.status).toBe(201);
    expect((await res.json()).otherBranchesClosed).toBe(true);
    expect(db.rows).toEqual([
      expect.objectContaining({
        menuItemId: "mnu-0101",
        branch: "marina",
        listed: false,
      }),
    ]);
  });

  it("aynı requestId tekrarı ikinci kez satır yazmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    expect((await POST(post(PANEL_KEY, open()))).status).toBe(201);
    const again = await POST(post(PANEL_KEY, open()));
    expect(again.status).toBe(200);
    const repeat = await again.json();
    expect(repeat).not.toHaveProperty("otherBranchesClosed");
    // Tekrarın kalemi de şubelerini okur (S3).
    expect(repeat.item).toMatchObject({ listed: true, branches: ["tuzla"] });
    expect(availability.writeBranchNotListed).toHaveBeenCalledTimes(1);
    expect(db.rows).toHaveLength(1);
  });

  it("satır yazılamazsa kalem yine açılmış sayılır: 201, otherBranchesClosed false, günlükte", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    availability.writeBranchNotListed.mockRejectedValueOnce(new Error("down"));
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.created).toBe(true);
    expect(body.otherBranchesClosed).toBe(false);
    expect(logged).toHaveBeenCalledWith(
      "[panel-menu] mnu-0101 not closed at marina",
      expect.any(Error),
    );
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    expect(db.audit[0].payload.closedBranches).toEqual([]);
    // Satır yazılmadı: kalem Marina'da da listeli (bugünkü gibi satışta).
    expect(body.item.branches).toEqual(["tuzla", "marina"]);

    // Satır bu arada yazılmış (stale): yine false, kalem açık.
    availability.writeBranchNotListed.mockResolvedValueOnce({
      ok: false,
      reason: "stale",
    });
    const other = await POST(post(PANEL_KEY, open({ name: "Bal Latte" })));
    expect(other.status).toBe(201);
    expect((await other.json()).otherBranchesClosed).toBe(false);
    logged.mockRestore();
  });

  it("öteki şube yoksa (SITE_BRANCHES=tuzla) satır yazılmaz, otherBranchesClosed true", async () => {
    process.env.SITE_BRANCHES = "tuzla";
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post(PANEL_KEY, open()));
    expect((await res.json()).otherBranchesClosed).toBe(true);
    expect(availability.writeBranchNotListed).not.toHaveBeenCalled();
  });
});

describe("menu-create-core", () => {
  it("menuNameKey: Türkçe küçük harf, i ailesi, boşluk katlaması", () => {
    expect(menuNameKey("  FISTIKLI   Latte ")).toBe(
      menuNameKey("fıstıklı latte"),
    );
    expect(menuNameKey("İRMİK HELVA")).toBe(menuNameKey("irmik helva"));
    expect(menuNameKey("Iced Latte")).toBe(menuNameKey("ICED LATTE"));
    expect(menuNameKey("Çay")).not.toBe(menuNameKey("Cay"));
    // Ayrışık (NFD) yazılan "ş" birleşiğiyle aynı.
    expect(menuNameKey("Şeftali".normalize("NFD"))).toBe(
      menuNameKey("şeftali"),
    );
    expect(findSameName([{ name: "Latte" }], "Latte Macchiato")).toBeNull();
  });

  it("branchesClosedAtOpen: ana şube dışındaki bilinen şubeler", () => {
    expect(branchesClosedAtOpen({})).toEqual(["marina"]);
    expect(branchesClosedAtOpen({ SITE_BRANCHES: "marina,kadikoy" })).toEqual([
      "marina",
      "kadikoy",
    ]);
    expect(branchesClosedAtOpen({ SITE_BRANCHES: "tuzla" })).toEqual([]);
  });

  it("sortOrderAtEnd: kategorinin en büyük sırasından bir sonra; boşsa 0", () => {
    const items = [
      { categoryKey: "espresso", sortOrder: 4 },
      { categoryKey: "espresso", sortOrder: 12 },
      { categoryKey: "dessert", sortOrder: 40 },
    ];
    expect(sortOrderAtEnd(items, "espresso")).toBe(13);
    expect(sortOrderAtEnd(items, "matcha")).toBe(0);
  });

  it("openedByRequest: yalnız create kaydındaki aynı requestId", () => {
    const rows = [
      { action: "update", payload: { requestId: REQUEST_ID } },
      { action: "create", payload: { name: "Latte" } },
    ];
    expect(openedByRequest(rows, REQUEST_ID)).toBe(false);
    expect(
      openedByRequest(
        [...rows, { action: "create", payload: { requestId: REQUEST_ID } }],
        REQUEST_ID.toUpperCase(),
      ),
    ).toBe(true);
  });

  it("parsePanelMenuCreate: varsayılanlar ve küçük harfli requestId", () => {
    const parsed = parsePanelMenuCreate(
      {
        requestId: REQUEST_ID.toUpperCase(),
        actor: "Selin",
        name: "Latte",
        categoryKey: "espresso",
        priceMinor: 13000,
      },
      ["espresso"],
    );
    expect(parsed).toEqual({
      ok: true,
      create: {
        requestId: REQUEST_ID,
        actor: "Selin",
        name: "Latte",
        categoryKey: "espresso",
        priceMinor: 13000,
        priceMinorL: 0,
        taxRatePct: null,
        onMenu: true,
        desc: "",
      },
    });
  });
});
