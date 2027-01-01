import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * tuzla-sevgililer-gunu - tuzla sevgililer günü · tuzla'da romantik mekan ·
 * sevgililer günü nereye gidilir · evde sevgililer günü tatlısı.
 *
 * Promises nothing the köşk has not announced: no special menu, no discount,
 * no table booking (there is none, only the karaoke room takes bookings).
 * 14 February 2027 is a Sunday inside Ramadan (Diyanet: 8 February to
 * 8 March). Hours are tokens (hours-text.ts).
 */
export const TUZLA_SEVGILILER_GUNU_GUIDE: GuideSource = {
  slug: "tuzla-sevgililer-gunu",
  title: "Tuzla'da Sevgililer Günü",
  metaTitle: "Tuzla'da Sevgililer Günü: İki Kişilik Plan Önerileri",
  metaDescription:
    "Tuzla'da Sevgililer Günü için iki kişilik planlar: sahil yürüyüşü, 200 yıllık köşkte affogato, özel karaoke odası, evde tatlı ve kahveseverlere hediye.",
  excerpt:
    "Sahilde yürüyüş, 200 yıllık köşkte paylaşılan bir affogato, iki kişiye kapanan karaoke odası ya da evde birlikte yapılan tiramisu: Tuzla'da 14 Şubat için saat saat planlar ve hediye fikirleri.",
  primaryKeyword: "tuzla sevgililer günü",
  keywords: [
    "tuzla sevgililer günü",
    "sevgililer günü tuzla",
    "tuzla romantik mekan",
    "sevgililer günü nereye gidilir",
    "anadolu yakası sevgililer günü",
    "sevgililer günü kafe",
    "iki kişilik karaoke",
    "sevgililer günü tatlısı",
    "kahve seven sevgiliye hediye",
    "tuzla sahil yürüyüşü",
  ],
  readingMinutes: 5,
  publishedAt: "2027-02-05",
  updatedAt: "2027-02-05",
  sections: [
    {
      heading: "Tuzla'da Sevgililer Günü'nde ne yapılır?",
      paragraphs: [
        "En sade plan en iyisi: gün batımına doğru Tuzla sahilinde yürüyün, sonra Postane Mahallesi'ndeki 200 yıllık Rum köşkünde bir affogatoyu iki kaşıkla paylaşın. Akşamı uzatmak isterseniz köşkün üst katındaki karaoke odası yalnız ikinize ayrılabilir. Kalabalık restoran sırası da, uzun yol da gerekmez.",
        "14 Şubat 2027 pazar gününe ve Ramazan ayına denk geliyor. Oruç tutuyorsanız planı iftardan sonraya kurun. Köşkün saatleri: {{TUZLA_SAAT}}.",
      ],
    },
    {
      heading: "Plan 1: sahil ve köşk",
      ordered: [
        "Gün batımından bir saat önce Tuzla sahilinde buluşun ve kıyı boyunca yürüyün.",
        "Köşke çıkın: Postane Mahallesi, 29 Ekim Caddesi No: 28. Marmaray Tuzla istasyonuna yürüyerek yaklaşık 6 dakika.",
        "Bir L'Affogato söyleyin. Dondurmanın üzerine sıcak espresso dökülür ve beklemez; ikiniz de kaşığı hazır tutun.",
        "Yanına bir San Sebastian ya da tiramisu alıp ortaya koyun.",
        "Hava izin veriyorsa terasta oturun; akşam ışıkları yanınca köşkün en güzel hali budur.",
      ],
      closing: [
        "Köşkte masa rezervasyonu alınmaz, gelen oturur. Kalabalık saatlerden kaçmak istiyorsanız öğleden sonra erken ya da akşamın geç saatlerini seçin.",
      ],
    },
    {
      heading: "Plan 2: iki kişilik karaoke",
      paragraphs: [
        "Karaoke sahnede, yabancıların önünde olmak zorunda değil. Köşkün üst katındaki oda kapısı kapanan özel bir odadır; en fazla 8 kişi alır ama iki kişi için de ayrılır. Birlikte söyleyemediğiniz şarkıları burada söylersiniz, kimse duymaz.",
      ],
      bullets: [
        "Saatler 12:00 ile 24:00 arasında, son başlangıç 23:00.",
        "En az 1, en fazla 4 saat ayrılır. İki kişi için 1 saat çoğu zaman yeter.",
        "Gün ve saat laffogato.net/karaoke sayfasından seçilir, ödeme kartla yapılır. Güncel ücret ve iptal kuralı orada yazar.",
        "14 Şubat akşamı için saatinizi birkaç gün önceden ayırın; oda tektir.",
      ],
    },
    {
      heading: "Plan 3: marinada kahve",
      paragraphs: [
        "Tekneleri izleyerek yürümeyi seviyorsanız Viaport Marina Tuzla'daki şubemize gelin. L'Affogato Marina köşkle aynı menüden servis eder, saatleri: {{MARINA_SAAT}}. Rüzgarlı günlerde kahveyi alıp marinanın iç tarafında yürümek daha rahattır.",
      ],
    },
    {
      heading: "Plan 4: evde, birlikte bir tatlı",
      paragraphs: [
        "Birlikte mutfağa girmek de bir plandır. Üç tatlı, üç farklı zahmet:",
      ],
      table: [
        {
          key: "Affogato",
          value: "2 dakika · iyi bir vanilyalı dondurma ve taze espresso",
        },
        {
          key: "Dondurmalı sıcak cookie",
          value: "45 dakika · hamuru öğleden sonra hazırlayın, akşam pişirin",
        },
        {
          key: "Tiramisu",
          value: "30 dakika hazırlık · bir gece dinlenmeli, 13 Şubat'ta yapın",
        },
      ],
      bullets: [
        "Tatlıyı tek tabakta, iki çatalla servis edin. Masaya bir şey daha eklemek gerekmez.",
        "Kahveyi en son yapın; her şey hazır olduğunda espresso taze olsun.",
      ],
    },
    {
      heading: "Kahve seven birine ne hediye edilir?",
      bullets: [
        "Her sabah kullanacağı bir şey: moka pot. Mağazamızda L'Affogato amblemli bir Bialetti var.",
        "Deneyeceği yeni bir tat: filtre ya da espresso için bir paket çekirdek.",
        "Matcha içiyorsa: bambu çırpıcı ve seremoni sınıfı matcha.",
        "Kahvenin yanına: Bronte fıstıklı cantucci.",
        "Elle yazılmış bir not. Paketin en uzun ömürlü parçası odur.",
      ],
      closing: [
        "Mağaza siparişleri kargoyla gider. Hediyenin 14 Şubat'a yetişmesini istiyorsanız siparişi son güne bırakmayın.",
      ],
    },
  ],
  faq: [
    {
      q: "Sevgililer Günü'nde köşkte yer ayırtabilir miyim?",
      a: "Masa rezervasyonu alınmıyor, gelen oturur. Rezervasyon yalnız üst kattaki özel karaoke odası için yapılır: laffogato.net/karaoke.",
    },
    {
      q: "Karaoke odası iki kişi için ayrılır mı?",
      a: "Evet. Oda en fazla 8 kişiliktir, iki kişi için de ayrılabilir. Ücret kişi başına değil saat başınadır.",
    },
    {
      q: "14 Şubat 2027 hangi güne denk geliyor?",
      a: "Pazar gününe. Ramazan ayı 8 Şubat'ta başladığı için akşam planını iftardan sonraya kurmak isteyenler olacaktır.",
    },
    {
      q: "Köşk akşam kaça kadar açık?",
      a: "Tuzla köşkünün saatleri: {{TUZLA_SAAT}}. Güncel saat laffogato.net/ziyaret sayfasında yazar.",
    },
    {
      q: "Tuzla sahilinden köşke nasıl gidilir?",
      a: "Köşk Postane Mahallesi, 29 Ekim Caddesi No: 28'de. Haritada L'Affogato Tuzla diye aratın; arabayla gelenler için ücretsiz vale var.",
    },
  ],
  related: [
    "tuzla-karaoke",
    "affogato-nedir",
    "tiramisu-tarifi",
    "tuzla-gezilecek-yerler",
  ],
  cta: {
    text: "Özel karaoke odasının boş saatlerini gör ya da köşke nasıl gelineceğine bak.",
    links: [
      { href: "/karaoke", label: "Karaoke odası" },
      { href: "/ziyaret", label: "Ziyaret" },
    ],
  },
  image: unsplashPhoto(
    "tuzla-sevgililer-gunu",
    "Ahşap masada karşılıklı kahve fincanı tutan iki kişinin elleri",
    {
      name: "Jonathan J. Castellon",
      user: "jon_cast2",
      photo: "two-person-holding-ceramic-mugs-with-coffee-be8AmxavYp8",
    },
  ),
};
