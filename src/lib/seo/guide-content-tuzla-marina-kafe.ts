import { MARINA_BRANCH } from "./branches";
import type { GuideSource } from "./guide-content";

/**
 * tuzla-marina-kafe - tuzla marina kafe · tuzla marina · viaport marina
 * kafe · l'affogato marina · tuzla sahil kahve.
 *
 * Opened 22 Kas 2026 at the operator's request ("tuzla cafemizin marina
 * şubesi de açıldı onun için de blog yazısı yaz"). Not yet measured in
 * Semrush (docs/SEO.md §3, "doğrulanmadı").
 *
 * Only what the site knows about the branch is said (src/lib/seo/branches.ts
 * MARINA_BRANCH): it opened in November 2026, it is in Viaport Marina Tuzla
 * (Cami Mahallesi, 34940 Tuzla). Its hours, and the köşk's, are tokens
 * filled from the week the köşk's panel keeps (src/lib/seo/hours-text.ts;
 * 4 Ara 2026): a number written here went stale the day the panel changed
 * it. Its unit is not known yet; the text says so and points at /ziyaret,
 * which fills in the day it is entered. Its phone is MARINA_BRANCH.phone
 * (operator, 29 Ara 2026). Its karaoke is not running yet and will not take bookings
 * (operator, 22 Kas 2026). The menu is the köşk's:
 * the branch's till reads it from the site, each branch keeping its own
 * "Tükendi" (CLAUDE.md "Şubeler"). No photograph of the branch exists yet,
 * so the guide has none rather than someone else's picture.
 */
export const TUZLA_MARINA_KAFE_GUIDE: GuideSource = {
  slug: "tuzla-marina-kafe",
  title: "Tuzla Marina'da kahve: L'Affogato Marina",
  metaTitle: "Tuzla Marina Kafe: L'Affogato Marina Şubesi Açıldı",
  metaDescription:
    "L'Affogato Marina, Viaport Marina Tuzla'da açıldı. Adresi, saatleri, menüsü, Tuzla köşkünden farkı ve köşkte kalanlar: karaoke odası ve uygulamadan gel-al siparişi.",
  excerpt:
    "L'Affogato'nun ikinci şubesi Viaport Marina Tuzla'da açıldı. Adresi, saatleri, menüsü, Tuzla köşküyle farkları ve hangi hizmetlerin yalnız köşkte olduğu.",
  primaryKeyword: "tuzla marina kafe",
  keywords: [
    "tuzla marina kafe",
    "tuzla marina",
    "viaport marina kafe",
    "tuzla marina kahve",
    "l'affogato marina",
    "tuzla sahil kafe",
    "tuzla affogato",
    "tuzla kahveci",
  ],
  readingMinutes: 4,
  updatedAt: "2026-12-29",
  sections: [
    {
      heading: "L'Affogato Marina nerede?",
      paragraphs: [
        "L'Affogato'nun ikinci şubesi L'Affogato Marina, Kasım 2026'da Viaport Marina Tuzla'da açıldı: Cami Mahallesi, 34940 Tuzla / İstanbul. Marina, İstanbul'un Anadolu yakasında, Tuzla sahilindedir; Tuzla Marina adıyla da bilinir.",
        `Şubenin telefonu: ${MARINA_BRANCH.phone}. Marina içindeki tam birim henüz yayımlanmadı; girildiği gün laffogato.net/ziyaret sayfasındaki Marina kartında görünür. O zamana kadar haritada "Viaport Marina Tuzla" diye aratabilirsiniz.`,
      ],
    },
    {
      heading: "Saatler",
      paragraphs: [
        "İki şubenin saatleri ayrıdır. L'Affogato Marina'nın saatleri: {{MARINA_SAAT}}. Tuzla köşkünün saatleri: {{TUZLA_SAAT}}. Güncel saatler laffogato.net/ziyaret sayfasında her şubenin kartında yazar.",
      ],
      table: [
        { key: "L'Affogato Marina", value: "{{MARINA_SAAT}}" },
        { key: "Tuzla köşkü", value: "{{TUZLA_SAAT}}" },
      ],
    },
    {
      heading: "Menüde neler var?",
      paragraphs: [
        "Marina, Tuzla köşküyle aynı menüden servis eder: espresso bazlı kahveler, matcha bar, soğuk kahveler, frappe, smoothie, tatlılar ve gelato. Menüdeki her kalemin fiyatı iki şubede aynı kaynaktan gelir.",
        "Bir ürünün o gün tükenmesi şubeye göre değişebilir: köşkte bitmiş bir tatlı Marina'da olabilir ya da tersi. Güncel menü ve fiyatlar laffogato.net/menu sayfasındadır.",
      ],
    },
    {
      heading: "Hangi hizmetler yalnız Tuzla köşkünde?",
      bullets: [
        "Rezervasyonlu karaoke odası: köşkün üst katındadır. Marina'da karaoke henüz aktif değil; başladığında rezervasyonla çalışmayacak.",
        "Uygulamadan gel-al siparişi: uygulamada verilen gel-al siparişleri Tuzla köşkünde hazırlanır.",
        "Online mağaza siparişleri ve kargo: laffogato.net/magaza üzerinden, şubeden bağımsızdır.",
      ],
      paragraphs: [
        "Marina'da kafede oturmak ya da bir şey almak için rezervasyon ya da üyelik gerekmez. Aşağıdakiler ise yalnız Tuzla köşkündedir:",
      ],
    },
    {
      heading: "Köşk mü, Marina mı?",
      paragraphs: [
        "İkisi aynı mutfağın iki adresidir. Seçim çoğu zaman günün planına göre yapılır.",
      ],
      bullets: [
        "Tuzla köşkü: Postane Mahallesi'nde 200 yıllık bir Rum köşkü, bahçe terası, üst katta karaoke odası; saatler: {{TUZLA_SAAT}}. Marmaray Tuzla'ya yürüyerek yaklaşık 6 dakika.",
        "L'Affogato Marina: Viaport Marina Tuzla'da; saatler: {{MARINA_SAAT}}. Marinada yürüyüş ya da tekne gününün devamında kahve ve affogato için.",
      ],
    },
  ],
  faq: [
    {
      q: "L'Affogato Marina nerede?",
      a: "Viaport Marina Tuzla'da: Cami Mahallesi, 34940 Tuzla / İstanbul, Tuzla sahilinde. Marina içindeki tam birim henüz yayımlanmadı; girildiğinde laffogato.net/ziyaret sayfasında görünür.",
    },
    {
      q: "L'Affogato Marina kaçta açılıyor, kaçta kapanıyor?",
      a: "Saatleri: {{MARINA_SAAT}}. Güncel saatler laffogato.net/ziyaret sayfasındaki Marina kartında yazar.",
    },
    {
      q: "Marina şubesinin menüsü Tuzla köşküyle aynı mı?",
      a: "Evet, iki şube aynı menüden servis eder. Bir ürünün o gün tükenmesi şubeye göre değişebilir.",
    },
    {
      q: "Marina'da karaoke var mı?",
      a: "Henüz değil. L'Affogato Marina'da karaoke henüz aktif değil; başladığında rezervasyonla çalışmayacak. Rezervasyonla kullanılan özel karaoke odası Tuzla köşkünün üst katındadır ve laffogato.net/karaoke sayfasından ayrılır.",
    },
    {
      q: "Uygulamadan Marina'ya gel-al sipariş verebilir miyim?",
      a: "Hayır. Uygulamadan verilen gel-al siparişleri Tuzla köşkünde hazırlanır.",
    },
    {
      q: "L'Affogato Marina'nın telefon numarası nedir?",
      a: `${MARINA_BRANCH.phone}. Tuzla köşkünün numarası ayrıdır: +90 536 429 09 19.`,
    },
  ],
  related: ["tuzla-karaoke", "affogato-nedir", "yenilebilir-kahve-fincani"],
};
