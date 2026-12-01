import { beforeEach, describe, expect, it, vi } from "vitest";

import { TAG_MENU, tagsForWrite } from "@/lib/cache/tags";
import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";
import {
  CATEGORY_OPTION_GROUPS,
  isCustomizableCategory,
  ITEM_OPTION_GROUPS_BY_ID,
  OPTION_GROUPS,
  optionGroupsFor,
} from "@/lib/mobile/customization";
import {
  buildMobileMenuCategories,
  toMobileMenuItem,
} from "@/lib/mobile/menu-mapper";

// Kalemin kategorisi, veri katmanında ve uygulamanın yüzünde (S5, 1 Ara 2026;
// docs/PANEL-MENU.md "Kalemin kategorisi"). Veritabanı bellekte bir
// `menu_items` tablosu; store.ts'in gerçek kodu koşar:
//
// - `setMenuItemSaleFields` kategoriyi ve Sırayı tek UPDATE'te yazar,
//   `expect`'in koşulu `"categoryKey" = eski`; koşul tutmazsa satır almaz.
// - Yazım `pub:menu` etiketini düşürür (site, /masa QR menüsü, uygulama,
//   panele ping, kasaların işareti).
// - Web menüsü ve /masa QR menüsü kalemi yeni kategoride, kategorinin sonunda
//   gösterir.
// - Uygulamanın menüsü (`/api/mobile/v1/menu`) alan alan aynı, yalnız
//   `categoryKey` değeri ve kategorinin listesi oynar.
// - UYARI (davranış değişmez): ürüne özel seçenek grupları (`optionGroups`)
//   ve seçenek alınıp alınmayacağı kategoriye bağlıdır; kategori değişince
//   kalemin seçenekleri de değişebilir. Kodun bugünkü hâli kayda geçer.

const availability = vi.hoisted(() => ({
  listBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);

const fake = vi.hoisted(() => ({
  menu: [] as Array<Record<string, unknown>>,
  updates: [] as CompiledQuery[],
  tags: [] as string[],
}));

type Row = Record<string, unknown>;

/** `"col" = $n` or `"col" IS NULL` conditions, ANDed, as the builder writes them. */
function matches(row: Row, where: string, params: readonly unknown[]): boolean {
  return where.split(" AND ").every((cond) => {
    const eq = /^"(\w+)" = \$(\d+)$/.exec(cond);
    if (eq) return row[eq[1]!] === params[Number(eq[2]) - 1];
    const isNull = /^"(\w+)" IS NULL$/.exec(cond);
    if (isNull) return row[isNull[1]!] === null;
    throw new Error(`unexpected condition: ${cond}`);
  });
}

/** Only what `ensureSeed`, the menu reads and the sale-field UPDATE send. */
async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text, params } = query;
  if (text.startsWith("SELECT count(*)")) {
    // Every table already seeded: `ensureSeed` writes nothing.
    return { rows: [{ count: 1 }], rowCount: 1 };
  }
  if (/^SELECT .* FROM "menu_items"/.test(text)) {
    // A read by id (`getMenuItem`) answers that row; any other read, all.
    const byId = /WHERE "id" = \$1/.test(text);
    const rows = fake.menu
      .filter((r) => !byId || r.id === params[0])
      .map((r) => ({ ...r }));
    return { rows, rowCount: rows.length };
  }
  if (text.startsWith('UPDATE "menu_items"')) {
    fake.updates.push(query);
    const parts =
      /^UPDATE "menu_items" SET (.*?) WHERE (.*?)(?: RETURNING .*)?$/.exec(
        text,
      );
    if (!parts) throw new Error(`unexpected update: ${text}`);
    const [, set, where] = parts as unknown as [string, string, string];
    const row = fake.menu.find((r) => matches(r, where, params));
    if (!row) return { rows: [], rowCount: 0 };
    for (const assign of set.split(", ")) {
      const one = /^"(\w+)" = \$(\d+)$/.exec(assign);
      if (!one) throw new Error(`unexpected assignment: ${assign}`);
      row[one[1]!] = params[Number(one[2]) - 1];
    }
    return { rows: [{ ...row }], rowCount: 1 };
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute, {
    // The data layer's own wiring (src/lib/db/index.ts `getDb`): the tags a
    // write expires; a menu table write is `pub:menu`.
    onWrite: (target) => fake.tags.push(...tagsForWrite(target)),
  });
  return { ...actual, getDb: () => db };
});

function menuRow(over: Row): Row {
  return {
    id: "mnu-0007",
    name: "Latte",
    desc: "",
    categoryKey: "espresso",
    priceMinor: 13000,
    priceMinorL: 0,
    isActive: true,
    sortOrder: 1,
    tags: [],
    allergens: null,
    hue: "cream",
    image: "",
    taxRatePct: null,
    updatedAt: "2026-11-20T08:00:00.000Z",
    archivedAt: null,
    ...over,
  };
}

const latte = menuRow({});
const flatWhite = menuRow({ id: "mnu-0008", name: "Flat White", sortOrder: 2 });
const lemonade = menuRow({
  id: "mnu-0040",
  name: "Lemonade",
  categoryKey: "cold",
  sortOrder: 5,
});

beforeEach(() => {
  fake.menu = [latte, flatWhite, lemonade].map((r) => ({ ...r }));
  fake.updates = [];
  fake.tags = [];
  availability.listBranchAvailability.mockReset();
  availability.listBranchAvailability.mockResolvedValue(new Map());
  prices.listBranchPrices.mockReset();
  prices.listBranchPrices.mockResolvedValue([]);
});

describe("setMenuItemSaleFields: kategori ve Sıra tek UPDATE", () => {
  it("SET kategori ve Sıra, koşul eski kategori; satırı döner; pub:menu düşer", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    const next = await setMenuItemSaleFields(
      "mnu-0007",
      { categoryKey: "cold", sortOrder: 6 },
      { categoryKey: "espresso" },
    );
    expect(next).toMatchObject({
      id: "mnu-0007",
      categoryKey: "cold",
      sortOrder: 6,
    });
    expect(fake.updates).toHaveLength(1);
    const text = fake.updates[0]!.text;
    expect(text).toContain('SET "categoryKey" = $1, "sortOrder" = $2');
    expect(text).toContain('WHERE "id" = $4 AND "categoryKey" = $5');
    expect(fake.updates[0]!.params).toEqual([
      "cold",
      6,
      expect.any(String),
      "mnu-0007",
      "espresso",
    ]);
    expect(fake.tags).toContain(TAG_MENU);
  });

  it("koşul tutmazsa (kalem arada taşındı) satır almaz, kategori yerinde", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    fake.menu = fake.menu.map((r) =>
      r.id === "mnu-0007" ? { ...r, categoryKey: "hot" } : r,
    );
    expect(
      await setMenuItemSaleFields(
        "mnu-0007",
        { categoryKey: "cold", sortOrder: 6 },
        { categoryKey: "espresso" },
      ),
    ).toBeNull();
    expect(fake.menu.find((r) => r.id === "mnu-0007")).toMatchObject({
      categoryKey: "hot",
      sortOrder: 1,
    });
  });

  it("koşulsuz (eski panel) düz UPDATE: yalnız kimlik koşulu", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    await setMenuItemSaleFields("mnu-0007", {
      categoryKey: "cold",
      sortOrder: 6,
    });
    expect(fake.updates[0]!.text).toContain('WHERE "id" = $4 RETURNING');
  });

  it("menüden kaldırılmış kalem de taşınır; bayrak ve archivedAt SET'te yok", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    fake.menu = fake.menu.map((r) =>
      r.id === "mnu-0007"
        ? { ...r, isActive: false, archivedAt: new Date("2026-11-30T18:00Z") }
        : r,
    );
    const next = await setMenuItemSaleFields(
      "mnu-0007",
      { categoryKey: "cold", sortOrder: 6 },
      { categoryKey: "espresso" },
    );
    expect(next).toMatchObject({ categoryKey: "cold" });
    const set = fake.updates[0]!.text.split(" WHERE ")[0]!;
    expect(set).not.toContain('"isActive"');
    expect(set).not.toContain('"archivedAt"');
  });
});

describe("taşınan kalem müşteri yüzlerinde yeni kategoride, sonda", () => {
  it("web menüsü (Tuzla) ve Marina'nın QR menüsü", async () => {
    const { listMenuForCustomerLive, setMenuItemSaleFields } =
      await import("@/lib/admin/store");
    await setMenuItemSaleFields(
      "mnu-0007",
      { categoryKey: "cold", sortOrder: 6 },
      { categoryKey: "espresso" },
    );
    for (const branch of ["tuzla", "marina"]) {
      const menu = await listMenuForCustomerLive(branch);
      expect(menu.espresso!.items.map((i) => i.name)).toEqual(["Flat White"]);
      // Lemonade 5, taşınan Latte 6: kategorinin sonunda.
      expect(menu.cold!.items.map((i) => i.name)).toEqual([
        "Lemonade",
        "Latte",
      ]);
    }
  });
});

const STORED = (row: Row) =>
  ({
    ...row,
    updatedAt: String(row.updatedAt),
    archivedAt: null,
  }) as never;

describe("uygulamanın menüsü: biçim aynı, yalnız değer değişir", () => {
  const SITE = "https://laffogato.net";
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

  it("kalemin alanları aynı, yalnız categoryKey (ve seçenek grupları) oynar", () => {
    const before = toMobileMenuItem(STORED(latte), SITE, RATES);
    const after = toMobileMenuItem(
      STORED({ ...latte, categoryKey: "cold" }),
      SITE,
      RATES,
    );
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(before.categoryKey).toBe("espresso");
    expect(after.categoryKey).toBe("cold");
    const { categoryKey: _a, optionGroups: _b, ...restBefore } = before;
    const { categoryKey: _c, optionGroups: _d, ...restAfter } = after;
    void [_a, _b, _c, _d];
    expect(restAfter).toEqual(restBefore);
  });

  it("kategori listeleri: aynı anahtarlar ve sıra; kalem yalnız yeni kategoride", () => {
    const rows = [latte, flatWhite, lemonade].map(STORED);
    const keys = ["espresso", "cold"];
    const before = buildMobileMenuCategories(rows, keys, SITE, RATES);
    const moved = [
      STORED({ ...latte, categoryKey: "cold", sortOrder: 6 }),
      STORED(flatWhite),
      STORED(lemonade),
    ];
    const after = buildMobileMenuCategories(moved, keys, SITE, RATES);
    expect(after.map((c) => c.key)).toEqual(before.map((c) => c.key));
    expect(Object.keys(after[0]!)).toEqual(Object.keys(before[0]!));
    expect(after[0]!.items.map((i) => i.name)).toEqual(["Flat White"]);
    expect(after[1]!.items.map((i) => i.name)).toEqual(["Lemonade", "Latte"]);
  });
});

describe("UYARI: ürüne özel seçenek grupları kategoriye bağlıdır (davranış değişmez)", () => {
  it("adı ve kimliği özel kuralı olmayan kalem kategorisinin gruplarını alır: kategori değişince seçenekleri değişir", () => {
    // Elle açılmış bir kalem: id ve ad tablolarda yok.
    const id = "mnu-0150";
    const name = "Pistachio Latte";
    expect(optionGroupsFor("espresso", name, id)).toEqual([...OPTION_GROUPS]);
    expect(optionGroupsFor("matcha", name, id)).toEqual([
      "milk",
      "sugar",
      "syrup",
    ]);
    expect(optionGroupsFor("hot", name, id)).toEqual(["milk", "sugar"]);
    expect(optionGroupsFor("ice-tea", name, id)).toEqual(["sugar"]);
    expect(optionGroupsFor("smoothie", name, id)).toEqual([]);
    expect(optionGroupsFor("cold", name, id)).toEqual([]);
  });

  it("tatlı, atıştırmalık ve ekstra kategorilerinde seçenek yoktur (uygulama özelleştirme ekranı çizmez, sipariş seçenekleri yok sayar)", () => {
    for (const key of ["dessert", "snack", "extras"]) {
      expect(isCustomizableCategory(key)).toBe(false);
      expect(optionGroupsFor(key, "Pistachio Latte", "mnu-0150")).toEqual([]);
    }
    for (const key of Object.keys(CATEGORY_OPTION_GROUPS)) {
      expect(isCustomizableCategory(key)).toBe(true);
    }
    // Tabloda olmayan bir kategori her grubu korur: yeni kategori kırpılmaz.
    expect(optionGroupsFor("not-a-category", "x", "mnu-0150")).toEqual([
      ...OPTION_GROUPS,
    ]);
  });

  it("kimliği ya da adı kuralı olan kalem kategori değişince de kendi gruplarında kalır (özelleştirilebilir kategoriler arasında)", () => {
    // mnu-0022 "Buzlu Americano": kimlikle kural var.
    expect(ITEM_OPTION_GROUPS_BY_ID["mnu-0022"]).toBeDefined();
    const own = optionGroupsFor("ice-coffee", "Iced Americano", "mnu-0022");
    expect(own).toEqual(["roast", "sugar", "syrup", "extraShot"]);
    expect(optionGroupsFor("matcha", "Iced Americano", "mnu-0022")).toEqual(
      own,
    );
    expect(optionGroupsFor("cold", "Iced Americano", "mnu-0022")).toEqual(own);
    // Ama özelleştirilemeyen kategoriye taşınırsa seçenekler tamamen kalkar.
    expect(optionGroupsFor("dessert", "Iced Americano", "mnu-0022")).toEqual(
      [],
    );
  });
});

// Sitenin kendi formu da kategoriyi yazar (updateMenuItem); panelin taşıması
// formun eski görüntüsüyle geri alınmasın diye form kategoriyi ve Sırayı
// yüklediği değerle taşır (loadedCategoryKey, loadedSortOrder).
describe("sitenin formu: kategori ve Sıra çifti panelin taşımasını geri almaz", () => {
  const loaded = { priceMinor: 13000, priceMinorL: 0, isActive: true };
  const input = (over: Row = {}) => ({
    categoryKey: "espresso",
    name: "Latte",
    desc: "yeni açıklama",
    priceMinor: 13000,
    priceMinorL: 0,
    hue: "cream",
    image: "",
    tags: [] as string[],
    isActive: true,
    sortOrder: 1,
    ...over,
  });
  const moved = () =>
    (fake.menu = fake.menu.map((r) =>
      r.id === "mnu-0007" ? { ...r, categoryKey: "cold", sortOrder: 6 } : r,
    ));

  it("dokunulmayan çift UPDATE'e girmez: panelin taşıması yerinde kalır", async () => {
    const { updateMenuItem } = await import("@/lib/admin/store");
    moved();
    const done = await updateMenuItem("mnu-0007", input() as never, loaded, {
      categoryKey: "espresso",
      sortOrder: 1,
    });
    expect(done).not.toBe("stale");
    expect(fake.updates[0]!.text).not.toContain('"categoryKey"');
    expect(fake.updates[0]!.text).not.toContain('"sortOrder"');
    expect(fake.menu.find((r) => r.id === "mnu-0007")).toMatchObject({
      categoryKey: "cold",
      sortOrder: 6,
      desc: "yeni açıklama",
    });
  });

  it("formda kategori değiştirilmişse yalnız satır hâlâ yüklenen kategorideyse yazılır; değilse stale", async () => {
    const { updateMenuItem } = await import("@/lib/admin/store");
    moved();
    const stale = await updateMenuItem(
      "mnu-0007",
      input({ categoryKey: "hot" }) as never,
      loaded,
      { categoryKey: "espresso", sortOrder: 1 },
    );
    expect(stale).toBe("stale");
    expect(fake.menu.find((r) => r.id === "mnu-0007")).toMatchObject({
      categoryKey: "cold",
    });
    expect(fake.updates[0]!.text).toContain('"categoryKey" = $');
  });

  it("taşıma yokken formun kategori değişikliği yazılır", async () => {
    const { updateMenuItem } = await import("@/lib/admin/store");
    const done = await updateMenuItem(
      "mnu-0007",
      input({ categoryKey: "hot", sortOrder: 3 }) as never,
      loaded,
      { categoryKey: "espresso", sortOrder: 1 },
    );
    expect(done).not.toBe("stale");
    expect(fake.menu.find((r) => r.id === "mnu-0007")).toMatchObject({
      categoryKey: "hot",
      sortOrder: 3,
    });
  });

  it("eski sekme (yüklenen yer yok) bugünkü gibi çifti yazar", async () => {
    const { updateMenuItem } = await import("@/lib/admin/store");
    moved();
    await updateMenuItem("mnu-0007", input() as never, loaded);
    expect(fake.menu.find((r) => r.id === "mnu-0007")).toMatchObject({
      categoryKey: "espresso",
      sortOrder: 1,
    });
  });

  it("form alanları: okuma ve dokunma kuralı", async () => {
    const g = await import("@/lib/admin/menu-sale-guard");
    const fd = new FormData();
    fd.set("loadedCategoryKey", "cold");
    fd.set("loadedSortOrder", "5");
    expect(g.readLoadedPlace(fd)).toEqual({
      categoryKey: "cold",
      sortOrder: 5,
    });
    fd.set("loadedSortOrder", "x");
    expect(g.readLoadedPlace(fd)).toBeNull();
    expect(
      g
        .loadedSaleInputs({ ...loaded, categoryKey: "cold", sortOrder: 5 })
        .map((f) => f.name),
    ).toEqual(
      expect.arrayContaining(["loadedCategoryKey", "loadedSortOrder"]),
    );
    expect(g.loadedSaleInputs(loaded).map((f) => f.name)).not.toContain(
      "loadedCategoryKey",
    );
  });
});
