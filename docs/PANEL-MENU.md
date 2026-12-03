# Menü ↔ yönetim paneli bağlantısı

Kafe menüsü iki yerde yaşıyor: sitedeki **Kafe menüsü** (`menu_items`,
`/admin/menu`; site, `/masa/<kod>` QR menüsü ve uygulama buradan okur) ve
köşkün iç panelindeki ürünler (ladmin.laffogato.net, `RiosenBeq/lafmaliyet`,
`products`; maliyet, reçete, zayi/ikram ve panelin kendi QR menüsü buradan
okur). Operatörün isteği (21 Eki 2026): _"bir yerden pasif yapınca veya fiyat
değişince diğer yerlerden de değişsin"_.

## Kural: tek doğru kaynak sitedir

- Bir kalemin **satış fiyatı** ve **menüde görünüp görünmediği** sitede
  tutulur. Panel, siteye **bağlı** ürünlerinde bu iki bilginin kopyasını
  taşır ve kendi hesaplarında (maliyet yüzdesi, ikram değeri, QR menü) onu
  kullanır.
- Panelde bağlı bir ürünün fiyatı ya da menü durumu değişince panel değişikliği
  **önce siteye** gönderir, site kabul edince kendisi yazar. Site
  ulaşılamazsa panel değişikliği kaydetmez ve bunu söyler ("Siteye
  ulaşılamadı; fiyat değişmedi"): iki yer kalıcı olarak ayrışmaz.
- Ama iki yer **aynı anda** değişebilir: panelin kopyası bir ping kaçınca
  eskir, sitenin formu da başka bir sekme ya da panel değiştirdikten sonra
  açık kalmış olabilir. Eski görüntüden yapılan yazım yenisini ezmesin diye
  iki yol da gördüğünü taşır ve site yalnız o hâlâ geçerliyse yazar: panel
  `expect` gönderir (aşağıda "Çakışma: `expect` ve 409 `stale`"), sitenin
  formu yüklediği değerleri ("Sitenin formu"). Bağlantıların kısa haritası:
  `docs/PANEL-SENKRON.md`.
- Sitede değişen bir kalem panele **ping** ile bildirilir, panel yeni
  değerleri **çeker** (karaoke bağlantısıyla aynı düzen,
  `docs/PANEL-KARAOKE.md`).
- Ad, açıklama, kategori, sıra, görsel, alerjen sitede; reçete, maliyet,
  fire panelde kalır: **eşitlenmez** (iki tarafın adları bilerek farklı:
  site müşteriye Türkçe yazar, panel tedarik ve kasa adlarını kullanır).
  29 Kasım 2026'dan beri panel kalemin **adını** siteye yazabilir (aşağıda
  "Kalemin adı"); 1 Aralık 2026'dan beri **kategoriyi** de (aşağıda
  "Kalemin kategorisi"). Kendiliğinden eşitleme yine yoktur, her ad ya da
  kategori değişikliği paneldeki bir yöneticinin onayıyla gider. 30 Kasım 2026'dan beri okuma
  açıklamayı, görselin adresini, alerjenleri, etiketleri ve etkin KDV
  oranını da verir (aşağıda "İçerik alanları"); panel bunları yazmaz.

## Eşleştirme panelde tutulur

İki tarafın modeli farklı: sitede bir kalem iki boy fiyatı taşır
(`priceMinor` = M ya da tek fiyat, `priceMinorL` = L, `0` tek boy demek),
panelde her boy ayrı bir satırdır (ad + boy benzersiz). Bu yüzden eşleştirme
panelin ürün satırında durur:

| Panel `products` sütunu | Anlamı                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `siteMenuId`            | Sitedeki kalemin kimliği (`mnu-0011`), bağlı değilse `null`                                |
| `siteMenuSlot`          | Bu satır sitedeki hangi fiyat: `M` = `priceMinor` (tek boyda tek fiyat), `L` = `priceMinorL` |

`(siteMenuId, siteMenuSlot)` panelde benzersizdir. Bağlı olmayan ürün yalnız
paneldedir (Su, Damla Soda gibi), sitede olup panelde bağlısı olmayan kalem
yalnız sitededir. Eşitleme ürün **oluşturmaz**, panelin eşleştirme ekranı
iki yandaki eşsizleri listeler. Yeni kalem sitede elle ya da 29 Kasım
2026'dan beri **panelden** açılır: panel önce sitede kalemi açar
(`POST /api/panel/menu/items`, aşağıda "Kalem açma"), sonra kendi ürününü
ona bağlı açar.

Bağlama anında sitedeki değer geçerli olur (panel ürünün fiyatını ve menü
durumunu sitedekine çeker). Panelin fiyatı istenirse bağladıktan sonra panelde
fiyat değiştirilir; değişiklik siteye gider.

## Değerlerin karşılığı

- **Fiyat:** site kuruş tamsayı, panel TL. Panel → site: `Math.round(TL * 100)`;
  site → panel: `kuruş / 100`. İkisi de KDV dahil.
- **Menüde mi:** sitede `isActive` ("Satışta" / "Tükendi"). Panelde iki bayrak
  var: `active` (ürün yaşıyor; kapalıysa maliyet analizinden, reçete
  defterinden ve zayi ekranından da düşer) ve `showOnMenu` (QR menüde göster).
  - Site → panel: `isActive = false` panelde `showOnMenu = false` yapar,
    `active`'e **dokunmaz** (tükenen kalem geçicidir, analizden düşmemeli).
    `isActive = true` panelde `showOnMenu = true` ve `active = true` yapar
    (sitede satılan şey panelde emekli olamaz).
  - Panel → site: `active && showOnMenu` sitede `isActive` olur. Ürünü
    panelde "pasif" yapmak da, QR menüden kaldırmak da sitede "Tükendi"dir.
  - Bir site kalemine bağlı iki panel satırı (M ve L) aynı `isActive`'i
    paylaşır: birini menüden kaldırmak kalemi sitede gizler; panel öbür
    satırı aynı yazımda, sitenin yanıtındaki kalemle `showOnMenu = false`
    yapar (lafmaliyet `applyPushed`). Boy boy satış durumu sitede yok.
- **L fiyatı silinirse** (`priceMinorL = 0`) panelde `L` yuvasına bağlı satır
  "bağlantı kopuk" olarak işaretlenir, fiyatına dokunulmaz.
- **Kalem sitede silinirse** panel o satırların bağlantısını kaldırır ve
  eşitleme durumunda söyler.
- **Menü kimlikleri yeniden kullanılmaz.** `mnu-NNNN` atomik sayaçtan gelir
  (`createMenuItem` → `next_seq('mnu')`); silinen kalemin numarası bir daha
  verilmez. Panelin bağı, satış listesindeki satırlar ve LafPOS'un ürünü
  kimlikle durur: yeniden kullanılan bir kimlik eski bağı habersizce başka
  bir içeceğe bağlardı. Kalemi silip aynı adla yeniden açmak yeni kimlik
  verir; panelde bağ elle yeniden kurulur.

## Uçlar

Hepsi karaoke bağlantısının imzasını kullanır (`x-laf-timestamp`,
`x-laf-signature: v1=<hex>`, `src/lib/panel/karaoke-sync-core.ts`; ortak
anahtar `KARAOKE_SYNC_SECRET`, adı tarihsel: sitenin panelle **bütün**
bağlantısının anahtarıdır). Anahtar yoksa uçlar 503 döner, ping gitmez.

Kafenin kasası LafPOS okuma ve yazma uçlarını kendi anahtarıyla (`LAFPOS_SYNC_SECRET`) kullanır, yazımları olay kaydına `lafpos:<ad>` diye düşer; LafPOS'un anahtarı yalnız satış durumunu (`isActive`) yazar, fiyat yazımı 403 `forbidden`: `docs/LAFPOS.md`.

1. **Ping (site → panel).** `pub:menu` etiketini düşüren her yazım
   (`menu_items`) yanıttan sonra panele imzalı tek bir istek gönderir:

   ```
   POST https://ladmin.laffogato.net/api/menu/ping
   {"event":"menu.changed","at":"2026-10-21T10:00:00.000Z"}
   ```

   Gövdede kalem yok. Aynı istekteki ardışık yazımlar tek pinge biner, panel
   ulaşılamazsa bir kez daha denenir, yazım bundan asla etkilenmez.

2. **Okuma (panel → site).**

   ```
   GET https://laffogato.net/api/panel/menu
   GET https://laffogato.net/api/panel/menu?branch=marina
   ```

   ```json
   {
     "version": 1,
     "now": "2026-10-21T10:00:00.000Z",
     "branch": "tuzla",
     "items": [
       {
         "id": "mnu-0011",
         "name": "Espresso Macchiato",
         "categoryKey": "espresso",
         "categoryLabel": "Espresso",
         "priceMinor": 14000,
         "priceMinorL": 0,
         "isActive": true,
         "onMenu": true,
         "sortOrder": 6,
         "updatedAt": "2026-10-20T08:00:00.000Z",
         "taxRatePct": 10,
         "image": "https://pub-….r2.dev/img/6f1c2a9d3b40e1a2.webp",
         "desc": "Espresso üzerine bir kaşık süt köpüğü.",
         "allergens": ["sut"],
         "tags": []
       }
     ],
     "homeBranch": "tuzla",
     "categories": [
       { "key": "matcha", "label": "Matcha Bar" },
       { "key": "espresso", "label": "Espresso" }
     ],
     "writes": { "expect": true, "branch": true, "branchPrice": true, "create": true,
                 "name": true, "listed": true, "createBranches": true, "archive": true,
                 "category": true, "homeBranchPrice": true }
   }
   ```

   21 Kasım 2026'dan beri okuma **bir şubenindir** (aşağıda "Şube"):
   `isActive` o şubede satılıyor mu, `onMenu` sitenin kendi "Menüde" bayrağı
   (her şube), `updatedAt` kalemin ve şubenin kendi damgasından geç olanı;
   `branch` hangi şube olduğunu söyler. `?branch=` yoksa çağıranın şubesi:
   panel Tuzla, LafPOS `LAFPOS_BRANCHES` (varsayılan Marina).

   23 Kasım 2026'dan beri Tuzla dışındaki bir şubenin okumasında
   `priceMinor` / `priceMinorL` o şubede **şu an geçerli** fiyattır; her
   kalemde yanında taban fiyat (`basePriceMinor`, `basePriceMinorL`) ve
   şubenin kendi fiyatının başladığı an (`priceFrom`, taban geçerliyse
   `null`), en üstte şubenin bir sonraki fiyat anı (`nextPriceAt`, yoksa
   `null`) durur. Panelin okumasında, hangi şube için olursa olsun, en üstte
   bütün şubelerin fiyat satırları da gelir (`branchPrices`). Tuzla'nın
   okuması (şube söylemeyen panel) eskisi gibidir: kalemler aynı on alan,
   taban fiyat. Ayrıntı aşağıda "Şube fiyatı". 3 Aralık 2026'dan beri
   taban, anı gelmiş zamanlı Tuzla fiyatıdır (aşağıda "Tuzla'nın zamanlı
   fiyatı"); Tuzla'nın okumasında da `nextPriceAt` gelir (ekleme).

   29 Kasım 2026'dan beri en üstte iki alan daha (iki anahtarla da; ekleme,
   `version` 1 kalır): `homeBranch` uygulamanın ve webin şubesi
   (`HOME_BRANCH`, `"tuzla"`), `categories` sitenin menü kategorileri
   `[{key, label}]`, menünün sırasıyla (`MENU_CATEGORY_KEYS`; panelin yeni
   ürünü sitenin kategorisini buradan seçtirir). `writes.create`: kalem açma
   ucu var (aşağıda "Kalem açma"); bir istek alanı değil, uçtur.

   30 Kasım 2026'dan beri her kalemde beş içerik alanı daha (S2; iki
   anahtarla da, her şubede; ekleme, `version` 1 kalır): `taxRatePct`,
   `image`, `desc`, `allergens`, `tags`. Anlamları ve boş kuralları aşağıda
   "İçerik alanları".

   30 Kasım 2026'dan beri (S4) her kalemde en sonda `archived` (iki
   anahtarla da, her şubede; ekleme, `version` 1 kalır): yalnız menüden
   kaldırılmış kalemde `true`; böyle kalem `onMenu: false`, `isActive: false`
   okunur, bayrağı ne derse desin (eski okuyucu onu sitenin menüden
   kaldırdığı kalem sayar). `writes.archive`: yazım `archived`'ı kabul eder.
   Aşağıda "Menüden kaldır".

   1 Aralık 2026'dan beri (S5) `writes.category`: yazım var olan kalemin
   `categoryKey`'ini de kabul eder (ve `expect.categoryKey`'i). Kalem
   biçimi aynıdır; yalnız bayrak eklendi. Aşağıda "Kalemin kategorisi".

   Bütün kalemler, satışta olmayanlar da (panel bağlıyı gizlemek için onu da
   görmeli). `writes` yazma ucunun ilk sürümden sonra kabul ettiği isteğe
   bağlı alanların duyurusudur (yetenek bayrağı, 28 Eki 2026): yazma şeması
   katı olduğundan bilinmeyen alan 400'dür, panel `expect`'i ancak son
   çekmesinde `writes.expect` gördüyse gönderir. Yeni bir isteğe bağlı alan
   aynı değişiklikte buraya eklenir; `version` değişmez. `Cache-Control: no-store`. Site veritabanından yalnız yanıtın
   sütunlarını okur (`listMenuItemsForPanel`: sekiz satış sütunu ve 30 Kas
   2026'dan beri dört kısa içerik sütunu; `categoryLabel` sitenin kendi
   etiketidir), fotoğrafları (`image`, kalem başına 2 MB'a kadar data URL)
   liste sorgusunda hiç okumaz, yalnız adreslerini ("İçerik alanları");
   yazma ucu da öyle. `now` okumadan **önce** alınır
   (sipariş ucu gibi): okuma sürerken başlayan bir yazımın `updatedAt`'i
   `now`'dan sonra düşer, liste o yazımdan yeni sayılmaz. Pencere daralır ama
   kapanmaz: `updatedAt` yazım veritabanına gitmeden sunucuda damgalanır;
   `now`'dan hemen önce damgalanıp okumadan sonra işlenen bir yazım
   (milisaniyeler) listede eski değeriyle görünebilir, panelin sonraki
   çekmesi düzeltir.

3. **Yazma (panel → site).**

   ```
   POST https://laffogato.net/api/panel/menu
   {"id":"mnu-0011","priceMinor":14500,"actor":"Selin"}
   ```

   `priceMinor`, `priceMinorL`, `isActive` alanlarından en az biri; olmayana
   dokunulmaz. Kurallar sitenin kendi formununkiyle aynı
   (`src/lib/panel/menu-link-core.ts`): fiyatlar kuruş tamsayı, M fiyatı
   0'dan büyük (0 ₺ bedava kahve demek), L `0` ise kalem tek boydur; üst
   sınır katalogunki (`CATALOG_MONEY_MAX_MINOR`). `actor` panel
   kullanıcısının adıdır (en çok 80 karakter), olay kaydına `panel:Selin`
   diye yazılır ve "Asil yönetim paneli · Selin" diye görünür (30 Kas
   2026'ya dek "Yönetim paneli · Selin"; kayıt değeri aynı; LafPOS'unki
   `lafpos:Selin`, "LafPOS · Selin"). İsteğe bağlı `expect` için aşağıdaki
   "Çakışma" bölümüne bak. Yanıt kalemin yeni hâli (`{"item": {...}}`,
   okumadaki biçim). Hatalar:

   | Durum | Gövde                            | Ne zaman                                                                   |
   | ----- | -------------------------------- | -------------------------------------------------------------------------- |
   | 400   | `{"error":"invalid","field"}`    | Alan kurala uymuyor ya da hiçbiri yok (`expect` bozuksa `field: "expect"`) |
   | 401   | `{"error":"unauthorized"}`       | İmza yok, yanlış ya da 5 dakikadan eski                                    |
   | 400   | `{"error":"invalid","field":"branch"}` | `branch` bozuk ya da sitenin bilmediği bir şube                      |
   | 403   | `{"error":"forbidden","field"}`  | LafPOS'un anahtarıyla fiyat yazımı (`docs/LAFPOS.md`; `field`: `priceMinor`, `priceMinorL`, `branchPrice`, `name`, `categoryKey`, `listed` ya da `archived`); `field: "branch"`: anahtarın şubesi değil |
   | 404   | `{"error":"not_found"}`          | Kalem sitede yok (silinmiş)                                                |
   | 409   | `{"error":"single_size"}`        | Kalem tek boy, istek L fiyatı veriyor                                      |
   | 409   | `{"error":"stale","item":{...}}` | `expect` tutmuyor: alan sitede bu arada değişti; `item` güncel             |
   | 409   | `{"error":"site_closed","item":{...}}` | LafPOS menüden kalkmış (`onMenu: false`) kalemi açmak istedi; hiçbir şey yazılmadı |
   | 409   | `{"error":"not_listed","item":{...}}` | `isActive: true` kalemi listelemeyen bir şubede: LafPOS'un anahtarı ya da şube söylemeyen panel (S3b, aşağıda "Kalemin şubeleri"); hiçbir şey yazılmadı |
   | 409   | `{"error":"archived","item":{...}}` | Panel menüden kaldırılmış kalemi `isActive: true` ile açmak istedi: önce `archived: false` (aşağıda "Menüden kaldır"); hiçbir şey yazılmadı |
   | 400 / 409 | `listed` hataları | Aşağıda "Kalemin şubeleri" › Yazım |
   | 400 / 409 | `archived` hataları | Aşağıda "Menüden kaldır" (geri koymada aynı ad: 409 `duplicate_name`) |
   | 400 / 403 / 409 | `categoryKey` hataları | Aşağıda "Kalemin kategorisi" (bozuk ya da sitenin bilmediği anahtar: 400; kasanın anahtarı: 403; `expect` tutmuyor: 409 `stale`) |
   | 400 / 409 | `branchPrice` hataları | Aşağıda "Şube fiyatı" |
   | 413   | `{"error":"too_large"}`          | Gövde 4 KB'tan büyük                                                       |
   | 503   | `{"error":"not_configured"}`     | Anahtar yok                                                                |
   | 503   | `{"error":"unavailable"}`        | Veritabanı okunamadı ya da yazılamadı                                      |

   **L boyunu yalnız site açar** (23 Eki 2026). Kalem sitede tek boyken
   (`priceMinorL` 0) `priceMinorL > 0` taşıyan istek 409 `single_size` ile
   reddedilir ve hiçbir alanı yazılmaz (aynı istekteki M fiyatı da): panelin
   kopyası bayatken işletmecinin sitede kapattığı L boyu panelden yeniden
   açılamaz. `priceMinorL` göndermeyen ya da `0` gönderen istek, L'si açık
   kalemin L fiyatını değiştiren istek eskisi gibi geçer; işletmeci L'yi bu
   arada sitede açtıysa istek de geçer. Panel 2xx dışı her yanıtı ret sayar
   ve değişikliği kaydetmez; sonraki çekmede L yuvası "bağlantı kopuk" olur.

   Site yazımı yalnız bu üç sütuna yapar (`setMenuItemSaleFields`, tek UPDATE),
   olay kaydına yazar ve `pub:menu` önbelleğini düşürür: sitenin menüsü ve
   `/masa` QR menüsü yeni fiyatı hemen gösterir; uygulamanın menü yanıtı
   CDN'de en çok 2 dakika eski kalır (`s-maxage=60`,
   `stale-while-revalidate=60`, 6 Kas 2026; üstüne uygulamanın kendi önbelleği,
   `docs/API-MOBILE.md` "Tazelik penceresi"). Yazım ping de üretir; panel
   çektiğinde değerler zaten aynıdır, döngü olmaz.

### Çakışma: `expect` ve 409 `stale` (28 Eki 2026)

Panelin site kopyası eski olabilir (ping kaçtı, kart çekmeden önce açıldı).
Eski kopyadan yapılan yazım, işletmecinin sitede az önce yaptığı fiyatı ya da
Tükendi'yi geri alırdı. Bu yüzden panel, site `writes.expect` duyurduysa
yazdığı her alanın kopyasındaki değerini `expect` olarak gönderir
(lafmaliyet `src/lib/site-menu/push.ts` `buildPushBody`):

```
POST https://laffogato.net/api/panel/menu
{"id":"mnu-0011","priceMinor":14500,"actor":"Selin","expect":{"priceMinor":14000}}
```

`expect` `{priceMinor?, priceMinorL?, isActive?}`; değerler kuruş tamsayı
(0 dahil: kopyada okunan değerdir, yeni fiyat değil) ve boolean. Site sırayla:

1. Gövdeyi ayrıştırır (bozuk `expect` → 400 `field: "expect"`; panel bunu,
   bayrağı duyurup geri alınmış bir sitenin `field: "body"`'si gibi, bir kez
   `expect`'siz yeniden dener).
2. Kalemi okur (yoksa 404 `not_found`).
3. L boyu açma kuralı (409 `single_size`).
4. Yalnız **değişen** alanları bulur. Değişen alan yoksa bugünkü gibi 200 ve
   kalem (eski `updatedAt`) döner, `expect`'e bakılmaz: panelin "zaten
   tükendi" dalı buna dayanır.
5. Değişen bir alanın `expect`'i sitedekini tutmuyorsa hiçbir şey yazılmaz:
   **409** `{"error":"stale","item":{...}}`, `item` kalemin şimdiki hâli
   (okumadaki biçim). Panel o an menüyü yeniden çeker ve "Bu ürün sitede bu
   arada değişti" der. Yalnız yazılacak alanların `expect`'i denetlenir;
   L okumadaki gibi karşılaştırılır (tek boy 0).
6. Tutuyorsa UPDATE, `expect`'i olan sütunlara koşulludur (okunan değerde
   kaldıysa). Okuma ile yazım arasına başka bir yazım girdiyse satır
   etkilenmez ve yanıt yine 409 `stale` (güncel kalemle); kalem bu arada
   silindiyse 404.

`expect`'siz istek (eski panel, LafPOS) bugünkü gibi koşulsuz yazılır.
Kurallar `staleSaleFields` ve `saleWriteGuard`'da
(`src/lib/panel/menu-link-core.ts`), testleri `tests/panel-menu-link.test.ts`
ve `tests/db-integration-panel-menu.test.ts`.

### Sitenin formu (28 Eki 2026)

`/admin/menu/<id>/duzenle` formu kalemin fiyatlarını ve "Menüde göster"ini
açıldığı andaki değerleriyle taşır (gizli `loadedPriceMinor`,
`loadedPriceMinorL`, `loadedIsActive`; `src/lib/admin/menu-sale-guard.ts`).
Kaydederken (`updateMenuItem`):

- formda **dokunulmayan** satış sütunu UPDATE'e hiç girmez: form açıkken
  panelden, LafPOS'tan ya da başka bir sekmeden yapılan Tükendi ya da fiyat
  değişikliği yerinde kalır;
- **dokunulan** sütun yalnız satır hâlâ yüklenen değeri taşıyorsa yazılır
  (listedeki tek dokunuş ve toplu Tükendi'nin deseni). Taşımıyorsa kayıt
  bütünüyle reddedilir: "Bu kalem bu arada değişti (köşkün paneli, kasa ya
  da başka bir sekme); değişikliklerin kaydedilmedi. Sayfayı yenile."
- Ad, açıklama, görsel, etiket ve öteki alanlar bugünkü gibi yazılır.
  "Fiyat değişti" işareti (`menuPricesChangedAt`) yalnız bu kayıt bir fiyatı
  gerçekten yazdıysa düşer.

- **Kategori ve Sıra** (1 Ara 2026, S5): panel kategoriyi de yazdığı için
  form kalemin kategorisini ve Sırasını da yüklediği değerle taşır (gizli
  `loadedCategoryKey`, `loadedSortOrder`). İkisine de dokunulmamışsa çift
  UPDATE'e girmez: form açıkken panelin yaptığı taşıma, formun eski
  görüntüsüyle geri alınmaz. Dokunulmuşsa yalnız satır hâlâ yüklenen
  kategorideyse yazılır; değilse kayıt aynı "Bu kalem bu arada değişti"
  uyarısıyla reddedilir. (Ad için aynı açık sürüyor: form adı koşulsuz yazar.)

Bu değişiklik yayına çıkmadan önce açılmış bir sekme gizli alanları
göndermez; onun kaydı eskisi gibi bütün satırı yazar. Kurallar `tests/menu-sale-guard.test.ts`,
gerçek Postgres'e karşı `tests/db-integration-panel-menu.test.ts`.

## İçerik alanları: KDV, görsel, açıklama, alerjen, etiket (30 Kas 2026)

Panel menüyü kopyasında tutar ve ileride kasaya geçirir (Asil yönetim
panelinin deposunda `docs/planlar/kasa-menu-panelden.md` §8.3, S2); bunun
için okuma her
kalemde beş alan daha verir. **Yalnız ekleme:** eski on alanın (ve şube
okumasındaki üç fiyat alanının) hiçbiri değişmedi, silinmedi, yeniden
adlandırılmadı; yeni alanlar onların ardındadır ve `version` 1 kalır.
Okumanın iki okuyucusu da sürümü tam 1 ister ve tanımadığı alanı atar
(panel `src/lib/site-menu/schema.ts`: `z.literal(1)`, katı olmayan
`z.object`; LafPOS `server/sync/laffogato-link.ts`
`unknownSiteListVersion`, yalnız bildiği alanları seçer): sürüm 2 sahadaki
her paneli ve kasayı durdururdu. İki anahtarla da (panel, LafPOS), her
şubede, okumada ve her yazım yanıtının `item`'ında (kalem açma dahil) aynı
görünüm (`toPanelMenuItem`).

| Alan | Anlamı | Kaynak | Yoksa |
| --- | --- | --- | --- |
| `taxRatePct` | Fiyatın içindeki KDV oranı, tam sayı yüzde (fiyat KDV dahil, oran tutarı değiştirmez) | `menuItemTaxRate(kalem, settings.taxRates)`: kalemin kendi oranı, yoksa Ayarlar › Vergi'nin menü oranı, o da geçersizse yasal %10. Siparişin satırına yazılan, fişin, e-Arşiv faturasının ve uygulamanın gösterdiği oranla aynı işlev | Çözülemezse `null` (bugün hep sayı; kalem açma yanıtında ayar okunamazsa kalemin kendi oranı ya da `null`) |
| `image` | Görselin **adresi**: müşteri menüsünün bastığıyla aynı (`servedImage`) | R2'deki ya da paketteki adres olduğu gibi (`https://…`, `/menu/…`); R2'ye taşınmamış, satırda data URL duran fotoğraf `/gorsel/menu/<id>?v=<damga>` (damga fotoğrafın özeti, `imageVersion`) | `null`. Veri (`data:`) asla gitmez; adres olmayan bir değer ya da 2048 karakterden uzunu da `null` |
| `desc` | Müşteriye görünen açıklama (tek dil, Türkçe; `menu_items.desc`) | Sütun olduğu gibi | Boşsa `null` |
| `allergens` | TGK Ek-1 alerjen grupları, `src/lib/menu/allergens.ts` anahtarları, o listenin sırasıyla | `normalizeMenuAllergens` | `[]`. **Dikkat:** "henüz girilmedi" (`null`) ile "hiçbiri yok" (`[]`) burada ayrılmaz; müşteri menüsü ve uygulama ayırır |
| `tags` | Uygulamanın etiketleri (`signature`, `new`, `iced`, `nuts`) | Sütun olduğu gibi (metin olmayan atılır) | `[]` |

**Ayarda menü oranı değişince ping.** Kendi oranı olmayan kalemin
`taxRatePct`'i Ayarlar › Vergi'nin menü oranıdır; o oran değişince hiçbir
kalemin `updatedAt`'i oynamaz ve ayar yazımı `pub:site`'ı düşürür,
`pub:menu`'yü değil, yani veri katmanının kancası ping atmaz.
Bu yüzden `updateSettings` (`src/lib/admin/store.ts`, ayarların tek yazım
yolu) kayıttan önce ve sonra menü oranını `menuItemTaxRate` ile okur ve
**yalnız o oran gerçekten değiştiyse** var olan `menu.changed` pingini
atar (`pingPanelMenu`). Aynı oranla kayıt, ürün ya da karaoke oranı ve
başka ayar alanları ping atmaz; etiket haritası ve kasaların menü işareti
(`readPosMenuMarker`, yalnız `pub:menu`) değişmedi. Ping en iyi çabadır:
hata verirse kayıt durur; kaçarsa panel bir sonraki kendi çekmesinde
(sayfa açılışı, günlük iş, elle eşitleme) yeni oranı alır. Kayıttan önceki
oran okunamazsa kayıt sürer ve ping yine gider
(`tests/sube/settings-menu-rate-ping.test.ts`).

**Görselin verisi veritabanından da çıkmaz.** Okuma sık (panelin her pingi,
iki kasanın okuması) ve R2'ye taşınmamış fotoğraf satırda 2 MB'a kadar data
URL'dir (26 Kas 2026'da Neon'un aktarım kotası bunlarla doldu;
`docs/GORSEL-DEPOSU.md`). `src/lib/admin/menu-panel-images.ts` iki küçük
sorgu atar: adres olarak saklananları (`/…`, `h…`/`H…`: `http(s)`'in her
yazılışı) okur; data URL taşıyanların (`data:image/…`) yalnız kimliğini ve
`updatedAt`'ini. Üç süzgeç de büyük-küçük harfe **duyarlı** `LIKE`'tır
(veri katmanının `.like()`'ı), `ILIKE` değil: UTF8 veritabanında `ILIKE`
eşleştirmeden önce bütün değeri küçük harfe çevirir, yani her okuma her
data URL'i baştan sona üç kez okurdu (yerel Postgres 16'da 25 × 164 KB
data URL'le iki sorgu ~62 ms, `LIKE` ile ~2 ms; aynı satırlar). `data:image/`
öneki her yazımda küçük harfle yazılır ve her okuyucu onu küçük harfle tanır
(`isDataImage`); `HTTPS://…` gibi büyük harfli adres de `H%` ile gelir,
`panelImageAddress` adres olmayanı atar. Damga (id, `updatedAt`)
başına bir kez okunur ve Data Cache'te kalır (`presentationCache`; fotoğraf
kaydı `updatedAt`'i değiştirir, anahtar da değişir; günlük `revalidate`
güvenlik ağı). Önbellek kapalıyken (`LAF_DATA_CACHE=off`, testler) her okuma
data URL'li kalemleri tek tek okur, müşteri menüsünün her okuması gibi.

**Yanıt boyutu** (`tests/sube/panel-menu-content.test.ts`, 150 kalemlik
gerçekçi menü: %60 R2 adresi, %20 data URL'li fotoğrafın yolu, %20
görselsiz; açıklamalar 0-80 karakter): eski 33.449 bayt, yeni 59.214 bayt
(+25.765, ×1,77). Görseller veri olarak gitseydi yalnız bugünkü 25 data URL
4,1 MB ederdi.

**Yazım bunları almaz.** `POST /api/panel/menu`'nün şeması katıdır: beş
alandan biri gelirse 400 `invalid` ve hiçbir şey yazılmaz; `writes`'a yeni
bayrak eklenmedi. Görselin panelden yazımı ayrı iştir.

## Kalem açma: panelden (29 Kas 2026)

Sahip panelde (ladmin) ürün ekledi, kasaya yansımadı: panel ürünü yalnız kendi
veritabanında açıyordu, kasa ise menüyü siteden alır. Artık panel yeni ürünü
önce sitede açar, sonra kendi ürününü ona bağlı açar (lafmaliyet tarafı ayrı
PR). Panel bu yolu yalnız okumada `writes.create` gördüyse önerir.

```
POST https://laffogato.net/api/panel/menu/items
{"requestId":"7f9c2b1e-4d3a-4c5b-9e8f-0a1b2c3d4e5f","actor":"Selin","name":"Fıstıklı Latte",
 "categoryKey":"espresso","priceMinor":19000,"priceMinorL":21000,"taxRatePct":null,"onMenu":true}
```

- **Yalnız panelin anahtarı.** İmza menü ucununki. Kasanın anahtarı (önceki
  değeri de) imzası doğrulandıktan sonra 403 `{"error":"forbidden"}`: gövde
  ayrıştırılmaz, veritabanından hiçbir şey okunmaz. Panelin anahtarı yoksa
  503 `not_configured`. Gövde en çok 4 KB (413).
- **Şema katı** (`src/lib/panel/menu-create-core.ts`; bilinmeyen alan 400,
  `field` o alanın adı):

  | Alan | Kural |
  | --- | --- |
  | `requestId` | UUID, zorunlu; panelin ürettiği, pencere açıkken sabit. Küçük harfe çevrilir |
  | `actor` | 1–80, kırpılır; olay kaydına `panel:<ad>` |
  | `name` | 1–120, kırpılır (sitenin formu gibi) |
  | `categoryKey` | Sitenin kategorilerinden biri (`categories`) |
  | `priceMinor` | Kuruş tam sayı, 0'dan büyük, en çok `CATALOG_MONEY_MAX_MINOR` |
  | `priceMinorL` | İsteğe bağlı, kuruş; `0` (varsayılan) tek boy |
  | `taxRatePct` | İsteğe bağlı; `null` (varsayılan) menünün oranı, yoksa 0–100 tam sayı (sitenin `isTaxRate` kuralı) |
  | `onMenu` | İsteğe bağlı, varsayılan `true`; `false` taslak açar (menüde görünmez) |
  | `desc` | İsteğe bağlı, en çok 500, kırpılır |
  | `branches` | İsteğe bağlı (S3b), bilinen şube anahtarları, en az bir; aşağıda |

- **Kalem sitenin kendi çekirdeğiyle açılır** (`createMenuItem`): kimlik
  menünün sayacından (`next_seq('mnu')`), görsel yok, etiket yok, alerjen
  `null` ("girilmedi"), renk formun varsayılanı (`cream`), sahne yok, sıra
  kategorinin sonu (en büyük Sıra + 1; boş kategoride 0). `onMenu` ise fiyat
  listesi işareti (`menuPricesChangedAt`) düşer, sitenin formundaki gibi.
  Yazım `pub:menu`'yu veri katmanında düşürür: site, `/masa` QR menüsü ve
  uygulama kalemi gösterir, panele ping gider, kasaların menü işareti oynar.
  Olay kaydı `create`, `panel:<ad>`, verisinde `requestId` ve kapatılan
  şubeler (`closedBranches`).
- **Kalem ana şubenindir** (29 Kas 2026, sahibin kararı: her şube kendi
  ürününü ekler, yalnız Tuzla köşkü site ve uygulamayla uyumludur): açılışın
  hemen ardından `SITE_BRANCHES`'taki öteki her şubede, taslakta da, kalem o
  şubenin menüsünde **yok** yazılır (30 Kas 2026'dan beri listesiz satır,
  `writeBranchNotListed`: `listed = false`; önce "Tükendi" satırıydı ve
  Marina'nın Tükenenler listesini dolduruyordu; aşağıda "Kalemin şubeleri").
  Her deyim kendi başına işlendiği için aynı işlemde değil. S3b'den (30 Kas
  2026) beri Marina'nın kasası onu kendi "Satışa aç"ıyla **açamaz** (409
  `not_listed`); panel orada `listed` ile listeler (aşağıda "Kalemin
  şubeleri"). Satır yazılamazsa kalem yine açılmış sayılır (201), hata
  günlüğe düşer ve yanıt `otherBranchesClosed: false` der; `branches`'sız
  açılışın tekrarı (200) satır yazmaz.
- **`branches`** (S3b, 30 Kas 2026; okumada `writes.createBranches`):
  isteğe bağlı, kalemin menüsünde olacağı şubeler, ör. `"branches":
  ["marina"]`. Her biri `SITE_BRANCHES`'tan, en az bir (boş dizi, bilinmeyen
  şube, dizi olmayan değer 400 `field: "branches"`; tekrar bir kez sayılır).
  Verilmezse bugünkü gibi ana şube (`HOME_BRANCH`). Verilirse adı geçmeyen
  **her** bilinen şubede, ana şube dahil, listesiz satır yazılır
  (`branchesNotListedAtOpen`). Ana şubede listesiz olacak, menüde açılacak
  kalem önce **taslak** açılır, Tuzla'nın satırı yazıldıktan sonra menüye
  konur (`{isActive: false}`'a koşullu): Marina'ya özel kalem webde ve
  şubesiz uygulamada bir an bile görünmez. Tuzla'nın satırı yazılamazsa
  kalem taslak kalır (yanıtta `onMenu: false`, `otherBranchesClosed:
  false`, günlükte satır). Fiyat listesi işareti (`menuPricesChangedAt`,
  Tuzla'nın basılı listesi) yalnız kalem ana şubenin menüsündeyse düşer.
  Olay kaydında `branches` da durur. Tekrar (aynı `requestId`, 200) kendi
  gövdesindeki `branches`'a değil, ilk açılışın olay kaydındakine bakar:
  ilk açılışın listesiz yazmak isteyip **hiç satır yazamadığı** şubeye
  listesiz satırı şimdi yazar (`fillNotListed`; olay kaydı `update`,
  verisinde `closedBranches` ve `requestId`). Satırı olan şubeye dokunmaz,
  başka hiçbir şey yazmaz (taslak taslak kalır); satırların hepsi yerindeyse
  tekrar hiçbir şey yazmaz. `branches`'sız açılışın tekrarı bugünkü gibi
  satır yazmaz.
- **P5 için:** yanıtta `otherBranchesClosed: false` ya da `item.branches`
  istenen şubelerden fazlaysa (bir satır yazılamadı) panel kalemi menüye
  koymadan önce aynı `requestId`'yle açılışı yeniden dener ya da fazla
  şubeye `{id, branch, listed: false}` yazar. Yoksa sonraki "menüye geri
  koy" kalemi satırı olmayan şubede (Tuzla ise webde ve şubesiz uygulamada
  da) açar.
- **Yanıt** 201 `{"item": {...}, "created": true, "otherBranchesClosed": true}`;
  `item` okumadaki biçim (Tuzla'nın, panelin okuması).
- **Aynı ad.** Sitede aynı adı taşıyan bir kalem varsa (menüden kaldırılmış
  kalem sayılmaz, 30 Kas 2026, "Menüden kaldır"; Türkçe büyük / küçük
  harf, i ailesi ve boşluk farkı gözetmeden, `menuNameKey`; menüde olmayan
  kalem de sayılır) kalem açılmaz:
  - o kalemin `create` olay kaydı **aynı `requestId`**'yi taşıyorsa istek
    ilk denemenin tekrarıdır (yanıtı kaybolmuş): 200
    `{"item": {...}, "created": false}`, hiçbir şey yazılmaz (`branches`'la
    açılmışsa eksik listesiz satır dışında, yukarıda);
  - değilse 409 `{"error":"duplicate_name","item":{...}}`.
- **Göç yok (bilerek).** Tasarım belgesi `requestId`'yi `menu_items`'ta
  benzersiz bir sütunda (`createdRequestId`) istiyordu; canlı sitede şema
  değişikliği gereksiz risk sayıldı. Tekrar güvenliği olay kaydı ve aynı ad
  kuralıyla sağlanır. Bunun bedeli: aynı istek **aynı anda** iki kez gelirse
  (ilki daha yazılmadan) iki kalem açılabilir; panel aynı pencereden ancak
  zaman aşımından (8 sn) sonra yeniden gönderir. Olay kaydı yazılamamışsa
  tekrar 409 alır; panel bunu, sonucu bilinmeyen bir denemenin ardından
  "ilk denemede açılmış" sayar ve dönen kaleme bağlar.
- Öteki hatalar: 400 `{"error":"invalid","field"}` (bozuk gövde
  `field: "body"`), 401, 503 `unavailable`.

Testler `tests/sube/menu-items-route.test.ts` (uç, veri katmanı taklit) ve
`tests/sube/menu-items-db.test.ts` (`TEST_DATABASE_URL` ile gerçek Postgres:
uygulamanın ve sitenin menüsünde görünme).

## Kalemin adı: panelden (29 Kas 2026)

Sahip (29 Kas 2026): ModPOS'taki (İngilizce) adlar sitede ve uygulamada da
olsun, kasa da adı siteden aldığı için üçü uyumlu olur. Boy adın parçası
değildir ("Iced Americano"; M ve L kalemin boyudur). Panel bunu ürün kartındaki
"Sitedeki adı" ve Site menüsü'ndeki toplu "Adları uygula" ile yapar (lafmaliyet
tarafı ayrı PR; önizleme ve geri alma orada). Panel bu yolu yalnız okumada
`writes.name` gördüyse önerir.

```
POST https://laffogato.net/api/panel/menu
{"id":"mnu-0022","name":"Iced Americano","actor":"Selin","expect":{"name":"Buzlu Americano"}}
```

- **Aynı uç, yeni alan.** `name` öteki satış alanları gibi isteğe bağlıdır;
  fiyat ve durumla aynı istekte de gelebilir (tek `UPDATE`). Kural sitenin
  formununki: kırpılır, 1–120 karakter (bozuksa 400 `field: "name"`).
  `branchPrice` ile birlikte gelmez (400 `field: "branchPrice"`).
- **Yalnız panelin anahtarı.** Kasanın anahtarı 403
  `{"error":"forbidden","field":"name"}`; kalem okunmaz. Ad her şubenindir:
  site, uygulama ve bütün kasalar okur.
- **Yalnız farklı ad yazılır** (harf büyüklüğü fark eder: "Iced latte" →
  "Iced Latte" değişikliktir); aynı ad 200 ve kalem olduğu gibi, olay kaydı
  yok.
- **`expect.name`** fiyatlardaki gibi: sitede ad panelin gördüğünden başkaysa
  409 `stale` (güncel kalemle); yazım eski ada koşulludur, arada yazılan ad
  geri alınmaz.
- **Aynı ad.** Başka bir kalem (menüde olmayan dahil; 30 Kas 2026'dan beri
  menüden kaldırılmış olan hariç, "Menüden kaldır") aynı adı taşıyorsa
  (kalem açmadaki `menuNameKey`: Türkçe harf, i ailesi ve boşluk farkı
  gözetmeden) 409 `{"error":"duplicate_name","item":{...},"same":{"id","name"}}`,
  hiçbir şey yazılmaz. Kalemin kendi adının yazımı düzeltilebilir.
- **Fiyat değildir:** yalnız ad değişince fiyat listesi işareti
  (`menuPricesChangedAt`) düşmez. Yazım `pub:menu`'yu düşürür: site, `/masa`
  QR menüsü ve uygulama yeni adı gösterir, panele ping gider, kasalar menüyü
  yeniden çeker. Olay kaydı `update`, `panel:<ad>`, verisinde `name` ve
  `previousName`.
- **Uygulama sözleşmesi değişmez:** `/api/mobile/v1` aynı biçimde, yalnız
  değer değişir. Geçmiş siparişler satırlarındaki adı korur.

Testler `tests/sube/menu-rename-route.test.ts` (uç ve çekirdek, veri katmanı
taklit).

## Alkollü ad ve açıklama yazılamaz (LM-S4, 2 Aralık 2026)

Uygulama App Store'da 4+ yaş derecesinde ve katalogda alkol yok (lafmobil karar
24 Eyl 2026). `GET /api/mobile/v1/menu` ve `/shop` sitenin sakladığını süzgeçsiz
yayınlar, kasa da menüsünü aynı herkese açık uçtan kurar; bu yüzden kural
yazımdadır, okumada değil: alkollü bir ürünü anlatan ad ya da açıklama menüye ve
mağazaya hiçbir yoldan yazılmaz (`src/lib/menu/alcohol-core.ts`).

- **Kalem açma** (`POST /api/panel/menu/items`): `name` ya da `desc` alkollü bir
  ürünü anlatıyorsa 400 `{"error":"invalid","field":"name"}` (ya da `"desc"`),
  aynı yanıtta Türkçe `message`; hiçbir şey okunmaz ya da yazılır. Sıra: imza ve
  anahtar (kasanın anahtarı yine 403), gövde, **alkol**, menü, aynı ad.
- **Ad yazımı** (`POST /api/panel/menu` `name`): yeni ad alkollüyse 400
  `{"error":"invalid","field":"name"}` + `message`, hiçbir şey yazılmaz. Yalnız
  **değişen** ad okunur: panel adı fiyatla aynen gönderirse ya da yalnız fiyat ve
  durum yazarsa alkollü adlı eski bir kalem kilitlenmez; adı temiz bir adla
  düzeltmek serbesttir.
- **Yeni hata kodu yok.** Panel ve kasa yeni bir kod bilmez: 400 `invalid` ve
  `field` zaten tanınan biçimdir. Panelin bugünkü metni (lafmaliyet
  `createFailureMessage` / `renameFailureMessage`) `field` adına göre sabit bir
  cümle yazar ("Site değeri kabul etmedi (sitedeki ad…)", "Site adı kabul
  etmedi (1–120 karakter)"); sitenin Türkçe `message` alanını okumaz. Panel
  tarafında bu alanı göstermek ayrı, küçük bir iştir (sözleşmeyi bozmaz).
- **Sitenin formları** (menü formu, mağaza sihirbazı, ürün CSV'si) aynı
  kuralı alanın altında söyler: "Alkollü ürün menüye eklenemez: uygulama
  App Store'da 4+ yaş derecesinde. ("viski")" (mağazada "mağazaya"). Menü
  formunda `name` ve `desc`, mağazada `name`, `desc` ve `brand`. Var olan kayıt
  yalnız bu alanlardan biri **değişirse** denetlenir.
- **Liste dardır** (yanlış pozitif kasayı ve paneli kilitler): alkol, alkollü,
  likör, liqueur, rom, rum, viski, whisky, whiskey, votka, vodka, gin, şarap,
  wine, bira, beer, baileys, kahlua, rakı, tekila, tequila, şampanya,
  champagne, prosecco, aperol, martini, konyak, cognac, brandy, "irish
  coffee" (ve alcohol / alcoholic). Sözcük sınırlıdır ("Roma", "Ginger",
  "Biraz", "Rumeli", "rakım" geçer; "viskili", "likörlü" yakalanır). Listede
  **olmayanlar:** amaretto, irish cream, mojito, marsala, "cin" (şurup ve
  alkolsüz içecek adları, "Çin", "cinnamon"). "Alkolsüz", "non-alcoholic",
  "virgin", "0.0" ya da "%0" aynı ifadede eşleşmeden en çok üç sözcük önce
  geliyorsa ve arada "ve", "ile", "and", "with" gibi bir bağlaç yoksa (ya da
  "0.0" / "alkolsüz" hemen ardındansa), "alkol içermez" gibi bir inkârsa ve
  aynı ifadede aroma, aromalı, flavour, şurup ya da syrup (kendisi ve ekleriyle;
  "aromatik" değil) geçiyorsa eşleşme sayılmaz ("Alkolsüz bira", "Alkolsüz
  kırmızı şarap", "Virgin Mojito", "Rom aromalı şurup"; "Alkolsüz kahve ve rom"
  yakalanır). Dört harf ve kısa sözcükler yalnız "-lı/-lu", "-la/-yla", "-ya",
  "-lar", "-da/-dan" gibi ekleri ve İngilizce çoğul "s"yi alır ("Romla",
  "Birayla", "beers" yakalanır; "Roma", "Biraz" geçer); "şarapsı", "şarapsız" ve
  "Martinik" geçer. Aksanlı harfler düzleşir ("Kahlúa" yakalanır).
- **Değişmeyenler:** okuma uçları, sitenin sayfaları, `/api/mobile/v1` ve
  `docs/API-MOBILE.md`; kasaya özel (sitede olmayan) ürünler.

Testler `tests/alkol/` (`npm run test:alkol`; çekirdek tablosu, imzalı uçlar,
formlar ve CSV; veri katmanı taklit).

## Kalemin kategorisi: panelden (1 Aralık 2026)

S5'in kalanı. Panel kalemi açarken sitenin kategorisini seçebiliyordu
("Kalem açma"), açılmış kalemin kategorisini ise değiştiremiyordu: yalnız
sitenin kendi formu ya da toplu "Kategoriye taşı" taşırdı. Artık panel de
taşır (panel tarafı, P10 kalanı ve M-E1 kategori, ayrı PR). Panel bu yolu
yalnız okumada `writes.category` gördüyse önerir; bayrağı bilmeyen eski panel
için hiçbir şey değişmez.

```
POST https://laffogato.net/api/panel/menu
{"id":"mnu-0022","categoryKey":"ice-coffee","actor":"Selin","expect":{"categoryKey":"cold"}}
```

- **Aynı uç, yeni alan.** `categoryKey` öteki satış alanları gibi isteğe
  bağlıdır; fiyat, durum ve adla aynı istekte de gelebilir (tek `UPDATE`).
  Değer sitenin kategorilerinden biridir (okumadaki `categories`, sitenin
  `MENU_CATEGORY_KEYS`'i; kırpılır). Bozuksa, boşsa, metin değilse ya da
  sitenin bilmediği bir anahtarsa 400 `{"error":"invalid","field":
  "categoryKey"}`. `branchPrice`, `listed` ya da `archived` ile birlikte
  gelmez (ad kuralı: 400, `field` o alanın adı).
- **Yalnız panelin anahtarı.** Kasanın anahtarı 403
  `{"error":"forbidden","field":"categoryKey"}`; kalem okunmaz. Kategori her
  şubenindir: site, uygulama ve bütün kasalar okur.
- **Yalnız farklı kategori yazılır.** Kalem zaten o kategorideyse 200 ve
  kalem olduğu gibi, hiçbir şey yazılmaz, olay kaydı yok (`expect`'e bakılmaz).
- **`expect.categoryKey`** fiyatlardaki ve addaki gibi: sitedeki kategori
  panelin gördüğünden başkaysa 409 `stale` (güncel kalemle); yazım eski
  kategoriye koşulludur, arada başka biri taşıdıysa taşıma geri alınmaz
  (yine 409 `stale`). Eski panel `expect` göndermezse yazım koşulsuzdur.
- **Kalem kategorinin sonuna düşer.** Kategori içi sıra Sıra'dır
  (`sortOrder`, menüde artan çizilir). Taşınan kalemin Sırası yeni
  kategorideki en büyük Sıra + 1'dir (boş kategoride 0), yeni kalem açmadaki
  kural (`sortOrderAtEnd`); menüden kaldırılmış kalemler de sayılır, geri
  konan kalem bir başkasıyla çakışmasın diye. Kategori ve Sıra aynı
  `UPDATE`'tedir: kalem hiçbir an yeni kategoride eski Sırayla durmaz. Eski
  kategorinin sırasında boşluk kalır; menü Sıra'ya göre dizdiği için kimse
  yeniden numaralanmaz.
- **Menüden kaldırılmış kalem de taşınır** (ad yazımı gibi: "Menüden kaldır"
  bölümünde fiyat ve ad yazımı kaldırılmış kalemde de geçer). Kalem
  kaldırılmış kalır, menünün bayrağına dokunulmaz; "Menüye geri koy"unca yeni
  kategoride döner. Aynı istekte `isActive: true` gelirse yine 409
  `archived` ve hiçbir şey yazılmaz.
- **Fiyat değildir:** kategori değişince fiyat listesi işareti
  (`menuPricesChangedAt`) düşmez; fiyatla birlikte gelen istekte fiyatın
  kuralı geçerlidir. Yazım `pub:menu`'yu düşürür (veri katmanında, ad yazımı
  gibi): site ve `/masa` QR menüsü kalemi yeni kategoride hemen gösterir,
  uygulamanın yanıtı CDN'de en çok 2 dakika eski kalır (yukarıda), panele
  ping gider, kasaların menü işareti oynar ve kasalar menüyü yeniden
  çeker (işaret kategoriyi de özetler). Olay kaydı `update`, `panel:<ad>`,
  verisinde `categoryKey` ve `previousCategoryKey`.
- **Uygulama sözleşmesi değişmez:** `/api/mobile/v1` aynı biçimde, yalnız
  değer değişir (kalemin `categoryKey`'i, kalemin hangi kategorinin
  listesinde durduğu, `optionGroups`). Geçmiş siparişler yeniden
  hesaplanmaz: satırları yazıldıkları gibi durur. `docs/API-MOBILE.md`
  değişmedi.

**Uyarı: kategori kalemin seçeneklerini değiştirebilir.** Kod davranışı
bugünkü gibi bırakıldı (bu iş onu değiştirmez), ama panelin onay penceresi
bunu söylemelidir. Nedeni (`src/lib/mobile/customization.ts`
`optionGroupsFor(categoryKey, name, id)`, uygulamanın menüsündeki
`optionGroups`):

| Kalem | Seçenek grupları |
| --- | --- |
| Kimliği ya da adı özel kuralı olan (`ITEM_OPTION_GROUPS_BY_ID`, `ITEM_OPTION_GROUPS`: Espresso, Americano, Türk kahvesi, Filtre kahve, Cold Brew, Buzlu Chai, Çay) | Kendi kuralı; özelleştirilebilir bir kategoriden ötekine taşınınca **değişmez** |
| Başka her kalem (panelden açılanlar dahil) | **Kategorinin grupları:** `espresso` ve `ice-coffee` beşi (süt, kavurma, şeker, şurup, ekstra shot); `matcha` ve `frappe` süt, şeker, şurup; `hot` süt, şeker; `ice-tea` şeker; `smoothie`, `frozen`, `cold` hiçbiri; tabloda olmayan kategori her grubu korur |
| Hangi kuralı olursa olsun, `dessert`, `snack` ya da `extras` kategorisine taşınan | **Seçenek yok:** uygulama özelleştirme ekranını çizmez, siparişte gelen seçenekler yok sayılır (sepetteki eski satır sade fiyatla satılır, `order-pricing.ts`) |

Yani `smoothie`'ye taşınan bir süt latte'si uygulamada süt seçtirmeyi bırakır;
`espresso`'ya taşınan bir smoothie beş grubu birden alır. Aynı kategoriden
türeyen bir başka etki: kilometre taşının rastgele hediyesi yalnız içecek
kategorilerinden ve `dessert`'ten çıkar (`GIFT_CATEGORIES`); `snack` ya da
`extras`'a taşınan kalem hediye olamaz, oradan içeceğe taşınan olabilir. Seçenek
kalemleri (Syrup, Extra Shot, Alternatif Süt; `OPTION_MENU_ITEM_IDS`) seçenek
fiyatını kimliğiyle verir, kategorisine bakılmaz; taşınmaları seçenek
fiyatlarını bozmaz. Bu davranışlar `tests/sube/menu-category-store.test.ts`'te
kayıtlıdır.

**Göç yok.** Yazılan `menu_items` sütunları zaten vardı (`categoryKey`,
`sortOrder`). **Geri alma:** kodu geri almak yeter; yazılmış kategoriler
kalır, panel aynı yazımla kalemi eski kategorisine geri taşır.

Testler `tests/sube/menu-category-route.test.ts` (çekirdek, uç; veri katmanı
taklit) ve `tests/sube/menu-category-store.test.ts` (store'un gerçek kodu
bellekte bir tabloyla: tek `UPDATE`, koşullu yazım, `pub:menu`, web ve QR
menüsünde yeni kategorinin sonu, uygulamanın menüsünün biçimi, seçenek
grupları).

## Menüden kaldır (30 Kas 2026)

Asil yönetim panelinin tasarımı (lafmaliyet `docs/planlar/menu-yonetimi.md`
§4.5, §6.1; M-C1, S4). Bir kalemi menüden çıkarmanın üç ayrı yolu var,
ekranlar onları karıştırmaz:

| | Ne zaman | Nerede geçerli | Geri alma |
| --- | --- | --- | --- |
| **Tükendi** | Bugün bitti, yarın gelir | Bir şube (satırı) ya da sitenin listesinde menünün bayrağı | Satışa aç |
| **Menüden kaldır** | Artık satmıyoruz | Her şube, uygulama, web, bütün kasalar | Menüye geri koy |
| **Sil** (önerilmez) | Yanlışlıkla açılmış, hiç satılmamış | Her yer, kalıcı | Yok |

**Sütun.** `menu_items."archivedAt" timestamptz null`
(`db/migrations/20261130213000_menu_item_archived.sql`; yalnız ekleme,
`add column if not exists`, veri değiştirmez, yeniden koşması zararsız).
Doluysa kalem o an menüden kaldırıldı; menünün bayrağı (`"isActive"`) aynı
UPDATE'te kapanır. Kural tek yerde: `src/lib/panel/menu-archive-core.ts`.

**Okuma.** Her kalemde en sonda `archived` (yukarıda "Okuma"), en üstte
`writes.archive: true`. Kaldırılmış kalem listede durur (panel onu
Kaldırılanlar'da gösterir), `onMenu` ve `isActive` `false`.

**Yazım.**

```
POST https://laffogato.net/api/panel/menu
{"id":"mnu-0101","archived":true,"actor":"Selin"}
```

- **Tek başına gelir.** Fiyat, `isActive`, ad, `branchPrice` ya da `listed`
  ile 400 `{"error":"invalid","field":"archived"}`. Yanındaki `expect`
  okunmaz. `branch` yanıtın hangi şubenin görünümüyle döneceğini seçer;
  kaldırma her şubenindir.
- **Yalnız panelin anahtarı.** Kasanın anahtarı 403
  `{"error":"forbidden","field":"archived"}`; kalem okunmaz. Seçenek kalemi
  (S8; uygulamanın ve kasanın seçeneklerini fiyatlar) kaldırılmaz: 400
  `field: "id"`.
- **`true`:** `"archivedAt" = now()` ve bayrak kapalı, tek koşullu UPDATE
  (`archiveMenuItem`, yalnız kaldırılmamışsa). **`false`:** `"archivedAt"`
  boş ve bayrak açık (`restoreMenuItem`, yalnız kaldırılmışsa). Zaten öyleyse
  200 ve kalem olduğu gibi, hiçbir şey yazılmaz (kaldırılmamış taslağı ya da
  sitenin Tükendi'sini "geri koymak" onu açmaz). Arada başka bir yazım
  aynısını yaptıysa da 200 ve güncel kalem; kalem bu arada silindiyse 404.
- **Geri koymada aynı ad.** Kalem kaldırılmışken aynı adla başka bir kalem
  açıldıysa ya da biri o ada çevrildiyse (aynı ad kuralı kaldırılmış kalemi
  saymaz), geri koyma iki aynı adlı kalem doğurmaz: 409
  `{"error":"duplicate_name","item":{...},"same":{"id","name"}}` (açma ve ad
  yazımındaki kod), hiçbir şey yazılmaz. Önce birinin adı değişir ya da öteki
  kaldırılır. Sitenin listesindeki "Menüye geri koy" da aynı durumda yazmaz,
  nedenini söyler.
- **Şubelere dokunulmaz.** Şubenin Satışta / Tükendi ve listeli satırları
  ile şube fiyatı satırları silinmez: geri konan kalem her şubede eskisi gibi
  döner (Marina'da tükenmişse tükenmiş, kendi fiyatıyla).
- Yanıt `{"item": {...}}` (okumadaki biçim). Fiyat listesi işareti
  (`menuPricesChangedAt`) düşer: basılı listeden bir satır kalkar ya da
  döner. Olay kaydı `archive` / `restore`, `panel:<ad>`, verisinde
  `archived` (geri koymada eski `archivedAt`). `pub:menu` düşer: ping,
  kasaların sinyali ve önbellekler.
- **Kaldırılmışta `isActive: true`:** panelin anahtarı 409
  `{"error":"archived","item":{...}}` (önce geri konur), kasanınki bugünkü
  gibi 409 `site_closed`. `isActive: false` zaten öyledir: 200, yazım yok.
  Fiyat ve ad yazımı kaldırılmış kalemde de geçer (geri konunca geçerli).
  Panelin "Satışa aç"ı menünün bayrağını yalnız kaldırılmamış kalemde açar
  (`setMenuItemSaleFields`'in `isActive: true` UPDATE'i `"archivedAt" IS
  NULL` koşullu): okuma ile yazım arasına bir "Menüden kaldır" girerse
  bayrak açılmaz, olay kaydı yazılmaz, yanıt yine 409 `archived`.
- **Aynı ad kuralı** (kalem açma ve ad yazımı) yalnız kaldırılmamış
  kalemlere bakar: kaldırılmış kalemin adıyla yeni kalem açılabilir. Aynı
  `requestId`'nin tekrarı, açtığı kalem bu arada kaldırılmış olsa da 200
  `created: false` alır.

**Müşteri yüzleri.** Kaldırılmış kalem bayrağı kapalı olduğu için zaten
görünmez; ayrıca uygulamanın menüsü (`/api/mobile/v1/menu`), web menüsü ve
`/masa` QR menüsü (`listMenuForCustomerLive`), sipariş fiyatlaması
(`resolveCafeLines`: sepet önizlemesi ve sipariş) ve kilometre taşı hediyesi
`archivedAt`'e bakar: bayrak yanlışlıkla açılsa da satılmaz. Uygulamanın
sözleşmesi alan alan aynı; kaldırılmamış kalemlerde yanıt bayt bayt aynı,
yalnız kaldırılmış kalem listede yok.

**Sitenin paneli** (`/admin/menu`). Satırın ⋯ menüsünde "Menüden kaldır"
(onaylı; onay: "<ad> menüden kalkar: uygulamada, webde ve bütün kasalarda
satılmaz. Geçmiş satışlar ve raporlar değişmez; Menüye geri koy ile
dönersiniz."), sekmelerde "Kaldırılanlar". Seçenek kalemlerinde
(şurup, ekstra shot, bitkisel süt) "Menüden kaldır" yoktur (`mayArchive`; uç
gibi). Tümü, Satışta ve Tükendi
kaldırılmış kalemi göstermez; Kaldırılanlar'da satırın düğmesi "Menüye geri
koy", ⋯'de "Sil" (onayı: "Kalıcı olarak silinir; şube fiyatı geçmişi de
gider ve panelle kasadaki bağ kopar. Artık satmıyorsanız silmeyin,
kaldırılmış bırakın."). Toplu "Sil" yalnız Kaldırılanlar'da; site de
kaldırılmamış kalemi silmez (tek ve toplu). Kaldırılmış kalem "Satışa aç"la
(tek, toplu ya da formdaki "Menüde göster") açılmaz. Tek dokunuşluk
"Tükendi"nin ipucu "Her şubede menüden gizler (geçici)"; davranışı aynı.

**Geri alma.** Kodu geri almak yeter, sütun kalabilir. Kaldırılmış kalemin
bayrağı kapalıdır, eski kod da onu satmaz.

Testler `tests/sube/menu-archive.test.ts` (çekirdek, uç, uygulamanın menüsü,
sitenin listesi; veri katmanı taklit), `tests/sube/menu-archive-store.test.ts`
(store'un gerçek kodu bellekte bir tabloyla: web ve `/masa` menüsü, sipariş
fiyatlaması, "Satışa aç"ın `"archivedAt" IS NULL` koşulu; veritabanı
istemez) ve `tests/sube/menu-archive-db.test.ts`
(`TEST_DATABASE_URL`: müşteri yüzleri, sipariş fiyatı, bayrak elle açılınca,
şube fiyatı satırı, Sil, göçün yeniden koşusu).

## Menü işareti: panelden kasaya (29 Kas 2026)

Kasa menüyü panelden alacak (lafmaliyet `docs/planlar/kasa-menu-panelden.md`);
panel bir şubenin menüsünü yazınca o şubenin kasası bunu yeni bir yoklama
olmadan, sitenin 20 saniyelik sürüm sinyalinden öğrenir (§3.5 taşıyıcı A).

```
POST https://laffogato.net/api/panel/menu/mark
{"branch":"marina"}
```

- **Yalnız panelin anahtarı.** İmza menü ucununki. Kasanın anahtarı (önceki
  değeri de) imzası doğrulandıktan sonra 403 `{"error":"forbidden"}`: gövde
  ayrıştırılmaz, hiçbir işaret oynamaz (çalınan kafe makinesi her kasaya
  çekim yaptıramasın). Panelin anahtarı yoksa 503 `not_configured`; imza
  yok, yanlış ya da eski 401. Gövde en çok 1 KB (413).
- **Şube** `chooseBranch` kuralıyla (yukarıda "Şube"): bozuk ya da
  `SITE_BRANCHES`'ta olmayan 400 `{"error":"invalid","field":"branch"}`;
  söylenmezse panelin varsayılanı (Tuzla). Nesne olmayan ya da bozuk gövde
  400 `field: "body"`. Öteki alanlar yok sayılır (sonraki panel ekleyebilir).
- Site yalnız o şubenin işaretini oynatır (Data Cache etiketi
  `pos:panel-menu:<şube>`): 200 `{"ok":true}`. **Veritabanına dokunmaz**:
  okuma da yazım da yok, olay kaydı da yok (işaret veri taşımaz, panel kendi
  yazımını kendi kaydında tutar). Kasa işareti sürüm sinyalindeki `panel`
  alanında görür (`docs/LAFPOS.md` "Sipariş sürüm sinyali") ve panelin menü
  ucunu koşullu çeker.
- **Tekrar zararsız.** Aynı istek iki kez gelirse işaret iki kez oynar; kasa
  koşullu çektiği için en çok bir 304'e mal olur.
- Önbellek kapalıyken (`LAF_DATA_CACHE=off`) istek yine 200 alır ama hiçbir
  şey değişmez; sinyal o zaman `panel` göndermez, kasa öteki taşıyıcılara
  düşer. Geri alınırsa uç 404 olur, panel bunu yutar (yazımı bozmaz).

Testler `tests/sube/panel-menu-mark.test.ts`.

## Şube: Satışta / Tükendi şubeye göre (21 Kas 2026)

Sahibin 4 Kasım 2026 kararı (lafmaliyet `docs/SUBE.md`): "Satışta / Tükendi"
şubeye göre değişir. Sitede kalem başına tek `isActive` vardı ve iki çağıran da
onu yazıyordu: Tuzla barının lafmaliyet'te "Tükendi"si Marina'nın kasasında
ürünü kilitliyor (LafPOS 403 `site_closed`), Marina'da porsiyonu biten ürün
Tuzla'nın uygulama ve QR menüsünden de kalkıyor, Marina müdürü Tuzla'nın
kapattığını açabiliyordu.

- **İki bayrak.** `menu_items."isActive"` kalemin **menüde** olup olmadığıdır
  (sitenin formu ve listesi yazar, her şube için birden). Şubenin kendi
  "Tükendi"si `menu_item_availability` satırındadır (`menuItemId`, `branch`,
  `isActive`, `updatedAt`, `updatedBy`; satır yoksa "Satışta"). Kalem bir
  şubede, menüdeyken ve o şubenin satırı (varsa) açıkken satılır
  (`src/lib/panel/menu-availability-core.ts`).
- **Şube** `src/lib/panel/branches.ts`: imzalı istek `branch` söyleyebilir
  (GET'te sorguda, POST'ta gövdede; ikisi de imzalı). Söylemezse çağıranın
  şubesi: panelin anahtarı Tuzla (her şube adına konuşabilir), LafPOS'unki
  `LAFPOS_BRANCHES` (varsayılan `marina`). Anahtarın konuşamadığı şube 403
  `forbidden` `field: "branch"`, bozuk ya da bilinmeyen 400.
- **Yazım.** `isActive` yalnız o şubenin satırını yazar (koşullu: okunan
  satırda kaldıysa, yoksa 409 `stale`). `priceMinor` / `priceMinorL` eskisi
  gibi kalemin sütunlarına, yani **taban** fiyata yazılır (Tuzla'nın ve kendi
  fiyatı olmayan her şubenin); şubenin kendi fiyatı `branchPrice` ile yazılır
  (aşağıda "Şube fiyatı"). Menüden kalkmış (`onMenu: false`) kalemi açmak:
  panel kalemi menüye geri koyar (önceki yetkisi; şubenin kapalı satırını da
  açar; listesiz satırı yalnız `branch`'ı söylerse listeler, S3b), LafPOS 409
  `site_closed` alır, hiçbir şey yazılmaz.
- **Okuma.** `isActive` şubenin gördüğü, `onMenu` sitenin bayrağı. `updatedAt`
  kalemin ve şubenin damgasından geç olanı: başka şubenin değişikliği bu şubenin
  damgasını oynatmaz (lafmaliyet'in Tükenenler kaydı `markerValid` buna bakar).
- **Müşteri yüzleri.** Site sayfaları ve uygulamanın `/menu`'sü Tuzla'nın
  satırını okur (uygulama Tuzla köşküne hizmet eder; 23 Kas 2026'dan beri
  `/menu?branch=<şube>` o şubeninkini); `/masa/<kod>` masanın
  şubesininkini. Sipariş anındaki karar her zaman siparişin şubesine göredir:
  masa siparişi masanın şubesi, öteki her sipariş Tuzla (`resolveCafeLines`).
- **Sitenin paneli.** Kafe menüsü listesi menünün bayrağını gösterir ve
  menüdeki kalemin yanına şubelerin kendi Tükendi'sini yazar ("Marina:
  tükendi"); 30 Kas 2026'dan beri kalemi listelemeyen şubeyi de ("Marina:
  menüde yok"). Listedeki tek dokunuşla Tükendi ve form eskisi gibi menünün
  bayrağını (her şube) yazar.
- Satır yazımı `pub:menu`'yu düşürür: ping, LafPOS'un menü işareti ve
  önbellekler kalemin kendi yazımındaki gibi.
- Şubeye göre satış fiyatı (aynı kararın ikinci yarısı) 23 Kasım 2026'da
  geldi: aşağıda "Şube fiyatı".

Testler `tests/sube/` (`npm run test:sube`; `TEST_DATABASE_URL` verilirse
gerçek Postgres'e karşı da).

## Kalemin şubeleri (30 Kas 2026)

Ş-E3, S3 (Asil yönetim panelinin deposunda `docs/planlar/kasa-menu-panelden.md`
§8.1, §8.2). Şubeye göre iki şey vardı: Satışta / Tükendi ve fiyat. "Bu kalem
bu şubenin menüsünde hiç yok" bilgisi yoktu: panelin açtığı kalem öteki
şubede "Tükendi" satırıyla kapatılıyordu, bu da o şubenin Tükenenler
listesini dolduruyordu (Marina'nın kasası Tuzla'nın ürünlerini tükenmiş
görüyordu); Marina'ya özel bir kalem webde ve şubesiz uygulama menüsünde
görünürdü.

- **Tek ek sütun** (göç `20261130140000_menu_item_listed.sql`, yalnız
  ekleme): `menu_item_availability.listed boolean not null default true`.
  Kalem bir şubede, menüdeyken (`menu_items."isActive"`), o şubede
  listeliyken ve o şubede tükenmemişken satılır. Satırı olmayan şubede kalem
  listelidir ve satıştadır (bugünkü kural). Kural tek yerde
  (`src/lib/panel/menu-availability-core.ts` › `soldAtBranch`); şubenin
  satırını okuyan her yer ondan geçer: uygulamanın menüsü
  (`src/lib/mobile/menu.ts`), web ve masa QR'ı (`listMenuForCustomerLive`),
  sipariş fiyatlaması (`resolveCafeLines`), panelin okuması, kasanın sürüm
  sinyalinin özeti (listesiz satır özete girer; listesiz satır yokken özet
  aynı).
- **Geri doldurma** (aynı göç, tek deyim, **bir kez koşar**: kendi
  `_migrations` satırına bağlı, 20260827124000'deki gibi; uygulama paketi
  sonraki her göçün yayınında yeniden uygular, adım o zaman hiçbir satıra
  dokunmaz): panelin açtığı
  kalemin (`create` olay kaydı, `via: "panel"`) `closedBranches`'taki
  satırı, **açılıştan beri dokunulmamışsa** (hâlâ kapalı, yazanı açılışın
  yazanı, damgası olay kaydından önce) `listed = false, "isActive" = true`
  olur. Kasanın sonradan açtığı ya da açıp yeniden kapattığı satır o şubenin
  kendi kararıdır, dokunulmaz; olay kaydı yazılamamış açılışın satırı
  "Tükendi" kalır. Damgalara dokunulmaz. Müşteriye görünen hiçbir şey
  değişmez: Tükendi kalem de listesiz kalem de şubenin menüsünde yoktur
  (`tests/sube/menu-listed-db.test.ts`: web, iki şubenin uygulama menüsü,
  Marina masası ve kasanın `isActive`'i önce ve sonra aynı).
- **Okuma** (`GET /api/panel/menu` ve her yazım yanıtının `item`'ı, kalem
  açma dahil; iki anahtarla, her şubede): içerik alanlarının ardında
  `listed` (okumanın şubesi kalemi listeliyor mu) ve `branches`
  (`SITE_BRANCHES` sırasıyla onu listeleyen şubeler; satırsız kalemde hepsi).
  Listesiz kalem o şubede `isActive: false` okunur; `listed: false` onu
  Tükendi'den ayırır. **`version` 1 kalır:** iki okuyucu da tanımadığı alanı
  atar (panel `src/lib/site-menu/schema.ts`: `z.literal(1)`, katı olmayan
  `z.object`; LafPOS `server/sync/laffogato-menu.ts`: yalnız `id`,
  `isActive`, `onMenu`, `priceMinor`, `priceMinorL`'yi seçer). Eski kasa
  listesiz kalemi bugünkü gibi Tükendi görür. 150 kalemde yanıt ~6,5 KB
  büyür (`tests/sube/menu-listed.test.ts`). Listesiz satırlar ayrı, küçük bir
  sorguyla okunur (`listNotListedRows`).
- **Yazım** (S3b, 30 Kas 2026; tasarım §8.1; okumada `writes.listed`):
  panel kalemi bir şubenin menüsüne koyar ya da çıkarır.

  ```
  POST https://laffogato.net/api/panel/menu
  {"id":"mnu-0102","branch":"tuzla","listed":false,"actor":"Selin","expect":{"listed":true}}
  ```

  - **Yalnız panelin anahtarı.** Kasanın anahtarı 403
    `{"error":"forbidden","field":"listed"}`, kalem okunmaz.
  - **`branch` zorunlu** (yoksa ya da boşsa 400 `field: "branch"`): bir
    şubenin menüsü, söylenmeyen varsayılan şube yüzünden değişmez.
  - **`listed` tek başına gelir:** fiyat, `isActive`, `name` ya da
    `branchPrice` ile 400 `field: "listed"` (önce listele, sonra öteki
    yazım). Seçenek kalemi (`OPTION_MENU_ITEM_IDS`) 400 `field: "id"`.
  - Sırayla: kalem (yoksa 404), zaten öyleyse 200 ve kalem olduğu gibi
    (`expect`'e bakılmaz, hiçbir şey yazılmaz), `expect.listed` sitedekini
    tutmuyorsa 409 `{"error":"stale","item"}`, sonra şubenin satırı
    (`writeBranchListed`, okunan satıra koşullu: arada başka yazım 409
    `stale`, kalem silindiyse 404). Satır yoksa (listeden çıkarma) listesiz
    ve "Satışta" bir satır eklenir.
  - **`expect.listed` Satışta / Tükendi yazımında da okunur:** `isActive`'i
    değiştiren yazımda (`{id, branch, isActive, expect: {isActive, listed}}`)
    `expect.listed` sitedekini tutmuyorsa 409 `stale`, hiçbir şey yazılmaz.
    Şubeyi söyleyen panelin "Satışa aç"ı listesiz satırı listeler; bu
    denetim, arada başka biri kalemi o şubenin menüsünden çıkardıysa eski
    okumanın onu geri koymasını önler. Fiyat ve ad yazımı `listed`'a
    dokunmaz, orada `expect.listed`'a bakılmaz.
  - **Satışta / Tükendi yerinde kalır:** Tükendi kalem listeden çıkıp
    yeniden listelenince Tükendi döner; listesiz satır açıksa listelenince
    satışa girer. Fiyatlar ve fiyat listesi işareti değişmez.
  - Yanıt kalemin o şubenin okumasındaki hâli (`listed`, `branches` dahil).
    Olay kaydı `update`, `panel:<ad>`, verisinde `branch`, `listed`.
    `pub:menu` düşer (veri katmanı): web, masa QR'ı, uygulama ve kasaların
    işareti.
- **Listesiz satır kendiliğinden listelenmez** (S3b; sitenin önceki
  belgesinde "P5'in kabul koşulu"). Var olan Satışta yazımı listesiz
  kalemde: Tükendi hiçbir şey yazmaz (zaten satılmıyor). Satışa aç
  (`isActive: true`) kalemi o şubede **yalnız panel `branch`'ı gövdede
  söylerse** listeler (S3'teki gibi). Kasanın anahtarı (eski kasanın "Satışa
  aç"ı dahil, hangi şube için olursa olsun) ve şube söylemeyen panel 409
  `{"error":"not_listed","item"}` alır, hiçbir şey yazılmaz. Kasa kendi
  Tükendi'sini (listeli satır) eskisi gibi açar. Neden: P5 Marina'ya özel
  kalemin Tuzla satırını listesiz yazınca eski Tuzla kasasının "Satışa
  aç"ı ve `branch`'sız yazım (ana şubeye yazar) kalemi Tuzla'da, webde ve
  şubesiz uygulamada Marina'nın taban fiyatıyla satışa çıkarırdı. Bunun
  bedeli: S3'ten bu yana Marina'nın kasası panelin Tuzla için açtığı kalemi
  kendi "Satışa aç"ıyla açabiliyordu; artık panelden `listed` ile
  listelenir. Eski kasa çevrimiçiyken 409'u bir hata olarak görür, ürünü
  Tükendi görmeye devam eder. **Çevrimdışı yol farklı:** kasa ürünü yerelde
  açıp yazımı kuyruğa alır; bugünkü kasa (lafpos `server/sync/
  site-outbox.ts`) 409 `not_listed`'i kalıcı hata sayıp kaydı park eder ama
  ürünü yerelde yalnız `site_closed`'da kapatır, yani kalem o kasada bir
  sonraki menü değişikliğine dek satılır. Site hiçbir şey yazmaz (web,
  uygulama ve öteki kasalar etkilenmez). Kasa tarafı ayrı iş:
  `not_listed`'i `site_closed` gibi ele alıp ürünü yerelde kapatmak.
- **Menüye geri koyma `branch`'sız** (panelin `onMenu: false` kalemde
  `isActive: true`'su, bugün `branch` göndermeyen panel): kalem menüye
  döner; ana şubenin satırı **yalnız listeliyse** açılır (kapalıysa açılır,
  satır yoksa zaten satışta). Listesiz ana şube satırına dokunulmaz:
  Marina'ya özel kalem menüye döner, Marina'da satılır, Tuzla'da, webde ve
  şubesiz uygulamada görünmez; yanıtta `onMenu: true`, `isActive: false`,
  `listed: false` (`reopenRowTo`). Karar: 409 yerine 200, çünkü geri koyma
  kalemi listelendiği öteki şubelerde gerçekten açar ve bir şubeyi
  listelemez. `branch`'ı söyleyen geri koyma o şubede listeler.
- **Yayın penceresi:** veri adımı yeni yayının ilk sorgusunda koşar
  (`ensureSchemaFresh`). Derleme veritabanına sormaz (veri okuyan her sayfa
  `force-dynamic`; önizlemeler kapalı ve kendi Neon dallarında,
  `docs/DATABASE.md`), bu yüzden o sorgu üretim adı yeni koda geçtikten
  sonra gelir. Yeni yayının kendi adresine daha önce bir istek giderse eski
  kod (sütunu okumaz) çevrilen satırları ad geçene dek o şubede satışta
  görür: en çok birkaç dakika.
- **Kim neyi görür:** web menüsü ve şubesiz uygulama yanıtı Tuzla'nın
  listesidir: Marina'ya özel kalem (Tuzla'da listesiz) oraya girmez.
  `/api/mobile/v1/menu?branch=marina`, Marina masasının QR menüsü ve
  Marina'nın kasası onu görür. **Uygulamanın sözleşmesi değişmedi:** alan
  eklenmedi; listesiz satır yokken yanıt bayt bayt aynı
  (`tests/sube/menu-listed.test.ts`), bu yüzden `docs/API-MOBILE.md`'ye
  dokunulmadı.
- **Sitenin paneli:** Kafe menüsü listesinde "Marina: menüde yok" rozeti
  (Tükendi rozetinden ayrı).
- **Geri alma:** kod geri alınmadan **önce** bütün listesiz satırlar
  Tükendi yapılır (eski kod sütunu okumaz; Marina'ya özel kalemin Tuzla
  satırını satışa çıkarırdı):
  `update public.menu_item_availability set "isActive" = false where listed = false;`
  Sonra kod; sütun durabilir. **S3b'den ve P5'ten sonra** listesiz satırlar
  yalnız geri doldurmanınkiler değildir: panelin `branches` ile Marina için
  açtığı ve `listed: false` ile çıkardığı kalemlerin satırları da (ör.
  Marina'ya özel kalemlerin **Tuzla** satırları) `listed = false`'tur; aynı
  cümle hepsini kapsar. Yalnız S3b geri alınırsa (S3 kalır) sütun okunmaya
  devam eder, veri adımı gerekmez; ama S3'ün kodu kasanın "Satışa aç"ıyla
  ve `branch`'sız geri koymayla listesiz satırı listeler, yani o durumda da
  önce aynı cümle koşulur (Marina'ya özel kalem Tuzla'da Tükendi kalır).

Testler `tests/sube/menu-listed.test.ts` (kural, okuma, yazım, uygulamanın
yanıtı; veri katmanı taklit), `tests/sube/menu-listed-db.test.ts`
(`TEST_DATABASE_URL` ile gerçek Postgres: geri doldurma, Marina'ya özel
kalem, geri alma cümlesi), S3b için `tests/sube/menu-listed-write.test.ts`
(`listed` yazımı, `not_listed`, `branch`'sız geri koyma, `branches` ile
açma, eski panel, uygulamanın yanıtı; veri katmanı taklit) ve
`tests/sube/menu-listed-write-db.test.ts` (gerçek Postgres: `branches` ile
açılan kalemin web, iki şubenin uygulama menüsü ve Marina masası; kasanın
409'u; `listed` yazımı ve `expect.listed`; `branch`'sız geri koyma).

## Şube fiyatı (23 Kas 2026)

Sahibin 4 Kasım 2026 kararının ikinci yarısı (lafmaliyet `docs/SUBE.md`:
"yalnız satış fiyatı ve Satışta / Tükendi şubeye göre değişir"), 23 Kasım
2026'da yapımı onaylandı. O güne dek `menu_items."priceMinor"` /
`"priceMinorL"` her şubenin fiyatıydı.

- **Taban fiyat** kalemin kendi sütunlarıdır (sitenin formu, panelin
  `priceMinor` / `priceMinorL` yazımı): Tuzla'nın (ana şube) ve kendi fiyatı
  olmayan her şubenin fiyatı. Değişmedi.
- **Şubenin fiyatı** `menu_item_branch_prices` satırıdır (göç
  `20261123180000_menu_item_branch_prices.sql`): `menuItemId`, `branch`,
  `priceMinor` (M ya da tek boy; `null` = o andan sonra yine taban),
  `priceMinorL` (L; `0` = taban L), `effectiveFrom` (UTC ISO an),
  `createdAt`, `createdBy` (`panel:<ad>`, siteden çıkmaz). Anahtar kalem +
  şube + an. Satırlar **eklenir, silinmez**: bir satır kendi anından
  sonrakinin anına dek geçerlidir, tablo kendi geçmişidir. Yalnız anı
  henüz gelmemiş satır geri alınır (iptal); yürürlükteki satırın yerine yeni
  satır yazılır. Kurallar `src/lib/panel/branch-prices-core.ts`
  (`priceAtBranch`, `nextPriceAt`), testleri `tests/sube/branch-prices.test.ts`.
- **Boylar sitenin.** Sitede tek boy olan kalemin hiçbir şubede L'si yoktur
  (site L'yi sonradan kapatırsa şubenin L fiyatı da okunmaz); L'si olmayan
  satır taban L'yi taşır.
- **Seçenekler** (şurup `mnu-0080`, ekstra shot `mnu-0081`, alternatif süt
  `mnu-0082`) şubeye göre fiyatlanmaz: uygulamanın ve LafPOS'un seçenek
  ücreti her şube için menünün tabanıdır ("Seçenek fiyatları" aşağıda).

**Okuma.** Yukarıda "Okuma": Tuzla dışındaki şubenin okuması şu an geçerli
fiyatı, `basePriceMinor`, `basePriceMinorL`, `priceFrom` ve `nextPriceAt`'i
verir; panelin her okumasında `branchPrices`:

```json
"branchPrices": [
  {
    "id": "mnu-0011",
    "branch": "marina",
    "priceMinor": 15000,
    "priceMinorL": 0,
    "effectiveFrom": "2026-11-25T02:00:00.000Z",
    "createdAt": "2026-11-23T18:00:00.000Z"
  }
]
```

Bütün şubelerin bütün satırları, eskiden yeniye (lafmaliyet'in "Eski
fiyattan satılanlar" raporu geçmişi buradan okur). LafPOS'un okumasında
`branchPrices` yok.

**Yazma.** Panelin anahtarıyla, şubeyi adıyla söyleyerek, tek başına
(Tuzla adına 3 Aralık 2026'dan beri, aşağıda):

```
POST https://laffogato.net/api/panel/menu
{"id":"mnu-0011","branch":"marina","actor":"Selin",
 "branchPrice":{"priceMinor":15000,"priceMinorL":0,"effectiveFrom":"2026-11-25T05:00:00+03:00"}}

{"id":"mnu-0011","branch":"marina","actor":"Selin",
 "branchPrice":{"effectiveFrom":"2026-11-25T02:00:00.000Z","cancel":true}}
```

`effectiveFrom` saat dilimiyle (`Z` ya da `+03:00`; dilimsiz an reddedilir)
gelir, UTC saklanır. Site sırayla denetler:

| Durum | Gövde | Ne zaman |
| ----- | ----- | -------- |
| 400 | `{"error":"invalid","field":"branchPrice"}` | `branchPrice` `priceMinor`, `priceMinorL` ya da `isActive` ile birlikte, ya da bilinmeyen bir alan taşıyor |
| 400 | `{"error":"invalid","field":"expect"}` | `branchPrice` `expect` ile birlikte (panel bir kez `expect`'siz yeniden dener) |
| 400 | `{"error":"invalid","field":"branchPrice.<alan>"}` | `priceMinor` yok, 0, kesirli ya da tavanın üstünde; `priceMinor: null` iken `priceMinorL` > 0; `effectiveFrom` bozuk ya da dilimsiz; `cancel` fiyatla birlikte |
| 403 | `{"error":"forbidden","field":"branchPrice"}` | LafPOS'un anahtarı (fiyat yazamaz) |
| 400 | `{"error":"invalid","field":"branch"}` | Şube söylenmemiş (eski panel: şube söylemeyen `branchPrice` Tuzla sayılmaz). 3 Aralık 2026'ya dek `branch: "tuzla"` de bu yanıtı alırdı; artık kabul edilir (aşağıda "Tuzla'nın zamanlı fiyatı") |
| 400 | `{"error":"invalid","field":"branchPrice.priceMinor"}` | Şube Tuzla ve `priceMinor: null` ("tabana dön"): Tuzla'nın fiyatı tabanın kendisidir |
| 400 | `{"error":"invalid","field":"id"}` | Seçenek kalemi (yukarıda) |
| 400 | `{"error":"invalid","field":"branchPrice.effectiveFrom"}` | Yeni satırın anı 5 dakikadan eski (geçmişe fiyat yazılmaz) ya da 90 günden ileri |
| 404 | `{"error":"not_found"}` | Kalem sitede yok |
| 409 | `{"error":"single_size"}` | Tek boylu kaleme L fiyatı (L'yi yalnız site açar) |
| 409 | `{"error":"stale","item":{...},"branchPrices":[...]}` | O kalem, şube ve anda **başka fiyatlı** (M ya da L farklı) satır var; ya da iptal edilen satır yok ya da artık yürürlükte (Tuzla'da: tabana işlenmiş); ya da Tuzla'da anı tabana işlenmiş en yeni satırdan geç değil. `item` kalemin şubedeki hâli, `branchPrices` kalemin o şubedeki satırları: panel sitenin ne tuttuğunu görür |

Başarıda yanıt `{"item": {...}, "branchPrices": [...]}`: kalem şubenin
okumasındaki gibi (şu an geçerli fiyat, taban, `priceFrom`) ve kalemin o
şubedeki satırları.

**Yeniden gönderim güvenlidir.** O kalem, şube ve anda **aynı** satır
(aynı `priceMinor` ve `priceMinorL`) zaten varsa yazım aynı yazımın ikinci
gelişidir (panelin isteği satır yazıldıktan sonra süresini doldurdu): 200 ve
taze başarıyla aynı gövde; ikinci satır ve ikinci olay kaydı yok. İki eş
istek aynı anda gelirse de öyle (birincil anahtara takılan, yeniden okuyup
aynı satırı görür). Pencere denetimi önce gelir: anı 5 dakikadan eskiye
düşmüş bir yeniden gönderim 400 alır, satırı ise `GET`'in `branchPrices`'ında
durur. İptalin yeniden gönderimi (satır artık yok) 409 `stale` alır;
`branchPrices` satırın gittiğini gösterir. Yazım olay kaydına `panel:<ad>` ile `branch` ve
`branchPrice` olarak düşer, `pub:menu`'yu düşürür (ping, LafPOS'un menü
işareti, önbellekler). Tuzla dışındaki şubede taban fiyat, Satışta / Tükendi
ve fiyat listesinin tarihi (`menuPricesChangedAt`, Tuzla'nın basılı
listesi) değişmez.

`branchPrices`'taki her satırda 3 Aralık 2026'dan beri `appliedAt` da var
(ekleme): Tuzla'nın tabana işlenmiş satırında işlendiği an (UTC ISO), öteki
her satırda `null`.

Tuzla dışındaki bir şube adına yapılan **her** yazımın (`isActive` dahil)
yanıtındaki `item` o şubenin görünümüdür: `priceMinor` şubenin şu anki
fiyatı, taban `basePriceMinor`'da. Panel kendi taban kopyasını yalnız Tuzla
adına okuduğu ya da yazdığı kalemden günceller.

**Anı gelince hiçbir şey yazılmaz.** Bu yüzden ne etiket düşer ne işaret
oynar:

- LafPOS satırın kendisiyle haberdar olur: şubenin menü özeti
  (`/api/pos/orders/version` `menu`) şubenin fiyat satırlarını, geleceği de,
  içerir; yeni satır yazılınca kasa menüyü çeker ve `nextPriceAt`'i okur, o
  anda bir kez daha çeker (LafPOS tarafı).
- Uygulamanın `/menu?branch=` yanıtının hatırlanan `ETag`'i yalnız şubenin
  bir sonraki fiyat anına kadar geçerlidir (`docs/API-MOBILE.md` §1 "Şube").
- `/masa/<kod>` QR menüsünün önbellek kaydı şubenin geçmiş son fiyat anıyla
  anahtarlanır: an geçince ilk görüntüleme menüyü bir kez yeniden okur
  (`src/lib/seo/site-data.ts` `listSiteMenu`).
- Sipariş fiyatı zaten canlıdır: masa siparişi o anda geçerli şube fiyatıyla
  fiyatlanır (`resolveCafeLines`); açık kalmış uygulama sepeti 409
  `total_changed` alır.

Testler: `tests/sube/branch-prices.test.ts` (çekirdek),
`branch-price-routes.test.ts` (uçlar), `neon-uyanma.test.ts` (özet ve
`ETag`), `site-menu-branch-price.test.ts` (QR menüsü), `db.test.ts`
(`TEST_DATABASE_URL` ile: satırlar, Marina masasının sipariş fiyatı ve QR
menüsü).

### Tuzla'nın zamanlı fiyatı (3 Ara 2026)

Panelin "Hemen / Yarın 05:00 / Başka an" seçimi Marina'da satırla
çalışıyordu; Tuzla'nın fiyatı ise kalemin kendi sütunları (taban) olduğu
için Tuzla adına `branchPrice` 400 alıyordu. Artık iki şube aynı davranır.

- **Duyuru.** Okumanın `writes`'ında `homeBranchPrice: true`. Panel Tuzla
  adına `branchPrice`'ı yalnız bu bayrağı taşıyan bir okumadan sonra
  gönderir. "Hemen" eskisi gibi düz taban yazımıdır (`priceMinor`,
  `branchPrice`'sız); ileri bir an `branch: "tuzla"` + `branchPrice` ile
  gelir.
- **Yazma.** `{"id":"mnu-0011","branch":"tuzla","actor":"Selin",
  "branchPrice":{"priceMinor":15000,"priceMinorL":0,"effectiveFrom":"2026-12-04T05:00:00+03:00"}}`.
  Denetim, yeniden gönderim, 409 `stale` / `single_size`, iptal, olay kaydı
  ve yanıtın biçimi Marina'nınkiyle aynı; yanıttaki `item` Tuzla'nın
  okumasındaki gibidir (taban alanları yok), `branchPrices` kalemin Tuzla
  satırları. Farklar: `priceMinor: null` 400
  `{"field":"branchPrice.priceMinor"}`; şube söylenmezse 400
  `{"field":"branch"}` (yukarıda). Seçenek kalemleri yine 400 `id`.
- **Saklama.** Satır aynı tabloda, `branch = "tuzla"` ile durur (göç
  `20261203120000_menu_item_branch_prices_applied.sql`: yalnız Tuzla
  satırlarının dolduğu `"appliedAt"` sütunu).
- **Okuma anında çözülür.** Anı gelmiş ve tabana işlenmemiş en yeni Tuzla
  satırı tabanın yerine geçer (`baseAt`; L'si 0 ise taban L kalır, tek
  boylu kalem tek boylu kalır). Tabanı okuyan her yer bunu görür: sitenin
  menü sayfaları ve `/masa` QR menüsü (önbellek anahtarı Tuzla'nın bekleyen
  satırlarının anıyla, Marina'nınki gibi), uygulamanın `/menu`'sü (biçim
  aynı, `ETag` sonraki ana kadar), sepet önizlemesi ve sipariş fiyatı,
  panelin ve LafPOS'un okuması (Tuzla'da `priceMinor`, öteki şubede
  `basePriceMinor` ve kendi satırı olmayan kalemin fiyatı), LafPOS'un menü
  özeti. Marina'nın **kendi** satırı Tuzla'nın yeni tabanından önce gelir.
- **Bir kez tabana işlenir, tek işlemde.** Anı gelen satır `menu_items`'a
  bir kez yazılır ve `appliedAt` alır (`src/lib/admin/home-prices.ts`
  `applyDueHomePrices`). Kalem başına tek çağrı, tek işlem: SQL fonksiyonu
  `apply_due_home_price` (göç `20261203130000_apply_due_home_price.sql`)
  kalemin satırını kilitler (`FOR UPDATE`), anı gelmiş işlenmemiş bütün
  satırları işlenmiş yapar ve en yenisinin M / L'sini tabana yazar (L 0
  tabanın L'sini korur, tek boylu kalem tek boylu kalır); o andan geç ya da
  aynı anlı bir satır daha önce işlendiyse yazmaz. Yarıda kalan işlem hiçbir
  şey yazmaz (satır bekler, okuyucular onu çözmeye devam eder); aynı anda
  iki koşu ve elle taban yazımı kalemin kilidinde sıraya girer. Çağrı
  taban fiyat yazımıyla aynı yoldan geçer (`RPC_TAGS`'ta `menu_items` gibi:
  `pub:menu` düşer, panele `menu.changed` pingi gider, LafPOS'un menü
  işareti oynar); ardından fiyat listesinin tarihi (`menuPricesChangedAt`,
  satırın anına; geri gitmez) ve olay kaydı (`panel:<ad>`,
  `scheduledFrom`). Ne zaman: panelin menü okumasında (anı gelmiş satır
  varsa; ardından menü yeniden okunur), her `branchPrice` yazımında
  (kalemin), her taban fiyat yazımından **önce** (panelin `priceMinor` /
  `priceMinorL`'si, sitenin menü formu), sitenin Menü listesi, kalem sayfası
  ve düzenleme formu açılırken ve günlük cron'da. Doğruluk buna bağlı
  değildir (okuma zaten çözer); işlenmesi, sonradan elle yazılan tabanın
  satırı ezmesini sağlar. Kilometre taşı hediyesinin kupon değeri de
  kalemin o anki (zamanlı) fiyatıdır.
- **Anı gelmiş satır yazılırsa** (5 dakikalık pay içinde, "Hemen"
  `branchPrice` ile gelirse) saklanır ve hemen tabana işlenir. Anı,
  kalemin tabana işlenmiş en yeni Tuzla satırından geç değilse (o satır
  zaten tabandır, bu hiç geçerli olmazdı) 409 `stale` ve olağan gövde
  (`item`, `branchPrices`); okuma da böyle bir satırı okumaz.
- **İptal** yalnız henüz işlenmemiş ve anı gelmemiş Tuzla satırını geri
  alır; işlenmiş satır 409 `stale`.
- `/api/mobile/v1` biçimi değişmedi, yalnız değer.

Testler: `npm run test:sube-zamanli-fiyat` (`tests/sube-zamanli-fiyat/`,
CI'da).

## Seçenek fiyatları menüden (S8, 21 Kas 2026)

Ekstra shot, şurup ve ücretli alternatif süt menüde kalem olarak da durur
("Extra Shot" `mnu-0081`, "Syrup" `mnu-0080`, "Alternatif Süt" `mnu-0082`;
kasada ayrı satır çalınır, lafmaliyet onları ürün olarak fiyatlar ve
maliyetler). Seçenek ücreti ise kod sabitinden geliyordu
(`CUSTOMIZATION`): panelden ya da sitede bu kalemlerin fiyatı değişince
uygulama ve LafPOS eski ücreti almaya devam ediyordu (lafmaliyet
`docs/planlar/senkron.md` S8).

Artık `/api/mobile/v1/menu`'nün `customization`'ı ve sipariş fiyatı
(`resolveOptionPricing`) bu üç kalemin `priceMinor`'ını okur
(`optionPricesFromMenu`, `customizationFor`;
`src/lib/mobile/customization.ts`). "Satışta" okunmaz. Kalem yoksa, iki
boyluysa ya da fiyatı geçersizse (tam kuruş değil, 0, tavanın üstü) o
seçenek sabitine düşer. Normal ve laktozsuz süt, "Şurup yok" 0 kalır; ücretli
süt (badem) `mnu-0082`'nin fiyatını alır. Biçim ve kimlikler aynı; LafPOS
yeni ücreti bir sonraki menü eşitlemesinde alır (`upsertOptionGroups`).

## Panel ne zaman çeker

Pingde, ürünler sayfası açılınca (son çekmeden 5 dakika geçtiyse), günlük
cron'da ve "Siteyle eşitle" düğmesinde. Çekme, panelin karaoke çekmesi gibi
tek işlemde ve danışma kilidiyle yazar; sonucu panelin `integration_state`
tablosunda `menu_sync` anahtarında tutulur (son çekme, kaç satır değişti,
kopuk bağlantılar, son hata).

## Fiyat listesi tarihi

Menünün altındaki "fiyatların uygulanmaya başladığı gün"
(`settings."menuPricesEffectiveDate"`, Fiyat Etiketi Yönetmeliği) operatörün
girdiği gündür; bağlantı onu **değiştirmez** (karar OP-PRICE-LISTS: köşkteki
basılı listeler aynı günü taşır, tahmin edilmez). Bunun yerine her fiyat
değişikliği, siteden ya da panelden, `settings."menuPricesChangedAt"`'i
günceller; Kafe menüsü sayfası, son değişiklik girilen günden yeniyse
"Fiyat değişti, fiyat listesinin tarihini güncelle" der.

## Kapsam dışı - bilerek

- **ModPOS (Patron).** Kasanın kendi ürün listesi ve fiyatları üçüncü bir
  kopyadır; iki depo da ona ulaşamaz. Fiyat değişince kasada elle
  güncellenir. Panelin aylık POS raporu ürünleri POS adıyla eşler
  (`pos_mappings`), bu bağlantıdan etkilenmez.
- **Kalem silmek.** Bilerek elle (yukarıda). Kalem açmak
  29 Kasım 2026'dan beri panelden de (yukarıda "Kalem açma"); ad da
  (yukarıda "Kalemin adı"); 1 Aralık 2026'dan beri kategori de (yukarıda
  "Kalemin kategorisi"). Kategorinin kendisini (yeni kategori, etiket,
  sıra) panel yazmaz.
- **Boy boy satış durumu.** Sitede yok; eklenmesi uygulama sözleşmesini
  (`docs/API-MOBILE.md`) değiştirir. Şubeye göre Satışta / Tükendi
  (yukarıda "Şube") ve şubeye göre fiyat (yukarıda "Şube fiyatı") var.
- **Şubenin basılı fiyat listesi.** Fiyat listesinin tarihi
  (`menuPricesEffectiveDate`) tektir ve Tuzla'nındır; şube fiyatı onu ve
  `menuPricesChangedAt`'i değiştirmez. Marina'nın basılı listesinin tarihi
  ayrı bir iştir.
