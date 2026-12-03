import { beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  changedSaleFields,
  PANEL_MENU_WRITES,
  parsePanelMenuChange,
  saleWriteGuard,
  staleSaleFields,
} from "@/lib/panel/menu-link-core";

// Panelden kalemin kategorisi (S5, 1 Ara 2026, `POST /api/panel/menu`
// `categoryKey`, docs/PANEL-MENU.md "Kalemin kategorisi"). Ad yazımı
// testinin (menu-rename-route.test.ts) kardeşi. Veri katmanı taklit: hangi
// sütunun hangi koşulla yazıldığı, kalemin yeni kategoride düştüğü Sıra ve
// olay kaydı denetlenir. Veri katmanının kendisi (`pub:menu`, koşullu
// UPDATE) menu-category-store.test.ts'te.

const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  MENU_CATEGORY_KEYS: ["ice-coffee", "smoothie", "frozen"],
  MENU_CATEGORY_LABELS: {
    "ice-coffee": "Soğuk Kahve",
    smoothie: "Smoothie",
    frozen: "Frozen",
  },
}));
const availability = vi.hoisted(() => ({
  getBranchAvailability: vi.fn(),
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchAvailability: vi.fn(),
  writeBranchListed: vi.fn(),
}));
const branchPrices = vi.hoisted(() => ({
  listBranchPrices: vi.fn(),
  insertBranchPrice: vi.fn(),
  deleteFutureBranchPrice: vi.fn(),
}));
const audit = vi.hoisted(() => ({ safeAudit: vi.fn() }));

vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/menu-panel-images", () => panelImages);
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => branchPrices);
vi.mock("@/lib/admin/audit", () => audit);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";

function post(who: "panel" | "lafpos", body: object): Request {
  const url = new URL("/api/panel/menu", "https://laffogato.net");
  const raw = JSON.stringify(body);
  return new Request(url, {
    method: "POST",
    headers: {
      ...signedHeaders(
        who === "panel" ? PANEL_KEY : LAFPOS_KEY,
        "POST",
        url,
        raw,
      ),
      "content-type": "application/json",
    },
    body: raw,
  });
}

function get(who: "panel" | "lafpos"): Request {
  const url = new URL("/api/panel/menu", "https://laffogato.net");
  return new Request(url, {
    method: "GET",
    headers: signedHeaders(
      who === "panel" ? PANEL_KEY : LAFPOS_KEY,
      "GET",
      url,
      "",
    ),
  });
}

const KEYS = store.MENU_CATEGORY_KEYS;

const americano = {
  id: "mnu-0022",
  name: "Buzlu Americano",
  categoryKey: "ice-coffee",
  priceMinor: 17500,
  priceMinorL: 19500,
  isActive: true,
  sortOrder: 2,
  updatedAt: "2026-11-29T08:00:00.000Z",
};
const strawberry = {
  ...americano,
  id: "mnu-0083",
  name: "Strawberry Smoothie",
  categoryKey: "smoothie",
  sortOrder: 4,
};
const mango = {
  ...americano,
  id: "mnu-0084",
  name: "Mango Smoothie",
  categoryKey: "smoothie",
  sortOrder: 9,
};
/** Menüden kaldırılmış, Sırası en büyük: geri konunca da çakışmasın. */
const banana = {
  ...americano,
  id: "mnu-0085",
  name: "Banana Smoothie",
  categoryKey: "smoothie",
  sortOrder: 12,
  isActive: false,
  archivedAt: "2026-11-30T18:00:00.000Z",
};

beforeEach(() => {
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.LAFPOS_BRANCHES;
  delete process.env.SITE_BRANCHES;
  for (const group of [store, availability, branchPrices, audit]) {
    for (const fn of Object.values(group)) {
      if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
    }
  }
  availability.getBranchAvailability.mockResolvedValue(null);
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.listNotListedRows.mockResolvedValue([]);
  branchPrices.listBranchPrices.mockResolvedValue([]);
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
  store.getMenuItemForPanel.mockResolvedValue(americano);
  store.listMenuItemsForPanel.mockResolvedValue([
    americano,
    strawberry,
    mango,
    banana,
  ]);
});

describe("çekirdek: categoryKey alanı", () => {
  it("anahtar kırpılır; sitenin kategorilerinden biri değilse, boşsa ya da metin değilse 400 categoryKey", () => {
    expect(
      parsePanelMenuChange(
        { id: "mnu-0022", categoryKey: " smoothie ", actor: "Ayşe" },
        KEYS,
      ),
    ).toEqual({
      ok: true,
      change: { id: "mnu-0022", categoryKey: "smoothie", actor: "Ayşe" },
    });
    for (const categoryKey of ["pasta", "Smoothie", "", "   ", 5, null]) {
      expect(
        parsePanelMenuChange(
          { id: "mnu-0022", categoryKey, actor: "Ayşe" },
          KEYS,
        ),
      ).toEqual({ ok: false, field: "categoryKey" });
    }
  });

  it("siteninkiler verilmezse yalnız biçim denetlenir", () => {
    expect(
      parsePanelMenuChange({
        id: "mnu-0022",
        categoryKey: "pasta",
        actor: "Ayşe",
      }),
    ).toMatchObject({ ok: true });
    expect(
      parsePanelMenuChange({ id: "mnu-0022", categoryKey: 5, actor: "Ayşe" }),
    ).toEqual({ ok: false, field: "categoryKey" });
  });

  it("tek başına geçerli alan; fiyat, durum ve adla birlikte gelebilir", () => {
    expect(
      parsePanelMenuChange(
        {
          id: "mnu-0022",
          categoryKey: "smoothie",
          priceMinor: 18000,
          isActive: false,
          name: "Iced Americano",
          actor: "Ayşe",
          expect: { categoryKey: "ice-coffee", priceMinor: 17500 },
        },
        KEYS,
      ),
    ).toMatchObject({ ok: true });
  });

  it("branchPrice, listed ve archived ile birlikte gelmez (ad kuralı)", () => {
    expect(
      parsePanelMenuChange(
        {
          id: "mnu-0022",
          categoryKey: "smoothie",
          actor: "Ayşe",
          branchPrice: {
            priceMinor: 100,
            effectiveFrom: "2026-12-02T05:00:00Z",
          },
        },
        KEYS,
      ),
    ).toEqual({ ok: false, field: "branchPrice" });
    expect(
      parsePanelMenuChange(
        {
          id: "mnu-0022",
          categoryKey: "smoothie",
          listed: true,
          actor: "Ayşe",
        },
        KEYS,
      ),
    ).toEqual({ ok: false, field: "listed" });
    expect(
      parsePanelMenuChange(
        {
          id: "mnu-0022",
          categoryKey: "smoothie",
          archived: true,
          actor: "Ayşe",
        },
        KEYS,
      ),
    ).toEqual({ ok: false, field: "archived" });
  });

  it("alan yok sayılmaz: hiçbir satış alanı yoksa 400 fields, yalnız categoryKey yeter", () => {
    expect(
      parsePanelMenuChange({ id: "mnu-0022", actor: "Ayşe" }, KEYS),
    ).toEqual({ ok: false, field: "fields" });
    expect(
      parsePanelMenuChange(
        { id: "mnu-0022", categoryKey: "frozen", actor: "Ayşe" },
        KEYS,
      ),
    ).toMatchObject({ ok: true });
  });

  it("yalnız farklı kategori değişiklik sayılır", () => {
    expect(changedSaleFields(americano, { categoryKey: "ice-coffee" })).toEqual(
      {},
    );
    expect(changedSaleFields(americano, { categoryKey: "smoothie" })).toEqual({
      categoryKey: "smoothie",
    });
  });

  it("expect.categoryKey: başkası taşıdıysa bayat; koşul eski kategori", () => {
    const fields = { categoryKey: "smoothie" };
    expect(
      staleSaleFields(americano, fields, { categoryKey: "ice-coffee" }),
    ).toEqual([]);
    expect(
      staleSaleFields(americano, fields, { categoryKey: "frozen" }),
    ).toEqual(["categoryKey"]);
    expect(
      saleWriteGuard(americano, fields, { categoryKey: "ice-coffee" }),
    ).toEqual({ categoryKey: "ice-coffee" });
    expect(saleWriteGuard(americano, fields, undefined)).toBeNull();
    // Yazılmayacak alanın beklentisine bakılmaz.
    expect(
      staleSaleFields(
        americano,
        { name: "Iced Americano" },
        {
          categoryKey: "frozen",
        },
      ),
    ).toEqual([]);
  });

  it("writes.category duyurulur; öteki bayraklar aynı", () => {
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
});

describe("GET /api/panel/menu writes.category", () => {
  it("panelin okumasında writes.category true; eski alanlar yerinde, kalem biçimi aynı", async () => {
    const { GET } = await import("@/app/api/panel/menu/route");
    const res = await GET(get("panel"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.version).toBe(1);
    expect(body.writes).toEqual({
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
    expect(body.categories).toEqual([
      { key: "ice-coffee", label: "Soğuk Kahve" },
      { key: "smoothie", label: "Smoothie" },
      { key: "frozen", label: "Frozen" },
    ]);
    const item = (body.items as Array<Record<string, unknown>>).find(
      (i) => i.id === "mnu-0022",
    );
    expect(item).toMatchObject({
      categoryKey: "ice-coffee",
      categoryLabel: "Soğuk Kahve",
      sortOrder: 2,
    });
  });
});

describe("POST /api/panel/menu categoryKey", () => {
  it("panel kalemi taşır: tek UPDATE (kategori ve yeni kategorinin sonundaki Sıra), eski kategoriyle koşullu; olay kaydında previousCategoryKey", async () => {
    const moved = { ...americano, categoryKey: "smoothie", sortOrder: 13 };
    store.setMenuItemSaleFields.mockResolvedValue(moved);
    store.getMenuItemForPanel
      .mockResolvedValueOnce(americano)
      .mockResolvedValueOnce(moved);
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Ayşe",
        expect: { categoryKey: "ice-coffee" },
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).item).toMatchObject({
      id: "mnu-0022",
      name: "Buzlu Americano",
      categoryKey: "smoothie",
      categoryLabel: "Smoothie",
      sortOrder: 13,
      priceMinor: 17500,
    });
    // Smoothie'nin en büyük Sırası 12 (menüden kaldırılmış kalem dahil): 13.
    expect(store.setMenuItemSaleFields).toHaveBeenCalledTimes(1);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      "mnu-0022",
      { categoryKey: "smoothie", sortOrder: 13 },
      { categoryKey: "ice-coffee" },
    );
    // Kategori fiyat değildir: basılı fiyat listesinin tarihi oynamaz.
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "update",
        entity: "menu_item",
        entityId: "mnu-0022",
        actor: "panel:Ayşe",
        payload: expect.objectContaining({
          categoryKey: "smoothie",
          previousCategoryKey: "ice-coffee",
          via: "panel",
        }),
      }),
    );
  });

  it("boş kategoriye taşınan kalemin Sırası 0", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      categoryKey: "frozen",
      sortOrder: 0,
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", { id: "mnu-0022", categoryKey: "frozen", actor: "Ayşe" }),
    );
    expect(res.status).toBe(200);
    // `expect` yok (eski panel): koşulsuz, bugünkü gibi düz UPDATE.
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith("mnu-0022", {
      categoryKey: "frozen",
      sortOrder: 0,
    });
  });

  it("kalemin kendi eski Sırası yeni kategorinin sonunu etkilemez", async () => {
    // Başka kalemlerin Sırası küçük, taşınanınki büyük ama eski kategoride.
    store.getMenuItemForPanel.mockResolvedValue({
      ...americano,
      sortOrder: 50,
    });
    store.listMenuItemsForPanel.mockResolvedValue([
      { ...americano, sortOrder: 50 },
      strawberry,
    ]);
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      categoryKey: "smoothie",
      sortOrder: 5,
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    await POST(
      post("panel", { id: "mnu-0022", categoryKey: "smoothie", actor: "Ayşe" }),
    );
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith("mnu-0022", {
      categoryKey: "smoothie",
      sortOrder: 5,
    });
  });

  it("aynı kategori: 200, kalem olduğu gibi, yazım ve olay kaydı yok; expect okunmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "ice-coffee",
        actor: "Ayşe",
        expect: { categoryKey: "frozen" },
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).item).toMatchObject({
      id: "mnu-0022",
      categoryKey: "ice-coffee",
      sortOrder: 2,
    });
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("sitenin bilmediği kategori: 400 categoryKey, kalem okunmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    for (const categoryKey of ["pasta", "", 7]) {
      const res = await POST(
        post("panel", { id: "mnu-0022", categoryKey, actor: "Ayşe" }),
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "invalid",
        field: "categoryKey",
      });
    }
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("kasanın anahtarı kategori yazamaz: 403 categoryKey, kalem okunmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("lafpos", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Selin",
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "forbidden",
      field: "categoryKey",
    });
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("panelin eski görüntüsü yeni kategoriyi ezmez: 409 stale, güncel kalemle", async () => {
    store.getMenuItemForPanel.mockResolvedValue({
      ...americano,
      categoryKey: "frozen",
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Ayşe",
        expect: { categoryKey: "ice-coffee" },
      }),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("stale");
    expect(body.item).toMatchObject({
      categoryKey: "frozen",
      categoryLabel: "Frozen",
    });
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("arada taşınan kalem (koşullu UPDATE boş döner): 409 stale", async () => {
    store.setMenuItemSaleFields.mockResolvedValue(null);
    store.getMenuItemForPanel
      .mockResolvedValueOnce(americano)
      .mockResolvedValueOnce({ ...americano, categoryKey: "frozen" });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Ayşe",
        expect: { categoryKey: "ice-coffee" },
      }),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).item.categoryKey).toBe("frozen");
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("kalem yok: 404", async () => {
    store.getMenuItemForPanel.mockResolvedValue(null);
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", { id: "mnu-0022", categoryKey: "smoothie", actor: "Ayşe" }),
    );
    expect(res.status).toBe(404);
  });

  it("fiyat, ad ve kategori birlikte: tek UPDATE, fiyat listesinin tarihi işaretlenir", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      name: "Iced Americano",
      priceMinor: 18000,
      categoryKey: "smoothie",
      sortOrder: 13,
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        name: "Iced Americano",
        priceMinor: 18000,
        actor: "Ayşe",
        expect: {
          categoryKey: "ice-coffee",
          name: "Buzlu Americano",
          priceMinor: 17500,
        },
      }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledTimes(1);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      "mnu-0022",
      {
        priceMinor: 18000,
        name: "Iced Americano",
        categoryKey: "smoothie",
        sortOrder: 13,
      },
      {
        priceMinor: 17500,
        name: "Buzlu Americano",
        categoryKey: "ice-coffee",
      },
    );
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          name: "Iced Americano",
          previousName: "Buzlu Americano",
          priceMinor: 18000,
          categoryKey: "smoothie",
          previousCategoryKey: "ice-coffee",
        }),
      }),
    );
  });

  it("kategorisiz yazımda sortOrder yazılmaz ve kalemlerin tamamı okunmaz", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      priceMinor: 18000,
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    await POST(
      post("panel", { id: "mnu-0022", priceMinor: 18000, actor: "Ayşe" }),
    );
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith("mnu-0022", {
      priceMinor: 18000,
    });
    // Fiyat yazımı kalemlerin tamamını okumaz.
    expect(store.listMenuItemsForPanel).not.toHaveBeenCalled();
  });

  it("şube fiyatıyla birlikte gelmez: 400 branchPrice", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Ayşe",
        branchPrice: { priceMinor: 100, effectiveFrom: "2026-12-02T05:00:00Z" },
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe("branchPrice");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("menüden kaldırılmış kalem de taşınır (ad yazımı gibi), kaldırılmış kalır; geri konunca yeni kategoride döner", async () => {
    const archived = {
      ...americano,
      isActive: false,
      archivedAt: "2026-11-30T18:00:00.000Z",
    };
    const movedArchived = {
      ...archived,
      categoryKey: "smoothie",
      sortOrder: 13,
    };
    store.getMenuItemForPanel
      .mockResolvedValueOnce(archived)
      .mockResolvedValueOnce(movedArchived);
    store.setMenuItemSaleFields.mockResolvedValue(movedArchived);
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        actor: "Ayşe",
        expect: { categoryKey: "ice-coffee" },
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).item).toMatchObject({
      categoryKey: "smoothie",
      archived: true,
      onMenu: false,
      isActive: false,
    });
    // Menünün bayrağına dokunulmaz: yazılan yalnız kategori ve Sıra.
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      "mnu-0022",
      { categoryKey: "smoothie", sortOrder: 13 },
      { categoryKey: "ice-coffee" },
    );
  });

  it("kaldırılmış kalemde kategori ile isActive: true birlikte: 409 archived, hiçbir şey yazılmaz", async () => {
    store.getMenuItemForPanel.mockResolvedValue({
      ...americano,
      isActive: false,
      archivedAt: "2026-11-30T18:00:00.000Z",
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        categoryKey: "smoothie",
        isActive: true,
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("archived");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("veri yazılamazsa 503 unavailable, olay kaydı yok", async () => {
    store.setMenuItemSaleFields.mockRejectedValue(new Error("db down"));
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", { id: "mnu-0022", categoryKey: "smoothie", actor: "Ayşe" }),
    );
    expect(res.status).toBe(503);
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });
});
