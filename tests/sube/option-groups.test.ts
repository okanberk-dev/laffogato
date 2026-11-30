import { describe, expect, it } from "vitest";

import {
  ITEM_OPTION_GROUPS,
  ITEM_OPTION_GROUPS_BY_ID,
  optionGroupsFor,
  type OptionGroup,
} from "@/lib/mobile/customization";
import { toMobileMenuItem } from "@/lib/mobile/menu-mapper";
import type { AdminMenuItem } from "@/lib/admin/store";

// 30 Kas 2026: site menü kalemlerinin adları İngilizce (ModPOS'taki gibi)
// yapıldı; `ITEM_OPTION_GROUPS` Türkçe ada anahtarlıydı, "Iced Americano",
// "Tea" ve "Iced Chai Tea Latte" kategori varsayılanına düştü. Ad İngilizce
// de Türkçe de tanınır, kimlik (mnu-…) adın önüne geçer.

const ESPRESSO_ICED: OptionGroup[] = ["roast", "sugar", "syrup", "extraShot"];

describe("optionGroupsFor: ad (İngilizce ve Türkçe)", () => {
  it.each([
    ["ice-coffee", "Iced Americano", ESPRESSO_ICED],
    ["ice-coffee", "Buzlu Americano", ESPRESSO_ICED],
    ["hot", "Tea", ["sugar"]],
    ["hot", "Çay", ["sugar"]],
    ["ice-coffee", "Iced Chai Tea Latte", ["milk", "sugar"]],
    ["ice-coffee", "Buzlu Chai", ["milk", "sugar"]],
  ] as const)("%s / %s", (category, name, groups) => {
    expect(optionGroupsFor(category, name)).toEqual(groups);
  });

  it("büyük harf, boşluk ve İ/I farkı sonucu değiştirmez", () => {
    expect(optionGroupsFor("ice-coffee", "ICED AMERICANO")).toEqual(
      ESPRESSO_ICED,
    );
    expect(optionGroupsFor("ice-coffee", "  iced   chai tea latte ")).toEqual([
      "milk",
      "sugar",
    ]);
    expect(optionGroupsFor("hot", "TEA")).toEqual(["sugar"]);
    expect(optionGroupsFor("ice-coffee", "BUZLU AMERİCANO")).toEqual(
      ESPRESSO_ICED,
    );
    expect(optionGroupsFor("hot", "ÇAY")).toEqual(["sugar"]);
  });

  it("doğru olan kalemler eskisi gibi kalır", () => {
    expect(optionGroupsFor("espresso", "Espresso")).toEqual([
      "roast",
      "sugar",
      "extraShot",
    ]);
    expect(optionGroupsFor("espresso", "Americano")).toEqual(ESPRESSO_ICED);
    expect(optionGroupsFor("hot", "Türk Kahvesi")).toEqual(["sugar"]);
    expect(optionGroupsFor("hot", "Filtre Kahve")).toEqual(["milk", "sugar"]);
    expect(optionGroupsFor("ice-coffee", "Cold Brew")).toEqual([
      "milk",
      "sugar",
      "syrup",
    ]);
  });

  it("tanınmayan ad kategorisinin gruplarını alır", () => {
    expect(optionGroupsFor("ice-coffee", "Iced Latte")).toEqual([
      "milk",
      "roast",
      "sugar",
      "syrup",
      "extraShot",
    ]);
    expect(optionGroupsFor("hot", "Hot Chocolate")).toEqual(["milk", "sugar"]);
    expect(optionGroupsFor("nope", "Whatever")).toEqual([
      "milk",
      "roast",
      "sugar",
      "syrup",
      "extraShot",
    ]);
  });

  it("özelleştirilmeyen kategoride ad ne olursa olsun hiçbiri", () => {
    expect(optionGroupsFor("dessert", "Tea")).toEqual([]);
    expect(optionGroupsFor("extras", "Iced Americano", "mnu-0022")).toEqual([]);
  });
});

describe("optionGroupsFor: kimlik", () => {
  it("kimlik adın önüne geçer: ad tanınmasa da gruplar doğru", () => {
    expect(optionGroupsFor("ice-coffee", "Cold Americano", "mnu-0022")).toEqual(
      ESPRESSO_ICED,
    );
    expect(optionGroupsFor("hot", "Black Tea", "mnu-0042")).toEqual(["sugar"]);
    expect(
      optionGroupsFor("ice-coffee", "Iced Chai Latte", "mnu-0021"),
    ).toEqual(["milk", "sugar"]);
  });

  it("tanınmayan ya da boş kimlik adla ve kategoriyle sürer", () => {
    expect(optionGroupsFor("hot", "Tea", "mnu-9999")).toEqual(["sugar"]);
    expect(optionGroupsFor("hot", "Tea", "")).toEqual(["sugar"]);
    expect(optionGroupsFor("hot", "Mystery", "mnu-9999")).toEqual([
      "milk",
      "sugar",
    ]);
  });

  it("kimlik tablosu ad tablosundaki gruplara işaret eder", () => {
    for (const key of Object.values(ITEM_OPTION_GROUPS_BY_ID)) {
      expect(ITEM_OPTION_GROUPS[key]).toBeDefined();
    }
  });

  it("sekiz kalemin kimliği ve adı aynı grupları verir", () => {
    const rows: [string, string, string, string, OptionGroup[]][] = [
      [
        "mnu-0005",
        "espresso",
        "Espresso",
        "Espresso",
        ["roast", "sugar", "extraShot"],
      ],
      ["mnu-0006", "espresso", "Americano", "Americano", ESPRESSO_ICED],
      ["mnu-0019", "hot", "Türk Kahvesi", "Turkish Coffee", ["sugar"]],
      ["mnu-0020", "hot", "Filtre Kahve", "Filter Coffee", ["milk", "sugar"]],
      [
        "mnu-0021",
        "ice-coffee",
        "Buzlu Chai",
        "Iced Chai Tea Latte",
        ["milk", "sugar"],
      ],
      [
        "mnu-0022",
        "ice-coffee",
        "Buzlu Americano",
        "Iced Americano",
        ESPRESSO_ICED,
      ],
      [
        "mnu-0030",
        "ice-coffee",
        "Cold Brew",
        "Cold Brew",
        ["milk", "sugar", "syrup"],
      ],
      ["mnu-0042", "hot", "Çay", "Tea", ["sugar"]],
    ];
    for (const [id, category, tr, en, groups] of rows) {
      expect(optionGroupsFor(category, tr, id)).toEqual(groups);
      expect(optionGroupsFor(category, en, id)).toEqual(groups);
      expect(optionGroupsFor(category, tr)).toEqual(groups);
    }
  });
});

describe("/menu kalemi: yanıt biçimi aynı, optionGroups düzelir", () => {
  const item = (id: string, categoryKey: string, name: string) =>
    ({
      id,
      categoryKey,
      name,
      desc: "",
      priceMinor: 100,
      priceMinorL: 0,
      tags: [],
      hue: "",
      image: "",
      allergens: [],
    }) as unknown as AdminMenuItem;

  it("Iced Americano, Tea ve Iced Chai Tea Latte", () => {
    const get = (id: string, c: string, n: string) =>
      toMobileMenuItem(item(id, c, n), "https://laffogato.net");
    expect(
      get("mnu-0022", "ice-coffee", "Iced Americano").optionGroups,
    ).toEqual(ESPRESSO_ICED);
    expect(get("mnu-0042", "hot", "Tea").optionGroups).toEqual(["sugar"]);
    expect(
      get("mnu-0021", "ice-coffee", "Iced Chai Tea Latte").optionGroups,
    ).toEqual(["milk", "sugar"]);
    const keys = Object.keys(get("mnu-0042", "hot", "Tea")).sort();
    expect(keys).toContain("optionGroups");
    expect(keys).toContain("taxRatePct");
  });
});
