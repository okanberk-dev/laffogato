import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sitenin menü sayfaları ve masanın QR menüsü önbellekten çizilir
// (site-data.ts `listSiteMenu`). Tuzla'nın zamanlı fiyatı anı gelince hiçbir
// şey yazılmadan geçerli olur: Tuzla'nın kaydı da Marina'nınki gibi geçmiş son
// fiyat anıyla anahtarlanır; Marina'nın kaydı Tuzla'nın anında da yenilenir
// (kendi satırı olmayan kalemi Tuzla'nın tabanına düşer).

const store = vi.hoisted(() => ({
  listMenuForCustomerLive: vi.fn(),
  menuWithoutPrices: () => ({}),
}));
const prices = vi.hoisted(() => ({ listBranchPrices: vi.fn() }));
const entries = vi.hoisted(() => new Map<string, string>());

vi.mock("@/lib/admin/store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...store,
}));
vi.mock("@/lib/admin/menu-branch-prices", () => prices);
vi.mock("@/lib/cache/presentation", () => ({
  presentationCacheEnabled: () => true,
  presentationCacheKey: (name: string) => [name, "test"],
  presentationCache:
    <A extends unknown[], T>(name: string, fn: (...a: A) => Promise<T>) =>
    async (...args: A): Promise<T> => {
      const key = JSON.stringify([name, ...args]);
      const hit = entries.get(key);
      if (hit !== undefined) return JSON.parse(hit) as T;
      const value = await fn(...args);
      entries.set(key, JSON.stringify(value));
      return value;
    },
}));

const T0 = Date.parse("2026-12-03T09:00:00.000Z");
const MIN = 60_000;
const AT = new Date(T0 + 30 * MIN).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  entries.clear();
  store.listMenuForCustomerLive.mockReset();
  store.listMenuForCustomerLive.mockResolvedValue({});
  prices.listBranchPrices.mockReset();
  // Tuzla'nın yarım saat sonraki zamanlı fiyatı; Marina'nın satırı yok.
  prices.listBranchPrices.mockImplementation(async () => [
    {
      menuItemId: "mnu-0007",
      branch: "tuzla",
      priceMinor: 14000,
      priceMinorL: 0,
      effectiveFrom: AT,
      createdAt: new Date(T0).toISOString(),
      createdBy: "panel:Ayşe",
      appliedAt: null,
    },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("listSiteMenu: Tuzla'nın fiyat anı önbelleği yeniler", () => {
  it("Tuzla: an gelmeden bugünkü anahtar; an geçince bir kez o anın fiyatıyla okunur", async () => {
    const { listSiteMenu } = await import("@/lib/seo/site-data");
    await listSiteMenu();
    expect(store.listMenuForCustomerLive).toHaveBeenCalledTimes(1);
    expect(store.listMenuForCustomerLive).toHaveBeenLastCalledWith("tuzla");
    vi.setSystemTime(T0 + 29 * MIN);
    await listSiteMenu();
    expect(store.listMenuForCustomerLive).toHaveBeenCalledTimes(1);

    vi.setSystemTime(T0 + 31 * MIN);
    await listSiteMenu("tuzla");
    expect(store.listMenuForCustomerLive).toHaveBeenCalledTimes(2);
    expect(store.listMenuForCustomerLive).toHaveBeenLastCalledWith("tuzla", AT);
    vi.setSystemTime(T0 + 45 * MIN);
    await listSiteMenu();
    expect(store.listMenuForCustomerLive).toHaveBeenCalledTimes(2);
    expect(prices.listBranchPrices).toHaveBeenCalledWith("tuzla", undefined, {
      pendingOnly: true,
    });
  });

  it("Marina'nın QR menüsü de Tuzla'nın anında yenilenir", async () => {
    const { listSiteMenu } = await import("@/lib/seo/site-data");
    await listSiteMenu("marina");
    expect(store.listMenuForCustomerLive).toHaveBeenLastCalledWith(
      "marina",
      "",
    );
    vi.setSystemTime(T0 + 31 * MIN);
    await listSiteMenu("marina");
    expect(store.listMenuForCustomerLive).toHaveBeenCalledTimes(2);
    expect(store.listMenuForCustomerLive).toHaveBeenLastCalledWith(
      "marina",
      AT,
    );
    expect(prices.listBranchPrices).toHaveBeenCalledWith("marina", undefined, {
      withPendingHome: true,
    });
  });
});
