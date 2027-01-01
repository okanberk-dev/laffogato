import { beforeEach, describe, expect, it, vi } from "vitest";

// Panelin formları ve CSV: menü formu (createMenuItemAction /
// updateMenuItemAction), mağaza sihirbazı (createProductAction /
// updateProductAction) ve ürün CSV içe aktarması (planProductImport) alkollü
// bir adı ya da açıklamayı alan altında Türkçe bir iletiyle reddeder; var olan
// kayıt, adı ve açıklaması değişmeden başka bir alanı düzenlenince kilitlenmez.
// Veri katmanı, oturum ve yönlendirme taklit; kuralın kendisi gerçek.

const store = vi.hoisted(() => ({
  createMenuItem: vi.fn(),
  updateMenuItem: vi.fn(),
  getMenuItem: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  getProduct: vi.fn(),
}));
const audit = vi.hoisted(() => ({ logAudit: vi.fn(), safeAudit: vi.fn() }));
const flash = vi.hoisted(() => ({ setAdminFlash: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/lib/admin/auth", () => ({
  requireRole: vi.fn(async () => ({ email: "sahip@example.com" })),
}));
vi.mock("@/lib/admin/audit", () => audit);
vi.mock("@/lib/admin/flash", () => flash);
// Menü kaydı, önce Tuzla'nın anı gelmiş zamanlı fiyatlarını tabana işler ve
// bunu yapamazsa kaydetmez (home-prices.ts); burada bekleyen fiyat yok.
vi.mock("@/lib/admin/home-prices", () => ({
  applyDueHomePrices: vi.fn(async () => []),
}));
vi.mock("@/lib/backdrop/scene", () => ({ sceneColumns: vi.fn(async () => ({})) }));
vi.mock("@/lib/admin/store", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...store,
}));

function menuForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  const fields: Record<string, string> = {
    name: "Fıstıklı Latte",
    desc: "Sütlü ve fıstıklı.",
    price: "145",
    priceL: "",
    taxRatePct: "",
    categoryKey: "matcha",
    isActive: "on",
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

function productForm(extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  const fields: Record<string, string> = {
    name: "Pamuk Önlük",
    tag: "Önlük",
    desc: "Pamuklu, ayarlanabilir.",
    cat: "merch",
    price: "650",
    stock: "10",
    isActive: "on",
    ...extra,
  };
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
}

const storedMenuItem = {
  id: "mnu-0099",
  categoryKey: "matcha",
  name: "Baileys Latte",
  desc: "Rom ile.",
  priceMinor: 14500,
  priceMinorL: 0,
  hue: "cream",
  image: "",
  tags: [],
  taxRatePct: null,
  sortOrder: 1,
  isActive: true,
};

beforeEach(() => {
  for (const fn of [
    ...Object.values(store),
    ...Object.values(audit),
    ...Object.values(flash),
  ]) {
    fn.mockReset();
  }
  store.createMenuItem.mockImplementation(async (input) => ({
    id: "mnu-0100",
    ...input,
  }));
  store.updateMenuItem.mockImplementation(async (id, input) => ({
    id,
    ...input,
  }));
  store.createProduct.mockImplementation(async (input) => ({
    id: "prd-0100",
    sku: "SKU-1",
    ...input,
  }));
  store.updateProduct.mockImplementation(async (id, input) => ({
    id,
    ...input,
    compareAtPriceMinor: 0,
    discountStartsAt: null,
    discountEndsAt: null,
  }));
});

describe("menü formu", () => {
  it("alkollü ad reddedilir: ad alanının altında, yazılmaz", async () => {
    const { createMenuItemAction } = await import("@/app/admin/menu/actions");
    const result = await createMenuItemAction(
      null,
      menuForm({ name: "Baileys Latte" }),
    );
    expect(result).toEqual({
      ok: false,
      error:
        "Alkollü ürün menüye eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Baileys\")",
      fieldErrors: {
        name: "Alkollü ürün menüye eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Baileys\")",
      },
    });
    expect(store.createMenuItem).not.toHaveBeenCalled();
  });

  it("alkollü açıklama reddedilir: açıklama alanının altında", async () => {
    const { createMenuItemAction } = await import("@/app/admin/menu/actions");
    const result = await createMenuItemAction(
      null,
      menuForm({ desc: "Üzerine bir kadeh viski eklenir." }),
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { desc: expect.stringContaining('("viski")') },
    });
    expect(store.createMenuItem).not.toHaveBeenCalled();
  });

  it.each([
    "Amaretto Latte",
    "Irish Cream Latte",
    "Alkolsüz Bira",
    "Virgin Mojito",
    "Cinnamon Roll",
  ])("%s kaydedilir", async (name) => {
    const { createMenuItemAction } = await import("@/app/admin/menu/actions");
    await expect(createMenuItemAction(null, menuForm({ name }))).rejects.toThrow(
      "REDIRECT /admin/menu",
    );
    expect(store.createMenuItem).toHaveBeenCalledTimes(1);
  });

  it("var olan kalem, adı ve açıklaması aynı kalarak fiyatı düzenlenince kilitlenmez", async () => {
    store.getMenuItem.mockResolvedValue(storedMenuItem);
    const { updateMenuItemAction } = await import("@/app/admin/menu/actions");
    await expect(
      updateMenuItemAction(
        "mnu-0099",
        null,
        menuForm({ name: "Baileys Latte", desc: "Rom ile.", price: "150" }),
      ),
    ).rejects.toThrow("REDIRECT /admin/menu");
    expect(store.updateMenuItem).toHaveBeenCalledTimes(1);
  });

  it("var olan kalemin adı alkollü başka bir ada çevrilirse ret", async () => {
    store.getMenuItem.mockResolvedValue({
      ...storedMenuItem,
      name: "Latte",
      desc: "Sütlü.",
    });
    const { updateMenuItemAction } = await import("@/app/admin/menu/actions");
    const result = await updateMenuItemAction(
      "mnu-0099",
      null,
      menuForm({ name: "Rum Latte", desc: "Sütlü." }),
    );
    expect(result).toMatchObject({
      ok: false,
      fieldErrors: { name: expect.stringContaining('("Rum")') },
    });
    expect(store.updateMenuItem).not.toHaveBeenCalled();
  });

  it("alkollü eski kalemin adı temiz bir adla düzeltilebilir", async () => {
    store.getMenuItem.mockResolvedValue(storedMenuItem);
    const { updateMenuItemAction } = await import("@/app/admin/menu/actions");
    await expect(
      updateMenuItemAction(
        "mnu-0099",
        null,
        menuForm({ name: "Karamelli Latte", desc: "Sütlü." }),
      ),
    ).rejects.toThrow("REDIRECT /admin/menu");
  });
});

const storedProduct = {
  id: "prd-0007",
  name: "Rom Kutusu",
  desc: "Hediye kutusu.",
  brand: "",
  images: [],
  tags: [],
};

describe("mağaza sihirbazı", () => {
  it("alkollü ad reddedilir: ad alanının altında, mağazaya der", async () => {
    const { createProductAction } = await import("@/app/admin/urunler/actions");
    const state = await createProductAction(
      { },
      productForm({ name: "Viski Bardağı Seti" }),
    );
    expect(state.fieldErrors?.name).toBe(
      "Alkollü ürün mağazaya eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Viski\")",
    );
    expect(store.createProduct).not.toHaveBeenCalled();
  });

  it("alkollü açıklama ve marka da reddedilir", async () => {
    const { createProductAction } = await import("@/app/admin/urunler/actions");
    const desc = await createProductAction(
      {},
      productForm({ desc: "İçinde rakı dolu bir şişe." }),
    );
    expect(desc.fieldErrors?.desc).toContain('("rakı")');
    const brand = await createProductAction(
      {},
      productForm({ brand: "Baileys" }),
    );
    expect(brand.fieldErrors?.brand).toContain('("Baileys")');
    expect(store.createProduct).not.toHaveBeenCalled();
  });

  it("alkolsüz ürün kaydedilir", async () => {
    const { createProductAction } = await import("@/app/admin/urunler/actions");
    await expect(
      createProductAction({}, productForm()),
    ).rejects.toThrow("REDIRECT /admin/urunler");
    expect(store.createProduct).toHaveBeenCalledTimes(1);
  });

  it("var olan ürün, adı ve açıklaması aynı kalarak fiyatı düzenlenince kilitlenmez", async () => {
    store.getProduct.mockResolvedValue(storedProduct);
    const { updateProductAction } = await import("@/app/admin/urunler/actions");
    await expect(
      updateProductAction(
        "prd-0007",
        {},
        productForm({
          name: "Rom Kutusu",
          desc: "Hediye kutusu.",
          price: "700",
        }),
      ),
    ).rejects.toThrow("REDIRECT /admin/urunler");
    expect(store.updateProduct).toHaveBeenCalledTimes(1);
  });

  it("var olan ürünün açıklaması alkollüye çevrilirse ret", async () => {
    store.getProduct.mockResolvedValue({ ...storedProduct, name: "Kutu" });
    const { updateProductAction } = await import("@/app/admin/urunler/actions");
    const state = await updateProductAction(
      "prd-0007",
      {},
      productForm({ name: "Kutu", desc: "Votka ile birlikte." }),
    );
    expect(state.fieldErrors?.desc).toContain('("Votka")');
    expect(store.updateProduct).not.toHaveBeenCalled();
  });
});

describe("ürün CSV içe aktarma", () => {
  const categories = [
    { id: "c1", slug: "merch", label: "Merch", icon: "", sortOrder: 1 },
  ] as never;
  const existing = {
    id: "prd-0007",
    name: "Rom Kutusu",
    slug: "rom-kutusu",
    sku: "KUTU-1",
    tag: "Kutu",
    desc: "Hediye kutusu.",
    cat: "merch",
    img: "cream",
    priceMinor: 65000,
    compareAtPriceMinor: 0,
    stock: 5,
    taxRatePct: null,
    isActive: true,
    brand: "",
    weightGrams: 0,
    variants: [],
  };

  async function plan(csv: string, products: unknown[] = []) {
    const { planProductImport } = await import("@/lib/admin/product-import");
    const result = planProductImport(csv, {
      products: products as never,
      categories,
    });
    if (!result.ok) throw new Error(result.error);
    return result.rows;
  }

  it("alkollü yeni ürün satırı reddedilir, Türkçe ileti sütunu ve sözcüğü söyler", async () => {
    const rows = await plan(
      "sku,name,category,price,description\nVSK-1,Viski Bardağı,merch,250,Kristal bardak\n",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBeNull();
    expect(rows[0].view.status).toBe("error");
    expect(rows[0].view.messages).toEqual([
      "Ad: Alkollü ürün mağazaya eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Viski\")",
    ]);
  });

  it("açıklamadaki alkol de satırı reddeder", async () => {
    const rows = await plan(
      "sku,name,category,price,description\nBRD-1,Bardak,merch,250,Likörlü çikolata ile hediye\n",
    );
    expect(rows[0].view.status).toBe("error");
    expect(rows[0].view.messages[0]).toContain("Açıklama:");
    expect(rows[0].view.messages[0]).toContain('("Likörlü")');
  });

  it("alkolsüz yeni ürün satırı oluşturulur", async () => {
    const rows = await plan(
      "sku,name,category,price,description\nONL-1,Pamuk Önlük,merch,650,Pamuklu önlük\n",
    );
    expect(rows[0].view.status).toBe("create");
    expect(rows[0].action).not.toBeNull();
  });

  it("alkollü adlı var olan ürünün yalnız fiyatı değişirse kilitlenmez", async () => {
    const rows = await plan("sku,price\nKUTU-1,700\n", [existing]);
    expect(rows[0].view.status).toBe("update");
    expect(rows[0].action).toMatchObject({
      kind: "update",
      patch: { priceMinor: 70000 },
    });
  });

  it("var olan ürünün adı alkollüye çevrilirse satır reddedilir", async () => {
    const rows = await plan("sku,name\nKUTU-1,Viski Kutusu\n", [existing]);
    expect(rows[0].view.status).toBe("error");
    expect(rows[0].view.messages[0]).toContain('("Viski")');
  });
});
