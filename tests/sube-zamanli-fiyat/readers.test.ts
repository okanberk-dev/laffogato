import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";

// Tuzla'nın zamanlı fiyatını gösteren ve alan okuyucular (store.ts'in gerçek
// kodu, `menu_items` bellekte; tests/sube/menu-archive-store.test.ts gibi):
// web menüsü ve masanın QR menüsü (`listMenuForCustomerLive`), sepet
// önizlemesi ve sipariş fiyatı (`resolveCafeLines`). Anı gelmiş, tabana
// işlenmemiş Tuzla satırı Tuzla'da ve kendi satırı olmayan Marina'da tabanın
// yerine geçer; Marina'nın kendi satırı ondan önce gelir.

const availability = vi.hoisted(() => ({
  listBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);

const fake = vi.hoisted(() => ({ menu: [] as Array<Record<string, unknown>> }));

async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text } = query;
  if (text.startsWith("SELECT count(*)")) {
    return { rows: [{ count: 1 }], rowCount: 1 };
  }
  if (/^SELECT .* FROM "menu_items"/.test(text)) {
    const rows = fake.menu.map((r) => ({ ...r }));
    return { rows, rowCount: rows.length };
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

const NOW = Date.parse("2026-12-03T09:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function menuRow(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "mnu-0007",
    name: "Latte",
    desc: "",
    categoryKey: "espresso",
    priceMinor: 13000,
    priceMinorL: 15000,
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

type Row = {
  menuItemId: string;
  branch: string;
  priceMinor: number | null;
  priceMinorL: number;
  effectiveFrom: string;
  createdAt: string;
  createdBy: string;
  appliedAt: string | null;
};

const priceRow = (over: Partial<Row>): Row => ({
  menuItemId: "mnu-0007",
  branch: "tuzla",
  priceMinor: 14000,
  priceMinorL: 16000,
  effectiveFrom: iso(NOW - HOUR),
  createdAt: iso(NOW - 2 * HOUR),
  createdBy: "panel:Ayşe",
  appliedAt: null,
  ...over,
});

let table: Row[] = [];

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

function line(menuItemId: string, size: "single" | "M" | "L") {
  return {
    menuItemId,
    qty: 1,
    size,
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
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fake.menu = [
    menuRow({}),
    menuRow({
      id: "mnu-0059",
      name: "Cheesecake",
      categoryKey: "dessert",
      priceMinor: 18000,
      priceMinorL: 0,
    }),
  ];
  table = [];
  availability.listBranchAvailability.mockReset();
  availability.listBranchAvailability.mockResolvedValue(new Map());
  prices.listBranchPrices.mockReset();
  prices.listBranchPrices.mockImplementation(
    async (
      branch?: string,
      ids?: string[],
      opts: { pendingOnly?: boolean; withPendingHome?: boolean } = {},
    ) =>
      table.filter((r) => {
        if (ids && !ids.includes(r.menuItemId)) return false;
        if (opts.pendingOnly && r.appliedAt) return false;
        if (branch === undefined) return true;
        if (opts.withPendingHome && branch !== "tuzla") {
          return r.branch === branch || (r.branch === "tuzla" && !r.appliedAt);
        }
        return r.branch === branch;
      }),
  );
});

async function menuPrices(branch: string): Promise<Record<string, string>> {
  const { listMenuForCustomerLive } = await import("@/lib/admin/store");
  const out: Record<string, string> = {};
  for (const item of Object.values(
    await listMenuForCustomerLive(branch),
  ).flatMap((c) => c.items)) {
    out[item.name] = `${item.price}${item.priceL ? ` / ${item.priceL}` : ""}`;
  }
  return out;
}

async function unit(
  branch: string,
  id = "mnu-0007",
  size: "single" | "M" | "L" = "M",
) {
  const { previewAppOrderLines } = await import("@/lib/admin/store");
  const res = await previewAppOrderLines([line(id, size)], RATES, branch);
  expect(res.ok).toBe(true);
  return res.ok ? res.items[0]?.unitPriceMinor : undefined;
}

describe("web menüsü ve masanın QR menüsü (listMenuForCustomerLive)", () => {
  it("satır yokken iki şube de taban; Tuzla yalnız bekleyenleri okur", async () => {
    const tuzla = await menuPrices("tuzla");
    expect(tuzla.Latte).toContain("130");
    expect(prices.listBranchPrices).toHaveBeenCalledWith("tuzla", undefined, {
      pendingOnly: true,
    });
    expect(await menuPrices("marina")).toEqual(tuzla);
    expect(prices.listBranchPrices).toHaveBeenLastCalledWith(
      "marina",
      undefined,
      { withPendingHome: true },
    );
  });

  it("anı gelmiş Tuzla satırı: Tuzla ve kendi satırı olmayan Marina yeni fiyatla; gelecektekiler değil", async () => {
    table = [
      priceRow({}),
      priceRow({
        menuItemId: "mnu-0059",
        priceMinor: 19000,
        priceMinorL: 0,
        effectiveFrom: iso(NOW + HOUR),
      }),
    ];
    const tuzla = await menuPrices("tuzla");
    expect(tuzla.Latte).toMatch(/140.*160/);
    expect(tuzla.Cheesecake).toContain("180");
    expect(await menuPrices("marina")).toEqual(tuzla);
  });

  it("Marina'nın kendi satırı Tuzla'nın yeni tabanından önce gelir; işlenmiş satır okunmaz", async () => {
    table = [
      priceRow({}),
      priceRow({
        branch: "marina",
        priceMinor: 14500,
        priceMinorL: 16500,
        effectiveFrom: iso(NOW - 5 * HOUR),
      }),
      priceRow({
        menuItemId: "mnu-0059",
        priceMinor: 19000,
        priceMinorL: 0,
        appliedAt: iso(NOW - 30 * 60_000),
      }),
    ];
    expect((await menuPrices("marina")).Latte).toMatch(/145.*165/);
    expect((await menuPrices("tuzla")).Latte).toMatch(/140.*160/);
    // İşlenmiş satır tabandadır (burada taban 180 kaldı: satır okunmaz).
    expect((await menuPrices("tuzla")).Cheesecake).toContain("180");
  });

  it("`at` anı: o andaki fiyat (önbelleğin anahtarı)", async () => {
    table = [priceRow({ effectiveFrom: iso(NOW + HOUR) })];
    const { listMenuForCustomerLive } = await import("@/lib/admin/store");
    const before = await listMenuForCustomerLive("tuzla", iso(NOW));
    const after = await listMenuForCustomerLive("tuzla", iso(NOW + HOUR));
    const latte = (m: typeof before) =>
      Object.values(m)
        .flatMap((c) => c.items)
        .find((i) => i.name === "Latte");
    expect(latte(before)?.price).toContain("130");
    expect(latte(after)?.price).toContain("140");
  });
});

describe("sepet ve sipariş fiyatı (resolveCafeLines)", () => {
  it("Tuzla'da anı gelmiş satırın fiyatı alınır, L dahil; gelmemiş satır alınmaz", async () => {
    table = [priceRow({})];
    expect(await unit("tuzla")).toBe(14000);
    expect(await unit("tuzla", "mnu-0007", "L")).toBe(16000);
    table = [priceRow({ effectiveFrom: iso(NOW + HOUR) })];
    expect(await unit("tuzla")).toBe(13000);
  });

  it("Marina masası: kendi satırı yoksa Tuzla'nın yeni tabanı, varsa kendi fiyatı", async () => {
    table = [priceRow({ priceMinorL: 0 })];
    expect(await unit("marina")).toBe(14000);
    // L'siz Tuzla satırı tabanın L'sini korur.
    expect(await unit("marina", "mnu-0007", "L")).toBe(15000);
    table.push(
      priceRow({
        branch: "marina",
        priceMinor: 14500,
        priceMinorL: 16500,
        effectiveFrom: iso(NOW - 5 * HOUR),
      }),
    );
    expect(await unit("marina")).toBe(14500);
    expect(prices.listBranchPrices).toHaveBeenLastCalledWith(
      "marina",
      ["mnu-0007"],
      { withPendingHome: true },
    );
  });
});
