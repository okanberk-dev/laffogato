import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";

// Menüden kaldır, veri katmanında (S4, 30 Kas 2026; docs/PANEL-MENU.md
// "Menüden kaldır"): TEST_DATABASE_URL olmadan da koşan karşılığı
// menu-archive-db.test.ts'in. Veritabanı bellekte bir `menu_items` tablosu;
// store.ts'in gerçek kodu koşar:
//
// - Web menüsü ve /masa QR menüsü (`listMenuForCustomerLive`, Tuzla ve
//   Marina) kaldırılmış kalemi, bayrağı açık olsa da göstermez.
// - Sipariş fiyatlaması (`resolveCafeLines`, sepet önizlemesi) onu satmaz.
// - `setMenuItemSaleFields`'in `isActive: true` UPDATE'i yalnız kaldırılmamış
//   kalemi açar (`"archivedAt" IS NULL`): panelin "Satışa aç"ı ile sitenin
//   "Menüden kaldır"ı yarışınca kaldırılmış kalemin bayrağı açılmaz.

const availability = vi.hoisted(() => ({
  listBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);

const fake = vi.hoisted(() => ({
  menu: [] as Array<Record<string, unknown>>,
  updates: [] as string[],
}));

/** Only what `ensureSeed`, the menu reads and the sale-field UPDATE send. */
async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text, params } = query;
  if (text.startsWith("SELECT count(*)")) {
    // Every table already seeded: `ensureSeed` writes nothing.
    return { rows: [{ count: 1 }], rowCount: 1 };
  }
  if (/^SELECT .* FROM "menu_items"/.test(text)) {
    // Every row: the readers pick theirs by id.
    const rows = fake.menu.map((r) => ({ ...r }));
    return { rows, rowCount: rows.length };
  }
  if (text.startsWith('UPDATE "menu_items"')) {
    fake.updates.push(text);
    const row = fake.menu.find((r) => params.includes(r.id));
    const archivedGuard = text.includes('"archivedAt" IS NULL');
    if (!row || (archivedGuard && row.archivedAt !== null)) {
      return { rows: [], rowCount: 0 };
    }
    Object.assign(row, { isActive: true });
    return { rows: [{ ...row }], rowCount: 1 };
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

const ARCHIVED_AT = new Date("2026-11-30T18:00:00.000Z");

function menuRow(over: Record<string, unknown>): Record<string, unknown> {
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
/** Archived, its flag switched back on by mistake: still not sold. */
const stray = menuRow({
  id: "mnu-0102",
  name: "Kaçak Kalem",
  sortOrder: 2,
  archivedAt: ARCHIVED_AT,
});
/** Archived as the site writes it: the flag off with it. */
const pistachio = menuRow({
  id: "mnu-0101",
  name: "Latte Fıstıklı",
  sortOrder: 3,
  isActive: false,
  archivedAt: ARCHIVED_AT,
});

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

function line(menuItemId: string) {
  return {
    menuItemId,
    qty: 1,
    size: "single" as const,
    options: {
      milk: "normal" as const,
      roast: "intense" as const,
      sugar: 0,
      syrup: "none" as const,
      extraShot: false,
      note: "",
    },
  };
}

beforeEach(() => {
  fake.menu = [latte, stray, pistachio].map((r) => ({ ...r }));
  fake.updates = [];
  availability.listBranchAvailability.mockReset();
  availability.listBranchAvailability.mockResolvedValue(new Map());
  prices.listBranchPrices.mockReset();
  prices.listBranchPrices.mockResolvedValue([]);
});

describe("müşteri yüzleri: kaldırılmış kalem bayrağı açık olsa da yok", () => {
  it("web menüsü (Tuzla) ve Marina'nın QR menüsü", async () => {
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    for (const branch of ["tuzla", "marina"]) {
      const names = Object.values(await listMenuForCustomerLive(branch))
        .flatMap((c) => c.items)
        .map((i) => i.name);
      expect(names).toContain("Latte");
      expect(names).not.toContain("Kaçak Kalem");
      expect(names).not.toContain("Latte Fıstıklı");
    }
  });

  it("sipariş fiyatlaması (resolveCafeLines): kaldırılmış kalem satılmaz, öteki satılır", async () => {
    const { previewAppOrderLines } = await import("@/lib/admin/store");
    for (const branch of ["tuzla", "marina"]) {
      const sold = await previewAppOrderLines(
        [line(latte.id as string)],
        RATES,
        branch,
      );
      expect(sold.ok && sold.items[0]?.unitPriceMinor).toBe(13000);
      for (const id of [stray.id, pistachio.id] as string[]) {
        const refused = await previewAppOrderLines([line(id)], RATES, branch);
        expect(refused.ok).toBe(false);
        expect(!refused.ok && refused.result).toMatchObject({
          reason: "bad_line",
        });
      }
    }
  });
});

describe("setMenuItemSaleFields: bayrak yalnız kaldırılmamış kalemde açılır", () => {
  it("isActive true UPDATE'i archivedAt IS NULL koşulunu taşır; kaldırılmış kalemde satır almaz", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    // The panel's reopen read the item before "Menüden kaldır" landed.
    expect(
      await setMenuItemSaleFields(
        pistachio.id as string,
        { isActive: true },
        { isActive: false },
      ),
    ).toBeNull();
    expect(fake.updates.at(-1)).toContain('"archivedAt" IS NULL');
    expect(fake.menu.find((r) => r.id === pistachio.id)?.isActive).toBe(false);
    // Not archived: opened as before.
    fake.menu = fake.menu.map((r) =>
      r.id === latte.id ? { ...r, isActive: false } : r,
    );
    const opened = await setMenuItemSaleFields(
      latte.id as string,
      { isActive: true },
      { isActive: false },
    );
    expect(opened).toMatchObject({ id: latte.id, isActive: true });
  });

  it("fiyat, ad ve Tükendi yazımı archivedAt'e bakmaz (kaldırılmış kalemde de geçer)", async () => {
    const { setMenuItemSaleFields } = await import("@/lib/admin/store");
    await setMenuItemSaleFields(pistachio.id as string, { priceMinor: 20000 });
    await setMenuItemSaleFields(pistachio.id as string, { name: "Fıstıklı" });
    await setMenuItemSaleFields(latte.id as string, { isActive: false });
    expect(fake.updates).toHaveLength(3);
    for (const text of fake.updates) {
      // The RETURNING names the column; the SET and the WHERE do not.
      expect(text.split(" RETURNING ")[0]).not.toContain('"archivedAt"');
    }
  });
});
