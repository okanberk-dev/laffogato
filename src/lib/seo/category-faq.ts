/**
 * The questions under a menu or shop category (operator, 1 Oca 2027: "seo
 * geo aeo olarak gelişmiş yap").
 *
 * Every category page used to close with the home page's own questions, the
 * same block on seventeen addresses, and answered nothing about what the
 * address promised. These are written from the live menu, the live products
 * and the panel's settings, so an answer names what is on the counter today
 * and no figure here can go stale. The same entries feed the page's FAQPage
 * JSON-LD: nothing is published that the page does not show.
 */

import type { MenuCategory, Product } from "@/components/laffogato/data";
import { menuAllergenWords } from "@/lib/menu/allergens";
import type { FaqEntry } from "@/lib/seo/faq";
import type { SiteHoursLines } from "@/lib/seo/hours-text";
import type { MenuCategoryRoute, ShopCategoryRoute } from "@/lib/seo/pages";
import { parsePriceLabel, priceLabel } from "@/lib/utils/format";

import { SITE } from "./site";

/** "A, B ve C". */
export function joinTr(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ve ${items[items.length - 1]}`;
}

/** What the question calls the category's items. */
const MENU_NOUN: Record<string, string> = {
  matcha: "matcha içecekleri",
  espresso: "espresso bazlı kahveler",
  "ice-coffee": "soğuk kahveler",
  cold: "soğuk içecekler",
  hot: "sıcak içecekler",
  frappe: "frappe çeşitleri",
  smoothie: "smoothie çeşitleri",
  frozen: "frozen çeşitleri",
  "ice-tea": "soğuk çaylar",
  dessert: "tatlılar",
  snack: "atıştırmalıklar",
  extras: "ekstralar",
};

/** Categories whose drinks are made with milk the guest can change. */
const MILK_CATEGORIES = new Set(["matcha", "espresso", "ice-coffee"]);

/** [lowest, highest] of the real prices on the list, or null. */
function priceRange(labels: readonly (string | undefined)[]) {
  const values = labels
    .map((l) => (l ? parsePriceLabel(l) : 0))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (values.length === 0) return null;
  return [Math.min(...values), Math.max(...values)] as const;
}

const label = (lira: number) => priceLabel(Math.round(lira * 100));

function rangeText(range: readonly [number, number]): string {
  return range[0] === range[1]
    ? `${label(range[0])}`
    : `${label(range[0])} ile ${label(range[1])} arasında`;
}

export function menuCategoryFaq(
  route: MenuCategoryRoute,
  category: MenuCategory,
  facts: {
    hours: SiteHoursLines;
    /** Mobil → Ayarlar → Kafe siparişi and Gel-al, both on. */
    pickup: boolean;
    /** Mobil → Ayarlar → Masaya sipariş. */
    tableOrder: boolean;
  },
): FaqEntry[] {
  const noun = MENU_NOUN[route.menuKey] ?? route.breadcrumbLabel.toLowerCase();
  const items = category.items;
  const out: FaqEntry[] = [];
  if (items.length > 0) {
    out.push({
      q: `L'Affogato Tuzla'da hangi ${noun} var?`,
      a:
        items.length === 1
          ? `Menüde şu an bir kalem var: ${items[0].name}.`
          : `Menüde şu an ${items.length} kalem var: ${joinTr(items.map((i) => i.name))}.`,
    });
  }
  const range = priceRange(items.flatMap((i) => [i.price, i.priceL]));
  if (range) {
    const sizes = items.some((i) => i.priceL)
      ? " İki boylu içeceklerde kart M ve L fiyatını ayrı yazar."
      : "";
    out.push({
      q: `L'Affogato'da ${noun} ne kadar?`,
      a: `${route.breadcrumbLabel} kategorisinde fiyatlar ${rangeText(range)}, KDV dahil.${sizes} Her kalemin güncel fiyatı bu sayfadaki kartında yazar.`,
    });
  }
  if (MILK_CATEGORIES.has(route.menuKey)) {
    out.push({
      q: "Laktozsuz ya da bitkisel sütle hazırlanıyor mu?",
      a: "Sütlü içecekler laktozsuz sütle fark olmadan, badem sütüyle ek ücretle hazırlanır. Badem sert kabuklu yemiş alerjenidir; alerjin varsa sipariş verirken söyle.",
    });
  }
  if (route.menuKey === "dessert" || route.menuKey === "snack") {
    const known = items.filter((i) => menuAllergenWords(i.allergens)?.length);
    out.push({
      q: "Alerjen bilgisi nerede yazıyor?",
      a: `${
        known.length > 0
          ? "Alerjeni girilen ürünün kartında içerdiği alerjenler yazar; yazmıyorsa siparişten önce personele sor."
          : "Alerjen bilgisi için siparişten önce personele sor."
      } Mutfakta süt, gluten, sert kabuklu yemiş ve soya ile çapraz temas olabilir; çölyak ya da ciddi bir alerjin varsa mutlaka söyle.`,
    });
  }
  out.push({
    q: "Nerede, kaça kadar açıksınız?",
    a: `Tuzla köşkü ${SITE.address.streetAddress}, ${SITE.address.addressLocality} / ${SITE.address.addressRegion} adresinde; saatleri: ${facts.hours.tuzla.replace(/^Her gün/, "her gün")}. Viaport Marina Tuzla'daki L'Affogato Marina'nın saatleri: ${facts.hours.marina.replace(/^Her gün/, "her gün")}.`,
  });
  if (facts.pickup) {
    out.push({
      q: "Uygulamadan önceden sipariş verebilir miyim?",
      a: `Evet. L'Affogato uygulamasından gel-al siparişi verir, Tuzla köşkünden hazır alırsın.${
        facts.tableOrder
          ? " Masadaysan QR kodunu uygulamayla okut: sipariş masana gelir."
          : ""
      }`,
    });
  }
  return out;
}

export function shopCategoryFaq(
  route: ShopCategoryRoute,
  products: readonly Product[],
  facts: { shippingFlatMinor: number; shippingFreeThresholdMinor: number },
): FaqEntry[] {
  const out: FaqEntry[] = [];
  if (products.length > 0) {
    out.push({
      q: `${route.breadcrumbLabel} rafında hangi ürünler var?`,
      a:
        products.length === 1
          ? `Şu an bir ürün var: ${products[0].name}.`
          : `Şu an ${products.length} ürün var: ${joinTr(products.map((p) => p.name))}.`,
    });
    const range = priceRange(
      products.map((p) => (p.priceMinor ? label(p.priceMinor / 100) : p.price)),
    );
    if (range) {
      out.push({
        q: `${route.breadcrumbLabel} rafındaki ürünler ne kadar?`,
        a: `Fiyatlar ${rangeText(range)}, KDV dahil. Güncel fiyat ve stok her ürünün kendi sayfasında.`,
      });
    }
  }
  const flat =
    facts.shippingFlatMinor > 0
      ? `Kargo ücreti ${priceLabel(facts.shippingFlatMinor)}.`
      : "Kargo ücretsizdir.";
  const free =
    facts.shippingFlatMinor > 0 && facts.shippingFreeThresholdMinor > 0
      ? ` ${priceLabel(facts.shippingFreeThresholdMinor)} ve üzeri siparişlerde kargo ücretsizdir.`
      : "";
  out.push({
    q: "Kargo ücreti ne kadar, nereye gönderiliyor?",
    a: `Mağaza siparişleri Türkiye'nin her yerine kargoyla gönderilir. ${flat}${free}`,
  });
  out.push({
    q: "İade edebilir miyim?",
    a: "Teslim aldığın günden itibaren 14 gün içinde gerekçe göstermeden iade edebilirsin. Çabuk bozulabilen gıdalarda, ambalajı açılmış olup sağlık ya da hijyen açısından iadesi uygun olmayan ürünlerde ve isteğine göre hazırlananlarda cayma hakkı yoktur. Ayrıntılar laffogato.net/hukuk/iade-ve-cayma sayfasında.",
  });
  out.push({
    q: "Nasıl ödenir?",
    a: "Online siparişte ödeme yalnızca kartla, tek çekim ve 3D Secure ile alınır. Kapıda ödeme ve havale yoktur.",
  });
  return out;
}
