/**
 * Which guide belongs to which menu item, shop product and category: the
 * links from what the köşk sells to what it has written about it (operator,
 * 1 Oca 2027: "seo geo aeo olarak gelişmiş yap"). The guides already point
 * at the menu; these are the way back.
 *
 * Worked out on the server and handed to the pages as plain slugs, so a
 * guide still waiting for its day (guides.ts) is named nowhere, not even in
 * the browser bundle.
 */

import { publishedGuides, type Guide } from "./guides";

type Rule = readonly [RegExp, readonly string[]];

/**
 * Matched on the item's name as the panel writes it (English or Turkish
 * names both live there). The first rule that matches wins, so the narrower
 * names come first ("Matcha Affogato" is an affogato); within a rule the
 * first guide that is out wins ("Americano" has its own from 2 February,
 * the espresso comparison until then).
 */
const MENU_RULES: readonly Rule[] = [
  [/affogato/i, ["affogato-nedir"]],
  [/tiramis[uù]/i, ["tiramisu-tarifi"]],
  [/cold brew/i, ["cold-brew-nedir"]],
  [/frappe/i, ["frappe-nedir"]],
  [/(İspanyol|Ispanyol|Spanish) Latte/i, ["spanish-latte-nedir"]],
  [/chai/i, ["chai-tea-latte"]],
  [/matcha/i, ["matcha-nedir"]],
  [/san sebastian/i, ["san-sebastian-cheesecake"]],
  [/limonlu cheesecake|lemon cheesecake/i, ["limonlu-cheesecake-tarifi"]],
  [/magnolia/i, ["magnolia-tarifi"]],
  [/^brownie$/i, ["brownie-tarifi"]],
  [/cookie/i, ["cookie-tarifi"]],
  [/sıcak çikolata|hot chocolate/i, ["sicak-cikolata-tarifi"]],
  [/salep/i, ["salep-tarifi"]],
  [/türk kahvesi|turkish coffee/i, ["turk-kahvesi-nasil-yapilir"]],
  [/filtre kahve|filter coffee/i, ["filtre-kahve-nasil-yapilir"]],
  [/mocha/i, ["mocha-nedir"]],
  [/americano/i, ["americano-nedir", "espresso-cesitleri"]],
  [
    /^(Espresso|Doppio|Ristretto|Cortado|Flat White|Cappuccino|Caffè Latte|Latte|(Espresso )?Macchiato)$/i,
    ["espresso-cesitleri"],
  ],
];

const PRODUCT_RULES: readonly Rule[] = [
  [/affogato seti/i, ["affogato-nedir"]],
  [/yenilebilir/i, ["yenilebilir-kahve-fincani"]],
  [/matcha|chasen/i, ["matcha-nedir"]],
  [/cantucci|biscotti/i, ["cantucci-tarifi"]],
  [/moka/i, ["moka-pot-nasil-kullanilir"]],
  [/cold brew/i, ["cold-brew-nedir"]],
  [/filtre/i, ["filtre-kahve-nasil-yapilir"]],
  [/espresso/i, ["espresso-cesitleri"]],
  [/çekirdek/i, ["kahve-cekirdegi-nasil-saklanir", "espresso-cesitleri"]],
];

/** What a category page points at, most fitting first (menu keys). */
const MENU_CATEGORY_GUIDES: Record<string, readonly string[]> = {
  matcha: ["matcha-nedir", "affogato-nedir", "kahvede-kafein-miktari"],
  espresso: [
    "espresso-cesitleri",
    "affogato-nedir",
    "turk-kahvesi-nasil-yapilir",
    "mocha-nedir",
    "americano-nedir",
    "spanish-latte-nedir",
    "filtre-kahve-nasil-yapilir",
    "sut-kopugu-nasil-yapilir",
  ],
  "ice-coffee": [
    "cold-brew-nedir",
    "spanish-latte-nedir",
    "chai-tea-latte",
    "americano-nedir",
    "mocha-nedir",
  ],
  cold: ["matcha-nedir", "cold-brew-nedir"],
  hot: ["salep-tarifi", "sicak-cikolata-tarifi", "chai-tea-latte"],
  frappe: ["frappe-nedir", "cold-brew-nedir", "mocha-nedir"],
  smoothie: ["frappe-nedir", "matcha-nedir"],
  frozen: ["frappe-nedir", "affogato-nedir"],
  "ice-tea": ["cold-brew-nedir", "kahvede-kafein-miktari"],
  dessert: [
    "san-sebastian-cheesecake",
    "tiramisu-tarifi",
    "magnolia-tarifi",
    "limonlu-cheesecake-tarifi",
    "brownie-tarifi",
    "cookie-tarifi",
  ],
  snack: ["cantucci-tarifi", "cookie-tarifi", "espresso-cesitleri"],
  extras: [
    "sut-kopugu-nasil-yapilir",
    "espresso-cesitleri",
    "kahvede-kafein-miktari",
  ],
};

const SHELF_GUIDES: Record<string, readonly string[]> = {
  beans: [
    "kahve-cekirdegi-nasil-saklanir",
    "arabica-robusta-farki",
    "filtre-kahve-nasil-yapilir",
    "moka-pot-nasil-kullanilir",
    "espresso-cesitleri",
    "cold-brew-nedir",
  ],
  gift: ["affogato-nedir", "yenilebilir-kahve-fincani", "tiramisu-tarifi"],
  gear: [
    "moka-pot-nasil-kullanilir",
    "matcha-nedir",
    "sut-kopugu-nasil-yapilir",
    "filtre-kahve-nasil-yapilir",
  ],
  merch: ["espresso-cesitleri", "sut-kopugu-nasil-yapilir"],
  pantry: ["matcha-nedir", "cantucci-tarifi", "affogato-nedir"],
};

/** Guides a category page shows. */
const CATEGORY_SHOWN = 4;

function published(slugs: readonly string[], now: Date): Guide[] {
  const out = publishedGuides(now);
  return slugs
    .map((slug) => out.find((g) => g.slug === slug))
    .filter((g): g is Guide => g !== undefined);
}

function guideByRule(
  rules: readonly Rule[],
  name: string,
  now: Date,
): Guide | null {
  const trimmed = name.trim();
  const rule = rules.find(([re]) => re.test(trimmed));
  return rule ? (published(rule[1], now)[0] ?? null) : null;
}

/** The guide for a menu item at `now`, or null. */
export function menuItemGuide(name: string, now: Date): Guide | null {
  return guideByRule(MENU_RULES, name, now);
}

/** The guide for a shop product at `now`, or null. */
export function productGuide(name: string, now: Date): Guide | null {
  return guideByRule(PRODUCT_RULES, name, now);
}

/** Item name → guide slug for every menu item that has one at `now`. */
export function menuGuideLinks(
  menu: Record<string, { items: { name: string }[] }>,
  now: Date,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const category of Object.values(menu)) {
    for (const { name } of category.items) {
      const guide = menuItemGuide(name, now);
      if (guide) out[name] = guide.slug;
    }
  }
  return out;
}

export function menuCategoryGuides(key: string, now: Date): Guide[] {
  return published(MENU_CATEGORY_GUIDES[key] ?? [], now).slice(
    0,
    CATEGORY_SHOWN,
  );
}

export function shelfGuides(cat: string, now: Date): Guide[] {
  return published(SHELF_GUIDES[cat] ?? [], now).slice(0, CATEGORY_SHOWN);
}

/** Every slug the tables above name (the test checks each one exists). */
export function linkedGuideSlugs(): string[] {
  return [
    ...new Set([
      ...[...MENU_RULES, ...PRODUCT_RULES].flatMap(([, slugs]) => slugs),
      ...Object.values(MENU_CATEGORY_GUIDES).flat(),
      ...Object.values(SHELF_GUIDES).flat(),
    ]),
  ];
}
