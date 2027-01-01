import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * cantucci-tarifi - biscotti tarifi · cantucci · bademli italyan kurabiyesi
 * · biscotti nedir · iki kez pişen kurabiye.
 *
 * We sell a Bronte pistachio cantucci (Mağaza › Kiler). The text pairs it
 * with coffee only: no alcohol is named (tests/alkol).
 */
export const CANTUCCI_GUIDE: GuideSource = {
  slug: "cantucci-tarifi",
  title: "Cantucci (biscotti) tarifi",
  metaTitle: "Biscotti Tarifi: İki Kez Pişen Bademli Cantucci",
  metaDescription:
    "Biscotti ya da cantucci: iki kez pişen çıtır İtalyan kurabiyesi. Bademli tarif gram gram, fırın dereceleri, nasıl dilimlenir, kaç hafta dayanır?",
  excerpt:
    "Toskana'nın iki kez pişen bademli kurabiyesi. Yağsız hamur, iki fırın derecesi, dağılmadan dilimleme, fıstıklı ve çikolatalı çeşitler ve haftalarca çıtır kalan saklama.",
  primaryKeyword: "biscotti tarifi",
  keywords: [
    "biscotti",
    "biscotti tarifi",
    "cantucci",
    "cantucci tarifi",
    "cantuccini",
    "bademli italyan kurabiyesi",
    "biscotti nedir",
    "iki kez pişen kurabiye",
    "kahve yanı kurabiye",
    "fıstıklı biscotti",
    "biscotti nasıl saklanır",
  ],
  readingMinutes: 6,
  publishedAt: "2027-02-12",
  updatedAt: "2027-02-12",
  sections: [
    {
      heading: "Cantucci nedir, biscotti ile aynı şey mi?",
      paragraphs: [
        "Cantucci, İtalya'nın Toskana bölgesinden gelen, iki kez pişirilen bademli sert kurabiyedir. Hamur önce somun halinde pişer, sonra dilimlenip yeniden fırına girer; çıtırlığı bu ikinci pişirmeden gelir. Türkiye'de daha çok biscotti adıyla bilinir. Biscotti İtalyancada iki kez pişmiş demektir ve bugün bütün kurabiyelerin genel adıdır.",
        "Yani her cantucci bir biscottidir, ama İtalya'da biscotti deyince akla yalnız cantucci gelmez. Adı Prato kentiyle anılır; 19. yüzyıldan beri orada pişirilir ve bütün bademle yapılır.",
      ],
    },
    {
      heading: "Malzemeler: yaklaşık 30 adet",
      table: [
        { key: "Un", value: "250 g" },
        { key: "Toz şeker", value: "150 g" },
        { key: "Yumurta (L boy)", value: "2 adet" },
        { key: "Kabartma tozu", value: "1 çay kaşığı (4 g)" },
        { key: "Çiğ badem, kabuklu", value: "120 g" },
        { key: "Portakal kabuğu rendesi", value: "1 portakal" },
        { key: "Tuz", value: "Bir tutam" },
        { key: "Üzeri için yumurta sarısı", value: "1 adet" },
      ],
      closing: [
        "Listede yağ yok ve bu bir unutkanlık değil. Yağsız hamur ikinci pişirmede kupkuru kalır; kurabiyenin haftalarca dayanmasının nedeni de budur. Yağ eklerseniz daha yumuşak ama daha kısa ömürlü bir kurabiye elde edersiniz.",
      ],
    },
    {
      heading: "Biscotti nasıl yapılır? Adım adım",
      ordered: [
        "Fırını 180 °C'ye ısıtın, tepsiye yağlı kâğıt serin.",
        "Yumurtaları şekerle 1-2 dakika çırpın; köpürtmeniz gerekmez.",
        "Un, kabartma tozu, tuz ve portakal kabuğunu ekleyip yoğurun. Hamur yapışkandır, un eklemeyin.",
        "Bademleri bütün halde katın.",
        "Ellerinizi ıslatıp hamuru iki somuna bölün: her biri 25 cm uzunluğunda, 5 cm eninde, yassı.",
        "Üzerlerine yumurta sarısı sürün ve 20-25 dakika, altın rengi olana kadar pişirin.",
        "Fırını 150 °C'ye indirin. Somunları 10 dakika dinlendirin.",
        "Tırtıklı bıçakla, çapraz, 1,5 cm kalınlığında dilimleyin.",
        "Dilimleri yan yatırın, 10 dakika pişirin, çevirip 8-10 dakika daha pişirin.",
        "Tel üstünde tamamen soğutun. Çıtırlığını soğudukça kazanır.",
      ],
    },
    {
      heading: "Dilimlerken neden dağılır?",
      bullets: [
        "Somun çok sıcak: 10 dakika beklemeden kesmeyin.",
        "Somun tamamen soğumuş: bu kez sertleşir ve kırılır. Ilıkken kesin.",
        "Bıçak düz: ekmek bıçağı gibi tırtıklı bir bıçak kullanın ve bastırmadan testere gibi çekin.",
        "Bademler çok iri: kabuklu çiğ badem bıçakla kolay kesilir; kavrulmuş badem ufalanır.",
        "İlk pişirme kısa: içi çiğ kalan somun bıçağa yapışır.",
      ],
    },
    {
      heading: "Fıstıklı, çikolatalı, fındıklı: çeşitler",
      table: [
        {
          key: "Antep fıstıklı",
          value: "120 g çiğ fıstık · portakal yerine limon kabuğu",
        },
        {
          key: "Çikolatalı",
          value: "80 g badem, 60 g bitter çikolata parçası",
        },
        { key: "Kakaolu", value: "30 g unu çıkarın, 30 g kakao ekleyin" },
        { key: "Fındıklı", value: "120 g fındık, yarım çay kaşığı tarçın" },
      ],
      closing: [
        "Çikolata kullandığınızda ikinci pişirmede dereceyi 140'a düşürün, çikolata yanmasın.",
      ],
    },
    {
      heading: "Cantucci nasıl yenir?",
      paragraphs: [
        "Olduğu gibi ısırmak diş ister; cantucci batırılmak için yapılır. Espressoya ya da filtre kahveye 2-3 saniye batırın: dışı yumuşar, içi çıtır kalır, badem kahveyi emer. Daha uzun tutarsanız fincanın dibine düşer.",
        "Affogatonun yanına da yakışır. Ufalanmış iki cantucciyi dondurmanın üzerine serpin, sonra espressoyu dökün; yumuşak tatlının eksik kalan çıtırtısını verir.",
      ],
    },
    {
      heading: "Biscotti nasıl saklanır?",
      bullets: [
        "Tamamen soğuduktan sonra hava almayan kavanoza koyun; 3-4 hafta çıtır kalır.",
        "Nem alıp yumuşadıysa 150 °C fırında 5 dakika ısıtın.",
        "Başka kurabiyelerle aynı kaba koymayın; yumuşak kurabiyenin nemi cantucciye geçer.",
        "Hediye için cam kavanoz ve kurdele yeter; uzun dayandığı için önceden hazırlanabilir.",
      ],
      closing: [
        "Fırına girecek vaktiniz yoksa mağazamızda Bronte fıstıklı cantucci var: iki kez, yavaş fırında pişer.",
      ],
    },
  ],
  faq: [
    {
      q: "Biscotti ile cantucci arasındaki fark nedir?",
      a: "Cantucci, biscottinin Toskana'ya özgü bademli çeşididir. Türkiye'de ikisi çoğunlukla aynı kurabiye için kullanılır.",
    },
    {
      q: "Biscotti neden iki kez pişer?",
      a: "İlk pişirmede hamur pişer, ikincisinde içindeki nem uçar. Kurabiyeyi çıtır yapan ve haftalarca dayanmasını sağlayan ikinci pişirmedir.",
    },
    {
      q: "Biscotti neden çok sert oldu?",
      a: "İkinci pişirme uzun sürdüğü için. Dilimleri 1,5 cm'den ince kesmeyin ve her yüzünü 8-10 dakikadan fazla pişirmeyin. Biraz sert olması ise normaldir, kahveye batırılarak yenir.",
    },
    {
      q: "Biscottide yağ kullanılır mı?",
      a: "Klasik cantucci yağsızdır. Daha yumuşak seviyorsanız 50 gram eritilmiş tereyağı ekleyebilirsiniz; raf ömrü 1-2 haftaya iner.",
    },
    {
      q: "Biscotti kaç gün dayanır?",
      a: "Hava almayan kapta 3-4 hafta. Nemlenirse kısa süre fırınlamak çıtırlığını geri getirir.",
    },
    {
      q: "Badem alerjisi olan biscotti yiyebilir mi?",
      a: "Bademli tarif uygun değildir. Kuruyemişsiz yapacaksanız çikolata parçası ve kuru üzüm kullanın; hazır ürünlerde etiketteki alerjen bilgisini okuyun.",
    },
  ],
  recipe: {
    name: "Bademli cantucci",
    description:
      "Yağsız hamurla, iki kez pişirilen yaklaşık 30 çıtır bademli kurabiye.",
    prepMinutes: 20,
    cookMinutes: 45,
    yield: "Yaklaşık 30 adet",
    ingredients: [
      "250 g un",
      "150 g toz şeker",
      "2 adet L boy yumurta",
      "1 çay kaşığı kabartma tozu",
      "120 g kabuklu çiğ badem",
      "1 portakalın kabuğu",
      "Bir tutam tuz",
      "Üzeri için 1 yumurta sarısı",
    ],
    steps: [
      "Yumurta ve şekeri çırpın; un, kabartma tozu, tuz ve portakal kabuğunu ekleyin.",
      "Bademleri katıp iki yassı somun yapın, yumurta sarısı sürün.",
      "180 °C'de 20-25 dakika pişirin, 10 dakika dinlendirin.",
      "Çapraz, 1,5 cm dilimleyip yan yatırın.",
      "150 °C'de bir yüzünü 10, diğer yüzünü 8-10 dakika pişirin.",
      "Tel üstünde tamamen soğutun.",
    ],
    category: "Kurabiye",
    cuisine: "İtalyan",
  },
  related: [
    "cookie-tarifi",
    "affogato-nedir",
    "tiramisu-tarifi",
    "espresso-cesitleri",
  ],
  cta: {
    text: "Bronte fıstıklı cantucci mağazada; yanına espresso harmanı.",
    links: [
      { href: "/magaza/kiler", label: "Kiler" },
      { href: "/magaza/cekirdek", label: "Çekirdek" },
    ],
  },
  image: unsplashPhoto(
    "cantucci-tarifi",
    "Ahşap tahta üzerinde üst üste dizilmiş bademli biscotti dilimleri",
    {
      name: "Geertje Caliguire",
      user: "geertjecaliguire",
      photo: "a-pile-of-crackers-sitting-on-top-of-a-wooden-table-5_SIdbbeYb4",
    },
  ),
};
