import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * sut-kopugu-nasil-yapilir - süt köpüğü nasıl yapılır · evde süt köpürtme ·
 * latte art nasıl yapılır · hangi süt daha iyi köpürür.
 *
 * House milks are Normal, Laktozsuz and Badem (no oat in the menu since
 * 5 Kas 2026), so the "köşkte" block names only those.
 */
export const SUT_KOPUGU_GUIDE: GuideSource = {
  slug: "sut-kopugu-nasil-yapilir",
  title: "Süt köpüğü nasıl yapılır?",
  metaTitle: "Süt Köpüğü Nasıl Yapılır? Evde Makineyle ve Makinesiz",
  metaDescription:
    "Evde süt köpüğü nasıl yapılır? Buhar çubuğu, French press, kavanoz ve el çırpıcısıyla 4 yöntem, doğru sıcaklık, hangi süt köpürür ve latte art'a giriş.",
  excerpt:
    "Soğuk süt, 60-65 derece ve doğru miktarda hava. Buhar çubuğu, French press, kavanoz ve el çırpıcısıyla süt köpürtme, latte ve cappuccino köpüğünün farkı, hangi sütün daha iyi köpürdüğü ve ilk latte art denemesi.",
  primaryKeyword: "süt köpüğü nasıl yapılır",
  keywords: [
    "süt köpüğü",
    "süt köpüğü nasıl yapılır",
    "evde süt köpürtme",
    "makinesiz süt köpüğü",
    "french press ile süt köpürtme",
    "latte art nasıl yapılır",
    "süt kaç derecede köpürür",
    "hangi süt daha iyi köpürür",
    "laktozsuz süt köpürür mü",
    "badem sütü köpürtme",
    "mikro köpük nedir",
  ],
  readingMinutes: 6,
  publishedAt: "2027-02-19",
  updatedAt: "2027-02-19",
  sections: [
    {
      heading: "Süt köpüğü nasıl yapılır? Kısa cevap",
      paragraphs: [
        "Buzdolabından çıkan soğuk sütü 60-65 °C'ye ısıtırken ilk saniyelerde içine hava katın, sonra döndürerek kabarcıkları küçültün. Espresso makinesi yoksa sütü ısıtıp French press'in pistonunu 20-30 saniye hızlıca indirip kaldırın. Parlak, akışkan ve baloncuğu görünmeyen köpük doğru köpüktür.",
        "Köpüğü tutan, sütteki proteindir: ısındıkça hava kabarcıklarının etrafını sarar. Yağ ise kıvam ve tat verir. Sütü 70 °C'nin üzerine çıkardığınızda bu yapı bozulur, köpük söner ve pişmiş süt tadı gelir.",
      ],
    },
    {
      heading: "Dört yöntem, hangisi size uygun?",
      table: [
        {
          key: "Buhar çubuğu",
          value: "30-40 saniye · en ince köpük, latte art yapılır",
        },
        { key: "French press", value: "1 dakika · makinesiz en iyi sonuç" },
        {
          key: "El çırpıcısı (pilli)",
          value: "30 saniye · cappuccino için yeter, köpüğü iri",
        },
        {
          key: "Kavanoz ve mikrodalga",
          value: "2 dakika · araç gerekmez, köpüğü kaba",
        },
      ],
    },
    {
      heading: "Buhar çubuğuyla süt köpürtme",
      ordered: [
        "Çelik sürahinin yarısına kadar soğuk süt koyun. Köpürürken hacmi artacak, yer bırakın.",
        "Buharı 2 saniye boşa açın, çubuktaki su çıksın.",
        "Çubuğun ucunu yüzeyin hemen altına daldırın ve buharı tam açın. Kâğıt yırtılır gibi hafif bir ses duymalısınız.",
        "Latte için 2-3 saniye, cappuccino için 5-6 saniye hava alın.",
        "Çubuğu biraz daha derine indirip sürahiyi eğin; süt girdap gibi dönsün.",
        "Sürahi elinizi yakmaya başladığında, 60-65 °C civarında buharı kapatın.",
        "Çubuğu hemen silin. Sürahiyi tezgaha bir iki kez vurun ve süt boya gibi parlayana kadar çevirin.",
      ],
    },
    {
      heading: "Makinesiz süt köpüğü: French press ve kavanoz",
      bullets: [
        "French press: sütü 60-65 °C'ye ısıtın, demliğin üçte birine kadar doldurun. Pistonu 20-30 saniye hızlıca indirip kaldırın, 30 saniye bekletip dökün.",
        "Kavanoz: soğuk sütü kapaklı kavanozun yarısına koyup 30-40 saniye çalkalayın. Kapağını açıp mikrodalgada 30-40 saniye ısıtın; köpük sabitlenir.",
        "El çırpıcısı: ısıtılmış sütün yüzeyine yakın tutup 15 saniye hava katın, sonra dibe indirip 15 saniye daha çevirin.",
      ],
      closing: [
        "Kavanozu asla kapağı kapalı ısıtmayın. Sıcak sütü de kapalı kavanozda çalkalamayın; basınç kapağı açar.",
      ],
    },
    {
      heading: "Hangi süt daha iyi köpürür?",
      table: [
        {
          key: "Tam yağlı süt",
          value: "Kolay köpürür · dolgun, tatlı, parlak",
        },
        {
          key: "Yarım yağlı süt",
          value: "Çok köpürür · hafif, daha kuru köpük",
        },
        {
          key: "Laktozsuz süt",
          value: "Normal süt gibi köpürür · biraz daha tatlı gelir",
        },
        {
          key: "Yulaf sütü (barista)",
          value: "Bitkiseller içinde en kararlısı · nötr tat",
        },
        {
          key: "Badem sütü",
          value: "Az köpürür · 55-60 °C'yi geçmeyin, kesilebilir",
        },
      ],
      closing: [
        "Her durumda süt soğuk ve taze olmalı. Soğuk süt daha geç ısınır, bu da size köpüğü inceltmek için zaman kazandırır. Bir kez ısıtılmış süt ikinci kez iyi köpürmez.",
      ],
    },
    {
      heading: "Latte, cappuccino ve flat white köpüğü farkı",
      table: [
        {
          key: "Flat white",
          value: "Yaklaşık 0,5 cm · neredeyse akan, kadifemsi",
        },
        { key: "Latte", value: "Yaklaşık 1 cm · ince, akışkan" },
        { key: "Cappuccino", value: "1,5-2 cm · kalın, kaşıkla alınan" },
        { key: "Macchiato", value: "Bir kaşık köpük · espressonun üzerinde" },
      ],
      closing: [
        "Fark sütün çeşidinde değil, başta ne kadar hava aldığındadır. Aynı sürahiyle yalnız o ilk saniyeleri uzatıp kısaltarak hepsini yapabilirsiniz.",
      ],
    },
    {
      heading: "İlk latte art: kalp",
      ordered: [
        "Geniş ağızlı bir fincana espressoyu alın, fincanı hafifçe eğin.",
        "Sütü 8-10 cm yukarıdan, ince bir akışla ortaya dökün. Fincanın yarısına kadar böyle gidin.",
        "Sürahinin ağzını yüzeye iyice yaklaştırın ve akışı artırın; beyaz bir daire belirir.",
        "Fincan dolarken sürahiyi kaldırın ve ince bir akışla dairenin ortasından karşıya geçin. Kalp oluşur.",
      ],
      closing: [
        "İlk on deneme bulut olur, bu normaldir. Desen çıkmıyorsa köpük ya fazla kalındır ya da bekletilmiştir; köpürttükten sonra 10-15 saniye içinde dökün.",
      ],
    },
    {
      heading: "Köşkte süt seçenekleri",
      paragraphs: [
        "Sütlü kahvelerimizi normal, laktozsuz ya da badem sütüyle hazırlıyoruz. Köpüğü az seviyorsanız flat white, bol seviyorsanız cappuccino isteyin. Badem sütü, badem alerjisi olanlar için uygun değildir.",
      ],
    },
  ],
  faq: [
    {
      q: "Süt kaç derecede köpürür?",
      a: "En iyi sonuç 60-65 °C'de alınır. Köpük daha soğukta da oluşur, 70 °C'nin üzerinde ise sönmeye başlar ve sütün tadı değişir.",
    },
    {
      q: "Evde makinesiz süt köpüğü nasıl yapılır?",
      a: "Sütü 60-65 °C'ye ısıtıp French press'te pistonu 20-30 saniye hızlıca indirip kaldırın. Kavanozda çalkalayıp mikrodalgada ısıtmak ikinci yoldur.",
    },
    {
      q: "Süt neden köpürmez?",
      a: "Süt sıcak başladıysa, daha önce ısıtıldıysa ya da tazeliğini yitirdiyse köpürmez. Çubuğun ucunun fazla derinde olması da hava girmesini engeller.",
    },
    {
      q: "Laktozsuz süt köpürür mü?",
      a: "Evet, normal süt gibi köpürür. Laktozu parçalandığı için tadı biraz daha tatlıdır.",
    },
    {
      q: "Latte art için hangi süt kullanılır?",
      a: "Tam yağlı, soğuk ve taze süt. Bitkisel süt kullanacaksanız paketinde barista yazan yulaf sütünü deneyin.",
    },
    {
      q: "Köpürtülmüş süt tekrar köpürtülür mü?",
      a: "İyi sonuç vermez. Isınan proteinin yapısı değişmiştir; her fincan için taze soğuk süt kullanın.",
    },
  ],
  related: [
    "espresso-cesitleri",
    "mocha-nedir",
    "spanish-latte-nedir",
    "moka-pot-nasil-kullanilir",
  ],
  cta: {
    text: "Latte, flat white ve cappuccino; normal, laktozsuz ya da badem sütüyle.",
    links: [
      { href: "/menu/espresso", label: "Kahve menüsü" },
      { href: "/ziyaret", label: "Yol tarifi" },
    ],
  },
  image: unsplashPhoto(
    "sut-kopugu-nasil-yapilir",
    "Espresso makinesinin buhar çubuğuyla çelik sürahide süt köpürten barista",
    {
      name: "Romario Roges",
      user: "romariorogesfotografia",
      photo: "a-person-is-filling-a-cup-with-milk-HiZ1NSNuZt8",
    },
  ),
};
