import type { GuideSource } from "../guide-content";

/**
 * tuzla-gezilecek-yerler - tuzla gezilecek yerler · tuzla'da ne yapılır ·
 * tuzla sahil · tuzla müze · istanbul anadolu yakası günübirlik.
 *
 * Every place outside L'Affogato comes from a dated source (listed below);
 * their hours and fees are never printed, the reader is sent to the venue.
 * The photograph is our own facade: no stock picture stands in for Tuzla.
 */
export const TUZLA_GEZI_GUIDE: GuideSource = {
  slug: "tuzla-gezilecek-yerler",
  title: "Tuzla'da gezilecek yerler",
  metaTitle: "Tuzla Gezilecek Yerler: Sahil, Müze, Marina ve Göl",
  metaDescription:
    "Tuzla'da gezilecek yerler: Mercan Sahili ve antik mendirek, Mübadele Müzesi, Viaport Marina, ViaSea Akvaryum, Kamil Abduş Gölü ve yarım günlük rota.",
  excerpt:
    "Antik mendirekli Mercan Sahili, Tuzla Kent ve Mübadele Müzesi, Viaport Marina, kuş gözlenen Kamil Abduş Gölü ve 200 yıllık Rum köşkü: yürüyerek gezilen bir yarım gün ve çocuklu bir tam gün rotası.",
  primaryKeyword: "tuzla gezilecek yerler",
  keywords: [
    "tuzla gezilecek yerler",
    "tuzla'da ne yapılır",
    "tuzla sahil",
    "tuzla mercan sahili",
    "tuzla antik mendirek",
    "tuzla mübadele müzesi",
    "viaport marina tuzla",
    "viasea akvaryum",
    "kamil abduş gölü",
    "tuzla yeşil kıyı parkı",
    "tuzla kahvaltı sonrası gezi",
    "anadolu yakası günübirlik gezi",
  ],
  readingMinutes: 7,
  publishedAt: "2027-02-26",
  updatedAt: "2027-02-26",
  sections: [
    {
      heading: "Tuzla'da gezilecek yerler: kısa liste",
      paragraphs: [
        "Tuzla'da ilk gezilecek yerler Mercan Sahili ve antik mendirek, Tuzla Kent ve Mübadele Müzesi, Yeşil Kıyı Parkı, Viaport Marina ile ViaSea Akvaryum ve kuş gözlemi için Kamil Abduş Gölü'dür. Sahil, müze ve eski Rum evlerinin bulunduğu Postane Mahallesi yürüyerek yarım günde gezilir; marina ve göl için bir yarım gün daha ayırın.",
        "İlçenin güzelliği ölçeğindedir. İstanbul'un Anadolu yakasının ucunda, hâlâ bir balıkçı kasabası temposunda yürünen bir merkez bulursunuz.",
      ],
      table: [
        {
          key: "Mercan Sahili, antik mendirek",
          value: "Yürüyüş, deniz · 1 saat",
        },
        { key: "Kent ve Mübadele Müzesi", value: "Tarih · 45 dakika" },
        { key: "Yeşil Kıyı Parkı", value: "Bisiklet, çocuk parkı · 1 saat" },
        { key: "Viaport Marina, ViaSea", value: "Çocuklu aileler · yarım gün" },
        {
          key: "Kamil Abduş Gölü",
          value: "Kuş gözlemi, sakin yürüyüş · 1-2 saat",
        },
        {
          key: "Postane Mahallesi, 200 yıllık köşk",
          value: "Kahve molası · 1 saat",
        },
      ],
    },
    {
      heading: "Mercan Sahili ve 2 bin yıllık mendirek",
      paragraphs: [
        "Postane Mahallesi'ndeki Mercan Sahili'nde, yaklaşık 2 bin yıllık bir mendireğin kalıntıları denizin içinde durur. Bölge 2026 yazında düzenlendi: araç trafiğinden arındırıldı, banklar ve yeşil alan eklendi, yakınına ücretsiz otopark yapıldı. Gün batımına doğru gidin; kıyı en güzel o saatte olur.",
      ],
    },
    {
      heading: "Tuzla Kent ve Mübadele Müzesi",
      paragraphs: [
        "Tuzla'nın hikayesi 1923'teki nüfus mübadelesiyle değişti: Rum nüfus gitti, Yunanistan'dan gelen mübadiller yerleşti. Halkın Perili Köşk dediği binanın yerinde açılan müze bu hikayeyi anlatır. Yüz yıllık bir gelinlik, denizcilik ve tersane eşyaları, Atatürk'ün Tuzla'da kahve içtiği masa ve fincanlar sergilenenler arasındadır.",
        "Gitmeden önce açık olduğu gün ve saatleri Tuzla Belediyesi'nin sayfasından kontrol edin.",
      ],
    },
    {
      heading: "Yeşil Kıyı Parkı: bisiklet ve çocuk parkı",
      paragraphs: [
        "Yaklaşık 29 bin metrekarelik Yeşil Kıyı Parkı da Postane Mahallesi'nde, deniz kenarındadır. 2026'da yenilendi: 1.600 metrelik bisiklet yolu, yenilenen çocuk oyun alanları ve spor istasyonları var, akşamları da aydınlatılıyor. Çocuklarla gelenlerin molayı uzun tutabileceği yer burası.",
      ],
    },
    {
      heading: "Viaport Marina ve ViaSea Akvaryum",
      paragraphs: [
        "Viaport Marina Tuzla, teknelerin arasında yürüyebileceğiniz, alışveriş ve yemek seçeneklerinin bir arada bulunduğu açık bir alandır. İçindeki ViaSea Akvaryum, su altı tüneli ve farklı iklim bölümleriyle çocuklu aileler için kapalı bir seçenektir. Bilet ve saat bilgisi değişebildiği için gitmeden önce akvaryumun kendi sayfasına bakın.",
        "Marinada kahve molası vermek isterseniz ikinci şubemiz L'Affogato Marina MAD Parfüm'ün yanındadır. Saatleri: {{MARINA_SAAT}}.",
      ],
    },
    {
      heading: "Kamil Abduş Gölü: şehirde kuş gözlemi",
      paragraphs: [
        "Denizle bağlantılı bir kıyı gölü olan Kamil Abduş Gölü 2001'de tamamen kurudu, sonra su döngüsü yeniden kurularak hayata döndürüldü. Bugün küçük karabatak, saz delicesi ve ördek türleri görülüyor. En verimli dönemler ilkbahar ve sonbahar göçü ile kış aylarıdır.",
      ],
      bullets: [
        "Arazi düz ve açıktır; yürüyerek ya da bisikletle gezilir.",
        "Gözlem kulübesi yoktur, dürbününüzü yanınıza alın.",
        "Sabahın erken saatlerini seçin, rüzgara karşı bir kat fazla giyinin.",
        "Kuşlara yaklaşmayın, köpeğinizi tasmada tutun.",
      ],
    },
    {
      heading: "Postane Mahallesi ve 200 yıllık Rum köşkü",
      paragraphs: [
        "Eski Tuzla'nın sokakları Postane Mahallesi'ndedir. 29 Ekim Caddesi No: 28'deki, restore edilmiş 200 yıllık Rum köşkü bugün L'Affogato'dur: giriş katında espresso bar, bahçe, üst katta özel karaoke odası. Sahil yürüyüşünün sonunda bir affogato ya da Türk kahvesi için doğru yerdesiniz.",
        "Köşkün saatleri: {{TUZLA_SAAT}}. Arabayla gelenler için ücretsiz vale var.",
      ],
    },
    {
      heading: "Yarım gün ve tam gün rota",
      ordered: [
        "Marmaray ile Tuzla istasyonuna gelin. Köşke yürüyerek yaklaşık 6 dakika.",
        "Köşkte kahveyle başlayın, mahallenin eski evlerinin arasından yürüyün.",
        "Kent ve Mübadele Müzesi'ni gezin.",
        "Mercan Sahili'ne inin, mendireği görün, kıyı boyunca yürüyün.",
        "Tam gününüz varsa öğleden sonrayı Viaport Marina'ya, kuş seviyorsanız Kamil Abduş Gölü'ne ayırın.",
        "Akşamı köşkün karaoke odasında bitirmek isterseniz saatinizi önceden ayırın.",
      ],
      closing: [
        "Yarım gün için ilk dört adım yeter. Hafta sonu öğleden sonraları sahil kalabalık olabilir; sakin bir gezi için sabahı ya da hafta içini seçin.",
      ],
    },
  ],
  faq: [
    {
      q: "Tuzla'da gezilecek en güzel yer neresi?",
      a: "İlk kez geliyorsanız Mercan Sahili ve antik mendirek. Yürüyüş mesafesinde Kent ve Mübadele Müzesi, Yeşil Kıyı Parkı ve 200 yıllık Rum köşkü de var.",
    },
    {
      q: "Tuzla'ya toplu taşımayla nasıl gidilir?",
      a: "Marmaray ile Tuzla istasyonunda inin. İstasyondan köşke yürüyerek yaklaşık 6 dakika sürer; sahil ve müze de aynı mahallenin çevresindedir.",
    },
    {
      q: "Tuzla'da çocukla nereye gidilir?",
      a: "Yeşil Kıyı Parkı'na: oyun alanları ve bisiklet yolu herkese açıktır. Kapalı bir yer arıyorsanız Viaport Marina'daki ViaSea Akvaryum; saat ve bilet için kendi sayfasına bakın.",
    },
    {
      q: "Tuzla gezisi kaç saat sürer?",
      a: "Sahil, müze ve Postane Mahallesi için 3-4 saat yeterlidir. Marina ya da gölü eklerseniz tam gün ayırın.",
    },
    {
      q: "Tuzla'da yağmurlu havada ne yapılır?",
      a: "Mübadele Müzesi, ViaSea Akvaryum ve köşkün yüksek tavanlı iç salonları kapalı alandır. Köşkün üst katındaki özel karaoke odası da saatlik olarak ayrılabilir.",
    },
  ],
  related: [
    "tuzla-marina-kafe",
    "tuzla-karaoke",
    "tuzla-sevgililer-gunu",
    "affogato-nedir",
  ],
  cta: {
    text: "Gezinin kahve molası: köşkün adresi, saatleri ve yol tarifi.",
    links: [
      { href: "/ziyaret", label: "Ziyaret" },
      { href: "/karaoke", label: "Karaoke odası" },
    ],
  },
  sources: [
    {
      label: "Haber Kenti: Tuzla'daki antik mendirek halkın hizmetinde (2026)",
      url: "https://www.haberkenti.com/tuzladaki-antik-mendirek-2-bin-yil-sonra-halkin-hizmetinde",
    },
    {
      label: "DHA: Tuzla'daki tarihi Perili Köşk müze oldu (2023)",
      url: "https://www.dha.com.tr/kultur-sanat/tuzladaki-tarihi-perili-kosk-muze-oldu-2336158",
    },
    {
      label: "Gazete Birlik: Yeşil Kıyı Parkı yenilendi (2026)",
      url: "https://www.gazetebirlik.com/yasam/tuzlada-geceyi-gunduze-ceviren-donusum-yesil-kiyi-parki-artik-daha-guvenli/998251",
    },
    {
      label: "Birdingplaces: Kamil Abduş Gölü",
      url: "https://birdingplaces.eu/birdingplaces/turkey/kamil-abdus-lake",
    },
  ],
  image: {
    src: "/rehber/tuzla-gezilecek-yerler.webp",
    alt: "Tuzla Postane Mahallesi'nde, L'Affogato'nun bulunduğu 200 yıllık ahşap Rum köşkünün cephesi",
    width: 1200,
    height: 800,
  },
};
