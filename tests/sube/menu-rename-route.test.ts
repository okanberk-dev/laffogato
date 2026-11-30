import { beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  changedSaleFields,
  parsePanelMenuChange,
  saleWriteGuard,
  staleSaleFields,
} from "@/lib/panel/menu-link-core";

// Panelden kalemin adı (29 Kas 2026, `POST /api/panel/menu` `name`,
// docs/PANEL-MENU.md "Kalemin adı"). Sahip: ModPOS'taki adlar sitede,
// uygulamada ve kasada aynı olsun. Veri katmanı taklit: hangi sütunun hangi
// koşulla yazıldığı ve olay kaydı denetlenir.

// İçerik alanları (S2, 30 Kas 2026): oranın ayarı ve görsel adresleri.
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
const strawberrySmoothie = {
  ...americano,
  id: "mnu-0083",
  name: "Strawberry Smoothie",
  categoryKey: "smoothie",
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
    strawberrySmoothie,
  ]);
});

describe("çekirdek: name alanı", () => {
  it("ad kırpılır; boş, 120'den uzun ve sayı olmayan ad 400 name", () => {
    const ok = parsePanelMenuChange({
      id: "mnu-0022",
      name: "  Iced Americano ",
      actor: "Ayşe",
    });
    expect(ok).toEqual({
      ok: true,
      change: { id: "mnu-0022", name: "Iced Americano", actor: "Ayşe" },
    });
    for (const name of ["", "   ", "x".repeat(121), 5]) {
      expect(
        parsePanelMenuChange({ id: "mnu-0022", name, actor: "Ayşe" }),
      ).toEqual({ ok: false, field: "name" });
    }
  });

  it("şube fiyatıyla birlikte ad gelmez (branchPrice)", () => {
    expect(
      parsePanelMenuChange({
        id: "mnu-0022",
        name: "Iced Americano",
        actor: "Ayşe",
        branchPrice: { priceMinor: 100, effectiveFrom: "2026-12-01T05:00:00Z" },
      }),
    ).toEqual({ ok: false, field: "branchPrice" });
  });

  it("yalnız farklı ad değişiklik sayılır; harf büyüklüğü fark eder", () => {
    expect(changedSaleFields(americano, { name: "Buzlu Americano" })).toEqual(
      {},
    );
    expect(changedSaleFields(americano, { name: "buzlu americano" })).toEqual({
      name: "buzlu americano",
    });
  });

  it("expect.name: başkası adı değiştirdiyse bayat; koşul eski ad", () => {
    const fields = { name: "Iced Americano" };
    expect(
      staleSaleFields(americano, fields, { name: "Buzlu Americano" }),
    ).toEqual([]);
    expect(
      staleSaleFields(americano, fields, { name: "Americano (Buzlu)" }),
    ).toEqual(["name"]);
    expect(
      saleWriteGuard(americano, fields, { name: "Buzlu Americano" }),
    ).toEqual({
      name: "Buzlu Americano",
    });
    expect(saleWriteGuard(americano, fields, undefined)).toBeNull();
  });
});

describe("POST /api/panel/menu name", () => {
  it("panel adı değiştirir: tek UPDATE, eski adla koşullu; olay kaydında eski ad", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      name: "Iced Americano",
    });
    store.getMenuItemForPanel
      .mockResolvedValueOnce(americano)
      .mockResolvedValueOnce({ ...americano, name: "Iced Americano" });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        name: "Iced Americano",
        actor: "Ayşe",
        expect: { name: "Buzlu Americano" },
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).item).toMatchObject({
      id: "mnu-0022",
      name: "Iced Americano",
      priceMinor: 17500,
      priceMinorL: 19500,
    });
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      "mnu-0022",
      { name: "Iced Americano" },
      { name: "Buzlu Americano" },
    );
    // Ad fiyat değildir: basılı fiyat listesinin tarihi oynamaz.
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(audit.safeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "update",
        entity: "menu_item",
        entityId: "mnu-0022",
        actor: "panel:Ayşe",
        payload: expect.objectContaining({
          name: "Iced Americano",
          previousName: "Buzlu Americano",
          via: "panel",
        }),
      }),
    );
  });

  it("aynı ad yeniden gelirse hiçbir şey yazılmaz (200, kalem olduğu gibi)", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", { id: "mnu-0022", name: "Buzlu Americano", actor: "Ayşe" }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("panelin eski görüntüsü yeni adı ezmez: 409 stale", async () => {
    store.getMenuItemForPanel.mockResolvedValue({
      ...americano,
      name: "Americano (Buzlu)",
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        name: "Iced Americano",
        actor: "Ayşe",
        expect: { name: "Buzlu Americano" },
      }),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("stale");
    expect(body.item.name).toBe("Americano (Buzlu)");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("arada yazılan ad (koşullu UPDATE boş döner): 409 stale", async () => {
    store.setMenuItemSaleFields.mockResolvedValue(null);
    store.getMenuItemForPanel
      .mockResolvedValueOnce(americano)
      .mockResolvedValueOnce({ ...americano, name: "Americano (Buzlu)" });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        name: "Iced Americano",
        actor: "Ayşe",
        expect: { name: "Buzlu Americano" },
      }),
    );
    expect(res.status).toBe(409);
    expect((await res.json()).item.name).toBe("Americano (Buzlu)");
  });

  it("başka kalemin adı (Türkçe harf ve boşluk farkı sayılmaz): 409 duplicate_name", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        name: "STRAWBERRY  smoothie",
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("duplicate_name");
    expect(body.same).toEqual({ id: "mnu-0083", name: "Strawberry Smoothie" });
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("kalemin kendi adının yazımı düzelir (aynı ad kuralı kendine bakmaz)", async () => {
    store.getMenuItemForPanel.mockResolvedValue(strawberrySmoothie);
    store.setMenuItemSaleFields.mockResolvedValue({
      ...strawberrySmoothie,
      name: "STRAWBERRY SMOOTHIE",
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0083",
        name: "STRAWBERRY SMOOTHIE",
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith("mnu-0083", {
      name: "STRAWBERRY SMOOTHIE",
    });
  });

  it("kasanın anahtarı ad yazamaz: 403 name, kalem okunmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("lafpos", {
        id: "mnu-0022",
        name: "Iced Americano",
        actor: "Selin",
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden", field: "name" });
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("ad ve fiyat birlikte: tek UPDATE, fiyat listesinin tarihi işaretlenir", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({
      ...americano,
      name: "Iced Americano",
      priceMinor: 18000,
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("panel", {
        id: "mnu-0022",
        name: "Iced Americano",
        priceMinor: 18000,
        actor: "Ayşe",
        expect: { name: "Buzlu Americano", priceMinor: 17500 },
      }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledTimes(1);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledWith(
      "mnu-0022",
      { priceMinor: 18000, name: "Iced Americano" },
      { priceMinor: 17500, name: "Buzlu Americano" },
    );
    expect(store.markMenuPricesChanged).toHaveBeenCalledTimes(1);
  });
});
