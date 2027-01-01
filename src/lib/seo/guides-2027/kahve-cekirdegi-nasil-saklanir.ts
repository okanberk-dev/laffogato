import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * kahve-cekirdegi-nasil-saklanir - kahve nasıl saklanır · kahve buzdolabında
 * saklanır mı · çekirdek kahve ne kadar dayanır · kahve öğütme dereceleri.
 *
 * The jar in the photograph is clear glass on purpose: the text says why it
 * belongs in a cupboard.
 */
export const KAHVE_SAKLAMA_GUIDE: GuideSource = {
  slug: "kahve-cekirdegi-nasil-saklanir",
  title: "Kahve çekirdeği nasıl saklanır?",
  metaTitle: "Kahve Nasıl Saklanır? Çekirdek Ne Kadar Taze Kalır?",
  metaDescription:
    "Kahve çekirdeği nasıl saklanır, buzdolabına konur mu, kaç hafta taze kalır? Çekirdek ve öğütülmüş kahve süreleri, dondurma yöntemi ve öğütüm tablosu.",
  excerpt:
    "Hava, ışık, ısı ve nemden uzak, oda sıcaklığında kapalı bir kap. Buzdolabı neden yanlış, dondurucu ne zaman doğru, açılan paket kaç hafta dayanır ve hangi demleme için hangi öğütüm.",
  primaryKeyword: "kahve nasıl saklanır",
  keywords: [
    "kahve nasıl saklanır",
    "kahve çekirdeği nasıl saklanır",
    "kahve buzdolabında saklanır mı",
    "çekirdek kahve ne kadar dayanır",
    "öğütülmüş kahve kaç gün taze kalır",
    "kahve dondurulur mu",
    "kahve saklama kabı",
    "bayat kahve nasıl anlaşılır",
    "kahve öğütme dereceleri",
    "türk kahvesi nasıl saklanır",
    "kahve son kullanma tarihi",
  ],
  readingMinutes: 6,
  publishedAt: "2027-02-23",
  updatedAt: "2027-02-23",
  sections: [
    {
      heading: "Kahve çekirdeği nasıl saklanır?",
      paragraphs: [
        "Kahveyi hava almayan, ışık geçirmeyen bir kapta, oda sıcaklığında ve ocaktan uzak bir dolapta saklayın. Çekirdek olarak alın, yalnız içeceğiniz kadarını öğütün ve açılan paketi 2-4 hafta içinde bitirin. Buzdolabı uygun değildir: nem ve yemek kokusu kahveye geçer.",
        "Kahvenin dört düşmanı vardır: hava, ışık, ısı ve nem. Doğru saklama, çekirdeği bu dördünden aynı anda korumaktan ibarettir; pahalı bir kap şart değildir.",
      ],
    },
    {
      heading: "Kahve ne kadar taze kalır?",
      table: [
        {
          key: "Açılmamış paket, çekirdek",
          value: "Kavrumdan sonra 2-3 ay en iyi dönemi",
        },
        { key: "Açılmış paket, çekirdek", value: "2-4 hafta" },
        {
          key: "Öğütülmüş kahve",
          value: "1-2 hafta; aroması ilk saatlerde azalmaya başlar",
        },
        {
          key: "Türk kahvesi (pudra öğütüm)",
          value: "Açıldıktan sonra 3-4 haftayı geçmeyin",
        },
        { key: "Demlenmiş filtre kahve", value: "Termosta 2-3 saat" },
        {
          key: "Cold brew",
          value: "Buzdolabında, kapalı şişede 3-4 gün; konsantre 7-10 gün",
        },
      ],
      closing: [
        "Süreler lezzet içindir. Kuru saklanan kahve bu sürelerin sonunda bozulmaz, yalnız tadı düzleşir. Küf ya da rutubet kokusu varsa ise kullanmayın.",
      ],
    },
    {
      heading: "Kahve buzdolabına konur mu?",
      paragraphs: [
        "Hayır. Buzdolabı nemlidir ve kahve kokuları sünger gibi çeker; birkaç gün sonra fincanda peynir ve soğan hissedersiniz. Paketi her çıkardığınızda soğuk çekirdeğin üzerinde su yoğunlaşır, bu da bayatlamayı hızlandırır.",
      ],
    },
    {
      heading: "Kahve dondurulur mu?",
      paragraphs: [
        "Doğru yapılırsa evet. Bir aydan uzun süre içmeyeceğiniz çekirdeği dondurmak aromasını dolaptan daha iyi korur. Koşul, paketin içinde hava kalmaması ve çözülen kahvenin bir daha dondurulmamasıdır.",
      ],
      ordered: [
        "Çekirdeği haftalık porsiyonlara ayırın: 100-150 gram iyi bir ölçüdür.",
        "Kilitli poşete koyun, havasını bastırarak çıkarın, ikinci bir poşete daha alın.",
        "Üzerine tarih ve çekirdeğin adını yazın.",
        "Kullanacağınız poşeti akşamdan çıkarın ve açmadan oda sıcaklığına getirin. Soğukken açarsanız nemlenir.",
        "3 ay içinde bitirin, çözülen poşeti geri koymayın.",
      ],
    },
    {
      heading: "Hangi kap? Cam kavanoz, teneke, kendi paketi",
      table: [
        {
          key: "Valfli, kilitli kendi paketi",
          value: "Çoğu zaman yeterli · havasını alıp sıkıca kapatın",
        },
        {
          key: "Opak, contalı kap",
          value: "En pratik çözüm · her gün açıp kapatmaya uygun",
        },
        {
          key: "Cam kavanoz",
          value: "Yalnız kapalı dolapta · tezgahta ışık alır",
        },
        {
          key: "Vakumlu kap",
          value: "Havayı azaltır · büyük paketlerde işe yarar",
        },
        {
          key: "Değirmenin haznesi",
          value: "Saklama yeri değil · yalnız o günün çekirdeği",
        },
      ],
      closing: [
        "Kavanozu yarı boş bırakmayın; içindeki hava da bayatlatır. Kahve azaldıkça daha küçük kaba geçin.",
      ],
    },
    {
      heading: "Hangi demleme için hangi öğütüm?",
      table: [
        { key: "Türk kahvesi", value: "Pudra gibi, en ince" },
        { key: "Espresso", value: "İnce · parmakta topaklanır" },
        {
          key: "Moka pot",
          value: "Espressodan bir kademe kalın, ince kum gibi",
        },
        { key: "V60, filtre makinesi", value: "Orta · toz şeker gibi" },
        { key: "French press, cold brew", value: "Kaba · deniz tuzu gibi" },
      ],
      closing: [
        "Öğütmek kahvenin havayla temas eden yüzeyini yüzlerce kat artırır; bu yüzden aroma çekirdekte haftalarca, öğütülmüş kahvede günlerce kalır. Evde değirmeniniz yoksa kahveyi demleme yönteminize göre öğüttürün ve küçük paket alın.",
      ],
    },
    {
      heading: "Kahvenin bayatladığı nasıl anlaşılır?",
      bullets: [
        "Paketi açınca güçlü bir koku gelmiyorsa aroma uçmuştur.",
        "Sıcak su döküldüğünde kahve kabarmıyorsa içindeki gaz kaçmıştır.",
        "Espressoda crema ince ve soluksa ya da hemen dağılıyorsa çekirdek eskidir.",
        "Tadı kartonu ya da eski kuruyemişi hatırlatıyorsa yağları okside olmuştur.",
      ],
      closing: [
        "Bayat kahveyi atmak zorunda değilsiniz. Cold brew'da ve tiramisu, brownie gibi tatlılarda kusurları daha az duyulur.",
      ],
    },
    {
      heading: "Ne kadar kahve almalı?",
      paragraphs: [
        "Günde iki fincan içen bir evde 250 gram çekirdek iki haftaya yakın gider. Bir kiloluk paket, her gün üç dört kişi kahve içiyorsa ya da fazlasını dondurmayı planlıyorsanız mantıklıdır. Mağazamızda küçük paketlerin yanında bir kiloluk çekirdekler de var; büyük paketi açtığınız gün porsiyonlamak en doğrusudur.",
      ],
    },
  ],
  faq: [
    {
      q: "Çekirdek kahve ne kadar dayanır?",
      a: "Açılmamış paket kavrumdan sonra 2-3 ay en iyi dönemindedir. Açıldıktan sonra 2-4 hafta içinde bitirmek gerekir. Daha sonra bozulmaz ama tadı düzleşir.",
    },
    {
      q: "Kahve buzdolabında saklanır mı?",
      a: "Önerilmez. Buzdolabının nemi ve kokusu kahveye geçer. Oda sıcaklığında, kapalı ve karanlık bir dolap daha iyidir.",
    },
    {
      q: "Kahve dondurucuda saklanır mı?",
      a: "Evet, küçük porsiyonlar halinde ve havası alınmış poşette. Poşeti açmadan oda sıcaklığına getirin ve çözülen kahveyi yeniden dondurmayın.",
    },
    {
      q: "Öğütülmüş kahve kaç gün taze kalır?",
      a: "Kapalı kapta 1-2 hafta. En belirgin aroma kaybı ilk saatlerde olur, bu yüzden mümkünse her demlemeden önce öğütün.",
    },
    {
      q: "Son kullanma tarihi geçen kahve içilir mi?",
      a: "Paketteki tavsiye edilen tüketim tarihi lezzet için verilir. Kuru saklanmış, küf ve rutubet kokusu olmayan kahvenin tadı zayıflamıştır. Küf ya da yabancı koku varsa kullanmayın.",
    },
    {
      q: "Kavrulmuş kahve hemen içilir mi?",
      a: "Birkaç gün beklemesi daha iyidir. Taze kavrulmuş çekirdek gaz çıkarır; filtre için 4-5 gün, espresso için 7-10 gün dinlendirmek dengeli sonuç verir.",
    },
  ],
  related: [
    "arabica-robusta-farki",
    "filtre-kahve-nasil-yapilir",
    "espresso-cesitleri",
    "cold-brew-nedir",
  ],
  cta: {
    text: "Espresso, filtre ve cold brew için çekirdek mağazada.",
    links: [
      { href: "/magaza/cekirdek", label: "Çekirdek" },
      { href: "/magaza/ekipman", label: "Ekipman" },
    ],
  },
  image: unsplashPhoto(
    "kahve-cekirdegi-nasil-saklanir",
    "Ahşap zeminde, kilitli kapağı açık cam kavanozda kahve çekirdekleri",
    {
      name: "Ben Maffin",
      user: "benm72417",
      photo: "a-jar-of-beans--e2aHGC9JFk",
    },
  ),
};
