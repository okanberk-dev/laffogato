import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * americano-nedir - americano nedir · americano filtre kahve farkı ·
 * americano nasıl yapılır · iced americano · long black.
 *
 * On the menu hot and iced. Quantities agree with the espresso guide.
 */
export const AMERICANO_GUIDE: GuideSource = {
  slug: "americano-nedir",
  title: "Americano nedir?",
  metaTitle: "Americano Nedir? Filtre Kahve ile Farkı ve Tarifi",
  metaDescription:
    "Americano nedir, filtre kahveden farkı ne? Espresso ve su oranı, suyun önce mi sonra mı konduğu, iced americano tarifi, kafein ve kalori bilgisi.",
  excerpt:
    "Espressonun üzerine sıcak su eklenerek uzatılan sade kahve. Filtre kahve ve lungodan farkı, doğru su oranı, long black, buzlu hali ve evde nasıl yapılacağı.",
  primaryKeyword: "americano nedir",
  keywords: [
    "americano",
    "americano nedir",
    "americano nasıl yapılır",
    "americano filtre kahve farkı",
    "iced americano",
    "buzlu americano",
    "long black nedir",
    "americano kaç shot",
    "americano kafein",
    "sütlü americano",
    "americano su oranı",
  ],
  readingMinutes: 5,
  publishedAt: "2027-02-02",
  updatedAt: "2027-02-02",
  sections: [
    {
      heading: "Americano nedir?",
      paragraphs: [
        "Americano, bir ya da iki shot espressonun üzerine sıcak su eklenerek hazırlanan sade kahvedir. 30-60 ml espressoya 90-120 ml su konur; içecek filtre kahve boyuna çıkar ama espressonun tadını taşır. Süt ve şeker içermez, isteyen sonradan ekler.",
        "Adının, İkinci Dünya Savaşı'nda İtalya'daki Amerikan askerlerinin yoğun espressoyu alıştıkları kahveye benzetmek için suyla uzatmasından geldiği anlatılır. Hikayenin ne kadarının gerçek olduğu bilinmez ama adı da tarifi de bu anlatıya uyar.",
      ],
    },
    {
      heading: "Americano ile filtre kahve arasındaki fark nedir?",
      paragraphs: [
        "İkisi de sade, uzun ve sıcak kahvedir; yapılışları ise tersidir. Filtre kahvede su kahvenin içinden yavaşça süzülür. Americanoda önce basınçla espresso çekilir, su sonradan eklenir. Bu yüzden americano daha gövdeli, filtre kahve daha berraktır.",
      ],
      table: [
        {
          key: "Yapılışı",
          value: "Americano: espresso + sıcak su · Filtre: su kahveden süzülür",
        },
        { key: "Süre", value: "Americano: 30 saniye · Filtre: 2,5-6 dakika" },
        { key: "Öğütüm", value: "Americano: ince · Filtre: orta" },
        {
          key: "Tat",
          value:
            "Americano: dolgun, kavruk, kısa bitiş · Filtre: berrak, asidi ve meyvesi belirgin",
        },
        { key: "Üstü", value: "Americano: ince crema · Filtre: köpüksüz" },
        {
          key: "Kafein",
          value:
            "Americano: tek shot 60-80 mg, çift 120-160 mg · Filtre: 240 ml'de 90-100 mg",
        },
      ],
    },
    {
      heading: "Su önce mi konur, espresso mu?",
      paragraphs: [
        "İkisi de olur ve sonuç değişir. Espressonun üzerine su dökerseniz crema dağılır, tat bardağa eşit yayılır; klasik americano budur. Suyu önce koyup espressoyu üstüne çekerseniz crema yüzeyde kalır ve ilk yudum daha yoğun gelir. Avustralya ve Yeni Zelanda'da bu sıraya long black denir ve genellikle daha az suyla yapılır.",
      ],
      table: [
        { key: "Americano", value: "Önce espresso, sonra 90-120 ml su" },
        {
          key: "Long black",
          value: "Önce 80-100 ml su, sonra çift shot espresso",
        },
        {
          key: "Lungo",
          value: "Su eklenmez; aynı kahveden daha uzun çekilir, daha acıdır",
        },
      ],
    },
    {
      heading: "Evde americano nasıl yapılır?",
      ordered: [
        "Bardağı sıcak suyla ısıtıp boşaltın.",
        "Suyu kaynatın ve 1 dakika bekletin. 85-90 °C yeter; kaynar su espressoyu acılaştırır.",
        "Bir ya da iki shot espresso çekin (30-60 ml).",
        "Üzerine 90-120 ml sıcak su dökün. Önce 90 ml ile başlayıp tadına bakın.",
        "Karıştırmadan için ya da bir kez, yavaşça karıştırın.",
      ],
      closing: [
        "Espresso makineniz yoksa moka pot kahvesi aynı işi görür: 60 ml moka kahvesine 90 ml sıcak su. Hazır kahveyle yapılan içecek americano değildir ama aceleniz varsa 2 çay kaşığı hazır kahve ve 150 ml su ona en yakın çözümdür.",
      ],
    },
    {
      heading: "Iced americano: buzlu hali",
      paragraphs: [
        "Bardağı ağzına kadar buzla doldurun, 120 ml soğuk su koyun ve çift shot espressoyu üstüne dökün. Sıra önemlidir: sıcak espresso doğrudan buza dökülürse buzun yarısı erir ve kahve sulanır. Süt olmadığı için yazın en ferahlatıcı kahvelerden biridir.",
        "Cold brew ile karıştırmayın. Iced americano sıcak çekilen espressonun soğutulmuş halidir, asidi ve kavruk tadı belirgindir. Cold brew ise saatlerce soğuk suda demlenir, daha yumuşak ve düşük asitlidir.",
      ],
    },
    {
      heading: "Americanoyu daha iyi yapan küçük şeyler",
      bullets: [
        "Çift shot isteyin: tek shotla büyük bardak sulu kalır.",
        "Suyu azaltın, artırmayın. Kahve hafif gelirse sorun çoğu zaman fazla sudur.",
        "Crema sevmiyorsanız ilk yudumdan önce kaşıkla alın; acılığın bir kısmı oradadır.",
        "Az süt ekleyecekseniz soğuk süt kullanın, içecek hemen içilecek sıcaklığa iner.",
        "Yanına tatlı seçerken yoğun bir şey alın: brownie ya da San Sebastian, sade kahveyle dengelenir.",
      ],
    },
    {
      heading: "Köşkte americano",
      paragraphs: [
        "Menüde Americano da Iced Americano da var. Espresso ve sıcak sudan oluşur, üstünde ince bir crema katmanı bırakılır. Daha güçlü isterseniz ekstra shot ekletebilirsiniz.",
      ],
    },
  ],
  faq: [
    {
      q: "Americano sütlü mü olur?",
      a: "Klasik americano sütsüzdür. Az miktarda süt eklenebilir; süt arttıkça içecek lattenin sulu haline döner.",
    },
    {
      q: "Americano kaç shot espressodur?",
      a: "Bir ya da iki. Büyük bardaklarda iki shot kullanmak tadı korur.",
    },
    {
      q: "Americano mu daha sert, filtre kahve mi?",
      a: "Tat olarak americano daha dolgun ve kavruktur. Kafeinde fark shot sayısına bağlıdır: tek shotlu americanoda 60-80 mg, bir kupa filtre kahvede 90-100 mg kafein vardır.",
    },
    {
      q: "Americanoda kalori var mı?",
      a: "Şekersiz ve sütsüz içildiğinde yok denecek kadar azdır; sade kahve ve sudan oluşur. Kalori süt, şurup ve şekerle gelir.",
    },
    {
      q: "Long black ile americano aynı şey mi?",
      a: "Malzemeleri aynı, sırası farklıdır. Long black'te espresso suyun üstüne çekilir, crema yüzeyde kalır ve genellikle daha az su kullanılır.",
    },
    {
      q: "Iced americano ile cold brew arasındaki fark nedir?",
      a: "Iced americano sıcak espressonun buz ve soğuk suyla soğutulmasıdır. Cold brew 12-24 saat soğuk suda demlenir; daha yumuşak ve düşük asitlidir.",
    },
  ],
  related: [
    "espresso-cesitleri",
    "filtre-kahve-nasil-yapilir",
    "cold-brew-nedir",
    "kahvede-kafein-miktari",
  ],
  cta: {
    text: "Americano ve Iced Americano köşkün menüsünde, ekstra shot seçeneğiyle.",
    links: [
      { href: "/menu/espresso", label: "Sıcak kahveler" },
      { href: "/menu/ice-coffee", label: "Soğuk kahveler" },
    ],
  },
  image: unsplashPhoto(
    "americano-nedir",
    "Ahşap masada, yüzeyinde ince köpük olan bir kupa sade kahve, üstten görünüm",
    {
      name: "Nathan Dumlao",
      user: "nate_dumlao",
      photo: "white-ceramic-mug-filled-with-coffee-nBJHO6wmRWw",
    },
  ),
};
