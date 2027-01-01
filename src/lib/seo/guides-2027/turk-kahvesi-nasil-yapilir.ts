import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * turk-kahvesi-nasil-yapilir - türk kahvesi nasıl yapılır · köpüklü türk
 * kahvesi · türk kahvesi ölçüsü · türk kahvesi kaç dakikada pişer.
 *
 * On the menu ("Bol köpüklü, geleneksel usul"). Nothing about reading the
 * cup: the site does not speak of fortunes (CLAUDE.md "fA'L").
 */
export const TURK_KAHVESI_GUIDE: GuideSource = {
  slug: "turk-kahvesi-nasil-yapilir",
  title: "Türk kahvesi nasıl yapılır?",
  metaTitle: "Türk Kahvesi Nasıl Yapılır? Bol Köpüklü, Ölçülü Tarif",
  metaDescription:
    "Bol köpüklü Türk kahvesi nasıl yapılır? Fincan başına su, kahve ve şeker ölçüsü, kaç dakikada pişer, köpük neden olmaz? Adım adım tarif ve tablo.",
  excerpt:
    "Fincan başına bir fincan soğuk su, 7 gram kahve ve kısık ateş. Köpüğü kaçırmayan sıra, sade, orta ve şekerli ölçüleri, pişirme süresi ve köpüksüz kahvenin nedenleri.",
  primaryKeyword: "türk kahvesi nasıl yapılır",
  keywords: [
    "türk kahvesi",
    "türk kahvesi nasıl yapılır",
    "köpüklü türk kahvesi nasıl yapılır",
    "türk kahvesi ölçüsü",
    "türk kahvesi kaç kaşık",
    "türk kahvesi kaç dakikada pişer",
    "orta şekerli türk kahvesi",
    "türk kahvesi köpüğü neden olmaz",
    "sütlü türk kahvesi",
    "cezvede kahve",
    "türk kahvesi tarifi",
  ],
  readingMinutes: 6,
  publishedAt: "2027-01-19",
  updatedAt: "2027-01-19",
  sections: [
    {
      heading: "Bol köpüklü Türk kahvesinin kısa tarifi",
      paragraphs: [
        "Her fincan için cezveye bir fincan soğuk su ve tepeleme iki çay kaşığı (yaklaşık 7 gram) Türk kahvesi koyun, şekeri de başta ekleyin. Yalnız bu aşamada karıştırın, sonra kısık ateşte 3-4 dakika kendi haline bırakın. Köpük kabarınca kaynamadan alın ve önce köpüğü fincanlara paylaştırın.",
        "Türk kahvesi, suyla birlikte pişen ve telvesiyle servis edilen bir demleme yöntemidir. Türk kahvesi kültürü ve geleneği 2013'te UNESCO'nun İnsanlığın Somut Olmayan Kültürel Mirası listesine alındı.",
      ],
    },
    {
      heading: "Türk kahvesi ölçüsü: fincan başına ne kadar?",
      table: [
        { key: "Su", value: "1 fincan (60-70 ml), soğuk" },
        { key: "Kahve", value: "2 tepeleme çay kaşığı, yaklaşık 7 g" },
        { key: "Sade", value: "Şekersiz" },
        { key: "Az şekerli", value: "Yarım çay kaşığı şeker" },
        { key: "Orta", value: "1 çay kaşığı şeker" },
        { key: "Şekerli", value: "2 çay kaşığı şeker" },
      ],
      closing: [
        "Suyu içeceğiniz fincanla ölçmek en kolay yoldur; fincanlar 50 ile 90 ml arasında değişir. Kahveyi de fincana göre artırıp azaltın. Şeker sonradan eklenmez: karıştırmak köpüğü söndürür ve telveyi kaldırır.",
      ],
    },
    {
      heading: "Türk kahvesi nasıl yapılır? Adım adım",
      ordered: [
        "Fincanla ölçtüğünüz soğuk suyu cezveye koyun. Cezve, kahve için ne çok büyük ne çok küçük olmalı; su yarısını geçsin ama boğazına kadar dolmasın.",
        "Kahveyi ve şekeri ekleyin. Topak kalmayana kadar 15-20 saniye karıştırın. Kaşığın işi burada biter.",
        "Cezveyi en küçük göze, kısık ateşe koyun ve başında bekleyin.",
        "Kenarlardan ortaya doğru koyu bir halka oluşur ve köpük kabarmaya başlar. 3-4 dakika sürer.",
        "Köpük cezvenin ağzına yaklaşınca, fokurdamadan ateşten alın.",
        "Kaşıkla ya da cezveyi eğerek köpüğü fincanlara eşit paylaştırın.",
        "Cezveyi birkaç saniye daha ısıtın, kahveyi fincanın kenarından ince ince doldurun.",
        "1-2 dakika bekletin; telve dibe çöker, içim berraklaşır.",
      ],
    },
    {
      heading: "Türk kahvesi neden köpüksüz olur?",
      paragraphs: [
        "Köpük, kahvenin içindeki gazın ve çok ince tanelerin ısınan suyla yüzeye çıkmasıyla oluşur. Gaz bayat kahvede kaçmıştır, ince taneler de kaba öğütümde yoktur. Yani köpüksüz kahvenin nedeni çoğu zaman cezve değil, paketin kendisidir.",
      ],
      bullets: [
        "Kahve bayat: açıldıktan sonra 3-4 hafta içinde bitirin, kapağı sıkı kapalı tutun.",
        "Su sıcak: kahve hızla ısınır, köpüğün kabarmasına zaman kalmaz. Soğuk suyla başlayın.",
        "Ateş yüksek: kahve taşar, köpük söner.",
        "Pişerken karıştırıldı: oluşan köpük dağılır.",
        "Kaynadı: fokurdayan kahvede köpük geri gelmez.",
        "Cezve çok geniş: köpük ince bir tabakaya yayılır. Ağzı dar cezve köpüğü toplar.",
      ],
    },
    {
      heading: "Köz, kum, elektrikli cezve: hangisi fark eder?",
      table: [
        { key: "Ocak, kısık ateş", value: "3-4 dakika · en kolay kontrol" },
        { key: "Köz ya da kum", value: "6-8 dakika · yavaş ısı, dolgun tat" },
        {
          key: "Elektrikli makine",
          value: "2-3 dakika · taşmadan durur, pratik",
        },
      ],
      closing: [
        "Köz ve kumun sırrı ısının yavaş ve her yandan gelmesidir. Ocakta aynı etkiye yaklaşmak için en küçük gözü, en kısık ateşte kullanın. Acele edilen her kahve hem köpüğünü hem tadını kaybeder.",
      ],
    },
    {
      heading: "Hangi kahve, hangi öğütüm?",
      paragraphs: [
        "Türk kahvesi bir çekirdek türü değil, bir öğütüm ve pişirme biçimidir. Çoğunlukla arabica çekirdek kullanılır, orta ya da orta-koyu kavrulur ve pudra inceliğine kadar öğütülür. Bu incelik espressodan bile belirgin biçimde fazladır; ev tipi espresso değirmenlerinin çoğu buraya inemez.",
        "Çekirdek aldığınızda kahvecinizden Türk kahvesi için öğütmesini isteyin ve küçük paketler alın. Öğütülmüş kahve kokusunu çekirdekten çok daha hızlı kaybeder.",
      ],
    },
    {
      heading: "Türk kahvesi nasıl servis edilir?",
      bullets: [
        "Yanında bir bardak su: önce su içilir, damak temizlenir.",
        "Küçük bir tatlı: lokum, çikolata ya da bir dilim brownie.",
        "Telve içilmez: fincanın dibinde bir parmak kahve bırakın.",
        "Sütlü isteyenler suyun yerine aynı ölçüde süt koyar; ateş daha da kısık olmalı, süt çabuk taşar.",
        "Damla sakızı ya da kakule seviyorsanız kahveyle birlikte, çok az ekleyin.",
      ],
    },
    {
      heading: "Köşkte Türk kahvesi",
      paragraphs: [
        "İtalyan bir bar olmamız Türk kahvesini menüden çıkarmadı. Tuzla'daki köşkte Türk kahvesini bol köpüklü ve geleneksel usulle pişiriyoruz; 200 yıllık bir evin bahçesinde içilen kahvenin tadı başka oluyor.",
      ],
    },
  ],
  faq: [
    {
      q: "Türk kahvesi kaç kaşık konur?",
      a: "Fincan başına iki tepeleme çay kaşığı, yani yaklaşık 7 gram. Suyu aynı fincanla ölçün: bir fincan kahveye bir fincan su.",
    },
    {
      q: "Türk kahvesi kaç dakikada pişer?",
      a: "Ocakta, kısık ateşte 3-4 dakika. Köz ve kumda 6-8 dakikaya çıkar. Daha hızlı pişen kahve köpüğünü tutmaz.",
    },
    {
      q: "Türk kahvesi soğuk suyla mı yapılır?",
      a: "Evet. Soğuk su kahvenin yavaş ısınmasını ve köpüğün kabarmasını sağlar. Oda sıcaklığında su da olur, sıcak su olmaz.",
    },
    {
      q: "Türk kahvesine şeker ne zaman eklenir?",
      a: "Pişirmeden önce, kahve ve suyla birlikte. Sonradan eklenen şeker karıştırmayı gerektirir; bu da köpüğü söndürür.",
    },
    {
      q: "Türk kahvesi ile espresso arasındaki fark nedir?",
      a: "Espresso basınçla, 25-30 saniyede demlenir ve telve filtrede kalır. Türk kahvesi cezvede suyla birlikte pişer ve telve fincanın dibine çöker. Türk kahvesinin öğütümü de daha incedir.",
    },
    {
      q: "Sütlü Türk kahvesi nasıl yapılır?",
      a: "Suyun yerine aynı ölçüde soğuk süt kullanın ve ateşi iyice kısın. Süt daha çabuk kabardığı için cezvenin başından ayrılmayın.",
    },
  ],
  recipe: {
    name: "Bol köpüklü Türk kahvesi",
    description:
      "Soğuk su ve taze kahveyle, kısık ateşte pişen 2 fincan bol köpüklü Türk kahvesi.",
    prepMinutes: 2,
    cookMinutes: 4,
    yield: "2 fincan",
    ingredients: [
      "2 fincan soğuk su (yaklaşık 130 ml)",
      "4 tepeleme çay kaşığı Türk kahvesi (14 g)",
      "Orta şekerli için 2 çay kaşığı toz şeker",
    ],
    steps: [
      "Su, kahve ve şekeri cezveye koyup topak kalmayana kadar karıştırın.",
      "Kısık ateşe alın ve bir daha karıştırmayın.",
      "3-4 dakika sonra köpük kabarınca, kaynamadan ateşten alın.",
      "Köpüğü iki fincana paylaştırın.",
      "Kalan kahveyi birkaç saniye daha ısıtıp fincanların kenarından doldurun.",
      "1-2 dakika bekletip suyla servis edin.",
    ],
    category: "İçecek",
    cuisine: "Türk",
  },
  related: [
    "espresso-cesitleri",
    "kahvede-kafein-miktari",
    "moka-pot-nasil-kullanilir",
    "salep-tarifi",
  ],
  cta: {
    text: "Bol köpüklü Türk kahvesi köşkün menüsünde, bahçede.",
    links: [
      { href: "/menu/espresso", label: "Kahve menüsü" },
      { href: "/ziyaret", label: "Yol tarifi" },
    ],
  },
  sources: [
    {
      label: "UNESCO: Türk kahvesi kültürü ve geleneği (2013)",
      url: "https://ich.unesco.org/en/RL/turkish-coffee-culture-and-tradition-00645",
    },
  ],
  image: unsplashPhoto(
    "turk-kahvesi-nasil-yapilir",
    "Çini desenli tabakta, kumun üstünde duran köpüklü bir fincan Türk kahvesi",
    {
      name: "Ebru Doğan",
      user: "ebrubodyy",
      photo: "a-cup-of-coffee-sitting-on-top-of-a-saucer-dgmaFq0dorU",
    },
  ),
};
