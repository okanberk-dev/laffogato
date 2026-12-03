import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";

// Uygulamanın menüsü (`readMobileMenu`, /api/mobile/v1 biçimi aynı, yalnız
// değer) Tuzla'nın zamanlı fiyatını anı gelince gösterir ve ETag'i o ana
// kadar tutar (`validUntil`); veri katmanının SQL'i (`listBranchPrices`
// seçenekleri, `foldHomePrice`, iptal) derlenerek denetlenir.

const store = vi.hoisted(() => ({
  listMenuItems: vi.fn(),
  getSettings: vi.fn(),
  listProducts: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso"],
}));
const availability = vi.hoisted(() => ({ listBranchAvailability: vi.fn() }));
vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/menu-availability", () => availability);

const sql = vi.hoisted(() => ({
  seen: [] as CompiledQuery[],
  rows: [] as Record<string, unknown>[],
}));

async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  sql.seen.push(query);
  return { rows: sql.rows, rowCount: sql.rows.length };
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

const NOW = new Date("2026-12-03T09:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

const latte = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: "2026-11-20T08:00:00.000Z",
  description: "",
  tags: [],
  allergens: [],
  image: "",
};

const dbRow = (over: Record<string, unknown>) => ({
  menuItemId: "mnu-0007",
  branch: "tuzla",
  priceMinor: 14000,
  priceMinorL: 16000,
  effectiveFrom: iso(NOW.getTime() - HOUR),
  createdAt: iso(NOW.getTime() - 2 * HOUR),
  createdBy: "panel:Ayşe",
  appliedAt: null,
  ...over,
});

beforeEach(() => {
  sql.seen = [];
  sql.rows = [];
  store.listMenuItems.mockReset();
  store.listMenuItems.mockResolvedValue([latte]);
  store.getSettings.mockReset();
  store.getSettings.mockResolvedValue({ taxRates: { menu: 10 } });
  availability.listBranchAvailability.mockReset();
  availability.listBranchAvailability.mockResolvedValue(new Map());
});

function latteOf(menu: {
  categories: { items: { id: string }[] }[];
}): Record<string, unknown> | undefined {
  return menu.categories
    .flatMap((c) => c.items)
    .find((i) => i.id === "mnu-0007");
}

describe("readMobileMenu: Tuzla'nın zamanlı fiyatı", () => {
  it("satır yokken bugünkü menü, validUntil null", async () => {
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    const { menu, validUntil } = await readMobileMenu("tuzla", NOW);
    expect(latteOf(menu)).toMatchObject({
      priceMinor: 13000,
      priceLargeMinor: 15000,
    });
    expect(menu.updatedAt).toBe(latte.updatedAt);
    expect(validUntil).toBeNull();
    expect(sql.seen.at(-1)?.text).toContain('"appliedAt" IS NULL');
  });

  it("anı gelmiş satır: yeni fiyat ve damga; gelecekteki satır validUntil olur", async () => {
    const future = iso(NOW.getTime() + 5 * HOUR);
    sql.rows = [dbRow({}), dbRow({ effectiveFrom: future, priceMinor: 15000 })];
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    for (const branch of ["tuzla", "marina"]) {
      const { menu, validUntil } = await readMobileMenu(branch, NOW);
      expect(latteOf(menu)).toMatchObject({
        priceMinor: 14000,
        priceLargeMinor: 16000,
      });
      // Fiyatın geçerli olduğu an menünün damgasını oynatır.
      expect(menu.updatedAt).toBe(iso(NOW.getTime() - HOUR));
      expect(validUntil).toBe(future);
      // Biçim aynı.
      expect(Object.keys(menu).sort()).toEqual([
        "categories",
        "customization",
        "updatedAt",
      ]);
    }
  });

  it("Marina'nın kendi satırı Tuzla'nınkinden önce gelir", async () => {
    sql.rows = [
      dbRow({}),
      dbRow({
        branch: "marina",
        priceMinor: 14500,
        priceMinorL: 16500,
        effectiveFrom: iso(NOW.getTime() - 5 * HOUR),
      }),
    ];
    const { readMobileMenu } = await import("@/lib/mobile/menu");
    expect(latteOf((await readMobileMenu("marina", NOW)).menu)).toMatchObject({
      priceMinor: 14500,
      priceLargeMinor: 16500,
    });
    expect(latteOf((await readMobileMenu("tuzla", NOW)).menu)).toMatchObject({
      priceMinor: 14000,
    });
  });
});

describe("veri katmanının SQL'i", () => {
  it('pendingOnly: "appliedAt" IS NULL; withPendingHome: şube ya da Tuzla\'nın bekleyeni, tek sorgu', async () => {
    const { listBranchPrices } = await import("@/lib/admin/menu-branch-prices");
    await listBranchPrices("tuzla", ["mnu-0007"], { pendingOnly: true });
    expect(sql.seen.at(-1)?.text).toMatch(/"branch" = \$1/);
    expect(sql.seen.at(-1)?.text).toContain('"appliedAt" IS NULL');
    await listBranchPrices("marina", undefined, { withPendingHome: true });
    const q = sql.seen.at(-1)!;
    expect(q.text).toContain('"branch" IN (');
    expect(q.text).toMatch(/\("branch" = \$\d+ OR "appliedAt" IS NULL\)/);
    expect(q.params).toEqual(expect.arrayContaining(["marina", "tuzla"]));
    // Seçeneksiz okuma eskisi gibi.
    await listBranchPrices("marina");
    expect(sql.seen.at(-1)?.text).not.toContain("appliedAt");
  });

  it("okunan satırda appliedAt; eski satır (sütunsuz) null", async () => {
    const { listBranchPrices } = await import("@/lib/admin/menu-branch-prices");
    sql.rows = [
      dbRow({ appliedAt: iso(NOW.getTime()) }),
      { ...dbRow({}), appliedAt: undefined },
    ];
    const rows = await listBranchPrices("tuzla");
    expect(rows.map((r) => r.appliedAt)).toEqual([iso(NOW.getTime()), null]);
  });

  it("foldHomePrice tek çağrı (apply_due_home_price, rpcRows); menünün yazımı sayılır; iptal işlenmiş satırı silmez; ekleme appliedAt yazmaz", async () => {
    const { foldHomePrice, deleteFutureBranchPrice, insertBranchPrice } =
      await import("@/lib/admin/menu-branch-prices");
    sql.rows = [
      {
        item_id: "mnu-0007",
        effective_from: iso(NOW.getTime() - HOUR),
        created_by: "panel:Ayşe",
        item_name: "Latte",
        previous_minor: 13000,
        previous_minor_l: 15000,
        price_minor: 14000,
        price_minor_l: 15000,
        written: true,
      },
    ];
    expect(await foldHomePrice("mnu-0007", "tuzla", NOW)).toEqual([
      {
        menuItemId: "mnu-0007",
        effectiveFrom: iso(NOW.getTime() - HOUR),
        createdBy: "panel:Ayşe",
        name: "Latte",
        previousMinor: 13000,
        previousMinorL: 15000,
        priceMinor: 14000,
        priceMinorL: 15000,
        written: true,
      },
    ]);
    const call = sql.seen.at(-1)!;
    expect(call.text).toBe(
      'SELECT * FROM "apply_due_home_price"("p_item" => $1, "p_branch" => $2, "p_now" => $3, "p_applied_at" => $4)',
    );
    expect(call.params).toEqual([
      "mnu-0007",
      "tuzla",
      NOW.toISOString(),
      NOW.toISOString(),
    ]);
    // The call expires the menu like a menu_items write: ping and marker.
    const { tagsForWrite, TAG_MENU } = await import("@/lib/cache/tags");
    expect(tagsForWrite({ fn: "apply_due_home_price" })).toEqual([TAG_MENU]);
    expect(tagsForWrite({ fn: "apply_due_home_price" })).toEqual(
      tagsForWrite({ table: "menu_items" }),
    );
    sql.rows = [];

    await deleteFutureBranchPrice("mnu-0007", "tuzla", iso(NOW.getTime()), NOW);
    expect(sql.seen.at(-1)?.text).toContain('"appliedAt" IS NULL');

    await insertBranchPrice({
      ...dbRow({}),
      appliedAt: iso(NOW.getTime()),
    } as never);
    expect(sql.seen.at(-1)?.text).not.toContain("appliedAt");
  });
});
