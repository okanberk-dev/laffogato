/**
 * /llms.txt and /llms-full.txt: the site in plain text, for the assistants
 * and the search engines' language models (robots.ts names them).
 *
 * Until 1 Oca 2027 both were files kept by hand in public/. By then twenty
 * dishes of the live menu were missing from them, a third of the names had
 * changed and they could print neither a price nor an opening hour, since
 * nobody would have corrected one. They are now written per request from
 * what the pages themselves read: the live menu and its prices, the shop,
 * the karaoke room's rules, each branch's hours, the guides that are out and
 * the same questions the pages answer. Only the house's own history and the
 * köşk's fixed facts are text here.
 *
 * Pure: the routes (src/app/llms.txt, src/app/llms-full.txt) read, this
 * writes. Nothing personal and nothing unpublished reaches it. A product is
 * named and priced but not described: one description pairs the biscuits with
 * a wine, and no text of ours carries a drink's name further.
 */

import type { MenuCategory, Product } from "@/components/laffogato/data";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { menuAllergenWords } from "@/lib/menu/allergens";

import { branchAddressLines, MARINA_BRANCH } from "./branches";
import type { FaqEntry } from "./faq";
import type { Guide } from "./guides";
import type { SiteHoursLines } from "./hours-text";
import type { KaraokeFaqEntry } from "./karaoke-faq";
import { MENU_CATEGORY_ROUTES, SHOP_CATEGORY_ROUTES } from "./pages";
import { SITE } from "./site";

export interface LlmsInput {
  /** "1 Ocak 2027": the day these facts were read. */
  asOf: string;
  phone: string;
  email: string;
  addressLines: readonly string[];
  hours: SiteHoursLines;
  menu: Record<string, MenuCategory>;
  products: readonly Product[];
  faq: readonly FaqEntry[];
  karaokeFaq: readonly KaraokeFaqEntry[];
  guides: readonly Guide[];
  legal: readonly { slug: string; title: string }[];
  ordering: { pickup: boolean; table: boolean; courier: boolean };
  /** "6 damgada 1 ücretsiz içecek ...": the panel's own numbers. */
  loyalty: string;
  shipping: string;
}

const url = (path: string) => `${SITE.url}${path}`;
const lower = (line: string) => line.replace(/^Her gün/, "her gün");
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const HEAD = `# ${SITE.name}: Caffè · Gelato · Dolci`;

function categoriesWithItems(menu: Record<string, MenuCategory>) {
  return MENU_CATEGORY_ROUTES.map((route) => ({
    route,
    category: menu[route.menuKey],
  })).filter((c) => c.category?.items.length);
}

/** "180₺", "M 180₺ / L 210₺", or "" when the item has no price to print. */
function itemPrice(item: { price: string; priceL?: string }): string {
  if (!/\d/.test(item.price)) return "";
  return item.priceL && /\d/.test(item.priceL)
    ? `M ${item.price} / L ${item.priceL}`
    : item.price;
}

function ordersLine(o: LlmsInput["ordering"]): string {
  const ways = [
    o.pickup ? "gel-al" : "",
    o.table ? "masadaki QR kodla masaya" : "",
    o.courier ? "kurye" : "",
  ].filter(Boolean);
  return ways.length
    ? `Kafe siparişi L'Affogato uygulamasından verilir: ${ways.join(", ")}. Sitedeki kafe menüsü yalnız göstermek içindir; online mağaza sitededir.`
    : "Kafe siparişi köşkte verilir; online mağaza sitededir.";
}

function locationLines(d: LlmsInput): string[] {
  return [
    `- Tuzla köşkü: ${SITE.address.venue} (${SITE.address.landmark}), ${d.addressLines.join(", ")}, Türkiye`,
    `- Tuzla köşkünün saatleri: ${lower(d.hours.tuzla)}`,
    `- Telefon: ${d.phone} · E-posta: ${d.email}`,
    `- Koordinat: ${SITE.geo.latitude}, ${SITE.geo.longitude}`,
    "- Ulaşım: Marmaray Tuzla 6 dk, E-5 / TEM Tuzla çıkışı 4 dk, Sabiha Gökçen Havalimanı 15 dk; ücretsiz vale",
    `- ${MARINA_BRANCH.name}: ${branchAddressLines(MARINA_BRANCH).join(", ")} · ${MARINA_BRANCH.phone} · saatleri: ${lower(d.hours.marina)}`,
    "- Gel-al siparişi, damga kartı ve rezervasyonlu karaoke odası Tuzla köşkünündür. Masa rezervasyonu alınmaz.",
  ];
}

/** The short index (llmstxt.org): what the house is, then where to read. */
export function llmsIndex(d: LlmsInput): string {
  const menu = categoriesWithItems(d.menu);
  const shelves = SHOP_CATEGORY_ROUTES.filter((c) =>
    d.products.some((p) => p.cat === c.productCat),
  );
  const out = [
    HEAD,
    "",
    `> ${SITE.longDescription} Kasım 2026'da ikinci şube L'Affogato Marina, Viaport Marina Tuzla'da açıldı.`,
    "",
    `Bilgiler ${d.asOf} tarihinde sitenin canlı verisinden okundu. Ayrıntılı metin: ${url("/llms-full.txt")}`,
    "",
    "## Konum, saatler ve iletişim",
    "",
    ...locationLines(d),
    "",
    "## Ana sayfalar",
    "",
    `- [Menü](${url("/menu")}): kafe menüsü, fiyatlar ve alerjenler`,
    `- [Mağaza](${url("/magaza")}): çekirdek kahve, matcha, ekipman ve yenilebilir kup; Türkiye geneline kargo`,
    `- [Karaoke odası](${url("/karaoke")}): Tuzla köşkünün üst katında özel oda, online rezervasyon`,
    `- [Ziyaret](${url("/ziyaret")}): iki şubenin adresi, saatleri, yol tarifi`,
    `- [Kampanyalar](${url("/kampanyalar")}): güncel kampanyalar ve damga kartı`,
    `- [Uygulama](${url("/uygulama")}): L'Affogato mobil uygulaması`,
    `- [Hikayemiz](${url("/hikayemiz")}): 1897 Bologna'dan İstanbul'a`,
    `- [Rehber](${url("/rehber")}): kahve, tarif ve Tuzla yazıları`,
    `- [Franchise](${url("/franchise")}): franchise başvurusu`,
    "",
  ];
  if (menu.length) {
    out.push("## Menü", "");
    for (const { route, category } of menu) {
      out.push(
        `- [${route.breadcrumbLabel}](${url(`/menu/${route.slug}`)}): ${category.items.map((i) => i.name).join(", ")}`,
      );
    }
    out.push("", ordersLine(d.ordering), "");
  }
  if (shelves.length) {
    out.push("## Mağaza", "");
    for (const c of shelves) {
      const names = d.products
        .filter((p) => p.cat === c.productCat)
        .map((p) => p.name);
      out.push(
        `- [${c.breadcrumbLabel}](${url(`/magaza/${c.slug}`)}): ${names.join(", ")}`,
      );
    }
    out.push("", d.shipping, "");
  }
  out.push("## Rehber", "");
  for (const g of d.guides) {
    out.push(
      `- [${g.title}](${url(`/rehber/${g.slug}`)}): ${oneLine(g.excerpt)}`,
    );
  }
  out.push(
    "",
    "## Üyelik ve damga kartı",
    "",
    `- ${d.loyalty}`,
    "- Site ve uygulama tek hesap kullanır: damgalar, kuponlar, adresler ve karaoke rezervasyonları iki yerde aynıdır.",
    "",
    "## Yasal",
    "",
    `- Satıcı: ${LEGAL_ENTITY.legalName} ("${SITE.name}" markasını işleten şirket)`,
    `- [Hukuki belgeler](${url("/hukuk")}): mesafeli satış, iade ve cayma, teslimat, KVKK, çerez politikası`,
    "",
    "## Optional",
    "",
    `- [Site haritası](${url("/sitemap.xml")})`,
    `- [Rehber akışı (RSS)](${url("/rehber/feed.xml")})`,
    "",
  );
  return out.join("\n");
}

/** A guide's own answer: its first paragraph. */
function guideAnswer(g: Guide): string {
  return oneLine(g.sections[0]?.paragraphs?.[0] ?? g.excerpt);
}

/** Everything in one text, in the order a question is likely to come. */
export function llmsFull(d: LlmsInput): string {
  const out = [
    HEAD,
    "",
    SITE.longDescription,
    "",
    `Bu metin ${url("")} sitesinin düz metin özetidir. Menü, fiyat, saat ve kurallar ${d.asOf} tarihinde sitenin canlı verisinden okundu ve değişebilir; kesin olan, ilgili sayfadaki değerdir.`,
    "",
    "## Konum, saatler ve iletişim",
    "",
    ...locationLines(d),
    `- Sosyal medya: ${SITE.social.handle} (Instagram, TikTok, YouTube, X)`,
    "",
    "Köşk: 200 yıllık, restore edilmiş bir Rum köşkü; avlusu yazın açık, yüksek tavanlı salonları kışın kullanılır. Bebek arabasıyla girilir, köpekler avluda karşılanır, Wi-Fi ücretsizdir.",
    "",
    "## Sipariş",
    "",
    `- ${ordersLine(d.ordering)}`,
    `- ${d.shipping}`,
    "- Online ödeme yalnızca kartla, tek çekim ve 3D Secure ile alınır. Köşkte nakit ve kart geçer.",
    `- Damga kartı: ${d.loyalty}`,
    "",
  ];

  const menu = categoriesWithItems(d.menu);
  if (menu.length) {
    out.push(
      "## Menü",
      "",
      "Fiyatlar KDV dahildir. M ve L, içeceğin iki boyudur.",
      "",
    );
    for (const { route, category } of menu) {
      out.push(
        `### ${route.breadcrumbLabel}`,
        "",
        url(`/menu/${route.slug}`),
        "",
      );
      if (category.note) out.push(oneLine(category.note), "");
      for (const item of category.items) {
        const price = itemPrice(item);
        const allergens = menuAllergenWords(item.allergens);
        out.push(
          `- **${item.name}**${price ? ` (${price})` : ""}${item.desc ? `: ${oneLine(item.desc)}` : ""}${
            allergens?.length ? ` Alerjenler: ${allergens.join(", ")}.` : ""
          }`,
        );
      }
      out.push("");
    }
  }

  if (d.products.length) {
    out.push("## Online mağaza", "", "Fiyatlar KDV dahildir.", "");
    for (const c of SHOP_CATEGORY_ROUTES) {
      const shelf = d.products.filter((p) => p.cat === c.productCat);
      if (!shelf.length) continue;
      out.push(`### ${c.breadcrumbLabel}`, "");
      for (const p of shelf) {
        const soldOut =
          p.stock !== undefined && p.stock <= 0 ? ", tükendi" : "";
        const price = /\d/.test(p.price) ? ` (${p.price}${soldOut})` : "";
        const link = p.slug ? ` ${url(`/magaza/urun/${p.slug}`)}` : "";
        out.push(`- **${p.name}**${price}${link}`);
      }
      out.push("");
    }
  }

  out.push("## Karaoke odası", "", url("/karaoke"), "");
  for (const e of d.karaokeFaq) out.push(`**${e.q}** ${oneLine(e.a)}`, "");

  out.push("## Sık sorulan sorular", "");
  for (const e of d.faq) out.push(`**${e.q}** ${oneLine(e.a)}`, "");

  out.push(
    "## Tarihçe",
    "",
    "- 1897: Giancarlo Mancuso, Bologna Via Galliera 21'de ilk L'Affogato barını açar.",
    "- 1994: Yenilebilir waffle kupun kaplaması patentlenir.",
    "- 2008: Sicilya Bronte'deki üç aile çiftliğiyle fıstık için doğrudan tedarik anlaşması.",
    "- 2026: Dördüncü kuşaktan Eda Mancuso ilk yurt dışı şubeyi İstanbul Tuzla'da, 200 yıllık bir Rum köşkünde açar. Kasım ayında L'Affogato Marina açılır.",
    "",
    `Ayrıntı: ${url("/hikayemiz")}`,
    "",
    "## Rehber",
    "",
  );
  for (const g of d.guides) {
    out.push(
      `### ${g.title}`,
      "",
      url(`/rehber/${g.slug}`),
      "",
      guideAnswer(g),
      "",
    );
    for (const f of g.faq) out.push(`**${f.q}** ${oneLine(f.a)}`, "");
  }

  out.push(
    "## Yasal kimlik ve belgeler",
    "",
    `- Ticaret unvanı: ${LEGAL_ENTITY.legalName}`,
    `- Şirket bilgileri (künye): ${url("/hukuk/sirket-bilgileri")}`,
    ...d.legal.map((l) => `- ${l.title}: ${url(`/hukuk/${l.slug}`)}`),
    "",
  );
  return out.join("\n");
}
