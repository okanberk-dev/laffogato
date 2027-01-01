import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * sicak-cikolata-tarifi - sıcak çikolata tarifi · sıcak çikolata nasıl
 * yapılır · yoğun sıcak çikolata · kakaolu sıcak çikolata.
 *
 * Three of them are on the menu (Hot Chocolate, White, Caramel).
 */
export const SICAK_CIKOLATA_GUIDE: GuideSource = {
  slug: "sicak-cikolata-tarifi",
  title: "Sıcak çikolata tarifi",
  metaTitle: "Sıcak Çikolata Tarifi: Yoğun ve Pürüzsüz, 10 Dakikada",
  metaDescription:
    "Bitter çikolatayla 2 kişilik yoğun sıcak çikolata tarifi. Kakaoyla yapılışı, İtalyan usulü koyu kıvam, hangi çikolata seçilmeli ve neden topaklanır?",
  excerpt:
    "Sıcak sütte eritilen bitter çikolatayla 10 dakikada iki fincan. Kakaolu hali, İtalyan usulü koyu kıvam, hangi çikolatanın seçileceği ve topaklanmayı önleyen sıra.",
  primaryKeyword: "sıcak çikolata tarifi",
  keywords: [
    "sıcak çikolata",
    "sıcak çikolata tarifi",
    "sıcak çikolata nasıl yapılır",
    "evde sıcak çikolata",
    "yoğun sıcak çikolata",
    "kakaolu sıcak çikolata",
    "bitter çikolata ile sıcak çikolata",
    "beyaz sıcak çikolata",
    "italyan sıcak çikolata",
    "sıcak çikolata kıvamı",
    "sıcak çikolata kafein",
  ],
  readingMinutes: 6,
  publishedAt: "2027-01-08",
  updatedAt: "2027-01-08",
  sections: [
    {
      heading: "Sıcak çikolata nasıl yapılır? Kısa cevap",
      paragraphs: [
        "İki fincan için 500 ml sütü kaynatmadan ısıtın, 100 gram doğranmış bitter çikolatayı ve bir yemek kaşığı kakaoyu ekleyip kısık ateşte 2-3 dakika çırpın. Süt kaynamaz, çikolata yavaş erir ve karışım pürüzsüz kalır. Koyu, kaşıkla içilen İtalyan usulü için bir yemek kaşığı nişasta yeter.",
        "Geri kalan her şey seçimdir: hangi çikolata, ne kadar şeker, üstüne ne konacağı. Aşağıda hepsini ölçüsüyle bulacaksınız.",
      ],
    },
    {
      heading: "Malzemeler: 2 fincan için",
      table: [
        { key: "Tam yağlı süt", value: "500 ml" },
        { key: "Bitter çikolata (yüzde 55-70 kakao)", value: "100 g" },
        { key: "Şekersiz kakao", value: "8 g (1 yemek kaşığı)" },
        { key: "Toz şeker", value: "10-20 g, çikolatanın tatlılığına göre" },
        { key: "Tuz", value: "Bir tutam" },
        {
          key: "Koyu kıvam için",
          value: "8 g mısır nişastası (1 yemek kaşığı)",
        },
      ],
      closing: [
        "Tuz atlanacak bir ayrıntı gibi görünür ama çikolatanın tadını toparlayan odur. Sütün yağı da önemlidir: yarım yağlı sütle içecek ince kalır.",
      ],
    },
    {
      heading: "Adım adım yapılışı",
      ordered: [
        "Çikolatayı bıçakla ince ince doğrayın. Büyük parçalar geç erir, bu sırada süt kaynar.",
        "Kakaoyu, şekeri ve tuzu küçük bir kâsede karıştırın. 3-4 yemek kaşığı soğuk sütle pürüzsüz bir macun olana kadar açın; koyu kıvam istiyorsanız nişastayı da burada ekleyin.",
        "Kalan sütü kısık-orta ateşte, kenarında küçük kabarcıklar görünene kadar ısıtın. Bu yaklaşık 75-80 °C'dir; kaynatmayın.",
        "Kakaolu macunu sıcak süte çırparak ekleyin, sonra doğranmış çikolatayı katın.",
        "Kısık ateşte 2-3 dakika çırpın. Nişasta kullandıysanız karışım hafifçe fokurdayana kadar devam edin.",
        "Ocaktan alın, 1 dakika dinlendirin, son kez çırpıp fincanlara paylaştırın.",
      ],
    },
    {
      heading: "Çikolatayla mı, kakaoyla mı?",
      paragraphs: [
        "İkisi farklı iki içecektir. Çikolatada kakao yağı vardır; içecek dolgun, ağır ve ipeksi olur. Kakao tozunun yağı büyük ölçüde alınmıştır; içecek daha hafif, kakao tadı daha keskindir. Çocukluktaki kakaolu süt ikincisidir, kafede sıcak çikolata diye gelen çoğu zaman birincisidir.",
      ],
      table: [
        {
          key: "Çikolatalı",
          value: "500 ml süt, 100 g bitter çikolata · yoğun, ipeksi",
        },
        {
          key: "Yalnız kakaolu",
          value: "500 ml süt, 25 g kakao, 30 g şeker · hafif, belirgin kakao",
        },
        {
          key: "İtalyan usulü (cioccolata calda)",
          value:
            "500 ml süt, 100 g bitter çikolata, 8-10 g nişasta · kaşıkla içilir",
        },
        {
          key: "Beyaz",
          value: "500 ml süt, 90 g beyaz çikolata, şekersiz · tatlı, vanilyalı",
        },
      ],
    },
    {
      heading: "Hangi çikolata seçilmeli?",
      paragraphs: [
        "Yüzde 55-70 kakaolu, içindekiler listesinde kakao kitlesi ve kakao yağı yazan bir bitter çikolata. Kakao oranı yükseldikçe şekeri de siz eklersiniz. Kokolin ya da kuvertür taklidi ürünlerde kakao yağının yerini başka yağlar alır; erir ama ağızda mumsu bir tat bırakır.",
        "Sütlü çikolatayla da yapılır: 120 grama çıkın, şekeri tamamen çıkarın. Beyaz çikolatada kakao kitlesi yoktur, yalnız kakao yağı vardır; rengi ve kakao tadı bu yüzden gelmez.",
      ],
    },
    {
      heading: "Sıcak çikolata neden topaklanır ya da yağlanır?",
      bullets: [
        "Kakaoyu kuru halde sıcak süte atmak: taneler topaklanır. Önce az soğuk sütle açın.",
        "Sütü kaynatmak: yüzeyde kaymak oluşur, çikolatanın yağı ayrışır.",
        "Çikolatayı iri parçalarla eklemek: dışı erir, içi dibe çöker ve tutar.",
        "Çırpmayı erken bırakmak: çikolata ile sütün birleşmesi için son 2 dakika önemlidir.",
        "Yağ yüzeye çıktıysa: ocaktan alın, 2 yemek kaşığı soğuk süt ekleyip hızla çırpın; çoğu zaman yeniden birleşir.",
      ],
    },
    {
      heading: "Üzerine ne yakışır?",
      bullets: [
        "Bir kaşık hafif çırpılmış krema: sıcak içeceğin üstünde yavaş erir.",
        "Karamel sosu: menümüzdeki Caramel Hot Chocolate'ın fikri budur.",
        "Tek shot espresso: içecek mochaya dönüşür, kahve tadı çikolatanın şekerini keser.",
        "Bir tutam pul biber ya da tarçın: kokusu açılır.",
        "Bir top vanilyalı dondurma: affogatonun çikolatalı akrabası.",
      ],
    },
    {
      heading: "Köşkte sıcak çikolata",
      paragraphs: [
        "Tuzla'daki barda üç sıcak çikolata var: sıcak sütle çırpılmış bitter çikolatalı Hot Chocolate, beyaz çikolatalı White Hot Chocolate ve karamel soslu Caramel Hot Chocolate. Kahve içmeyen biriyle geldiyseniz bakılacak ilk yer burasıdır.",
      ],
    },
  ],
  faq: [
    {
      q: "Sıcak çikolata sütle mi, suyla mı yapılır?",
      a: "Sütle. Suyla yapılan hali ince kalır ve çikolatanın acılığı öne çıkar. Yarı süt yarı su kullanacaksanız çikolatayı 120 grama çıkarın.",
    },
    {
      q: "2 kişilik sıcak çikolata için kaç gram çikolata gerekir?",
      a: "500 ml süte 100 gram bitter çikolata, yani fincan başına 50 gram. Daha hafif istiyorsanız 70 grama inebilirsiniz.",
    },
    {
      q: "Sıcak çikolatayı nişastasız nasıl koyulaştırırım?",
      a: "Çikolatayı artırın ve kısık ateşte 3-4 dakika daha çırpın. Nişasta olmadan elde edilen koyuluk daha ipeksi ama daha az yoğundur.",
    },
    {
      q: "Sıcak çikolatada kafein var mı?",
      a: "Az miktarda var, çünkü kakaoda doğal olarak kafein bulunur. 10 gram kakao tozunda yaklaşık 20 mg olduğu kabul edilir; tek shot espressoda bu 60-80 mg'dır. Beyaz çikolatada kakao kitlesi olmadığı için kafein yok denecek kadar azdır.",
    },
    {
      q: "Bitkisel sütle olur mu?",
      a: "Olur. Yulaf sütü kıvamı en iyi tutandır. Badem sütü daha ince bir sonuç verir; badem alerjisi olanlar için uygun değildir.",
    },
    {
      q: "Artan sıcak çikolata saklanır mı?",
      a: "Buzdolabında kapalı kapta 2 gün. Soğuyunca pudinge döner; kısık ateşte az süt ekleyip çırparak ısıtın.",
    },
  ],
  recipe: {
    name: "Bitter çikolatalı sıcak çikolata",
    description:
      "Doğranmış bitter çikolata ve kakaoyla, kaynatmadan yapılan 2 fincan yoğun sıcak çikolata.",
    prepMinutes: 4,
    cookMinutes: 6,
    yield: "2 fincan",
    ingredients: [
      "500 ml tam yağlı süt",
      "100 g bitter çikolata (yüzde 55-70 kakao)",
      "8 g şekersiz kakao",
      "10-20 g toz şeker",
      "Bir tutam tuz",
      "İsteğe bağlı, koyu kıvam için 8 g mısır nişastası",
    ],
    steps: [
      "Çikolatayı ince ince doğrayın.",
      "Kakao, şeker ve tuzu 3-4 yemek kaşığı soğuk sütle macun kıvamında açın.",
      "Kalan sütü kaynatmadan, kenarında kabarcıklar görünene kadar ısıtın.",
      "Kakaolu macunu ve çikolatayı çırparak ekleyin.",
      "Kısık ateşte 2-3 dakika çırpıp fincanlara paylaştırın.",
    ],
    category: "İçecek",
    cuisine: "İtalyan",
  },
  related: ["salep-tarifi", "brownie-tarifi", "mocha-nedir", "affogato-nedir"],
  cta: {
    text: "Bitter, beyaz ve karamelli sıcak çikolata köşkün menüsünde.",
    links: [
      { href: "/menu/hot", label: "Sıcak içecekler" },
      { href: "/ziyaret", label: "Yol tarifi" },
    ],
  },
  image: unsplashPhoto(
    "sicak-cikolata-tarifi",
    "Kahverengi beyaz fincanda, üzerinde marshmallow olan yoğun sıcak çikolata",
    {
      name: "Elena Leya",
      user: "foodistika",
      photo: "a-cup-of-hot-chocolate-with-marshmallows-on-a-saucer-NtmNhrdfs-o",
    },
  ),
};
