import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  MILESTONE_GIFTS,
  milestoneRoadmap,
  pickGift,
  type GiftCandidate,
  type MilestoneSpec,
} from "@/lib/mobile/milestones-core";

// 30 Kas 2026: menü adları İngilizce (ModPOS adları) yapıldı ve yine
// değişebilir; kilometre taşı hediyesi menü ADIYLA aranıyordu, bulunamayınca
// rastgele kaleme düşüyordu. Şimdi kalem kimlikle (mnu-…) bulunur, ad yedektir,
// ikisi de yoksa hediye verilmez (rastgele kaleme düşmez).

const FILTER = MILESTONE_GIFTS.find((m) => m.at === 10)!;
const AMERICANO = MILESTONE_GIFTS.find((m) => m.at === 20)!;
const SURPRISE = MILESTONE_GIFTS.find((m) => m.at === 30)!;

function item(
  id: string,
  name: string,
  over: Partial<GiftCandidate> = {},
): GiftCandidate {
  return {
    id,
    name,
    categoryKey: "espresso",
    priceMinor: 18000,
    isActive: true,
    ...over,
  };
}

const filler = [
  item("mnu-0001", "Matcha Latte", { categoryKey: "matcha" }),
  item("mnu-0004", "L'Affogato"),
  item("mnu-0030", "Cold Brew", { categoryKey: "cold" }),
];

/** A random source that would pick the FIRST item of a pool. */
const first = () => 0;

describe("tablo: hediyenin kimliği", () => {
  it("10. damga Filtre Kahve (mnu-0020), 20. damga Americano (mnu-0006); 30 ve 40 rastgele", () => {
    expect(FILTER.itemId).toBe("mnu-0020");
    expect(AMERICANO.itemId).toBe("mnu-0006");
    expect(
      MILESTONE_GIFTS.filter((m) => m.item === null).map((m) => m.at),
    ).toEqual([30, 40]);
  });
});

describe("pickGift: kimlikle bulma", () => {
  it("bugünkü adlarla kimlikten bulur", () => {
    const menu = [
      ...filler,
      item("mnu-0020", "Filtre Kahve"),
      item("mnu-0006", "Americano"),
    ];
    expect(pickGift(FILTER, menu, first)?.id).toBe("mnu-0020");
    expect(pickGift(AMERICANO, menu, first)?.id).toBe("mnu-0006");
  });

  it("ad değişince de aynı kalemi bulur (Filtre Kahve -> Batch Brew)", () => {
    const menu = [
      ...filler,
      item("mnu-0020", "Batch Brew"),
      item("mnu-0006", "Long Black"),
    ];
    expect(pickGift(FILTER, menu, first)?.id).toBe("mnu-0020");
    expect(pickGift(AMERICANO, menu, first)?.id).toBe("mnu-0006");
  });

  it("kimlik, başka bir kalemin adının önüne geçer", () => {
    const menu = [
      item("mnu-0099", "Filtre Kahve"),
      item("mnu-0020", "Filter Coffee"),
    ];
    expect(pickGift(FILTER, menu, first)?.id).toBe("mnu-0020");
  });

  it("rastgele sayı kimlikle bulunan hediyeyi oynatmaz", () => {
    const menu = [...filler, item("mnu-0020", "Filter Coffee")];
    for (const r of [0, 0.5, 0.999]) {
      expect(pickGift(FILTER, menu, () => r)?.id).toBe("mnu-0020");
    }
  });
});

describe("pickGift: ad yedeği (kimlik menüde yoksa)", () => {
  it.each([
    ["Filtre Kahve"],
    ["Filter Coffee"],
    ["FİLTRE KAHVE"],
    ["  filter   coffee "],
    ["FILTER COFFEE"],
  ])("%s", (name) => {
    const menu = [...filler, item("mnu-0500", name)];
    expect(pickGift(FILTER, menu, first)?.id).toBe("mnu-0500");
  });

  it("Americano adı yedek olur; Iced Americano başka kalemdir", () => {
    const menu = [
      item("mnu-0022", "Iced Americano"),
      item("mnu-0500", "AMERICANO"),
    ];
    expect(pickGift(AMERICANO, menu, first)?.id).toBe("mnu-0500");
    expect(
      pickGift(AMERICANO, [item("mnu-0022", "Iced Americano")], first),
    ).toBeNull();
  });

  it("kimlik satışta değilse (kalem değişmiş) aynı adlı yeni satır bulunur", () => {
    const menu = [
      item("mnu-0020", "Filtre Kahve", { isActive: false }),
      item("mnu-0600", "Filter Coffee"),
    ];
    expect(pickGift(FILTER, menu, first)?.id).toBe("mnu-0600");
  });
});

describe("pickGift: ikisi de yoksa hediye yok (rastgele değil)", () => {
  it("kimlik ve ad menüde yok: null, rastgele kalem seçilmez", () => {
    for (const r of [0, 0.3, 0.999]) {
      expect(pickGift(FILTER, filler, () => r)).toBeNull();
      expect(pickGift(AMERICANO, filler, () => r)).toBeNull();
    }
  });

  it("kalem satıştan kalkmış (isActive false) ve başka aday yok: null", () => {
    const menu = [
      ...filler,
      item("mnu-0020", "Filtre Kahve", { isActive: false }),
    ];
    expect(pickGift(FILTER, menu, first)).toBeNull();
  });

  it("fiyatsız ya da içecek/tatlı dışı kategori verilmez", () => {
    const free = [
      ...filler,
      item("mnu-0020", "Filtre Kahve", { priceMinor: 0 }),
    ];
    expect(pickGift(FILTER, free, first)).toBeNull();
    const shop = [
      ...filler,
      item("mnu-0020", "Filtre Kahve", { categoryKey: "extras" }),
    ];
    expect(pickGift(FILTER, shop, first)).toBeNull();
  });

  it("boş menü: null", () => {
    expect(pickGift(FILTER, [], first)).toBeNull();
  });
});

describe("pickGift: adsız (rastgele) kilometre taşı eskisi gibi", () => {
  it("havuzdan rastgele seçer, etkin ve fiyatlı içecek ya da tatlıdan", () => {
    const menu = [
      item("a", "A"),
      item("b", "B", { isActive: false }),
      item("c", "C", { priceMinor: 0 }),
      item("d", "D", { categoryKey: "extras" }),
      item("e", "E", { categoryKey: "dessert" }),
    ];
    expect(pickGift(SURPRISE, menu, () => 0)?.id).toBe("a");
    expect(pickGift(SURPRISE, menu, () => 0.999)?.id).toBe("e");
    expect(pickGift(SURPRISE, [], first)).toBeNull();
  });

  it("yalnız `item` verilen eski biçimli bir taş (kimliksiz) adla bulunur, yoksa null", () => {
    const legacy: MilestoneSpec = { at: 5, item: "Cold Brew" };
    expect(pickGift(legacy, filler, first)?.id).toBe("mnu-0030");
    expect(pickGift(legacy, [item("x", "Latte")], first)).toBeNull();
  });
});

describe("yol haritası (/me) aynı biçimde", () => {
  it("başlık ve alanlar değişmedi", () => {
    expect(
      milestoneRoadmap(12, [{ milestone: 10, itemName: "Filter Coffee" }]),
    ).toEqual([
      {
        at: 10,
        title: "Filtre Kahve",
        surprise: false,
        reached: true,
        given: true,
        gift: "Filter Coffee",
      },
      {
        at: 20,
        title: "Americano",
        surprise: false,
        reached: false,
        given: false,
        gift: "",
      },
      {
        at: 30,
        title: "Sürpriz: menüden bir içecek ya da tatlı",
        surprise: true,
        reached: false,
        given: false,
        gift: "",
      },
      {
        at: 40,
        title: "Sürpriz: menüden bir içecek ya da tatlı",
        surprise: true,
        reached: false,
        given: false,
        gift: "",
      },
    ]);
  });
});

// grantMilestoneGifts: veri katmanı bellekte.

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  rows: [] as Row[],
  menu: [] as unknown[],
  coupons: [] as Row[],
  homeRows: [] as Row[],
}));

vi.mock("@/lib/db", () => {
  class Query implements PromiseLike<{ data: Row[]; error: null }> {
    private filters: [string, unknown][] = [];
    constructor(
      private op: "select" | "delete" | "update",
      private patch?: Row,
    ) {}
    eq(col: string, val: unknown) {
      this.filters.push([col, val]);
      return this;
    }
    private match() {
      return state.rows.filter((r) =>
        this.filters.every(([c, v]) => r[c] === v),
      );
    }
    then<T1, T2>(
      ok?: (v: { data: Row[]; error: null }) => T1 | PromiseLike<T1>,
      bad?: (e: unknown) => T2 | PromiseLike<T2>,
    ) {
      const hit = this.match();
      if (this.op === "delete") {
        state.rows = state.rows.filter((r) => !hit.includes(r));
      } else if (this.op === "update") {
        for (const r of hit) Object.assign(r, this.patch);
      }
      return Promise.resolve({ data: hit, error: null }).then(ok, bad);
    }
  }
  return {
    TABLES: { customerMilestoneRewards: "customer_milestone_rewards" },
    getDb: () => ({
      from: () => ({
        select: () => new Query("select"),
        delete: () => new Query("delete"),
        update: (patch: Row) => new Query("update", patch),
        insert: async (row: Row) => {
          const dup = state.rows.some(
            (r) =>
              r.customerEmail === row.customerEmail &&
              r.milestone === row.milestone,
          );
          if (dup) return { error: { code: "23505", message: "dup" } };
          state.rows.push({ ...row });
          return { error: null };
        },
      }),
    }),
  };
});
vi.mock("@/lib/db/health", () => ({
  raiseDbError: (ctx: string, e: { message: string }) => {
    throw new Error(`${ctx}: ${e.message}`);
  },
}));
vi.mock("@/lib/admin/store", () => ({ listMenuItems: async () => state.menu }));
// Tuzla'nın zamanlı fiyatı (3 Ara 2026): bekleyen satır yok, hediye tabanın fiyatı.
vi.mock("@/lib/admin/menu-branch-prices", () => ({
  listBranchPrices: async () => state.homeRows,
}));
vi.mock("@/lib/customer/coupons", () => ({
  grantCoupon: async (input: Row) => {
    const coupon = { id: `cpn-${state.coupons.length + 1}`, ...input };
    state.coupons.push(coupon);
    return coupon;
  },
  listCustomerCoupons: async () => [],
  withdrawUnusedCoupon: async () => true,
}));

describe("grantMilestoneGifts", () => {
  beforeEach(() => {
    state.rows = [];
    state.coupons = [];
    state.menu = [];
    state.homeRows = [];
  });

  it("Tuzla'nın anı gelmiş zamanlı fiyatı: kupon yeni fiyatla (3 Ara 2026)", async () => {
    const { grantMilestoneGifts } = await import("@/lib/mobile/milestones");
    state.menu = [
      ...filler,
      item("mnu-0020", "Batch Brew", { priceMinor: 19000 }),
    ];
    state.homeRows = [
      {
        menuItemId: "mnu-0020",
        branch: "tuzla",
        priceMinor: 21000,
        priceMinorL: 0,
        effectiveFrom: new Date(Date.now() - 60_000).toISOString(),
        createdAt: "",
        createdBy: "panel:Ayşe",
        appliedAt: null,
      },
      // Gelecekteki satır okunmaz.
      {
        menuItemId: "mnu-0020",
        branch: "tuzla",
        priceMinor: 99000,
        priceMinorL: 0,
        effectiveFrom: new Date(Date.now() + 3_600_000).toISOString(),
        createdAt: "",
        createdBy: "panel:Ayşe",
        appliedAt: null,
      },
    ];
    const out = await grantMilestoneGifts("a@example.com", 10, first);
    expect(out[0]).toMatchObject({ menuItemId: "mnu-0020", valueMinor: 21000 });
    expect(state.coupons[0]).toMatchObject({ value: 21000 });
  });

  it("kimlikle bulur, kuponu kalemin fiyatıyla verir; ad değişmiş olsa da", async () => {
    const { grantMilestoneGifts } = await import("@/lib/mobile/milestones");
    state.menu = [
      ...filler,
      item("mnu-0020", "Batch Brew", { priceMinor: 19000 }),
    ];
    const out = await grantMilestoneGifts("a@example.com", 10, first);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      milestone: 10,
      menuItemId: "mnu-0020",
      itemName: "Batch Brew",
      valueMinor: 19000,
    });
    expect(state.coupons).toHaveLength(1);
    expect(state.coupons[0]).toMatchObject({
      value: 19000,
      title: "Hediye: Batch Brew",
      source: "milestone",
    });
  });

  it("ikisi de yoksa hediye verilmez, kupon çıkmaz, hak serbest kalır, tek satır günlük", async () => {
    const { grantMilestoneGifts } = await import("@/lib/mobile/milestones");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.menu = filler;
    const out = await grantMilestoneGifts("a@example.com", 10, first);
    expect(out).toEqual([]);
    expect(state.coupons).toEqual([]);
    expect(state.rows).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("milestone 10");
    expect(String(warn.mock.calls[0]![0])).toContain("mnu-0020");
    expect(String(warn.mock.calls[0]![0])).not.toContain("a@example.com");

    // Menü düzelince bir sonraki damga hediyeyi verir.
    state.menu = [...filler, item("mnu-0020", "Filter Coffee")];
    const later = await grantMilestoneGifts("a@example.com", 11, first);
    expect(later.map((g) => g.menuItemId)).toEqual(["mnu-0020"]);
    warn.mockRestore();
  });

  it("bulunamayan hediye ötekini durdurmaz: 20. damga hediyesi yine verilir", async () => {
    const { grantMilestoneGifts } = await import("@/lib/mobile/milestones");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.menu = [...filler, item("mnu-0006", "Americano")];
    const out = await grantMilestoneGifts("b@example.com", 20, first);
    expect(out.map((g) => [g.milestone, g.menuItemId])).toEqual([
      [20, "mnu-0006"],
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("adsız taşta rastgele seçim eskisi gibi çalışır, günlük yazmaz", async () => {
    const { grantMilestoneGifts } = await import("@/lib/mobile/milestones");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state.menu = filler;
    const out = await grantMilestoneGifts("c@example.com", 30, first, [
      SURPRISE,
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.menuItemId).toBe("mnu-0001");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
