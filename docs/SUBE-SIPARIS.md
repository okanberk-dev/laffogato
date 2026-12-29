# Şubeden uygulama siparişi: Marina'da gel-al (S7 / Ş-E12)

Durum: **tasarım, kod yok** (2 Ara 2026). Bu belge bir şey değiştirmez; S7a, S7b ve S7c'nin
neyi, hangi sırayla ve hangi kabulle yapacağını yazar. Kaynaklar: bu deponun `CLAUDE.md`'si
("Şubeler", "Marina şubesi", "Kafede yalnız gel-al", "e-Arşiv", "Masalar", "Köşkün paneli"),
`docs/API-MOBILE.md` §3, §10, §22, Asil yönetim panelinin planı (`RiosenBeq/lafmaliyet`
`docs/planlar/kasa-menu-panelden.md` §9.1-9.3) ve uygulamanın karar 344'ü (`RiosenBeq/lafmobil`
#49). Belgede adı geçen her dosya, fonksiyon ve alan 2 Ara 2026'da `main`'de vardır; olmayanlar
**(yapılacak)** diye işaretlidir.

## 1. Amaç ve kapsam

**Amaç.** Uygulamada Marina şubesini seçen üye, Marina'dan **gel-al** siparişi verebilsin.
Sipariş Marina'nın menüsü, fiyatı, Tükendi'si ve saatiyle alınır, Marina'nın kasasına ve bar
ekranına düşer, Marina'nın parası olarak sayılır.

**Kapsam dışı.**

- **Web sitesinden Marina siparişi yok.** Sahibin sözü: yalnız uygulama. Web'in tek siparişi
  mağaza (kargo) ve o Tuzla'nındır; web'de şube seçimi açılmaz.
- **Kurye yok.** Kurye bugün her şubede kapalı (`mobileApp.ordering.deliveryEnabled = false`).
  Marina adına kurye isteği reddedilir (§4).
- **Kargo Tuzla'da kalır (öneri).** Mağaza kolisi Tuzla'dan çıkar; stok, gönderici adresi ve
  kargo anlaşması tek. Marina adına mağaza siparişi reddedilir (§4).
- Karaoke (oda yalnız Tuzla'da, `KARAOKE_BRANCH`), sadakat damgası, cüzdan ve kuponlar şubeden
  bağımsız kalır.
- Konumdan şube seçimi (Ş-E5b) bu işin parçası değil; uygulamada elle seçim yeter.

## 2. Bugünkü durum (koddan)

Şube bugün yalnız **masa siparişinde** söylenir. Gel-al, kurye ve kargo siparişi her zaman
Tuzla'nındır.

| Konu | Nerede | Bugün |
| --- | --- | --- |
| Şube listesi | `src/lib/panel/branches.ts` `siteBranches`, `HOME_BRANCH` (`tuzla`), `isBranchId`, `branchOf`, `branchLabel` | Ortam `SITE_BRANCHES` (varsayılan `tuzla,marina`) |
| Şubenin kaydı ve saati | `src/lib/seo/branches.ts` `MARINA_BRANCH`, `otherBranchById` | Marina 10:00 - 23:00 (`dailyHours`), adres Viaport Marina (MAD Parfüm'ün yanı), telefon ve koordinat dolu |
| Sipariş gövdesi | `src/lib/mobile/order-schema.ts` `orderFields`, `placeOrderBodySchema`, `previewOrderBodySchema` | `.strict()`: `branch` alanı **yok**; bilinmeyen alan 400 `invalid_body` |
| Siparişin şubesi | `src/lib/admin/store.ts` `placeAppOrder` | `orderBranch` yalnız `fulfillment: "table"` iken masanın şubesi, değilse `HOME_BRANCH`; `orders.branch` yalnız masada yazılır |
| Anahtarlar | `src/lib/mobile/order-pricing.ts` `orderingRefusal(kind, fulfillment, ordering, branch)` | Şube yalnız masada okunur; gel-al ve kurye Tuzla'nın `mobileApp.ordering` anahtarlarına bakar |
| Saat ve elle Açık / Kapalı | `src/lib/mobile/venue.ts` `branchClosedForOrder`, `branchWeeklyHours`, `getBranchOverride` | Her şube kendi saati ve kendi anahtarı (site #324); `placeAppOrder` siparişin şubesine sorar |
| Fiyat ve satış | `store.ts` `resolveCafeLines(lines, rates, branch)` → `priceAtBranch` (`src/lib/panel/branch-prices-core.ts`), `soldAtBranch` (`src/lib/panel/menu-availability-core.ts`), `listBranchAvailability`, `listBranchPrices` | Şube parametresi zaten var; masa dışı sipariş Tuzla'yla çağırır |
| Kapalı mesajı | `src/lib/mobile/orders.ts` `cafeClosedMessage` | Şubenin adıyla: "Marina şu an kapalı; açılış 10:00." |
| Sipariş ve önizleme | `orders.ts` `createAppOrder`, `previewAppOrder` | Masayı anahtarlardan önce çözer, şubesini `orderingRefusal`'a ve `placeAppOrder`'a verir |
| Menü | `GET /api/mobile/v1/menu?branch=` (§1) | Şubenin listesi ve fiyatı (23 Kas 2026) |
| Bootstrap | `src/lib/mobile/menu-mapper.ts` `buildBootstrapBranches`, `BootstrapBranch` | `branches[]` var (S6); sipariş bilgisi (`ordering`) **yok**. Önbellek `s-maxage=300, stale-while-revalidate=3600` |
| Sipariş yanıtı | `src/lib/mobile/order-mapper.ts` | `Order`'da şube **yok**; `etaMinutesFor` gel-al için sabit 15 dk |
| Bar ekranı ve kasa | `src/lib/panel/orders-feed.ts` `readPanelOrders(branch, …)`, `GET /api/panel/orders?branch=` (`chooseBranch`) | Sütuna göre süzer; başka şubenin siparişini ilerletmek 409 `wrong_branch` |
| Online satış | `src/lib/panel/sales-export-core.ts` (`branchOf`, `byBranch`) | Sütuna göre böler; `orders.branch = 'marina'` yazılınca Marina'ya kendiliğinden düşer |
| Personel e-postası | `src/lib/email/staff-order-notice-core.ts` `recipientSourcesForBranch`, `settings."orderNotifyBranches"` (site #333); `src/lib/admin/order-channel.ts` `orderPlaceLabel` | Şubeye göre alıcı hazır; konu "Marina · Gel-al" yazar |
| Telefon bildirimi | `src/lib/push/order-push-core.ts` `orderPushFor`, `src/lib/mobile/order-stage-text.ts` `stageBody` | Şube adı yok: "siparişin hazır, tezgâhta seni bekliyor" |
| "Siparişin hazır" e-postası | `src/lib/email/order-notices.ts` `notifyOrderReady`, `templates/siparis-hazir.html` | "Köşke geldiğinde tezgâhta sipariş numaranı söylemen yeterli." (Tuzla'ya göre) |
| e-Arşiv | `src/lib/invoice/` (`config.ts` `PARASUT_COMPANY_ID`, `parasut-panel-token.ts`) | Şube bilmez; tek Paraşüt firması. Marina **masa** siparişleri de bugün bu firmadan kesilir |
| Ödeme | PayNkolay (`docs/PAYNKOLAY.md`) | Tek üye işyeri; Marina masa siparişinin parası da bugün buraya girer |
| Sadakat | `store.ts` `applyPaymentSucceeded` | Ödenmiş uygulama kafe siparişine damga; şubeye bakmaz |
| "Siparişin hazır" e-postasının alt bandı | `templates/siparis-hazir.html`, `src/lib/email/text.ts` (`SIGNATURE`) | Tuzla'ya sabit: "L'AFFOGATO · TUZLA · İSTANBUL" etiketi, "200 yıllık restore Rum köşkü" satırı, `[KOSK_ADRES]`, `[KOSK_SAAT]`, `[TELEFON]` (gövdedeki "Sorun olursa bizi ara" dahil) ve Tuzla'nın koordinatına sabit "Yol tarifi" (`query=40.8165716,29.3032493`) |
| Hukuk metni | `src/lib/legal/content.ts`, `src/lib/legal/meta.ts` `LEGAL_UPDATED` ("5 Kasım 2026") | 11 yerde "tek şube bulunduğundan konuma bağlı bir işlev yoktur"; ayrıca Sadakat Programı koşullarının tanım tablosunda `Kafe: "{{ADDRESS}} adresindeki {{BRAND}} kafesi (tek şube)"` |

**Uygulama tarafı (lafmobil karar 344, #49).** `BUILD_FEATURES.branchMenus` kapalı anahtarla
şube seçici ve masada masanın şubesinin menüsü hazır. Tuzla dışı şubede masa dışında sipariş
sunmaz ("yalnız masadan" notu). Siparişe şube göndermez.

## 3. Sözleşme eklemeleri (v1 içinde, yalnız ekleme)

Hepsi isteğe bağlı ya da yeni okunur alandır. Alan silinmez, adı ve tipi değişmez, hata kodu ve
HTTP durumu değişmez. `docs/API-MOBILE.md` S7a'nın PR'ında güncellenir ve aynı oturumda
lafmobil'e kopyalanır (oradaki `RECONCILED` hash ayrı PR).

### 3.1 `POST /orders` ve `POST /orders/preview`: isteğe bağlı `branch` (yapılacak)

```jsonc
{
  "kind": "cafe",
  "fulfillment": "pickup",
  "branch": "marina",   // isteğe bağlı; yoksa ya da "" ise "tuzla"
  "lines": [ … ],
  …
}
```

- Değer `GET /bootstrap` `branches[].id`'dir. Yok, `""` ya da `"tuzla"`: bugünkü davranış,
  bayt bayt aynı.
- Biçimsiz ya da `bootstrap.branches`'ta olmayan şube: 400 `invalid_body` ("Şube geçersiz.").
- `kind: "shop"` ile Tuzla dışı şube: 400 `invalid_body` ("Mağaza siparişi Tuzla'dan
  gönderilir.").
- `fulfillment: "table"`: **masanın şubesi geçer**, `branch` yok sayılır (§7.1 K8). Uygulama
  masa siparişinde `branch` göndermez (§3.5); bu kural yalnız sunucunun savunmasıdır.
- Önizleme aynı alanı aynı kuralla okur: sepet siparişin fiyatıyla hesaplanır.

### 3.2 `GET /bootstrap`: `branches[].ordering` (yapılacak)

```jsonc
"branches": [
  { "id": "tuzla", …, "ordering": { "pickup": true,  "delivery": false, "table": true } },
  { "id": "marina", …, "ordering": { "pickup": false, "delivery": false, "table": true } }
]
```

- Tuzla: `pickup = cafeEnabled && pickupEnabled`, `delivery = cafeEnabled && deliveryEnabled`,
  `table = cafeEnabled && tableEnabled` (bugünkü `app.ordering`'den türetilir, ikinci bir kaynak
  değil).
- Tuzla dışı şube: `pickup` o şubenin gel-al anahtarı (§4.1), `delivery` her zaman `false`,
  `table` = `tableEnabled` (masa kuralı bugünkü gibi: Tuzla'nın `cafeEnabled`'ı Marina masasını
  kapatmaz).
- **Alanın varlığı, sunucunun `branch`'ı tanıdığı anlamına gelir.** Uygulama `branch`'ı yalnız
  `ordering.pickup` değeri `true` olan şubeye, yalnız gel-al'da gönderir (§3.5).
- "Şu an açık mı" burada yoktur (önbellek); o `GET /live-status?branch=`'tedir (§6).

### 3.3 `Order`: `branch` ve `branchName` (yapılacak)

`GET /orders`, `GET /orders/{id}` ve `POST /orders` yanıtındaki her siparişe `branch`
(`"tuzla"`, `"marina"`; eski satır `branchOf` ile Tuzla) ve `branchName` (`branchLabel`:
"Tuzla", "Marina") eklenir. Uygulama gel-al siparişinin nereden alınacağını bununla yazar.
Eski uygulama iki alanı yok sayar.

### 3.4 Hata kodları: yeni kod yok

| Durum | Yanıt | Gerekçe |
| --- | --- | --- |
| Biçimsiz ya da listede olmayan `branch`; mağaza sepetinde Tuzla dışı şube | 400 `invalid_body` | Uygulama listede olmayanı gönderemez; bozuk istek |
| Şubenin gel-al anahtarı kapalı; Tuzla dışı şubede `delivery` | 400 `fulfillment_unavailable`, mesaj şubenin adıyla ("Marina'dan gel-al şu an kapalı.") | Sepet doğru, seçenek kapalı: bugünkü anlamı |
| Şube saat dışında ya da elle Kapalı (planlı siparişte o saatte) | 409 `cafe_closed`, `cafeClosedMessage(branch, …)` | Var olan yol, şubenin adıyla |
| Tuzla'nın `cafeEnabled = false` ya da Tuzla'da gel-al ve kurye ikisi kapalı | 409 `ordering_closed` | Değişmez; yalnız Tuzla siparişine uygulanır |
| Şubede tükenen ya da listesiz kalem | 400 `invalid_line` | `soldAtBranch` bugünkü gibi |

Yeni kod açılmaz: uygulama bu kodların hepsine bugün dallanıyor; yeni bir kod eski derlemede
bilinmeyen hata olurdu.

### 3.5 Eski uygulama sürümleri

| Uygulama | Sunucu | Davranış |
| --- | --- | --- |
| Karar 344'ten önceki her derleme | Her sürüm | Şube bilmez, `branch` göndermez: her sipariş Tuzla'nın. **Değişmez.** |
| Karar 344 derlemesi (S7b'siz) | Her sürüm | Marina seçiliyken yalnız masadan; `branch` göndermez. **Değişmez.** |
| S7b derlemesi | S7a'sız sunucu | `branches[].ordering` yok: `branch` göndermez, Marina'da yalnız masadan kalır |
| S7b derlemesi | S7a, Marina anahtarı kapalı | `ordering.pickup = false`: Marina'da yalnız masadan |
| S7b derlemesi | S7a, Marina anahtarı açık | Marina'dan gel-al; yalnız gel-al gövdesinde `branch: "marina"` |
| S7b derlemesi | Her sürüm, masa siparişi | `branch` göndermez; şubeyi masa kodu söyler. Gövde bugünküyle aynı |

İki kural bunu tutar:

1. **Sunucu önce.** Bugünkü şema `.strict()`; `branch`'ı tanımayan sunucu onu 400
   `invalid_body` ile reddeder. S7b, `branch`'ı yalnız `ordering.pickup` değeri `true` olan
   şubeye gönderir.
2. **Uygulama `branch`'ı yalnız gel-al'da ve yalnız Tuzla dışı şubede gönderir:**
   `fulfillment: "pickup"` ve o şubenin `ordering.pickup` değeri `true` iken. Masa siparişinde
   hiç göndermez (şubeyi masa kodu söyler). Böylece Tuzla siparişi ve Marina masa siparişi her
   derlemede bugünkü gövdeyle gider; S7a'nın kodu bir gün geri alınsa da ikisi kırılmaz (§8 S7a
   geri alma).

## 4. Sunucu kuralları (S7a)

### 4.1 Şube başına gel-al anahtarı (yapılacak)

- Yer: `settings."mobileApp".branchOrdering` (jsonb belgenin içinde, **göç yok**):
  `{ "marina": { "pickupEnabled": false } }`. Normalleştirici `src/lib/mobile/app-config.ts`'te:
  `isBranchId` olmayan, `siteBranches`'ta olmayan ve `HOME_BRANCH` anahtarları düşer.
  **Varsayılan kapalı**: kayıt yoksa şubeden gel-al yok.
- `ordering`'in içine değil yanına konur: `toBootstrapApp` `cfg.ordering`'i olduğu gibi telde
  yayar, iç içe bir şube haritası `app.ordering`'e sızardı. Telde yalnız
  `branches[].ordering.pickup` olarak görünür.
- Panel: Mobil › Ayarlar › Sipariş'e "Şubeler" satırı (her Tuzla dışı şube için "Uygulamadan
  gel-al" kutusu, işaretsiz başlar). Yazım bugünkü ayar olay kaydına düşer.
- Tuzla'nın anahtarları değişmez: `cafeEnabled`, `pickupEnabled`, `deliveryEnabled` Tuzla'nındır.
  Tuzla'nın `cafeEnabled`'ı Marina gel-al'ını **kapatmaz** (1 Ara 2026 masa kararıyla aynı,
  §7.1 K6). Marina'yı acil kapatmanın yolu Marina'nın kendi anahtarı ya da Marina'nın elle
  Kapalı'sı (Mobil › Canlı durum, site #324).

### 4.2 Sipariş yolu

1. Şema (`order-schema.ts`): `branch` isteğe bağlı, kırpılır, küçük harfe çevrilir, varsayılan
   `""`. `crossFieldRules`: mağaza sepetinde Tuzla dışı şube 400 `invalid_body`.
2. `createAppOrder` ve `previewAppOrder` (`orders.ts`): şube = masa varsa masanın şubesi, yoksa
   `body.branch || HOME_BRANCH`. Şube `siteBranches(process.env)`'te ve `otherBranchById`'de
   (ya da Tuzla) değilse 400 `invalid_body`. Masa çözümü bugünkü yerinde kalır (anahtarlardan
   önce).
3. `orderingRefusal` (`order-pricing.ts`): mevcut `branch` parametresi gel-al ve kuryede de
   okunur. Tuzla: bugünkü kural. Tuzla dışı: `delivery` 400 `fulfillment_unavailable`;
   `pickup` şubenin `branchOrdering` anahtarı kapalıysa 400 `fulfillment_unavailable`.
   Fonksiyonun imzası saf kalır; anahtar haritası `OrderingRules`'a isteğe bağlı alan olarak
   eklenir.
4. `placeAppOrder` (`store.ts`): `orderBranch` gel-al için de girdinin şubesini alır;
   `orders.branch` masa dışında da yazılır (bugün yalnız masa bloğunda). Gerisi zaten şubeli:
   `branchClosedForOrder` (şubenin saati ve kendi elle anahtarı; planlı siparişte o saatte),
   `resolveCafeLines` (`priceAtBranch`, `soldAtBranch`, arşivli kalem satılmaz).
5. Teslim yeri: Marina'nın adresi `src/lib/seo/branches.ts` kaydından (bootstrap
   `addressLines` zaten taşır). Yeni ayar yok.
6. Hazırlık süresi: `etaMinutesFor` gel-al için 15 dk kalır, iki şubede aynı (§7.1 K9).
   `settings.pickupReadyMinutes` bugün yalnız sitenin metnidir; şube başına süre bu işte açılmaz.
7. `clientOrderId` tekrarı, açık sipariş tavanı (`MAX_OPEN_ORDERS`), cüzdan, kupon, kurumsal
   fatura ve ödeme sayfası değişmez.

### 4.3 Sipariş yazıldıktan sonra

- **Kasa ve bar ekranı:** hazır. `GET /api/panel/orders?branch=marina` Marina'nın gel-al
  siparişini verir, Tuzla'nınki vermez; `orders.changed` pingi ve LafPOS'un şube sürüm sinyali
  (`/api/pos/orders/version`) bugünkü gibi. Aşama yazımı başka şubeye 409 `wrong_branch`.
- **Online satış:** hazır. `GET /api/panel/sales` `byBranch.marina` ve `?branch=marina`
  siparişi Marina'ya sayar.
- **Personel e-postası:** hazır. Marina'nın listesi (`orderNotifyBranches.marina`) varsa ona,
  yoksa genel listeye gider; konu "Yeni sipariş #… · Marina · Gel-al · …".
- **Telefon bildirimi (yapılacak):** `stageBody` Tuzla dışı şubede gel-al hazır olunca şubenin
  adını söyler: "#123 numaralı siparişin hazır, Marina'da tezgâhta seni bekliyor." Tuzla'nın
  metni aynı kalır (§7.1 K11).
- **"Siparişin hazır" e-postası (yapılacak):** `siparis-hazir.html` ve düz metni (`text.ts`)
  bugün baştan sona Tuzla'yı yazar (§2): gövdede "Köşke geldiğinde" ve "Sorun olursa bizi ara:
  [TELEFON]", alt bantta "L'AFFOGATO · TUZLA · İSTANBUL", "200 yıllık restore Rum köşkü",
  `[KOSK_ADRES]`, `[KOSK_SAAT]`, `[TELEFON]` ve Tuzla'nın koordinatına sabit "Yol tarifi".
  Tuzla dışı şubede gövde ve alt bant şubenin kaydından gelir (`src/lib/seo/branches.ts`):
  şubenin adı (`name`; gövdede kısa ad `branchLabel`, "Marina'ya geldiğinde"), adresi (`branchAddressLines`), saati
  (`hoursLabel`), telefonu (`branchTel`) ve "Yol tarifi" (`branchMapUrl`, `mapsQuery` ile;
  Marina'nın koordinatı boş). "Rum köşkü" satırı yazılmaz. Telefon boşken gövdedeki "bizi ara"
  cümlesi ve alt banttaki telefon basılmaz (bugün Marina'nın telefonu boş). Şablonun Tuzla hâli
  değişmez.
- **Sadakat:** değişmez. Marina'nın gel-al siparişi de damga kazandırır (§7.1 K13).
- **Panelin zili (Asil yönetim paneli, yapılacak, panel deposunda):** Marina'nın "Uygulama
  siparişleri" özelliği ve zili siparişin şubesine göre çalmalı (plan §9.3 madde 4). Sitenin
  verdiği `branch` yeter; yeni alan gerekmez.

## 5. Para ve belge

- **Ödeme.** Tek PayNkolay üye işyeri hesabı. Marina gel-al'ının parası da buraya girer.
  Marina'nın masa siparişi bugün zaten öyle.
  - Marina **aynı tüzel kişiyse** (aynı vergi numarası): sorun yok. Hakediş tek hesaba gelir,
    şube ayrımı panelin `byBranch`'iyle yapılır.
  - Marina **ayrı tüzel kişiyse**: başka bir şirketin satış parası bizim hesabımıza girer. Bu
    hukuki ve muhasebe sorunudur (tahsilat başkası adına, fatura ile tahsilatın şirketi farklı).
    Çözüm Marina'nın kendi üye işyeri hesabıdır; o, ödeme katmanında şubeye göre hesap seçimi
    ister (yeni iş, bu tasarımın dışında). Cevap gelene dek Marina'nın gel-al anahtarı açılmaz.
    Aynı soru bugünkü Marina masa siparişleri için de geçerlidir.
- **e-Arşiv.** Site şube bilmez, tek Paraşüt firmasından keser (`PARASUT_COMPANY_ID`). Aynı tüzel
  kişide bu doğrudur; gel-al'ın fatura zamanlaması (`InvoiceRoute` `pickup`) iki şubede aynıdır.
  Ayrı tüzel kişide iki yol var:
  1. **"Elle kesilecek"** (var olan yol, `ManualCode`): Marina siparişleri elle işaretlenir.
     İşaretleyen kural bugün yok (yapılacak, küçük: `invoice-core.ts`'te şubeye bakan bir neden).
  2. **Marina'nın kendi Paraşüt bağlantısı:** panel şube başına hesabı zaten destekliyor ve
     belirteci firma numarasına göre veriyor (panel `docs/PARASUT.md`, `POST
     /api/panel/parasut/anahtar` `companyId`). Site tarafı şube başına firma numarası ister
     (yapılacak).
- **Online satış okuması:** `byBranch` hazır; Marina'nın gel-al'ı kafe online satış olarak
  Marina'ya düşer.
- **Kupon ve cüzdan:** şubeden bağımsız. Ayrı tüzel kişide Tuzla'da yüklenen cüzdanın Marina'da
  harcanması da iki şirket arası alacak doğurur; aynı soruya bağlıdır.

## 6. Hukuk metinleri

- `src/lib/legal/content.ts` 11 yerde "tek şube bulunduğundan konuma bağlı bir işlev yoktur"
  der (ÖBF ve MSS dahil; `CLAUDE.md` "Marina şubesi" bunu "12 belge" diye anar). Marina'dan
  gel-al açılınca sipariş Tuzla dışında da teslim edilir; metin yanlış olur.
- Aynı dosyada Sadakat Programı koşullarının tanım tablosu "Kafe"yi tek adres olarak tanımlar:
  `"{{ADDRESS}} adresindeki {{BRAND}} kafesi (tek şube)"`. Marina siparişi damga kazandırdığı
  için (bugün masada da, `applyPaymentSucceeded` şubeye bakmaz; §7.1 K13) bu tanım da
  revizyona girer; yoksa yayımlanan program metni ile uygulama ayrışır.
- Ön bilgilendirme ve mesafeli satış metninde teslim yeri ve satıcı bilgisi (`LEGAL_ENTITY`,
  `src/lib/legal/entity.ts`) Tuzla'yı yazar. Ayrı tüzel kişide satıcı da değişir.
- Düzeltme bir hukuk revizyonudur: `LEGAL_UPDATED` (`src/lib/legal/meta.ts`) taşınır, üyeler
  yeni sürümü onaylar. **Sahibin işi**; anahtar ondan önce açılmaz. Metin taslağı S7c'de hazırlanır,
  avukat okuması sahibin kararıdır.
- Masa siparişi Marina'da bugün açık; aynı cümleler bugün de tam doğru değil (`CLAUDE.md`
  "Marina şubesi"). Revizyon ikisini birlikte düzeltir.

## 7. Kararlar

### 7.1 Önerilen seçenekle karara bağlananlar

Sahibin kuralı: "önerdiğin gibi ilerle". Her biri çevrilebilir.

| # | Karar | Gerekçe | Nasıl çevrilir |
| --- | --- | --- | --- |
| K1 | Web'den şube siparişi yok | Sahibin sözü: yalnız uygulama | Web ödemesine şube seçimi (ayrı iş) |
| K2 | Kurye Marina'da kapalı; Marina adına `delivery` 400 `fulfillment_unavailable` | Kurye her şubede kapalı; Marina'nın kuryesi, bölgesi ve ücreti yok | Şube anahtarına `deliveryEnabled` ve şube kurye ücreti |
| K3 | Kargo Tuzla'da kalır; Marina adına mağaza siparişi 400 `invalid_body` | Tek stok, tek gönderici adresi, tek kargo anlaşması | Mağazaya şube stoğu (büyük iş) |
| K4 | Alanın adı `branch`, değeri bootstrap `branches[].id` | Masa (`table.branch`), menü (`?branch=`) ve panel uçlarıyla aynı kimlik | - |
| K5 | Anahtar `mobileApp.branchOrdering`, varsayılan kapalı, göç yok | Ayarlar zaten jsonb; geri alma tek tık; yayın anahtar kapalıyken risksiz | Ayrı tablo |
| K6 | Tuzla'nın `cafeEnabled`'ı Marina gel-al'ını kapatmaz | 1 Ara 2026'daki masa kararıyla aynı: "kafe siparişi" köşkün anahtarı | Ana anahtar iki şubeyi de kapatır (tek satır) |
| K7 | Yeni hata kodu yok | Uygulama var olan kodlara dallanıyor | Gerekirse yeni kod, uygulama sürümüyle |
| K8 | Masa siparişinde masanın şubesi geçer, `branch` yok sayılır | Basılı kart fiziksel gerçektir; bugünkü masa davranışı değişmez | Uyuşmazlıkta 400 |
| K9 | Gel-al hazırlık süresi iki şubede 15 dk (`etaMinutesFor`) | Bugün Tuzla'da da sabit; şube ayarı kimse istemeden açılmaz | Şube anahtarına süre alanı |
| K10 | Gel-al adresi `src/lib/seo/branches.ts` kaydından | Tek kaynak; web kartı ve bootstrap aynı kaydı okur | - |
| K11 | Telefon bildirimi ve "Siparişin hazır" e-postası Tuzla dışında şubenin adını söyler; e-postanın gövdesi ve alt bandı (adres, saat, telefon, "Yol tarifi") şubenin kaydından gelir, boş telefon basılmaz (§4.3); Tuzla'nın metni aynı | Yanlış şubeye gelen müşteri riski: Tuzla'nın koordinatına sabit "Yol tarifi" Marina müşterisini Tuzla'ya götürür | - |
| K12 | `Order`'a `branch` ve `branchName` | Uygulama siparişin nereden alınacağını göstermeli | - |
| K13 | Sadakat, cüzdan ve kupon şubeden bağımsız | Plan §9.3 madde 5; tek üyelik. Marina'da da damga kazanılması için Sadakat Programı koşullarındaki "Kafe (tek şube)" tanımı hukuk revizyonuna girer (§6) | Şube başına kart (büyük iş) |
| K14 | Uygulama `branch`'ı yalnız gel-al'da, Tuzla dışı şubede ve o şubenin `ordering.pickup` değeri `true` iken gönderir; masa siparişinde hiç | Eski sunucuda 400'ü önler; kod geri alınsa da Tuzla siparişi ve Marina masa siparişi kırılmaz (§3.5) | - |
| K15 | Açılış GEÇİŞ Marina panel kipinde ve Marina'nın menü / fiyat farkı sıfırken | Marina'nın fiyatı ve listesi kasayla ve uygulamayla aynı olmalı | - |

### 7.2 Sahibe sorulacaklar

1. Marina, Tuzla ile aynı şirket mi (aynı vergi numarası)?
2. Marina'nın uygulama satışlarının parası bugünkü PayNkolay hesabına girebilir mi?
3. Marina'nın faturası Tuzla'nın Paraşüt hesabından mı kesilsin, Marina'nın kendi hesabından mı?
4. Hukuk metinlerindeki "tek şube" cümlelerini ve sadakat koşullarındaki "Kafe" tanımını
   Marina'yı da anlatacak şekilde değiştirelim mi?
   (Üyeler yeni metni yeniden onaylar.)
5. Marina'dan gel-al hangi gün açılsın?

Öneri: 1'e "evet" gelirse 2 ve 3 "bugünkü gibi" olur; 4 açılıştan önce şarttır.

## 8. Aşamalar

### S7a: site arka ucu (boy M)

Kapsam: §3 ve §4 (anahtar kapalı yayımlanır). Dosyalar: `order-schema.ts`, `order-pricing.ts`,
`orders.ts`, `store.ts` (`placeAppOrder`), `app-config.ts` ve Mobil › Ayarlar formu,
`menu-mapper.ts` (`BootstrapBranch.ordering`), `order-mapper.ts`, `order-stage-text.ts`,
`order-notices.ts`, `siparis-hazir.html` ve `text.ts`, `docs/API-MOBILE.md` §3, §10, `Order`. Kullanıcıya
dönük: sürüm ve `CHANGELOG.md`.

Testler `tests/sube/` altında (`npm run test:sube`, CI'da değil): `branch`'sız gövde bugünkü
yanıtı verir; anahtar kapalıyken Marina gel-al 400 `fulfillment_unavailable`; açıkken fiyat
Marina'nın şube fiyatı, Tükendi Marina'nın, saat Marina'nın (planlı dahil), `orders.branch =
'marina'`; Marina adına kurye ve mağaza reddi; masa siparişinde `branch` yok sayılır; bootstrap
`ordering` değerleri; `Order.branch`; bar ekranı `?branch=marina`'da görünür, Tuzla'da görünmez;
`byBranch`.

Kabul: `branch` göndermeyen her istek bugünküyle aynı alanları ve değerleri alır (yalnız yeni
alanlar eklenir); anahtar kapalı yayımlanır; CI yeşil (typecheck, lint, build, iz denetimi).

Geri alma: anahtarı kapat (sunucu ayarı her siparişte okur, anında). Kodu geri almak göçsüzdür.
S7b sahadayken sıra: önce anahtar kapanır, bootstrap penceresi (en çok ~65 dk) geçer, sonra kod
geri alınır. Anahtar kapalıyken uygulama `ordering.pickup = false` görür ve `branch` göndermez.
Önce kod geri alınırsa, bayat bootstrap'ta `ordering.pickup = true` gören uygulamanın Marina
gel-al isteği o pencerede 400 `invalid_body` alır (Tuzla'ya düşmez, reddedilir). Tuzla siparişi
ve Marina masa siparişi `branch` taşımadığı için iki sırada da etkilenmez (K14).

### S7b: uygulama (lafmobil, boy M)

Kapsam: karar 344'ün üstüne. Şubenin `ordering.pickup`'ı açıksa "yalnız masadan" notu kalkar,
gel-al sunulur; gövdeye ve önizlemeye `branch` (yalnız `fulfillment: "pickup"` iken, yalnız
Tuzla dışı şubede ve o şubenin `ordering.pickup` değeri `true` iken; masa siparişinde hiç);
ödeme adımında şubenin adı ve adresi; sipariş ekranında `branchName`; `docs/API-MOBILE.md`
kopyası ve `RECONCILED` hash. Mağaza sürümü sahibin hesabından.

Kabul: S7a'sız sunucuda ve anahtar kapalıyken davranış karar 344'le aynı; açıkken Marina gel-al
siparişi Marina fiyatıyla verilir, sipariş ekranı "Marina" yazar; Tuzla siparişinin ve Marina
masa siparişinin gövdesi değişmez, `branch` taşımaz (testle).

Geri alma: sunucu anahtarı (anında, bootstrap penceresiyle); derleme anahtarı
(`BUILD_FEATURES`) yeni sürümde.

### S7c: sahibin adımları ve açılış (boy S)

Sıra: §7.2'nin cevapları → hukuk revizyonu yayında (`LEGAL_UPDATED`) → GEÇİŞ Marina panel
kipinde, fark sıfır → Marina'nın personel e-posta listesi (Ayarlar › Bildirimler) → Asil yönetim
panelinde Marina'nın zili → anahtar açık → ilk sipariş izlenir. İlk gerçek kartlı ödeme
sahibin işidir (canlı anahtarla deneme ajanın değil).

Kabul: ilk Marina gel-al siparişi Marina kasasında görünür, Tuzla'nınkinde görünmez; personel
e-postası Marina listesine gider; online satışta `byBranch.marina`'ya düşer; faturası §7.2'nin
cevabına göre kesilir ya da "elle kesilecek" olur.

Geri alma: anahtarı kapat.

## 9. Riskler

| # | Risk | Önlem |
| --- | --- | --- |
| R1 | Eski uygulama sürümleri | Hiçbiri `branch` göndermez; Tuzla'ya sipariş verir, davranışları değişmez (§3.5) |
| R2 | Yeni uygulama eski sunucuya `branch` gönderir: `.strict()` şema 400 verir | `branch` yalnız gel-al'da ve `ordering.pickup` değeri `true` olan şubeye, masada hiç (K14); sunucu önce yayımlanır; geri almada önce anahtar (§8 S7a) |
| R3 | Bootstrap önbelleği (`s-maxage=300` + 1 saat bayat): açılan anahtar uygulamaya en çok ~65 dk'da ulaşır, kapanan anahtar o süre gösterilmeye devam eder | Karar sunucuda her siparişte okunur; kapalıysa 400 `fulfillment_unavailable` ve şubenin adıyla mesaj; açılış saati buna göre planlanır |
| R4 | GEÇİŞ bitmeden açılırsa Marina'nın fiyatı ve listesi kasa ile uygulama arasında ayrışır | K15: açılış GEÇİŞ Marina panel kipinden ve fark sıfırdan sonra |
| R5 | Marina kasası kapalıyken (bilgisayar kapalı, bağlantı yok) ödenmiş sipariş görülmez | Saat ve elle Kapalı Marina'nın; personel e-postası Marina listesine; masada da bugün aynı risk |
| R6 | Müşteri Marina'ya sipariş verip Tuzla'ya gider | Ödeme adımında, sipariş ekranında, bildirimde ve e-postada şubenin adı ve adresi (K11, K12) |
| R7 | Ayrı tüzel kişide para ve fatura yanlış şirkete gider | §7.2 cevaplanmadan anahtar açılmaz; aynı soru bugünkü Marina masa siparişleri için de açık |
| R8 | Hukuk metni gerçeği anlatmaz | Revizyon açılıştan önce (§6) |
| R9 | Sahip Tuzla'nın "kafe siparişi" anahtarının iki şubeyi de kapattığını sanır | Panelde Marina satırının yanında yazılır; K6 tek satırda çevrilir |
| R10 | Marina'nın telefonu boş: müşteri şubeyi arayamaz | Bootstrap boş gönderir; uygulama olanı basar; sahip söyleyince `seo/branches.ts`'e yazılır |

## 10. Bu belgede doğrulanmayanlar

- Uygulama kodu yalnız lafmobil `main`'inin günlüğünden ve `docs/KALAN-ISLER.md`'den okundu
  (karar 344, #49, `BUILD_FEATURES.branchMenus`); ekranlar denetlenmedi.
- Asil yönetim panelinin "Uygulama siparişleri" zilinin şubeye göre çalışıp çalışmadığı panel
  kodunda okunmadı (plan §9.3 madde 4'e dayanır).
- Marina'nın tüzel kişiliği, PayNkolay sözleşmesinin şube ya da işyeri adresi şartı ve e-Arşiv
  faturasında şube adresi gerekip gerekmediği bilinmiyor; §7.2'ye ve muhasebeciye bağlı.
- Canlı ayarlar (Marina'nın elle anahtarı, `orderNotifyBranches`, `SITE_BRANCHES`) okunmadı;
  koddaki varsayılanlar yazıldı.
