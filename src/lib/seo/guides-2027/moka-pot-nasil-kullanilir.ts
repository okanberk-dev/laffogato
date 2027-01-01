import type { GuideSource } from "../guide-content";
import { unsplashPhoto } from "./photo";

/**
 * moka-pot-nasil-kullanilir - moka pot nasıl kullanılır · moka pot kahve
 * ölçüsü · moka pot temizliği · moka pot hangi kahve.
 *
 * We sell one (Mağaza › Ekipman). Steps and care follow the maker's manual
 * (cold water under the valve, no tamping, water-only rinse); the hot water
 * start the espresso guide describes is named as what it is, a barista's
 * choice. Sizes differ between tables, so they are given as ranges.
 */
export const MOKA_POT_GUIDE: GuideSource = {
  slug: "moka-pot-nasil-kullanilir",
  title: "Moka pot nasıl kullanılır?",
  metaTitle: "Moka Pot Nasıl Kullanılır? Ölçü, Öğütüm ve Temizlik",
  metaDescription:
    "Moka pot nasıl kullanılır? Su seviyesi, kahve miktarı, öğütüm, ateş ayarı ve temizlik adım adım. Kahve neden acı olur, neden akmaz? Çözüm tablosu.",
  excerpt:
    "Alt hazneye valfin altına kadar su, sepete bastırmadan kahve, kısık ateş ve doğru anda ocaktan almak: moka potta iyi kahvenin dört adımı, ölçü tablosu, sorun giderme ve temizlik.",
  primaryKeyword: "moka pot nasıl kullanılır",
  keywords: [
    "moka pot",
    "moka pot nasıl kullanılır",
    "moka pot kahve ölçüsü",
    "moka pot hangi kahve kullanılır",
    "moka pot öğütüm",
    "moka pot temizliği",
    "moka pot kahvesi neden acı olur",
    "moka pot espresso farkı",
    "moka pot kaç dakikada pişer",
    "moka pot indüksiyonlu ocak",
    "ocak üstü espresso",
  ],
  readingMinutes: 7,
  publishedAt: "2027-01-12",
  updatedAt: "2027-01-12",
  sections: [
    {
      heading: "Moka pot nedir, nasıl çalışır?",
      paragraphs: [
        "Moka pot, ocakta çalışan üç parçalı bir kahve demleme aracıdır: altta su haznesi, ortada kahve sepeti, üstte demlenen kahvenin toplandığı hazne. Alttaki su ısındıkça oluşan buhar basıncı suyu kahvenin içinden yukarı iter. Sonuç, filtre kahveden belirgin biçimde yoğun, espressodan biraz daha yumuşak bir kahvedir.",
        "İtalya'da 1930'larda Bialetti markasıyla yaygınlaştı ve bugün hâlâ çoğu İtalyan evinin mutfağında durur. Basıncı yaklaşık 1,5-2 bardır; espresso makinesi 9 barla çalışır. Bu yüzden moka kahvesi espresso değildir ama sütlü içecekler için ona en yakın ev çözümüdür.",
      ],
    },
    {
      heading: "Moka pot nasıl kullanılır? Adım adım",
      ordered: [
        "Alt hazneye emniyet valfinin hemen altına kadar su koyun. Valfi suyla örtmeyin; basınç gerekirse oradan boşalır.",
        "Sepeti silme kahveyle doldurun, üstünü parmağınızla düzleyin. Bastırmayın: sıkışan kahve suyu geçirmez.",
        "Sepetin kenarındaki kahve tanelerini silin, üst hazneyi düz tutarak sıkıca vidalayın. Kulptan değil gövdeden tutup sıkın.",
        "Ocağın küçük gözünü kullanın. Ateş kısık-orta olmalı, alev tabanın dışına taşmamalı.",
        "Kapağı açık bırakıp izleyin. Kahve 3-5 dakika içinde koyu, ince bir akışla gelmeye başlar.",
        "Akış açık sarıya döndüğünde ve fokurdama sesi geldiğinde ocaktan alın. Son köpüren kısım acıdır, beklemeyin.",
        "Üst haznedeki kahveyi kaşıkla karıştırıp hemen servis edin. İlk gelen kahve yoğun, son gelen açıktır; karıştırmak ikisini eşitler.",
      ],
    },
    {
      heading: "Ne kadar kahve, ne kadar su?",
      paragraphs: [
        "Moka potta ölçüyü alet belirler: su valfin altına, kahve sepetin ağzına kadar. Yarım doldurulan sepette su kahvenin yanından kaçar ve tat zayıflar. Bu yüzden her gün bir fincan içiyorsanız büyük potu yarım kullanmak yerine küçük boy alın.",
        "Kutudaki fincan sayısı küçük espresso fincanı hesabıdır, büyük kupa değil. Aşağıdaki değerler modele göre değişir.",
      ],
      table: [
        { key: "1 fincanlık", value: "5-7 g kahve · yaklaşık 50-60 ml" },
        { key: "3 fincanlık", value: "15-17 g kahve · yaklaşık 130-180 ml" },
        { key: "6 fincanlık", value: "25-30 g kahve · yaklaşık 270-340 ml" },
      ],
    },
    {
      heading: "Soğuk su mu, sıcak su mu?",
      paragraphs: [
        "Üretici kılavuzları alt hazneye soğuk su konmasını ister; en basit ve en güvenli yol budur. Bazı baristalar kahve ocakta uzun süre ısınmasın diye hazneye sıcak su koyar. Bu yöntem acılığı biraz azaltır ama hazne elinizi yakacak kadar ısınır: bezle tutun ve vidalarken acele etmeyin.",
        "Hangisini seçerseniz seçin, asıl farkı ateş yaratır. Kısık ateşte soğuk suyla başlayan pot, yüksek ateşte sıcak suyla başlayandan daha iyi kahve verir.",
      ],
    },
    {
      heading: "Moka pot için hangi kahve, hangi öğütüm?",
      paragraphs: [
        "Espressodan bir kademe kalın, filtre kahveden ince: parmaklarınızın arasında ince kum gibi hissettiren öğütüm. Espresso inceliği sepeti tıkar ve kahve acılaşır; filtre kalınlığı ise suyu hızla geçirir ve tat sulu kalır.",
        "Orta ya da orta-koyu kavrulmuş espresso harmanları moka potta en güvenli sonucu verir. Kakao ve kavrulmuş fındık notaları bu yöntemde öne çıkar. Çekirdek alıp öğütecekseniz bir seferde bir haftalık öğütmek yerine her demlemeden önce öğütün.",
      ],
    },
    {
      heading: "Kahve acı, sulu ya da akmıyor: sorun giderme",
      table: [
        {
          key: "Kahve acı ve yanık",
          value:
            "Ateş yüksek ya da ocaktan geç alındı. Ateşi kısın, fokurdama başlar başlamaz alın.",
        },
        {
          key: "Kahve sulu",
          value:
            "Sepet eksik dolduruldu ya da öğütüm kalın. Sepeti silme doldurun, bir kademe inceltin.",
        },
        {
          key: "Kahve hiç akmıyor",
          value:
            "Öğütüm çok ince ya da kahve bastırıldı. Ocaktan alıp tamamen soğutun, sonra açın.",
        },
        {
          key: "Kenardan buhar kaçıyor",
          value:
            "Conta eskidi, kenarda kahve kaldı ya da yeterince sıkılmadı. Contayı ve filtreyi kontrol edin.",
        },
        {
          key: "Metal tadı",
          value:
            "Pot yeni ya da uzun süre beklemiş. İçmeden önce 2-3 kez kahve demleyip dökün.",
        },
      ],
      closing: [
        "Sıcak potu asla açmaya çalışmayın; içindeki basınç boşalana kadar bekleyin ya da tabanı soğuk suyun altına tutun.",
      ],
    },
    {
      heading: "Moka pot nasıl temizlenir?",
      bullets: [
        "Her kullanımdan sonra parçaları ılık suyla durulayın, elinizle ya da yumuşak süngerle silin.",
        "Alüminyum modelde deterjan ve bulaşık makinesi kullanmayın; yüzey kararır ve kahveye metal tadı geçer.",
        "Parçaları ayrı ayrı, tamamen kuruyana kadar bekletin. Kapalı ve nemli kalan pot küflenir.",
        "Contayı ve filtre plakasını ayda bir çıkarıp temizleyin. Sertleşen contayı yenileyin.",
        "Emniyet valfinin kireçlenmediğini arada kontrol edin; valf tıkalıysa potu kullanmayın.",
      ],
    },
    {
      heading: "Moka kahvesiyle neler yapılır?",
      bullets: [
        "Sütlü: 60 ml moka kahvesi ve aynı miktarda ısıtılmış, köpürtülmüş süt cortadoya yakın bir içecek verir.",
        "Buzlu: kahveyi bir bardak buzun üstüne dökün, üstünü soğuk sütle tamamlayın.",
        "Affogato: bir top vanilyalı dondurmanın üzerine 40-50 ml sıcak moka kahvesi.",
        "Tiramisu: kedidillerini ıslatmak için espresso yerine rahatça kullanılır.",
      ],
      closing: [
        "Mağazamızda L'Affogato amblemli bir Bialetti moka pot var; yanına espresso harmanı alırsanız evde ilk denemeyi aynı gün yapabilirsiniz.",
      ],
    },
  ],
  faq: [
    {
      q: "Moka potta kahve bastırılır mı?",
      a: "Hayır. Üstünü düzlemek yeter. Bastırılan kahve suyun geçişini zorlaştırır, basınç artar ve kahve acılaşır.",
    },
    {
      q: "Moka pot kaç dakikada pişer?",
      a: "Kısık-orta ateşte, 3 fincanlık bir pot soğuk suyla yaklaşık 5-7 dakikada demlenir. Büyük boylarda ve kısık ateşte süre uzar.",
    },
    {
      q: "Moka pot indüksiyonlu ocakta çalışır mı?",
      a: "Alüminyum modeller doğrudan çalışmaz; adaptör plaka gerekir. Çelik tabanlı ve indüksiyon uyumlu modeller çalışır, kutusunda yazar.",
    },
    {
      q: "Moka pot kahvesi espresso mudur?",
      a: "Hayır. Moka pot yaklaşık 1,5-2 bar, espresso makinesi 9 bar basınçla çalışır. Moka kahvesi yoğundur ama üstünde kalıcı crema oluşmaz.",
    },
    {
      q: "Büyük moka potta az kahve yapabilir miyim?",
      a: "İyi sonuç vermez. Sepet yarım kalınca su kahvenin yanından kaçar. Az içiyorsanız küçük boy daha doğru seçimdir.",
    },
    {
      q: "Moka potu ilk kullanımda ne yapmalıyım?",
      a: "Parçaları yıkayın ve 2-3 kez kahve demleyip dökün. Bu, üretimden kalan metal kokusunu giderir.",
    },
  ],
  related: [
    "espresso-cesitleri",
    "turk-kahvesi-nasil-yapilir",
    "filtre-kahve-nasil-yapilir",
    "affogato-nedir",
  ],
  cta: {
    text: "Amblemli moka pot ve espresso çekirdeği mağazada, kargoyla gelir.",
    links: [
      { href: "/magaza/ekipman", label: "Ekipman" },
      { href: "/magaza/cekirdek", label: "Çekirdek" },
    ],
  },
  image: unsplashPhoto(
    "moka-pot-nasil-kullanilir",
    "Kapağı açık moka potta yukarı çıkan taze kahve",
    {
      name: "Brent Ninaber",
      user: "brentninaber",
      photo: "silver-and-black-coffee-maker-mn2tsPe6Oe8",
    },
  ),
};
