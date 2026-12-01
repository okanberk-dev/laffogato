import { beforeEach, describe, expect, it, vi } from "vitest";

import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Köşkün panelinin yazımları (docs/PANEL-MENU.md "Alkollü ad"): kalem açma
// (`POST /api/panel/menu/items`) ve ad yazımı (`POST /api/panel/menu`)
// alkollü bir adı ya da açıklamayı mevcut 400 biçimiyle reddeder: yeni hata
// kodu yok, `{error: "invalid", field}` (+ `message`). Veri katmanı taklit.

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
const BASE = "https://laffogato.net";
const REQUEST_ID = "7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f";

function post(path: string, key: string, body: unknown): Request {
  const url = new URL(path, BASE);
  const raw = JSON.stringify(body);
  return new Request(url, {
    method: "POST",
    headers: {
      ...signedHeaders(key, "POST", url, raw),
      "content-type": "application/json",
    },
    body: raw,
  });
}

function open(extra: Record<string, unknown> = {}) {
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

// Bugünkü menüden iki kalem ve alkollü adlı eski bir kayıt: eski kayıt başka
// bir alan düzenlenince kilitlenmez.
const latte = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 4,
  updatedAt: "2026-11-20T08:00:00.000Z",
};
const oldBaileys = {
  ...latte,
  id: "mnu-0099",
  name: "Baileys Latte",
  sortOrder: 5,
};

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
  store.listMenuItemsForPanel.mockResolvedValue([latte, oldBaileys]);
  store.getMenuItemForPanel.mockImplementation(async (id: string) =>
    [latte, oldBaileys].find((i) => i.id === id) ?? null,
  );
  store.createMenuItem.mockImplementation(
    async (input: Record<string, unknown>) => ({
      id: "mnu-0101",
      ...input,
      updatedAt: "2026-12-02T10:00:00.000Z",
    }),
  );
  store.setMenuItemSaleFields.mockImplementation(
    async (_id: string, fields: Record<string, unknown>) => ({
      ...oldBaileys,
      ...fields,
    }),
  );
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());
  availability.getBranchAvailability.mockResolvedValue(null);
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.listNotListedRows.mockResolvedValue([]);
  availability.writeBranchAvailability.mockImplementation(
    async (
      menuItemId: string,
      branch: string,
      isActive: boolean,
      updatedBy: string,
    ) => ({
      ok: true,
      row: {
        menuItemId,
        branch,
        isActive,
        updatedAt: "2026-12-02T10:00:00.000Z",
        updatedBy,
        listed: true,
      },
    }),
  );
  availability.writeBranchNotListed.mockImplementation(
    async (menuItemId: string, branch: string, updatedBy: string) => ({
      ok: true,
      row: {
        menuItemId,
        branch,
        isActive: true,
        updatedAt: "",
        updatedBy,
        listed: false,
      },
    }),
  );
  branchPrices.listBranchPrices.mockResolvedValue([]);
  audit.safeAudit.mockResolvedValue(true);
  audit.listAuditLogs.mockResolvedValue([]);
});

describe("POST /api/panel/menu/items: alkollü ad ve açıklama", () => {
  it.each([
    ["Baileys Latte", { name: "Baileys Latte" }, "name"],
    ["Viskili Kahve", { name: "Viskili Kahve" }, "name"],
    ["açıklamada rom", { desc: "Üzerine bir kadeh rom eklenir." }, "desc"],
  ])("%s: 400 invalid, field %s, hiçbir şey okunmaz ya da yazılmaz", async (_t, extra, field) => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(post("/api/panel/menu/items", PANEL_KEY, open(extra)));
    expect(res.status).toBe(400);
    const body = await res.json();
    // Yeni hata kodu yok: panelin ve kasanın bildiği `invalid` + `field`.
    expect(body.error).toBe("invalid");
    expect(body.field).toBe(field);
    expect(body.message).toContain("Alkollü ürün menüye eklenemez");
    expect(body.message).toContain("App Store'da 4+");
    expect(store.listMenuItemsForPanel).not.toHaveBeenCalled();
    expect(store.createMenuItem).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("ileti eşleşen sözcüğü yazıldığı gibi söyler", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post("/api/panel/menu/items", PANEL_KEY, open({ name: "Kırmızı ŞARAP" })),
    );
    expect((await res.json()).message).toBe(
      "Alkollü ürün menüye eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"ŞARAP\")",
    );
  });

  it.each([
    "Amaretto Latte",
    "Irish Cream Latte",
    "Virgin Mojito",
    "Alkolsüz Bira",
    "Cinnamon Roll",
    "Tiramisu",
  ])("%s açılır (201)", async (name) => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post("/api/panel/menu/items", PANEL_KEY, open({ name })),
    );
    expect(res.status).toBe(201);
    expect((await res.json()).item.name).toBe(name);
    expect(store.createMenuItem).toHaveBeenCalledTimes(1);
  });

  it("kasanın anahtarı yine 403 (alkol denetimi imzadan sonra gelir)", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      post("/api/panel/menu/items", LAFPOS_KEY, open({ name: "Baileys" })),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
  });

  it("imzasız istek yine 401", async () => {
    const { POST } = await import("@/app/api/panel/menu/items/route");
    const res = await POST(
      new Request(new URL("/api/panel/menu/items", BASE), {
        method: "POST",
        body: JSON.stringify(open({ name: "Baileys" })),
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe("POST /api/panel/menu: ad yazımı", () => {
  it("alkollü yeni ad: 400 invalid, field name; hiçbir şey yazılmaz", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", PANEL_KEY, {
        id: "mnu-0007",
        name: "Votka Latte",
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid");
    expect(body.field).toBe("name");
    expect(body.message).toContain("Votka");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("alkolsüz ya da şurup adı yazılır (200)", async () => {
    store.getMenuItemForPanel
      .mockResolvedValueOnce(latte)
      .mockResolvedValueOnce({ ...latte, name: "Amaretto Latte" });
    store.setMenuItemSaleFields.mockResolvedValue({
      ...latte,
      name: "Amaretto Latte",
    });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", PANEL_KEY, {
        id: "mnu-0007",
        name: "Amaretto Latte",
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledTimes(1);
  });

  it("alkollü adlı eski kalemin fiyatı, adı değişmeden, yazılır: kilitlenmez", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", PANEL_KEY, {
        id: "mnu-0099",
        // Panel adı fiyatla birlikte aynen gönderir: değişmeyen ad okunmaz.
        name: "Baileys Latte",
        priceMinor: 14000,
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(200);
    expect(store.setMenuItemSaleFields).toHaveBeenCalledTimes(1);
    expect(store.setMenuItemSaleFields.mock.calls[0][1]).toEqual({
      priceMinor: 14000,
    });
  });

  it("alkollü adlı eski kalem temiz bir adla düzeltilebilir", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", PANEL_KEY, {
        id: "mnu-0099",
        name: "Karamelli Latte",
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(200);
  });

  it("Tükendi / Satışa aç (ad yok) alkollü adlı eski kalemde de çalışır", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", PANEL_KEY, {
        id: "mnu-0099",
        isActive: false,
        actor: "Ayşe",
      }),
    );
    expect(res.status).toBe(200);
  });

  it("kasanın anahtarı ad yazımında yine 403 field name", async () => {
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      post("/api/panel/menu", LAFPOS_KEY, {
        id: "mnu-0007",
        name: "Votka Latte",
        actor: "kasa",
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden", field: "name" });
  });
});
