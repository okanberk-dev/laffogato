import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * salep-tarifi - salep tarifi · evde salep · salep nasıl yapılır ·
 * nişastayla salep · salep neden yapılır.
 *
 * On the cafe menu (Sıcak İçecekler). The number of tubers in a kilo is a
 * press figure and the text says "belirtilir"; the export ban and the
 * cultivated varieties are the ministry's.
 */
export const SALEP_GUIDE: GuideSource = {
  slug: "salep-tarifi",
  title: "Salep tarifi",
  metaTitle: "Salep Tarifi: Evde Kıvamlı Salep Nasıl Yapılır?",
  metaDescription:
    "Evde salep nasıl yapılır? 1 litre süt için ölçüler, topaklanmayan yöntem, toz salep yoksa nişastayla yapılışı, kıvam tablosu ve sık yapılan hatalar.",
  excerpt:
    "Süt, toz salep ve şekerin kısık ateşte karıştırılarak koyulaştırılmasıyla yapılan, tarçınla içilen kış içeceği. Ölçüler, topaklanmayan yöntem, nişastayla yapılışı ve gerçek salebin neden pahalı olduğu.",
  primaryKeyword: "salep tarifi",
  keywords: [
    "salep",
    "salep tarifi",
    "evde salep",
    "salep nasıl yapılır",
    "salep nedir",
    "salep neden yapılır",
    "toz salep ile salep yapımı",
    "nişastayla salep",
    "salepsiz salep tarifi",
    "salep kıvamı",
    "salep kaç kişilik",
    "sıcak salep",
  ],
  readingMinutes: 6,
  publishedAt: "2027-01-05",
  updatedAt: "2027-01-05",
  sections: [
    {
      heading: "Salep nedir, neyden yapılır?",
      paragraphs: [
        "Salep, yabani orkidelerin toprak altındaki yumrularının kurutulup öğütülmesiyle elde edilen tozun adıdır. Bu toz süt ve şekerle kısık ateşte pişirildiğinde koyulaşır ve aynı adı taşıyan sıcak içecek ortaya çıkar. Kıvamı yumrudaki doğal lif verir; üzerine serpilen tarçın ise kokusunu tamamlar.",
        "Aynı toz Maraş usulü dondurmaya da uzayan dokusunu kazandırır. Yani yazın dondurmada, kışın fincanda karşınıza çıkan şey aynı yumrudur. İçecek olarak salep kahve ya da çay içermez, bu yüzden kafeinsizdir; akşam saatlerinde sıcak bir şey içmek isteyenlerin sık seçtiği içeceklerden biridir.",
      ],
    },
    {
      heading: "Salep malzemeleri: 4 fincan için ölçüler",
      paragraphs: [
        "Aşağıdaki ölçüler 1 litre süt ve yaklaşık 4 büyük fincan içindir. Toz salebi terazide tartmak en güvenli yoldur: 2-3 gramlık bir fark bile kıvamı belirgin biçimde değiştirir.",
      ],
      table: [
        { key: "Tam yağlı süt (soğuk)", value: "1 litre" },
        { key: "Saf toz salep", value: "5-6 g (silme 1 tatlı kaşığı)" },
        { key: "Toz şeker", value: "50-60 g (4 yemek kaşığı)" },
        { key: "Tarçın", value: "Servis için, damak tadına göre" },
        { key: "İsteğe bağlı", value: "Bir tutam zencefil ya da vanilya" },
      ],
    },
    {
      heading: "Evde salep nasıl yapılır? Adım adım",
      ordered: [
        "Toz salebi ve şekeri kuru bir kâsede iyice karıştırın. Şeker, salep tanelerinin arasına girer ve topaklanmayı baştan önler.",
        "Soğuk sütü kalın tabanlı bir tencereye alın. Salepli şekeri ince ince serperken tel çırpıcıyla sürekli karıştırın.",
        "Tencereyi kısık-orta ateşe koyun ve karıştırmayı bırakmadan ısıtın. Karışım 8-10 dakika içinde koyulaşmaya başlar.",
        "İlk kabarcıklar görününce ateşi kısın ve 4-5 dakika daha karıştırarak pişirin. Kaşığın arkasını kaplıyorsa kıvam tamamdır.",
        "Fincanlara paylaştırın, üzerine tarçın serpin ve bekletmeden servis edin. Salep soğudukça koyulaşır.",
      ],
      closing: [
        "İşin tek kuralı var: karıştırmayı bırakmamak. Süt dibe tutarsa yanık tadı bütün tencereye yayılır ve sonradan düzeltilemez.",
      ],
    },
    {
      heading: "Toz salep yoksa: nişastayla salep",
      paragraphs: [
        "Saf toz salep her yerde bulunmaz ve pahalıdır. Evde çoğu zaman mısır nişastasıyla benzer bir kıvam yakalanır: 1 litre soğuk süte 20 gram mısır nişastası (2 silme yemek kaşığı), 50 gram şeker ve bir paket vanilin katıp aynı yöntemle pişirin. Nişastalı karışım kaynamaya başladıktan sonra 1-2 dakika daha pişmelidir, yoksa ağızda çiğ nişasta tadı kalır.",
        "Sonuç lezzetli bir sıcak süt tatlısıdır ama salep değildir; gerçek salebin hafif toprak kokusu ve uzayan dokusu nişastada yoktur. Marketteki hazır salep içeceği tozlarının çoğunda da şeker ve nişasta bulunur. Paketin içindekiler listesi, içinde ne kadar gerçek salep olduğunu söyleyen tek yerdir; bu tozlarda paketin kendi ölçüsünü kullanın ve şeker eklemeden önce tadına bakın.",
      ],
    },
    {
      heading: "Salep kaç gram konur? Kıvam tablosu",
      table: [
        { key: "Akışkan, içimi kolay", value: "1 litre süte 4 g salep" },
        { key: "Klasik fincan kıvamı", value: "1 litre süte 5-6 g salep" },
        { key: "Koyu, kaşıkla alınan", value: "1 litre süte 8 g salep" },
        { key: "Nişastayla klasik kıvam", value: "1 litre süte 20 g nişasta" },
      ],
      closing: [
        "Koyu kaldıysa sıcak süt ekleyip çırpın. Cıvık kaldıysa üstüne kuru toz serpmeyin, topaklanır: bir çay kaşığı salebi ya da nişastayı az soğuk sütle açın, tencereye ekleyin ve birkaç dakika daha pişirin.",
      ],
    },
    {
      heading: "Gerçek salep neden pahalı?",
      paragraphs: [
        "Çünkü bir kilo kuru salep için, yumrunun büyüklüğüne göre, yaklaşık 1.000 ile 4.000 arasında orkide yumrusu gerektiği belirtilir. Yumru alınınca bitki de gider; bu yüzden yabani orkideler koruma altındadır ve yumrunun, tozunun yurt dışına satışı yasaktır.",
        "Son yıllarda tarlada yetiştirilen salep çeşitleri tescillendi ve üretim yavaş yavaş doğadan tarlaya kayıyor. Alışverişte üreticisi ve içeriği belli paketi seçmek, hem ne içtiğinizi bilmenin hem de doğadan sökülen orkideyi azaltmanın en kolay yoludur.",
      ],
    },
    {
      heading: "Salep yaparken sık yapılan hatalar",
      bullets: [
        "Toz salebi sıcak süte atmak: anında topaklanır. Süt soğuk olmalı.",
        "Salebi şekerle karıştırmadan eklemek: taneler birbirine yapışır, çırpıcı da açamaz.",
        "Yüksek ateş: süt dibe tutar, kıvam gelmeden taşar.",
        "Ölçüyü göz kararı artırmak: salep fincanda koyulaşmaya devam eder; tencerede biraz akışkan kalması doğrudur.",
        "Ertesi güne bırakmak: buzdolabında 1 gün dayanır, ısıtırken az süt eklemek gerekir. En iyisi yapıldığı saattir.",
      ],
    },
    {
      heading: "Köşkte salep",
      paragraphs: [
        "Tuzla'daki köşkte salebi sıcak içecekler bölümünde, üzerine tarçın serperek servis ediyoruz. Kafeinsiz olduğu için akşam saatine de uyar. Yanında bisküvili bir magnolia ya da ballı Marlenka dilimi iyi gider; ikisi de sütlü içeceğin yanında fazla ağır kalmaz.",
      ],
    },
  ],
  faq: [
    {
      q: "1 litre süte kaç gram salep konur?",
      a: "Saf toz salepte 5-6 gram, yani silme bir tatlı kaşığı klasik fincan kıvamını verir. Daha koyu istiyorsanız 8 grama çıkın. Hazır karışım tozlarda paketin ölçüsünü kullanın, çünkü içinde şeker ve nişasta vardır.",
    },
    {
      q: "Salep neden topaklanır?",
      a: "Toz, sıcak süte ya da tek başına eklendiği için. Salebi önce şekerle karıştırın, soğuk süte serperek ekleyin ve ısınırken sürekli çırpın.",
    },
    {
      q: "Salepte kafein var mı?",
      a: "Hayır. Salep süt, toz salep ve şekerden yapılır; kahve, çay ya da kakao içermez.",
    },
    {
      q: "Nişastayla salep olur mu?",
      a: "Benzer kıvamda sıcak bir süt içeceği olur: 1 litre süte 20 gram mısır nişastası. Gerçek salebin kokusu ve uzayan dokusu ise yalnız toz salepten gelir.",
    },
    {
      q: "Salep bitkisel sütle yapılır mı?",
      a: "Yapılır. Yulaf ve badem sütüyle kıvam tutar ama daha hafif olur. Badem sütü badem alerjisi olanlar için uygun değildir.",
    },
    {
      q: "Salep kaç gün dayanır?",
      a: "Kapalı kapta, buzdolabında 1 gün. Isıtırken az süt ekleyip kısık ateşte çırpın; koyulaşmış salep böyle açılır.",
    },
  ],
  recipe: {
    name: "Ev usulü salep",
    description:
      "Saf toz salep, süt ve şekerle, topaklanmayan yöntemle 4 fincan sıcak salep. Üzerine tarçın.",
    prepMinutes: 5,
    cookMinutes: 15,
    yield: "4 fincan",
    ingredients: [
      "1 litre tam yağlı soğuk süt",
      "5-6 g saf toz salep (silme 1 tatlı kaşığı)",
      "50-60 g toz şeker",
      "Servis için tarçın",
    ],
    steps: [
      "Toz salebi şekerle kuru kuru karıştırın.",
      "Soğuk süte serperek ekleyin, tel çırpıcıyla sürekli karıştırın.",
      "Kısık-orta ateşte 8-10 dakika karıştırarak koyulaştırın.",
      "İlk kabarcıklardan sonra 4-5 dakika daha pişirin.",
      "Fincanlara paylaştırıp tarçın serpin, sıcak servis edin.",
    ],
    category: "İçecek",
    cuisine: "Türk",
  },
  related: [
    "sicak-cikolata-tarifi",
    "chai-tea-latte",
    "magnolia-tarifi",
    "turk-kahvesi-nasil-yapilir",
  ],
  cta: {
    text: "Salebi köşkte, tarçınıyla iç. Sıcak içeceklerin tamamı menüde.",
    links: [
      { href: "/menu/hot", label: "Sıcak içecekler" },
      { href: "/ziyaret", label: "Yol tarifi" },
    ],
  },
  sources: [
    {
      label: "Tarım ve Orman Bakanlığı: tescillenen ilk yerli salep çeşitleri",
      url: "https://www.tarimorman.gov.tr/Haber/7088/Tescillenen-Ilk-Yerli-Salep-Cesitleriyle-Verim-4-Kata-Kadar-Artacak",
    },
  ],
  image: unsplashPhoto(
    "salep-tarifi",
    "Cam bardakta, üzerine tarçın serpilmiş sütlü sıcak içecek; yanında tarçın çubukları",
    {
      name: "Madeline Liu",
      user: "madeline_sd",
      photo: "a-drink-on-a-wooden-tray-with-cinnamon-sticks-QYjW3EFToBQ",
    },
  ),
};
