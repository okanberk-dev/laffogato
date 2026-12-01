import { describe, expect, it } from "vitest";

import type { AdminOrderItem, AdminOrderStatus } from "@/lib/admin/store";
import {
  BADGE_IDS,
  BADGE_ITEM_IDS,
  BADGE_LABELS,
  MATCHA_TARGET,
  computeBadges,
  isMatchaLine,
  isSignatureAffogatoLine,
} from "@/lib/mobile/loyalty-core";

// 1 Ara 2026: the `first-affogato` and `matcha-fan` badges read the order
// line's NAME (`productName`), and the panel can rename a menu item (the owner
// renamed the menu to English on 30 Kas). They now read the line's menu item
// id first (`menuItemId`, `mnu-…`) and the name only as the fallback, like the
// milestone gifts (`milestone-gifts.test.ts`). Nothing a member holds today may
// change: the "before" rule is kept here, verbatim, as the reference.

type Line = Pick<AdminOrderItem, "productName" | "menuItemId">;

/** The rule as it was before this change (loyalty-core.ts at 9ef422fc). */
function nameKeyBefore(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
const affogatoBefore = (l: Line) =>
  nameKeyBefore(l.productName) === "l'affogato";
const matchaBefore = (l: Line) =>
  nameKeyBefore(l.productName).includes("matcha");

function line(
  productName: string,
  menuItemId?: string,
  qty = 1,
): AdminOrderItem {
  return {
    productName,
    qty,
    unitPriceMinor: 18000,
    status: "pending",
    ...(menuItemId ? { menuItemId } : {}),
  };
}

function order(
  items: AdminOrderItem[],
  createdAt = "2026-11-20T12:00:00.000Z",
  status: AdminOrderStatus = "paid",
) {
  return { status, createdAt, items };
}

function badge(
  orders: ReturnType<typeof order>[],
  id: "first-affogato" | "matcha-fan",
) {
  return computeBadges(orders).find((b) => b.id === id)!.earned;
}

describe("badge item ids", () => {
  it("are the items the name rules caught on the live menu", () => {
    expect(BADGE_ITEM_IDS.signatureAffogato).toEqual(["mnu-0004"]);
    expect(BADGE_ITEM_IDS.matcha).toEqual(["mnu-0001", "mnu-0002", "mnu-0003"]);
  });
});

describe("first-affogato by menu item id", () => {
  it("is earned by the signature item's id, whatever name the line carries", () => {
    expect(
      badge([order([line("L'Affogato", "mnu-0004")])], "first-affogato"),
    ).toBe(true);
    // renamed in the panel since: the id still says which item it is
    expect(
      badge([order([line("Affogato Classico", "mnu-0004")])], "first-affogato"),
    ).toBe(true);
    expect(badge([order([line("", "mnu-0004")])], "first-affogato")).toBe(true);
  });

  it("falls back to the name for a line with no menu item id", () => {
    expect(badge([order([line("L'Affogato")])], "first-affogato")).toBe(true);
    // case, apostrophe and accent are ignored, as before
    expect(badge([order([line("L’AFFOGATO")])], "first-affogato")).toBe(true);
    expect(badge([order([line(" l'affogato ")])], "first-affogato")).toBe(true);
  });

  it("is not earned by other affogatos", () => {
    // exact name only, as before: the pistachio and the matcha affogato are
    // other items
    expect(
      badge(
        [order([line("L'Affogato Pistachio", "mnu-0096")])],
        "first-affogato",
      ),
    ).toBe(false);
    expect(
      badge([order([line("Matcha Affogato", "mnu-0003")])], "first-affogato"),
    ).toBe(false);
    expect(
      badge([order([line("Americano", "mnu-0006")])], "first-affogato"),
    ).toBe(false);
    expect(badge([order([])], "first-affogato")).toBe(false);
  });

  it("does not count a cancelled line or an order that is not counted", () => {
    expect(
      badge(
        [order([{ ...line("L'Affogato", "mnu-0004"), status: "cancelled" }])],
        "first-affogato",
      ),
    ).toBe(false);
    expect(
      badge(
        [
          order(
            [line("L'Affogato", "mnu-0004")],
            "2026-11-20T12:00:00.000Z",
            "cancelled",
          ),
        ],
        "first-affogato",
      ),
    ).toBe(false);
  });
});

describe("matcha-fan by menu item id", () => {
  it("counts the three matcha items by id even when renamed", () => {
    const renamed = [
      line("Green Latte", "mnu-0001", 2),
      line("Pink Latte", "mnu-0002", 2),
      line("Affogato Verde", "mnu-0003", 1),
    ];
    expect(MATCHA_TARGET).toBe(5);
    expect(badge([order(renamed)], "matcha-fan")).toBe(true);
    // one short of the target
    expect(
      badge(
        [
          order([
            line("Green Latte", "mnu-0001", 2),
            line("Pink Latte", "mnu-0002", 2),
          ]),
        ],
        "matcha-fan",
      ),
    ).toBe(false);
  });

  it("falls back to the name for a line with no menu item id", () => {
    expect(
      badge([order([line("Çilekli Matcha", undefined, 5)])], "matcha-fan"),
    ).toBe(true);
    expect(
      badge([order([line("MATCHA LATTE", undefined, 5)])], "matcha-fan"),
    ).toBe(true);
    expect(
      badge([order([line("Matcha Latte", undefined, 4)])], "matcha-fan"),
    ).toBe(false);
  });

  it("adds ids and names across lines and orders", () => {
    expect(
      badge(
        [
          order([line("Green Latte", "mnu-0001", 2)]),
          order([line("Matcha Latte", undefined, 2)]),
          order([line("Strawberry Matcha", "mnu-0002", 1)]),
        ],
        "matcha-fan",
      ),
    ).toBe(true);
  });

  it("does not count other items, a cancelled line or a negative quantity", () => {
    expect(
      badge([order([line("Iced Americano", "mnu-0007", 9)])], "matcha-fan"),
    ).toBe(false);
    expect(
      badge(
        [
          order([
            { ...line("Matcha Latte", "mnu-0001", 9), status: "cancelled" },
          ]),
        ],
        "matcha-fan",
      ),
    ).toBe(false);
    expect(
      badge(
        [
          order([
            line("Matcha Latte", "mnu-0001", -9),
            line("Matcha Latte", "mnu-0001", 4),
          ]),
        ],
        "matcha-fan",
      ),
    ).toBe(false);
  });
});

describe("a line with an id is decided by the id alone", () => {
  it("a new item that merely carries the name does not count", () => {
    // "Matcha Cookie" opened later (mnu-0104) is not one of the matcha items
    expect(
      badge([order([line("Matcha Cookie", "mnu-0104", 5)])], "matcha-fan"),
    ).toBe(false);
    // nor does an item named exactly "L'Affogato" with another id
    expect(
      badge([order([line("L'Affogato", "mnu-0104")])], "first-affogato"),
    ).toBe(false);
    // the same names with no id (old or shop line) still count by name
    expect(
      badge([order([line("Matcha Cookie", undefined, 5)])], "matcha-fan"),
    ).toBe(true);
    expect(badge([order([line("L'Affogato")])], "first-affogato")).toBe(true);
  });
});

describe("an item taken off the menu (archived, S4) still counts", () => {
  it("the badges read ids from the order, never the menu's present state", () => {
    // computeBadges takes orders only: there is no menu to ask whether the
    // item is on sale, archived or sold out. An order line keeps its item's
    // id for good.
    const old = order(
      [line("Matcha Latte", "mnu-0001", 5)],
      "2026-09-01T08:00:00.000Z",
    );
    expect(badge([old], "matcha-fan")).toBe(true);
    // and it holds when the line's name is also gone from every menu
    expect(
      badge([order([line("Removed item", "mnu-0004")])], "first-affogato"),
    ).toBe(true);
  });
});

describe("shop lines keep counting by name (before = after)", () => {
  it("a shop product named matcha counts toward matcha-fan, as it did", () => {
    // 250 g matcha and the ceremonial grade are shop products (productId, no
    // menuItemId); the name rule counted them and still does.
    const shop = (name: string, qty: number): AdminOrderItem => ({
      productName: name,
      qty,
      unitPriceMinor: 600000,
      status: "pending",
      productId: "prd-0001",
    });
    expect(badge([order([shop("Matcha - 250 g", 5)])], "matcha-fan")).toBe(
      true,
    );
    expect(
      badge([order([shop("Uji Matcha — Ceremonial", 5)])], "matcha-fan"),
    ).toBe(true);
  });
});

describe("before = after on every line a member can have today", () => {
  // Every name each of the 103 live menu items has carried or may carry
  // (ModPOS English names, the Turkish ones before 30 Kas, the shop products),
  // with the id the cafe line carries and without it (an old line).
  const names: Array<[string, string | undefined]> = [
    ["L'Affogato", "mnu-0004"],
    ["L'Affogato Pistachio", "mnu-0096"],
    ["L'Affogato Fıstıklı", "mnu-0096"],
    ["Matcha Latte", "mnu-0001"],
    ["MATCHA LATTE", "mnu-0001"],
    ["Strawberry Matcha", "mnu-0002"],
    ["Çilekli Matcha", "mnu-0002"],
    ["STRAWBERRY MATCHA", "mnu-0002"],
    ["Matcha Affogato", "mnu-0003"],
    ["MATCHA AFFOGATO", "mnu-0003"],
    ["Americano", "mnu-0006"],
    ["Iced Americano", "mnu-0007"],
    ["Filtre Kahve", "mnu-0020"],
    ["Filter Coffee", "mnu-0020"],
    ["Iced Latte", "mnu-0023"],
    ["Buzlu Caffè Latte", "mnu-0023"],
    ["Cookie Aşkı (Dondurmalı)", "mnu-0071"],
    ["Matcha - 250 g", undefined],
    ["Uji Matcha — Ceremonial", undefined],
    ["Uji Matcha - Seremoni Sınıfı", undefined],
    ["Espresso", undefined],
  ];

  it("gives the same answer per line, with and without the id", () => {
    for (const [name, id] of names) {
      for (const l of [line(name, id), line(name)]) {
        expect(isSignatureAffogatoLine(l), `${name} ${id}`).toBe(
          affogatoBefore(l),
        );
        expect(isMatchaLine(l), `${name} ${id}`).toBe(matchaBefore(l));
      }
    }
  });

  it("gives the same badges on a spread of member histories", () => {
    const histories = [
      [order([line("L'Affogato", "mnu-0004")])],
      [order([line("L'Affogato")])],
      [
        order([line("Matcha Latte", "mnu-0001", 3)]),
        order([line("Çilekli Matcha", "mnu-0002", 2)]),
      ],
      [order([line("Matcha Affogato", "mnu-0003", 5)])],
      [order([line("Matcha Latte", undefined, 5)])],
      [order([line("L'Affogato Pistachio", "mnu-0096", 9)])],
      [order([line("Americano", "mnu-0006", 40)])],
      [
        order([
          line("Iced Latte", "mnu-0023"),
          line("Matcha - 250 g", undefined, 5),
        ]),
        order([line("L'Affogato", "mnu-0004")], "2026-11-21T05:00:00.000Z"),
      ],
      [],
    ];
    for (const orders of histories) {
      const after = computeBadges(orders);
      const lines = orders.flatMap((o) => o.items);
      const firstBefore = lines.some(
        (l) => l.status !== "cancelled" && affogatoBefore(l),
      );
      const matchaBeforeQty = lines
        .filter((l) => l.status !== "cancelled" && matchaBefore(l))
        .reduce((n, l) => n + Math.max(0, l.qty), 0);
      expect(after.find((b) => b.id === "first-affogato")!.earned).toBe(
        firstBefore,
      );
      expect(after.find((b) => b.id === "matcha-fan")!.earned).toBe(
        matchaBeforeQty >= MATCHA_TARGET,
      );
    }
  });
});

describe("the badge block keeps its shape", () => {
  it("has the same ids, order, labels and fields", () => {
    const badges = computeBadges([]);
    expect(BADGE_IDS).toEqual([
      "first-affogato",
      "streak-10",
      "early-bird",
      "matcha-fan",
      "bean-subscriber",
      "orders-50",
    ]);
    expect(badges.map((b) => b.id)).toEqual(BADGE_IDS);
    expect(badges.map((b) => b.label)).toEqual(
      BADGE_IDS.map((id) => BADGE_LABELS[id]),
    );
    expect(BADGE_LABELS["first-affogato"]).toBe("İlk affogato");
    expect(BADGE_LABELS["matcha-fan"]).toBe("Matcha meraklısı");
    for (const b of badges) {
      expect(Object.keys(b).sort()).toEqual(["earned", "id", "label"]);
    }
  });
});
