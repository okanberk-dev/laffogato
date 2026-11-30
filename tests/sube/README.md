# Şube ve sözleşme testleri

21 Kasım 2026'da LafPOS ile sözleşme uyumu için eklendi (şube; seçenek
fiyatları S8; 23 Kasım 2026'da şube fiyatı). 16 Kasım 2026'da kaldırılan `tests/` klasörünün geri gelmesi
değildir, yalnız bu değişikliği tutar (`tests/saved-cards/` gibi). CI'da
koşmaz.

```bash
npm run test:sube
# Gerçek Postgres'e karşı da (yerel, boş; şema kurulu):
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/laf_test npm run test:sube
```

| Dosya                       | Ne tutar                                                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `branches.test.ts`          | Şube kimliği, bilinen şubeler, panelin ve LafPOS'un şubesi, `branch` alanı, 400 / 403                                                                                               |
| `menu-availability.test.ts` | Satışta / Tükendi şubeye göre: görünüm, damga, doğrulayıcının A / B / C senaryoları                                                                                                 |
| `option-prices.test.ts`     | S8: seçenek ücreti menü kalemlerinden, sabite düşme kuralları, laktozsuz 0, sipariş fiyatı                                                                                          |
| `tables-and-sales.test.ts`  | Masa listesi başka şubenin koduyla reddedilir; satışın şube süzgeci ve `byBranch`                                                                                                   |
| `panel-routes.test.ts`      | İmzalı uçlar (veri katmanı taklit): siparişler (`paidAtTill`, `lines[].index`, `closed`), aşama, Gördüm, karaoke, masalar, menü; hangi şube adına okur / yazar                    |
| `branch-prices.test.ts`     | Şube fiyatı çekirdeği: geçerli satır, tabana dönüş, boylar, sonraki an, dönem, anın biçimi ve penceresi, `branchPrice` ayrıştırması, panelin satırı                                   |
| `branch-price-routes.test.ts` | İmzalı menü okuması şubenin fiyatıyla (`basePriceMinor`, `priceFrom`, `nextPriceAt`, panele `branchPrices`), `branchPrice` yazımı ve retleri, uygulamanın `/menu?branch=`'i |
| `site-menu-branch-price.test.ts` | Masanın QR menüsünün önbellek kaydı şubenin fiyat anı geçince bir kez yeniden okunur; Tuzla'nın anahtarı aynı                                                                 |
| `neon-uyanma.test.ts`       | Neon kotası (#229): kasanın güvenlik çekimi ve menü yoklaması değişiklik yokken veritabanına gitmez; önce / sonra saatlik okuma ölçümü; panelin (Tuzla) okuması aynen canlı; şubenin fiyat satırı menü özetini oynatır; `/menu?branch=` `ETag`'i fiyat anına kadar |
| `menu-items-route.test.ts`  | Panelden kalem açma (`POST /api/panel/menu/items`, 29 Kas 2026; veri katmanı taklit): imzasız 401, kasanın anahtarı 403 (gövde ayrıştırılmadan), panelin 201; alan alan 400; aynı ad 409 `duplicate_name` (Türkçe harf ve boşluk), aynı `requestId` 200 `created:false`; `onMenu:false` taslak, olay kaydı, okumada `homeBranch`, `categories`, `writes.create`; kalem öteki şubelerde listesiz doğar (`otherBranchesClosed`; S3'ten önce Tükendi) |
| `menu-rename-route.test.ts` | Panelden kalemin adı (`POST /api/panel/menu` `name`, 29 Kas 2026; veri katmanı taklit): kırpma ve 400 `name`, `expect.name` ve 409 `stale` (koşullu yazım dahil), aynı ad 409 `duplicate_name` (kendi adının yazımı serbest), kasanın anahtarı 403, ad ile fiyat tek `UPDATE`, olay kaydında `previousName` |
| `panel-menu-mark.test.ts`   | Panelin menü işareti (`POST /api/panel/menu/mark`, 29 Kas 2026; veri katmanı taklit, Data Cache bellekte): yalnız panelin anahtarı (kasanınki ve önceki değeri 403, gövde ayrıştırılmadan; imzasız 401; anahtar yok 503), bilinmeyen şube 400, bozuk gövde 400, 1 KB üstü 413; sinyalde `panel` yalnız adı geçen şubede oynar, öteki alanlar aynı; işaret ve sinyal veritabanına gitmez; aynı istek iki kez zararsız; önbellek yoksa alan yok |
| `panel-menu-content.test.ts` | İçerik alanları (S2, 30 Kas 2026; veri katmanı taklit): okumada her kalemde `taxRatePct`, `image`, `desc`, `allergens`, `tags`, eski on alan aynen ve önde, `version` 1; etkin KDV kalemin oranı ya da ayarın menü oranı (`menuItemTaxRate`, uygulamanınkiyle aynı); boş durumlar; görsel adres, `data:` yok; yazım yanıtı aynı görünüm; yazım beş alanı 400 ile reddeder; 150 kalemde eski / yeni yanıt boyutu |
| `panel-menu-images.test.ts` | Görsel adresleri (`menu-panel-images.ts`; veritabanı ve Data Cache bellekte): müşteri menüsünün adresi; liste sorguları data URL'i çekmez, damga (id, `updatedAt`) başına bir kez okunur; fotoğraf değişince yeni adres; süzgeçler büyük-küçük harfe duyarlı `LIKE` (`ILIKE` yok, SQL'i derlenerek), büyük harfli `HTTPS://` adresi de gelir |
| `menu-listed.test.ts`       | Kalemin şubeleri (S3, 30 Kas 2026; veri katmanı taklit): kural (menüde, listeli, tükenmemiş; sütunsuz satır listeli), `listedBranches`, sitenin panelinde listesiz Tükendi sayılmaz; okumada `listed` ve `branches` içerik alanlarının ardında, `version` 1, `writes` aynı; Marina'nın kasası Tuzla'nın kalemini listesiz okur; `listed` yazımı 400; listesizde Tükendi yazmaz, Satışa aç listeler; uygulamanın `/menu`'sü bugünkü veriyle bayt bayt aynı, Marina'ya özel kalem şubesizde yok, `?branch=marina`'da var; 150 kalemde yanıt büyümesi |
| `menu-listed-db.test.ts`    | `TEST_DATABASE_URL` varsa: göçün geri doldurması (yalnız açılıştan beri dokunulmamış Tükendi satırı listesiz olur; web, iki şubenin uygulama menüsü, Marina masası, kasanın ve panelin `isActive`'i önce ve sonra aynı; tekrar zararsız); Marina'ya özel kalem webde ve şubesiz uygulamada yok, Marina'da var, `branches: ["marina"]`; geri alma cümlesi |
| `settings-menu-rate-ping.test.ts` | Ayarlarda menünün KDV oranı değişince panele bir `menu.changed` pingi (`updateSettings`; veri katmanı bellekte, ping taklit): aynı oran, başka oran ya da başka ayar alanı ping atmaz; ping hatası kaydı düşürmez |
| `menu-items-db.test.ts`     | `TEST_DATABASE_URL` varsa: panelin açtığı kalem sitenin `createMenuItem`'ıyla, olay kaydında `requestId`, tekrarı 200, aynı ad 409; panelin okumasında, uygulamanın ve sitenin menüsünde görünür, taslak görünmez; Marina'da listesiz (S3; okuma, `?branch=marina`, masa QR'ı) |
| `db.test.ts`                | `TEST_DATABASE_URL` varsa: şubenin satırı (koşullu yazım), sipariş fiyatı şubede ve S8, masa listesi, bar okuması ve çağrılar, `closed` ve kasada ödenen okuması, dizin; şube fiyatı satırları, Marina masasının sipariş fiyatı ve QR menüsü |
| `pre-branch-data.test.ts`   | `TEST_DATABASE_URL` varsa: şubelerden önce LafPOS'un gönderdiği masa kodları Marina'ya geçer (açık sipariş ve çağrılarıyla), eski Tükendi'ler şubenin satırına iner; Tuzla değişmez |
