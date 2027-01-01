import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * mocha-nedir - mocha nedir · mocha nasıl yapılır · white mocha nedir ·
 * mocha latte farkı · iced mocha.
 *
 * Six mochas on the menu (Mocha, White Chocolate Mocha, both iced, Mocha
 * Frappe). Quantities agree with the espresso guide's table.
 */
export const MOCHA_GUIDE: GuideSource = {
  slug: "mocha-nedir",
  title: "Mocha nedir?",
  metaTitle: "Mocha Nedir? White Mocha, Latte Farkı ve Ev Tarifi",
  metaDescription:
    "Mocha nedir, içinde ne var? White mocha ile farkı, latte ve sıcak çikolatadan ayrıldığı yer, evde makinesiz mocha tarifi, buzlu hali ve kafein bilgisi.",
  excerpt:
    "Espresso, çikolata ve sütün aynı bardakta buluştuğu kahve. White mocha, iced mocha ve latte ile farkları, adının Yemen'deki limana uzanan hikayesi ve makinesiz ev tarifi.",
  primaryKeyword: "mocha nedir",
  keywords: [
    "mocha",
    "mocha nedir",
    "mocha nasıl yapılır",
    "mocha kahve",
    "white mocha nedir",
    "white chocolate mocha",
    "iced mocha",
    "mocha latte farkı",
    "mocha içinde ne var",
    "moka kahve ile mocha farkı",
    "çikolatalı kahve",
    "mocha kafein",
  ],
  readingMinutes: 6,
  publishedAt: "2027-01-22",
  updatedAt: "2027-01-22",
  sections: [
    {
      heading: "Mocha nedir, içinde ne var?",
      paragraphs: [
        "Mocha; espresso, çikolata ve buharla ısıtılmış sütün birleştiği sıcak bir kahvedir. Standart bir bardakta 30-60 ml espresso, 15-20 gram çikolata ya da çikolata sosu ve 120-150 ml süt bulunur. Üstü süt köpüğüyle ya da çırpılmış kremayla kapatılır. Kısaca çikolatalı latte demek yanlış olmaz.",
        "Çikolata yalnız tatlandırmaz: kakaonun hafif acılığı espressonun keskinliğini yuvarlar, kakao yağı da içeceğe gövde verir. Kahveyi sert bulup tatlı şurupları fazla bulanların ortada buluştuğu içecek budur.",
      ],
    },
    {
      heading: "Mocha adı nereden geliyor?",
      paragraphs: [
        "Yemen'in Kızıldeniz kıyısındaki Moha limanından. Yüzyıllar boyunca dünyaya giden kahvenin büyük bölümü bu limandan yüklendi ve buradan çıkan çekirdekler Avrupa'da mocha adıyla satıldı. O kahvelerin doğal bir kakao tadı taşıdığı söylenirdi; çikolatalı kahveye bu adın verilmesi de çoğunlukla buna bağlanır.",
        "İtalya'nın Torino kentinde espresso, sıcak çikolata ve kremayı küçük bir cam bardakta katmanlayan bicerin adlı içecek bugünkü mochanın akrabası sayılır. Aynı ailenin başka bir üyesi olan moka pot ise çikolatayla ilgili değildir; ocakta kahve demleyen aracın adıdır.",
      ],
    },
    {
      heading: "Mocha, white mocha, latte ve sıcak çikolata farkı",
      table: [
        {
          key: "Mocha",
          value: "Espresso + bitter çikolata + süt · kakao ve kahve dengede",
        },
        {
          key: "White mocha",
          value:
            "Espresso + beyaz çikolata + süt · daha tatlı, vanilyalı, kakao acılığı yok",
        },
        {
          key: "Latte",
          value: "Espresso + süt · çikolata yok, kahve ve süt tadı",
        },
        {
          key: "Sıcak çikolata",
          value: "Çikolata + süt · espresso yok, kafeini çok daha az",
        },
        {
          key: "Mocha frappe",
          value: "Mochanın buzla çırpılmış, köpüklü ve soğuk hali",
        },
      ],
      closing: [
        "Beyaz çikolatada kakao kitlesi bulunmaz; kakao yağı, süt tozu ve şekerden yapılır. White mochanın kahverengi değil krem renkli, acı değil yumuşak olmasının nedeni budur.",
      ],
    },
    {
      heading: "Evde mocha nasıl yapılır?",
      ordered: [
        "20 gram bitter çikolatayı ince doğrayıp bardağın dibine koyun.",
        "Üzerine 60 ml sıcak espresso ya da koyu moka pot kahvesi dökün. 30 saniye bekleyip pürüzsüz olana kadar karıştırın.",
        "150 ml sütü 60-65 °C'ye kadar ısıtın; elinizi tencereye değdirdiğinizde sıcak ama yakmayan noktadır.",
        "Sütü French press'te ya da el çırpıcısıyla 20-30 saniye köpürtün.",
        "Sütü çikolatalı kahvenin üstüne yavaşça dökün, köpüğü kaşıkla ekleyin.",
        "Üzerine biraz kakao eleyin ve hemen için.",
      ],
      closing: [
        "White mocha için bitter çikolatanın yerine 20 gram beyaz çikolata koyun ve başka şeker eklemeyin. Kakao tozuyla yapacaksanız 1 yemek kaşığı kakaoyu 1 yemek kaşığı şekerle karıştırıp espressoda eritin.",
      ],
    },
    {
      heading: "Iced mocha: buzlu mocha nasıl yapılır?",
      paragraphs: [
        "Sıra aynı, sıcaklık farklıdır. Çikolatayı sıcak espressoda eritin, 2-3 dakika ılınmaya bırakın. Bardağı buzla doldurun, 150 ml soğuk sütü dökün ve çikolatalı kahveyi üstten ekleyin. Çikolatayı soğuk süte atmak işe yaramaz: erimez, dibe çöker.",
      ],
      bullets: [
        "Daha yoğun istiyorsanız sütün üçte birini kremayla değiştirin.",
        "Buz çabuk erimesin diye kahveyi önceden küp kalıbında dondurabilirsiniz.",
        "Blender'da 6-7 buzla çevirirseniz mocha frappe olur.",
      ],
    },
    {
      heading: "Mochada ne kadar kafein var?",
      paragraphs: [
        "İçindeki espresso kadar: tek shot 60-80 mg, çift shot 120-160 mg. Çikolatadan gelen kafein birkaç miligramdır ve toplamı pek değiştirmez. Değerler çekirdeğe ve demlemeye göre oynar; bu bilgi tıbbi tavsiye değildir.",
      ],
    },
    {
      heading: "İyi bir mochanın püf noktaları",
      bullets: [
        "Çikolatayı sütle değil espressoyla eritin; kahvenin ısısı yeter.",
        "Yüzde 55-65 kakaolu çikolata seçin. Daha koyusu kahveyle birlikte fazla acı kalır.",
        "Sütü 70 °C'nin üstüne çıkarmayın; tatlılığı azalır, pişmiş süt tadı gelir.",
        "Önce tadına bakın, sonra şeker ekleyin. Çikolata çoğu zaman yeter.",
        "Kremalı seviyorsanız süt miktarını 30 ml azaltın, yoksa bardak ağırlaşır.",
      ],
    },
    {
      heading: "Köşkte mocha",
      paragraphs: [
        "Menüde sıcak Mocha ve White Chocolate Mocha, bunların buzlu halleri ve Mocha Frappe var. Hangisini seçeceğinizi bilmiyorsanız kural basit: kahve tadı önde olsun istiyorsanız mocha, tatlı ve yumuşak olsun istiyorsanız white mocha.",
      ],
    },
  ],
  faq: [
    {
      q: "Mocha ile latte arasındaki fark nedir?",
      a: "Çikolata. Latte espresso ve sütten oluşur; mochada bunlara 15-20 gram çikolata ya da çikolata sosu eklenir. Mocha bu yüzden daha tatlı ve daha yoğundur.",
    },
    {
      q: "White mocha nedir?",
      a: "Bitter çikolata yerine beyaz çikolatayla yapılan mochadır. Kakao acılığı yoktur; daha tatlı, vanilyalı ve krem rengindedir.",
    },
    {
      q: "Mocha nasıl okunur?",
      a: "Türkçede çoğunlukla moka diye okunur. Moka pot ile karışmasın: o, ocakta kahve yapan aracın adıdır.",
    },
    {
      q: "Mocha şekerli midir?",
      a: "Çikolatadan gelen şekeri vardır. Ev yapımında yüzde 70 kakaolu çikolata seçerek ve şeker eklemeyerek daha az tatlı hale getirebilirsiniz.",
    },
    {
      q: "Espresso makinesi olmadan mocha yapılır mı?",
      a: "Yapılır. Moka pot kahvesi ya da 60 ml suya 2 tatlı kaşığı hazır kahve espressonun yerini tutar.",
    },
    {
      q: "Mocha sıcak çikolata yerine geçer mi?",
      a: "Tadı yakındır ama içinde espresso vardır, yani kafeini belirgin biçimde fazladır. Kafein istemiyorsanız sıcak çikolata ya da salep daha uygundur.",
    },
  ],
  recipe: {
    name: "Ev usulü mocha",
    description:
      "Bitter çikolatayı sıcak espressoda eriterek yapılan tek bardak mocha; makine gerekmez.",
    prepMinutes: 4,
    cookMinutes: 4,
    yield: "1 bardak",
    ingredients: [
      "60 ml sıcak espresso ya da koyu moka pot kahvesi",
      "20 g bitter çikolata (yüzde 55-65 kakao)",
      "150 ml süt",
      "Servis için bir tutam kakao",
    ],
    steps: [
      "Doğranmış çikolatayı bardağa koyun.",
      "Sıcak espressoyu dökün, pürüzsüz olana kadar karıştırın.",
      "Sütü 60-65 °C'ye ısıtıp köpürtün.",
      "Sütü kahvenin üstüne dökün, köpüğü ekleyin.",
      "Kakao eleyip sıcak servis edin.",
    ],
    category: "İçecek",
    cuisine: "İtalyan",
  },
  related: [
    "espresso-cesitleri",
    "sicak-cikolata-tarifi",
    "spanish-latte-nedir",
    "sut-kopugu-nasil-yapilir",
  ],
  cta: {
    text: "Mocha ve White Chocolate Mocha, sıcak ve buzlu, köşkün menüsünde.",
    links: [
      { href: "/menu/espresso", label: "Sıcak kahveler" },
      { href: "/menu/ice-coffee", label: "Soğuk kahveler" },
    ],
  },
  image: unsplashPhoto(
    "mocha-nedir",
    "Kırmızı kenarlı beyaz fincanda, üzerinde yaprak deseni olan çikolatalı kahve",
    {
      name: "Kitera Dent",
      user: "kitera",
      photo: "white-ceramic-cup-with-saucer-on-white-table-gbNuQfm9hTE",
    },
  ),
};
