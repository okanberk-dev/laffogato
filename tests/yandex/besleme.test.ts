import { describe, expect, it } from "vitest";

import type {
  MobileMenuCategory,
  MobileMenuItem,
} from "@/lib/mobile/menu-mapper";
import { buildYandexFeed } from "@/lib/yandex/menu-feed-core";

const SITE_URL = "https://laffogato.net";

function item(over: Partial<MobileMenuItem>): MobileMenuItem {
  return {
    id: "mnu-0007",
    categoryKey: "espresso",
    name: "Latte",
    description: "Espresso üzerine buharlı süt ve ince köpük.",
    priceMinor: 21000,
    priceLargeMinor: null,
    tags: [],
    image: `${SITE_URL}/menu/studio/latte.webp`,
    taxRatePct: 10,
    optionGroups: [],
    ...over,
  } as MobileMenuItem;
}

function category(
  key: string,
  title: string,
  items: MobileMenuItem[],
): MobileMenuCategory {
  return { key, title, subtitle: "", italian: "", note: "", items };
}

function feed(categories: MobileMenuCategory[]) {
  return buildYandexFeed({
    categories,
    shopName: "L'Affogato",
    company: "NEXTGEN YAZILIM",
    siteUrl: SITE_URL,
    now: new Date("2026-12-30T21:05:00Z"),
  });
}

describe("Yandex menü beslemesi", () => {
  it("ürünü adı, TL fiyatı, kategorisi ve görseliyle yazar", () => {
    const { xml, offers } = feed([
      category("espresso", "Espresso", [item({})]),
    ]);
    expect(offers).toBe(1);
    expect(xml).toContain('<offer id="mnu-0007" available="true">');
    expect(xml).toContain("<name>Latte</name><price>210</price>");
    expect(xml).toContain("<currencyId>TRY</currencyId>");
    expect(xml).toContain('<category id="1">Espresso</category>');
    expect(xml).toContain(
      `<picture>${SITE_URL}/menu/studio/latte.webp</picture>`,
    );
    expect(xml).toContain("Görsel temsilidir.");
  });

  it("besleme tarihi köşkün saatiyle", () => {
    const { xml } = feed([category("espresso", "Espresso", [item({})])]);
    expect(xml).toContain('<yml_catalog date="2026-12-31 00:05">');
  });

  it("L boyun fiyatını açıklamada söyler, aynıysa söylemez", () => {
    const l = feed([
      category("espresso", "Espresso", [item({ priceLargeMinor: 21550 })]),
    ]);
    expect(l.xml).toContain("Fiyat M boy içindir, L boy 215,50 TL.");
    const same = feed([
      category("espresso", "Espresso", [item({ priceLargeMinor: 21000 })]),
    ]);
    expect(same.xml).not.toContain("L boy");
  });

  it("ekstraları, fiyatsız ürünü ve boş kategoriyi yazmaz", () => {
    const { xml, offers } = feed([
      category("frappe", "Frappe", []),
      category("espresso", "Espresso", [
        item({}),
        item({ id: "mnu-0008", name: "Fiyatsız", priceMinor: 0 }),
      ]),
      category("extras", "Ekstralar", [item({ id: "mnu-0080" })]),
    ]);
    expect(offers).toBe(1);
    expect(xml).not.toContain("Ekstralar");
    expect(xml).not.toContain("Frappe");
    expect(xml).toContain('<category id="1">Espresso</category>');
    expect(xml).not.toContain("Fiyatsız");
  });

  it("başka markanın ürününü L'Af ambalajında gösteren görseli göndermez", () => {
    const koska = item({
      id: "mnu-0079",
      name: "Koska Fındık",
      image: `${SITE_URL}/menu/studio/hazelnuts.webp`,
    });
    const without = feed([category("snack", "Atıştırmalıklar", [koska])]);
    expect(without.xml).toContain("Koska Fındık");
    expect(without.xml).not.toContain("<picture>");
    expect(without.xml).not.toContain("Görsel temsilidir");
    // Panelden yeni bir fotoğraf yüklenince o gider.
    const own = `${SITE_URL}/gorsel/menu/mnu-0079?v=abc`;
    const replaced = feed([
      category("snack", "Atıştırmalıklar", [{ ...koska, image: own }]),
    ]);
    expect(replaced.xml).toContain(`<picture>${own}</picture>`);
  });

  it("girilmiş alerjeni yazar, girilmemişte susar", () => {
    const { xml } = feed([
      category("dessert", "Tatlılar", [
        item({ id: "mnu-0099", allergens: ["sert_kabuklu"] }),
      ]),
    ]);
    expect(xml).toContain("Alerjen: Sert kabuklu meyveler.");
    const none = feed([category("dessert", "Tatlılar", [item({})])]);
    expect(none.xml).not.toContain("Alerjen");
  });

  it("imza ürünlerinde İngilizce satır da var", () => {
    const { xml } = feed([
      category("espresso", "Espresso", [
        item({ id: "mnu-0004", name: "L'Affogato" }),
      ]),
    ]);
    expect(xml).toContain("/ Hot espresso over ice cream.");
  });

  it("panelden gelen metin XML'i bozamaz", () => {
    const { xml } = feed([
      category("espresso", "Kahve & <Süt>", [
        item({
          name: 'A&B "özel" </name><offer>',
          description: "1 < 2\u0000\u0008 & bitti",
          image: `${SITE_URL}/x.jpg?a=1&b=2`,
        }),
      ]),
    ]);
    expect(xml).toContain("Kahve &amp; &lt;Süt&gt;");
    expect(xml).toContain(
      "<name>A&amp;B &quot;özel&quot; &lt;/name&gt;&lt;offer&gt;</name>",
    );
    expect(xml).toContain("1 &lt; 2 &amp; bitti.");
    expect(xml).toContain("x.jpg?a=1&amp;b=2");
    expect(xml.match(/<offer /g)).toHaveLength(1);
  });
});
