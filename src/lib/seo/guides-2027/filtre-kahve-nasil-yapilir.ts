import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * filtre-kahve-nasil-yapilir - filtre kahve nasıl yapılır · filtre kahve su
 * oranı · filtre kahve ölçüsü · v60 · french press.
 *
 * The ratio and the water temperature are the Specialty Coffee Association's
 * (Standard 310: 55 g per litre, 90-96 °C). On the menu as "Filtre Kahve",
 * and in the shop as beans.
 */
export const FILTRE_KAHVE_GUIDE: GuideSource = {
  slug: "filtre-kahve-nasil-yapilir",
  title: "Filtre kahve nasıl yapılır?",
  metaTitle: "Filtre Kahve Nasıl Yapılır? Ölçü Tablosu ve Su Oranı",
  metaDescription:
    "Filtre kahve nasıl yapılır, 1 litre suya kaç gram kahve konur? Ölçü tablosu, su sıcaklığı, V60, makine ve French press adımları, acı kahvenin çözümü.",
  excerpt:
    "Litre başına 55-60 gram kahve, 90-96 °C su, orta öğütüm. Bardak bardak ölçü tablosu, V60, kahve makinesi ve French press için adımlar, ekşi ve acı kahvenin çözümü.",
  primaryKeyword: "filtre kahve nasıl yapılır",
  keywords: [
    "filtre kahve",
    "filtre kahve nasıl yapılır",
    "filtre kahve su oranı",
    "filtre kahve ölçüsü",
    "1 litre suya kaç gram filtre kahve",
    "filtre kahve kaç kaşık",
    "v60 nasıl yapılır",
    "french press nasıl kullanılır",
    "filtre kahve makinesi ölçü",
    "filtre kahve neden acı olur",
    "evde filtre kahve",
  ],
  readingMinutes: 7,
  publishedAt: "2027-01-26",
  updatedAt: "2027-01-26",
  sections: [
    {
      heading: "Filtre kahve nasıl yapılır? Kısa cevap",
      paragraphs: [
        "Her 100 ml su için 5,5-6 gram orta öğütülmüş kahve kullanın, suyu 90-96 °C'ye getirin ve 2,5-4 dakikada demleyin. Bu, 250 ml'lik bir kupa için 15 gram kahve eder. Oranı tutturduğunuzda kâğıt filtre, makine ya da French press fark etmez; kahve dengeli çıkar.",
        "Uluslararası Nitelikli Kahve Derneği'nin (SCA) demleme standardı da aynı noktayı gösterir: bir litre suya 55 gram kahve, 90 ile 96 derece arası su. Evdeki ilk denemeniz için bundan iyi bir başlangıç yok.",
      ],
    },
    {
      heading: "Filtre kahve ölçü tablosu: kaç gram, kaç kaşık?",
      table: [
        {
          key: "250 ml su (1 kupa)",
          value: "15 g · yaklaşık 2,5 yemek kaşığı",
        },
        {
          key: "500 ml su (2 kupa)",
          value: "28-30 g · yaklaşık 5 yemek kaşığı",
        },
        {
          key: "750 ml su (3 kupa)",
          value: "42-45 g · yaklaşık 7-8 yemek kaşığı",
        },
        {
          key: "1 litre su (4 kupa)",
          value: "55-60 g · yaklaşık 10 yemek kaşığı",
        },
      ],
      closing: [
        "Bir silme yemek kaşığı öğütülmüş kahve 5-6 gramdır, ama öğütüm ve kavurma bunu değiştirir. Mutfak terazisi bu işin en ucuz yatırımıdır: aynı kahveyi her gün aynı tatta içmenin tek yolu tartmaktır.",
      ],
    },
    {
      heading: "Kâğıt filtreyle (V60) adım adım",
      ordered: [
        "Suyu kaynatın ve 30-45 saniye bekletin; sıcaklığı 93-95 °C'ye iner.",
        "Kâğıt filtreyi yerleştirip sıcak suyla ıslatın. Kâğıt tadı gider, demlik ısınır. Bu suyu dökün.",
        "15 gram orta öğütülmüş kahveyi koyun, yüzeyini düzleyin.",
        "40-50 ml su dökün ve 30-40 saniye bekleyin. Kahve kabarır, gazı çıkar; buna ön demleme denir.",
        "Suyun kalanını ortadan dışa doğru daireler çizerek, iki ya da üç seferde dökün. Toplam 250 ml.",
        "Son damla 2,5-3,5 dakikada inmeli. Filtreyi kaldırın, karıştırın ve için.",
      ],
    },
    {
      heading: "Kahve makinesiyle daha iyi filtre kahve",
      bullets: [
        "Hazneye taze, soğuk su koyun; bir gün önceden kalan suyu kullanmayın.",
        "Kahveyi tabloya göre tartın. Makinenin kaşığı genellikle az kahve verir.",
        "Kâğıt filtreyi önce sıcak sudan geçirin.",
        "Demlenen kahveyi ısıtıcı plakanın üstünde yarım saatten fazla bırakmayın; acılaşır. Termosa alın.",
        "Makineyi ayda bir kireçten arındırın. Kireçli makine suyu yeterince ısıtamaz.",
      ],
    },
    {
      heading: "French press ile filtre kahve",
      paragraphs: [
        "French press kâğıt kullanmaz; kahvenin yağları fincana geçer ve içim daha dolgun olur. 500 ml suya 30 gram kaba öğütülmüş kahve koyun, suyun tamamını dökün, bir kez karıştırın ve 4 dakika bekleyin. Pistonu yavaşça bastırın ve kahveyi hemen fincanlara alın: içinde bekleyen kahve demlenmeye devam eder.",
      ],
      table: [
        {
          key: "V60, kâğıt filtre",
          value: "Orta öğütüm · 2,5-3,5 dk · berrak, asidi belirgin",
        },
        {
          key: "Kahve makinesi",
          value: "Orta öğütüm · 4-6 dk · dengeli, zahmetsiz",
        },
        { key: "French press", value: "Kaba öğütüm · 4 dk · dolgun, yağlı" },
      ],
    },
    {
      heading: "Filtre kahve neden acı ya da ekşi olur?",
      table: [
        {
          key: "Acı, kuru",
          value:
            "Kahveden fazla madde çözülmüş. Öğütümü kalınlaştırın ya da suyu birkaç derece soğutun.",
        },
        {
          key: "Ekşi, tuzlu",
          value:
            "Yeterince çözülmemiş. Öğütümü inceltin ya da demlemeyi uzatın.",
        },
        {
          key: "Sulu, zayıf",
          value: "Kahve az. Gramı artırın, suyu azaltmayın.",
        },
        {
          key: "Ağır, boğucu",
          value: "Kahve fazla. Litre başına 55 grama inin.",
        },
        {
          key: "Kâğıt tadı",
          value: "Filtre ıslatılmamış. Kahveden önce sıcak su geçirin.",
        },
      ],
      closing: [
        "Her seferinde yalnız bir şeyi değiştirin. Öğütümü, sıcaklığı ve miktarı aynı anda oynatırsanız neyin işe yaradığını bilemezsiniz.",
      ],
    },
    {
      heading: "Su ve çekirdek: sonucun yarısı",
      paragraphs: [
        "Filtre kahvenin yüzde 98'den fazlası sudur. Musluk suyu klor kokuyorsa ya da çok kireçliyse en iyi çekirdek bile düz bir tat verir; içmeyi sevdiğiniz suyla demleyin. Saf su ise tam tersine yetersizdir, kahvenin tadını çekecek mineral bulunmaz.",
        "Filtre için açık ya da orta kavrulmuş çekirdek seçin: meyvemsi, çiçeksi notalar bu yöntemde ortaya çıkar. Mağazamızdaki Notturna filtre lotu böyle bir kahvedir; Kenya'nın Nyeri bölgesinden gelir ve frenk üzümüyle bergamotu hatırlatır.",
      ],
    },
    {
      heading: "Köşkte filtre kahve",
      paragraphs: [
        "Menüdeki Filtre Kahve günün demlemesidir; çekirdeğin nereden geldiğini baristaya sorabilirsiniz. Beğendiğiniz kahveyi evde denemek isterseniz mağazada filtre için ayrılmış çekirdekler var.",
      ],
    },
  ],
  faq: [
    {
      q: "1 litre suya kaç gram filtre kahve konur?",
      a: "55-60 gram. SCA standardı litre başına 55 gramı önerir; daha dolgun sevenler 60 grama çıkar.",
    },
    {
      q: "1 kupa filtre kahve için kaç kaşık kahve gerekir?",
      a: "250 ml'lik bir kupa için yaklaşık 2,5 silme yemek kaşığı, yani 15 gram. Kaşık ölçüsü öğütüme göre değiştiği için terazi daha güvenlidir.",
    },
    {
      q: "Filtre kahve kaç derecede demlenir?",
      a: "90-96 °C arasında. Kaynayan suyu 30-45 saniye bekletmek termometre olmadan bu aralığı tutturur.",
    },
    {
      q: "Filtre kahve ile espresso aynı çekirdekten yapılır mı?",
      a: "Yapılabilir ama öğütümü farklıdır: filtre için orta, espresso için ince. Açık kavrulmuş çekirdek filtrede, orta-koyu kavrulmuş çekirdek espressoda daha iyi sonuç verir.",
    },
    {
      q: "Filtre kahve tekrar ısıtılır mı?",
      a: "Isıtılabilir ama tadı düşer ve acılaşır. Kalan kahveyi ısıtmak yerine buzla içmek daha iyidir.",
    },
    {
      q: "Filtre kahvede kafein ne kadar?",
      a: "240 ml'lik bir kupada yaklaşık 90-100 mg. Kahvenin gramı arttıkça miktar da artar.",
    },
  ],
  related: [
    "moka-pot-nasil-kullanilir",
    "kahvede-kafein-miktari",
    "cold-brew-nedir",
    "americano-nedir",
  ],
  cta: {
    text: "Filtre için kavrulmuş çekirdek mağazada, günün demlemesi köşkte.",
    links: [
      { href: "/magaza/cekirdek", label: "Çekirdek" },
      { href: "/menu/espresso", label: "Kahve menüsü" },
    ],
  },
  sources: [
    {
      label:
        "SCA Standard 310: ev tipi kahve makineleri (oran ve su sıcaklığı)",
      url: "https://sca.coffee/s/SCA_Standard_310-2021.pdf",
    },
  ],
  image: unsplashPhoto(
    "filtre-kahve-nasil-yapilir",
    "İnce ağızlı demlikten beyaz seramik filtreye sıcak su dökülürken",
    {
      name: "Nadia Valko",
      user: "nadiavalko",
      photo:
        "pouring-hot-water-over-coffee-grounds-in-a-pour-over-brewer-F0XGFD9Z1Uk",
    },
  ),
};
