import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * kahvede-kafein-miktari - kahvede ne kadar kafein var · filtre kahve kafein
 * · türk kahvesi kafein · espresso kafein · günlük kafein sınırı.
 *
 * Figures agree with the guides already out (single shot 60-80 mg, filter
 * 90-100 mg per 240 ml, cold brew 100-200 mg, matcha 40-70 mg). The daily
 * amounts are EFSA's published opinion, quoted, never advice (CLAUDE.md rule
 * 21). Turkish coffee is a wide range because measurements disagree
 * (roughly 50 to 112 mg a cup).
 */
export const KAFEIN_GUIDE: GuideSource = {
  slug: "kahvede-kafein-miktari",
  title: "Hangi kahvede ne kadar kafein var?",
  metaTitle: "Kahvede Ne Kadar Kafein Var? Kahve Türlerine Göre Tablo",
  metaDescription:
    "Espresso, filtre kahve, Türk kahvesi, latte, cold brew ve çayda ne kadar kafein var? Porsiyon başına mg tablosu, günlük sınır ve kafeini değiştirenler.",
  excerpt:
    "Tek shot espressoda 60-80 mg, bir kupa filtre kahvede 90-100 mg. Kahve türlerine, çaya ve matchaya göre kafein tablosu, EFSA'nın günlük değerleri ve miktarı gerçekten değiştiren şeyler.",
  primaryKeyword: "kahvede ne kadar kafein var",
  keywords: [
    "kafein",
    "kahvede ne kadar kafein var",
    "espresso kaç mg kafein",
    "filtre kahvede kafein",
    "türk kahvesinde kafein",
    "latte kafein miktarı",
    "cold brew kafein",
    "çayda kafein var mı",
    "matcha kafein",
    "günlük kafein miktarı",
    "en çok kafein hangi kahvede",
    "kafeinsiz kahve",
  ],
  readingMinutes: 6,
  publishedAt: "2027-01-15",
  updatedAt: "2027-01-15",
  sections: [
    {
      heading: "Hangi kahvede en çok kafein var?",
      paragraphs: [
        "Bir porsiyonda en çok kafein büyük boy cold brew ve filtre kahvede, mililitre başına en çok kafein ise espressodadır. Tek shot espresso 60-80 mg kafein taşır ama yalnız 30 ml'dir; 240 ml'lik bir kupa filtre kahve 90-100 mg civarındadır. Sert tat, çok kafein demek değildir.",
        "Aradaki karışıklık buradan doğar: espresso yoğun olduğu için güçlü, filtre kahve yumuşak olduğu için hafif sanılır. Oysa toplam miktarı kahvenin gramı ve fincanın boyu belirler.",
      ],
    },
    {
      heading: "Kahve türlerine göre kafein tablosu",
      paragraphs: [
        "Değerler yaklaşıktır. Çekirdek, öğütüm, doz ve demleme süresi değiştikçe aynı içecekte bile fark oluşur.",
      ],
      table: [
        { key: "Espresso, tek shot (30 ml)", value: "60-80 mg" },
        { key: "Doppio, çift shot (60 ml)", value: "120-160 mg" },
        {
          key: "Latte, cappuccino, flat white, mocha",
          value: "İçindeki shot kadar: tek 60-80 mg, çift 120-160 mg",
        },
        { key: "Americano", value: "İçindeki shot kadar; su kafeini artırmaz" },
        { key: "Filtre kahve (240 ml)", value: "90-100 mg" },
        {
          key: "Türk kahvesi (1 fincan)",
          value:
            "50-110 mg; ölçümler fincana ve kahve miktarına göre çok değişir",
        },
        { key: "Cold brew (buzlu bir bardak)", value: "100-200 mg" },
        { key: "Kafeinsiz kahve (240 ml)", value: "Birkaç mg, sıfır değil" },
      ],
    },
    {
      heading: "Çay, matcha ve çikolatada kafein",
      table: [
        { key: "Siyah çay (240 ml)", value: "45-50 mg" },
        { key: "Matcha (2 g toz)", value: "40-70 mg" },
        { key: "Sıcak çikolata (1 fincan)", value: "Yaklaşık 5-25 mg" },
        { key: "Salep, bitki çayları", value: "Yok (mate ve guarana hariç)" },
      ],
      closing: [
        "İnce belli bir bardak demlik çay yaklaşık 100 ml'dir; yani kupanın yarısından azı. Ama gün boyu içilen sekiz on bardak toplanınca birkaç kahveye eşit olur.",
      ],
    },
    {
      heading: "Günde ne kadar kafein?",
      paragraphs: [
        "Avrupa Gıda Güvenliği Otoritesi (EFSA), sağlıklı yetişkinlerde gün boyuna yayılmış 400 mg'a kadar, tek seferde ise 200 mg'a kadar kafeinin güvenlik açısından endişe doğurmadığını bildirir. Gebelikte bu değer bütün kaynaklardan toplam günde 200 mg'dır.",
        "400 mg kabaca dört kupa filtre kahve ya da üç çift shot espressoya denk gelir. Çay, kola, enerji içeceği ve çikolata da bu toplama girer. Kişiden kişiye duyarlılık çok değişir; bir hastalığınız varsa, ilaç kullanıyorsanız ya da hamileyseniz doğru miktarı hekiminize sorun. Bu yazı bir sağlık tavsiyesi değildir.",
      ],
    },
    {
      heading: "Kafein miktarını ne değiştirir?",
      bullets: [
        "Kahvenin gramı: en büyük etken. Çift shot, tek shotun iki katıdır.",
        "Çekirdeğin türü: robusta, arabicanın yaklaşık iki katı kafein taşır.",
        "Temas süresi: suyla uzun kalan kahveden daha çok kafein geçer; cold brew bu yüzden yüksektir.",
        "Öğütüm: ince öğütülen kahve kafeini daha hızlı verir.",
        "Kavurma: sanıldığı kadar önemli değil. Koyu kavrulmuş kahve daha sert gelir ama kafeini belirgin biçimde fazla değildir.",
        "Süt, su ve buz: kafeini azaltmaz, yalnız seyreltir.",
      ],
    },
    {
      heading: "Kafeini azaltmanın pratik yolları",
      bullets: [
        "Latte ya da cappuccinoyu tek shot isteyin: miktar yarıya iner, içeceğin boyu aynı kalır.",
        "Öğleden sonra büyük kupa yerine cortado seçin.",
        "Akşam için salep ya da bitki çayı düşünün; ikisi de kafeinsizdir.",
        "Evde filtre kahvede ölçüyü artırmak yerine bardağı küçültün. Az kahveyle demlemek tadı bozar.",
        "Kafeinsiz kahve alırken beklentiyi doğru kurun: içinde çok az da olsa kafein kalır.",
      ],
    },
    {
      heading: "Köşkte sipariş verirken",
      paragraphs: [
        "Menümüzdeki içeceklerin çoğunda kaç shot olduğunu baristaya sorabilir, ekstra shot isteyebilir ya da tek shot rica edebilirsiniz. Kahve içmeyenler için salep, sıcak çikolata, limonata ve meyveli frozenlar var. Matcha isteyenler bilmeli: o da kafein içerir.",
      ],
    },
  ],
  faq: [
    {
      q: "Espressoda mı daha çok kafein var, filtre kahvede mi?",
      a: "Mililitre başına espressoda, porsiyon başına filtre kahvede. Tek shot espresso 60-80 mg, 240 ml filtre kahve 90-100 mg kafein taşır.",
    },
    {
      q: "Türk kahvesinde kaç mg kafein var?",
      a: "Bir fincanda yaklaşık 50-110 mg. Aralık geniştir, çünkü fincan boyu ve kullanılan kahve evden eve değişir; yayımlanmış ölçümler de birbirinden farklıdır.",
    },
    {
      q: "Americano, espressodan daha mı hafif?",
      a: "Tadı daha hafiftir, kafeini aynıdır. Americano, espressonun üzerine sıcak su eklenmiş halidir; su kafeini azaltmaz.",
    },
    {
      q: "Günde kaç kahve içilebilir?",
      a: "EFSA sağlıklı yetişkinler için günde toplam 400 mg'a kadar kafeini endişe doğurmayan miktar olarak bildirir. Bu kabaca dört kupa filtre kahvedir. Gebelikte değer 200 mg'dır. Kişisel sınırınız için hekiminize danışın.",
    },
    {
      q: "Koyu kavrulmuş kahvede daha çok mu kafein var?",
      a: "Hayır, fark çok azdır. Koyu kavurma tadı sertleştirir, kafeini artırmaz.",
    },
    {
      q: "Kafeinsiz kahvede hiç kafein yok mu?",
      a: "Az miktarda vardır. Kafeini alınmış bir kupa kahvede genellikle birkaç miligram kalır.",
    },
  ],
  related: [
    "espresso-cesitleri",
    "cold-brew-nedir",
    "matcha-nedir",
    "arabica-robusta-farki",
  ],
  cta: {
    text: "Kahveli ve kahvesiz bütün içecekler menüde; shot sayısını baristaya sorabilirsin.",
    links: [
      { href: "/menu/espresso", label: "Espresso bar" },
      { href: "/menu/hot", label: "Sıcak içecekler" },
    ],
  },
  sources: [
    {
      label: "EFSA: Kafein (günlük ve tek seferlik değerler)",
      url: "https://www.efsa.europa.eu/en/topics/topic/caffeine",
    },
  ],
  image: unsplashPhoto(
    "kahvede-kafein-miktari",
    "Ahşap masada üstten görünen beş farklı kahve: espresso, latte, cappuccino ve sütlü kahveler",
    {
      name: "Cyril Saulnier",
      user: "c_reel",
      photo: "flatlay-photography-of-five-latte-cups-mpSMThAU4OY",
    },
  ),
};
