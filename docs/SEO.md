# SEO

Bu belge sitenin arama görünürlüğü için nasıl kurulduğunu ve yeni bir sayfa
eklerken neyi güncellemek gerektiğini anlatır. Anahtar kelime rakamları
**Semrush, Türkiye veritabanı** (Eylül 2026) - tahmin değil, ölçüm.

---

## 1. Tek kaynak: `src/lib/seo/site.ts`

Marka adı, NAP (name-address-phone), sosyal hesaplar, OG görseli, doğrulama
token'ları ve anahtar kelime çekirdeği burada. Aşağıdaki her şey buradan türer:

| Tüketici                                                | Nereden okur                     |
| ------------------------------------------------------- | -------------------------------- |
| `metadataBase`, varsayılan `title`/`description`        | `src/app/layout.tsx`             |
| JSON-LD (`Organization`, `LocalBusiness`, `WebSite`, …) | `src/lib/seo/structured-data.ts` |
| Sayfa başlıkları ve açıklamaları                        | `src/lib/seo/pages.ts`           |
| `sitemap.xml`                                           | `src/app/sitemap.ts`             |
| `robots.txt`                                            | `src/app/robots.ts`              |
| `llms.txt` / `llms-full.txt`                            | `src/lib/seo/llms-response.ts`   |

**Adres, telefon veya e-posta değişirse** `site.ts` ile birlikte
`src/lib/legal/entity.ts` ve `src/lib/admin/store.ts` içindeki
`defaultSettings()` de güncellenmeli. `tests/seo-site.test.ts` ve
`tests/domain.test.ts` bu tutarlılığı bozulunca kırmızıya döner.

---

## 2. Teknik SEO - yerleşik olanlar

**Indeksleme**

- `robots.ts` üretim dışı deploy'larda (`VERCEL_ENV !== production`) tüm siteyi
  kapatır - preview URL'leri canlı domain ile yarışmaz.
- `/admin`, `/api`, `/uye`, `/odeme` crawl dışı.
- `/karaoke?tarih=…` crawl dışı (31 Ara 2026): takvim her gün yeni adres
  üretir, hepsinin kanoniği `/karaoke`. Search Console'da 110'u birikmişken
  site haritasındaki 30 sayfa hiç taranmamıştı. Bağlantı önizlemesi yapan
  botlar (Facebook, X, LinkedIn) bu kuralın dışındadır.
- `sitemap.ts` `CONTENT_REVISION`: sabit sayfaların `lastmod`'u. Sitenin
  metni topluca değişince o güne taşınır, istek anına bağlanmaz.
- Yapay zekâ tarayıcıları (GPTBot, ClaudeBot, PerplexityBot, Google-Extended…)
  **açık** bırakıldı; `llms.txt` onlar için derlenmiş özet sunar.

**Canlı veriden metinler (1 Oca 2027)**

- `/llms.txt` (dizin) ve `/llms-full.txt` (tam metin) route'tur. Elle tutulan
  `public/` kopyaları canlı menüdeki 20'den fazla kalemi bilmiyordu ve fiyat
  ile saat yazamıyordu. Şimdi menü, fiyat, alerjen, mağaza, saat, karaoke
  kuralı, damga ve kargo sitenin okuduğu yerden gelir; metin okunduğu günü
  yazar. CDN'de bir saat durur. Veritabanı yoksa 503, site dizine kapalıysa
  404 döner.
- Menü ve mağaza kategorilerinin sonunda o kategorinin soruları vardır
  (`category-faq.ts`): hangi kalemler var, ne kadar, laktozsuz süt, alerjen,
  adres ve saat, kargo, iade. Sayfadaki soruların tamamı FAQPage
  JSON-LD'dedir, fazlası ya da eksiği değil.
- `guide-links.ts` menü kalemini, kategoriyi ve ürünü rehberine bağlar
  (kartta, kategori sonunda, ürün sayfasında). Günü gelmemiş yazıya bağlantı
  çıkmaz.
- Ürünü olmayan mağaza rafı `noindex, follow` olur ve `sitemap.xml`'de yer
  almaz; ürün eklenince ikisi de kendiliğinden geri döner. Veritabanı
  kesintisinde hiçbir raf dizinden çıkarılmaz.
- `/rehber/feed.xml` yayındaki yazıların RSS akışıdır; `/rehber` onu
  `<link rel="alternate">` ile duyurur.

**Canonical**

Her genel sayfa `alternates.canonical` verir. SPA bölümleri (`#menu`, `#shop`)
ile gerçek route'lar (`/menu`, `/magaza`) aynı içeriği gösterdiği için canonical
her zaman **gerçek route'u** işaret eder.

**Yapısal veri**

| Tip                                                 | Nerede                 | Not                                       |
| --------------------------------------------------- | ---------------------- | ----------------------------------------- |
| `Organization`                                      | ana sayfa `@graph`     | `legalName`, `taxID` vergi levhasından    |
| `LocalBusiness` (`CafeOrCoffeeShop` + `Restaurant`) | ana sayfa              | NAP + `openingHoursSpecification` + `geo` |
| `WebSite` + `SearchAction`                          | ana sayfa              | sitelinks arama kutusu                    |
| `Menu` / `MenuSection` / `MenuItem`                 | ana sayfa + `/menu`    | canlı menüden üretilir                    |
| `Product` + `Offer`                                 | `/magaza/urun/[slug]`  | fiyat, stok durumu, kargo, iade           |
| `FAQPage`                                           | ana sayfa + her rehber | `src/lib/seo/faq.ts` ve rehber `faq[]`    |
| `Article` + `Recipe`                                | `/rehber/[slug]`       | `guide-structured-data.ts`                |
| `BreadcrumbList`                                    | her derin route        | kökten **bu** sayfaya giden yol           |
| `ItemList` / `SiteNavigationElement`                | ana sayfa              | bölüm listesi                             |

> **Breadcrumb ≠ navigasyon.** Ana sayfa kökün kendisidir; breadcrumb'ı yoktur.
> Daha önce ana sayfada "Ana Sayfa › Menü › Mağaza › Hikaye › Ziyaret" tek bir
> yolmuş gibi yayımlanıyordu - bu düzeltildi, yerine `SiteNavigationElement`
> geldi.

**Sitemap önceliği**

| Aralık  | Ne                            |
| ------- | ----------------------------- |
| 1.0     | ana sayfa                     |
| 0.95    | `/menu`                       |
| 0.9     | `/magaza`, kategori sayfaları |
| 0.8     | ürün detayları, `/rehber`     |
| 0.75    | rehber sayfaları              |
| 0.6-0.7 | `/hikayemiz`, `/ziyaret`      |
| 0.4-0.5 | `/hukuk` ve belgeler          |

**Paylaşım kartları (Open Graph / X)**

Bağlantı WhatsApp'ta, Instagram'da ya da X'te paylaşılınca görünen 1200 x 630
görsel. Kök kart (`src/app/opengraph-image.tsx`: yeşil zemin, L'Af, "Drink it.
Eat the cup.") ana sayfanın ve kendi kartı olmayan her sayfanın (`/hukuk`,
`/uye` …) kartıdır. Sayfaların kendi kartı, 17 Eki 2026'dan beri:

| Sayfa                                    | Sağ taraf                          | Biçim |
| ---------------------------------------- | ---------------------------------- | ----- |
| `/karaoke`                               | karaoke odası çizimi               | JPEG  |
| `/menu`                                  | yenilebilir kupa fotoğrafı         | JPEG  |
| `/menu/[kategori]`, `/magaza/[kategori]` | büyük L'Af                         | PNG   |
| `/magaza`                                | kahve paketi çizimi                | PNG   |
| `/magaza/urun/[slug]`                    | ürünün ilk fotoğrafı (yoksa paket) | JPEG  |
| `/ziyaret`                               | köşkün gece fotoğrafı              | JPEG  |
| `/hikayemiz`                             | köşkün gündüz fotoğrafı            | JPEG  |
| `/kampanyalar`                           | iki bilet çizimi                   | PNG   |
| `/rehber`, `/rehber/[slug]`              | büyük L'Af                         | PNG   |

- **Nerede:** her sayfanın yanında `opengraph-image.tsx` + aynı kartı veren
  `twitter-image.tsx`. Ortak sistem `src/lib/seo/og-card.tsx` (palet, logo,
  sayfa kartı düzeni, fotoğraf okuma), kartların metni `og-pages.tsx`, çizimler
  `og-drawings.tsx`, ürün kartı `og-product.tsx`.
- **Sayfa kendi `images`'ını vermez.** Next, segmentin `opengraph-image`
  dosyasını yalnız sayfanın `openGraph`'ında `images` anahtarı **hiç yokken**
  kullanır. Kartı olan sayfa `openGraphBase()` yayar (site adı + dil);
  `openGraphDefaults()` genel kartı adıyla yazdığı için sayfanın kartını
  gizler. `tests/og-images.test.ts` bunu tutar.
- **Veritabanı (neredeyse) yok:** sayfa kartları build sırasında sitenin
  kendi metni ve `public/` dosyalarıyla çizilir. İki istisna:
  - **Ürün kartı** ilk istekte, sayfanın okuduğu sorguyla (yedeksiz hâli,
    `getShopProductBySlugLive`) çizilir ve bir saat saklanır (ISR); fiyat,
    sayfanın ilk açtığı varyantın KDV dahil fiyatıdır, sayfadaki gibi
    kuruşuyla. Üstü çizili eski fiyat kartta yoktur: indirim reklamı
    başlangıç ve bitiş gününü yazar (Ticari Reklam Yön. m.14/1), kartta yer
    yok ve kart bitişten sonra da saklanır. Aktif ürün yoksa kart
    da sayfa gibi **404**'tür ve bu cevap da bir saat saklanır. 404
    `notFound()` ile fırlatılmaz, döndürülür: Next fırlatılan 404'ü
    `revalidate`'siz saklıyor, sonradan aktifleşen ürünün kartı bir sonraki
    deploy'a kadar 404 kalıyordu. Veritabanı cevap vermezse kart **hata verir**:
    saatlik yenilemede son iyi kart sunulmaya devam eder (ilk istekte 500);
    yerine çizilen bir kart bir saat saklanmaz. Fotoğraf okunamazsa paket
    çizimi çıkar.
  - **`/ziyaret` kartı** saatleri panelden (Ayarlar, sayfanın gösterdiği
    saatler) saatlik okur: yedi gün aynı ve açıksa "Her gün 09:00 - 02:00",
    farklıysa ya da bir gün kapalıysa saat satırı yok. Build veritabanına
    bağlanmaz; orada çizilen kart ilk yenilemeye kadar köşkün sabit saatini
    (`LEGAL_ENTITY.cafeHours`) taşır.
- **Dış fotoğraf çekilmez.** Panelde "URL yapıştır" ile girilmiş
  (`https://`) bir ürün fotoğrafı karta gelmez, ürün paket çizimiyle
  paylaşılır (istek başkasının sunucusunu beklemez; panelin fotoğraf okuyucusu
  da aynı kuralla çalışır). Kartlardan önce böyle bir ürün o bağlantıyı
  doğrudan og:image olarak verirdi. 17 Eki 2026'da canlıda fotoğraflı ürün
  yok; böyle bir ürünün önizlemesinde fotoğraf istenirse fotoğraf panelden
  **yüklenir**.
- **`public/` dosyası sabit yolla okunur** (`og-pages.tsx` `PICTURES`):
  bundler bir fonksiyonun okuyabileceği her dosyayı fonksiyona kopyalar;
  değişkenle kurulan bir yol bütün `public/`'i (7,7 MB) kök karta, yani her
  sayfanın fonksiyonuna taşıyordu.
- **Fotoğraflı kart JPEG'dir** (q88, 50-90 KB): PNG hâlinde 0,3-0,6 MB
  tutuyor, bazı mesajlaşma uygulamaları bu boyutta önizleme göstermeyebiliyor.
- **Yazı:** next/og'un kendi Geist'i, kerning tablosu bellekte gizlenmiş
  (`withoutKerning`): next/og kelimeyi harf harf ölçüp kernli çizdiği için
  "mikrofon", "Atatürk" gibi kelimelerden sonra boşluk büyüyordu. Geist'te ₺
  yok; olmayan bir harf next/og'u Google'dan font, emoji ise Twemoji
  indirmeye götürür (emoji indirmesi düşerse kart 500 verir). Fiyat "TL"
  yazılır; `ogText()` veritabanından gelen metinde yalnız Geist'in çizdiği
  harfleri bırakır (Latin, Türkçe, tırnak, üç nokta …): emoji, bayrak, ✓,
  CJK düşer. Liste testte Geist'in karakter haritasına karşı tutulur.
- **Yeni kart:** sayfanın klasörüne iki dosya, `og-pages.tsx`'e bir fonksiyon,
  testteki `ROUTES` listesine bir satır. Başlıkta nokta yok, uzun tire yok.
  Önizlemeyi görmek için:
  `OG_PREVIEW_DIR=/tmp/og npx vitest run tests/og-images.test.ts`.

---

## 3. İçerik SEO - `/rehber`

Sitenin en büyük kaçırılmış fırsatı, markanın kendi terimlerinin Türkiye'de
yüksek hacimli ve **düşük zorlukta** olmasıydı. `/rehber` bu boşluğu kapatır.

| Sayfa                       | Hedef küme                                                                         | Aylık hacim  | KD    |
| --------------------------- | ---------------------------------------------------------------------------------- | ------------ | ----- |
| `affogato-nedir`            | affogato · **dondurmalı kahve** · affogato nedir/tarifi/nasıl yapılır/nasıl okunur | ~27.000      | 10-27 |
| `matcha-nedir`              | matcha nedir · matcha latte · matcha faydaları · matcha nasıl yapılır              | ~53.000      | 13-25 |
| `espresso-cesitleri`        | flat white · türk kahvesi · cortado · espresso nedir                               | ~78.000      | 14-38 |
| `san-sebastian-cheesecake`  | san sebastian cheesecake                                                           | ~18.000      | 20    |
| `yenilebilir-kahve-fincani` | **yenilebilir bardak** (320) · yenilebilir kahve fincanı (210) · bardak yapımı     | ~600         | 28-30 |
| `tiramisu-tarifi`           | tiramisu (135.000) · tiramisu tarifi (74.000) · kedi dili tiramisu (22.200)        | ~200.000     | 25-39 |
| `cold-brew-nedir`           | cold brew (18.100) · cold brew nedir (3.600) · nasıl yapılır / tarifi (2.400)      | ~28.000      | 14-28 |
| `frappe-nedir`              | frappe (18.100) · frappe nedir (5.400) · nasıl yapılır (1.900) · tarifi (1.300)    | ~28.000      | 13-26 |
| `spanish-latte-nedir`       | spanish latte (6.600) · spanish latte nedir (5.400) · tarifi · içeriği · iced      | ~14.000      | 15-19 |
| `chai-tea-latte`            | chai tea latte (8.100) · chai latte (1.600) · tarifi (1.300) · içindekiler         | ~13.000      | 12-21 |
| `magnolia-tarifi`           | magnolia tarifi · magnolia tatlısı · çilekli / muzlu / lotus magnolia              | doğrulanmadı | -     |
| `brownie-tarifi`            | brownie tarifi · brownie · ıslak brownie · browni · kaç derecede pişer             | doğrulanmadı | -     |
| `tuzla-karaoke`             | tuzla karaoke · karaoke tuzla · özel karaoke odası · karaoke odası kiralama        | doğrulanmadı | -     |
| `tuzla-marina-kafe`         | tuzla marina kafe · tuzla marina · viaport marina kafe · l'affogato marina         | doğrulanmadı | -     |

Semrush, TR veritabanı; ilk beşi Eylül 2026, sonraki beşi 25 Ekim 2026'da
ölçüldü. **Magnolia ve brownie** (5 Kas 2026, operatörün isteğiyle) Semrush'a
erişim olmayan bir oturumda açıldı: ikisi de menüde satılan tatlılar ve genel
olarak çok aranan tarifler, ama hacim ve zorluk henüz ölçülmedi. Ölçülünce
bu tabloya ve `guides.ts` başındaki listeye yazılmalı. **Tuzla'da karaoke ve
L'Affogato Marina** (22 Kas 2026, operatörün isteğiyle: _"karaokeyi de tuzla
için seo geo ve ne gerekiyorsa yap blog yazısı da yaz; ... marina şubesi için
de blog yazısı yaz"_) da Semrush'sız bir oturumda açıldı ve aynı biçimde
"doğrulanmadı" duruyor. İkisi tarif değil, köşkün kendi yerleri: yerel arama
(Tuzla + karaoke, Tuzla Marina + kafe) için. Karaoke yazısının fotoğrafı
köşkün kendi gece fotoğrafı (oda üst katta); Marina'nın henüz fotoğrafı yok,
yazı fotoğrafsız (başkasının fotoğrafı konmaz). Rakamlar 22 Kas 2026'da
panelde olanlardır; metin, güncel değerin rezervasyon sayfasında olduğunu
söyler.

**`/karaoke` sayfası** (22 Kas 2026): başlık "Tuzla Karaoke Odası: Online
Rezervasyon", formun altında görünür bir SSS ve JSON-LD'de `Service`
(sağlayıcı ana sayfanın `#localbusiness`'ı, saatlik `UnitPriceSpecification`,
KDV dahil) + `FAQPage` (`src/lib/seo/karaoke-faq.ts`). Sorulardaki her rakam
ve iptal cümlesi panelin ayarlarından, sayfanın zaten okuduğu değerlerden
gelir; elle yazılmış rakam yok.

**Neden bunlar:** hepsi menüde gerçekten olan bir ürüne bağlanıyor. Satmadığımız
bir şey için içerik üretmiyoruz - arama trafiği ile ticari niyet arasında bağ
kurulamayan sayfa, sıralansa bile işe yaramaz.

**Türkçe arama davranışına dair iki kritik gözlem** (içerikte kullanıldı):

1. `affogato`nun halk ağzındaki karşılığı **"dondurmalı kahve"** (2.400/ay) ve
   varyantlarıyla birlikte ~5.000/ay daha. İki adın aynı şey olduğu metinde
   açıkça yazılır.
2. `matcha` çok sık **"macha"** (8.100/ay) ve **"maça"** (3.600/ay) olarak
   yazılıyor. Bu yazımlar metinde bir kez, doğal biçimde geçer.

### Search Console ne diyor (25 Ekim 2026)

- En çok gösterim alan rehber San Sebastian cheesecake (3 ayda ~5.600
  gösterim, ortalama 6. sıra). Gösterimleri pratik soru sorguları taşıyor:
  "kaç derecede pişer", "kaç saat dinlenmeli", "cheesecake ile farkı",
  "neden çöker", "kaç gün dayanır". Yeni rehberler bu kalıpta yazıldı:
  doğrudan tanım, sorgu biçiminde H2'ler, sayılar, tablo, sık hatalar,
  saklama, tarif ve yoğun SSS.
- Matcha latte sorguları ("tadı nasıl", "içinde ne var", "matcha latte
  nedir") 10-20. sıradaydı ve `matcha-nedir` zaten bir matcha latte tarifi
  taşıyor. Ayrı bir matcha latte sayfası iki sayfamızı aynı sorguda
  yarıştırırdı; açılmadı.
- "Yemek tarifleri" raporu üç tarifi de reddediyordu: `image` eksikti, tarif
  sayfada görünmüyordu (yalnız JSON-LD'deydi), `author` yalın bir `@id`
  idi. Üçü de düzeldi (`guide-structured-data.ts`, `rehber/[slug]/page.tsx`
  "Tarif" kartı); dağıtımdan sonra raporda "Düzeltmeyi doğrula" denir.
- "Kedi dili tiramisu" gibi alt kümeler kendi rehberlerinin içinde
  karşılanıyor, ayrı sayfa açılmadı. Yeni bir rehber açmadan önce bu tablo
  güncel Search Console verisiyle yeniden okunmalı.

### Tıklama oranı düşük iki rehber (31 Aralık 2026)

- Search Console, 2-29 Aralık: `spanish-latte-nedir` 14.343 gösterim, 39
  tıklama (%0,3, ortalama 6,8. sıra); `chai-tea-latte` 12.554 gösterim, 25
  tıklama (%0,2, 6,4. sıra). Chai'de en çok gösterim alan sorgu "chai tea
  latte içinde ne var" (1.901 gösterim, 0 tıklama).
- İkisinin `metaTitle` ve `metaDescription`'ı bu soruyu ve tarifin süresini
  söyler oldu; gövde değişmedi. Karşılaştırma yayından dört hafta sonra bu
  rakamlarla yapılır.

### Yayın takvimi: haftada iki yazı (Ocak - Şubat 2027)

Operatör (1 Oca 2027): _"önümüzdeki 2 aya haftada 2 olacak şekilde telifsiz
fotolarla blog yazıları da zamanla otomatik olsun"_. On altı yazı kodda
hazır durur ve her biri kendi gününde, İstanbul saatiyle 00:00'da
kendiliğinden açılır; o gün dağıtım yapmak ya da bir düğmeye basmak gerekmez.

| Yayın günü      | Sayfa                            | Hedef küme                                                          |
| --------------- | -------------------------------- | ------------------------------------------------------------------- |
| 5 Oca 2027, Sal | `salep-tarifi`                   | salep tarifi · evde salep · nişastayla salep                        |
| 8 Oca, Cum      | `sicak-cikolata-tarifi`          | sıcak çikolata tarifi · yoğun / kakaolu sıcak çikolata              |
| 12 Oca, Sal     | `moka-pot-nasil-kullanilir`      | moka pot nasıl kullanılır · moka pot kahve ölçüsü · temizliği       |
| 15 Oca, Cum     | `kahvede-kafein-miktari`         | kahvede ne kadar kafein var · türk kahvesi / filtre kahve kafein    |
| 19 Oca, Sal     | `turk-kahvesi-nasil-yapilir`     | türk kahvesi nasıl yapılır · köpüklü türk kahvesi · ölçüsü          |
| 22 Oca, Cum     | `mocha-nedir`                    | mocha nedir · white mocha nedir · mocha latte farkı                 |
| 26 Oca, Sal     | `filtre-kahve-nasil-yapilir`     | filtre kahve nasıl yapılır · su oranı · french press                |
| 29 Oca, Cum     | `cookie-tarifi`                  | cookie tarifi · yumuşak cookie · dondurmalı cookie                  |
| 2 Şub, Sal      | `americano-nedir`                | americano nedir · americano filtre kahve farkı · iced americano     |
| 5 Şub, Cum      | `tuzla-sevgililer-gunu`          | tuzla sevgililer günü · tuzla romantik mekan                        |
| 9 Şub, Sal      | `limonlu-cheesecake-tarifi`      | limonlu cheesecake tarifi · cheesecake neden çatlar                 |
| 12 Şub, Cum     | `cantucci-tarifi`                | biscotti tarifi · cantucci · bademli italyan kurabiyesi             |
| 16 Şub, Sal     | `arabica-robusta-farki`          | arabica robusta farkı · kahve çekirdeği çeşitleri                   |
| 19 Şub, Cum     | `sut-kopugu-nasil-yapilir`       | süt köpüğü nasıl yapılır · latte art · süt kaç derecede köpürür     |
| 23 Şub, Sal     | `kahve-cekirdegi-nasil-saklanir` | kahve nasıl saklanır · buzdolabında saklanır mı · öğütme dereceleri |
| 26 Şub, Cum     | `tuzla-gezilecek-yerler`         | tuzla gezilecek yerler · tuzla'da ne yapılır · tuzla sahil          |

- **Hepsi "doğrulanmadı"dır:** Semrush'a erişim olmayan bir oturumda açıldı,
  sorguların var olduğuna yalnız Google'ın arama önerileriyle bakıldı.
  Ölçülünce hacim ve zorluk yukarıdaki tabloya yazılır.
- **Metinler** `src/lib/seo/guides-2027/<slug>.ts`, sıra
  `src/lib/seo/guides-scheduled.ts`. Günü `publishedAt` söyler; bir yazıyı
  kaydırmak için `publishedAt` ile `updatedAt` değişir ve liste sırası
  korunur.
- **Günü gelmeyen yazı** sitenin hiçbir yerinde yoktur: adresi 404'tür, hub,
  anasayfa, footer çipleri, ilgili yazılar ve site haritası onu anmaz
  (`guides.ts` `publishedGuides`, `newestGuides`, `relatedGuides`). Yalnız
  fotoğraf dosyası ve paylaşım kartı, adresini tahmin eden biri için açıktır.
- **Önizleme** panelde: Site metinleri › Rehber (`/admin/rehber`), sıradaki
  yazının adına dokununca.
- **Haber verme:** günlük iş (`/api/cron/daily`, `indexnow` adımı) o gün ve
  bir gün önce çıkan yazıları, `/rehber`'i ve anasayfayı IndexNow'a bildirir
  (`src/lib/seo/indexnow.ts`; yalnız üretimde). Google site haritasını okur.
- **Kaynak:** metindeki bir rakamın ya da yer bilgisinin dayanağı `sources`
  alanındadır; sayfada "Kaynaklar", JSON-LD'de `citation`.
- `npm run test:rehber-takvimi` (CI'da) günleri, gizliliği, meta
  uzunluklarını, fotoğrafı, iç bağlantıları ve metin kurallarını tutar.

### Rehber fotoğrafları

- Her rehberin bir fotoğrafı var: `public/rehber/<slug>.webp`, 3:2, sayfanın
  başında (`priority`), hub kartında, Article/Recipe JSON-LD'sinde, paylaşım
  kartında (`og-pages.tsx` `GUIDE_PICTURES`, literal yol) ve site haritasında
  (`images`). `tests/rehber-seo.test.ts` tutar.
- **Önce kendi fotoğrafımız.** Affogato ve yenilebilir bardak köşkte çekilmiş
  fotoğraflardan kırpıldı. Diğerleri Unsplash'ta yalnız ücretsiz "Unsplash
  License" taşıyan (Unsplash+ olmayan) fotoğraflardan seçildi; lisans
  ticari kullanıma ve düzenlemeye izin veriyor, ad zorunlu değil ama
  sayfada fotoğrafçının adı ve fotoğrafın bağlantısı yazılı (`credit`).
- Unsplash dışında yalnız kamu malı (CC0) fotoğraf: menünün kendi stok
  fotoğrafları (`docs/MENU-PHOTOS.md`) bunlardır. Sayfa ve dosya yine
  fotoğrafçıyı ve kaynağı yazar, "L'Affogato" değil
  (`--cc0 "Ad" --source "Wikimedia Commons"`; brownie ve magnolia, 5 Kas 2026).
- Hepsi aynı ev görünümünden geçer, kimin çektiği fark etmez:
  `npm run seo:photo -- <fotoğraf> <slug> [--unsplash "Ad Soyad"] [--crop sol,üst,genişlik,yükseklik]`
  (`scripts/guide-photo.mjs`). Dikkat noktasına göre 3:2 kırpma, 1600 x 1067
  (1600 pikselden dar kaynakta 1200 x 800), yumuşak S eğrisi, mat siyahlar,
  gölgelerde markanın kakao tonu (`rgba(59, 42, 30)`), ışıklarda porselen
  krem, hafif vinyet, WebP q80. Fotoğrafçının adı dosyanın içine de yazılır
  (XMP: IPTC Creator, Credit Line, stokta lisansın adresi); Google Görseller
  bunu görselin yanında gösterir. Kendi fotoğrafımızda ikisi de L'Affogato.
  Yeni fotoğraf aynı adla konursa sayfa, kart ve site haritası kendiliğinden
  onu kullanır.
- **Sıralamada asıl farkı kendi fotoğraflarımız yaratır.** Renk düzenlemesi
  bir stok fotoğrafı Google için özgün yapmaz; Google görseli tanır. Köşkte
  gün ışığında çekilecek tiramisu, cold brew, frappe, İspanyol latte, chai
  latte, matcha latte, espresso ve San Sebastian fotoğrafları stokların
  yerine konmalı (aynı dosya adı, `credit` silinir).

### IndexNow (Bing, Yandex ve diğerleri)

Google dışındaki büyük motorlar IndexNow ile haber alır; hesap gerekmez.
Anahtar `public/45eddf5af665eb07607713cd177afc06.txt` dosyasında yayımlanır
(açık olması tasarım gereği). Sayfa ekleyen ya da metni değişen bir
dağıtımdan sonra:

```
npm run seo:indexnow                    # canlı site haritasındaki her adres
npm run seo:indexnow -- /rehber/x /menu  # yalnız bunlar
```

Google için Search Console'da "URL denetimi → Dizine eklenmesini iste" ve
site haritası.

### Yeni rehber eklerken

1. Semrush ile kümeyi doğrula (`phrase_these`, `phrase_related`, TR veritabanı).
   Hacim ve zorluk olmadan sayfa açma.
2. İçeriği `src/lib/seo/guide-content.ts` içine `GuideSource` şeklinde ekle.
3. `src/lib/seo/guides.ts` içindeki `ORDER` dizisine slug'ı koy.
4. Zamanlı yazıysa `publishedAt` ver ve `guides-scheduled.ts`'e ekle; `TOPICS`
   (`guides.ts`) hub'daki rafını söyler.
5. Fotoğrafını `og-pages.tsx` `GUIDE_PICTURES`'a yaz, künyesini
   `docs/MEDIA-LICENSES.md`'ye ekle.
6. `npm run test:rehber-takvimi`.

Footer ve anasayfa yeni yazıyı kendiliğinden alır (`newestGuides`).

Sitemap ve JSON-LD otomatik; ayrıca dokunmak gerekmez.

### İçerik kuralları

- İlk paragraf soruyu **doğrudan** cevaplar (40-60 kelime). "Bu yazıda ele
  alacağız" gibi girizgâh yok - featured snippet bunu almaz.
- H2'ler gerçek arama sorgusu biçiminde; en az üçü soru.
- Her sayfada en az bir **tablo** (Google tabloyu snippet olarak alır).
- **Sağlık iddiası yasak.** "Zayıflatır", "önler", "tedavi eder", "detoks" gibi
  ifadeler `build-guides.mjs` ve `tests/guides.test.ts` tarafından reddedilir.
- Rakip marka adı övücü/kıyaslayıcı biçimde kullanılmaz.
- Gövde 1.200-1.800 kelime. Daha kısası ince içerik, daha uzunu şişkin.

---

## 4. Yerel SEO

`tuzla kafe` / `tuzla cafe` (590/ay), `tuzla kahvaltı` (1.000/ay),
`tuzla gezilecek yerler` (1.300/ay), `pendik kafe` (1.300/ay) kümesi
`/ziyaret` sayfasının ve `LocalBusiness` verisinin işi.

Yapılmış olanlar: tam NAP, `geo` koordinatları, `openingHoursSpecification`,
`hasMap`, `publicTransitClosestStop`, `amenityFeature`, yakınlık bilgisi
(Marmaray 6 dk, Sabiha Gökçen 15 dk) ve yerel yer imi ("Menemenci Cumhur'un
yanı" - insanlar tarifi böyle veriyor).

**Kod dışında kalan, sizin yapmanız gerekenler:**

- Google Business Profile kaydı - NAP birebir `site.ts` ile aynı olmalı.
- Apple Business Connect, Yandex İşletmem.
- Foursquare / TripAdvisor / Zomato tutarlılığı.
- Google Search Console: `laffogato.net` alan adı mülkü DNS TXT kaydıyla
  (Vercel DNS) doğrulandı; bizimfutbol9 ve okanberk16 hesapları sahip.
  Site haritası hem `https://laffogato.net/sitemap.xml` hem eski
  `https://www.laffogato.net/sitemap.xml` (308 ile ana adrese gider) olarak
  gönderili. Bing Webmaster ve Yandex Webmaster hesapları yok: Bing'de
  "Google Search Console'dan içe aktar" iki tıklamadır; ikisine de dizine
  ekleme IndexNow ile gider.
- **Ad-adres-telefon (29 Aralık 2026):** site ile Google İşletme Profili artık
  aynı satırı yazar: köşk "Postane Mah. 29 Ekim Cad. No: 28", +90 536 429 09
  19; Marina +90 533 225 59 69 (operatör, 29 Ara 2026). İki profilde de mesaj
  (SMS) numarası telefonla aynıdır.
  Şirketin vergi levhasındaki adresi (Atatürk Cad. No: 28 İç Kapı No: 1) yalnız
  künyede, faturada ve hukuk metinlerinde durur. **Açık:** Yandex Haritalar
  hâlâ "Atatürk Cad. 26" ve +90 543 412 33 80 diyor; Yandex İşletmem'den
  düzeltilir.

---

## 5. Ölçüm

| Env değişkeni                              | Ne için                                      |
| ------------------------------------------ | -------------------------------------------- |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`     | Search Console                               |
| `NEXT_PUBLIC_BING_VERIFICATION`            | Bing Webmaster                               |
| `NEXT_PUBLIC_YANDEX_VERIFICATION`          | Yandex Webmaster                             |
| `NEXT_PUBLIC_PINTEREST_VERIFICATION`       | Pinterest                                    |
| `NEXT_PUBLIC_FACEBOOK_DOMAIN_VERIFICATION` | Meta domain doğrulama                        |
| `NEXT_PUBLIC_GTM_ID`                       | Google Tag Manager (GA4 dâhil tüm etiketler) |

Boş bırakılan doğrulama token'ı için Next.js meta etiketini hiç basmaz.

> **GTM 19 Ekim 2026'dan beri kapalı.** Google'la KVKK standart sözleşmesi
> yok, bu yüzden GTM'nin her sayfada yaptığı yurt dışına aktarımın KVKK m.9
> güvencesi de yok; hukuki metinler sitede analitik veya reklam etiketi
> kullanılmadığını söyler. `src/lib/legal/meta.ts`
> `GOOGLE_TAGS_IN_LEGAL_TEXTS` false olduğu sürece `NEXT_PUBLIC_GTM_ID` dolu
> olsa da GTM yüklenmez ve çerez bandı yalnız zorunlu ve tercih çerezlerini
> sorar (`tests/site-tags-off.test.ts`). Kodda varsayılan container yok.
> Açmak: Google standart sözleşmesi imzalanıp Kurum'a bildirildikten sonra,
> metinleri geri getiren PR'da (docs/LEGAL-REDLINES-2026-09.md §15.6).

> **Çerez rızası uygulanmıştır.** Analitik ve pazarlama çerezleri KVKK
> kapsamında açık rıza ister. Consent Mode v2 varsayılanları GTM
> konteynerinden **önce** `<head>` içinde basılır ve rızaya bağlı her sinyal
> `denied` başlar; `src/components/laffogato/cookie-consent.tsx` bandı ve
> tercih merkezini, footer'daki "Çerez Tercihleri" düğmesi de geri almayı
> sağlar. Yani GTM yüklense bile rıza verilmeden hiçbir etiket ölçüm yapamaz.
> Bunu `tests/consent.test.ts` kilitler.

---

## 6. Kontrol listesi - yeni sayfa eklerken

- [ ] `generateMetadata` ya da `metadata`: `title`, `description`,
      `alternates.canonical`
- [ ] OG + Twitter kartı (layout'tan miras alınanları yeniden bildir -
      `openGraph` segmentler arası **sığ** birleşir). Sayfanın kendi kartı
      varsa `openGraphBase()`, yoksa `openGraphDefaults()` (§2 "Paylaşım
      kartları")
- [ ] Sayfaya uygun JSON-LD + `BreadcrumbList`
- [ ] `sitemap.ts` içine giriş (dinamikse otomatik)
- [ ] Gizli kalması gerekiyorsa `robots.ts` disallow listesi
- [ ] Tek bir `h1`, ardından atlamayan başlık hiyerarşisi
- [ ] Görsellerde anlamlı `alt` (dekoratifse `alt=""`)
- [ ] İç bağlantı: en az bir ilgili sayfadan buraya link
