import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { imageVersion } from "@/lib/admin/image-bytes";
import { menuImagePath, servedImage } from "@/lib/admin/image-url";
import { toMobileMenuItem } from "@/lib/mobile/menu-mapper";
import { signedHeaders } from "@/lib/panel/karaoke-sync-core";
import {
  PANEL_MENU_IMAGE_MAX,
  PANEL_MENU_VERSION,
  PANEL_MENU_WRITES,
  panelImageAddress,
  panelMenuCategories,
  sortForPanelMenu,
  toPanelMenuItem,
  type PanelMenuItem,
} from "@/lib/panel/menu-link-core";
import { LEGAL_TAX_RATES, menuItemTaxRate } from "@/lib/utils/kdv";

// İçerik alanları (S2, 30 Kas 2026; docs/PANEL-MENU.md "İçerik alanları"):
// imzalı menü okumasında her kalem `taxRatePct`, `image`, `desc`,
// `allergens`, `tags` da taşır. Eski alanlar aynen; yazım yeni alan almaz;
// görsel adres, veri değil. Veri katmanı taklit.

const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const store = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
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

/** The ten fields every read carried before S2, in their order. */
const OLD_FIELDS = [
  "id",
  "name",
  "categoryKey",
  "categoryLabel",
  "priceMinor",
  "priceMinorL",
  "isActive",
  "onMenu",
  "sortOrder",
  "updatedAt",
];
const CONTENT_FIELDS = ["taxRatePct", "image", "desc", "allergens", "tags"];
/** The item's branches (S3, 30 Kas 2026), after the content fields. */
const S3_FIELDS = ["listed", "branches"];

/** A photo uploaded before the R2 move: a data URL of a realistic size. */
const DATA_PHOTO = `data:image/webp;base64,${"QUJD".repeat(50_000)}`;
const R2_PHOTO =
  "https://pub-0123456789abcdef.r2.dev/img/6f1c2a9d3b40e1a2.webp";

// Own rate 20 (a set), photo on R2, every content field filled.
const latte = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: "2026-11-20T08:00:00.000Z",
  desc: "Çift shot espresso, buharda ısıtılmış süt.",
  tags: ["signature", "iced"],
  allergens: ["sut", "gluten"],
  taxRatePct: 20,
};
// No rate of its own (null: the menu rate), an uploaded photo.
const mocha = {
  id: "mnu-0012",
  name: "Mocha",
  categoryKey: "espresso",
  priceMinor: 15000,
  priceMinorL: 17000,
  isActive: true,
  sortOrder: 2,
  updatedAt: "2026-11-21T08:00:00.000Z",
  desc: "Espresso, bitter çikolata, süt.",
  tags: [],
  allergens: [],
  taxRatePct: null,
};
// A row from before the columns (no keys at all): every empty case.
const cake = {
  id: "mnu-0059",
  name: "Cheesecake",
  categoryKey: "dessert",
  priceMinor: 18000,
  priceMinorL: 0,
  isActive: true,
  sortOrder: 1,
  updatedAt: "2026-11-20T08:00:00.000Z",
};
const ITEMS = [latte, mocha, cake];
const RATES = { ...LEGAL_TAX_RATES, menu: 1 };
const IMAGES = new Map([
  [latte.id, R2_PHOTO],
  [mocha.id, menuImagePath(mocha.id, imageVersion(DATA_PHOTO))],
]);

const env = { ...process.env };

beforeEach(() => {
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.LAFPOS_BRANCHES;
  delete process.env.SITE_BRANCHES;
  for (const group of [store, panelImages, availability, prices, audit]) {
    for (const fn of Object.values(group)) {
      if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
    }
  }
  // The settings' menu rate is 1 here, not the legal 10: an item without
  // its own rate shows that the read follows Ayarlar › Vergi.
  store.getSettings.mockResolvedValue({ taxRates: RATES });
  store.listMenuItemsForPanel.mockResolvedValue(ITEMS);
  store.getMenuItemForPanel.mockImplementation(
    async (id: string) => ITEMS.find((i) => i.id === id) ?? null,
  );
  panelImages.listMenuImagesForPanel.mockImplementation(async (id?: string) =>
    id === undefined
      ? IMAGES
      : new Map([...IMAGES].filter(([itemId]) => itemId === id)),
  );
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.listNotListedRows.mockResolvedValue([]);
  availability.getBranchAvailability.mockResolvedValue(null);
  prices.listBranchPrices.mockResolvedValue([]);
  audit.safeAudit.mockResolvedValue(true);
});

afterEach(() => {
  process.env = { ...env };
});

async function read(who: "panel" | "lafpos") {
  const { GET } = await import("@/app/api/panel/menu/route");
  const res = await GET(signed(who, "GET", "/api/panel/menu"));
  expect(res.status).toBe(200);
  const body = await res.json();
  return {
    body,
    byId: new Map((body.items as PanelMenuItem[]).map((i) => [i.id, i])),
  };
}

describe("GET /api/panel/menu: içerik alanları", () => {
  it("her kalemde beşi de var, eski on alan aynen ve önde; version 1", async () => {
    for (const who of ["panel", "lafpos"] as const) {
      const { body } = await read(who);
      expect(body.version).toBe(1);
      expect(PANEL_MENU_VERSION).toBe(1);
      for (const item of body.items as Record<string, unknown>[]) {
        const keys = Object.keys(item);
        expect(keys.slice(0, OLD_FIELDS.length)).toEqual(OLD_FIELDS);
        for (const field of CONTENT_FIELDS) expect(item).toHaveProperty(field);
      }
    }
  });

  it("Tuzla'nın okuması: eski alanlar aynı değerler, içerik dolu", async () => {
    const { byId } = await read("panel");
    expect(byId.get(latte.id)).toEqual({
      id: "mnu-0007",
      name: "Latte",
      categoryKey: "espresso",
      categoryLabel: "Espresso",
      priceMinor: 13000,
      priceMinorL: 15000,
      isActive: true,
      onMenu: true,
      sortOrder: 1,
      updatedAt: latte.updatedAt,
      taxRatePct: 20,
      image: R2_PHOTO,
      desc: "Çift shot espresso, buharda ısıtılmış süt.",
      // The list's own order (src/lib/menu/allergens.ts), not the row's.
      allergens: ["gluten", "sut"],
      tags: ["signature", "iced"],
      // Kalemin şubeleri (S3, 30 Kas 2026; tests/sube/menu-listed.test.ts).
      listed: true,
      branches: ["tuzla", "marina"],
      // Menüden kaldır (S4, 30 Kas 2026; tests/sube/menu-archive.test.ts).
      archived: false,
    });
  });

  it("etkin KDV: kalemin oranı varken o, yokken (null ya da sütunsuz) ayarın menü oranı; sitenin kendi çözümüyle aynı", async () => {
    const { byId } = await read("panel");
    expect(byId.get(latte.id)?.taxRatePct).toBe(20);
    expect(byId.get(mocha.id)?.taxRatePct).toBe(1);
    expect(byId.get(cake.id)?.taxRatePct).toBe(1);
    for (const item of ITEMS) {
      // The order line's rate (store.ts resolveCafeLines → menuItemTaxRate,
      // carried to the receipt and the e-Arşiv invoice) and the app's.
      const own = menuItemTaxRate(
        item as { taxRatePct?: number | null },
        RATES,
      );
      expect(byId.get(item.id)?.taxRatePct).toBe(own);
      expect(byId.get(item.id)?.taxRatePct).toBe(
        toMobileMenuItem(
          { ...item, hue: "", image: "", desc: "", tags: [] } as never,
          BASE,
          RATES,
        ).taxRatePct,
      );
    }
  });

  it("ayarda geçersiz oran: yasal menü oranı (%10), sitenin her yerindeki gibi", async () => {
    store.getSettings.mockResolvedValue({ taxRates: {} });
    const { byId } = await read("panel");
    expect(byId.get(mocha.id)?.taxRatePct).toBe(10);
    expect(byId.get(latte.id)?.taxRatePct).toBe(20);
  });

  it("boş durumlar: görselsiz, açıklamasız, alerjensiz, etiketsiz kalem null / []", async () => {
    const { byId } = await read("panel");
    const empty = byId.get(cake.id);
    expect(empty?.image).toBeNull();
    expect(empty?.desc).toBeNull();
    expect(empty?.allergens).toEqual([]);
    expect(empty?.tags).toEqual([]);
    const m = byId.get(mocha.id);
    expect(m?.allergens).toEqual([]);
    expect(m?.tags).toEqual([]);
  });

  it("yüklenmiş fotoğraf adresiyle gider (müşteri menüsününki), veri değil", async () => {
    const { body, byId } = await read("lafpos");
    expect(byId.get(mocha.id)?.image).toBe(
      servedImage(
        DATA_PHOTO,
        menuImagePath(mocha.id, imageVersion(DATA_PHOTO)),
      ),
    );
    for (const item of body.items as PanelMenuItem[]) {
      if (item.image === null) continue;
      expect(item.image.startsWith("data:")).toBe(false);
      expect(item.image.length).toBeLessThanOrEqual(PANEL_MENU_IMAGE_MAX);
    }
    expect(JSON.stringify(body)).not.toContain("data:");
  });

  it("görsel haritası bir data değeri taşısa bile yanıta girmez", async () => {
    panelImages.listMenuImagesForPanel.mockResolvedValue(
      new Map([[latte.id, DATA_PHOTO]]),
    );
    const { body, byId } = await read("panel");
    expect(byId.get(latte.id)?.image).toBeNull();
    expect(JSON.stringify(body)).not.toContain("data:");
  });

  it("yazım yanıtı da aynı görünümde (tek kalem okuması)", async () => {
    store.setMenuItemSaleFields.mockResolvedValue({ ...mocha });
    availability.writeBranchAvailability.mockResolvedValue({ ok: true });
    const { POST } = await import("@/app/api/panel/menu/route");
    const res = await POST(
      signed("panel", "POST", "/api/panel/menu", {
        id: mocha.id,
        priceMinor: 15500,
        actor: "Selin",
      }),
    );
    expect(res.status).toBe(200);
    const { item } = await res.json();
    expect(item).toMatchObject({
      id: mocha.id,
      taxRatePct: 1,
      image: IMAGES.get(mocha.id),
      desc: mocha.desc,
      allergens: [],
      tags: [],
    });
    expect(panelImages.listMenuImagesForPanel).toHaveBeenCalledWith(mocha.id);
  });
});

describe("POST /api/panel/menu: yazım yeni alan almaz", () => {
  for (const [field, value] of [
    ["taxRatePct", 20],
    ["image", R2_PHOTO],
    ["desc", "yeni açıklama"],
    ["allergens", ["sut"]],
    ["tags", ["new"]],
  ] as const) {
    it(`${field}: 400 invalid, hiçbir şey yazılmaz`, async () => {
      const { POST } = await import("@/app/api/panel/menu/route");
      const res = await POST(
        signed("panel", "POST", "/api/panel/menu", {
          id: latte.id,
          priceMinor: 14000,
          actor: "Selin",
          [field]: value,
        }),
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("invalid");
      expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    });
  }

  it("duyuru: içerik alanları için bayrak yok (S3b'nin `listed` ve `createBranches`'ı içerik değil)", () => {
    expect(PANEL_MENU_WRITES).toEqual({
      expect: true,
      branch: true,
      branchPrice: true,
      create: true,
      name: true,
      listed: true,
      createBranches: true,
      // Menüden kaldır (S4, tests/sube/menu-archive.test.ts).
      archive: true,
      // Kalemin kategorisi (S5, tests/sube/menu-category-route.test.ts).
      category: true,
      // Tuzla'nın zamanlı fiyatı (3 Ara 2026, tests/sube-zamanli-fiyat).
      homeBranchPrice: true,
    });
    for (const field of ["taxRatePct", "image", "desc", "allergens", "tags"]) {
      expect(PANEL_MENU_WRITES).not.toHaveProperty(field);
    }
  });
});

describe("panelImageAddress: müşteri menüsünün adresi", () => {
  const id = "mnu-0007";
  it.each([
    ["yüklenmiş fotoğraf", DATA_PHOTO],
    ["R2'deki fotoğraf", R2_PHOTO],
    ["paketteki fotoğraf", "/menu/matcha-latte.webp"],
  ])("%s: servedImage ile aynı", (_label, stored) => {
    expect(panelImageAddress(id, stored, imageVersion(stored))).toBe(
      servedImage(stored, menuImagePath(id, imageVersion(stored))),
    );
  });

  it("boş, başka data değeri, adres olmayan metin ya da çok uzun: null", () => {
    expect(panelImageAddress(id, "", "")).toBeNull();
    expect(panelImageAddress(id, null, "")).toBeNull();
    expect(panelImageAddress(id, "data:text/html,<b>x</b>", "")).toBeNull();
    expect(panelImageAddress(id, "javascript:alert(1)", "")).toBeNull();
    expect(panelImageAddress(id, "latte.webp", "")).toBeNull();
    expect(
      panelImageAddress(id, `https://x.test/${"a".repeat(3000)}`, ""),
    ).toBeNull();
  });
});

// ─── Yanıt boyutu ────────────────────────────────────────────────────────

/** A menu of `n` items shaped like the köşk's (names, descriptions, photos). */
function realisticMenu(n: number) {
  const names = [
    "Iced Caramel Macchiato",
    "Strawberry Matcha Latte",
    "Flat White",
    "Cortado",
    "Fıstıklı Latte",
    "Şeftalili Soğuk Çay",
    "San Sebastian Cheesecake",
    "Chocolate Frappe",
    "Mango Smoothie",
    "Americano",
  ];
  const descs = [
    "Çift shot espresso, buharda ısıtılmış süt ve karamel sos; buzla servis edilir.",
    "Ceremonial grade matcha, taze çilek püresi ve süt; siparişten sonra çırpılır.",
    "Yoğun espresso üzerine ince mikro köpüklü süt.",
    "Ev yapımı, dilim; yanında mevsim meyvesi.",
    "",
  ];
  const allergens = [
    ["sut"],
    ["sut", "gluten"],
    ["sert_kabuklu", "sut"],
    [],
    null,
  ];
  return Array.from({ length: n }, (_, i) => {
    const id = `mnu-${String(i + 1).padStart(4, "0")}`;
    return {
      item: {
        id,
        name: `${names[i % names.length]} ${i + 1}`,
        categoryKey: i % 4 === 0 ? "dessert" : "espresso",
        priceMinor: 12000 + (i % 9) * 1000,
        priceMinorL: i % 3 === 0 ? 0 : 15000 + (i % 9) * 1000,
        isActive: i % 11 !== 0,
        onMenu: true,
        sortOrder: i,
        updatedAt: "2026-11-29T10:00:00.000Z",
        desc: descs[i % descs.length],
        tags: i % 5 === 0 ? ["signature", "iced"] : i % 7 === 0 ? ["new"] : [],
        allergens: allergens[i % allergens.length],
        taxRatePct: i % 13 === 0 ? 20 : null,
      },
      // 60 % on R2, 20 % still uploaded (a served path), 20 % none.
      image:
        i % 5 < 3
          ? `https://pub-0123456789abcdef.r2.dev/img/${(i * 7919).toString(16).padStart(16, "0")}.webp`
          : i % 5 === 3
            ? menuImagePath(id, imageVersion(`data:image/webp;base64,${i}`))
            : null,
    };
  });
}

function responseBytes(items: object[]): number {
  return Buffer.byteLength(
    JSON.stringify({
      version: 1,
      now: "2026-11-30T10:00:00.000Z",
      branch: "tuzla",
      homeBranch: "tuzla",
      categories: panelMenuCategories(
        store.MENU_CATEGORY_KEYS,
        store.MENU_CATEGORY_LABELS,
      ),
      items,
      writes: PANEL_MENU_WRITES,
    }),
    "utf8",
  );
}

describe("yanıt boyutu: eski ve yeni (150 kalem)", () => {
  it("ölçülür; görseller adres, veri yok", () => {
    const menu = realisticMenu(150);
    const items = sortForPanelMenu(
      menu.map(({ item, image }) =>
        toPanelMenuItem(item, item.categoryKey, {
          taxRatePct: menuItemTaxRate(item, { menu: 10 }),
          image,
          branches: ["tuzla", "marina"],
        }),
      ),
      store.MENU_CATEGORY_KEYS,
    );
    // S2's measure, without the item's branches (S3; measured in
    // tests/sube/menu-listed.test.ts).
    const without = (fields: readonly string[]) =>
      items.map((item) => {
        const copy: Record<string, unknown> = { ...item };
        for (const field of fields) delete copy[field];
        return copy;
      });
    // The old answer: the same items without the five fields.
    const before = responseBytes(without([...CONTENT_FIELDS, ...S3_FIELDS]));
    const after = responseBytes(without(S3_FIELDS));
    console.log(
      `[S2 boyut] 150 kalem: eski ${before} B, yeni ${after} B, fark +${after - before} B (x${(after / before).toFixed(2)})`,
    );
    expect(after).toBeGreaterThan(before);
    // Addresses only: the whole menu stays well under 100 KB.
    expect(after).toBeLessThan(100_000);
    expect(JSON.stringify(items)).not.toContain("data:");
    for (const item of items) {
      if (item.image !== null) {
        expect(item.image.length).toBeLessThanOrEqual(PANEL_MENU_IMAGE_MAX);
      }
    }
  });
});
