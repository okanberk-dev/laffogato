import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * arabica-robusta-farki - arabica robusta farkı · arabica nedir · robusta
 * nedir · en iyi kahve çekirdeği · kahve çekirdeği çeşitleri.
 *
 * The shop sells beans by origin and process; the text names those and never
 * claims a species split the packet does not print.
 */
export const ARABICA_ROBUSTA_GUIDE: GuideSource = {
  slug: "arabica-robusta-farki",
  title: "Arabica ile robusta arasındaki fark",
  metaTitle: "Arabica ve Robusta Farkı: Hangi Çekirdek Hangi Kahveye?",
  metaDescription:
    "Arabica ve robusta arasındaki fark nedir? Tat, kafein, rakım, crema ve fiyat karşılaştırma tablosu. Espresso, filtre ve Türk kahvesi için hangisi uygun?",
  excerpt:
    "Arabica daha aromatik ve asidi belirgin, robusta daha sert, daha köpüklü ve yaklaşık iki kat kafeinli. Karşılaştırma tablosu, hangi demlemeye hangisinin uyduğu ve paket etiketini okuma rehberi.",
  primaryKeyword: "arabica robusta farkı",
  keywords: [
    "arabica robusta farkı",
    "arabica nedir",
    "robusta nedir",
    "arabica mı robusta mı",
    "kahve çekirdeği çeşitleri",
    "en iyi kahve çekirdeği",
    "espresso için hangi çekirdek",
    "yüzde 100 arabica ne demek",
    "robusta kafein",
    "kahve harmanı nedir",
    "single origin nedir",
  ],
  readingMinutes: 6,
  publishedAt: "2027-02-16",
  updatedAt: "2027-02-16",
  sections: [
    {
      heading: "Arabica ile robusta arasındaki fark nedir?",
      paragraphs: [
        "Arabica ve robusta, kahve bitkisinin iki ayrı türüdür. Arabica yüksek rakımda yetişir; tadı aromatik, hafif tatlı ve asidi belirgindir. Robusta daha alçakta ve daha dayanıklı yetişir; tadı sert, acı ve gövdelidir, kafeini de arabicanın yaklaşık iki katıdır. Dünyadaki kahvenin neredeyse tamamı bu iki türden gelir.",
        "Biri iyi, diğeri kötü değildir. Filtre kahvede meyve ve çiçek arayan arabicaya, sütlü içecekte kaybolmayan bir espresso isteyen harmanda biraz robustaya gider.",
      ],
    },
    {
      heading: "Arabica ve robusta karşılaştırma tablosu",
      table: [
        {
          key: "Tat",
          value:
            "Arabica: meyve, çiçek, çikolata · Robusta: kavruk, odunsu, acı",
        },
        {
          key: "Kafein (kuru çekirdekte)",
          value: "Arabica: yüzde 1,2-1,5 · Robusta: yüzde 2,2-2,7",
        },
        { key: "Asidite", value: "Arabica: belirgin · Robusta: düşük" },
        {
          key: "Gövde ve crema",
          value: "Arabica: orta, ince crema · Robusta: dolgun, kalın crema",
        },
        {
          key: "Rakım",
          value:
            "Arabica: yaklaşık 600-2.200 m · Robusta: çoğunlukla 900 m altı",
        },
        {
          key: "Çekirdeğin şekli",
          value: "Arabica: oval, kıvrımlı çizgi · Robusta: yuvarlak, düz çizgi",
        },
        {
          key: "Bitki",
          value:
            "Arabica: hastalığa ve sıcağa duyarlı · Robusta: dayanıklı, verimli",
        },
        {
          key: "Fiyat",
          value:
            "Arabica: genellikle daha yüksek · Robusta: genellikle daha düşük",
        },
      ],
      closing: [
        "Oranlar türün genel aralığıdır. Çeşit, bölge ve işleme yöntemi aynı türün içinde bile büyük fark yaratır; iyi işlenmiş bir robusta, özensiz bir arabicadan çok daha iyi olabilir.",
      ],
    },
    {
      heading: "Hangi demlemeye hangi çekirdek?",
      table: [
        {
          key: "Filtre kahve, V60",
          value: "Arabica · açık-orta kavrum, aroması öne çıkar",
        },
        {
          key: "Espresso, sade",
          value: "Arabica ağırlıklı · tatlılık ve asit dengesi",
        },
        {
          key: "Latte, cappuccino",
          value: "Yüzde 10-30 robustalı harman · sütün içinde tadı kalır",
        },
        {
          key: "Türk kahvesi",
          value: "Geleneksel olarak arabica · orta kavrum",
        },
        {
          key: "Moka pot",
          value: "Arabica ağırlıklı harman · orta-koyu kavrum",
        },
        {
          key: "Cold brew",
          value: "Arabica · çikolata ve fındık notalı çekirdekler",
        },
      ],
    },
    {
      heading: "Yüzde 100 arabica yazıyorsa iyi midir?",
      paragraphs: [
        "Tek başına hayır. Bu yazı yalnız türü söyler; çekirdeğin ne zaman kavrulduğunu, nerede yetiştiğini ve nasıl işlendiğini söylemez. Aylarca rafta beklemiş bir yüzde 100 arabica, üç hafta önce kavrulmuş bir harmanın yanında düz kalır.",
      ],
      bullets: [
        "Kavrum tarihi: son kullanma tarihinden daha değerli bilgidir.",
        "Menşe: ülke yetmez, bölge ya da çiftlik yazıyorsa daha iyidir.",
        "İşleme: yıkanmış çekirdek berrak ve asitli, doğal işlenmiş çekirdek tatlı ve meyvemsi olur.",
        "Tat notları: kakao ve fındık yazıyorsa sütlü içeceklere, meyve ve çiçek yazıyorsa filtreye uygundur.",
      ],
    },
    {
      heading: "Harman mı, tek köken mi?",
      paragraphs: [
        "Tek köken (single origin) kahve tek bir ülkeden, bölgeden ya da çiftlikten gelir ve o yerin karakterini taşır. Harman ise farklı çekirdeklerin birbirini tamamlaması için karıştırılmasıdır: biri gövde, diğeri aroma verir. Tek köken keşfetmek için, harman her gün aynı tadı almak içindir.",
        "Mağazamızda ikisinin de örneği var. Sirena espresso harmanı, Brezilya'dan doğal işlenmiş ve Etiyopya'dan yıkanmış çekirdekleri bir araya getirir; kakao, kuru incir ve esmer şeker notaları taşır. Notturna filtre lotu ise Kenya'nın Nyeri bölgesinden tek köken bir kahvedir; frenk üzümü ve bergamotu hatırlatır.",
      ],
    },
    {
      heading: "Robusta neden daha çok konuşuluyor?",
      paragraphs: [
        "Çünkü payı büyüyor. World Coffee Research'ün aktardığına göre robustanın dünya üretimindeki payı 1990'ların başında yaklaşık yüzde 28 iken son yıllarda yüzde 44'e yaklaştı. Sıcağa ve hastalığa dayanması, iklim değiştikçe arabicanın zorlandığı yerlerde üreticiyi ona yöneltiyor.",
        "Özenle toplanıp işlenen nitelikli robustalar da çoğaldı. Birkaç yıl içinde menülerde tek köken robusta görmek şaşırtıcı olmayacak.",
      ],
    },
    {
      heading: "Evde farkı kendiniz deneyin",
      ordered: [
        "Aynı tarihte kavrulmuş, biri yüzde 100 arabica, diğeri robustalı iki küçük paket alın.",
        "İkisini de aynı öğütümde, aynı suyla ve aynı ölçüyle demleyin.",
        "Önce koklayın, sonra ılıkken tadın. Sıcakken fark daha az anlaşılır.",
        "Aynı denemeyi 100 ml sütle tekrarlayın: hangisinin kahve tadı kalıyor, karar sizin.",
      ],
    },
  ],
  faq: [
    {
      q: "Arabica mı daha iyi, robusta mı?",
      a: "İkisi farklı işler içindir. Aroma ve yumuşaklık arıyorsanız arabica, sert tat, kalın crema ve yüksek kafein arıyorsanız robusta ağırlıklı harman uygundur.",
    },
    {
      q: "Robustada ne kadar daha fazla kafein var?",
      a: "Yaklaşık iki kat. Kuru çekirdekte arabica yüzde 1,2-1,5, robusta yüzde 2,2-2,7 kafein taşır.",
    },
    {
      q: "Espresso için hangi çekirdek kullanılır?",
      a: "Çoğunlukla arabica ağırlıklı harman. Sütlü içecekler için yüzde 10-30 robusta eklenen harmanlar kahve tadını belirginleştirir ve cremayı kalınlaştırır.",
    },
    {
      q: "Türk kahvesi arabica mıdır?",
      a: "Geleneksel olarak evet. Çoğunlukla arabica çekirdek kullanılır; paketin üzerinde tür yazıyorsa oradan kontrol edebilirsiniz.",
    },
    {
      q: "Hazır kahve hangi çekirdekten yapılır?",
      a: "Hazır kahvelerin önemli bölümünde verimi ve yoğun tadı nedeniyle robusta kullanılır. Yalnız arabicadan yapılanlar da vardır ve genellikle etikette belirtilir.",
    },
    {
      q: "Arabica ile robusta gözle ayırt edilir mi?",
      a: "Çekirdek halindeyken çoğunlukla evet. Arabica oval ve ortasındaki çizgi kıvrımlıdır; robusta daha yuvarlak, çizgisi düzdür. Öğütüldükten sonra gözle ayırt edilemez.",
    },
  ],
  related: [
    "espresso-cesitleri",
    "kahvede-kafein-miktari",
    "filtre-kahve-nasil-yapilir",
    "kahve-cekirdegi-nasil-saklanir",
  ],
  cta: {
    text: "Espresso harmanı ve filtre için tek köken çekirdek mağazada, kargoyla gelir.",
    links: [
      { href: "/magaza/cekirdek", label: "Çekirdek" },
      { href: "/menu/espresso", label: "Kahve menüsü" },
    ],
  },
  sources: [
    {
      label: "World Coffee Research: The rise of Robusta coffee",
      url: "https://worldcoffeeresearch.org/resources/the-rise-of-robusta-coffee",
    },
  ],
  image: unsplashPhoto(
    "arabica-robusta-farki",
    "Koyu zeminde, ağzı açık çuvalda kavrulmuş kahve çekirdekleri",
    {
      name: "Tina Guina",
      user: "kittinskie",
      photo: "shallow-focus-photography-of-coffee-beans-in-sack-obV_LM0KjxY",
    },
  ),
};
