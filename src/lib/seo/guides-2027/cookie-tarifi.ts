import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * cookie-tarifi - cookie tarifi · yumuşak cookie · dondurmalı kurabiye ·
 * damla çikolatalı kurabiye · cookie kaç derecede pişer.
 *
 * On the menu as "Cookie Aşkı (Dondurmalı)".
 */
export const COOKIE_GUIDE: GuideSource = {
  slug: "cookie-tarifi",
  title: "Cookie tarifi",
  metaTitle: "Cookie Tarifi: Dışı Çıtır, İçi Yumuşak, Dondurmalı Servis",
  metaDescription:
    "Dışı çıtır, içi yumuşak çikolatalı cookie tarifi gram gram. Kaç derecede, kaç dakika pişer, hamur neden dinlenir? Dondurmalı sıcak cookie servisi.",
  excerpt:
    "Kenarı çıtır, ortası yumuşak Amerikan kurabiyesi: gram gram ölçüler, fırın derecesi ve süresi, hamurun neden dinlendiği, yayılan ya da sert cookie'nin çözümü ve dondurmalı sıcak servis.",
  primaryKeyword: "cookie tarifi",
  keywords: [
    "cookie",
    "cookie tarifi",
    "çikolatalı cookie",
    "yumuşak cookie tarifi",
    "damla çikolatalı kurabiye",
    "amerikan kurabiyesi",
    "cookie kaç derecede pişer",
    "cookie kaç dakika pişer",
    "dondurmalı cookie",
    "sıcak cookie",
    "cookie hamuru dinlendirme",
    "cookie neden yayılır",
  ],
  readingMinutes: 7,
  publishedAt: "2027-01-29",
  updatedAt: "2027-01-29",
  sections: [
    {
      heading: "Cookie nedir, kurabiyeden farkı ne?",
      paragraphs: [
        "Cookie, tereyağı, esmer şeker ve iri çikolata parçalarıyla yapılan, fırında yayılarak pişen yassı Amerikan kurabiyesidir. Klasik un kurabiyesi ağızda dağılır; cookie'nin ise kenarı çıtır, ortası yumuşak ve hafif çiğnenir olur. Farkı yaratan esmer şekerin nemi ve fırından erken alınmasıdır.",
        "Tarif basittir ama sıcaklığa duyarlıdır: tereyağının yumuşaklığı, hamurun soğukluğu ve fırının derecesi sonucu malzemeden daha çok değiştirir.",
      ],
    },
    {
      heading: "Cookie malzemeleri: 12-14 adet için",
      table: [
        { key: "Tereyağı (oda sıcaklığında)", value: "115 g" },
        { key: "Esmer şeker", value: "100 g" },
        { key: "Toz şeker", value: "50 g" },
        { key: "Yumurta (L boy)", value: "1 adet" },
        { key: "Vanilya özütü", value: "1 çay kaşığı" },
        { key: "Un", value: "170 g" },
        { key: "Karbonat", value: "Yarım çay kaşığı" },
        { key: "Tuz", value: "Yarım çay kaşığı" },
        { key: "Bitter çikolata, iri doğranmış", value: "150 g" },
      ],
      closing: [
        "Damla çikolata yerine bıçakla doğranmış tablet çikolata kullanın. Damla çikolata şeklini korusun diye üretilir; doğranmış çikolata ise erir ve hamurun içinde katman katman yayılır.",
      ],
    },
    {
      heading: "Cookie nasıl yapılır? Adım adım",
      ordered: [
        "Yumuşak tereyağını iki şekerle 2 dakika çırpın. Karışım kabarık değil, kremamsı olsun.",
        "Yumurtayı ve vanilyayı ekleyip yalnız birleşene kadar çırpın.",
        "Unu, karbonatı ve tuzu ekleyin. Spatulayla, un izi kaybolana kadar karıştırın ve durun.",
        "Çikolatayı katın. Hamuru kapatıp buzdolabında en az 30 dakika, vaktiniz varsa bir gece dinlendirin.",
        "Fırını 180 °C'ye (fanlı 170 °C) ısıtın, tepsiye yağlı kâğıt serin.",
        "Hamurdan 45-50 gramlık toplar yapın, aralarında 6-7 cm boşluk bırakarak dizin. Bastırmayın.",
        "10-12 dakika pişirin. Kenarlar altın rengi, orta hâlâ solgun ve yumuşak görünürken çıkarın.",
        "Tepside 5 dakika bekletin; ortası bu sürede toparlanır. Sonra tele alın.",
      ],
    },
    {
      heading: "Cookie kaç derecede, kaç dakika pişer?",
      table: [
        { key: "Yumuşak orta", value: "180 °C, 10-11 dakika" },
        { key: "Dengeli", value: "180 °C, 12 dakika" },
        { key: "Baştan sona çıtır", value: "170 °C, 15-16 dakika" },
        { key: "Dondurulmuş hamur", value: "180 °C, 13-14 dakika" },
      ],
      closing: [
        "Fırından çıkan cookie çiğ görünür; bu normaldir. Tepsinin ısısıyla pişmeye devam eder. Fırında sertleşene kadar beklerseniz soğuyunca taş gibi olur.",
      ],
    },
    {
      heading: "Hamur neden dinlendirilir?",
      paragraphs: [
        "Soğuyan tereyağı fırında daha geç erir, cookie daha az yayılır ve kalın kalır. Dinlenen un da sıvıyı çeker; hamur koyulaşır, tadı karamele yaklaşır. 30 dakika ile bir gece arasındaki fark gözle görülür: bekleyen hamurun cookie'si daha koyu renk ve daha dolgun tatta olur.",
        "Hamuru top haline getirip dondurabilirsiniz; buzlukta 2 ay dayanır. Çözdürmeden fırına atmak, akşam canı sıcak cookie çekenler için en pratik yoldur.",
      ],
    },
    {
      heading: "Yayılan, sert ya da kek gibi cookie: nedenleri",
      bullets: [
        "Çok yayıldı: tereyağı erimişti ya da hamur soğumadı. Buzdolabında bekletin.",
        "Hiç yayılmadı: un fazla. Unu bardakla değil teraziyle ölçün.",
        "Sert oldu: fazla pişti. Süreyi 2 dakika kısaltın.",
        "Kek gibi kabardı: kabartma tozu kullanıldı ya da yumurta fazla çırpıldı. Karbonat yeterli.",
        "Alt tarafı yandı: tepsi ince. Altına ikinci bir tepsi koyun.",
      ],
    },
    {
      heading: "Sıcak cookie ve dondurma",
      paragraphs: [
        "Sıcak cookie'nin üstüne bir top dondurma koyduğunuzda affogatonun katı hali ortaya çıkar: sıcak ve soğuk aynı kaşıkta buluşur, dondurma eriyip kurabiyenin içine işler. Cookie'yi fırından çıktıktan 5-6 dakika sonra, tabağa alıp ortasına dondurmayı yerleştirin. Üzerine 30 ml espresso dökerseniz tatlı ile kahve tek tabakta birleşir.",
        "Köşkün menüsündeki Cookie Aşkı tam olarak budur: sıcak cookie üzerine bir top dondurma. İki kişi, iki kaşık yeter.",
      ],
    },
    {
      heading: "Cookie nasıl saklanır?",
      bullets: [
        "Kapalı kapta, oda sıcaklığında 4-5 gün.",
        "Yumuşak kalsın diye kaba bir dilim ekmek koyun; cookie nemi ekmekten alır.",
        "Ertesi gün 150 °C fırında 3-4 dakika ısıtın, çikolatası yeniden erir.",
        "Pişmiş cookie dondurulur ama pişmemiş hamuru dondurmak daha iyi sonuç verir.",
      ],
    },
  ],
  faq: [
    {
      q: "Cookie kaç derecede pişer?",
      a: "180 °C'de (fanlı fırında 170 °C) 10-12 dakika. Kenarlar altın rengi, ortası hâlâ yumuşakken çıkarın.",
    },
    {
      q: "Cookie neden sert olur?",
      a: "Fırında fazla kaldığı için. Cookie fırından yumuşak çıkar ve tepside 5 dakikada toparlanır; sertleşmesini fırında beklemeyin.",
    },
    {
      q: "Esmer şeker olmadan cookie yapılır mı?",
      a: "Yapılır ama daha çıtır ve daha açık renkli olur. Toz şekere 1 yemek kaşığı pekmez karıştırmak esmer şekerin nemine yaklaştırır.",
    },
    {
      q: "Cookie hamuru ne kadar dinlenmeli?",
      a: "En az 30 dakika, en iyisi bir gece. Buzdolabında 3 güne kadar bekleyebilir.",
    },
    {
      q: "Yumurtasız cookie olur mu?",
      a: "Bir yumurtanın yerine 50 ml süt kullanılabilir. Cookie daha az toparlanır, biraz daha yumuşak ve dağılgan olur.",
    },
    {
      q: "Dondurmalı cookie nasıl servis edilir?",
      a: "Fırından çıktıktan 5-6 dakika sonra, hâlâ sıcakken, üstüne bir top vanilyalı dondurmayla. Dondurmayı son anda koyun.",
    },
  ],
  recipe: {
    name: "Çikolatalı cookie",
    description:
      "İri doğranmış bitter çikolatalı, kenarı çıtır ortası yumuşak 12-14 cookie. Hamur en az 30 dakika dinlenir.",
    prepMinutes: 15,
    cookMinutes: 12,
    yield: "12-14 adet",
    ingredients: [
      "115 g oda sıcaklığında tereyağı",
      "100 g esmer şeker",
      "50 g toz şeker",
      "1 adet L boy yumurta",
      "1 çay kaşığı vanilya özütü",
      "170 g un",
      "Yarım çay kaşığı karbonat",
      "Yarım çay kaşığı tuz",
      "150 g iri doğranmış bitter çikolata",
    ],
    steps: [
      "Tereyağını iki şekerle 2 dakika çırpın, yumurta ve vanilyayı ekleyin.",
      "Un, karbonat ve tuzu ekleyip kısa karıştırın, çikolatayı katın.",
      "Hamuru buzdolabında en az 30 dakika dinlendirin.",
      "45-50 gramlık toplar yapıp aralıklı dizin.",
      "180 °C'de 10-12 dakika, kenarları altın rengi olana kadar pişirin.",
      "Tepside 5 dakika bekletip tele alın.",
    ],
    category: "Tatlı",
    cuisine: "Amerikan",
  },
  related: [
    "brownie-tarifi",
    "affogato-nedir",
    "sicak-cikolata-tarifi",
    "cantucci-tarifi",
  ],
  cta: {
    text: "Cookie Aşkı: sıcak cookie, üstünde bir top dondurma. Köşkün tatlı menüsünde.",
    links: [
      { href: "/menu/tatlilar", label: "Tatlılar" },
      { href: "/ziyaret", label: "Yol tarifi" },
    ],
  },
  image: unsplashPhoto(
    "cookie-tarifi",
    "Yağlı kâğıt üzerinde, biri ortasından kırılmış iri çikolatalı cookie'ler",
    {
      name: "Jennifer Pallian",
      user: "foodess",
      photo: "close-up-photo-of-baked-cookies-OfdDiqx8Cz8",
    },
  ),
};
