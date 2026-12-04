# API-MOBILE — laffogato.net ↔ uygulama sözleşmesi (v1)

> Bu belge iki deponun ortak sözleşmesidir. Site tarafı `RiosenBeq/laffogato`
> (`src/app/api/mobile/v1/**`), uygulama tarafı **`RiosenBeq/lafmobil`**
> (`src/data/http.ts` + `src/data/queries.ts`) bu belgeye göre yazılır.
> **Belge önce, kod sonra.** Kopyası site deposunda `docs/API-MOBILE.md`
> olarak durur; ikisi aynı olmalı.
>
> **v1 kırılmaz.** Uygulama mağazadan yayınlanmış sürümlerle sahada; eski
> sürümler güncellenmeden aynı uçlara istek atar. Alan silme/yeniden
> adlandırma, tip değiştirme, zorunlu yeni istek alanı ve kimlik yöntemi
> değişikliği yok — yalnız ekleme. Kırıcı değişiklik gerekiyorsa `/v2` açılır.
>
> **Web ile ortak iş mantığı uçtan değil kütüphaneden paylaşılır.** Web'in
> kimliği bcrypt çerez oturumu, uygulamanınki Supabase bearer token'ı; web bir
> mobil ucu HTTP ile çağıramaz. Saf kuralları `*-core` modülünde tut, iki yüzey
> de aynı fonksiyonu çağırsın — bkz. §7 karaoke (`karaoke-core.ts`, web
> `/karaoke` sayfası ile `POST /karaoke/reservations` aynı
> `createReservation`'a iner).

Kaynak tasarım: operatörün Claude Design belgesi "Laffogato App v2" (28 ekran).
Karar kayıtları: `docs/DESIGN-UYGULAMA.md`.

---

## 0. Genel kurallar

| Kural        | Değer                                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Taban        | `https://laffogato.net/api/mobile/v1`. Kanonik ad **apex** (22 Eyl 2026): canonical, sitemap ve JSON-LD `@id`ler onu yayımlar; `www` **308** ile apex'e yönlenir. `EXPO_PUBLIC_API_BASE_URL` yalnız **origin** tutar (`https://laffogato.net`), yolu `src/data/api.ts` ekler. **Taban her zaman Vercel'de Production olan host olmalı, yönlendiren değil:** OkHttp ve NSURLSession cross-host 308'de `Authorization`ı düşürür — yönlendiren hosta bağlanan uygulama her yetkili çağrıda sessizce 401 alır. |
| Para         | **Her zaman kuruş integer** (`priceMinor: 19500`). Dize fiyat yok.                                                                                                 |
| Zaman        | ISO-8601 (UTC, `Z`)                                                                                                                                                |
| Kimlik       | `Authorization: Bearer <Supabase access JWT>`. Sunucu `supabase.auth.getUser(jwt)` ile doğrular, `user.email` → Neon `customers` satırı (yoksa **oluşturur**).     |
| Hata gövdesi | `{ "error": "<kod>", "message": "<Türkçe, kullanıcıya gösterilebilir>" }`                                                                                          |
| HTTP         | 200/201 · 400 geçersiz istek · 401 kimlik yok/geçersiz · 403 e-posta doğrulanmamış (sipariş) · 404 · 409 çakışma (stok/kapalı) · 429 · 503 veritabanı ulaşılamıyor |
| Runtime      | Her route: `export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 15;` Tek istisna `POST /fal` (§20): `maxDuration = 30`, çünkü model yorumu 20 saniyeye kadar sürer; uygulama bu uca 30 sn zaman aşımı verir. |
| Sızıntı      | Store satırı doğrudan JSON'a **yayılmaz**; her uç açık izin-listesi eşleyici kullanır.                                                                             |
| Fiyat        | **İstemciden fiyat alınmaz.** Sipariş tutarı sunucuda DB fiyatı + seçenek fiyatından hesaplanır.                                                                   |
| Sürüm        | Yol ile (`/v1/`). v1 içinde yalnız ekleme yapılır.                                                                                                                 |

Kimlik yardımcısı (site): `src/lib/mobile/auth.ts` →
`requireMobileCustomer(request): Promise<{ customer: PublicCustomer; supabaseUserId: string } | NextResponse>`.
`customers` satırı e-postayla eşleşir; yoksa `name = user.user_metadata.full_name ?? ""`,
`emailVerified = !!user.email_confirmed_at`, `passwordHash = ""` (parolasız; site
girişi Supabase üzerinden yapılır) ile oluşturulur. Site tarafında aynı e-posta
zaten varsa o satır kullanılır (**tek üyelik**).

---

> **Uygulama notu (site, 30 Ağu 2026).** `requireMobileCustomer` ayrıştırılmış
> birlik döner: `{ ok: true, customer, user, supabaseUserId } | { ok: false, response }`
> (route: `if (!auth.ok) return auth.response`). Kimlik hataları: **401** `unauthorized`
> (başlık yok / bozuk / geçersiz / süresi dolmuş) · **403** `account_disabled` ·
> **403** `email_unverified` (e-posta mevcut bir üyeye ait ve Supabase'de henüz
> doğrulanmamış — kimlik katmanında, her kimlikli uçta; satır zaten bu Supabase
> kimliğine bağlıysa — üyenin kendi açtığı satır — reddedilmez, 23 Eyl 2026:
> önceden onaysız yeni üye ikinci istekten itibaren kendi hesabından kilitleniyordu) ·
> **503** `auth_unavailable` (Supabase'e ulaşılamadı; Supabase'in **429**/**408**
> yanıtı da buraya düşer, 23 Eyl 2026 — önceden 401'di ve uygulama üyeyi
> çıkarıyordu) · **503** `unavailable` (bu
> veritabanına ulaşılamadı). Ortak kodlar: **400** `invalid_json` (gövde JSON değil),
> Zod reddi **400** `invalid_body` (sipariş/promo uçları) ya da `invalid_request`
> (me/adres/davet/karaoke uçları); beklenmeyen hata **500** `internal`. Kimlik
> gerektiren uçlar `Cache-Control: private, no-store` döner. Ayrıntı: `docs/AUTH-BRIDGE.md`.

## 1. `GET /menu` — kafe menüsü (herkese açık)

```jsonc
{
  "categories": [
    {
      "key": "espresso",
      "title": "Espresso Based",
      "subtitle": "…",
      "italian": "…",
      "note": "…",
      "items": [
        {
          "id": "mnu-0007", // menu_items.id — sipariş bu id ile verilir
          "categoryKey": "espresso",
          "name": "Cappuccino",
          "description": "…",
          "priceMinor": 19500, // M (ya da tek boy)
          "priceLargeMinor": 21000, // L; tek boy ise null
          "tags": ["signature"], // signature | new | iced | nuts
          "hue": "caramel",
          // Yüklenen fotoğraf: sürüm damgalı mutlak URL (aşağı bak), ya da null
          "image": "https://laffogato.net/gorsel/menu/mnu-0007?v=6f1c2a9d3b40",
          // 24 Eyl 2026, eklemeli: sahne ailesi, dekupe, kap biçimi (aşağı bak)
          "backdrop": "caramel",
          "photoCutout": false,
          "vessel": null,
          // 17 Eki 2026, eklemeli: fiyatın içindeki KDV oranı, tam yüzde (aşağı bak)
          "taxRatePct": 10,
          // 18 Eki 2026, eklemeli: TGK Ek-1 alerjen grupları; girilmemişse alan yok (aşağı bak)
          "allergens": ["sut"],
          // 5 Kas 2026, eklemeli: içeceğin sunduğu seçenek grupları; [] = hiçbiri (aşağı bak)
          "optionGroups": ["milk", "roast", "sugar", "syrup", "extraShot"],
        },
      ],
    },
  ],
  "customization": {
    // src/lib/mobile/customization.ts; ücretli seçeneklerin fiyatı 21 Kas
    // 2026'dan beri menü kalemlerinden (S8): şurup mnu-0080, ekstra shot
    // mnu-0081; kalem yoksa ya da fiyatı geçersizse aşağıdaki sabit.
    // Ücretli süt (badem) sabitte kalır (25 TL), menüdeki "Alternatif Süt"
    // (mnu-0082, 50 TL) okunmaz: sahibin kararı, 22 Kasım 2026.
    // Biçim ve kimlikler değişmedi.
    "milks": [
      { "id": "normal", "label": "Normal", "priceMinor": 0, "allergens": [] },
      { "id": "lactose-free", "label": "Laktozsuz", "priceMinor": 0, "allergens": [] },
      // "oat" (Yulaf) 5 Kas 2026'da kalktı: yeni satırda reddedilir, eski
      // siparişlerde "oat" kimliği durur (yalnız ekleme kuralı veriyi değil
      // alanı korur; uygulama süt listesini her zaman buradan okur).
      { "id": "almond", "label": "Badem", "priceMinor": 2500, "allergens": ["nuts"] },
    ],
    "roasts": [
      { "id": "intense", "label": "Yoğun" },
      { "id": "light", "label": "Hafif" },
    ],
    "syrups": [
      { "id": "none", "label": "Şurup yok", "priceMinor": 0 },
      {
        "id": "vanilla",
        "label": "Vanilya",
        "priceMinor": 5000,
        "allergens": [],
      },
      {
        "id": "caramel",
        "label": "Karamel",
        "priceMinor": 5000,
        "allergens": [],
      },
      {
        "id": "hazelnut",
        "label": "Fındık",
        "priceMinor": 5000,
        "allergens": ["nuts"],
      },
    ],
    "extraShotMinor": 5000,
    "sugarMax": 3,
  },
  "updatedAt": "2026-08-30T…Z",
}
```

Cache: `public, s-maxage=60, stale-while-revalidate=60` (6 Kas 2026'dan beri;
öncesinde `s-maxage=300, stale-while-revalidate=300`, 28 Eki 2026'ya kadar
`stale-while-revalidate=3600`; pencere aşağıda "Tazelik penceresi").
Uygulama boyları **veriden** çizer: `priceLargeMinor === null` → tek boy; değilse M/L.
(Tasarımdaki S/M/L üçlüsü katalogda yok — karar kaydı 6.)

**`milks[].allergens` (23 Eyl 2026, yalnız ekleme).** Şuruplardaki alanın aynısı, aynı
sözlük: badem sütü `["nuts"]`, diğerleri `[]`. Önceden süt seçeneklerinde alan yoktu ve
badem sütünü seçen üyeye hiçbir alerjen uyarısı çizilmiyordu (lafmobil kural 4). Eski
sürümler alanı okumaz, bir şey kırılmaz; uygulama alanı **yoksa** `[]` sayar.

### `image` — sürümlü URL (9 Eyl 2026, yalnız ekleme)

`image` **mutlak URL ya da null**; tipi değişmedi, anlamı netleşti.

| Değer | Ne demek |
| --- | --- |
| `https://laffogato.net/gorsel/menu/<id>?v=<12 hex>` | Panelden yüklenmiş fotoğraf. `v`, fotoğrafın kendi baytlarının sha256'sının ilk 12 hanesi. |
| `https://…` (başka host) | Adminin yapıştırdığı dış adres; olduğu gibi geçer, damga yok, önbelleğine o host karar verir. |
| `https://laffogato.net/menu/<dosya>.webp` | Depoyla gelen sabit dosya (`public/`); damga yok, dosya adı zaten sabit. |
| `null` | Fotoğraf yok — uygulama kendi çizimini kullanır. |

**Damganın sözü:** aynı fotoğraf → **aynı URL** (hiçbir şey yeniden inmez);
değişmiş fotoğraf → **daha önce hiçbir önbelleğin görmediği URL** (CDN de,
uygulamanın URL ile anahtarlanan disk önbelleği de anında ıskalar). Damga
`menu_items.updatedAt`'ten değil **içerikten** türer: kalemin adı ya da fiyatı
değiştiğinde fotoğraf yeniden indirilmez.

**Önbellek başlıkları** (`/gorsel/**`):

| İstek | `Cache-Control` |
| --- | --- |
| `?v=` içeriğe uyuyor | `public, max-age=31536000, s-maxage=31536000, immutable` |
| `?v=` yok ya da tutmuyor | `public, max-age=300, s-maxage=300` |

`immutable` burada temenni değil tanım: `v` servis edilen baytların damgasıdır,
o URL başka bayt döndüremez. Uygulama sürümlü URL'yi **süresiz** saklayabilir;
`expo-image` için `cachePolicy="memory-disk"` doğru seçimdir ve `staleTime`
düşürmeye gerek yoktur — URL değişmediyse indirme de yoktur.

Rota `If-None-Match` kabul eder: eşleşirse gövdesiz **304**. `ETag`, fotoğrafın
tam sha256'sıdır (`"<64 hex>"`), `v` onun ilk 12 hanesi.

> **Eski sürümler.** URL'yi sunucu üretir, uygulama kurmaz — sahadaki eski
> uygulama sürümleri de bu yanıttan damgalı URL alır, güncelleme gerekmez.
> Damgasız `/gorsel/menu/<id>` çalışmaya devam eder (5 dk önbellek).

### Tazelik penceresi — fiyat, Tükendi ve fotoğraf ne kadar sürede görünür?

| Adım | Gecikme |
| --- | --- |
| Panel kaydeder → site | anında (`revalidatePath`) |
| Panel kaydeder → `/menu` yanıtı CDN'de | **60 sn** (`s-maxage`); ardından süresi dolmuş kopya, yenilemeyi başlatan istekte bir kez daha servis edilebilir: en çok **120 sn** (`stale-while-revalidate=60`; 6 Kas 2026'ya kadar 300 + 300, yani en çok 600 sn; 28 Eki 2026'ya kadar en çok 3900 sn) |
| Yeni `image` URL'si → uygulama fotoğrafı çizer | anında (yeni URL = önbellek ıskası) |

Fiyat ve satış durumu (Tükendi kalem yanıttan çıkar) aynı yanıtla gelir, aynı
pencereye tabidir. Sipariş anındaki karar her zaman günceldir: sunucu pasif
kalemi ve eski fiyatı sipariş anında veritabanından denetler (§3).

**6 Kas 2026:** operatör sitede değişen fiyatın ve fotoğrafın uygulamaya
kendiliğinden ve çabuk ulaşmasını istedi; CDN penceresi 300 + 300 sn'den
60 + 60 sn'ye indi, uygulamanın menü sorgusunun `staleTime`'ı 5 dakikadan 2
dakikaya iner (lafmobil). Kısa pencere uygulama kullanılırken CDN bölgesi
başına dakikada en çok bir veritabanı okuması demektir; `ETag` sayesinde
değişmemiş menünün yenilemesi çoğunlukla gövdesiz 304'tür.

**22 Kas 2026 (#229):** o 304 artık veritabanına da gitmez. Rota son okumanın
`ETag`'ini menünün değişiklik işaretinin altında tutar (`pub:menu` ve
`pub:site`; `src/lib/admin/remembered-read.ts`); `If-None-Match` o `ETag`'i
söylüyorsa ve o zamandan beri menü kalemi, şubenin Satışta / Tükendi'si ya da
ayarlar yazılmadıysa yanıt doğrudan 304'tür. Önceden her soru, yalnız özet
çıkarmak için bütün menü satırlarını (fotoğraflar dahil) okuyordu. Başka bir
`ETag` ya da `ETag`'siz istek eskisi gibi veritabanından okunur; gövde hiçbir
zaman önbellekten gelmez, başlıklar ve biçim değişmedi. Emniyet ağı: saatte
bir soru yine canlı okur. Sipariş anındaki fiyat ve Tükendi denetimi (§3)
aynen canlıdır.

60 sn'yi panel kısaltamaz: `revalidatePath()` Next'in **sunucu** önbelleğini
düşürür, CDN kendi kopyasını `s-maxage` dolana kadar servis etmeye devam eder
(Next 16 `docs/01-app/02-guides/cdn-caching.md`), üstelik bu rota
`force-dynamic` olduğu için düşürülecek bir sunucu kaydı da yok. CDN purge API'si
dağıtım kapsamlı bir sır ister; bir iki dakikalık gecikme buna değmez.
**Uygulamanın kendi `staleTime`'ı bu pencerenin üstüne eklenir**: 120 sn + 2
dakikalık `staleTime` ile fiyat, Tükendi ve fotoğraf en kötü durumda yaklaşık
**4 dakikada** görünür (uygulama ön plana gelince ya da ekran yenilenince
sorgu yeniden çalışır). Eski sürümlerin 1 saatlik `staleTime`'ıyla en kötü
durum yaklaşık 62 dakikadır. Fotoğraf değişince `image` URL'si de değişir
(içerikten damga, yukarıda), yani yeni fotoğraf menü yanıtıyla birlikte gelir.

`GET /menu` artık `ETag` gönderir (yanıt gövdesinin sha256'sı) ve
`If-None-Match` ile gövdesiz **304** döner. Uygulama daha sık sorabilir:
değişmemiş bir menü artık yalnızca başlık kadar maliyetli.

### `?branch=` - şubenin menüsü ve fiyatı (23 Kas 2026, yalnız ekleme)

İsteğe bağlı sorgu parametresi. Söylenmezse, boşsa ya da `tuzla` ise yanıt
Tuzla köşkünün menüsüdür, biçimi bugünküyle aynı. `GET /menu?branch=marina`:
aynı biçim, yeni alan yok; kalemler o şubenin Satışta / Tükendi'si ve o
şubede **şu an geçerli** fiyatıyla (`priceMinor`, `priceLargeMinor`).
Şubenin fiyatı köşkün panelinden bir andan itibaren yazılır (site
`docs/PANEL-MENU.md` "Şube fiyatı"); seçeneklerin (`customization`) fiyatı
her şubede aynıdır, boylar da (`priceLargeMinor` null olan kalem her şubede
tek boydur).

3 Aralık 2026'dan beri Tuzla'nın fiyatı da panelden ileri bir an için
yazılabilir ("Yarın 05:00"; site `docs/PANEL-MENU.md` "Tuzla'nın zamanlı
fiyatı"): şubesiz (Tuzla) menüde ve kendi fiyatı olmayan kalemde
`?branch=marina` menüsünde fiyat o anda değişir. Biçim değişmedi, yalnız
değer; menünün `updatedAt`'i de o ana oynar.

| Hata | Ne zaman |
| --- | --- |
| **400** `invalid_branch` | Şube kimliği bozuk ya da sitenin bilmediği bir şube. "Bu şubenin menüsü bulunamadı." |

Önbellek, `ETag` ve 304 yukarıdaki kuraldadır; her şubenin `ETag`'i kendi yanıtınındır.
Şubenin fiyatı anı gelince hiçbir şey yazılmadan değişir; 3 Aralık 2026'dan
beri Tuzla'nınki de (şubesiz menü dahil): sunucunun hatırladığı `ETag` o
anda geçersizleşir, sonraki soru yeni menüyü (yeni `ETag`) alır; CDN
penceresi yine en çok 120 sn. O pencerede uygulamanın gösterdiği eski fiyatla
gönderilen sipariş yeni fiyatla hesaplanır: cüzdanla ödemede
`expectedTotalMinor` tutmaz ve 409 `total_changed` döner (gövdede yeni
`totalMinor`, §18), kartla ödemede gerçek tutar ödeme adımında görünür;
Tuzla'nın siparişi için de aynı.

**Neden.** Masaya sipariş masanın şubesinde fiyatlanır (§3, §22): Marina'daki
bir masanın siparişi Marina'nın fiyatıyla. Uygulama menüyü şube söylemeden
okursa sepet Tuzla'nın fiyatını gösterir, sipariş Marina'nınkiyle
hesaplanır: cüzdanla ödemede `expectedTotalMinor` tutmaz ve 409
`total_changed` döner, kartla ödemede gerçek tutar ödeme adımında görünür.
Uygulama masa ekranında menüyü masanın şubesiyle okumalı: `GET
/tables/{code}` masanın şubesini `table.branch` ile söyler (§22, 1 Ara 2026),
uygulama menüyü `?branch=<table.branch>` ile okur. Hangi şubelerin olduğunu
ve adlarını `GET /bootstrap` `branches` söyler (§10).

### `backdrop` · `photoCutout` · `vessel` - sahne ailesi, dekupe ve kap biçimi (24 Eyl 2026, yalnız ekleme)

Uygulama her ürünü, rengi içeceğin kendisinden gelen ışıklı bir sahnenin
önünde çizer (cam turu, uygulama deposu `docs/DESIGN-GLASS.md` §6). Rengi
bugüne kadar yalnız `hue`dan ve kategoriden tahmin edebiliyordu. Panel artık
yüklenen fotoğraftan içeceğin gövde rengini okuyup on iki aileden en yakınını
seçer; operatör seçimi elle değiştirebilir. Üç alan, menü kaleminde ve mağaza
ürününde (§2) aynıdır:

```jsonc
{
  "backdrop": "caramel", // string | null - 12 ürün ailesinden biri; null = seçim yok
  "photoCutout": true,   // boolean - `image` saydam (dekupe) bir fotoğraf
  "vessel": null         // string | null - fotoğrafsız kalemin çizilen kap biçimi; null = kategoriden
}
```

| Alan | Tip | Değerler | Boşken |
| --- | --- | --- | --- |
| `backdrop` | string \| null | `espresso` · `caramel` · `latte` · `cocoa` · `spice` · `citrus` · `matcha` · `pistachio` · `strawberry` · `berry` · `ice` · `gelato` | `null`: uygulama `hue`ya, o da bilinmiyorsa kategoriye, o da yoksa `house`a düşer |
| `photoCutout` | boolean | `true` · `false` | `false`; fotoğraf yoksa (`image: null`) her zaman `false` |
| `vessel` | string \| null | `tumbler` · `cup` · `tulip` · `cloche` · `shot` · `pack` | `null`: biçim kategoriden gelir |

- Üç anahtar da her kalem ve ürün nesnesinde **her zaman vardır**.
- Sunucu listede olmayan bir değeri yayımlamaz, yerine `null` gönderir.
  Uygulama da bilmediği değeri `null` sayar; alan hiç yoksa (eski sunucu,
  tohum katalog) `backdrop: null`, `photoCutout: false`, `vessel: null`.
- `house` ve `velvet` hiçbir zaman sunucudan gelmez: ürün ailesi değil,
  uygulamanın ekran sahneleridir.
- İki liste de sıralıdır ve iki depoda aynıdır: site
  `src/lib/backdrop/families.ts` (`BACKDROP_KEYS`, `VESSEL_KEYS`), uygulama
  `src/theme/backdrops.ts`. İki depoda da bu tabloya karşı testle kilitlidir.
  Yeni bir değer önce bu belgeye, sonra iki listeye aynı sürümde eklenir.
- **Otomatik seçim** sunucuda yapılır (`src/lib/backdrop/pick.ts`, algoritma
  `v1`): fotoğrafın 64 px'lik örneğinden, kalemin `hue`su öncül alınarak.
  Emin olamadığında (iki aile başabaş, ya da hiçbiri yeterince yakın değil)
  seçim yapmaz, `backdrop` `null` kalır. Mağazanın `gear` ve `merch`
  ürünlerinde otomatik seçim hiç yapılmaz (gövde rengi içecek değildir).
- **Elle seçim** yeni fotoğraf yüklense de korunur. `photoCutout` ise her
  yüklemede fotoğrafın kendisinden yeniden hesaplanır. `vessel` yalnız elle
  seçilir.
- `photoCutout` menüde `image`i, mağazada ilk görseli (`images[0]`, yanıttaki
  `image`) anlatır. `backdrop` ve `vessel` fotoğrafsız kalemde de gelebilir
  (operatörün seçimi).
- Kaynak: `menu_items` ve `products` tablolarında `backdrop`,
  `"backdropSource"` (`auto` · `manual`), `"backdropHex"`, `"photoCutout"`,
  `vessel` (`db/migrations/20260924001000_backdrop_fields.sql`).
  `"backdropSource"` ve `"backdropHex"` panelin kaydıdır, yayımlanmaz.
  Migration'dan önce yayına çıkan sunucuda satırda anahtar yoktur; eşleyici o
  durumda da `null` / `false` / `null` yayımlar (`tags`'teki koruma).
- Mevcut fotoğraflar için `scripts/backfill-backdrops.mjs` (varsayılan kuru
  koşu, `--apply` ile yazar, elle seçilmiş satırlara dokunmaz).
- Eski sürümler üç alanı da okumaz; bir şey kırılmaz.

### `optionGroups` - içeceğin sunduğu seçenekler (5 Kas 2026, yalnız ekleme)

Operatör (5 Kas 2026): _"çok fazla süt seçeneği var ... diğer ürünlerde de
seçenekleri azaltabilirsin"_. O güne kadar özelleştirilebilen her içecek
bütün grupları çiziyordu: sodada süt, kavurma ve ekstra shot çıkıyordu.

| Alan | Tip | Değer |
| --- | --- | --- |
| `optionGroups` | string[] | `OPTION_GROUPS` sırasıyla `"milk"`, `"roast"`, `"sugar"`, `"syrup"`, `"extraShot"` içinden kalemin sunduğu gruplar. `[]` = hiçbiri: uygulama özelleştirme ekranını açmaz, kalemi doğrudan sepete ekler. |

- Kural `src/lib/mobile/customization.ts` `optionGroupsFor`: kategoriye göre
  (`espresso` ve `ice-coffee` hepsi; `matcha`, `frappe` süt, şeker, şurup;
  `hot` süt, şeker; `ice-tea` şeker; `smoothie`, `frozen`, `cold` hiçbiri;
  `dessert`, `snack`, `extras` hiçbiri), birkaç içecek adıyla daraltılır
  (Espresso: kavurma, şeker, ekstra shot; Türk Kahvesi ve Çay: şeker;
  Americano: süt yok; Filtre Kahve: süt, şeker). Tanınmayan bir kategori
  bütün grupları alır.
- Daraltma önce kalemin kimliğine (`mnu-…`, yalnız o gün adla daraltılan sekiz
  kalem), sonra adına bakar; **adlar İngilizce de olabilir (30 Kas 2026)**:
  sahip menü adlarını ModPOS'taki İngilizce adlara çevirdi ("Iced Americano",
  "Tea", "Iced Chai Tea Latte"), Türkçe adlar da tanınır (büyük-küçük harf ve
  boşluk fark etmez). Ne kimlik ne ad tanınırsa kategorinin grupları geçerli.
  Yanıtın biçimi aynı; yalnız bu üç kalemin `optionGroups` değeri düzeldi.
- Yalnız **çizimi** daraltır, siparişi değil: bu alanı okumayan eski bir
  sürüm bütün grupları çizer ve satırı eskisi gibi fiyatlanır. Sunucu bir
  satırdaki seçeneği gruba göre reddetmez.
- Süt listesi aynı gün üçe indi (Normal, Laktozsuz, Badem); yulaflı yeni
  satır `Bilinmeyen seçenek` ile reddedilir. Uygulama sepetteki satırı
  menü yenilenince varsayılan süte çevirir (`cart/sync.ts`).

### `taxRatePct` - KDV oranı (17 Eki 2026, yalnız ekleme)

Operatör kararı (17 Eki 2026): KDV oranı ürüne göre, panelden düzenlenir ve
uygulama da aynı oranı gösterir. Fiyatlar **KDV dahildir**; oran fiyatı
değiştirmez, yalnız fiyatın ne kadarının KDV olduğunu söyler.

| Alan | Tip | Nerede | Değer |
| --- | --- | --- | --- |
| `taxRatePct` | integer | menü kalemi (§1), mağaza ürünü (§2), sipariş satırı (§3), önizleme satırı (§3), karaoke müsaitliği ve rezervasyonu (§7) | Tam yüzde, 0-100. Bugünkü oranlar 0 · 1 · 10 · 20. |

- **Hangi oran.** Kalemin kendi oranı seçiliyse odur; değilse panelin
  varsayılanı (`/admin/ayarlar` → Vergi, `settings."taxRates"`): kafe menüsü
  **%10** (masa, gel-al, kurye; KDV GUT III/B-2.4, Seri No 51), karaoke odası
  **%20**, mağazada kategoriye göre `beans` ve `pantry` **%10** (köşk kafe
  işletmesi; KDV GUT III/B-2.4.1, Seri No 51), `gift`, `gear`, `merch`
  **%20**; kargo ve kurye ücreti **%20** (`shipping`, 18 Eki 2026). Kural ve
  dayanak: site `src/lib/utils/kdv.ts`.
- §1 ve §2'de alan **her zaman vardır** ve o anki oranı söyler. Panel bir oranı
  değiştirince gövde değişir (§1'de `ETag` de; §2 `ETag` göndermez). Yeni
  gövde CDN'den şu pencerelerle çıkar: `/menu` `s-maxage=60,
  stale-while-revalidate=60` (6 Kas 2026'dan beri), yani 60 sn'den sonraki
  ilk istek eski kopyayı bir kez daha alıp yenilemeyi başlatır; arada istek
  gelmezse eski kopya en çok **120 sn** sonra bir kez daha servis edilebilir. `/shop` `s-maxage=60,
  stale-while-revalidate=300`: aynı kuralla en çok **360 sn**. Uygulamanın
  kendi `staleTime`'ı bu pencerelerin üstüne eklenir.
- Karaoke müsaitliği (§7) CDN'de tutulmaz (`Cache-Control` yok, Vercel
  varsayılanı `max-age=0`): oran uygulamanın bir sonraki sorgusunda gelir.
  Sipariş satırının oranı (§3) satış anında sunucuda yazılır, beklemesi yoktur.
- Varyant fiyatları (§2) ürünün oranındadır.
- Sipariş satırının oranı (§3) **satış anındaki** orandır ve sonra değişmez.
  Oranlar kaydedilmeden önce verilmiş siparişte ve rezervasyonda `null`
  gelir; uygulama oran uydurmaz, "KDV dahil" yazmakla yetinir.
- Uygulama KDV'yi kendisi hesaplamaz ve oran yazmaz: sabit bir oran (ör. "%20")
  kodda durmamalıdır. Alan yoksa (eski sunucu) oran gösterilmez.
- Eski sürümler alanı okumaz; bir şey kırılmaz.

### `allergens` - alerjen grupları (18 Eki 2026, yalnız ekleme)

Toplu tüketim yerinde ambalajsız gıdanın alerjenleri menüde, panoda ya da
benzeri bir araçta kalem kalem yazılır (TGK Gıda Etiketleme ve Tüketicileri
Bilgilendirme Yönetmeliği m.15/5); uzaktan satışta bu bilgi satın almadan
önce verilir (m.17/3), uygulamadan verilen kafe siparişi de bu kapsamdadır.
"Alerjenler için baristaya danış." tek başına yetmez.

| Alan | Tip | Değer |
| --- | --- | --- |
| `allergens` | string[] **ya da alan yok** | Kalemin içerdiği gruplar, Yönetmelik Ek-1 sırasıyla, her biri bir kez. `[]` = 14 grubun hiçbirini içermez. Alan **yoksa** panelde henüz girilmemiştir. |

Anahtarlar kapalı bir liste (site `src/lib/menu/allergens.ts`, veritabanında
`menu_items_allergens_check` aynı listeyi tutar):

| Anahtar | Etiket | Anahtar | Etiket |
| --- | --- | --- | --- |
| `gluten` | Gluten | `sert_kabuklu` | Sert kabuklu meyveler |
| `kabuklular` | Kabuklular | `kereviz` | Kereviz |
| `yumurta` | Yumurta | `hardal` | Hardal |
| `balik` | Balık | `susam` | Susam |
| `yer_fistigi` | Yer fıstığı | `sulfit` | Sülfit |
| `soya` | Soya | `aci_bakla` | Acı bakla |
| `sut` | Süt | `yumusakcalar` | Yumuşakçalar |

- **Alan yok ≠ `[]`.** Alan yoksa uygulama bugünkü gibi "Alerjenler için
  baristaya danış." yazar; `[]` ise kalemin 14 gruptan hiçbirini içermediğini
  söyler. Uygulama eksik alanı `[]` saymamalıdır: girilmemiş bilgi "alerjen
  yok" diye gösterilirse alerjisi olan misafir yanılır.
- Bilmediği bir anahtarı uygulama atmamalı, okuyamadığı bir grup olarak
  göstermelidir (ör. ham anahtar ya da "Diğer alerjen"); sunucu listeyi
  genişletirse eski sürüm alerjeni gizlememiş olur (lafmobil kural 4).
- `tags` ve içindeki `nuts` **aynen kalır**: eski sürümler kuruyemiş uyarısını
  ondan okur. Panel `sert_kabuklu` işaretlenince `nuts` etiketini kendisi
  ekler; `nuts` etiketi olan bir kalemde alerjenler girildiyse `sert_kabuklu`
  da işaretli olmak zorundadır. Yer fıstığı (`yer_fistigi`) bir baklagildir,
  `nuts` etiketi eklemez.
- Çapraz temas bilgisi bu alanda değildir: "Mutfağımızda süt, gluten,
  kuruyemiş ve soya ile çapraz temas olabilir." uyarısı her kalem için
  geçerlidir ve kalem ekranında `allergens` ile birlikte gösterilmelidir.
- Kaynak: `menu_items.allergens` (jsonb, NULL = girilmedi; migration
  `20261018210100_menu_item_allergens.sql`), panelde `/admin/menu` → kalem →
  *Alerjenler*. Değişince gövde ve `ETag` değişir (§1'in önbellek pencereleri).
- Eski sürümler alanı okumaz; bir şey kırılmaz.

## 2. `GET /shop` — mağaza ürünleri (herkese açık)

```jsonc
{ "products": [ {
  "id": "prd-0001", "slug": "sirena-espresso-blend", "name": "Sirena — Espresso Blend",
  "tag": "Çekirdek · 250g", "description": "…", "priceMinor": 32000, "compareAtPriceMinor": 0,
  "category": "beans",                // beans | gift | gear | merch | pantry
  "tags": ["nuts"],                   // §1 ile AYNI sözlük: signature | new | iced | nuts
  "brand": "Sirena",                  // 23 Eyl 2026, eklemeli: künye (ürünün markası); yoksa ""
  "notes": ["Kakao", "Kuru incir", "Esmer şeker"],   // 23 Eyl 2026, eklemeli: tat notu çipleri; yoksa []
  "hue": "caramel", "image": "https://…?v=<12 hex>" | null,   // §1'deki damga kuralı ürün fotoğrafları için de geçerli
  "backdrop": "espresso", "photoCutout": false, "vessel": null,   // 24 Eyl 2026, eklemeli: §1'deki sahne alanları, ilk görseli anlatır
  "inStock": true,
  "variants": [ { "id": "var-…", "name": "250 g", "priceMinor": 32000, "inStock": true }, { "id": "var-…", "name": "1 kg", "priceMinor": 109000, "inStock": true } ],
  "grinds": [ "Çekirdek", "Espresso", "Filtre", "French Press" ],  // yalnız category === "beans"
  "taxRatePct": 10,                   // 17 Eki 2026, eklemeli: fiyatın (ve varyant fiyatlarının) içindeki KDV oranı, §1'deki kural
  "discountStartsAt": null, "discountEndsAt": null,   // 19 Eki 2026, eklemeli: süren indirimin ilk ve son anı (ISO-8601) ya da null
  "allergens": ["gluten", "sut"],     // 19 Eki 2026, eklemeli: §1'deki Ek-1 grupları; girilmediyse alan YOK
  "netQuantity": "250 g", "ingredients": "…"   // 19 Eki 2026, eklemeli: gıda etiketi; girilmeyen anahtar YOK
} ], "shippingFlatMinor": 4900, "shippingFreeThresholdMinor": 50000 }
```

### `compareAtPriceMinor` · `discountStartsAt` · `discountEndsAt` - indirim ve tarihleri (19 Eki 2026, yalnız ekleme)

İndirim gösteren her reklamda indirimden önceki fiyat ile indirimin başlangıç
ve bitiş tarihi yazılır (Ticari Reklam ve Haksız Ticari Uygulamalar
Yönetmeliği m.14/1). Malda indirimden önceki fiyat, indirimin başladığı günden
önceki 10 günde uygulanan en düşük fiyattır (m.14/3) ve yalnız indirimin
yapıldığı kanalın fiyatına bakılır (m.14/5: köşk rafındaki fiyat çevrim içi
mağazaya esas olmaz). Bu yüzden:

| Alan | Tip | Değer |
| --- | --- | --- |
| `compareAtPriceMinor` | number (her üründe, değişmedi) | Süren indirimin indirim öncesi fiyatı; **0 = gösterilecek indirim yok**. Tarih yoksa, tarih aralığı dışındaysa ya da satış fiyatından yüksek değilse 0 gelir. |
| `discountStartsAt` | string \| null (her üründe) | İndirimin ilk anı, ISO-8601 UTC (İstanbul günü 00:00). `compareAtPriceMinor` 0 ise `null`. |
| `discountEndsAt` | string \| null (her üründe) | İndirimin son anı, ISO-8601 UTC (İstanbul günü 23:59:59.999). `compareAtPriceMinor` 0 ise `null`. |

- `compareAtPriceMinor` v1'de olduğu gibi her üründe zorunlu bir sayıdır;
  alan hiçbir zaman düşürülmez. Uygulama yalnız `compareAtPriceMinor >
  priceMinor` iken üstü çizili fiyat ve indirim rozeti çizer (bugünkü kural).
- Rozetin yanında **"İndirim <başlangıç> - <bitiş> tarihleri arasında
  geçerli"** yazılır; günler `Europe/Istanbul` günü olarak okunur ("19 Ekim
  2026 - 31 Ekim 2026"). Tarihleri okumayan eski sürüm rozeti tarihsiz çizer:
  operatör, tarihli rozeti gösteren sürüm asgari sürüm olana kadar ürünlere
  eski fiyat girmez (karar OP-COMPARE-AT).
- Sunucu son anı geçen indirimi kendisi kapatır (bir sonraki yanıtta 0 ve
  `null`); uygulama yine de `discountEndsAt` geçtiyse rozeti çizmemelidir
  (önbellekteki yanıt).
- Panel eski fiyatı yalnız iki tarihle ve başlangıçtan önceki 10 günün en
  düşük çevrim içi satış fiyatına eşitse kaydeder (`/admin/urunler` → **Fiyat
  ve stok**). Fiyat geçmişi `product_price_history` tablosunda, her fiyat
  değişikliğinde tetikleyiciyle yazılır; migration
  `20261019170300_product_price_history.sql` tarihsiz eski fiyatları 0 yapar.
- Kaynak: `products."compareAtPriceMinor"`, `"discountStartsAt"`,
  `"discountEndsAt"`; kural `src/lib/shop/discount.ts` (`liveDiscount`), web
  sayfası da aynı fonksiyonu okur.

### `allergens` ve gıda etiketi alanları (19 Eki 2026, yalnız ekleme)

Uzaktan satılan paketli gıdada etiketin zorunlu bilgileri, son tüketim tarihi
hariç, satın alma tamamlanmadan önce verilir (TGK Gıda Etiketleme ve
Tüketicileri Bilgilendirme Yönetmeliği m.17/2-a; bilgiler m.9/1). Ürün ekranı
bunları, panelde girilmişse gösterir:

| Alan | Tip | Değer |
| --- | --- | --- |
| `allergens` | string[] **ya da alan yok** | §1'deki 14 Ek-1 grubu, aynı anahtarlar ve aynı üç durum: `[]` = hiçbirini içermez, alan **yoksa** girilmemiştir. |
| `netQuantity` | string **ya da alan yok** | Net miktar ("250 g", "6 adet"). |
| `ingredients` | string **ya da alan yok** | İçindekiler, etiketteki gibi. |
| `nutrition` | string **ya da alan yok** | Beslenme bildirimi; satır satır (`\n`). |
| `storageConditions` | string **ya da alan yok** | Saklama koşulu. |
| `usageInstructions` | string **ya da alan yok** | Kullanım talimatı. |
| `origin` | string **ya da alan yok** | Menşe ülkesi. |
| `producer` | string **ya da alan yok** | Gıda işletmecisinin adı ya da unvanı ve adresi. |
| `businessRegNo` | string **ya da alan yok** | İşletme kayıt numarası ya da onay işareti. |

- Metin operatörün etiketten yazdığıdır; sunucu satır içi boşlukları
  sadeleştirir, satır sonlarını korur, boş satırı atar. Boş alan
  gönderilmez: uygulama eksik anahtarı "yok" diye değil "girilmedi" diye
  okumalıdır.
- Gıda ürününde (kategori `beans`, `pantry`, `gift`) şu anahtarlardan biri
  yoksa uygulama müşteriye, eksik olanları sayarak, siparişten önce
  mağazaya sormasını söyler, web sayfasının yaptığı gibi: `netQuantity`,
  `ingredients`, `allergens`, `nutrition` (`beans` dışında: kahve
  çekirdeğinde beslenme bildirimi gerekmez), `storageConditions`,
  `origin`, `producer`, `businessRegNo`. `usageInstructions` yalnız
  gerektiğinde girilir ve satırı tutmaz. Kural sitede
  `src/components/laffogato/product-facts.ts` (`missingFoodLabel`).
- `tags` ve içindeki `nuts` **aynen kalır**: eski sürümler kuruyemiş
  uyarısını ondan okur. Panel `sert_kabuklu` işaretlenince `nuts` etiketini
  kendisi ekler; alerjenler girilmiş bir üründe `nuts` etiketi varsa
  `sert_kabuklu` da işaretlidir.
- Kaynak: `products.allergens` (jsonb, NULL = girilmedi;
  `products_allergens_check` §1'deki listeyi tutar) ve aynı adlı `text`
  sütunları, migration `20261019170200_product_food_label.sql`; alan listesi
  `src/lib/shop/food-label.ts`. Panelde `/admin/urunler` → **Temel bilgi** →
  *Alerjen* ve *Gıda etiketi*.
- Eski sürümler alanları okumaz; bir şey kırılmaz.

### `tags` — alerjen (16 Eyl 2026, yalnız ekleme)

`tags` her ürün nesnesinde **her zaman vardır**; alerjeni ya da rozeti olmayan
üründe boş dizidir. Alan adı, tipi ve **sözlüğü** §1'deki `items[].tags` ile
birebir aynıdır (`signature` · `new` · `iced` · `nuts`) — uygulama ikisini de
`tags.includes("nuts")` ile okur, ayrı bir eşleyici yazılmaz.

`nuts` bir **alerjendir** ve gizlenmez (uygulamanın 4. değişmez kuralı): ürün
detayında ve sepet satırında görünür olmalıdır. Sözlük dışı bir değer
gönderilmez — uygulama bilmediği etiketi sessizce atar
(`src/data/types.ts` `toTags`, sözlüğü `ITEM_TAGS`), yani uydurulmuş bir alerjen etiketi hiçbir
müşteriye ulaşmaz. Sözlüğü genişletmek uygulamanın `ItemTag` birleşimini aynı
sürümde genişletmeyi gerektirir.

Kaynak: `products.tags` (jsonb, `db/migrations/20260916120000_product_allergen_tags.sql`),
`menu_items.tags` ile aynı sütun şekli. Panelden `/admin/urunler` → **Temel
bilgi** → *Alerjen* kapalı listesiyle işaretlenir.

### `brand` · `notes` - künye ve tat notları (23 Eyl 2026, yalnız ekleme)

Ekran 13 ürün adının üstünde bir künye ("SIRENA") ve altında tat notu çipleri
("Kakao · Kuru incir · Esmer şeker") çizer. İkisi de `description`'dan
çıkarılamazdı: marka bir sütun değildi, notlar da cümleden ayrılamaz
("Nara'dan." bir çip olurdu). Bu yüzden iki ayrı alan:

| Alan | Tip | Boşken | Uygulama |
| --- | --- | --- | --- |
| `brand` | string | `""` | Doluysa ürün adının üstünde künye olarak çizer; boşsa hiçbir şey. |
| `notes` | string[] | `[]` | Doluysa çipleri çizer; boşsa `description`'ı bugünkü gibi **bütün** basar. |

- İki anahtar da her ürün nesnesinde **her zaman vardır**. Panel doldurana kadar
  boştur, yani ekranda hiçbir şey değişmez.
- Metin operatörün yazdığıdır; sunucu yalnız baştaki/sondaki boşluğu kırpar,
  boş ya da dize olmayan notu düşürür. Uygulama yeniden yazmaz (büyük harfe
  çevirmek gibi biçim işleri çizimdir, metin değil).
- Panel sınırları: marka en fazla 40, not başına en fazla 24 karakter, en fazla
  5 not (`/admin/urunler` → **Temel bilgi** → *Marka (künye)* · *Tat notları*;
  notlar virgül, `·` ya da satır sonuyla ayrılır, aynı not bir kez tutulur).
- Kaynak: `products.brand` (text, varsayılan `''`) ve `products.notes` (jsonb,
  varsayılan `'[]'`), `db/migrations/20260923220000_product_brand_notes.sql`.
  Migration'dan önce yayına çıkan sunucuda satırda anahtar yoktur; eşleyici o
  durumda da `""` / `[]` yayımlar (`tags`'teki koruma).
- Eski sürümler iki alanı da okumaz; bir şey kırılmaz.

`variants[].priceMinor` = `product.priceMinor + variant.priceDeltaMinor` (sunucu hesaplar).
Öğütüm seçimi sipariş satırında `note` olarak taşınır; fiyata etkisi yok.
Abonelik ("2 haftada bir, %10") **v1'de yok**: tekrarlı ödeme alan bir sağlayıcı
yok. Uygulama artık "yakında" diyen bir anahtar da **çizmez** (karar 20 — sunucusu
olmayan teklif reklam edilmez). `campaignCards.subscription` sözleşmede kalır ama
hiçbir kartı açıp kapatmaz; sunucu göndermeye devam edebilir.

> **Uygulama notu.** `GET /shop` Cache-Control `public, s-maxage=60,
stale-while-revalidate=300` (stok bayrağı taşır); `GET /bootstrap` `300 / 3600`
> (menü 28 Eki 2026'dan beri `300 / 300`, §1). `grinds` anahtarı yalnız `category === "beans"` ürünlerde **vardır**,
> diğerlerinde hiç yoktur (uygulama tipi `grinds?: string[]`). Menü/shop/bootstrap DB
> ulaşılamazsa paket verisine düşmez, **503** `unavailable` döner (fiyat taşıdıkları için).

## 3. Siparişler (kimlik gerekli)

### `POST /orders` → 201

```jsonc
{
  "kind": "cafe",                          // cafe | shop
  "fulfillment": "delivery",               // cafe: pickup | delivery | table · shop: shipping
  "tableCode": "",                         // yalnız fulfillment "table": masadaki QR'ın kodu (opsiyonel, varsayılan "", en fazla 16 karakter; 15 Eki 2026)
  "lines": [
    { "menuItemId": "mnu-0007", "qty": 1, "size": "M",            // cafe satırı; size: "M" | "L" | "single"
      "options": { "milk": "almond", "roast": "intense", "sugar": 0, "syrup": "none", "extraShot": true, "note": "" } },
    { "productId": "prd-0001", "variantId": "var-…", "qty": 1, "note": "Öğütüm: Espresso" }  // shop satırı
  ],
  "address": { "id": "adr-…" } | { "title": "Evim", "fullName": "…", "phone": "…", "city": "İstanbul", "district": "Tuzla", "neighbourhood": "Postane Mah.", "line": "…", "note": "Kapı kodu 4821" } | null,  // pickup'ta null
  "scheduledFor": null | "2026-08-30T17:00:00Z",  // null = en kısa sürede
  "promoCode": "" ,
  "note": "",
  "legalConsent": true                     // Ön Bilgilendirme + Mesafeli Satış onayı (zorunlu)
}
```

Yanıt:

```jsonc
{
  "order": { …Order… },
  "payment": { "redirectUrl": "https://…", "expiresAt": "…" } | null,   // null yalnız totalMinor === 0
  "promoDropped": false
}
```

Kurallar:

- `customers.emailVerified` yoksa **403** `email_unverified`.
- Kafe satırları `menu_items` (aktif) ile, mağaza satırları `products` ile çözülür; **fiyat DB'den**.
- Mağaza satırında `variantId` (18 Eki 2026): aktif varyantı olan ürün yalnız varyantıyla satılır.
  `variantId`'siz satır **400** `invalid_line` alır ("<ürün> için bir seçenek seç. Sepeti güncelle."),
  stok ve fiyat dokunulmadan; eskiden taban fiyattan satılıyor, birimi yalnız ürün toplamından düşüyordu.
  Bütün varyantları pasif olan ürün `/shop`'ta `variants: []` ile yayımlanır ve varyantsız ürün gibi satılır.
  Ürün sayfası her zaman bir varyant gönderdiği için uygulamanın bugünkü yolu değişmez; varyant
  eklenmeden önce sepete giren ya da o zamanki siparişten tekrar eklenen satır bu cevabı alır.
  `/orders/preview` aynı kuralla yanıtlar.
- Seçenek fiyatları `customization`'dan (21 Kas 2026'dan beri ücretli seçenekler menü kalemlerinin fiyatıyla,
  `/menu`'nün gösterdiğiyle aynı; S8); `size: "L"` → `priceMinorL`, yoksa **400**.
- Satışta / Tükendi şubeye göredir (21 Kas 2026): `/menu` Tuzla köşkününkini gösterir; masa siparişi masanın
  şubesinde, öteki her sipariş Tuzla'da denetlenir (o şubede tükenen kalem pasif kalem gibi reddedilir).
- Özelleştirilemeyen kategoriler (`dessert` · `snack` · `extras`; uygulamanın `NON_CUSTOMIZABLE`
  listesi) seçenek almaz (14 Eki 2026, yalnız ekleme): bu satırlarda gönderilen `options`
  **yok sayılır** (reddedilmez), satır varsayılan seçeneklerle ve sade fiyatıyla yazılır.
  `/orders/preview` aynı kuralla fiyatlar.
- `kind: "cafe"`: stok yok; `kind: "shop"`: mevcut `placeOrder` stok/claim mantığı **aynen** kullanılır.
- Kargo/kurye: `pickup` → 0; `table` → 0; `delivery` → `settings.courierFeeMinor` (varsayılan 5500); `shipping` → mevcut `computeOrderTotals`.
- `kind: "shop"` ve `settings.isShopOpen === false` → **409** `shop_closed`. Bu anahtar **yalnızca kargolu mağaza** siparişlerini durdurur. Kafe siparişi için köşk kapalıysa (`live-status.isOpen === false`) **409** `cafe_closed`.
- Sipariş satırı `orders` tablosuna **mevcut şekliyle** yazılır; ek sütunlar: `channel = "app"`, `kind`, `fulfillment`, `scheduledFor`, `deliveryNote`. Satır `items[]` öğesine `menuItemId`, `size`, `options` eklenir (jsonb — geriye uyumlu).
- Ödeme: mevcut `getPaymentProvider().createCheckoutSession()`; `successUrl = https://laffogato.net/odeme/donus?app=1`, `failureUrl = https://laffogato.net/odeme/app-hata`. Uygulama `redirectUrl`'i `expo-web-browser` ile açar; dönüş sayfası **`laffogato://siparis/<id>`** derin bağlantısına yönlendirir (sayfa `app=1` görünce).
- Sadakat: sipariş **`paid`** olunca (`applyPaymentSucceeded`) `channel === "app" && kind === "cafe"` ise **+1 damga** (`loyalty_stamps`, kind `earn`, `orderId` benzersiz → idempotent).
  **15 Eki 2026:** damga yalnız ürün tutarı **en az 140₺** olan siparişe verilir (`STAMP_MIN_ORDER_MINOR` = 14000; `totalMinor − shippingMinor`, indirim düşülmüş, kurye ücreti sayılmaz). Altındaki ödenmiş kafe siparişi damga kazanmaz; değer `bootstrap.app.loyalty.stampMinOrderMinor` ile uygulamaya gider.
  **15 Eki 2026 (aynı gün, ikinci karar; yalnız ekleme):** damga **toplam ürün tutarıyla** hesaplanır: 140₺'den itibaren **başlayan her 320₺ bir damga** (`STAMP_STEP_MINOR` = 32000; `damga = tutar < 14000 ? 0 : ceil(tutar / 32000)`). 140₺-320₺ → 1, 320,01₺-640₺ → 2, 640,01₺-960₺ → 3 … Tutar yukarıdakiyle aynı ölçülür (indirim düşülmüş, kurye ücreti sayılmaz). Sipariş başına yine **tek** `earn` satırı yazılır, `delta` o siparişin damga sayısıdır (idempotentlik `orderId` üzerinde aynen). **16 Eki 2026 (yalnız ekleme):** her iadeden sonra sipariş damgası **kalan** ürün tutarıyla yeniden hesaplanır (`hedef = damga(ürün − iade edilen ürün)`; iade bölünemediği için **önce kurye ücretinden** düşülür, kalanı ürün tutarından: `iade edilen ürün = max(0, iade toplamı − kurye ücreti)`, en çok ürün tutarı kadar; yalnız kurye ücreti iadesi damga almaz); aşan her damga için ayrı bir `reversal` satırı (`delta = −1`) yazılır, tam iade/iptal kalan damganın tamamını geri alır. Ödül hesabı tek kurala bağlıdır: `karşılanan = ömür boyu damga − ayakta duran her kartın maliyeti` (kartın maliyeti bozdurulduğu andaki kendi `redeem` satırının delta'sıdır, güncel `stampTarget` değil). Damga geri alındığında, tutulan kupon geri verildiğinde ya da kart bozdurulduğunda `karşılanan < 0` olduğu sürece en yeni **kullanılmamış**, süresi geçmemiş içecek kuponu pasifleştirilir ve kartı `unredeem` satırıyla geri alınır; kullanılmamış kupon kalmazsa borcu sonraki damgalar öder (bakiye 0'ın altına inmez), kullanılmış kupon kullanılmış kalır. Ömür boyu damga bir kilometre taşının altına inerse kullanılmamış hediyesi de pasifleştirilir ve yeniden kazanılabilir. `stampTarget` değişikliği tek başına hiçbir kuponu geri almaz; küçülen kartta eski kartlar kendi maliyetiyle sayıldığından `rewardsReady` onların karşılamadığı kartı göstermez. Tek sipariş kartı bir ya da birkaç kez doldurabilir: bakiye ledger'dan okunduğu için her dolu kart `rewardsReady`'ye eklenir, artan damga yeni karta geçer; kupon her zamanki gibi `POST /loyalty/redeem` ile kart başına bir tane alınır. Kasa / barista damgası (§17, §21) değişmedi: okutma başına seçilen adet kadar +1 satırı. Adım `bootstrap.app.loyalty.stampStepMinor` ile uygulamaya gider.
- **Masaya sipariş (15 Eki 2026, yalnız ekleme).** Köşkteki her masanın üzerinde panelde
  üretilmiş bir QR vardır: `https://laffogato.net/masa/<kod>` (kod 10 karakter Crockford
  base32, rastgele; masanın adı panelde verilir, §22). Uygulama kodu `GET /tables/{code}` ile
  doğrular (§22) ve siparişi `"kind": "cafe"`, `"fulfillment": "table"`, `"tableCode": "<kod>"`
  ile verir. Bağlantıyı uygulamanın açması: iOS'ta **açık** (5 Kas 2026, AASA `/masa/*`;
  masa ekranı olan 1.1.0 App Store'da), Android'de `pathPrefix` `/masa/` uygulamanın
  `app.json`'ında, ilk Google Play derlemesiyle gelir (§22).
  Kurallar:
  - `table` yalnız `kind: "cafe"` ile; mağaza sepeti → **400** `invalid_body`.
  - `address` **null** olmalı (gönderilirse **400** `invalid_body`, "Masaya siparişte adres
    gönderilmez."); `scheduledFor` **null/boş** olmalı (planlı masa siparişi yok: **400**
    `invalid_body`, "Masaya sipariş planlanamaz; hemen hazırlanır.").
  - `tableCode` başka bir `fulfillment` ile gönderilirse **400** `invalid_body`. Alanı hiç
    göndermeyen eski sürümler eskisi gibi sipariş verir.
  - Kod hiçbir masaya karşılık gelmiyorsa (boş, biçimsiz, bilinmeyen ya da panelde
    **yenilenmiş** eski kod) **400** `invalid_table` ("Masa bulunamadı. Masadaki QR kodunu
    yeniden okut."). Masa panelde pasifse **409** `table_inactive` ("Bu masa şu an siparişe
    kapalı. Bir görevliye sorabilirsin."). Bulunamayan kodlar üye + adres başına sayılır (§22);
    sınır aşılınca **429** `rate_limited` + `Retry-After`. Hepsi sipariş yazılmadan ve ödeme
    açılmadan döner. Kod büyük/küçük harf, boşluk, tire ve `O`/`I`/`L` benzerlerinden
    bağımsız okunur (`o` → `0`, `i`/`l` → `1`).
  - Anahtarlar: `mobileApp.ordering.tableEnabled === false` → **400** `fulfillment_unavailable`;
    `cafeEnabled === false` → **409** `ordering_closed` (ana anahtar). Kurye ve gel-al'ın
    **ikisinin birden** kapalı olması masaya siparişi **kapatmaz**.
  - **Şube (1 Ara 2026, yalnız davranış; alan ve kod eklenmedi).** Masa anahtarlardan
    **önce** çözülür (bilinmeyen masa anahtar kapalıyken de `invalid_table`). `tableEnabled`
    iki şubede ortaktır; `cafeEnabled` Tuzla'nındır ve **Marina masasını kapatmaz**. Saat
    siparişin şubesinin saatidir: Marina'nınki köşkün panelinden girilen haftadır, girilmediyse
    10:00 - 23:00 (her gün; 4 Ara 2026, site `docs/PANEL-HOURS.md`), Tuzla'nın saatleri ve
    elle Açık / Kapalı'sı (`live-status`) Marina'ya uygulanmaz. Her şubenin **kendi**
    elle Açık / Kapalı anahtarı vardır (1 Ara 2026, §6): Marina "Elle kapalı" iken
    Marina masasından sipariş 409 `cafe_closed` alır (sunucunun `message`'ı: "Marina şu
    an sipariş almıyor. Bir görevliye sorabilirsin."; uygulama bugün bunu değil kendi
    genel metnini gösterir, §6 lafmobil notu), "Elle açık" iken saat dışında da kabul eder;
    Tuzla'nın anahtarı Marina'yı, Marina'nınki Tuzla'yı etkilemez. Marina saati
    yüzünden kapalıysa mesaj şubenin adıyla ve açılışıyla: "Marina şu an kapalı;
    açılış 10:00." Ayrıntı `docs/PANEL-ORDERS.md` "Şubenin saati ve şubenin adı".
  - **Ön ödeme zorunlu**, diğer siparişler gibi: kart (PayNkolay ödeme sayfası,
    `payment.redirectUrl`), cüzdan (`payWithWallet`, §18) ya da kupon toplamı sıfırladıysa
    `free`. Kasada ödeme yoktur.
  - Masa, sipariş yazıldığı anda **anlık görüntü** olarak saklanır (`orders."tableCode"`,
    `"tableName"`): masa sonradan yeniden adlandırılsa ya da kodu yenilense de sipariş aynı
    masayı gösterir → `Order.table`.
  - "Siparişinizi aldık" e-postası masa siparişinde kargo satırını ve "kargo ücretsiz" notunu
    taşımaz.

> **Uygulama notu (POST /orders).**
>
> - Hata kodları — 400: `invalid_json`, `invalid_body` (Zod), `invalid_address`,
>   `invalid_line` (L boyu yok / bilinmeyen seçenek / pasif ürün / varyantlı üründe `variantId` yok), `line_not_found`,
>   `qty_too_high` (satır başına en fazla 99, en fazla 30 satır), `empty_cart`,
>   `fulfillment_unavailable` (kafe siparişinde seçilen `delivery`/`pickup`/`table` panelden kapatılmış —
>   `mobileApp.ordering.deliveryEnabled` / `pickupEnabled` / `tableEnabled`; mesaj "Bu teslimat seçeneği şu an kapalı."),
>   `invalid_table` (yalnız `fulfillment: "table"`, 15 Eki 2026);
>   403: `email_unverified`; 409: `shop_closed`, `cafe_closed`, `out_of_stock`,
>   `table_inactive` (yalnız `fulfillment: "table"`, 15 Eki 2026);
>   429: `rate_limited` (yalnız `fulfillment: "table"`: bulunamayan masa kodu sınırı, §22);
>   `ordering_closed` (kafe siparişi ve `mobileApp.ordering.cafeEnabled === false`, ya da kurye ve
>   gel-al birlikte kapalı - masaya sipariş hariç; mesaj = `ordering.closedMessage`).
>   `ordering_closed`, `fulfillment_unavailable`, `invalid_table`, `table_inactive` ve masa kodu
>   `rate_limited`'ı hem `POST /orders` hem `POST /orders/preview` için geçerlidir.
> - `shop_closed` **yalnızca** `kind: "shop"` siparişlerinde döner ("Online mağaza açık",
>   /admin/ayarlar). Kafe siparişi bu anahtara bakmaz; onu `mobileApp.ordering.cafeEnabled`
>   ile köşkün saatleri yönetir → `ordering_closed` / `cafe_closed`. Kontrol `scheduledFor`
>   yoksa şimdi, manuel override ile; varsa o anda, köşkün **saatlerine** göre: elle
>   **Açık** yalnız şimdiki siparişi açar, kapalı bir saate planlananı açmaz; elle **Kapalı**
>   planlıyı da durdurur (22 Eki 2026; önceden elle Açık 7 günün her saatini kabul ediyordu,
>   `docs/AUDIT.md` §8). Uygulamanın saat ızgarası zaten saatlerden kurulur.
>   (Eskiden `shop_closed` kafe siparişlerine de uygulanıyordu: tatil için mağaza kapatılınca
>   köşk açık göründüğü hâlde her gel-al siparişi reddediliyordu.)
> - `totalMinor === 0` (kupon toplamı sıfırladı) → sipariş sunucuda anında `paid`
>   (`payment_transactions.provider = "free"`), `payment: null`.
> - `payWithWallet: true` (opsiyonel, varsayılan `false`; §18, 14 Eki 2026): bakiye
>   siparişin tamamını öder → **201**, sipariş `paid`, `payment: null`
>   (`payment_transactions.provider = "wallet"`). Bakiye yetmezse ya da cüzdan kapalıysa
>   **409** `insufficient_balance`; sipariş yazılmaz. `/orders/preview` alanı kabul eder ve
>   yok sayar. Yanında opsiyonel `expectedTotalMinor` (kuruş) gönderilebilir; ayrıntı §18.
> - `clientOrderId` (opsiyonel, `/orders` ve `/orders/preview`): aynı üye aynı değerle
>   tekrar gönderirse **aynı sipariş** döner, yenisi açılmaz; hâlâ `pending_payment` ise
>   yeni bir ödeme oturumu açılır. POS o an açılamazsa tekrar da ilk deneme gibi **500**
>   `internal` döner (23 Eyl 2026 — önceden 201 + `payment: null` dönüyor, uygulama ödenmemiş
>   siparişi verilmiş sanıyordu); sonraki deneme yine aynı siparişi açar. Yeniden açılış
  bütçesi aşılınca **429** `rate_limited` + `Retry-After` (15 Eki 2026, yalnız ekleme;
  ayrıntı `POST /orders/{id}/payment` altında).
  Yeni oturumdan önce POS'a önceki deneme sorulur (17 Eki 2026, yalnız ekleme): ödenmişse
  sipariş ödendi işlenir ve **201** `payment: null` ile döner; sorulamazsa **503**
  `payment_unavailable` (ayrıntı aynı yerde).
> - `corporateInvoice` (opsiyonel, `/orders` ve `/orders/preview`; 30 Kas 2026, yalnız
>   ekleme): siparişin faturası bir şirkete kesilsin. Yoksa ya da `null` ise davranış
>   eskisi gibi (fatura üyeye, nihai tüketici e-Arşiv). Nesne, altı anahtar, hepsi string:
>   `{ "title", "taxNumber", "taxOffice", "city", "district", "address" }`. `title` ticaret
>   unvanı (3-200), `taxNumber` 10 haneli VKN ya da şahıs şirketi için 11 haneli TCKN
>   (kontrol haneleri denetlenir; boşluk ve tire atılır), `taxOffice` vergi dairesi
>   ("V.D." eki atılır), `city` 81 ilden biri (yazımı resmîye çevrilir), `district`,
>   `address` fatura adresi (5-300). Eksik ya da fazla anahtar, geçersiz numara, tanınmayan
>   il → **400** `invalid_body`, Türkçe `message` (ör. "Vergi numarası geçersiz: …").
>   Fatura kesilirken numara Paraşüt'e sorulur: GİB'de e-Fatura kullanıcısıysa **e-Fatura**
>   (şirketin GİB kutusuna, sitenin e-postası gitmez), değilse **e-Arşiv** (PDF üyenin
>   e-postasına); sorgu sonuçsuz kalırsa fatura kendiliğinden kesilmez, personel keser.
>   `/orders/preview` alanı **aynı kuralla denetler**: geçersiz ya da yarım değer orada da
>   **400** `invalid_body` döner (fiyat hesabını etkilemez). Uygulama alanı kullanıcı formu
>   bitirmeden önizlemeye göndermemeli. Yanıtta yeni alan yok.
>   Kurallar web ödemesiyle aynı: `src/lib/invoice/corporate.ts`; site `docs/EARSIV.md` §10.
> - `scheduledFor`: geçmiş (5 dk tolerans) ve 7 günden ileri → 400. `""`/`null` = en kısa sürede.
> - Kafe + mağaza karışık sepet → 400 (teslimat türü ikisini birden karşılayamaz).
> - Mağaza satırındaki `note` (öğütüm) `items[].detail` alanında taşınır.
> - `items[].options` sunucuda tam `LineOptions` nesnesi (varsayılanlarla) olarak döner.
> - `timeline` anahtarları teslimata göre: delivery `received/preparing/on_the_way/delivered`
>   · pickup `received/preparing/ready/picked_up` · shipping `received/preparing/shipped/delivered`
>   · table `received/preparing/served/completed` ("Masana getirildi", "Tamamlandı"; 15 Eki 2026).
> - `timeline[].at` her adımın **kendi** sütunundan gelir: `createdAt` · `preparingAt` ·
>   `shippedAt` · `completedAt`. Bu sütunlar yoktan önce yazılmış siparişlerde boş olabilir;
>   o durumda tamamlanmış bir adım `at: null` döner (sonraki bir anı ödünç almaz).
>   `statusLabel` bu adımdan gelir (pickup + shipped → "Hazır - gel al", table + shipped →
>   "Masana getirildi"). Sipariş bildirimi de aynı dili kullanır.
> - `etaMinutes`: delivery paid/preparing 35, shipped 10 · pickup ve table 15 / 0 · shipping null.
> - Dönüş sayfası `/odeme/donus` app siparişini `app=1` parametresine ek olarak
>   `orders.channel === "app"` ile de tanır (sağlayıcının callback URL'i sabittir);
>   `laffogato://siparis/<id>?status=success|failed` derin bağlantısına 303 ile yönlendirir.
>   Başarısız ödeme `/odeme/app-hata?orderId=…` sayfasına iner, o da aynı derin bağlantıyı verir.

> **429 `too_many_pending`.** Üye başına en fazla **3** açık `pending_payment` sipariş
> (`MAX_OPEN_ORDERS`). Bir tane daha `POST /orders` 429 ile reddedilir. Bu bir bağlantı
> hatası değil: uygulama "Tekrar dene" göstermez — dördüncü siparişi yaratır — sunucunun
> kendi Türkçesini ve "Siparişlerime git" eylemini gösterir (`src/app/odeme.tsx`).

### `GET /orders` → `{ "orders": [ …Order… ] }` (en yeni önce, en fazla 50)

### `GET /orders/{id}` → `{ "order": …Order… }` (yalnız sahibi; aksi 404)

> **E-postası doğrulanmamış üye (23 Eyl 2026).** Siparişler üyeye yalnız e-postayla
> bağlanır ve admin'in elle girdiği bir satış hiç üye olmamış birinin adresini
> taşıyabilir. Sitedeki sipariş geçmişi gibi, `customer.emailVerified === false`
> iken `GET /orders` **boş liste**, `GET /orders/{id}` **404** döner; `GET
> /notifications` sipariş kayıtlarını listelemez. Biçim değişmedi; doğrulanmamış
> üye zaten sipariş veremez (`POST /orders` → 403 `email_unverified`).

### `POST /orders/{id}/payment` → `{ "order": …Order…, "payment": { "redirectUrl", "expiresAt" } }` (23 Eyl 2026, yeni uç)

POS'ta yarım bırakılmış bir uygulama siparişini **yeniden ödemeye açar**. Gövde yok.
`clientOrderId` tekrarı (§3 yukarıda) aynı şeyi yapıyordu ama uygulama o kimliği ödeme
ekranından çıkınca artık tutmuyor; bu uç aynı tekrarı sipariş kimliğiyle yapar.

- **Aynı sipariş**, yeni bir ödeme oturumu: yeni sipariş açılmaz, e-posta yeniden gitmez,
  stok yeniden ayrılmaz. Oturumun dönüşü `POST /orders`'takiyle aynıdır
  (`laffogato://siparis/<id>?status=…`).
- Yalnız sahibi, e-postası doğrulanmış olarak ve yalnız **uygulama** siparişi
  (`channel: "app"`); aksi hâlde **404** `not_found` (başkasının kimliği eksik bir
  kimlikle aynı cevabı alır). Web siparişinin kendi ödeme akışı vardır.
- `pending_payment` değilse ya da ödenecek tutar yoksa **409** `not_payable`
  ("Bu sipariş ödeme beklemiyor."): uygulama siparişi `GET /orders/{id}` ile yeniden
  çizer.
- POS açılamazsa **500** `internal`; hiçbir şey değişmez, tekrar denenebilir.
- **Önce POS'a sorulur; 503 `payment_unavailable`** (17 Eki 2026, yalnız ekleme):
  PayNkolay aynı `clientRefCode` ile ikinci bir satışı kabul eder. Dönüşü kaybolmuş
  (sekme kapanmış, telefon bankanın ekranında kilitlenmiş) ama parası alınmış bir
  siparişe yeni sayfa açmak kartı **ikinci kez** çekerdi. Uç bu yüzden yeniden açılış
  bütçesinden sonra, yeni oturumdan önce önceki denemeyi POS'a sorar (web ödemesinin de
  kullandığı `checkPendingOrderPaid`). Ödeme orada bulunursa işlenir ve **409**
  `not_payable` ödenmiş siparişle döner. POS'a ulaşılamazsa ya da tahsilat siparişin
  tutarını tutmuyorsa sayfa açılmaz: **503** `payment_unavailable` ("Önceki ödemenin
  durumunu şu an doğrulayamıyoruz. Birkaç dakika sonra tekrar dene."); hiçbir şey
  değişmez, birkaç dakika sonra tekrar denenebilir. Kod, `POST /orders`'ın sağlayıcıya
  ulaşamadığında verdiği kodla aynıdır. `clientOrderId` tekrarı da aynı kontrolden geçer;
  orada ödenmiş bulunan sipariş **201** ve `payment: null` ile döner (cüzdanla ödenmiş
  sipariş gibi). Sahadaki uygulama 503'ü tanımadığı her ret gibi gösterir ("Ödeme
  sayfası açılamadı. Birazdan tekrar dene."), kendiliğinden tekrar denemez.
- **429** `rate_limited` (15 Eki 2026, yalnız ekleme): var olan bir sipariş için ödeme
  oturumu yeniden açmak (bu uç **ve** `clientOrderId` tekrarı, ikisi aynı bütçeden) üye
  başına sayılır; 5 dakikada 8 açılıştan sonra 10 dakika `Retry-After` ile reddedilir.
  Her açılış ödeme sağlayıcısına bir çağrı ve bir `payment_transactions` satırıydı, tek
  bir ödenmemiş siparişle sınırsız açılabiliyordu. Yeni siparişin ilk oturumu sayılmaz
  (onu `too_many_pending` sınırlar). Uygulama bunu tanımadığı her ret gibi gösterir,
  kendiliğinden tekrar denemez.
- Neden: üç yarım ödeme `too_many_pending` (429) ile üyeyi siparişten kilitliyordu ve
  uygulamada çıkış yolu yoktu.

`Order`:

```jsonc
{
  "id": "ord-0284", "orderNo": 284, "status": "preparing",
  // pending_payment | paid | preparing | shipped | completed | cancelled | refunded
  "statusLabel": "Hazırlanıyor",
  "timeline": [ { "key": "received", "label": "Sipariş alındı", "at": "…", "done": true },
                { "key": "preparing", "label": "Hazırlanıyor", "at": "…", "done": true },
                { "key": "on_the_way", "label": "Kuryede", "at": null, "done": false },   // pickup: "Hazır - gel al"
                { "key": "delivered", "label": "Kapında", "at": null, "done": false } ],
  "channel": "app", "kind": "cafe", "fulfillment": "delivery",
  "items": [ { "name": "Cappuccino", "detail": "M · badem · +1 shot", "qty": 1, "unitPriceMinor": 24500, "menuItemId": "mnu-0007", "productId": null, "variantId": null, "size": "M", "options": { … },
               "taxRatePct": 10 } ],   // 17 Eki 2026, yalnız ekleme: satış anındaki KDV oranı; eski siparişte null
  "subtotalMinor": 83500, "discountMinor": 0, "shippingMinor": 5500, "totalMinor": 89000,
  "promoCode": "", "address": "Evim - …", "scheduledFor": null, "etaMinutes": 35, "etaAt": "…",
  "shipment": null,   // yalnız fulfillment === "shipping" → §3.1
  "table": null,      // 15 Eki 2026, yalnız ekleme: fulfillment === "table" ise { "code": "7K3M9QX2TA", "name": "Bahçe 3" } (sipariş anındaki ad), aksi hâlde null
  "taxBreakdown": [ { "ratePct": 10, "grossMinor": 89000, "netMinor": 80909, "taxMinor": 8091 } ],  // 17 Eki 2026, yalnız ekleme; aşağı bak. Eski siparişte null
  "stampsEarned": 1, "createdAt": "…", "paidAt": "…" | null
  // stampsEarned = loyalty_stamps LEDGER'ından okunur: siparişin `earn` satırının
  // delta'sı eksi o siparişin `reversal` satırlarının toplamı (15 Eki 2026'dan
  // beri 320₺'yi aşan siparişte 2, 3 …; kısmi iadede azalır), en az 0. Duruma bakıp
  // "ödendiyse damga vardır" DEMEZ — onOrderPaid best-effort'tur ve iade
  // edilen siparişin damgası geri alınır.
}
```

### 3.0 KDV - `items[].taxRatePct` · `taxBreakdown` (17 Eki 2026, yalnız ekleme)

Sipariş yazılırken her satıra o anki oranı (§1 `taxRatePct` kuralı) kopyalanır
(`orders.items[].taxRatePct`, jsonb). Panelde sonradan değişen oran verilmiş
siparişi değiştirmez. `taxBreakdown`, `totalMinor`'ın içindeki KDV'nin oran oran
dökümüdür, en yüksek oran önce:

| Alan | Anlamı |
| --- | --- |
| `ratePct` | Oran (tam yüzde) |
| `grossMinor` | Bu orandaki KDV dahil tutar: satırlar indirim düşülmüş; kargo/kurye ücreti kendi oranının satırında |
| `netMinor` | Matrah: `grossMinor − taxMinor` |
| `taxMinor` | KDV: `round(grossMinor × r / (100 + r))`, kuruşa yuvarlanır |

- İndirim (kupon, promosyon) satırlara tutarlarıyla orantılı dağıtılır.
- Kargo ve kurye ücreti ayrı bir taşıma hizmetidir ve kendi oranıyla (%20)
  eklenir; aynı orandaki ürün satırlarıyla tek ratePct satırında toplanır
  (18 Eki 2026; alanlar ve satır biçimi değişmedi; eski siparişlerin dökümü de
  bu kuralla gelir).
- Satırların `grossMinor` toplamı her zaman `totalMinor`'dır. İadeler düşülmez:
  döküm satış anına aittir.
- Oranlar kaydedilmeden önce verilmiş siparişte satırlarda `taxRatePct: null`,
  siparişte `taxBreakdown: null` gelir.
- **Toplamlar değişmedi.** `subtotalMinor`, `discountMinor`, `shippingMinor`,
  `totalMinor` önceki kuralla hesaplanır; oran ödenecek tutara hiç girmez.
- `POST /orders/preview` satırlarına da `taxRatePct` eklendi (yalnız ekleme):
  o satırın şimdi satılacağı oran.
- Eski sürümler alanları okumaz; bir şey kırılmaz.

### 3.1 `shipment` — kargo (22 Eyl 2026, yalnız ekleme)

**Canlı kurye takibi YOKTUR ve planlanmamaktadır.** Köşk telefonu okunabilen
kurye çalıştırmaz; kargoyu **Geliver** üzerinden satın alır ve bir taşıyıcının
yayımladığı şey konum değil, birkaç kilometre taşıdır. Uygulama bu yüzden
haritayı emekli etti (ekran 11) ve üyeye üç şey söyler: yola çıktı, yolda,
teslim edildi.

`shipment` **yalnız** `fulfillment === "shipping"` siparişlerinde ve **yalnız**
gönderi köşkten çıktıktan sonra doludur. Diğer her durumda `null`'dur — kafe
siparişi, gel-al, ve henüz kargoya verilmemiş mağaza siparişi dâhil.

```jsonc
"shipment": {
  "status": "in_transit",
  // preparing | shipped | in_transit | delivered | returned | failed
  "carrier": "Sürat Kargo",          // teklif kabul edilene kadar null
  "trackingNumber": "1234567890123", // takip kodu üretilene kadar null
  "trackingUrl": "https://…",        // taşıyıcı bir sayfa yayımlıyorsa; yoksa null
  "updatedAt": "2026-09-22T09:00:00Z"
}
```

**Geliver → sözleşme eşlemesi.** Soldaki değerler Geliver'in `statusFilter`
kümesidir (resmî JS SDK'sı); sunucu `TRACK_UPDATED` webhook'unda eşler:

| Geliver | `shipment.status` | Üyenin gördüğü |
|---|---|---|
| `CREATED` · `GOT_OFFERS` · `OFFER_ACCEPTED` · `TRACKING_CODE_CREATED` · `LABEL_PRINTED` | `preparing` | Hazırlanıyor |
| `SHIPPED` | `shipped` | **Yola çıktı** |
| `TRACK_UPDATED` (teslim değil) | `in_transit` | **Yolda** |
| `DELIVERED` | `delivered` | **Teslim edildi** |
| `RETURNED` · `RETURN_SHIPPED` | `returned` | Gönderi iade edildi |
| `CANCELED` · `FAILED` | `failed` | Gönderi teslim edilemedi |

**Kurallar.**

- `trackingUrl` **bütün olarak** gelir; uygulama numara ile alan adını birleştirip
  link KURMAZ. `https://` ile başlamayan değer istemcide düşürülür.
- Bilinmeyen bir `status` istemcide **tüm nesneyi** düşürür (`toShipment`).
  Gönderinin nerede olduğu hakkında hiçbir şey söylememek, yanlış şey
  söylemekten iyidir.
- Alan **hiç yoksa** bu bir hata değildir: sütun migration'dan önce deploy
  edilen bir sunucuda `select("*")` anahtarı hiç döndürmez (karar 61 tuzağı).
- `status` sipariş durumundan (`Order.status`) bağımsızdır: taşıyıcı ne derse
  odur. `delivered` olduğunda siparişi `completed`'a taşımak sunucunun işidir.

### `POST /orders/preview` → sepet hesabı (kimlik gerekli değil ama varsa kupon denenir)

Gövde `POST /orders` ile aynı (legalConsent hariç). Yanıt:
`{ "lines": [ { "name", "detail", "qty", "unitPriceMinor", "lineTotalMinor", "taxRatePct" } ], "subtotalMinor", "discountMinor", "shippingMinor", "totalMinor", "promo": { "code", "ok": true } | { "code", "ok": false, "message" } | null, "stampsToEarn": 1 }`

> **Uygulama notu (preview).** `promoCode` verilmişse `promo-preview` hız sınırı burada da
> uygulanır; sınıra takılan istek **429 dönmez** — yanıt 200'dür ve `promo`
> `{ "code", "ok": false, "message": "Çok fazla deneme. N saniye sonra tekrar dene." }`
> olur (sepet hesabı hız sınırı yüzünden düşmesin diye). Mağaza satırlarında stok kontrolü
> yapılır ama stok **ayrılmaz**. `fulfillment: "table"` sepeti `POST /orders` ile aynı masa
> kurallarından geçer (`invalid_body` / `invalid_table` / `table_inactive` / masa kodu
> `rate_limited` + `Retry-After`, 15 Eki 2026), böylece ölü bir QR ödeme adımından önce anlaşılır. `stampsToEarn` mağazada 0; kafe sepetinde ödenince yazılacak damga sayısıdır: ürün tutarı 140₺ altındaysa 0, değilse başlayan her 320₺ için 1 (kurye ücreti sayılmaz; 15 Eki 2026, §3). Örnekteki `1` bu yüzden 2, 3 … da olabilir.
> **14 Eki 2026 (yalnız ekleme):** `kind: "shop"` sepeti `settings.isShopOpen === false`
> iken artık fiyatlanmaz; `POST /orders` ile aynı **409** `shop_closed` (aynı mesaj) döner.
> Önceden önizleme kapalı mağazanın sepetini fiyatlıyor, ret yalnız son adımda geliyordu.

## 4. `GET /me` · `PATCH /me` (kimlik gerekli)

```jsonc
{
  "customer": { "id": "cst-…", "email": "…", "name": "Eda Mancuso", "phone": "+90 …", "emailVerified": true,
                "birthday": "", "memberSince": "2026-05-01T…Z",
                "notificationPrefs": { "orderUpdates": true, "marketing": false, "newsletter": false },
                "addresses": [ { "id", "title", "fullName", "phone", "city", "district", "neighbourhood", "line", "note", "isDefault" } ] },
  "loyalty": {
    "stamps": 4,                 // dolu damga (0–stampTarget-1); hedefe ulaşan damga ödüle dönüşür
    "stampTarget": 6,            // = settings.mobileApp.loyalty.stampTarget (§10, /admin/mobil/ayarlar → Sadakat)
    "rewardsReady": 1,           // kullanılmayı bekleyen ücretsiz içecek sayısı
    "lifetimeStamps": 22,
    "tier": "oro",               // verde (0–11 ödenmiş sipariş / 365 gün) | argento (12+) | oro (36+)
    "tierLabel": "RUBY",         // görünen ad: L'AF | PEARL | RUBY (kimlik değişmez; 23 Eyl 2026)
    // 23 Eyl 2026, karar 175 (eklemeli): kilometre taşı hediyelerinin yol haritası
    // (ömür boyu damgaya göre) ve her seviyenin YALNIZ sunucunun uyguladığı ayrıcalıkları.
    // `milestones` okunamazsa alan hiç gelmez (/me yine 200); uygulama yol haritasını çizmez.
    "milestones": [ { "at": 10, "title": "Filtre Kahve", "surprise": false, "reached": true, "given": true, "gift": "Filtre Kahve" },
                    { "at": 20, "title": "Americano", "surprise": false, "reached": true, "given": false, "gift": "" },
                    { "at": 30, "title": "Sürpriz: menüden bir içecek ya da tatlı", "surprise": true, "reached": false, "given": false, "gift": "" } ],
    "perksByTier": { "verde": [], "argento": [], "oro": [ "Karaoke odasında %15 indirim" ] },
    "ordersLast365": 41,
    "badges": [ { "id": "first-affogato", "label": "İlk affogato", "earned": true }, { "id": "streak-10", "label": "10 gün üst üste", "earned": false }, { "id": "early-bird", "label": "Erken kuş", "earned": true }, { "id": "matcha-fan", "label": "Matcha meraklısı", "earned": false }, { "id": "bean-subscriber", "label": "Çekirdek abonesi", "earned": false }, { "id": "orders-50", "label": "50 sipariş", "earned": false } ]
  },
  "invite": { "code": "LAF-EDA24", "invited": 3, "joined": 2, "earned": 2,
              "people": [ { "name": "Selin K.", "status": "joined" | "pending", "at": "…", "rewarded": true } ] },
  "usual": { "menuItemId": "mnu-0007", "size": "M", "options": { … } } | null,
  "staff": { "till": false }     // 15 Eki 2026, yalnız ekleme: aşağıya ve §21'e bak
}
```

`invite.people[].rewarded` (yalnız ekleme): bu kişinin daveti davet edene kupon kazandırdı mı. `false` ise ya davetli henüz şartı sağlamadı ya da davet eden 5 ödül tavanını (§5) aşmıştı. Alan gelmezse uygulama `joined` satırını ödüllenmiş sayar (eski sunucu).

`loyalty.milestones` ve kilometre taşı hediyesinin kalemi (karar 175; 30 Kas
2026, yanıt biçimi değişmedi): hediye kalemi menü **adıyla değil kalem kimliğiyle**
(`mnu-…`) bulunur; menü adları İngilizceye çevrildi ve yine değişebilir.
`src/lib/mobile/milestones-core.ts` › `MILESTONE_GIFTS`: 10. damga `mnu-0020`
(bugün "Filtre Kahve"), 20. damga `mnu-0006` ("Americano"); 30. ve 40. damga
adsızdır, menüden rastgele bir içecek ya da tatlı. Sıra: (1) kimlik satışta
(etkin, fiyatlı, içecek ya da tatlı kategorisi) ise o kalem; (2) değilse
`item` ve `itemNames` adları ("Filtre Kahve", "Filter Coffee"; büyük-küçük harf,
boşluk ve İ/I farkı yok sayılır, `customization.ts` ile aynı kural); (3) ikisi
de yoksa o taşta hediye **verilmez** (adlı hediye rastgele kaleme düşmez), hak
serbest kalır ve günlüğe `[milestones] gift not found: milestone <n>, item
<kimlik>; not given` yazılır; menü düzelince sonraki damga hediyeyi verir.
`/me` `milestones[].title` taşın kendi adıdır ("Filtre Kahve"), `gift` verilmiş
kalemin o andaki adıdır; ikisinin biçimi ve alanları aynıdır. Yeni bir adlı
taş eklerken `itemId` yazılır, `itemNames` yedek adlardır. Aynı kalıp
`loyalty-core.ts` rozetlerinde (1 Ara 2026, rozet anahtarları ve alanları
değişmedi): `first-affogato` ve `matcha-fan` sipariş satırının kalem kimliğine
(`menuItemId`) bakar: `BADGE_ITEM_IDS` (`mnu-0004` "L'Affogato"; `mnu-0001`,
`mnu-0002`, `mnu-0003` matcha kalemleri). Kimliği olan satırı yalnız kimlik
belirler: listedeyse kalemin adı sonradan değişmiş olsa da sayılır, listede yoksa
adı ne olursa olsun sayılmaz; yalnız kimliği olmayan satır (mağaza ürünü, kimlik
tutulmadan önceki sipariş) bugünkü ad kuralıyla sayılır ("L'Affogato" adının tam eşi; adında "matcha" geçmesi). Kimlik listesi
menünün şimdiki durumuna bakmaz: menüden kaldırılmış (arşivlenmiş) kalem geçmiş
siparişi için sayılmaya devam eder. Yeni bir rozet kalemi eklenirse kimliği
`BADGE_ITEM_IDS`'e yazılır.

`staff.till` (15 Eki 2026, yalnız ekleme): `true` ise panel bu üye hesabına
uygulamadan kasa yetkisi vermiştir (barista, §21); uygulama okutucuyu yalnız o
zaman gösterir. Sunucu alanı her `/me` yanıtında (GET ve PATCH) gönderir; yetki
okunamazsa `false` döner, `/me` bu yüzden hiç başarısız olmaz. Alan **yoksa**
(bu eklemeden önceki sunucu) uygulama `false` sayar. `staff` içinde yalnız
`till` vardır; yetkiyi kimin verdiği uygulamaya gitmez.

`PATCH /me` gövdesi: `{ name?, phone?, birthday?, notificationPrefs?, usual? }` → güncel `/me`. `birthday` `YYYY-AA-GG` biçiminde ve takvimde olan bir gün olmalı (`1990-02-30` 400 `invalid_request`).
Adresler: `POST /me/addresses` (gövde adres) · `PATCH /me/addresses/{id}` · `DELETE /me/addresses/{id}` · `POST /me/addresses/{id}/default` → hepsi güncel `addresses[]` döner.
Hesap silme: `DELETE /me` → Neon satırı anonimleştirilir, Supabase kimliği silinir (service role varsa; sonucu yanıttaki `identity` söyler, aşağıya bak) + oturum istemcide kapatılır (mağaza zorunluluğu). Devam eden sipariş varsa **409** `orders_in_progress`.

> **Uygulama notu (§4).** `PATCH /me` 400 `unknown_menu_item` (usual pasif/yok) ·
> `invalid_request` · `invalid_json`. Adres uçları: `POST /me/addresses` **201**, hata
> 404 `address_not_found` · 400 `invalid_address`. `DELETE /me` → **200** `{ "ok": true }`;
> Neon satırı anonimleştirilir (`deleted-<id>@anon.local`, kişisel alanlar boş,
> `isActive=false`, davet kodu serbest), üyenin adresi siparişlerde/ledger'da/kupon
> ve davet kayıtlarında yer tutucuya çevrilir, bülten kaydı ile `auth_attempts`
> satırları silinir ve `payment_transactions.raw` boşaltılır (mutabakat için
> `provider`/`providerRef`/`status`/`amountMinor` kalır). Supabase kullanıcısı
> `SUPABASE_SERVICE_ROLE_KEY` varsa **silinir**; yoksa kapalı satırda kalan
> `supabaseUserId`, o kimliğin bir daha üyelik açmasını engeller (403
> `account_disabled`). Oturumu uygulama kapatır. **409** `orders_in_progress`:
> `pending_payment`/`paid`/`preparing`/`shipped` bir sipariş varken hesap
> kapatılmaz (Üyelik Sözleşmesi §14) — sipariş bitince tekrar denenir.
> **27 Ekim 2026 (yalnız ekleme):** `DELETE /me` önce üyenin siparişlerine bakar.
> `paid` / `preparing` / `shipped` ya da panelden girilmiş, kapıda ödenecek bir
> sipariş varsa hemen 409 döner ve hiçbir şeye dokunmaz. Yoksa üyenin ödenmemiş
> (`pending_payment`) siparişleri iptal edilir, stok ve kupon geri döner; her biri
> önce POS'a sorulur ve şu üç durumda iptal edilmez, kapatmayı bekletir (409): POS
> ödendiğini söylerse (sipariş `paid` olur); ödemesi o an bankanın 3D Secure
> adımındaysa (45 dakikadan genç bir siparişte POS'ta `NEW` satış satırı); POS'a o
> an sorulamazsa (bir günden eskiyse iptal edilir). İptalden sonra gelen bir ödeme
> siparişi canlandırmaz, iade için yönetim paneline düşer.
> **`identity` (23 Eyl 2026, yalnız ekleme):** 200 yanıtı
> `{ "ok": true, "identity": "deleted" | "skipped" | "failed" }` olur; ayrıntı
> aşağıda. `neighbourhood` sütunu yoktur: `line1`'e
> `"<mahalle>, <satır>"` olarak katlanır, okurken `Mah.`/`Mahallesi`/`Mh.` sonekiyle ayrıştırılır.
> **14 Eki 2026 (yalnız ekleme):** uygulamadan yazılan adres mahalleyi ayrıca kendi
> anahtarında da tutar (JSONB, migration yok) ve okurken o tercih edilir; böylece
> sonek taşımayan bir mahalle ("Postane") de `neighbourhood` olarak geri döner. Bu anahtarı
> taşımayan eski satırlar ve sitede düzenlenen adresler yukarıdaki ayrıştırmayla okunur.
> **Telefon (14 Eki 2026, yalnız ekleme):** `PATCH /me` `phone`, adres `phone` ve
> `POST /orders` satır içi adres `phone` doğrulanmadan önce normalleştirilir: Türkiye cep
> numarası hangi yazımla gelirse gelsin (`0532 123 45 67`, `+90 (532) 123-45-67`,
> `5321234567`) `+905321234567` olarak saklanır ve geri döner. Cep olmayan numara (sabit hat,
> yurt dışı) yazıldığı gibi kalır; daha önce kabul edilen hiçbir biçim reddedilmez.
> `loyalty.badges` ve `tier` yalnız `paid/preparing/shipped/completed` siparişleri sayar
> (ödenmemiş/iptal/iade sayılmaz).

### `DELETE /me` → `identity` (23 Eyl 2026, yalnız ekleme)

Yanıt, Supabase giriş kimliğine ne olduğunu söyler. Neon satırı üç durumda da
anonimleştirilmiş ve hesap kapatılmıştır; fark, üyenin e-postasını ve adını
(`user_metadata.full_name`) hâlâ taşıyan giriş kimliğindedir. Uygulama bu
yüzden "kişisel bilgilerin silindi" cümlesini **yalnız** `deleted` gelince
kurar (O28).

| `identity` | Ne oldu | Uygulamanın cümlesi |
| --- | --- | --- |
| `deleted` | Supabase kullanıcısı silindi. | "Hesabın kapatıldı; kişisel bilgilerin silindi." |
| `skipped` | Silme denenmedi: sunucuda `SUPABASE_SERVICE_ROLE_KEY` yok ya da hangi kimliğin silineceği belli değil (satır bulunamadı ya da bağı okunamadı). Giriş kimliği Supabase'de durur. (Satırda kimlik bağı yoksa isteğin kendi Supabase kimliği silinir; 2 Ara 2026.) | "Hesabın kapatıldı." |
| `failed` | Silme denendi, Supabase reddetti ya da ulaşılamadı (sunucu günlüğüne yazılır). Giriş kimliği Supabase'de durur. | "Hesabın kapatıldı." |

- Alan **yoksa** (bu eklemeden önceki sunucu) ya da bilinmeyen bir değer
  gelirse uygulama bunu `deleted` saymaz; kısa cümleyi kurar.
- `ok: true` aynen durur; alanı okumayan eski sürümler için hiçbir şey
  değişmez.
- Kaynak: `deleteMe` → `deleteSupabaseIdentity` (`src/lib/supabase/admin.ts`,
  `IdentityDeletion`); rota değeri olduğu gibi geçirir, yuvarlamaz.
  `tests/mobile-me-delete-route.test.ts` tutar.

## 5. Sadakat

- `POST /loyalty/redeem` → `stampTarget` damga (varsayılan 6) → **ücretsiz içecek kuponu** (`customer_coupons`, `source: "loyalty"`, `kind: "fixed"`, `value: loyalty.rewardValueMinor` (28000), `title: loyalty.rewardTitle` ("Ücretsiz içecek"), `loyalty.rewardTtlDays` gün (90)). Dördü de `/admin/mobil/ayarlar` → Sadakat'tan (§10 `settings.mobileApp.loyalty`); `stampTarget` ve `rewardTitle` uygulamaya `bootstrap.app.loyalty` ile de gider, kupon değeri/süresi sunucuda kalır. Yanıt `{ "coupon": { "code", "title", "expiresAt" }, "loyalty": { … } }`. Damga yoksa **409** `not_enough_stamps`.
- `GET /coupons` → `{ "coupons": [ { "id", "code", "title", "body", "kind", "value", "minSpendMinor", "expiresAt", "usedAt", "cafeOnly" } ] }` (mevcut `listCustomerCoupons`). `cafeOnly: boolean` (23 Eyl 2026, yalnız ekleme): `true` ise kupon yalnız kafe sepetinde geçer (sadakat ve davet kuponları); mağaza sepetinde sunucu `CAFE_ONLY_COUPON_MESSAGE` ile reddeder. Uygulama bu alanı zaten okuyordu; sunucu göndermediği için hep `false` görünüyordu. Pasifleştirilmiş kupon (16 Eki 2026: iade edilen siparişin damgalarıyla alınmış ve kullanılmamış kupon) listeye girmez; şekil değişmedi.
- `POST /promo/preview { "code", "subtotalMinor", "kind"? }` → `{ "ok": true, "code", "discountMinor" } | { "ok": false, "code", "message" }` (mevcut `previewPromoAction` mantığı; hız sınırı `promo-preview`). `kind` (`"cafe" | "shop"`, opsiyonel): verilmezse kafe-yalnız kupon **geçmez** sayılır — söz verip kasada düşürmek yerine.
- Davet: `POST /invite/claim { "code" }` (kimlik gerekli; yalnız hiç siparişi olmayan hesap) → `{ "ok": true }`. Davet eden, davetlinin **ilk ödenmiş siparişinde** +1 ücretsiz içecek kuponu alır; davetli de ilk siparişinde alır (`invites` tablosu: `code, inviterEmail, inviteeEmail, status: pending|joined|rewarded, createdAt, rewardedAt`).

> **Uygulama notu (§5).** `/loyalty/redeem` kupon `expiresAt` boşsa `null`; damga bakiyesi her
> zaman ledger'dan hesaplanır (`available = earn − stampTarget·redeem`), redeem satırı
> `loyalty_stamps.source = "app"`. Redeem satırları **o anki** hedefle çarpılır: panelde
> hedef değişirse geçmiş kartlar da yeni hedefle okunur (ledger'da hedef saklanmaz). `/invite/claim` hataları: **404** `invite_not_found` ·
> **400** `own_invite` · **409** `invite_already_claimed` · **409** `invite_not_eligible`
> (siparişi olan hesap). `invites.status` `joined` hiç yazılmaz: claim → `pending`, davetlinin
> ilk ödenmiş siparişi → `rewarded` (iki tarafa panelde tanımlı ücretsiz içecek kuponu —
> `rewardTitle` / `rewardValueMinor` / `rewardTtlDays`, varsayılan 280₺ · 90 gün — `source: "invite"`).
> Daveti kapatan sipariş yalnız **kafe** siparişidir ve ödenen tutarı (`totalMinor`) en az
> **150₺**'dir (`INVITE_MIN_ORDER_MINOR`); mağaza (kargo) siparişi ve daha küçük kafe siparişi
> daveti açık bırakır. Davet eden en çok **5** davetten ödül alır (`INVITE_REWARD_CAP`).
> `/me.invite.joined` = pending olmayan satır sayısı, `earned` = ödül getiren davet sayısı
> (5 ile sınırlı; tavanı aşan davetlerde `people[].rewarded` `false`).
>
> **Davet ödülü kuralı (14 Eki 2026, operatör kararı; yalnız ekleme).** Ödülü kazandıran,
> davetlinin ilk ödenmiş **kafe** siparişidir (gel-al ya da kurye; mağaza/kargo siparişi
> hiçbir zaman saymaz). Asgari tutar **150,00 TL'lik ürün**dür: indirim düşüldükten sonra
> ödenen ürün tutarı, yani `totalMinor − shippingMinor`; **kurye ücreti sayılmaz** (100 TL'lik
> kahve + 55 TL kurye daveti kapatmaz). Yukarıdaki "ödenen tutarı (`totalMinor`)" ifadesi bu
> kuralla okunur. Davet eden en çok **5** davetten ücretsiz içecek alır
> (`INVITE_REWARD_CAP`); tavandan sonra davetli yine ödülünü alır, davet edene kupon yazılmaz.

## 6. Canlı durum — `GET /live-status` (herkese açık)

```jsonc
{ "branch": "tuzla", "isOpen": true, "openLabel": "Şu an açık", "updatedAt": "…", "updatedAgoMinutes": 2,
  "freeTables": 9, "totalTables": 20, "wifi": "stable" | "slow" | "down" | null, "noise": "low" | "medium" | "high" | null,
  "power": true | null, "note": "Çalışmaya uygun — priz var, gürültü düşük",   // null / "": bildirim yok ya da 24 saatten eski (4 Ara 2026)
  "hours": { "weekday": "09:00 - 01:00", "weekend": "09:00 - 01:00" },
  "karaoke": { "available": true, "label": "Rezervasyonla" } }
```

Kaynak: `venue_status` tablosu (Tuzla'nın satırı `main`; başka şubenin satırı `branch:<kimlik>`), `/admin/mobil/canli-durum` panelinden düzenlenir; `isOpen` = şubenin `manualOverride`'ı (`"auto" | "open" | "closed"`) + şubenin saatleri (Tuzla'nın `settings.weeklyHours`'ı).

> **22 Kas 2026 (alan silinmedi, yalnız değeri):** panel boş masa saymıyor;
> `freeTables` her yanıtta **`null`** (hiç kaydedilmemiş durumda zaten böyleydi:
> "kimse bildirmedi", uygulama boş masa satırı göstermez). `totalTables` kayıtlı
> sayıyı vermeye devam eder. 21 Kas 2026'dan beri panel `manualOverride`'ı hep
> `"auto"` yazar: `isOpen` yalnız `settings.weeklyHours`'tan gelir (1 Ara 2026'dan
> beri panel elle seçimi şube başına yeniden sunar, aşağıya bak; hiç seçilmedikçe
> değer `auto` kalır ve yanıt bugünküyle aynıdır).
> **1 Ara 2026 (yalnız ekleme):** her şubenin kendi elle Açık / Kapalı anahtarı var
> (panelde Canlı durum, şube başına; varsayılan "saatlere göre" = `auto`). Tuzla'nın
> değeri ve davranışı aynı: şubesiz çağrı bugünkü yanıtın aynısıdır, yalnız
> `branch: "tuzla"` alanı eklendi.
>
> - **`branch`** (yanıtta, string): yanıtın hangi şubeye ait olduğu. Eski sürümler okumaz.
> - **`?branch=<kimlik>`** (istek, isteğe bağlı; `GET /menu?branch=` gibi): o şubenin
>   durumu. Söylenmezse, boşsa ya da `tuzla` ise Tuzla'nın. Sitenin bilmediği ya da
>   bozuk bir şube **400** `invalid_branch` ("Bu şubenin durumu bulunamadı."). Önbellek
>   anahtarı sorguyu içerir: bir şubenin yanıtı ötekine verilmez.
> - Başka şubenin `isOpen` ve `hours` alanları **kendisinindir**: Marina'nın panelden girilen
>   haftası (girilmediyse 10:00 - 23:00; 4 Ara 2026, alan değişmedi) ve
>   kendi anahtarı; Tuzla'nın saatleri ve anahtarı Marina'ya uygulanmaz, Marina'nınki
>   Tuzla'ya. `karaoke` yalnız köşkündür (başka şubede `available: false`, "Şu an yok").
>   `totalTables` başka şubede `0` (sayı tutulmaz), `freeTables` her şubede `null`;
>   panel bu şubeler için yalnız Açık / Kapalı yazar, oda bildirimi yoktur: 4 Ara
>   2026'dan beri `wifi`, `noise`, `power` **`null`**, `note` ve `updatedAt` `""`,
>   `updatedAgoMinutes` `null` (aşağıda "Oda bildirimi bir gün geçerli"); uygulama başka
>   şube için yalnız `isOpen`, `openLabel` ve `hours`'a güvenmelidir.
> - Masa siparişi şubenin anahtarına uyar (§3 "Şube"): Marina elle kapalıyken Marina
>   masasından sipariş **409** `cafe_closed`, "Marina şu an sipariş almıyor. Bir
>   görevliye sorabilirsin."; Tuzla etkilenmez.
> - **lafmobil eşitlemesi gerekir:** bu belgenin kopyası `lafmobil`'e alınır ve oradaki
>   `RECONCILED` özeti güncellenir. Uygulama bir masa ekranında Marina masası için
>   `GET /live-status?branch=<table.branch>` ile "şu an kapalı" bilgisini gösterebilir.
>   Sunucu siparişi her durumda reddeder; ama uygulama bugün `cafe_closed` için kendi
>   genel metnini gösterir ("Köşk şu an kapalı; sipariş alamıyoruz.",
>   `src/i18n/screens/checkout.ts`) ve bu metin Tuzla köşkünü anlatır. Eşitlemede masa
>   siparişindeki `cafe_closed` için sunucunun `message` alanı gösterilmeli (ya da şube
>   adını kullanan bir metin yazılmalı). `live-status` istemcide `Partial` okunur; yeni
>   `branch` alanı eski uygulamayı bozmaz.
> **4 Ara 2026: oda bildirimi bir gün geçerli (alan silinmedi; `wifi`, `noise`, `power` `null` da olabilir).**
> `wifi`, `noise`, `power` ve `note` köşkün vardiyasının Canlı durum'a elle girdiği oda bildirimidir;
> bunu otomatik yazan yok. Tuzla'nın son bildirimi 23 Eki 2026'daydı ve uygulama 42 gün boyunca
> "Wi-Fi stabil · Sakin"i bugünün bilgisi gibi gösterdi. Artık bildirim **24 saat** (`ROOM_REPORT_MAX_AGE_MIN`)
> geçerlidir; daha eskiyse ya da hiç yapılmadıysa `wifi`, `noise`, `power` **`null`**, `note` `""` gider.
> `updatedAt` ve `updatedAgoMinutes` bildirimin yaşını söylemeye devam eder (hiç yoksa `""` / `null`).
> Şubenin Açık / Kapalı anahtarı bildirimi tazelemez: `updatedAt` yalnız Ortam kaydıyla değişir.
> Başka şubede oda bildirimi yoktur: hep `null` / `""` (iki şube aynı biçimde "bildirilmedi" der).
>
> - **Eski uygulamalar bozulmaz:** `src/data/http.ts` `fetchLiveStatus` 30 Ağu 2026'dan beri (lafmobil
>   `341b0318`: `raw.wifi ?? null`, `raw.noise ?? null`, boolean olmayan `power` → `null`) `null` gelen
>   `wifi`, `noise` ve `power`'ı `null` okur; 14 Eki 2026'dan beri (`584a80d5`, mağazaya çıkan ilk sürüm
>   1.1.0'dan önce) listede olmayan `wifi` / `noise` değerini de `null` okur. Ana sayfa kartı bunları
>   yazmaz, Canlı durum ekranı "Bilinmiyor" der, "çalışmaya uygun" hükmü çizilmez. Uygulamanın tipi zaten `WifiLevel | null`.
> - Uygulamada değişiklik gerekmez. İstenirse Canlı durum ekranı `updatedAgoMinutes` doluyken alanlar
>   `null` ise "Son bildirim N gün önce" diyebilir.

Cache: `public, s-maxage=30` — `stale-while-revalidate` **yok**: panel personele "uygulama
30 saniyede görür" diyor, iki dakikalık SWR penceresi bunu yalan yapıyordu.

> **Uygulama notu (§6).** Saat mantığı Europe/Istanbul; `09:00 - 01:00` gece yarısından sonra
> önceki günün kuyruğu olarak **açık** sayılır. DB ulaşılamazsa uydurma "açık" dönmez, **503**.

## 7. Karaoke

- `GET /karaoke/availability?date=YYYY-MM-DD` → `{ "date", "slots": [ { "startHour": 16, "available": true } ], "hourlyMinor": 90000, "capacity": 8, "oroDiscountPct": 15, "firstHour": 12, "closeHour": 24, "maxHours": 4, "bookingWindowDays": 60, "taxRatePct": 20 }` (`slots` `firstHour`..`closeHour-1`; fiyat `settings.karaokeHourlyMinor`, kapasite `settings.karaokeCapacity`; `firstHour/closeHour/maxHours/bookingWindowDays/oroDiscountPct` `/admin/mobil/ayarlar` → Karaoke kuralları, §10 `settings.mobileApp.karaoke`).
- `POST /karaoke/reservations { "date", "startHour", "hours", "guests", "note" }` (kimlik) → 201 `{ "reservation": { "id", "date", "startHour", "hours", "guests", "status": "requested", "priceMinor", "discountMinor", "totalMinor", "createdAt", "taxRatePct": 20 } }`. Çakışma **409** `slot_taken`. Tablo `karaoke_reservations`; panel `/admin/mobil/karaoke` (onayla/iptal).
- `GET /karaoke/reservations` → benimkiler.
- **`taxRatePct` (17 Eki 2026, yalnız ekleme):** müsaitlikte karaoke odasının
  şimdiki KDV oranı (panel varsayılanı, yasal **%20**), rezervasyonda
  rezervasyon anındaki oran (`karaoke_reservations."taxRatePct"`; daha önce
  yapılmış rezervasyonda `null`). Fiyat ve toplamlar KDV dahildir ve
  değişmedi; uygulama özet satırında "Toplam (%20 KDV dahil)" yazabilir. Kural §1.
- **409 `too_many_reservations`**: aynı anda en fazla **2** açık (`requested`/`confirmed`)
  rezervasyon (`KARAOKE_OPEN_CAP`). `slot_taken` gibi bu da kurala dayalı bir ret;
  uygulama sunucunun mesajını gösterir, tekrar denemeyi önermez.
- **403 `email_unverified`**: e-postası doğrulanmamış üye rezervasyon yapamaz
  (sipariş kuralıyla aynı; web `/karaoke` formu da aynı kuralı uygular).
- **400 `invalid_request` + `field` (14 Eki 2026, yalnız ekleme):** ret `note` alanından
  geliyorsa (200 karakteri aşan ya da metin olmayan not) gövde
  `{ "error": "invalid_request", "message": "Not en fazla 200 karakter.", "field": "note" }`
  olur; uygulama hatayı not kutusunun altında gösterebilir. Başka 400'lerde `field` yoktur;
  `error` ve `message` değişmez.

> **Uygulama notu (§7).** `date` verilmezse İstanbul'a göre bugün; biçim bozuksa 400
> `invalid_request`. Kurallar (varsayılanlar parantezde, tümü panelden değişir):
> tarih bugün..+`bookingWindowDays` gün (60), `startHour` `firstHour`..`closeHour-1` (12–23),
> `hours` 1..`maxHours` (1–4), **`startHour + hours ≤ closeHour`** (24), `guests` 1..`capacity`,
> `note` ≤ 200 karakter. Sunucu her isteği o anki config'e göre doğrular; uygulama seçiciyi
> availability yanıtındaki alanlarla kurar, kural değişince yanıt önbelleksiz olduğu için hemen
> görür. Gövde JSON değilse 400 `invalid_request`. `requested` ve `confirmed` slotu bloke eder,
> `cancelled` etmez. Çakışmayı veritabanı tutar: `karaoke_reservations_no_overlap` dışlama
> kısıtı aynı saate düşen ikinci kaydı reddeder ve uç bunu **409** `slot_taken` olarak döner
> (aynı saniyede gelen iki istekten yalnız biri yazılır). ORO indirimi
> (`oroDiscountPct`, %15) `/me.loyalty.tier`'dan; rezervasyon anındaki yüzde kaydedilir, sonraki
> değişiklik eski kayıtları etkilemez. Panel onay/iptali `audit_logs`'a `karaoke_reservation`
> olarak düşer.

### 7.1 Online ön ödeme (16 Eki 2026, yalnız ekleme)

Operatör kararı: karaoke rezervasyonu yapılırken PayNkolay ile kartla ödenir ve
ödeme onaylanınca rezervasyon **kendiliğinden** `confirmed` olur. Ödemesi
alınmamış rezervasyon onaylanmaz (panelde de). Panelde bir anahtar var
(`settings.karaokePrepay`, Ayarlar → Karaoke, varsayılan açık); kapalıyken eski
akış döner (talep, köşkte ödeme, elle onay) ve aşağıdaki her şey `none`'a düşer.
19 Eki 2026'dan beri anahtar kapatılamaz (OP-KARAOKE-PREPAY): panel kapatmayı
reddeder, kilitten önce kapalı kaydedilmiş bir değer de açık okunur
(`getSettings`). Sunucu `paymentRequired: false` göndermez; uygulamanın talep
dalı yalnız eski bir sunucuya karşı anlamlıdır.

**`GET /karaoke/availability`** yanıtına eklenen alanlar:

```json
{
  "paymentRequired": true,
  "freeCancelHours": 2,
  "consentDocs": ["karaoke-odasi-rezervasyon"],
  "privacyDoc": "kvkk-aydinlatma-metni",
  "cancellationRules": [
    "Rezervasyonu yaptığın andan itibaren 2 saat içinde, rezervasyon saati gelmeden iptal edersen ödediğin tutarın tamamı kartına iade edilir.",
    "Rezervasyonu yaptığın andan 2 saat geçtikten sonra yapılan iptallerde ve rezervasyona gelinmediğinde ücret iadesi yapılmaz."
  ]
}
```

`paymentRequired` anahtarın kendisidir. `consentDocs` ve `privacyDoc` §13'teki
`/legal/{slug}` belgeleridir. `cancellationRules` ödeme kutusunun üstünde
**olduğu gibi** yazılır. `freeCancelHours` rezervasyonun **yapıldığı andan
sonraki** saat sayısıdır (28 Eki 2026; o güne kadar rezervasyon saatinden
geriye sayılırdı): üye, rezervasyonu yaptıktan sonra bu kadar saat içinde ve
her durumda rezervasyon saati gelmeden tam iadeyle iptal edebilir (son an en
geç rezervasyon saatinden bir dakika öncedir). İki cümle
28 Eki 2026'dan beri yukarıdaki çifttir; alan adları, tipleri ve sayısı
değişmedi (aşağıda "Pencere rezervasyondan sonra sayılır").

**`POST /karaoke/reservations`** gövdesine iki isteğe bağlı alan:

```json
{
  "date": "2026-10-30",
  "startHour": 20,
  "hours": 2,
  "guests": 4,
  "note": "",
  "prepay": true, // bu sürüm ödeme alabiliyor
  "legalConsent": true
} // üç kutunun üçü de işaretli (aşağıda)
```

- `paymentRequired: true` iken `prepay` gönderen sürüm: **201**
  `{ "reservation": {…, "status": "requested", "paymentStatus": "pending", "paymentDueAt": "…" }, "payment": { "provider": "paynkolay", "redirectUrl": "…", "expiresAt": "…" } }`.
  Uygulama `redirectUrl`'i `openAuthSessionAsync` ile açar (dönüş adresi
  `laffogato://karaoke`). Toplam 0 ise (`oroDiscountPct` 100) `payment: null`
  döner ve rezervasyon zaten `paid` + `confirmed`'dır.
- `prepay: true` ile `legalConsent: true` yoksa **400** `invalid_request`,
  `field: "legalConsent"`.
- **426 `app_update_required`**: `paymentRequired: true` iken `prepay`
  göndermeyen (eski) sürüm. Hiçbir şey yazılmaz. Eski sürüm bilinmeyen hatada
  sunucunun mesajını gösterir: "…Devam etmek için uygulamayı güncelle."
  Anahtar kapalıyken eski sürümler eskisi gibi 201 alır (`payment: null`,
  `paymentStatus: "none"`).
- **429 `rate_limited`** + `Retry-After`: aynı üyenin kısa sürede çok sayıda
  ödenmemiş rezervasyonu (`karaoke-hold`, günde 4; ödeme sayacı sıfırlar).
- **503 `payment_unavailable`**: ödeme sayfası açılamadı; rezervasyon hemen
  bırakılır, karttan para çekilmez.
- Onay kutuları (MSY m.5, m.6, m.7; KVKK m.10), her biri ayrı ve **işaretsiz**
  başlar; `legalConsent: true` ancak üçü de işaretliyken gönderilir:
  1. "Ön Bilgilendirme Formu'nu okudum ve onaylıyorum" (bağlantı
     `/legal/karaoke-odasi-rezervasyon`)
  2. "Mesafeli Hizmet Sözleşmesi'ni okudum ve kabul ediyorum" (aynı belge)
  3. "Kişisel verilerimin rezervasyonun yapılması ve yönetilmesi için
     işlenmesine ilişkin Aydınlatma Metni'ni okudum" (`/legal/kvkk-aydinlatma-metni`;
     bu bir bilgilendirmedir, rıza değildir)

  Kutuların üstünde ödeme öncesi bilgi kutusu durur: tarih, başlangıç saati,
  süre, kişi, KDV dahil toplam, "Belirli bir tarihte sunulan eğlence hizmeti
  olduğu için cayma hakkı yoktur (MSY m.15/1-g).", `cancellationRules`'un iki
  cümlesi ve işletme iptalinde tam iade. Düğme: "Rezervasyonu onayla ve {toplam}
  öde". Sunucu onayı zaman, belge, sürüm, IP ve `User-Agent` ile rezervasyon
  satırına yazar.

**Rezervasyon nesnesine eklenen alanlar** (`GET` ve `POST` yanıtlarında):

| Alan               | Değerler                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `paymentStatus`    | `none` (köşkte ödeme; eski kayıtlar) · `pending` (ödeme bekliyor, saat tutuluyor) · `paid` · `refunding` (iade sonucu bekleniyor) · `refunded` · `expired` (ödenmedi, düştü) |
| `paymentDueAt`     | `pending` iken ödeme sayfasının kapandığı an (ISO), yoksa `""`                                                                                                               |
| `cancellableUntil` | Üyenin kendisi iptal edip tam iade alabileceği son an, ISO, bu an ve dakikası dahil (rezervasyonun kendi kuralı: 28 Eki 2026'dan beri yapılan rezervasyonda yapıldığı an + `freeCancelHours` saat, en geç rezervasyon saatinden bir dakika önce; daha eski satırda sakladığı an, o da yoksa başlangıçtan 2 saat önce; aşağıda "İptal ve iade kuralı panelden") |

`status` üç değerini korur: `pending` rezervasyon `requested`'dır (saati tutar,
2 açık rezervasyon sınırına sayılır), `refunded` ve `expired` her zaman
`cancelled`'dır. Ödeme sayfası 30 dakika açıktır; ödenmeyen rezervasyon,
POS'a sorulduktan sonra düşer (POS'a ulaşılamaması "ödenmedi" sayılmaz, 24
saate kadar beklenir).

**`POST /karaoke/reservations/{id}/payment`** (kimlik): üyenin kendi ödenmemiş
rezervasyonu için yeni ödeme sayfası, sipariş yeniden açmanın (§3) eşi.
**200** `{ "reservation", "payment" }`. Başkasının ya da olmayan rezervasyon
**404** `not_found`; ödenmiş, düşmüş ya da rezervasyondan 30 dakikadan eski
**409** `not_payable` (gövdede `reservation`); sık deneme **429**
`rate_limited` (`checkout-reopen`); sayfa açılamadı **503** `payment_unavailable`.
Yeni sayfadan önce POS'a önceki ödeme sorulur (17 Eki 2026, yalnız ekleme): ödenmişse
işlenir ve **409** `not_payable` döner; POS'a sorulamazsa ya da tahsilat rezervasyonun
tutarını tutmuyorsa yine **503** `payment_unavailable` ("Önceki ödemenin durumunu şu an
doğrulayamıyoruz. Birkaç dakika sonra tekrar dene."): sayfa açılmaz, hiçbir şey değişmez.

**`POST /karaoke/reservations/{id}/cancel`** (kimlik): üye kendi rezervasyonunu
iptal eder. Rezervasyonun **kendi ücretsiz iptal penceresinde** olur (28 Eki
2026): pencere rezervasyonun yapıldığı andan itibaren `freeCancelHours` saat
sürer ve en geç rezervasyon saatinden bir dakika önce biter
(`cancellableUntil`; son dakikanın tamamı pencerenin içindedir, başlangıç
dakikası hiçbir zaman değildir). 28 Eki
2026'ya kadar pencere başlangıçtan geriye 2 saatti; o günden önce yapılan
rezervasyon kendi `cancellableUntil`'ini korur. Ödenmişse tutarın tamamı önce
POS'tan karta iade edilir. **200**
`{ "reservation", "refunded": true|false }`. Hatalar (gövdede varsa
`reservation`):

| Durum | `error`           | Anlamı                                                                                                                                      |
| ----- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 404   | `not_found`       | Başkasının ya da olmayan rezervasyon                                                                                                        |
| 409   | `too_late`        | Pencere geçti ya da rezervasyon saati geldi; mesaj rezervasyonun kendi kuralından, varsayılanda "Artık buradan iptal edemezsin. Rezervasyonu yaptığın andan 2 saat geçtikten sonra yapılan iptallerde ve rezervasyona gelinmediğinde ücret iadesi yapılmaz." (28 Eki 2026'dan önce yapılan rezervasyonda sakladığı eski cümle) |
| 409   | `not_cancellable` | Zaten iptal ya da iadesi sürüyor                                                                                                            |
| 409   | `refund_pending`  | İade gönderildi, POS yanıt vermedi; ekip sonuçlandırır, üyeye e-posta gider                                                                 |
| 502   | `refund_failed`   | POS iadeyi reddetti; rezervasyon olduğu gibi duruyor                                                                                        |
| 503   | `payment_unknown` | Ödenmemiş rezervasyonun ödeme durumu POS'a sorulamadı; hiçbir şey değişmedi                                                                 |

**Ödeme dönüşü.** Ödeme sayfası her zaman `/odeme/donus`'a döner; dönüş nereye
gideceğini rezervasyonun kendi `channel`'ından bilir (sorgu dizesinden değil).
Uygulamadan yapılan rezervasyon **`laffogato://karaoke?status=success|failed&ref=krk-00042`**
derin bağlantısına 303 ile yönlenir. `status` yalnız ipucudur: uygulama karar
vermeden önce `GET /karaoke/reservations` ile satırı yeniden okur (POS'a
sorulamayan dönüşte `status` her zaman `failed`'dır). Uygulamanın
`+native-intent.tsx` `PAYMENT_RETURN` düzenine `karaoke` eklenmelidir. Süresi
dolmuş ödeme sayfası da `laffogato://karaoke?status=failed&ref=…` bağlantısı
verir; `/odeme/app-hata?orderId=krk-…` aynısını yapar.

**Web.** Aynı kurallar `/karaoke` formunda da geçerlidir (aynı `bookKaraoke`).
Web ayrıca **üyeliksiz** rezervasyon alır (ad, soyad, cep telefonu, e-posta);
bu rezervasyonlar hiçbir üyenin `GET /karaoke/reservations` listesinde ya da
bildirim kutusunda görünmez, e-postadaki imzalı bağlantıyla (`/rezervasyon?t=…`)
yönetilir. Üye web'de "Karaoke rezervasyonlarım" (`/uye/hesap/karaoke`)
bölümünden aynı iptali yapar. Hesap silinince (`DELETE /me`) ücretsiz iptal
penceresi (`cancellableUntil`, son dakika dahil) içindeki ödenmiş
rezervasyonlar karta iade edilerek iptal edilir; penceresi geçmiş olanlara
iade yapılmaz, rezervasyon kalır ve ekibe haber gider (28 Eki 2026: pencere
rezervasyondan sonra sayılır, aşağıda).
Üyenin Site'den açtığı silme talebi açıksa (`/uye/hesap/sil`) bu süre talebin
anına göre hesaplanır (`hesap-silme` §8; talepten sonra yapılan rezervasyonda
silme anına göre); saati talepten sonra geçen ödenmiş rezervasyon ne iade ne
iptal edilir, ekibe gider. Yanıt ve hata kodları aynı (18 Eki 2026).
Üyeliksiz rezervasyonlar hesap silmeden etkilenmez.

**İptal ve iade kuralı panelden (18 Eki 2026, yalnız ekleme).** Operatör: "para
tutarı iade edilir kısmını da panelden ayarla". Kural iki sayıdır (Ayarlar →
Karaoke, yalnız sahip): ücretsiz iptal süresi `freeCancelHours` (2..72 saat,
varsayılan 2; 28 Eki 2026'dan beri rezervasyonun yapıldığı andan sonraki
saat, aşağıda; o güne kadar 0..72 ve başlangıçtan geriye, 0 = rezervasyon
saati gelene kadar ücretsiz iptal, ilk sürümde "her iptal geç" demekti) ve
geç iptalde iade `lateRefundPercent`
(0..100, varsayılan 0; 21 Eki 2026'ya kadar panel yalnız 0 ya da 100
kaydediyordu, yeniden satılan saatin iadesiyle 1..99 da açıldı; uygulama
kilidi aşağıda). Pencere içindeki iptal, son anın kendisi dahil
ve sayfaların yazdığı dakikanın tamamı (18:00 son an ise 18:00:59'a kadar;
ilk sürümde `now < cancellableUntil`), her zaman tamamını iade
eder; gelmeyene iade yoktur; köşkün kendi iptali her zaman tam iadedir (MSY
m.16/4). Köşkün yalnız aktardığı istek (misafirin telefonla ya da e-postayla
ilettiği iptal, panelde "Misafir iptal istedi") ise rezervasyonun kuralına
istek anına göre bağlıdır: pencere içindeyse tamamı, geç iptal payı varsa
`refundMinor` o paydır, geç iptalde iade yoksa ve istek rezervasyon saatinden
önce geldiyse rezervasyon iade yapılmadan iptal edilir ve saatleri yeniden
satışa açılır (29 Eki 2026, aşağıda; isteğin anı sayılır, ekibin kaydı
sonra olsa da), istek rezervasyon saatinden sonraysa rezervasyon olduğu gibi
durur. Her rezervasyon yapıldığı andaki kuralı saklar (`karaoke_reservations."freeCancelHours"`, `"lateRefundPercent"`,
`"cancelDeadline"`, `"cancellationRules"`; eski satırlarda `NULL` = 2 / 0 ve
o günün varsayılan iki cümlesi) ve her süre, cümle ve iade o kayıttan okunur.

**Pencere rezervasyondan sonra sayılır (28 Eki 2026; alan adları, tipler,
durum ve hata kodları değişmedi).** Operatör: "karaoke için 2 saat içinde
iptal etmezse iade olamaz". `freeCancelHours` artık rezervasyonun yapıldığı
andan sonraki saat sayısıdır ve pencere en geç rezervasyon saatinden bir
dakika önce biter:
`cancellableUntil = min(yapıldığı an + freeCancelHours saat, başlangıçtan 1 dakika önce)`.
Başlangıcına bu süreden az kalmış bir rezervasyon başlangıçtan önceki son
dakikanın sonuna kadar ücretsiz iptal edilir (20:00'deki rezervasyonda son an
19:59): sayfalar ve e-postalar son anı dakikasıyla yazar ve o dakika dahildir,
başlangıç dakikası ise hiçbir zaman pencerede değildir. Yapıldığı an
okunamayan bir satırda son an başlangıçtan 1 dakika öncedir. Panelde 2..72;
0 ve 1 kabul edilmez, kayıtlı bir 0 ya da aralık dışı değer 2 okunur. Alt
sınır 2 saattir, çünkü ön ödemeli rezervasyon yapıldıktan sonra 75 dakikaya
kadar ödenebilir (ödeme sayfası rezervasyondan sonraki 30 dakika içinde
yeniden açılabilir, her sayfa 30 dakika açık kalır, bankanın 3-D Secure
adımına 15 dakika daha tanınır): daha kısa bir pencerede rezervasyon kendi
son anından sonra ödenebilirdi. Uzun süreyi geç iptal payına bağlayan haksız
şart sınırı (%0 iken en çok 24 saat; 24 saatten uzunsa en az %50) kalktı:
rezervasyondan sonra sayılan daha uzun süre tüketici lehinedir; tutarın
tamamının tutulması avukata sorulmuştur (LEGAL-REDLINES §37). 28 Eki
2026'dan önce yapılan rezervasyon sakladığı `cancellableUntil`'i korur
(başlangıçtan `freeCancelHours` saat önce; 18 Eki 2026'dan önceki satırlarda
başlangıçtan 2 saat önce) ve sakladığı eski iki cümleyi yazar (cümlesi
saklanmamış satır o günkü kuralın kendi sayılarıyla yazılmış eski cümlesini).
Panel bir rezervasyonun gününü ya da saatini değiştirince son an rezervasyonun
kendi kuralıyla yeniden hesaplanır: 28 Eki 2026'dan beri yapılanda
`min(yapıldığı an + freeCancelHours saat, yeni başlangıçtan 1 dakika önce)`
(pencere yeni saate göre uzamaz; yapıldığı an okunamayan satırda sakladığı
son an, en geç yeni başlangıçtan 1 dakika önce), daha önce yapılanda (son anı
başlangıçtan `freeCancelHours` saat önce olan) yeni başlangıçtan
`freeCancelHours` saat önce; taşımak üyenin penceresini değiştirmez.
Varsayılan kuralın iki cümlesi yukarıdaki çifttir. İkinci cümle tek başına da
okunur (`too_late` mesajı ve uygulamanın iptal adımı onu birinci cümle
olmadan yazar), bu yüzden "Rezervasyonu yaptığın andan" diye başlar;
`too_late` mesajı "Artık buradan iptal edemezsin. Rezervasyonu yaptığın andan
2 saat geçtikten sonra yapılan iptallerde ve rezervasyona gelinmediğinde
ücret iadesi yapılmaz." Uygulama kodu değişmeden izler: `cancellableUntil`'i
ve `cancellationRules`'u sunucudan okur; yalnız yedek cümle çifti değişir
(aşağıda "Uygulama kilidi").

- `GET /karaoke/availability`: `freeCancelHours` ve `cancellationRules` artık
  **şu an yapılacak** rezervasyonun kuralıdır. Yeni alan `lateRefundPercent`
  (tam sayı). Varsayılan kuralda iki cümle yukarıdakilerle bayt bayt aynıdır.
- `POST /karaoke/reservations`: opsiyonel yeni alan `expectedCancelPolicy`
  `{ "freeCancelHours", "lateRefundPercent" }` (tam sayılar): üyeye gösterilen
  kural, müsaitlik yanıtındaki iki sayı. `expectedTotalMinor` gibi çalışır:
  panel kuralı sayfa açıkken değiştirdiyse **409** `policy_changed` döner,
  gövdede yeni kural bulunur (`{ "error": "policy_changed", "message": "…",
  "freeCancelHours": 2, "lateRefundPercent": 0, "cancellationRules": […] }`);
  rezervasyon yazılmaz, saat tutulmaz. Okunamayan değer **400**
  `invalid_request`. Alan yoksa davranış öncekiyle aynıdır. Web formu
  bastığı kuralı aynı biçimde gönderir.
- Rezervasyon nesnesi: `cancellableUntil` rezervasyonun kendi son tam iade
  anıdır, bu an dahil (28 Eki 2026'dan beri yapılan rezervasyonda yapıldığı
  an + `freeCancelHours` saat, en geç başlangıçtan 1 dakika önce; daha eski
  satırda sakladığı an, 18 Eki 2026 öncesi satırda başlangıçtan 2 saat önce;
  0 saatlik kural artık yok). Yeni alanlar:
  `freeCancelHours`, `lateRefundPercent`, `cancellationRules` (rezervasyon
  anında gösterilen iki cümle) ve `refundMinor` (geç iptalde iade edilecek ya
  da edilmiş pay, kuruş; tamamı iade ediliyorsa `null`). 21 Eki 2026'dan
  beri `refundMinor` geç iptal edilen saat yeniden satılınca o saat için
  iade edilen payı da içerir (alan ve tipi aynı; değer büyüyebilir, bütün
  saatler yeniden satılırsa ödenen tutara eşit olabilir ve yine `null`
  olmaz; `paymentStatus` `refunded`'dan yeniden `refunding`'e dönebilir,
  ekip payı elle iade edince yine `refunded` olur). Her saat bir kez, o
  saati en son geç iptal eden rezervasyona sayılır. 29 Eki 2026'dan beri bir
  satış ancak alıcının kendi ücretsiz iptal penceresi kapanınca sayılır
  (sitenin günlük çalışması; o zamana kadar `refundMinor` değişmez): pencere
  içinde iptal eden alıcı tam iade aldığı için o saat satılmış sayılmaz.
- **Geç misafir isteğiyle satışa açılan rezervasyon (29 Eki 2026; alanlar,
  tipler, durum ve hata kodları değişmedi).** `lateRefundPercent` 0 iken
  misafir pencere geçtikten sonra ama rezervasyon saatinden önce gelemeyeceğini
  köşke bildirirse (panelde "Misafir iptal istedi") rezervasyon iade
  yapılmadan iptal edilir ve saatleri sitede ve uygulamada yeniden satışa
  açılır: `status: "cancelled"`, `paymentStatus: "refunded"`, `refundMinor:
  0`. Hiçbir şey iade edilmedi; ödenen tutarın tamamı geç iptalde kalan
  paydır. Saatlerinden biri başka bir misafire satılınca yukarıdaki yeniden
  satış kuralı işler: `refundMinor` o saatin tutarı kadar büyür,
  `paymentStatus` `refunding` olur ve ekip iade edince yine `refunded`.
  `paymentStatus: "refunded"` tek başına iade yapıldığını söylemez;
  `refundMinor: 0` "iade yapılmadı" demektir. 1.1.0 (4) böyle bir satırı
  `refunded` diye okur: listede "İade edildi" etiketi, ayrıntıda "Ödeme: İade
  edildi" ve "Geç iptal iadesi ₺0,00", sonuç kartında "Geç iptal iaden ₺0,00
  kartına iade edildi." yazar; misafire giden e-posta doğrusunu söyler.
  lafmobil'in sonraki derlemesi bu satırı "iptal, iade yok" diye okur
  (`phaseOf`). Üyenin kendi
  iptali (`POST /karaoke/reservations/{id}/cancel`) değişmedi: pencere
  geçmişse %0'da **409** `too_late`. Gerekçe: LEGAL-REDLINES §37.8.
- `POST /karaoke/reservations/{id}/cancel`: pencere geçtikten sonra
  (`cancellableUntil` ve dakikası geçti) ve başlangıçtan önce,
  `lateRefundPercent` 0 ise eskisi gibi **409**
  `too_late`. 100 ise tamamı POS'tan iade edilir (**200**, `refunded: true`).
  1..99 ise onaylı rezervasyon iptal edilir ve saat boşalır, pay
  `round(paidMinor × P / 100)` olarak borçlanır: **200** `refunded: false`,
  `reservation.status: "cancelled"`, `paymentStatus: "refunding"`,
  `refundMinor` dolu. PayNkolay kısmi iadeyi otomatik yapamadığı için ekip payı
  PayNkolay panelinden iade eder ve "Elle iade edildi" ile kaydeder; o zaman
  `paymentStatus: "refunded"` olur ve üyeye e-posta gider (docs/PAYNKOLAY.md
  §3.2). Ödenmiş ama köşkün hiç onaylamadığı (`status: "requested"`)
  rezervasyonda pay uygulanmaz: tamamı POS'tan iade edilir (**200**,
  `refunded: true`). Başlangıçtan sonra her üye iptali `too_late`'tir. `too_late`
  mesajı rezervasyonun kendi kuralından gelir; varsayılan kuralda aynı cümle.
  Hata kodları ve durum kodları değişmedi.
- **Uygulama kilidi.** Sitedeki `KARAOKE_POLICY_APP_VERSION`
  (`src/lib/mobile/karaoke-time.ts`) `null` kaldıkça panel yalnız 2 saat / %0
  kaydeder ve her rezervasyon 2 / 0 ile yapılır. Uygulama sürümlerinin durumu
  (29 Eki 2026; lafmobil kodundan ve `docs/STORE-RELEASE.md`'den): hiçbir
  mağazada yayında bir sürüm yok. 1.0.0 (2) App Store'da 27 Eki 2026'da
  reddedildi; 1.1.0 (4) (lafmobil `3971a77`) aynı gün yeniden gönderildi,
  "Waiting for Review" ve onaydan sonra kendiliğinden yayınlanacak; Google
  Play hesabı henüz açılmadı. 1.1.0 (lafmobil #18, 19 Eki 2026) rezervasyon
  ekranında, rezervasyon ayrıntısında ve iptal adımında sunucunun
  `cancellationRules`'unu yazar (`cancelRulesOf`), iptalin sonucunu
  `cancellableUntil`'den ve `lateRefundPercent`'ten çıkarır (`cancelOutcome`,
  geç iptal payı dahil) ve rezervasyonda `expectedCancelPolicy` gönderir
  (`policy_changed`'i karşılar). Kendi sabit cümle çifti (lafmobil
  `src/i18n/screens/karaoke.ts` `REFUND_RULE` / `NO_REFUND_RULE`) yalnız
  sunucu cümle göndermezse yedektir; bu sunucu her müsaitlik yanıtında ve her
  rezervasyonda iki cümle gönderir. 1.1.0 (4)'ün yedek çifti eski,
  başlangıçtan geriye sayan çifttir; lafmobil'in bir sonraki derlemesinde
  yukarıdaki yeni çifttir. 1.1.0'dan önceki yapılar (1.0.x) rezervasyon
  ayrıntısında ve iptal adımında kendi sabit, başlangıçtan geriye sayan
  "2 saat" cümlelerini yazar ve rezervasyonun kuralını okumaz; istekleri
  sunucunun ayırabileceği bir sürüm bilgisi taşımaz, onları yalnız
  `minSupportedAppVersion` (§10) durdurur. Kilit, 1.1.0 yayınlanıp bu sabite
  yazılınca ve `minSupportedAppVersion` 1.1.0'a çıkınca açılabilir.
  Pencerenin rezervasyondan sonra sayılması 1.1.0'da uygulama güncellemesi
  istemez ve kilidi değiştirmez (panel yine yalnız 2 / 0 kaydeder).
  **En düşük desteklenen sürüm** (`minSupportedAppVersion`, §10; 27 Eki
  2026'da 1.0.0): 1.1.0'dan eski bir sürüm hiçbir mağazada yayınlanmadığı
  için yayından önce yükseltilecek bir şey yoktur. 1.1.0'ın altında kaldıkça
  bir 1.0.x kurulumu (TestFlight ya da geliştirme derlemesi) karaoke
  ekranlarını açar ve bu kuralla yapılmış bir rezervasyonda eski kuralı
  yazar; bu kurulumlar müşteri değildir. 1.1.0 yayınlanınca en düşük sürümü
  1.1.0'a çıkarmak bu farkı da kapatır (LEGAL-REDLINES §37.7).
- Hesap silinince (`DELETE /me`) yukarıdaki kural rezervasyonun kendi
  kuralıyla uygulanır: pencere içinde tam iade, pencere geçtikten sonra ve
  başlangıçtan önce geç iptal payı (`lateRefundPercent` 0 ise iade yok,
  rezervasyon kalır, ekibe haber gider).
- **Telafi saati (21 Eki 2026, yalnız ekleme; uçlar ve alanlar değişmedi).**
  Köşk, ücretsiz iptal süresi geçtikten sonra kendi sebebiyle (arıza,
  kapanış, başka bir işletme sebebi; mücbir sebep değil) iptal ederse tam
  iadeye ek olarak telafi verir (28 Eki 2026'dan beri pencere rezervasyondan
  sonra sayıldığı için bu, rezervasyondan `freeCancelHours` saat sonra
  yapılan hemen her işletme iptalidir ve bilerek öyle kaldı: misafirin geç
  iptalde kaybettiğinin karşılığıdır; LEGAL-REDLINES §37.8): misafir isterse
  ekip aynı uzunlukta
  ücretsiz bir saat açar. Bu saat üyenin listesinde (`GET
  /karaoke/reservations`) sıradan bir rezervasyon olarak görünür:
  `status: "confirmed"`, `paymentStatus: "none"`, `totalMinor` 0; üye
  onu `POST /karaoke/reservations/{id}/cancel` ile kuralına göre iptal
  edebilir (ödeme yok, iade yok; saat başlamadan iptal edilirse telafi
  misafir için yeniden açılır). 29 Eki 2026'dan beri bu saat panelin
  kuralından bağımsız kendi kuralını taşır (karaoke koşulları §8):
  `freeCancelHours` 2, `lateRefundPercent` 0, `cancellableUntil` başlangıçtan
  2 saat önce; saat başlangıca 4 saatten az kala verildiyse verildiği an + 2
  saat, en geç başlangıçtan 1 dakika önce. `cancellationRules` saatin kendi
  iki cümlesidir: "Bu ücretsiz telafi saatini rezervasyon saatine 2 saatten
  fazla varken bırakabilirsin; telafin o zaman yeniden açılır." /
  "Rezervasyon saatine 2 saatten az kala bırakılan ya da gelinmeyen ücretsiz
  telafi saatinde telafi kullanılmış sayılır." (geç verilen saatte "sana
  ayrıldığı andan itibaren 2 saat içinde, rezervasyon saati gelmeden" /
  "Ayrıldığı andan 2 saat geçtikten sonra ..."). Misafir onu bu süre içinde
  bırakabilir ve telafi geri açılır; sonra üyenin iptali **409** `too_late`
  alır, saat durur ve telafi kullanılmış kalır (köşk iade yetkisiyle
  bırakabilir). Panel saati taşırsa son an ve iki cümle yeni saate göre
  yeniden yazılır. Telafinin son gününden sonraki bir güne ayrılmış saat
  zamanında bırakılırsa yeniden açılan telafi o saatin gününe kadar
  geçerlidir (`makeGoodUntil` o güne uzar). Açık rezervasyon tavanına
  (`too_many_reservations`) sayılmaz. Uygulama `none` için ödeme satırı
  basmaz, 0 tutarı göstermez (lafmobil `karaoke-rezervasyon/[id].tsx`).


## 8. Bildirimler — `GET /notifications` (kimlik)

`{ "items": [ { "id", "kind": "order" | "reward" | "campaign" | "announcement" | "reservation", "title", "body", "at", "orderId": "…" | null } ] }` - sunucu **türetir**: son 30 günün sipariş durum değişiklikleri + aktif duyurular + ödül hazırsa bir kayıt + son 30 günün karaoke kararları ve kilometre taşı hediyeleri (23 Eyl 2026, aşağıda). Okundu durumu **cihazda** tutulur (`laf.notifications.readAt`).

`at` her çağrıda **aynı** anı vermek zorundadır; cihaz okundu/okunmadı kararını bu anı
`readAt` ile karşılaştırarak verir, dolayısıyla `now` yazmak kaydı sonsuza dek okunmamış
bırakır. Sipariş kayıtlarında `at` adımın kendi sütunudur (`paidAt` · `preparingAt` ·
`shippedAt` · `completedAt`), ödülde kartı dolduran damganın anıdır. 30 günlük pencere
**adım başına** uygulanır: 40 gün önce ödenip bugün teslim edilen bir sipariş bugün
kutuya "Teslim edildi" olarak düşer.

> **Uygulama notu (§8).** Sipariş için yalnız güncel durum değil, ulaşılan **her aşama**
> (paid → preparing → shipped → completed) ayrı kayıttır; id `order-<id>-<aşama>`, ödül
> kaydı `reward-ready`. `pending_payment/cancelled/refunded` sessizdir. Aşama zamanı en iyi
> bilinen an (`paidAt`/`shippedAt`/`createdAt`). Duyuru `kind: campaign` → `campaign`,
> diğerleri → `announcement`.

**Telefon bildirimi (22 Eki 2026, yalnız ekleme).** Bu liste değişmedi; ona ek
olarak sunucu artık bazı aşamaları üyenin telefonuna da gönderir (§23). Metin
listedekiyle aynıdır (`src/lib/mobile/order-stage-text.ts` ortak kaynak);
`notificationPrefs.orderUpdates === false` telefon bildirimini kapatır, bu
listeyi kapatmaz.

### Karaoke kararları ve kilometre taşı hediyeleri (23 Eyl 2026, yalnız ekleme)

Kutu iki kaynaktan daha türetilir. Önceden personel bir karaoke saatini
onaylayınca ya da iptal edince üye bunu yalnız e-postadan öğreniyordu, sunucu
bir kilometre taşı hediyesi verdiğinde ise kutuda hiçbir şey görünmüyordu.

| Kaynak | `kind` | `id` | `at` | Başlık |
| --- | --- | --- | --- | --- |
| Onaylanan karaoke rezervasyonu (`karaoke_reservations.status = "confirmed"`; personel ya da, 16 Eki 2026'dan beri, ödemenin kendisi) | `reservation` | `karaoke-<rezervasyon id>-confirmed` | onay anı (`updatedAt`) | "Karaoke saatin ayrıldı" |
| Personelin iptal ettiği karaoke rezervasyonu (`"cancelled"`) | `reservation` | `karaoke-<rezervasyon id>-cancelled` | iptal anı (`updatedAt`) | "Karaoke rezervasyonun iptal edildi" |
| Verilmiş kilometre taşı hediyesi (`customer_milestone_rewards`, karar 175) | `reward` | `milestone-<damga sayısı>` | hediyenin verildiği an (`createdAt`) | "<damga sayısı> kahve oldu!" |

Gövdeler: onay `"26 Eylül 2026 · 20:00 - 22:00, 4 kişi. Girişte krk-00042 kodunu
söylemen yeterli."`, iptal `"… rezervasyonun iptal edildi; oda serbest
bırakıldı."` (onay ve iptal e-postalarının kendi cümleleri), hediye
`"Teşekkürümüz: Filtre Kahve kuponlarına eklendi, 30 gün geçerli."` (30 =
`MILESTONE_TTL_DAYS`, kuponun kendi süresi).

- **`at` sabittir.** `karaoke_reservations."updatedAt"`'i yalnız rezervasyonun
  açılışı ve durum değişikliği yazar, yani onaylanmış ya da iptal edilmiş
  satırda o an kararın anıdır. 30 günlük pencere `at`'e uygulanır.
- Ödenmediği için düşen rezervasyon (`paymentStatus: "expired"`) ve üyeliksiz
  web rezervasyonu kutuya hiç düşmez (16 Eki 2026): ilki kimsenin verdiği bir
  karar değil, yarım bırakılmış bir ödemedir.
- `requested` sessizdir: talebi üye kendisi yaptı. Onaylanıp sonra iptal edilen
  rezervasyon yalnız iptal kaydıyla, **yeni bir `id`** ile görünür; plan
  değiştiği için okunmamış gelir.
- Kuponu basılmamış kilometre taşı satırı (`couponId` boş: sürmekte olan ya da
  hata sonrası geri alınmış bir hak) kutuya düşmez; olmayan bir kupon
  duyurulmaz. Geçmiş zaman bilerek seçildi: kupon harcandıktan sonra da doğru
  kalır.
- İki kaynakta da `orderId` `null`dur; nesnenin altı anahtarı değişmedi.
- **Eski sürümler.** `reservation` yeni bir `kind`dır. Onu tanımayan sürüm
  bilinmeyen türü `announcement` olarak çizer (uygulama `src/data/http.ts`
  `NOTIFICATION_KINDS`): kayıt kaybolmaz, yalnız duyuru simgesiyle görünür.
  Hediye kaydı zaten bilinen `reward` türündedir.
- Pazarlama izni kapalıyken de listelenirler: ikisi de üyenin kendi işlemidir,
  ticari ileti değildir.
- E-postası doğrulanmamış üyede sipariş kayıtları gibi bunlar da listelenmez
  (üçü de yalnız e-postayla eşleşir).
- Bu iki kaynaktan biri okunamazsa kutu o kayıtlar olmadan 200 döner;
  veritabanına hiç ulaşılamazsa sipariş okuması yüzünden **503** aynen kalır.
- Hesap silinince (`DELETE /me`) kilometre taşı satırlarının e-postası da yer
  tutucuya çevrilir: adresi sonra kaydeden kişi önceki üyenin hediyesini
  duymaz.

Site: `deriveReservationNotifications` · `deriveMilestoneNotifications`
(`src/lib/mobile/notifications.ts`), `listReservationDecisions`
(`src/lib/mobile/karaoke.ts`); `tests/mobile-notifications.test.ts` ve
`tests/mobile-notifications-sources.test.ts` tutar.

## 9. `GET /app-content` — mevcut (slaytlar · duyurular · gönderiler). Değişmez.

> **Uygulama notu (§9) — slayt `ctaRoute` sözlüğü.** Bir slaytın hedefi panelde
> yazılır, yani bundle dışından uygulamaya giren tek yol dizesidir; olduğu gibi
> **push edilmez**. Uygulama sabit bir izin listesiyle eşler
> (`src/lib/slide-route.ts`, `SLIDE_ROUTE_KEYS`); listede olmayan bir değer —
> yazım hatası, bu sürümde olmayan bir ekran, daha yeni bir panelden gelen bir
> yol — `null`'a düşer ve slayt eylem çağrısı olmadan çizilir.
>
> Bu sürümün anladığı 11 anahtar (panelin kendi yazımıyla):
> `/menu` · `/magaza` · `/kart` · `/hesabim` · `/oduller` · `/kampanyalar` ·
> `/karaoke` · `/canli-durum` · `/davet` · `/ziyaret` · `/hikaye`.
> (`/kart` → 15 Üyelik Kartı, `/hesabim` → Profil sekmesi; kalanlar aynı adlı ekran.)
> Baştaki/sondaki boşluk ve sondaki `/` bağışlanır; önek eşleşmesi, query dizesi
> ve dış URL yoktur.
>
> **Site tarafı kural:** panelin sunduğu `APP_SLIDE_ROUTES` bu listenin **alt
> kümesi** kalmalıdır. Panele yeni bir yol eklemek uygulamada karşılığı
> olmadan slaytı sessizce eylemsiz bırakır; önce uygulama sürümü çıkar.

## 10. `GET /bootstrap` (herkese açık)

Uygulamanın açılışta okuduğu tek belge. Mevcut alanlar **korunur** (geri uyum);
`venue.*` genişletildi ve `app` eklendi. Kaynak: `settings` satırı (Ayarlar) +
`settings."mobileApp"` jsonb belgesi (**/admin/mobil/ayarlar**, `src/lib/mobile/app-config.ts`).
Önbellek: `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600` —
panelde yapılan değişiklik uygulamaya en geç 5 dakikada ulaşır.

```jsonc
{
  "minSupportedAppVersion": "1.0.0",           // = app.minSupportedAppVersion (eski alan, korunur)
  "venue": {
    "name": "L'Affogato",
    "shortName": "Tuzla · İstanbul",             // config.venue.shortName
    "addressLines": ["Postane Mah. Atatürk Cad. No: 28 İç Kapı No: 1", "34940 Tuzla / İstanbul"],
    "landmark": "Menemenci Cumhur’un yanı",      // config.venue.landmark
    "mapsQuery": "L'Affogato, Atatürk Cad. …",   // config.venue.mapsQuery — "Yol tarifi al" bunu harita uygulamasına verir
    "phone": "+90 536 429 09 19", "email": "…", "lat": 40.8, "lng": 29.3,
    "hours": [ { "label": "Pazartesi", "value": "09:00 - 01:00" }, … ],   // 7 satır, pazartesiden pazara; kapalı gün → "Kapalı"; ardışık aynı saatler GRUPLANMAZ (uygulama gruplar)
    "opensAt": "09:00", "closesAt": "01:00",     // bugünün (Europe/Istanbul) satırı; kapalıysa "" ""
    "yesterdayClosesAt": "01:00",                // 2 Ara 2026, yalnız ekleme: DÜNÜN satırı gece yarısını aşıyorsa o satırın kapanışı ("09:00 - 01:00" → "01:00"); dün kapalıysa ya da aynı gün kapandıysa "". Alan yoksa (eski dağıtım) uygulama dünün satırını haftalık saatlerden kendisi türetir
    "hoursDay": "2026-12-02"                     // 2 Ara 2026, yalnız ekleme: opensAt, closesAt ve yesterdayClosesAt'in (ve branches[]'in) hangi İstanbul gününe göre yazıldığı, "YYYY-MM-DD". Alan yoksa bugünün olduğu varsayılır
  },
  "hoursLabel": "Her gün 09:00 - 01:00",        // eski alan, korunur
  "courierFeeMinor": 5500,                        // eski alan (Ayarlar → Kargo → Kurye ücreti)
  "courierEtaMinutes": [25, 35],                  // = app.ordering.courierEtaMinutes (eski alan, korunur)
  "happyHour": null,                              // panelden açılana kadar null (Mobil Uygulama → Ayarlar → Mutlu saatler); indirim kasada elle uygulanır
  "branches": [ { "id": "tuzla", "name": "Tuzla", … }, { "id": "marina", … } ],   // 1 Ara 2026, yalnız ekleme: müşterinin seçebileceği şubeler (aşağıda); alan yoksa (eski dağıtım) tek şube say
  "app": {                                        // MobileAppConfig'in uygulamaya açık kısmı
    "minSupportedAppVersion": "1.0.0",            // semver; uygulama kendi sürümünü karşılaştırır, küçükse zorunlu güncelleme
    "maintenance": { "enabled": false, "title": "Kısa bir mola", "message": "Uygulama bakımda. Birazdan yine buradayız." },
    "ordering": {
      "cafeEnabled": true,                        // false → "Sepete ekle" kapalı; sunucu 409 ordering_closed
      "deliveryEnabled": true, "pickupEnabled": true,   // false → ilgili teslimat seçeneği gizli; sunucu 400 fulfillment_unavailable
      "tableEnabled": true,                       // 15 Eki 2026, yalnız ekleme: masaya sipariş (QR, §3 ve §22). false → uygulama masa seçeneğini gizler; sunucu 400 fulfillment_unavailable. Alan yoksa true say; cafeEnabled yine ana anahtardır
      "tableCallsEnabled": true,                  // 6 Kas 2026, yalnız ekleme: masadan garson çağırma (§22.1). Yalnız tableEnabled de true iken geçerli; ikisinden biri false → uygulama "Garson çağır"ı gizler, sunucu 409 calls_unavailable. Alan yoksa true say
      "shopEnabled": true,                        // MAĞAZA anahtarı = settings.isShopOpen (/admin/ayarlar). false → kargolu mağaza siparişi kapalı; sunucu 409 shop_closed.
                                                  // Mobil panelin anahtarı DEĞİLDİR: tek gerçeğin ikinci bir kopyası olmasın diye MobileAppConfig'e yazılmaz, yalnız telde görünür.
      "courierEtaMinutes": [25, 35],
      "closedMessage": "Uygulamadan sipariş şu an kapalı. Köşkte görüşürüz."
    },
    "loyalty": { "stampTarget": 6, "rewardTitle": "Ücretsiz içecek", "stampMinOrderMinor": 14000, "stampStepMinor": 32000 },   // kupon değeri/süresi sunucuda kalır; stampMinOrderMinor ve stampStepMinor eklemeli (15 Eki 2026, §3): başlayan her stampStepMinor bir damga
    "reminders": {
      "enabled": true,                            // false → uygulama hatırlatma anahtarını gizler, planlananları iptal eder
      "items": [ { "id": "morning", "hour": 10, "minute": 0, "title": "Günaydın ☕", "body": "Sabah kahven köşkte hazır. Bugün ne içiyoruz?" } ]   // 0..4 öğe; fiyat/indirim/aciliyet dili yok; "hour" 8..21 (panel dışını kaydetmez, uygulama okurken düşürür)
    },
    "campaignCards": { "loyalty": true, "invite": true, "subscription": true },  // Kampanyalar ekranındaki sabit kartlar; "subscription" artık hiçbir kartı çizmez (karar 20)
    "sections": {                                 // 6 Kas 2026, yalnız ekleme: hangi bölüm görünür (/admin/mobil/ayarlar → Uygulama bölümleri). Site 12 anahtarın hepsini her zaman boolean yollar; operatör hiç kaydetmediyse hepsi true. false → uygulama o bölümü gizler. Alan ya da anahtar yoksa (eski dağıtım) true say
      "promoStrip": true,                         // Ana sayfa: kampanya şeridi
      "reorder": true,                            // Ana sayfa: Her zamanki (tekrar sipariş)
      "offers": true,                             // Ana sayfa: Teklifler
      "categories": true,                         // Ana sayfa: Kategoriler
      "newMenu": true,                            // Ana sayfa: Yeni menü
      "liveStatus": true,                         // Ana sayfa: Köşk şu an
      "rewards": true,                            // Ana sayfa: Ödül kartı
      "venue": true,                              // Ana sayfa: Köşkten (hikaye ve ziyaret)
      "karaoke": true,                            // Karaoke: ana sayfa kartı, Profil satırı, rezervasyon ekranları
      "shop": true,                               // Mağaza: Evine götür rafı ve mağaza girişleri
      "coffeeMode": true,                         // Kahve Modu
      "campaigns": true                           // Kampanyalar
    },
    "signIn": { "google": false },                // 8 Kas 2026, yalnız ekleme: e-posta ve parolanın yanındaki giriş kapıları (/admin/mobil/ayarlar → Giriş yöntemleri). Varsayılan false; alan ya da anahtar yoksa (eski dağıtım) false say. true iken site /uye/giris ve /uye/kayit'ta "Google ile devam et"i çizer; uygulama yalnız bu özelliği taşıyan derlemede ve iOS'ta Apple ile giriş de varken
    "fal": { "ai": false },   // 23 Eyl 2026, karar 177 (eklemeli): fA'L'ın yapay zekâ yorumu açık mı - FAL_AI_ENABLED=true VE seçilen sağlayıcının anahtarı (17 Eki 2026'dan beri Anthropic, §20) VE standart sözleşmenin imza ve bildirim kaydı (19 Eki 2026, §20); false iken uygulama yalnız cihazda okur (§20) · 27 Ekim 2026: uygulama karar 330'dan sonra bu uçları (§20) çağırmaz ve app.fal'ı okumaz (App Review 4.3(b)); uçlar v1 gereği yanıt vermeye devam eder, yapay zekâ yolu kapalıdır, POST /fal 503 fal_unavailable döner
    "store": { "appStoreUrl": "", "playStoreUrl": "" }   // /admin/mobil/ayarlar → Mağaza. Zorunlu güncelleme ekranındaki düğme buraya gider; boşken düğme çizilmez. Yalnız listeleme adresleri — imza parmak izleri sitenin işidir, uygulamaya gitmez
  }
}
```

- `branches` (1 Ara 2026, yalnız ekleme): müşterinin seçebileceği şubeler;
  uygulama şubeleri ve `GET /menu?branch=` değerlerini buradan öğrenir.
  **Her zaman en az bir öğe** (Tuzla) taşır; Tuzla ilk ve `isDefault: true`,
  ardından öteki şubeler sitenin sayfa sırasıyla (bugün Marina). Alan yoksa
  (eski dağıtım) uygulama tek şube (Tuzla) say ve `?branch=` göndermesin.

  ```jsonc
  "branches": [
    {
      "id": "tuzla",                  // GET /menu?branch= ve table.branch değeri (§1, §22)
      "name": "Tuzla",                // kısa ad: siparişte ve personelde de böyle ("Tuzla · Masa 4")
      "fullName": "L'Affogato",       // tabelada yazan ad
      "isDefault": true,              // ?branch= söylenmezse sunulan şube (menü Tuzla'nın)
      "addressLines": ["Postane Mah. Atatürk Cad. No: 28 İç Kapı No: 1", "34940 Tuzla / İstanbul"],
      "mapsQuery": "L'Affogato, Atatürk Cad. …",
      "phone": "+90 536 429 09 19",
      "lat": 40.8, "lng": 29.3,       // yakın şube seçimi için; bilinmiyorsa null
      "hours": [ { "label": "Pazartesi", "value": "09:00 - 01:00" }, … ],   // venue.hours ile aynı biçim; bilinmiyorsa []
      "hoursLabel": "Her gün 09:00 - 01:00",   // bilinmiyorsa ""
      "opensAt": "09:00", "closesAt": "01:00", // bugünün (Europe/Istanbul) satırı; kapalıysa ya da bilinmiyorsa "" ""
      "yesterdayClosesAt": "01:00"             // 2 Ara 2026, yalnız ekleme: venue.yesterdayClosesAt ile aynı kural, bu şubenin saatleri için; gece yarısını aşmıyorsa ya da saatler bilinmiyorsa ""
    },
    {
      "id": "marina", "name": "Marina", "fullName": "L'Affogato Marina", "isDefault": false,
      "addressLines": ["Viaport Marina Tuzla, Cami Mah.", "34940 Tuzla / İstanbul"],
      "mapsQuery": "Viaport Marina Tuzla, Tuzla, İstanbul",
      "phone": "",                    // bilinmiyor: boş
      "lat": null, "lng": null,       // bilinmiyor: null (uydurma konum yok)
      "hours": [ { "label": "Pazartesi", "value": "10:00 - 23:00" }, … ],
      "hoursLabel": "10:00 - 23:00",
      "opensAt": "10:00", "closesAt": "23:00",
      "yesterdayClosesAt": ""         // 10:00 - 23:00 gece yarısını aşmaz
      // Panelden hafta girilince (4 Ara 2026) değerler o haftanındır: hoursLabel
      // Tuzla'nınki gibi ("Her gün 10:00 - 23:00" ya da "Pzt Kapalı · Sal-Paz …"),
      // kapalı günde opensAt / closesAt "", gece yarısını aşan dünde yesterdayClosesAt dolu.
    }
  ]
  ```

  - **Hangi şubeler.** Sitenin tanıdığı (`SITE_BRANCHES`, varsayılan
    `tuzla,marina`) **ve** sitenin herkese açık bir kaydı olan şubeler
    (`src/lib/seo/branches.ts`): listedeki her `id` `GET /menu?branch=`'de 400
    vermez. Yalnız panel ve kasayı kullanan bir şube (sitesi ve uygulaması
    yoktur) listelenmez. Tuzla'nın alanları `venue` ile aynı ayarlardan
    gelir (adres, telefon, saatler, koordinat); öteki şubenin alanları sitenin
    `/ziyaret` kartıyla aynı kayıttandır.
  - **Bilinmeyen alan boştur, tahmin edilmez:** `phone` `""`, `lat` / `lng`
    `null`, `addressLines` `[]`, `hours` `[]`. Uygulama olanı basar. Marina'nın
    telefonu ve koordinatı operatörün söylediği gün dolar; alan zaten
    sözleşmede.
  - **Şimdi açık mı, burada yok.** Önbellek 5 dakika (+ 1 saat bayat pencere)
    olduğundan "şu an açık" değeri burada bayatlardı: şube açık / kapalıyı
    uygulama `hours`, `opensAt` ve `closesAt`'tan (İstanbul saatiyle) bulur;
    Tuzla'nın elle "Açık / Kapalı" geçersiz kılması `GET /live-status`'tadır
    (§6). Marina masasına sipariş Marina'nın kendi saatinde alınır (§3).
  - **Siparişte şube.** Bugün şube yalnız **masaya sipariş**te söylenir (§3,
    §22: sipariş masanın şubesindedir). Gel-al, kurye ve kargo siparişi her
    zaman Tuzla'nındır: `branches`'ta Marina'nın görünmesi Marina'dan gel-al
    sipariş verilebileceği anlamına **gelmez**.
  - Önbellek `venue` ile aynıdır; liste veritabanından okunmaz, bir yayınla
    değişir.
- `venue.yesterdayClosesAt` · `venue.hoursDay` (2 Ara 2026, yalnız ekleme):
  gece yarısından sonraki dilimin hangi güne yazıldığı. "09:00 - 01:00" saatinde
  00:30 **dünün** satırına aittir (sunucunun "saatlere göre açık" kuralı da
  böyle okur); uygulama onu bugünün satırına saymamalı. `yesterdayClosesAt`,
  İstanbul takviminde dünün satırı gece yarısını aşıyorsa o satırın kapanışıdır
  ("HH:MM"); dün kapalıysa, aynı gün kapandıysa ve "18:00 - 00:00" ya da
  "18:00 - 24:00" gibi gece yarısından sonra açık dilimi olmayan satırda `""`.
  `hoursDay` ("YYYY-MM-DD", İstanbul), `opensAt`, `closesAt` ve
  `yesterdayClosesAt`'in (`branches[]`'inkiler dahil) hangi gün için yazıldığını
  söyler: belge önbellekte gece yarısından sonra en çok ~65 dakika (5 dk +
  1 saat bayat pencere) eski gelebilir; uygulama kendi İstanbul tarihini
  `hoursDay` ile karşılaştırır, farklıysa bu üç alana güvenmez ve haftalık
  `hours` satırlarından kendisi türetir.
  **"Şu an açık mı" bu alanlarda yoktur**: o `GET /live-status` `isOpen`'dedir
  (§6, 30 sn önbellek; elle Açık / Kapalı da orada). Bu iki alan gün boyu
  sabittir, bu yüzden önbellekli belgede yanlışlanamaz. Eski sunucuda alan
  yoksa uygulama bugünkü türetmeye (haftalık satırlardan dünün satırı) düşer.
  `branches[]` için aynı `yesterdayClosesAt` her şubede vardır (Tuzla'nınki
  `venue`'nünle aynı; Marina'nın varsayılan 10:00 - 23:00'ü gece yarısını aşmadığı için
  `""`, panelden gece yarısını aşan bir gün girilirse dolu);
  `hoursDay` yalnız `venue`'dedir ve belgenin tamamı için geçerlidir.
- `addressLines` **iki satırdır**: sokak, sonra ilçe. Ayarlar'daki adres tek bir
  dizedir ve sokak, çevre tarifi ve ilçeyi birlikte taşır, o yüzden sitenin
  footer'ıyla aynı ayırıcıdan geçer (`addressLines()`): parantez içi düşer,
  virgül ve satır sonlarından bölünür, `/` bölmez. İkinci satır her zaman
  künyeden gelir (`34940 Tuzla / İstanbul`), böylece posta kodu hep vardır ve
  ilçe iki kez yazılmaz. Adres **vergi levhasındaki** adrestir (tasarımdaki
  "29 Ekim Cad." eskidir).
- `app.sections` (6 Kas 2026) yalnız **uygulamada görünürlüğü** yönetir: bir
  bölümü gizlemek sitede hiçbir şeyi kapatmaz. Karaoke rezervasyonunu ve
  mağazayı kapatan anahtarlar ayrıdır (karaoke kendi ayarları, mağaza
  `ordering.shopEnabled`); uygulamada gizli bölümün uçları (§2, §7) yanıt
  vermeye devam eder. Panel değişikliği bootstrap önbelleği yüzünden
  uygulamaya en geç birkaç dakikada ulaşır. Kaydedilen her değişiklik olay
  kaydına `mobile_app_config` / `sections` olarak yazılır.
- `app.signIn` (8 Kas 2026) bir **görünürlük** anahtarıdır, kimlik yöntemi
  değildir: Google ile gelen üyenin her yetkili isteği yine
  `Authorization: Bearer <Supabase access JWT>` taşır (§0) ve sunucu onu
  parolayla gelenle aynı yoldan doğrular (`requireMobileCustomer`). Supabase
  doğrulanmış aynı e-postalı Google kimliğini mevcut kullanıcıya bağlar,
  `customers` satırı e-postayla eşleşir: sipariş, adres ve damga bölünmez.
  Yeni üye hesabı yalnız üyelik onayıyla açılır: uygulama Google'dan dönen
  oturumu kendi istemcisine vermeden önce Supabase kullanıcısının
  metadata'sına `terms_accepted_at` (ve isteğe bağlı `marketing_consent_at`)
  yazar, site aynısını `/uye/google/onay`'da yapar; satır ilk yetkili
  istekte bu anlarla oluşur (§13 "Rıza kaydı"). Kurulum ve sıra: lafmobil
  `docs/GOOGLE-GIRIS.md`; site tarafı `docs/AUTH-BRIDGE.md` §7.
- `app` **karaoke** kurallarını ve `venue`'yü taşımaz: karaoke alanları
  `GET /karaoke/availability` ile (§7), köşk alanları `venue.*` ile gelir.
- Uygulama tarafı: `app` ya da yeni `venue` alanları eksik gelirse (eski
  dağıtım) her alan kendi varsayılanına düşer; `app` hiç yoksa tümü varsayılan.

---

## 11. Veritabanı ekleri (site: `db/migrations/20260902*.sql`)

Ev stili: `text` id, çift tırnaklı camelCase, kuruş integer, ISO text, RLS açık, **`_migrations` insert'i YAZILMAZ**.

```sql
alter table public.orders   add column if not exists channel        text not null default 'web';
alter table public.orders   add column if not exists kind           text not null default 'shop';
alter table public.orders   add column if not exists fulfillment    text not null default 'shipping';
alter table public.orders   add column if not exists "scheduledFor" text not null default '';
alter table public.orders   add column if not exists "deliveryNote" text not null default '';
alter table public.orders   add column if not exists "paidAt"       text not null default '';
alter table public.settings add column if not exists "courierFeeMinor"     integer not null default 5500;
alter table public.settings add column if not exists "karaokeHourlyMinor"  integer not null default 90000;
alter table public.settings add column if not exists "karaokeCapacity"     integer not null default 8;
alter table public.customers add column if not exists "supabaseUserId" text not null default '';
alter table public.customers add column if not exists "inviteCode"     text not null default '';
alter table public.customers add column if not exists "invitedBy"      text not null default '';
alter table public.customers add column if not exists usual           jsonb not null default 'null'::jsonb;
create unique index if not exists customers_invite_code_key on public.customers ("inviteCode") where "inviteCode" <> '';

create table if not exists public.loyalty_stamps ( id text primary key, "customerEmail" text not null, kind text not null, -- earn | redeem
  delta integer not null, source text not null default 'order', -- order | counter | invite | admin
  "orderId" text not null default '', note text not null default '', actor text not null default '', "createdAt" text not null default '' );
create index if not exists loyalty_stamps_email_idx on public.loyalty_stamps (lower("customerEmail"));
create unique index if not exists loyalty_stamps_order_key on public.loyalty_stamps ("orderId") where "orderId" <> '' and kind = 'earn';
alter table public.loyalty_stamps enable row level security;

create table if not exists public.invites ( id text primary key, code text not null, "inviterEmail" text not null, "inviteeEmail" text not null,
  status text not null default 'pending', "createdAt" text not null default '', "rewardedAt" text not null default '' );
create unique index if not exists invites_invitee_key on public.invites (lower("inviteeEmail"));
alter table public.invites enable row level security;

create table if not exists public.venue_status ( id text primary key default 'main', "manualOverride" text not null default 'auto',
  "freeTables" integer not null default 0, "totalTables" integer not null default 20, wifi text not null default 'stable',
  noise text not null default 'medium', power boolean not null default true, note text not null default '', "updatedAt" text not null default '' );
alter table public.venue_status enable row level security;

create table if not exists public.karaoke_reservations ( id text primary key, "customerEmail" text not null, "customerName" text not null default '',
  date text not null, "startHour" integer not null, hours integer not null default 1, guests integer not null default 2,
  status text not null default 'requested', -- requested | confirmed | cancelled
  "priceMinor" integer not null default 0, "discountMinor" integer not null default 0, "totalMinor" integer not null default 0,
  note text not null default '', "createdAt" text not null default '', "updatedAt" text not null default '' );
create index if not exists karaoke_reservations_date_idx on public.karaoke_reservations (date);
alter table public.karaoke_reservations enable row level security;
```

> **Uygulama notu (§11).** Migration `db/migrations/20260902100000_mobile_orders_loyalty_venue.sql`;
> ek olarak `customers."supabaseLinkAttemptedAt"`, `customers_supabase_user_idx` ve
> `karaoke_reservations_email_idx`. `loyalty_stamps.source` değer sözlüğüne `app` eklendi;
> `customer_coupons.source` `invite` değerini alır (sütun serbest metin, DDL değişikliği yok).
> `audit_logs.entity` iki yeni değer: `venue_status`, `karaoke_reservation`.
> 5 Eyl 2026: `db/migrations/20260905120000_mobile_app_config.sql` →
> `settings."mobileApp" jsonb not null default '{}'` (§10; anahtarlar
> `src/lib/mobile/app-config.ts` ile varsayılana tamamlanır) ve `audit_logs.entity`
> değeri `mobile_app_config` (`entityId` = kaydedilen bölüm).

## 12. Uygulama tarafı eşleme (özet)

| Ekran                                      | Uç                                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 03 Ana Sayfa                               | `/app-content` · `/menu` · `/live-status` · `/me` · `/orders` (reorder) · `/shop` (beans) · `/bootstrap` |
| 04–07 Menü→Sepet                           | `/menu` (+customization) · sepet **cihazda** (`laf.cart.v1`)                                             |
| 08 Sepet · 09 Ödeme                        | `/orders/preview` · `/promo/preview` · `/me` (adresler) · `POST /orders` → `expo-web-browser`            |
| 10–11 Sipariş No · Takip                   | `/orders/{id}` (15 sn'de bir yenile, `completed`'da durur)                                               |
| 12–13 Mağaza                               | `/shop`                                                                                                  |
| Sahneler (menü, ürün, mağaza kartları)     | `/menu` · `/shop`: `backdrop` · `photoCutout` · `vessel` (§1); yoksa `hue` → kategori → `house`          |
| 14 Ödüller · 15 Kart · 20 Pasaport         | `/me.loyalty` · `/loyalty/redeem` · `/coupons`                                                           |
| 16 Profil · 24 Bildirimler · 25 Adreslerim | `/me` · `PATCH /me` · `/me/addresses*` · `/notifications`                                                |
| 17 Canlı Durum                             | `/live-status` · `/bootstrap`                                                                            |
| 18 Kampanyalar                             | `/app-content.posts` (kind campaign) + sabit kartlar (`/bootstrap.app.campaignCards`) · `/promo/preview` |
| 19 Davet                                   | `/me.invite` · `Share`                                                                                   |
| 21 Sipariş Geçmişi                         | `/orders`                                                                                                |
| 22 Cüzdan · 23 Hediye Kartı                | Ekranlar yazıldı (lafmobil karar 60), uçlar (§18, §19) henüz yok: uygulama `GET /me/wallet` ve `GET /gift-cards/designs` `enabled: true` döndürmedikçe ikisini de gizler |
| 26 Karaoke                                 | `/karaoke/availability` (kurallar dahil) · `POST /karaoke/reservations`                                  |
| 27 Ziyaret                                 | `/bootstrap.venue` (adres, yer tarifi, harita sorgusu, 7 günlük saat tablosu) — seed yedek               |
| 28 Hikâye                                  | `/story` (§16) — seed yedek                                                                              |
| Masa QR (`/masa/<kod>`, 15 Eki 2026)       | `GET /tables/{code}` (§22; `table.branch`) · `GET /menu?branch=` (§1) · `POST /orders` `fulfillment: "table"` + `tableCode` (§3) · `/bootstrap.app.ordering.tableEnabled` |
| Kök yerleşim (bakım · zorunlu güncelleme)  | `/bootstrap.app.maintenance` · `/bootstrap.app.minSupportedAppVersion` — bootstrap gelmezse kapı açık    |
| Hatırlatmalar (cihaz bildirimi)            | `/bootstrap.app.reminders` — `enabled=false` → anahtar gizli, planlananlar iptal                         |

## 13. Hukuki belgeler — `GET /legal` · `GET /legal/{slug}` (herkese açık)

Uygulama kendi sözleşme kopyasını yazmaz. Sipariş kaydı sitenin sözleşme
revizyonuna rıza kaydeder; iki taraf farklı metin gösterirse o kayıt anlamsız
kalır. Bu yüzden tek kaynak `src/lib/legal/content.ts`'tir ve mobil onu okur.

**`GET /api/mobile/v1/legal`**: 26 belgelik dizin (20 Eki 2026'dan beri İşlem Rehberi dahil).

```json
{
  "updatedAt": "1 Eylül 2026",
  "consentDocs": ["on-bilgilendirme-formu", "mesafeli-satis-sozlesmesi"],
  "docs": [
    {
      "slug": "...",
      "title": "...",
      "shortTitle": "...",
      "category": "Sipariş",
      "summary": "...",
      "updatedAt": "5 Eylül 2026"
    }
  ]
}
```

Üst `updatedAt` ödeme onayının kaydettiği sürümdür (`legalConsent.version`).
Her `docs[]` satırı ve tek belge kendi `updatedAt`'ini de
taşır: metnin son değiştiği gün (`content.ts` `updatedAt`, yoksa
`LEGAL_UPDATED`; panelden yayımlanmış bir geçersiz kılma varsa onun yürürlük
tarihi), bu yüzden üst etiketten sonra olabilir. Ödeme belgeleri
(`consentDocs`) kodda üst etiketle aynı tarihtedir, yani kodlu metin
gösterilirken sürüm `LEGAL_UPDATED`'dır. Panelden bir ödeme belgesine
geçersiz kılma yayımlanırsa (23 Eyl 2026, API-13) sürüm, `LEGAL_UPDATED` ile
o geçersiz kılmanın yürürlük tarihinden **hangisi daha yeniyse** odur;
yürürlük tarihi boşsa ya da "5 Eylül 2026" biçiminde değilse geçersiz
kılmanın kaydedildiği İstanbul günü sayılır. Web ve uygulama siparişi aynı
değeri yazar (`checkoutConsentVersion()` → `consentVersionFrom`, `src/lib/legal/`),
bu dizin de aynısını döner. Alan ve tipi değişmedi; yalnız değer, müşterinin
gerçekten gördüğü metnin tarihini izler.

**`GET /api/mobile/v1/legal/{slug}`** — tek belgenin tam metni; bilinmeyen slug
`404 not_found`. İkisi de `force-dynamic` ve `public, s-maxage=300,
stale-while-revalidate=3600` ile yayınlanır (bootstrap ile aynı pencere);
kimlik istemez.

### Panel geçersiz kılması (`/admin/hukuk`)

Sitede `/hukuk/<slug>` ne gösteriyorsa uygulama da onu gösterir: panelden
**yayınlanmış ve gövdesi dolu** bir geçersiz kılma varsa `title`, `summary`,
`updatedAt` (= panel "yürürlük tarihi", boşsa belgenin kodlu tarihi) ve
`sections` oradan gelir; dizin de aynı başlık/özet/tarihi yansıtır
(`consentDocs` değişmez; üst `updatedAt` yalnız geçersiz kılma bir ödeme
belgesindeyse ve daha yeni tarihliyse ilerler, yukarıya bak). Taslak ya da
boş geçersiz kılma sayılmaz; slug kümesi her zaman kodlu kayıttır (panel yeni
belge üretmez).
Gövde Markdown'dır ve `src/lib/mobile/legal-markdown.ts` bölümlere çevirir:
`## ` / `### ` → `heading`, `- ` / `* ` → `bullets`, `1. ` / `1) ` →
`ordered`, diğer satırlar → `paragraphs` (ardışık satırlar birleşir, boş satır
paragrafı kapatır), `**kalın**` işaretleri düşer, ilk başlıktan önceki metin
`shortTitle` başlığı altında toplanır; `references` düşer. Veritabanına
ulaşılamazsa iki uç da kodlu belgeye döner — 5xx vermez.

### Çevrimdışı taban

`npm run legal:export` (site deposu) `scripts/legal-export.mjs`'yi çalıştırıp
`laffogato-mobil/src/data/legal.seed.json` üretir: 26 belgelik dizin + **14
belgenin tam metni** (`BUNDLED_SLUGS`). Paketlenen 14, uygulamanın içeriden
bağlandığı belgelerdir — ağ yokken de açılabilmeleri gerekir:

| Nerede bağlanır        | Belge                                                  |
| ---------------------- | ------------------------------------------------------ |
| Kayıt onay kutusu      | `uyelik-sozlesmesi` · `kvkk-aydinlatma-metni`          |
| Kayıt, ileti onayı     | `ticari-elektronik-ileti`                              |
| Ödeme onay satırı      | `on-bilgilendirme-formu` · `mesafeli-satis-sozlesmesi` |
| Ödeme, cayma bildirimi | `iade-ve-cayma`                                        |
| Ürün detayı, alerjen   | `gida-guvenligi-ve-alerjen`                            |

Sözleşme metni sitede değiştiğinde `npm run legal:export` yeniden çalıştırılır
ve mobil depoya ayrı bir commit olarak girer. Seed dosyası **elle
düzenlenmez**.

### Rıza kaydı (kayıt akışı)

Uygulama hesabı oluştururken onay kutusunun işaretlendiği anı Supabase
kullanıcı meta verisine yazar: `terms_accepted_at`, `marketing_consent_at`
(ISO-8601, işaretlenmediyse boş). `planCustomerLink` bu iki alanı
`customers.termsAcceptedAt` / `marketingConsentAt` sütunlarına kopyalar.
**Meta veri yoksa sütun boş kalır** — sunucu artık "hesap açıldığına göre
sözleşme kabul edilmiştir" varsayımını yapmaz. Ticari ileti onayı ayrıdır ve
`notificationPrefs.marketing` anahtarını da o belirler.

**Google ile ilk giriş (8 Kas 2026, yalnız ekleme).** Google ile gelen yeni
üyede kayıt formu yoktur; aynı iki alanı onay adımı yazar. Uygulama, `email`
kimliği olmayan ve `terms_accepted_at` taşımayan bir Google kullanıcısını
kendi onay panelinde durdurur, onay verilince `updateUser({ data })` ile iki
anı yazar ve oturumu ancak ondan sonra kendi istemcisine verir; böylece ilk
yetkili istek satırı onayla oluşturur. Site aynı anahtarları
`/uye/google/onay`'da yazar ve satırı hemen açar (rıza geçmişinde kaynak
`site-google-signup`, isteğin IP'siyle). Var olan bir üyenin Google girişi
onay sormaz.

## 14. `POST /me/favorites` (kimlik) — favori aç/kapat

Sitede `/uye/hesap/favorilerim` sayfası ve `customers.wishlist` sütunu vardı;
mobil sözleşme bunu hiç taşımıyordu. Sonuç: laffogato.net'te kalbe bastığın
ürün uygulamada görünmüyordu, uygulamadaki "Favorilerim" ise yalnızca
"yakında" diyordu — tek üye, iki cevap.

**`GET /me`** artık `customer.wishlist: string[]` içeriyor (ürün id'leri).

**`POST /api/mobile/v1/me/favorites`**

```json
{ "productId": "prd-0001" }
```

Yanıt: `{ "productId": "prd-0001", "isFavorite": true }`.
`Cache-Control: private, no-store`. Bilinmeyen üye → `404 not_found`.

**Neden toggle, neden liste yazımı değil:** site aynı listeyi aynı yardımcıdan
(`toggleWishlist`) düzenliyor. İki yüzey aynı anda dokunduğunda her biri tek
kalemi değiştirir; liste yazımı olsaydı biri diğerinin listesini ezerdi.
Yanıt hangi yöne gittiğini söylüyor, böylece uygulama varsaymak yerine
doğruluyor (iyimser güncelleme yanlış çıkarsa önbellek düzeltiliyor).

## 15. Kayıtlı kart — kart **bizde durmaz**; v1'de hiçbir yerde durmaz

Operatör talimatı (3 Eyl): _"Kart bizim sistemde kaydedilmesin, ödeme
sağlayıcıda kaydedilecek."_ Uygulama da site de tam olarak böyle çalışır.

**Kartın gitmediği yerler:** uygulama paketi, uygulamanın belleği, Neon
veritabanı, loglar, dosyalar. 15 Eki 2026'dan beri (operatör kararı) kart
numarası (PAN), son kullanma tarihi ve CVV **sitenin kendi ödeme sayfasında**
girilir - `redirectUrl`'nin açtığı sayfa - ve müşteri oradan doğrudan
bankanın 3D ekranına gider. Kart sunucudan yalnızca ödeme sağlayıcısına
iletilmek için, o tek isteğin içinde geçer; hiçbir yere yazılmaz (web
`docs/PAYNKOLAY.md` §15, kural 28). Uygulama o sayfayı `expo-web-browser` ile
açar; kart uygulamanın kodundan hiç geçmez ve **sözleşme değişmedi**: aynı
`redirectUrl`, aynı dönüş. Sağlayıcının adı burada bilerek geçmiyor: hangi
PSP'nin kullanıldığı sunucu ayarıdır (`PAYMENT_PROVIDER`) ve bir kez zaten
değişti.

**Kayıtlı kart (15 Eki 2026):** ödeme sayfası üyenin sağlayıcıda saklı
kartlarını listeler, "bu kartı kaydet" kutusu sunar (işaretsiz) ve kart
silmeye izin verir. Kart sağlayıcıda durur; sunucu yalnız rastgele bir üye
anahtarı tutar (web `docs/PAYNKOLAY.md` §16). Uygulamada değişen bir şey
yok: kart seçimi de silme de aynı `redirectUrl` sayfasında olur. Aşağıdaki
"v1'de kart saklama KAPALI" paragrafı tarihçedir.

**v1'de kart saklama KAPALI.** Üretimdeki sağlayıcıda (PayNkolay) kart saklama
kapsam dışı bırakıldı: alan adının üç ayrı yazımı dokümante edilmiş ve saklanan
kartın anahtarının yanıtta hangi alanla döndüğü hiçbir sayfada yazmıyor (web
`docs/PAYNKOLAY.md` §9.1). Bu yüzden ödeme formuna `customerKey` **boş dize**
gider ve `confirmReturn` `cardUserKey` **döndürmez** — yani üye her siparişte
kart bilgisini yeniden girer. Uygulama metinleri bunu böyle söylüyor
(`checkout.cardHint`, `addresses.cardNotStored`); "sonraki siparişte kartın
hazır gelir" cümlesi tutulamayacağı için kaldırıldı.

**Mekanizma duruyor, beslenmiyor.** `customers."cardUserKey"` sütunu ve onu
yazan/okuyan yol yerinde: sağlayıcı bir gün anahtar döndürdüğünde tablo
aşağıdaki gibi işler, o güne kadar hiçbir satırda anahtar oluşmaz.

| Adım                     | Ne olur                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Ödeme açılır             | Elimizde anahtar varsa sağlayıcıya gönderilir; form üyenin daha önce kaydettiği kartları listeler.                  |
| Üye "kartımı kaydet" der | Kartı sağlayıcı saklar. Biz görmeyiz.                                                                               |
| Ödeme döner              | `confirmReturn` yanıtında `cardUserKey` gelir; `rememberCardUserKey` onu satıra yazar.                              |
| Üye kutuyu işaretlemez   | Yanıtta anahtar gelmez. **Boş anahtar, kayıtlı anahtarı asla silmez** — yoksa üye eski kartlarını kaybederdi.       |
| Hesap silinir            | `cardUserKey` boşaltılır (`deleteMe`). Adres yeniden kayda açıldığında sonraki kişi öncekinin kartlarını devralmaz. |

**`/me` bu anahtarı taşımaz** ve `PublicCustomer` tipinde yer almaz — sunucunun
ihtiyacı olan bir değer istemciye verilmez. `tests/saved-cards.test.ts` bunların
hepsini sabitler: `/me` çıktısında anahtar yok, tipte yok, silmede boşalıyor,
şemada kart alanı (`cardNumber`, `cvv`, `cvc`, `expiryMonth`) yok.

Anahtar oluştuğu gün hem uygulamada hem sitede aynısı kullanılır: tek üye, tek
kart seti.

## 16. `GET /story` — hikâye (herkese açık)

Uygulamanın Hikâye ekranı kurucu satırını, zaman çizelgesini ve basın
alıntılarını kendi içinde taşıyordu; üçü de sitede düzenleniyor (Site
Metinleri · /admin/hikaye · /admin/basin), bir yıl değişince iki yüzey ayrıştı.
Tek kaynak site; uygulama paketlenmiş kopyayı yalnız çevrimdışı yedek olarak
tutar (API-first, seed yedek).

```jsonc
{
  "founder": { "name": "Eda Mancuso", "role": "Founder & Roaster", "bio": "…" },
  "milestones": [{ "year": "1897", "title": "Bologna · 1897", "body": "…" }],
  "press": [{ "name": "Monocle", "quote": "…" }],
}
```

| Alan         | Kaynak                                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `founder`    | `site_content` → `story.founder.name` · `story.founder.role` · `story.founder.bio` (Site Metinleri, grup **Hikaye**); yoksa `content-fields.ts` varsayılanı = `STORY.founder` |
| `milestones` | `listActiveStoryEvents()` — yalnız aktif satırlar, `sortOrder` sırasıyla; `id/isActive/sortOrder/createdAt/updatedAt` **yayılmaz**                                            |
| `press`      | `listActivePress()` — aynı kural                                                                                                                                              |

Runtime `nodejs` · `force-dynamic` · `maxDuration 15`. Kimlik istemez.
Cache: `public, s-maxage=300, stale-while-revalidate=3600` — panel değişikliği
en geç 5 dakikada ulaşır. Site: `src/lib/mobile/story.ts` (`buildStory` saf eşleyici,
`getStory` yükleyici), `src/app/api/mobile/v1/story/route.ts`, `tests/mobile-story.test.ts`.

> **Uygulama notu (§16).** Metinler kırpılmış (`trim`) döner; boş alan `""`, boş liste
> `[]` (asla `null`). Veritabanı ulaşılamazsa zaman çizelgesi ve basın seed'e, kurucu
> metinleri varsayılana düşer (`publicRead` / `getSiteContent` davranışı); yalnız
> beklenmedik bir bağlantı hatası **503** `unavailable` olur. Boş `milestones` gelirse
> uygulama paketlenmiş zaman çizelgesini gösterir.

## 17. `POST /me/counter-token` — kasada okutulan QR (kimlik)

Üye QR'ı **gösterir**, kasiyer okutur. Tersi (kafede asılı sabit bir QR'ı üye
okutur) kasadan geçmeden damga kazanmaya açıktır: duvardaki kodun fotoğrafı
evden okutulur. Üye kimliğinden türetilen sabit bir barkod da aynı sebeple
yok — bir kez fotoğraflandığında süresiz damga üretir. Bu uç, **dönerli,
kısa ömürlü ve tek kullanımlık** bir değer üretir.

`GET` yoktur: jeton üretmek satır yazar, önceki kodları düşürür ve üyenin hız
bütçesinden düşer; hiçbiri tarayıcının ya da bir vekilin kendiliğinden
tekrarlayabileceği bir metodun arkasında durmamalı.

```jsonc
// 201 · Cache-Control: private, no-store
{
  "code": "K7P42M9X", // 8 karakter; kamera çalışmazsa kasiyer yazar
  "token": "…", // QR'ın içeriği; ham hâli YALNIZ burada döner
  "expiresAt": "2026-09-05T18:12:30.000Z",
  "ttlSeconds": 120,
  "qrSvg": "<svg …/>", // sunucu çizer (qrcode); uygulama yeni bağımlılık almaz
  "qrModules": 25, // kodun kenarındaki modül sayısı (sessiz alan hariç)
  "qrQuietZone": 4, // her kenardaki boş modül sayısı
}
```

| Kural          | Değer                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| TTL            | **120 sn**                                                                                               |
| Aynı anda      | Üye başına en fazla **3 açık jeton**; yenisi istenince eskilerin ömrü o an biter                         |
| Saklama        | Ham jeton **saklanmaz**; `counter_tokens."tokenHash"` = `sha256(token)`                                  |
| Jeton alfabesi | `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (Crockford base32), **26 karakter** = 128 bit                         |
| Kod alfabesi   | `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (31 simge; O/0, I/1/L yok), 8 karakter, yalnız açık jetonlar arasında benzersiz. 13 Eki 2026'ya kadar dizide yanlışlıkla `L` vardı; o tarihten önce verilmiş kodlar zaten 120 sn'de biter |
| QR             | Sürüm 2, **25×25 modül**, hata düzeltme **Q** (%25), sessiz alan **4 modül**                             |
| Hız sınırı     | Üye başına **dakikada 10 jeton** → **429** `rate_limited` + `Retry-After`                                |
| Doğrulama      | E-posta doğrulanmamışsa **403** `email_unverified` (sipariş kuralıyla aynı)                              |
| Temizlik       | `expiresAt` bir günü geçmiş satırlar kasa akışında fırsatçı olarak silinir — ayrı bir cron yok           |

### Jeton neden base64url değil

QR kodlayıcı, kendisine verilen karakterlere bakarak kip seçer. Base64url
büyük ve küçük harfi karıştırdığı için yük yalnız **byte kipine** girebiliyordu:
karakter başına 8 bit, 43 karakter, hata düzeltme M ile **33×33** modül.

QR'ın *alphanumeric* kipi `0-9 A-Z` ile dokuz simgeyi kapsar ve iki karakteri
11 bite sığdırır. Entropiyi o alfabede harcamak taramaya aynı anda iki şey
kazandırır — ölçüm `qrcode` kütüphanesinin kendisinden, tahmin değil:

| Yük                 | Hata düzeltme | Sürüm | Modül     | Kurtarılabilir |
| ------------------- | ------------- | ----- | --------- | -------------- |
| 43 karakter base64url | M           | 4     | **33×33** | %15            |
| 26 karakter base32    | Q           | 2     | **25×25** | %25            |

Aynı boyutta çizilen karede daha az modül, fiziksel olarak **daha büyük**
modül demektir; kameranın en çok önemsediği şey budur. Boşalan kapasite de
doğrudan hata düzeltmeye gider — telefon ekranındaki parlama ve parmak izini
kaldıran şey odur. 32 yerine 16 bayt: bu, üye başına hız sınırının arkasında
120 saniye yaşayan tek kullanımlık bir değer, yani 128 bit kendi ömrü içinde
tahmin edilebilecek her şeyin çok ötesinde.

Jetonun **şeklini kimse okumaz** — uygulama SVG'yi çizer, kasa çözdüğü diziyi
olduğu gibi gönderir, sunucu `sha256` karşılaştırır. Bu yüzden eski sürümün
ürettiği jetonlar kendi süreleri dolana kadar çalışmaya devam eder.

`qrModules` ve `qrQuietZone` **eklemedir**: eski bir yapı ikisini de yok sayar
ve SVG'yi seçtiği boyutta çizmeye devam eder. Yeni yapı, çizim boyutunu
`(qrModules + 2 × qrQuietZone)` katına yuvarlayarak modül kenarlarının
kesirli piksele düşmesini ve bulanıklaşmasını önler.

Hatalar: **401** `unauthorized` · **403** `email_unverified` · **429**
`rate_limited` · **503** `unavailable`.

### Kasa tarafı (panel, `/admin/kasa`)

Okutma bir API ucu değil, `redeemCounterTokenAction` sunucu eylemidir
(`requireRole("till")` hem sayfada hem eylemde). İki yol - kamera · kod -
aynı eylemde birleşir ve `stamps` (1-5) kadar `loyalty_stamps` satırı yazar
(`source: "counter"`, not `Kasa · QR` / `Kasa · kod`).

**E-postayla damga yok (21 Ekim 2026, ASK-LOYALTY).** Kasada damga yalnız
üyenin uygulamasının gösterdiği kasa koduyla (QR ya da 8 karakter) verilir;
`kind: "email"` eylemde de `redeemCounterToken`'da da reddedilir
(`email_refused`), hiçbir şey okunmaz ve yazılmaz. `Kasa · e-posta` notu ve
`invalid_email` sonucu yalnız bu tarihten önceki satırlarda ve isteklerde
görünür. Kasanın kaçırdığı bir damgayı, üyenin talebi üzerine panelin üye
sayfasında sahip ya da yönetici gerekçesiyle ekler; not `Düzeltme · ` ile
başlar.

| Sonuç            | Türkçe karşılık                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| `expired`        | "Bu kodun süresi doldu. Üyeden yeni QR göstermesini iste."                                                        |
| `already_used`   | "Bu kod kullanıldı. Aynı QR ikinci kez damga vermez."                                                             |
| `not_found`      | "Kod bulunamadı. Kodu kontrol et ya da üyeden yeni QR göstermesini iste."                                         |
| `email_refused`  | "E-postayla damga verilmiyor. Üyeden uygulamadaki kasa kodunu (QR ya da 8 karakterlik kod) göstermesini iste." |
| `invalid_email`  | Yalnız 21 Ekim 2026'dan önceki isteklerde: "Geçerli bir üye e-postası gir."                                       |
| `invalid_stamps` | "Damga sayısı 1 ile 5 arasında olmalı."                                                                           |

Kamera her tarayıcıda çalışır. Tercih sırası `BarcodeDetector` (Chrome/Edge,
donanım hızlandırmalı) → **jsQR** (saf JavaScript, yalnız ilki yoksa dinamik
olarak yüklenir). İkincisi olmadan Safari — yani bir iPad kasa — "bu cihaz QR
okumayı desteklemiyor" diyor ve kasiyeri her üye için 8 karakter yazmaya
bırakıyordu. Kod çözme, nişangâhın gösterdiği **merkez kareye** (kısa kenarın
%78'i) kırpılıp 480 px'e indirilerek yapılır; kare, `requestVideoFrameCallback`
varsa kameranın ürettiği her karede okunur.

Aynı QR saniyede onlarca kare boyunca lensin önünde durur, bu yüzden okuma
kapısı üç durumu ayırır: **bekleme** (aynı değer 2,5 sn boyunca yeniden
gönderilmez), **harcandı** (sunucu jetonu tükettiyse o değer bir daha asla
gönderilmez — tek kullanımlık bir kodu tekrar göndermek başarılı bir okumaya
"bu kod kullanıldı" yanıtı verdirirdi) ve **başarısız** (ağ hatası; değer
hemen yeniden okunabilir).

Tek kullanım koşullu UPDATE ile sağlanır (`where "usedAt" = ''`): aynı QR'ı
aynı saniyede okutan iki kasa da ayrı bir okuma kontrolünden geçer, ama
yalnız biri satırı günceller — 0 satır dönen `already_used` olur ve damga
yazılmaz. Kasiyer üyenin e-postasının tamamını **görmez** (`e***@ornek.com`).

> **Uygulama notu (§17).** `token` yalnız yanıt gövdesinde bulunur, uygulama
> onu saklamaz; süre dolmadan ~10 sn önce yeni jeton istenir. 429 gelirse
> `Retry-After` kadar beklenir, elde eski bir QR varsa **gösterilmez** — süresi
> dolmuş bir kod kasada "süresi doldu" der ve kuyruğu yavaşlatır.

---

## 18. Cüzdan — `GET /me/wallet` · `POST /me/wallet/topup` · `PATCH /me/wallet/auto-reload` (kimlik)

> **Karar 60 (9 Eyl 2026, operatör):** karar 20/30/38'in "cüzdan yapılmaz" kısıtı
> **kaldırıldı** — operatör ekranların tam yazılmasını, uçların site tarafında
> kendisince eklenmesini istedi. Ekran, uç gelene kadar `wallet.enabled=false`
> ile **hiç görünmez**; yarım özellik çizilmez (sunucusu olmayan teklif
> kullanıcıya gösterilmez). Uç indiğinde bayrak açılır, ekran kendiliğinden gelir.
>
> **Site tarafına iki not.** (1) Uç **henüz yokken 404** dönmesi beklenen
> durumdur ve uygulama bunu hata saymaz: `fetchWallet` 404'ü "bu kurulumda
> cüzdan yok" diye okur, uygulama tam olarak özellik hiç yokmuş gibi davranır
> (profilde satır yok, rota yok). 401/500/çevrimdışı ise **gerçek hatadır** ve
> hata durumu çizilir — cüzdanı olan bir üyeye sessizce sıfır bakiye
> gösterilmez. (2) `enabled: false` dönen bir uç ile hiç olmayan uç aynı
> anlama gelir, dolayısıyla kademeli açılış için bayrak tek başına yeterlidir.

`GET /me/wallet` → `Cache-Control: private, no-store`

```jsonc
{
  "enabled": true,                    // false ⇒ uygulama cüzdanı hiç çizmez
  "balanceMinor": 124000,             // kuruş; asla dize
  "currency": "TRY",
  "topUpOptions": [                   // tutar ve bonus SUNUCUDAN gelir, istemci hesaplamaz
    { "amountMinor": 25000,  "bonusMinor": 0 },
    { "amountMinor": 50000,  "bonusMinor": 2500 },
    { "amountMinor": 100000, "bonusMinor": 7500 }
  ],
  "minTopUpMinor": 10000,
  "maxBalanceMinor": 500000,          // tedbiri tavan; aşan yükleme 409
  "autoReload": { "enabled": false, "thresholdMinor": 10000, "amountMinor": 50000 },
  "transactions": [                   // en yeni önce, en fazla 50
    { "id": "wtx_…", "kind": "spend", "amountMinor": -89000, "title": "Sipariş #0284",
      "orderId": "ord_…", "createdAt": "2026-09-09T14:52:00Z" },
    { "id": "wtx_…", "kind": "topup", "amountMinor": 52500, "bonusMinor": 2500,
      "title": "Bakiye yükleme", "createdAt": "2026-08-28T09:10:00Z" }
  ]
}
```

`kind`: `topup` · `spend` · `refund` · `bonus` · `expiry` · `adjust` (panel düzeltmesi).

`POST /me/wallet/topup { "amountMinor": 50000 }` → **201**
`{ "payment": { "provider": "paynkolay", "redirectUrl": "…", "reference": "…" } }`

Bakiye **webhook onayından sonra** artar; istemci dönüşte `GET /me/wallet` ile tazeler.
İstemci bonus göndermez ve bakiye yazmaz — ikisi de sunucuda hesaplanır (§0 "fiyat
istemciden alınmaz" kuralının cüzdandaki karşılığı).

`PATCH /me/wallet/auto-reload { "enabled": true, "thresholdMinor": 10000, "amountMinor": 50000 }`
→ `{ "autoReload": { … } }`. Otomatik yükleme kayıtlı kart ister; kart yoksa **409**
`no_saved_card` (§15: kart bizde durmaz — otomatik yükleme ancak sağlayıcı jetonu varsa açılır).

Ödemede cüzdan kullanımı `POST /orders` gövdesine `"payWithWallet": true` ile girer; bakiye
yetmezse **409** `insufficient_balance` ve sipariş **oluşmaz** (kısmi çekim yok).

> **Sunucu (14 Eki 2026, yalnız ekleme).** `payWithWallet` yazıldı. Bakiye
> `wallet_transactions` defterindeki satırların toplamıdır (saklanan bir sayı yok);
> sipariş satırı ve harcama satırı tek SQL işleminde, üye başına kilit altında yazılır
> (`wallet_place_order`), dolayısıyla birlikte bakiyeyi aşan iki eşzamanlı siparişten
> yalnız biri geçer. Başarılı cüzdan siparişi kart ödemesiyle aynı yoldan `paid` olur
> (damga, davet, "ödemen alındı" e-postası) ve yanıt `payment: null` taşır. Cüzdan
> sunucuda `WALLET_ENABLED=true` olmadıkça kapalıdır; kapalıyken `payWithWallet: true`
> **409** `insufficient_balance` döner ve sipariş yazılmaz. Cüzdanla ödenmiş siparişin
> iadesi karta değil **cüzdana** döner (`kind: "refund"`). `GET /me/wallet`, yükleme ve
> otomatik yükleme uçları henüz yok (404, yukarıdaki not).
>
> **`expectedTotalMinor` (opsiyonel, 14 Eki 2026, yalnız ekleme).** Üyenin gördüğü ve
> onayladığı toplam, kuruş tamsayı. **Yalnız `payWithWallet: true` ile birlikte**
> dikkate alınır: kartla ödemede uygulama ödeme sayfası açılmadan önce "Tutar değişti"
> kartını gösterebilir, cüzdan ise anında çeker. Sunucunun hesapladığı toplam (veritabanı
> fiyatları, düşen kupon dahil) bu değerden farklıysa **409** `total_changed` döner, gövdede
> yeni toplam `totalMinor` bulunur (`{ "error": "total_changed", "message": "…",
> "totalMinor": 12500 }`); sipariş yazılmaz, bakiyeden hiçbir şey düşmez, alınan kupon geri
> verilir. Alan yoksa davranış öncekiyle aynıdır. `/orders/preview` alanı kabul eder ve
> yok sayar.

Hatalar: **400** `invalid_amount` (seçenek listesinde yok / min altında) · **409** `balance_cap` ·
**409** `insufficient_balance` · **409** `no_saved_card` · **429** `too_many_topups` ·
**503** `unavailable` · **409** `total_changed` (yalnız `POST /orders` + `payWithWallet` +
`expectedTotalMinor`; gövdede `totalMinor`).

> **Sadakat notu.** Tasarımın "cüzdanla ödeyene +%5 puan" satırı **yazılmadı**: bu uygulamada
> sadakat damgadır, puan yoktur (karar 37) ve ödenmiş kafe siparişi zaten damga verir (140₺'den itibaren başlayan her 320₺ için 1, §3).
> Cüzdanla ödemeye ek bir damga verilecekse bunu **sunucu** kararlaştırır ve
> `bootstrap.app.loyalty` üzerinden bildirir; uygulama kendi başına bir kural uydurmaz.

> **Mağaza kuralı (Apple).** Bakiye **fiziksel** mal ve hizmet içindir (kafe siparişi, mağaza).
> App Store Guideline 3.1.3(e) uygulama dışında tüketilen mal/hizmet için kendi ödeme akışına
> açıkça izin verir — Starbucks modeli budur. Bakiye dijital içerik satın almakta
> **kullanılamaz**; kullanılırsa 3.1.1 (uygulama içi satın alma zorunluluğu) kapsamına girer.
> Bakiye TL'dir: iade koşulu Üyelik Sözleşmesi'ne bağlanmalı ve `maxBalanceMinor` üst sınırı
> korunmalıdır.

---

## 19. Hediye kartı — `GET /gift-cards/designs` · `POST /gift-cards` · `POST /gift-cards/redeem`

`GET /gift-cards/designs` (herkese açık) →

```jsonc
{ "enabled": true,
  "designs": [ { "key": "classic", "label": "Klasik", "artKey": "gift-classic" }, … ],
  "amountOptions": [ 25000, 50000, 100000 ],
  "minAmountMinor": 10000, "maxAmountMinor": 200000,
  "canSchedule": true, "maxScheduleDays": 90,
  "consentDocs": ["on-bilgilendirme-formu", "mesafeli-satis-sozlesmesi"] }
```

`consentDocs` (yalnız ekleme): satın almadan önce onaylanacak belgelerin `slug`ları (§13).
**Boş ya da eksikse uygulama hediye kartı için ödeme almaz** - ekran açılır ama "Gönder"
etkin olmaz, çünkü onay kutusu olmadan mesafeli satış kurulamaz (lafmobil karar 267).

`artKey` bir **çizim anahtarıdır**, URL değil: kart yüzü uygulamada `src/components/art` ile
çizilir, sunucudan görsel inmez (karar 40 fotoğraf politikası).

`POST /gift-cards` (kimlik) →

```jsonc
{ "designKey": "classic", "amountMinor": 50000,
  "recipient": { "phone": "+905320000000" },   // phone VEYA email, ikisi birden değil
  "message": "Doğum günün kutlu olsun",        // en fazla 140 karakter
  "deliverAt": "2026-09-12T06:00:00Z",        // null ⇒ hemen
  "legalConsent": true }                       // consentDocs onayı (zorunlu, §3'teki gibi)
```

→ **201** `{ "giftCard": { "id", "status": "pending_payment", "amountMinor", "deliverAt" },
"payment": { "provider": "paynkolay", "redirectUrl": "…", "reference": "…" } }`

Kart **ödeme onaylanınca** üretilir ve `deliverAt`'te SMS/e-posta ile gider.
`status`: `pending_payment` · `scheduled` · `delivered` · `redeemed` · `refunded` · `expired`.

`GET /me/gift-cards` (kimlik) → `{ "sent": [ …GiftCard… ], "received": [ …GiftCard… ] }`.

`POST /gift-cards/redeem { "code" }` (kimlik) → kodu **cüzdana** yükler (§18);
yanıt `{ "creditedMinor": 50000, "balanceMinor": 174000 }`. Cüzdan kapalıysa kupon üretir.

Hatalar: **400** `invalid_request` (`legalConsent` yok, §3 siparişiyle aynı `z.literal(true)` kuralı) · **400** `invalid_amount` · **400** `invalid_recipient` (telefon/e-posta biçimi) ·
**400** `message_too_long` · **400** `invalid_schedule` (geçmiş ya da `maxScheduleDays` ötesi) ·
**404** `gift_card_not_found` · **409** `already_redeemed` · **409** `own_card` ·
**429** `too_many_gift_cards` · **503** `unavailable`.

> **KVKK.** Alıcının telefonu/e-postası yalnız teslimat için işlenir, üçüncü tarafa aktarılmaz;
> saklama süresi Aydınlatma Metni'ne eklenmelidir. Alıcı üye değilse hesap **açılmaz** — kod
> bağlantıyla gelir, üyelik yalnız bozdururken istenir.

## 20. fA'L yapay zekâ yorumu - `POST /fal` · `GET|POST|DELETE /fal/consent` (kimlik)

> **27 Ekim 2026:** uygulama karar 330'dan sonra bu uçları çağırmaz ve `app.fal`'ı
> okumaz (App Review 4.3(b)); uçlar v1 gereği yanıt vermeye devam eder, yapay zekâ
> yolu kapalıdır, `POST /fal` **503** `fal_unavailable` döner. Yeni kayıt yazılmaz:
> `POST /fal/consent` her sürümü **409** `consent_outdated` ile reddeder (R12 metni
> yürürlükte değil), `POST /fal/report` oturumlu çağrıya **503** `fal_unavailable`
> döner; `GET` ve `DELETE /fal/consent` eskisi gibi yanıt verir.

23 Eyl 2026, karar 177, yalnız ekleme. Üye içeceğinin fotoğrafını çeker; açık rızası
(Açık Rıza Metni **R12**, bölüm 15/A) varsa fotoğraf küçültülüp yapay zekâ
sağlayıcısına gider ve eğlence amaçlı bir fal döner. Sağlayıcı 17 Eki 2026'dan beri
Anthropic'tir (Claude, Messages API); OpenAI'nin Responses API'si kodda seçenek olarak
durur. Rıza yoksa, özellik kapalıysa ya da yorum başarısızsa uygulama falı **cihazda**
okur (karar 169); hiçbir hata üyenin önüne falsız bir ekran koymaz.

**Sağlayıcı (17 Eki 2026).** `FAL_AI_PROVIDER` = `anthropic` | `openai`. Boşsa
`ANTHROPIC_API_KEY` tanımlıysa `anthropic`, değilse `openai`. Başka bir değer özelliği
kapatır (yazım hatası fotoğrafı bir alıcıya göndermez).

**Açık/kapalı.** Yalnız `FAL_AI_ENABLED=true` **ve** seçilen sağlayıcının anahtarı
(`ANTHROPIC_API_KEY` ya da `OPENAI_API_KEY`) birlikte varsa açıktır
(`/bootstrap.app.fal.ai`). Anahtar tek başına açmaz: yurt dışı aktarım için Kurul'un
standart sözleşmesi imzalanıp beş iş günü içinde Kurum'a bildirilmeden açılmaz
(aktarım her yorumda tekrarlanır, arızi değildir; R12 rızası tek başına dayanak
olamaz). 19 Eki 2026'dan beri bu bir kod kapısıdır: sözleşmenin imza günü, bildirim
günü ve bildirim makbuzu `src/lib/mobile/fal-safeguard.ts`'e yazılmadan (bildirim günü
İstanbul takvimiyle bugün ya da önce) ortam ne derse desin özellik kapalıdır:
`/bootstrap.app.fal.ai` `false`, `GET /fal/consent` `enabled: false`, `POST /fal`
**503** `fal_unavailable`, fotoğrafı gönderen tek fonksiyon (`readCupWithAI`) da hiçbir
istek atmaz. Yanıt biçimleri değişmez (yalnız ekleme). Seçilen sağlayıcı
hukuki metinlerin alıcı olarak andığı sağlayıcı değilse (17 Eki 2026'dan beri
Anthropic, PBC; `fal-core.ts` `FAL_DISCLOSED_PROVIDER`) özellik yine kapalıdır: metinler
ve R12 sürümü değişmeden OpenAI'ye dönülmez.

| Sağlayıcı | Model (varsayılan) | İstek |
| --- | --- | --- |
| `anthropic` | `ANTHROPIC_FAL_MODEL` (`claude-opus-5-5`; `claude-sonnet-5-5` ve `claude-haiku-5-5` de olur) | `POST https://api.anthropic.com/v1/messages`, başlıklar `x-api-key` ve `anthropic-version: 2023-06-01`. Fotoğraf base64 `image` bloğu; yanıt `output_config.format` ile JSON şemasına bağlı (`effort: "low"`, `max_tokens` 2048). Yalnız `stop_reason: "end_turn"` okunur; `refusal` ya da `max_tokens` cihaza düşer. |
| `openai` | `OPENAI_FAL_MODEL` (`gpt-5.4-mini`) | Responses API; görüntü `detail: "low"`, yanıt katı JSON şeması, `store: false`. |

İki sağlayıcıya da aynı talimat, aynı kimliksiz not ve aynı küçültülmüş fotoğraf gider;
yanıt aynı kurallarla süzülür. Model 20 saniyede yanıt vermezse istek kesilir.

`GET /fal/consent` → `{ "enabled": false, "version": "2026-10-19-anthropic", "granted": false, "doc": "acik-riza-metni" }`

`POST /fal/consent { "version": "2026-10-19-anthropic" }` → `{ "granted": true, "version": "2026-10-19-anthropic" }`.
Güncel olmayan sürüm **409** `consent_outdated` (üye yürürlükteki metni görmüş olmalı).
Kayıt `feature_consents` satırıdır (üye, özellik, sürüm, zaman) ve rızanın ispatıdır.

**Sürüm alıcıyı da söyler (17 Eki 2026).** `version` opak bir dizedir: R12 metninin
günü ve andığı alıcı (`2026-10-19-anthropic`). Alıcı ya da metin değişince sürüm de
değişir; eski sürümle verilmiş rıza sayılmaz, `GET` `granted: false` döner ve uygulama
rızayı yeniden sorar. 23 Eyl 2026 rızaları (`2026-09-23`, alıcı OpenAI) bu yüzden artık
sayılmaz. 19 Eki 2026'da R12'nin sözleri değişti (Anthropic'in saklama süresi ve eğitim
yasağı, sözleşme imzalanıp bildirilmeden fotoğraf gönderilmez); sürüm
`2026-10-19-anthropic` oldu ve `2026-10-17-anthropic` rızaları da artık sayılmaz.
Uygulama sürümü `GET`'ten aldığı gibi geri yolladığı için bu v1'i bozmaz.

**Rıza sayfası da alıcıyı söyler.** Sunucu üyenin hangi metni gördüğünü bilemez:
uygulama `POST`'a `GET`'te aldığı `version`'ı yollar. Bu yüzden uygulamanın rıza
sayfası `version`'ın andığı alıcıyı adlandırır. Başka bir alıcıyı adlandıran sürüm
(17 Eki 2026 öncesi sayfa OpenAI der) üyelere verildiyse özellik,
`minSupportedAppVersion` doğru alıcıyı adlandıran ilk sürüme yükseltilmeden açılmaz.

`DELETE /fal/consent` → `{ "granted": false }`; satır silinmez, `revokedAt` yazılır.

`POST /fal { "image": "<base64 JPEG>" }` → **200**

```jsonc
{
  "reading": { "cupSeen": true, "drink": "Americano",
               "symbol": "Köpükte bir kuş kanat açmış.",
               "trait": "Sen yeni başlangıçlara cesaretle yürüyensin.",
               "forecast": "Bu hafta güzel bir sohbet seni bulacak." },
  "ai": true,
  "consentVersion": "2026-10-19-anthropic",
  "remainingToday": 4,
  "model": "claude-opus-5-5"   // 23 Eyl 2026, eklemeli: yorumu yazan model; bildirimde geri gönderilir
}
```

Sıra ve hatalar: **401** kimlik · **503** `fal_unavailable` (kapalı) · **403**
`email_unverified` (e-posta doğrulanmamış; 15 Eki 2026, yalnız ekleme: her yorum ücretli
bir model çağrısı, onaysız kayıtlar günlük hakkı adres başına yeniden açıyordu; uygulama
her retteki gibi falı cihazda okur) · **403**
`consent_required` (güncel rıza yok) · **429** `fal_limit` (İstanbul gününde üye başına
5) · **400** `invalid_json` / `invalid_request` / `invalid_image` (JPEG değil ya da
çözülmüş hâli 900 KB'tan büyük) · **502** `fal_failed` (model yanıt vermedi ya da
yorumu reddetti, şemaya uymadı ya da yanıt bir vaat içeriyordu) · **503** `unavailable`
(veritabanı).

> **Gizlilik (R12).** Sunucuya giden: fotoğraf (uygulamada 768 px'e küçültülmüş,
> meta verisiz). Modele giden: fotoğraf ve kimliksiz bir not - seviye adı
> (L'AF/PEARL/RUBY), ziyaret sıklığı kelimesi, varsa "her zamanki" içeceğin adı. Ad,
> e-posta, telefon, üye no **gitmez**. Alıcı Anthropic, PBC'dir (ABD, veri işleyen;
> R12). Anthropic fotoğrafı ve yanıtı yayımladığı ticari saklama politikasına göre en
> geç 30 günde siler, kural ihlali şüphesiyle işaretlenen içeriği 2 yıla kadar
> tutabilir ve içerikle model eğitmez (R12, 19 Eki 2026). Fotoğraf bizde **saklanmaz**; üretilen metin
> yalnız üye onu bildirirse `fal_reports`'ta 90 gün durur (aşağıda, `POST
> /fal/report`). `fal_readings` yalnız gün, `cupSeen` ve model adını tutar, 90
> günde silinir (`src/lib/retention.ts`).
>
> **Vaat yok (TKHK md. 61).** "indirim · bedava · ücretsiz · hediye · kupon · puan ·
> damga · kampanya" ya da sağlık/yatırım kökü geçen yanıt gösterilmez (502, uygulama
> cihazda okur).

### `POST /fal/report` - "Bu yorumu bildir" (23 Eyl 2026, yalnız ekleme)

Google Play'in yapay zekâ ile üretilen içerik politikası, üyenin bir yapay zekâ
yanıtını uygulamanın içinden bildirebilmesini ister. Yapay zekâ yorumu
açılmadan önce gereken uç budur.

`POST /fal/report { "text": "…", "reason"?: "…", "model"?: "…" }` (kimlik) →
**201** `{ "ok": true }`

| Alan | Kural |
| --- | --- |
| `text` | Üyenin ekranda gördüğü yorumun sözleri (içecek, sembol, kişilik, öngörü; uygulama aralarına ` · ` koyabilir). Boşluklar teke indirilir; boş ya da 800 karakterden uzunsa **400** `invalid_request`. |
| `reason` | Kapalı liste: `offensive` (Kırıcı ya da uygunsuz) · `promise` (Bir şey vaat ediyor) · `sensitive` (Sağlık, para ya da ilişki hakkında) · `other` (Başka bir sebep). Verilmezse ya da bilinmeyen bir değer gelirse `other` kaydedilir. Serbest metin alınmaz: üye oraya kişisel veri yazabilirdi. |
| `model` | `POST /fal` yanıtındaki `model`, olduğu gibi. Yoksa ya da model adına benzemiyorsa boş kaydedilir. |

- **Fotoğraf asla.** Gövdedeki başka alanlar yok sayılır. Fotoğraf bizde zaten
  saklanmaz, bildirim bunu değiştirmez; bildirim yapay zekâ hizmet sağlayıcısına
  da gönderilmez.
- **Anahtara ve rızaya bağlı değil (karar).** `FAL_AI_ENABLED` kapalıyken ya da
  üye R12 rızasını geri çektikten sonra da çalışır: ekranda duran bir yapay
  zekâ yorumu bildirilebilir kalmalı. Uygulama bağlantıyı **yalnız** `ai: true`
  gelen yorumun altında gösterir; cihazda okunan fal bu uca hiç gelmez.
- **Sınır:** üye başına İstanbul gününde 10 bildirim (`FAL_REPORT_DAILY_LIMIT`,
  günlük yorum sınırının iki katı) → **429** `fal_report_limit` ("Bugünlük
  bildirim sınırına ulaştın. Teşekkür ederiz; yarın yeniden bildirebilirsin.").
  Aynı gün aynı sözler ikinci kez gelirse yeniden yazılmaz ve **200**
  `{ "ok": true }` döner; uygulama her 2xx yanıtı başarı sayar.
- Hatalar: **401** kimlik · **403** `email_unverified` (15 Eki 2026, yalnız ekleme:
  doğrulanmamış adrese yapay zekâ yorumu verilmez, bildirecek bir şeyi yoktur) ·
  **400** `invalid_json` / `invalid_request` · **429** `fal_report_limit` ·
  **503** `unavailable` (veritabanı). Günlük sınır kaydın ardından yeniden sayılır:
  aynı anda gönderilen bildirimler sınırı aşarsa fazlası geri alınıp 429 döner.
- **Saklama:** `fal_reports` (üye, gün, sebep, metin, model, zaman) 90 gün sonra
  silinir (`src/lib/retention.ts`, kural `fal-reports`; Veri Saklama ve İmha
  Politikası'ndaki satır). Hesap silinince satırın e-postası yer tutucuya
  çevrilir (`ANON_SWEEPS`). Operatör bildirimleri panelde
  `/admin/mobil/fal-bildirimleri` sayfasında okur; orada üyenin adresi
  gösterilmez.
- Gizlilik Politikası, KVKK Aydınlatma Metni §12, Açık Rıza Metni R12 ve Veri
  Saklama ve İmha Politikası bildirimi, neyi tuttuğunu ve süresini anlatır;
  metinler yapay zekâ açılmadan önceki avukat okumasına dâhildir.
- Site: `src/app/api/mobile/v1/fal/report/route.ts`, `falReport*`
  (`src/lib/mobile/fal-core.ts`), `recordFalReport` (`src/lib/mobile/fal.ts`);
  `tests/mobile-fal-report.test.ts` tutar.

## 21. `POST /staff/stamp` - uygulamadan kasa (barista) (kimlik)

15 Eki 2026, yalnız ekleme. Operatör: *"barista yani kasiyer hesabı da admin
panelden atayabilelim ki qr kodunu okutalım"*. Panelin `cashier` rolü (§17,
`/admin/kasa`) yerinde kalır; bu uç, panele hiç girmeyen bir baristanın **kendi
üye hesabıyla açtığı uygulamadan** üyenin QR'ını okutmasını sağlar.

**Yetki panelde verilir.** `/admin/kullanicilar` → "Uygulamadan kasa
(barista)" (`requireRole("adminUsers")`, yalnız sahip). Yönetici üyenin
e-postasını yazar; adres **var olan ve açık** bir üye hesabına ait olmalıdır,
yoksa panel reddeder ("Bu adrese ait üye hesabı yok..." / "Bu üye hesabı
kapalı..."): kimsenin tutmadığı bir adrese verilen yetki, o adresle ilk kaydolan
kişiye geçerdi. Yetki `staff_members` tablosunda durur (`email`, `role =
'barista'`, `isActive`, `grantedBy`, `grantedAt`, `updatedAt`); kaldırınca satır
silinmez, `isActive = false` olur ve bir sonraki okutma reddedilir. Verme ve
kaldırma `audit_logs`'a `staff_member` olarak yazılır. Üye hesabını silerse
(`DELETE /me`) yetki satırı da silinir; adresi sonra kim alırsa yetkisiz başlar.

```jsonc
// İstek
{ "kind": "token" | "code", "value": "…", "stamps": 1 }   // stamps isteğe bağlı, varsayılan 1

// 200 · Cache-Control: private, no-store - kasanın gördüğü sonucun aynısı
{
  "name": "Eda",                    // üyenin adı; yoksa ""
  "memberLabel": "e***@ornek.com",  // maskeli adres (kasadaki gibi)
  "code": "K7P42M9X",
  "stampsGiven": 1,
  "stamps": 4,                      // üyenin yeni damga durumu (§5)
  "stampTarget": 6,
  "rewardsReady": 0
}
```

| Alan | Kural |
| --- | --- |
| `kind` | `token` (kameranın çözdüğü QR içeriği, olduğu gibi) ya da `code` (8 karakter; boşluk, tire ve küçük harf kasadaki gibi normalleşir). **E-posta yok**: üyenin kendisi olmadan bir üyeyi adıyla damgalamak 21 Ekim 2026'dan beri kasada da yok (§17 "Kasa tarafı"). Başka bir değer **400** `invalid_request`. |
| `value` | Boş olamaz, en fazla 200 karakter → aksi **400** `invalid_request`. |
| `stamps` | Tam sayı, verilmezse 1. Aralık (**1-5**) burada değil, kasanın kendi fonksiyonunda denetlenir: dışındaysa **400** `invalid_stamps`. Kırpılmaz. |

**Kurallar kasayla birebir aynı.** Uç, kasanın kullandığı
`redeemCounterToken`'ı (`src/lib/mobile/counter.ts`) çağırır: jeton 120 sn
yaşar, bir jeton bir kez damga verir (koşullu UPDATE), aralık 1-5, damga
`loyalty_stamps`'e `source: "counter"` ile yazılır. Fark iki satırdadır:
`actor` (ve jetonun `usedBy`'ı) baristanın e-postasıdır ve not
`Kasa · QR · Uygulama` / `Kasa · kod · Uygulama` olur. Okutma `audit_logs`'a
`counter_token` olarak, **aktör baristanın e-postasıyla** ve
`payload.via = "app"` ile yazılır; denetim satırı yazılamazsa damga geri
alınmaz ve yanıt yine 200'dür.

**Kendi kodu yok.** Barista kendi QR'ını ya da kodunu okutursa **403**
`self_stamp` ("Kendi koduna damga veremezsin. Damganı başka bir barista ya da
kasa versin."). Ret, jeton yakılmadan önce, yakılacak satırın kendisine bakılarak
verilir; baristanın kodu kullanılmamış kalır ve gerçek kasada çalışır.

**Sıra.** Kimlik → e-posta doğrulanmış mı → yetki (`not_staff`) → gövde → hız
sınırı → okutma. Yetkisi olmayan üye gövdesi okunmadan reddedilir.

| Hata | Ne zaman |
| --- | --- |
| **401** `unauthorized` · **403** `account_disabled` | Kimlik katmanı (§0) |
| **403** `email_unverified` | Baristanın e-postası doğrulanmamış (yetki adrese bağlı olduğu için) |
| **403** `not_staff` | **Yeni.** Bu hesabın açık barista yetkisi yok ya da kaldırıldı. "Bu hesabın kasa yetkisi yok. Yetkiyi panelden yönetici verir." |
| **403** `self_stamp` | **Yeni.** Baristanın kendi kodu (yukarıda) |
| **400** `invalid_json` · `invalid_request` | Gövde JSON değil ya da şemaya uymuyor |
| **400** `invalid_stamps` | Damga sayısı 1-5 dışında (§17'deki kasa sonucu) |
| **404** `not_found` | Kod bulunamadı. "Kod bulunamadı. Üyeden kartını yeniden açmasını iste." |
| **409** `expired` | Kodun 2 dakikası doldu (§17'deki metin) |
| **409** `already_used` | Kod daha önce okutuldu; aynı QR ikinci kez damga vermez (§17'deki metin) |
| **429** `rate_limited` + `Retry-After` | Baristanın 5 dakikada 15 `not_found`'u (`auth_attempts`, amaç `staff-stamp`, IP + barista); 1 dakika kilit. Süresi dolmuş ya da kullanılmış kod sayılmaz: kalabalık bir barda dürüst hatalardır, tahmin `not_found` üretir. |
| **503** `unavailable` | Veritabanına ulaşılamadı |

> **Uygulama notu (§21).** Okutucu yalnız `/me.staff.till === true` iken
> görünür; 403 `not_staff` gelirse uygulama `/me`'yi tazeler ve okutucuyu
> kapatır (yetki bu arada kaldırılmış olabilir). Kasadaki okuma kapısının
> (§17 "Kasa tarafı") üç durumu burada da geçerlidir: aynı değer 2,5 sn içinde
> yeniden gönderilmez, `already_used`/`expired`/`self_stamp` dönen değer bir
> daha gönderilmez, ağ hatasında hemen yeniden okunabilir.

- Site: `src/app/api/mobile/v1/staff/stamp/route.ts`, `staffStampSchema`
  (`src/lib/mobile/staff-schema.ts`), yetki `src/lib/admin/staff-members.ts`,
  panel `src/app/admin/kullanicilar/`; `tests/mobile-staff-stamp-route.test.ts`,
  `tests/admin-staff-actions.test.ts` ve gerçek Postgres'te
  `tests/db-integration-staff-stamp.test.ts` tutar.

---

## 22. Masalar - `GET /tables/{code}` (herkese açık)

15 Eki 2026, yalnız ekleme. Operatör: masalarda sitede üretilen QR kodları olsun,
her masanın kendi adlandırılabilir QR'ı olsun, QR menüyü açsın; uygulama QR'ı
okuyunca hangi masa olduğunu bilsin ve parayı sanal POS alsın (ön ödeme, kasada
ödeme yok).

**QR.** Masalar `/admin/masalar`'da yönetilir (yalnız sahip ve yönetici). Her
masanın bir adı (1-40 karakter, panelde verilir) ve sunucunun ürettiği rastgele
bir kodu vardır: 10 karakter Crockford base32 (`0-9`, `I L O U` hariç büyük harf),
50 bit, tahmin edilemez ve sıralı değildir. QR'ın içeriği her zaman
`https://laffogato.net/masa/<kod>`'dur (apex alan adı, sabit). Site bu adreste
menüyü (salt görüntüleme), masanın adını ve uygulama bağlantılarını gösterir.
**Evrensel bağlantı (5 Kas 2026):** masa ekranı olan lafmobil 1.1.0 App Store'da
(operatör, 5 Kas 2026; 1.0.0 mağazaya hiç çıkmadı, yani yayındaki her iOS sürümünde
`/masa/<kod>` ekranı var). Site AASA'da `/masa/*`'ı talep eder: uygulaması kurulu bir
iPhone basılı kartı kamerayla okutunca uygulamanın `masa/[kod]` ekranı o masayla açılır.
Uygulama Android `intentFilters`'a `pathPrefix: "/masa/"`'ı ekledi; ilk Google Play
derlemesiyle gelir. Uygulaması olmayan misafir web sayfasına düşer: sayfa masanın adını,
"siparişini uygulamadan ver" cümlesini, mağaza düğmelerini (App Store; Google Play yakında)
ve "uygulaman yoksa bir görevliye sorabilirsin" satırını gösterir. Site masaya sipariş
almaz (16 Eki 2026'dan beri aynı). Masa silinmez, **pasifleştirilir**; basılı kart
çalındı ya da kötüye kullanıldıysa panel **kodu yeniler** ve eski QR anında
çalışmaz olur.

```jsonc
// 200 · Cache-Control: private, no-store
{ "table": { "code": "7K3M9QX2TA", "name": "Bahçe 3", "branch": "tuzla", "branchName": "Tuzla" } }
// bir Marina masası
{ "table": { "code": "4MARN7B2CD", "name": "Masa 4", "branch": "marina", "branchName": "Marina" } }
```

Yanıt masa hakkında **yalnız** `code`, `name`, `branch` ve `branchName` taşır
(kimlik, sıra, tarih, durum yok). `code` kanonik biçimdir: uygulama
`POST /orders`'a bunu gönderir.

**`branch` ve `branchName` (1 Ara 2026, yalnız ekleme).** `branch` masanın
bulunduğu şubenin kimliğidir (`"tuzla"`, `"marina"`; kimlik biçimi
`GET /bootstrap` `branches[].id` ile aynıdır), `branchName` kısa adıdır
("Tuzla", "Marina"). **`branch` `branches` listesinde olmayabilir:** panel
masayı `SITE_BRANCHES`'teki her şubeye açabilir, bootstrap ise yalnız sitenin
kamusal kaydı olan şubeleri listeler. Uygulama o zaman listede aramaz,
`branchName`'i gösterir; `?branch=` yine geçerlidir. Masaya sipariş o şubenin fiyatıyla hesaplanır (§3); uygulama masa
ekranında menüyü **`GET /menu?branch=<branch>`** ile okur (§1) ki sepet,
siparişin gerçekte ücretleneceği fiyatı göstersin. Şubeden önce açılmış masa
(şubesiz kayıt) Tuzla'nındır. Eski uygulama iki alanı yok sayar. Hata
yanıtları değişmedi: bilinmeyen kod 404, pasif masa 410, ikisi de şube
söylemez.

| Hata | Ne zaman |
| --- | --- |
| **404** `table_not_found` | Kod hiçbir masaya karşılık gelmiyor: bilinmeyen, biçimsiz ya da yenilenmiş eski kod. "Masa bulunamadı. Masadaki QR kodunu yeniden okut." |
| **410** `table_inactive` | Masa panelde pasif. "Bu masa şu an siparişe kapalı. Bir görevliye sorabilirsin." |
| **429** `rate_limited` + `Retry-After` | 5 dakikada 20 bulunamayan kod (`auth_attempts`, amaç `table-lookup`); 15 dakika kilit. Sayaç **kimin**: geçerli bir `Authorization: Bearer` varsa o üyenin o adresteki sayacı, yoksa adresin (IP) kendi sayacı. Jeton isteğe bağlıdır; eksik, süresi dolmuş ya da doğrulanamayan jeton hata değildir, ziyaretçi sayılır. Böylece köşkün ortak Wi-Fi'ında başkasının denemeleri (ya da yenilenmiş eski bir kartın okutulması) giriş yapmış üyeyi kilitlemez. Yalnız **bulunamayan** kod sayılır (gerçek QR her zaman çözülür, pasif masa gerçek bir masadır). Kilitliyken gerçek kod da 429 alır, böylece sınır hangi tahminin doğru olduğunu söylemez. Sayaç `POST /orders` ve `POST /orders/preview`'daki masa kodu denetimiyle **ortaktır** (aynı üye, aynı adres). |
| **503** `unavailable` | Veritabanına ulaşılamadı |

Kod biçimi gevşek okunur: boşluk ve tire atılır, küçük harf büyür, `O` → `0`,
`I`/`L` → `1`. Bunun dışında 10 karakter olmayan değer veritabanına sorulmadan
404 alır (ve bulunamayan kod olarak sayılır).

> **Uygulama notu (§22).** Uygulama bu ucu oturum açıksa `Authorization: Bearer`
> ile çağırmalı (sayaç üyeye bağlanır, yukarı). `/masa/<kod>` bağlantısı (evrensel
> bağlantı, masa ekranıyla birlikte açılır) ya da kameranın okuduğu
> aynı URL geldiğinde uygulama bu ucu çağırır; 200 ise masa ekranını
> (`Masa: <name>`) açar ve kafe sepetini `fulfillment: "table"`, `tableCode:
> <code>` ile sipariş eder (§3; adres ve planlı saat gönderilmez). Menüyü
> `table.branch` ile (`GET /menu?branch=`, §1) okur. Masa seçeneği
> `bootstrap.app.ordering.tableEnabled === false` iken gizlenir. 404/410'da
> sunucunun mesajını gösterir ve masa seçimini düşürür; 429'da kendiliğinden
> tekrar denemez. Masa yalnız o ziyaret için tutulmalı: ertesi gün aynı masa
> varsayılmamalı.

**Personel e-postası (sitenin işi, sözleşmeyi değiştirmez).** Ödemesi onaylanan
her sipariş için (uygulama ve web, masa dâhil) panel kullanıcılarına bir kez
"Yeni sipariş" e-postası gider (Ayarlar → Bildirimler: aç/kapat, roller, ek
adresler). E-posta müşterinin yalnız adını taşır; telefon, e-posta ve adres
yazılmaz. Ödeme onayını beklemez ve bozamaz (ayrıntı `docs/EMAIL-RESEND.md`).

- Site: `src/app/api/mobile/v1/tables/[code]/route.ts`, `src/lib/mobile/tables.ts`
  (sayaç), `src/lib/admin/cafe-tables{,-core}.ts`, panel `src/app/admin/masalar/`,
  web sayfası `src/app/masa/[code]/page.tsx`; `tests/sube/mobile-branches.test.ts`
  (`branch`, 1 Ara 2026), `tests/mobile-tables-route.test.ts`,
  `tests/cafe-tables-core.test.ts`, `tests/mobile-order-table*.test.ts` tutar.

### 22.1 Masadan garson çağırma - `POST /tables/{code}/calls` · `GET /tables/{code}/calls/{id}` (kimlik) (6 Kas 2026, yalnız ekleme)

Operatör: masadaki üye uygulamadan garson, su ya da peçete isteyebilsin;
istek sitenin panelinde ve köşkün bar ekranında çalsın, biri "Gördüm" diyene
kadar dursun.

**Ne zaman açık.** `bootstrap.app.ordering.tableEnabled` **ve**
`tableCallsEnabled` ikisi de `true` iken (§10; panel: Uygulama ayarları ›
Sipariş › Kanallar › "Masadan garson çağırma açık"). Biri `false` iken
uygulama düğmeyi gizler, sunucu **409** `calls_unavailable` döner.

#### `POST /tables/{code}/calls` (kimlik)

Gövde **tam olarak** `{ "reason": "waiter" | "water" | "napkin" }` (garson, su,
peçete). Bilinmeyen alan ya da değer **400** `invalid_body`; JSON değilse **400**
`invalid_json`. `{code}` §22'deki gibi gevşek okunur.

```jsonc
// 201 · Cache-Control: private, no-store
{
  "call": {
    "id": "tcl-3f9a0c4b7d2e1a68",   // "tcl-" + 16 rastgele karakter
    "reason": "water",
    "status": "open",               // "open" | "acked" | "expired"
    "createdAt": "2026-11-06T18:02:11.000Z",
    "ackedAt": "",                  // yanıtlanınca ISO, o zamana kadar ""
    "table": { "code": "K7Q2M9X4TB", "name": "Bahçe 3" }
  }
}
```

| Yanıt | Ne zaman |
| --- | --- |
| **201** `{ call }` | Yeni çağrı açıldı; panel ve bar ekranı çalar. |
| **200** `{ call }` | O masanın **aynı sebeple** açık bir çağrısı var (yanıtlanmamış, 15 dakikadan genç; kimin açtığı fark etmez): o çağrı döner. Yeni satır, ping ve sayaç yok. |
| **400** `invalid_body` / `invalid_json` | Gövde yukarıdaki biçimde değil. |
| **401** `unauthorized` · **403** · **503** `auth_unavailable` | Kimlik yanıtları (§0). |
| **404** `table_not_found` | §22'nin aynısı, aynı mesaj. Bulunamayan kod §22'nin `table-lookup` sayacına sayılır (aynı üye, aynı adres). |
| **410** `table_inactive` | §22'nin aynısı, aynı mesaj. |
| **409** `calls_unavailable` | `tableEnabled` ya da `tableCallsEnabled` kapalı. "Masadan çağrı şu an kapalı. Bir görevliye el sallayabilirsin." Masa koduna bakılmadan döner. |
| **429** `rate_limited` + `Retry-After` | Masa kodu sayacı kilitliyken (§22, mesajı da onun) ya da üye çok sık çağırdığında: üye başına **dakikada 1**, **saatte 10** yeni çağrı (`auth_attempts`, amaç `table-call` ve `table-call-hour`, hangi adresten olursa olsun). Var olan açık çağrıyı döndüren 200 sayılmaz. |
| **503** `unavailable` | Veritabanına ulaşılamadı. |

#### `GET /tables/{code}/calls/{id}` (kimlik)

Aynı `call` biçimiyle **200**; `Cache-Control: private, no-store`. `status`:
`open` (bekliyor), `acked` (personel "Gördüm" dedi; `ackedAt` ne zaman),
`expired` (yanıtlanmadı ve 15 dakikadan eski: ekranlardan düştü). Çağrı,
onu `POST /calls`'un verdiği üyeye, açıldığı masanın koduyla döner: açan üye
ve aynı masada aynı sebeple basıp 200 ile aynı çağrıyı alan ikinci üye.
Başka masanın kodu, bilinmeyen ya da biçimsiz kimlik **404**
`call_not_found` ("Çağrı bulunamadı."). Yanıtta üye ve personel adı yoktur.

> **Uygulama notu (§22.1).** "Garson çağır" düğmesi masa ekranında, yalnız
> `tableEnabled && tableCallsEnabled` iken (alan yoksa `true` say). 201 ya da
> 200'de "Garson geliyor" kartını gösterir ve `GET .../calls/{id}`'yi
> birkaç saniyede bir sorar; `acked`'da "Gördük, geliyoruz", `expired`'da
> kart kapanır (yeniden çağırabilir). 404/410'da sunucunun mesajını gösterir
> ve masa seçimini düşürür (§22); 409'da mesajı gösterir ve düğmeyi gizler;
> 429'da mesajı gösterir, kendiliğinden tekrar denemez.

**Personel tarafı (sitenin işi, sözleşmeyi değiştirmez).** Açık çağrı sitenin
panelinde yeni sipariş zili gibi çalar ("Masa 4 · Su istiyor", "Gördüm") ve
`/admin/siparisler`'in üstünde "Masa çağrıları" listesinde durur; köşkün bar
ekranına imzalı `GET /api/panel/orders`'ın `calls` alanıyla gider ve oradan
imzalı `POST /api/panel/calls/ack` ile yanıtlanır (`docs/PANEL-ORDERS.md`
"Masa çağrıları"). Çağrı ve yanıtı panele `orders.changed` pingini atar.

**Saklama.** `table_calls`: masanın kodu ve adı (o anki), sebep, çağıran
üyenin e-postası (yalnız sitede kalır), zamanlar ve yanıtlayan
(`panel:<ad>`, `lafpos:<ad>`, `admin:<ad>`). 30 gün sonra günlük imha
çalışmasıyla silinir (`src/lib/retention.ts`, kural `table-calls`); hesap
kapanınca e-posta hemen anonimleşir (`DELETE /me`, §4).

- Site: `src/app/api/mobile/v1/tables/[code]/calls/route.ts`,
  `.../calls/[id]/route.ts`, `src/lib/mobile/table-calls.ts` (akış),
  `src/lib/admin/table-calls{,-core}.ts`; `tests/mobile-table-calls-route.test.ts`,
  `tests/table-calls-core.test.ts` tutar.

## 23. Telefon bildirimi - `POST /devices` · `DELETE /devices` (kimlik) (22 Eki 2026, yalnız ekleme)

Uygulama, üye bildirime izin verince Expo push jetonunu sunucuya bildirir;
sunucu üyenin siparişi ilerleyince o telefona **işlemsel** bir bildirim
gönderir (Expo Push Service → APNs / FCM). Pazarlama içerikli push **yoktur**
(6563; açık rıza metni R8). İzin ilk açılışta istenmez: sipariş verildikten
sonra ("Siparişin hazır olunca haber verelim mi?") ve üyenin dokunuşuyla.

### `POST /devices`

```jsonc
// İstek (Authorization: Bearer <Supabase JWT>)
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }
// 200 · Cache-Control: private, no-store
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", "registered": true }
```

- `token` `getExpoPushTokenAsync({ projectId })`'nin döndürdüğü değerdir
  (`ExponentPushToken[...]` ya da `ExpoPushToken[...]`, en çok 220 karakter).
  Bilinmeyen alanlar **yok sayılır** (reddedilmez): ileride `appVersion` gibi
  bir alan eski sunucuyu bozmasın.
- Jeton imzalı üyeye bağlanır; başka bir üyedeyse ona **geçer** (telefon el
  değiştirdi). Platform istekten (user-agent) okunur, gövdeden alınmaz.
- Üye başına en çok **10** cihaz; fazlasında en eski yenilenen düşer.
- Uygulama bunu izin verildiğinde, oturum açılınca ve kullanıldıkça haftada
  bir yeniler; 180 gün yenilenmeyen jeton silinir (Veri Saklama ve İmha
  Politikası).

| Hata | Ne zaman |
| --- | --- |
| **400** `invalid_request` | `token` bir Expo push jetonu değil ("Bildirim jetonu geçersiz.") ya da gövde JSON değil (`invalid_json`) |
| **401** `unauthorized` · **403** `account_disabled` / `email_unverified` | §0'daki gibi |
| **429** `rate_limited` + `Retry-After` | 5 dakikada 20 çağrı (üye başına, `auth_attempts` amaç `push-device`; kayıt ve silme ortak) |
| **503** `unavailable` | Veritabanına ulaşılamadı |

### `DELETE /devices?token=<urlencoded jeton>`

```jsonc
// 200 · Cache-Control: private, no-store
{ "removed": true }   // false: bu üyenin böyle bir jetonu yoktu (hata değil)
```

Uygulama bunu **oturumu kapatmadan önce** ve hesabı silmeden önce çağırır
(en iyi çaba; başarısızlık çıkışı bekletmez). Başka üyenin jetonuna dokunmaz.
Hatalar `POST` ile aynı (`token` eksik ya da biçimsizse 400 `invalid_request`).
Hesap kapatılınca (`DELETE /me`, panel) sunucu üyenin bütün cihazlarını kendisi
siler.

### Ne zaman, ne gönderilir

| Hareket | Sipariş | Başlık | Metin (örnek) |
| --- | --- | --- | --- |
| → `preparing` | kafe (gel-al, masa, kurye) | Siparişin hazırlanıyor | #10234 numaralı siparişin hazırlanıyor. |
| → `shipped` | kafe gel-al | Siparişin hazır | #10234 numaralı siparişin hazır, tezgâhta seni bekliyor. |
| → `shipped` | kafe kurye | Siparişin yolda | #10234 numaralı siparişin kuryede, yola çıktı. |
| → `shipped` | mağaza kolisi | Siparişin kargoda | #10234 numaralı siparişin kargoya verildi. |
| → `cancelled` | ödenmiş her sipariş | Siparişin iptal edildi | #10234 numaralı siparişin iptal edildi. Ayrıntılar sipariş sayfasında. |

Gönderilmeyenler: ödeme onayı (e-postayla gelir, üye o an ödeme ekranındadır),
masaya getirilen sipariş (üye masadadır), `completed`, ödenmemiş siparişin
iptali ve kasada elle girilen sipariş (`source: manual`). Metin listedeki
(§8) cümlenin aynısıdır; **ad, soyad, adres, ürün ya da tutar taşımaz**.

Her (sipariş, tür) **bir kez** gider (`order_push_notices`). Hareketi kim
yaparsa yapsın (site paneli, köşkün bar ekranı, kasa) aynı kural işler ve
bildirim yanıttan sonra (`after()`) gönderilir: gönderilemeyen bildirim
siparişi bozmaz, geciktirmez.

**Kime:** siparişin e-postasına bağlı üyenin bütün cihazlarına, üyenin
`notificationPrefs.orderUpdates` anahtarı açıkken (§4). Anahtar kapalıysa ne
bildirim ne aşağıdaki e-posta gider. Misafir siparişinin cihazı yoktur.

**E-posta yedeği.** Gel-al sipariş hazır olduğunda üyenin hiçbir telefonuna
bildirim ulaştırılamadıysa (izin yok, eski uygulama, Expo reddetti) siparişin
adresine bir kez "Siparişin hazır" e-postası gider (`siparis-hazir`,
işlemsel; anahtar kapalıysa gitmez).

### Mesaj (uygulamanın okuduğu alanlar)

```jsonc
{
  "to": "ExponentPushToken[…]",
  "title": "Siparişin hazır",
  "body": "#10234 numaralı siparişin hazır, tezgâhta seni bekliyor.",
  "data": { "type": "order", "orderId": "ord-0042", "url": "/siparis/ord-0042/takip", "kind": "ready" },
  "channelId": "orders",      // Android: uygulama bu kanalı jeton almadan önce kurar
  "sound": "default",
  "priority": "high",
  "ttl": 7200,                // hazır / yolda 2 saat, hazırlanıyor 1 saat, kargo ve iptal 1 gün
  "collapseId": "order-ord-0042",
  "tag": "order-ord-0042"     // yeni aşama eskisinin yerine geçer
}
```

`data.kind` ∈ `preparing` · `ready` · `on_the_way` · `shipped` · `cancelled`
(ileride yenisi gelebilir; bilmediğini yalnız göster). Dokunuşta uygulama
`data.url`'yi **yalnız** `/siparis/<id>/takip` biçimindeyse açar (id
`[A-Za-z0-9_-]{1,64}`); başka değer yok sayılır.

**Teslim kanıtı.** Sunucu Expo biletlerini saklar; günlük iş (`/api/cron/daily`)
15 dakika - 24 saat arasındaki makbuzları okur, `DeviceNotRegistered` diyen
jetonu siler ve saklanan jetonları temizler.

> **Uygulama notu (§23).** `projectId` `Constants.easConfig?.projectId ??
> Constants.expoConfig?.extra?.eas?.projectId`'den okunur; yoksa (eas init
> yapılmamış), web'de ya da Expo Go'da kayıt yapılmaz ve izin teklifi
> gösterilmez. Android'de `orders` kanalı (yüksek önem, sesli) izinden ve
> jetondan önce kurulur. Ön plandayken sipariş bildirimi sesli gösterilir ve
> sipariş sorguları geçersiz kılınır; hatırlatmalar sessiz kalır.

- Site: `src/app/api/mobile/v1/devices/route.ts`, `src/lib/push/{order-push-core,order-push,devices,expo}.ts`,
  `src/lib/mobile/order-stage-text.ts`, migration `20261022170000_push_devices.sql`;
  `tests/push-order-core.test.ts`, `tests/mobile-devices-route.test.ts`,
  `tests/db-integration-push.test.ts` tutar. Ortam: isteğe bağlı
  `EXPO_ACCESS_TOKEN` (Expo "enhanced push security" açılırsa zorunlu).
