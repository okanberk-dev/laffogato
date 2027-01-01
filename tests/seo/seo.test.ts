import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { MenuCategory, Product } from "@/components/laffogato/data";
import {
  menuCategoryFaq,
  shopCategoryFaq,
  joinTr,
} from "@/lib/seo/category-faq";
import { guideFeedXml } from "@/lib/seo/guide-feed";
import { guideWithHours } from "@/lib/seo/guide-hours";
import {
  linkedGuideSlugs,
  menuCategoryGuides,
  menuGuideLinks,
  menuItemGuide,
  productGuide,
  shelfGuides,
} from "@/lib/seo/guide-links";
import {
  ALL_GUIDES,
  findGuide,
  isGuidePublished,
  newestGuides,
  publishedGuides,
} from "@/lib/seo/guides";
import { llmsFull, llmsIndex, type LlmsInput } from "@/lib/seo/llms";
import { MENU_CATEGORY_ROUTES, SHOP_CATEGORY_ROUTES } from "@/lib/seo/pages";
import { faqLd } from "@/lib/seo/structured-data";

const root = new URL("../../", import.meta.url).pathname;
const NEW_YEAR = new Date("2027-01-01T12:00:00+03:00");
const AFTER_ALL = new Date("2027-02-27T12:00:00+03:00");
const HOURS = { tuzla: "Her gün 08:30 - 01:00", marina: "11:00 - 22:00" };

const category = (items: MenuCategory["items"]): MenuCategory => ({
  title: "x",
  sub: "",
  italian: "",
  note: "Siparişten sonra hazırlanır.",
  items,
});
const MENU: Record<string, MenuCategory> = {
  matcha: category([
    { name: "Matcha Latte", price: "180₺", priceL: "210₺", desc: "Matcha." },
    { name: "Matcha Affogato", price: "240₺", desc: "Dondurmalı." },
  ] as MenuCategory["items"]),
  hot: category([
    { name: "Hot Chocolate", price: "190₺", desc: "Kakaolu." },
    { name: "Salep", price: "-", desc: "Tarçınlı." },
  ] as MenuCategory["items"]),
};
const PRODUCT = {
  name: "Sirena - Espresso Harmanı",
  tag: "",
  price: "320₺",
  priceMinor: 32000,
  desc: "Brezilya ve Etiyopya.",
  cat: "beans",
  img: "",
  slug: "sirena",
  stock: 0,
} as Product;

const input = (over: Partial<LlmsInput> = {}): LlmsInput => ({
  asOf: "1 Ocak 2027",
  phone: "+90 536 429 09 19",
  email: "info@laffogato.net",
  addressLines: ["Postane Mah. 29 Ekim Cad. No: 28", "34940 Tuzla / İstanbul"],
  hours: HOURS,
  menu: MENU,
  products: [PRODUCT],
  faq: [{ q: "Soru?", a: "Yanıt." }],
  karaokeFaq: [{ q: "Kaç kişilik?", a: "En fazla 8 kişi." }],
  // As the route hands them over (llms-response.ts): hours filled in.
  guides: publishedGuides(NEW_YEAR).map((g) => guideWithHours(g, HOURS)),
  legal: [{ slug: "iade-ve-cayma", title: "İptal, İade ve Cayma" }],
  ordering: { pickup: true, table: true, courier: false },
  loyalty: "6 damgada bir ödül.",
  shipping: "Kargo ücreti 120₺.",
  ...over,
});

describe("llms metinleri canlı veriden yazılır", () => {
  it("public/ altında elle tutulan kopya yok", () => {
    expect(existsSync(`${root}public/llms.txt`)).toBe(false);
    expect(existsSync(`${root}public/llms-full.txt`)).toBe(false);
  });

  it("önbellek başlığını route verir: vercel.json ezmez (503 bir gün kalmaz)", () => {
    for (const file of ["vercel.json", "next.config.ts"]) {
      expect(readFileSync(`${root}${file}`, "utf8"), file).not.toContain(
        "/llms",
      );
    }
  });

  it("menü, fiyat, saat ve ürün verilen değerlerdir", () => {
    const full = llmsFull(input());
    expect(full).toContain("**Matcha Latte** (M 180₺ / L 210₺): Matcha.");
    expect(full).toContain("her gün 08:30 - 01:00");
    expect(full).toContain("saatleri: 11:00 - 22:00");
    expect(full).toContain("(320₺, tükendi)");
    // Ürün açıklaması yazılmaz: biri bisküviyi bir şarapla eşliyor.
    expect(full).not.toContain(PRODUCT.desc);
    // Fiyatı okunamayan kalem fiyatsız yazılır, "0₺" ya da "-" ile değil.
    expect(full).toContain("- **Salep**: Tarçınlı.");
    const index = llmsIndex(input());
    expect(index).toContain("Hot Chocolate, Salep");
    expect(index).toContain("https://laffogato.net/menu/matcha");
  });

  it("kapalı kurye ve boş raf yazılmaz", () => {
    expect(llmsIndex(input())).not.toContain("kurye");
    const courier = { pickup: true, table: false, courier: true };
    expect(llmsIndex(input({ ordering: courier }))).toContain("kurye");
    expect(llmsIndex(input())).not.toContain("/magaza/giyim");
  });

  it("günü gelmeyen yazı hiçbirinde yok", () => {
    for (const text of [llmsIndex(input()), llmsFull(input())]) {
      for (const g of ALL_GUIDES) {
        expect(text.includes(`/rehber/${g.slug}`), g.slug).toBe(
          isGuidePublished(g, NEW_YEAR),
        );
      }
      expect(text).not.toMatch(/undefined|\{\{|\[object/);
    }
  });
});

describe("rehber akışı", () => {
  it("yayındakiler, yeniden eskiye, kaçırılmış XML ile", () => {
    const xml = guideFeedXml(newestGuides(AFTER_ALL));
    expect(xml.match(/<item>/g)?.length).toBe(ALL_GUIDES.length);
    expect(xml.indexOf("tuzla-gezilecek-yerler")).toBeLessThan(
      xml.indexOf("salep-tarifi"),
    );
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
    expect(xml).toContain("<pubDate>Mon, 04 Jan 2027 21:00:00 GMT</pubDate>");
    expect(guideFeedXml(newestGuides(NEW_YEAR))).not.toContain("salep");
  });
});

describe("kalemden rehbere bağlantı", () => {
  it("yazılan her slug vardır, her kategori bir rehber gösterir", () => {
    for (const slug of linkedGuideSlugs())
      expect(findGuide(slug), slug).toBeDefined();
    for (const c of MENU_CATEGORY_ROUTES)
      expect(
        menuCategoryGuides(c.menuKey, NEW_YEAR).length +
          Number(c.slug === "hot"),
        c.slug,
      ).toBeGreaterThan(0);
    for (const c of SHOP_CATEGORY_ROUTES)
      expect(
        shelfGuides(c.productCat, NEW_YEAR).length,
        c.slug,
      ).toBeGreaterThan(0);
  });

  it("canlı menünün adlarını tanır, günü gelmeyeni bağlamaz", () => {
    const slug = (name: string, at = AFTER_ALL) =>
      menuItemGuide(name, at)?.slug ?? null;
    expect(slug("Matcha Affogato")).toBe("affogato-nedir");
    expect(slug("White Hot Chocolate")).toBe("sicak-cikolata-tarifi");
    expect(slug("Iced White Chocolate Mocha")).toBe("mocha-nedir");
    expect(slug("Mocha Frappe")).toBe("frappe-nedir");
    expect(slug("Iced Chai Tea Latte")).toBe("chai-tea-latte");
    expect(slug("Limonlu Cheesecake")).toBe("limonlu-cheesecake-tarifi");
    expect(slug("Türk Kahvesi")).toBe("turk-kahvesi-nasil-yapilir");
    expect(slug("Americano", NEW_YEAR)).toBe("espresso-cesitleri");
    expect(slug("Americano")).toBe("americano-nedir");
    expect(slug("Salep", NEW_YEAR)).toBeNull();
    expect(slug("Soda")).toBeNull();
    expect(menuGuideLinks(MENU, NEW_YEAR)).toEqual({
      "Matcha Latte": "matcha-nedir",
      "Matcha Affogato": "affogato-nedir",
    });
    expect(productGuide("Moka - Bialetti", NEW_YEAR)).toBeNull();
    expect(productGuide("Moka - Bialetti", AFTER_ALL)?.slug).toBe(
      "moka-pot-nasil-kullanilir",
    );
  });
});

describe("kategori soruları", () => {
  const facts = { hours: HOURS, pickup: true, tableOrder: true };

  it("menü: kalemler, fiyat aralığı ve saatler canlıdır", () => {
    const route = MENU_CATEGORY_ROUTES.find((c) => c.menuKey === "matcha")!;
    const faq = menuCategoryFaq(route, MENU.matcha, facts);
    expect(faq[0].a).toBe(
      "Menüde şu an 2 kalem var: Matcha Latte ve Matcha Affogato.",
    );
    expect(faq[1].q).toBe("L'Affogato'da matcha içecekleri ne kadar?");
    expect(faq[1].a).toContain("180₺ ile 240₺ arasında, KDV dahil");
    expect(faq.map((f) => f.a).join(" ")).toContain("her gün 08:30 - 01:00");
    const closed = menuCategoryFaq(route, MENU.matcha, {
      ...facts,
      pickup: false,
    });
    expect(closed.some((f) => f.q.includes("Uygulamadan"))).toBe(false);
  });

  it("boş kategori kalem ya da fiyat uydurmaz", () => {
    for (const route of MENU_CATEGORY_ROUTES) {
      const text = menuCategoryFaq(route, category([]), facts)
        .map((f) => `${f.q} ${f.a}`)
        .join(" ");
      expect(text, route.slug).not.toMatch(/₺|kalem var|undefined|NaN/);
    }
  });

  it("mağaza: kargo ayarı ne diyorsa o", () => {
    const beans = SHOP_CATEGORY_ROUTES.find((c) => c.productCat === "beans")!;
    const paid = shopCategoryFaq(beans, [PRODUCT], {
      shippingFlatMinor: 12000,
      shippingFreeThresholdMinor: 75000,
    })
      .map((f) => f.a)
      .join(" ");
    expect(paid).toContain("Kargo ücreti 120₺. 750₺ ve üzeri");
    expect(paid).toContain("Fiyatlar 320₺, KDV dahil");
    const free = shopCategoryFaq(beans, [], {
      shippingFlatMinor: 0,
      shippingFreeThresholdMinor: 75000,
    })
      .map((f) => f.a)
      .join(" ");
    expect(free).toContain("Kargo ücretsizdir.");
    expect(free).not.toMatch(/₺|ürün var/);
  });

  it("sayfanın gösterdiği soruların tamamı, kendi adresiyle JSON-LD'de", () => {
    const ld = faqLd([{ q: "a?", a: "b" }], "/menu/matcha") as {
      "@id": string;
      mainEntity: unknown[];
    };
    expect(ld["@id"]).toBe("https://laffogato.net/menu/matcha#faq");
    expect(ld.mainEntity).toHaveLength(1);
    const block = readFileSync(
      `${root}src/components/laffogato/seo-content.tsx`,
      "utf8",
    );
    expect(block).not.toMatch(/faq\.slice/);
  });

  it("joinTr", () => {
    expect(joinTr([])).toBe("");
    expect(joinTr(["A"])).toBe("A");
    expect(joinTr(["A", "B", "C"])).toBe("A, B ve C");
  });
});

describe("arama sonucu metinleri", () => {
  it("kategori açıklamaları 70-160 karakter, başlıklar en çok 60", () => {
    for (const c of [...MENU_CATEGORY_ROUTES, ...SHOP_CATEGORY_ROUTES]) {
      expect(c.description.length, c.slug).toBeGreaterThanOrEqual(70);
      expect(c.description.length, c.slug).toBeLessThanOrEqual(160);
      expect(c.title.length, c.slug).toBeLessThanOrEqual(60);
    }
  });
});
