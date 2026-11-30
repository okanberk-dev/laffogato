# e-Arşiv fatura: Paraşüt üzerinden otomatik (22 Ekim 2026)

Online siparişlerin (mağaza kolisi; uygulama ve web kafe siparişleri: gel-al,
masa, kurye) ve ödenmiş karaoke rezervasyonlarının e-Arşiv faturasını site
Paraşüt API v4 ile kendisi keser, PDF'i müşterinin siparişteki e-posta
adresine gönderir. Teslimden itibaren 7 gün içinde kesilmeyen fatura
kesilmemiş sayılır (VUK m.231/5); panel her faturanın son gününü gösterir.

Varsayılan **kapalıdır** (`EARSIV_MODE` boş ya da `off`): site Paraşüt'e
tek istek atmaz, fatura kaydı açmaz, her şey eskisi gibi elle kesilir.

Bir siparişin faturası sipariş sayfasından **"Fatura oluştur"** sihirbazıyla
da hazırlanır (§8): kurumsal alıcı (unvan, VKN, vergi dairesi) ya da
`EARSIV_START_AT`'ten önce ödenmiş bir sipariş için. GİB'de e-Fatura
kullanıcısı olan şirkete fatura **e-Fatura** olarak kesilir, herkese
e-Arşiv.

Müşteri kurumsal faturayı **ödeme sırasında kendisi** de isteyebilir (web
`/odeme` "Kurumsal fatura istiyorum", uygulama `corporateInvoice`; 30 Kasım
2026, §10): unvan, VKN ya da şahıs şirketi TCKN'si, vergi dairesi, fatura
adresi. Fatura o şirkete otomatik kesilir; panelde bir şey yapmak gerekmez.

Kod: `src/lib/invoice/` (saf kurallar `invoice-core.ts`, `address-core.ts`,
`config.ts`, `panel-core.ts`; Paraşüt istemcisi `parasut-client.ts`; veritabanı
`store.ts`; çalıştırıcı `run.ts`; `after()` kancası `hook.ts`). Tablolar:
`db/migrations/20261022190000_earsiv_invoices.sql`. Hukuki metinler:
`docs/LEGAL-REDLINES-2026-09.md` §32.

## 0. Paraşüt bağlantısı: anahtar Asil yönetim panelinden (PT1, 30 Kasım 2026)

Paraşüt kullanıcı adı ve parolayla belirteç almayı (`grant_type=password`)
**10 Aralık 2026**'da kapatıyor. Asil yönetim paneli aynı Paraşüt firmasına
yeni yöntemle (OAuth, PKCE) bağlı; site kendi OAuth'unu yapamaz (Paraşüt
uygulamasının dönüş adresi panele sabit). Bu yüzden site Paraşüt erişim
anahtarını panelden alır:

- **İstek:** `POST {PANEL_URL}/api/panel/parasut/anahtar`, gövde
  `{"companyId":"<PARASUT_COMPANY_ID>"}`, pinglerle **aynı imza**
  (`KARAOKE_SYNC_SECRET`, `src/lib/panel/karaoke-sync-core.ts` ›
  `signedHeaders`; zaman ±5 dk, yol ve gövdenin özeti imzalı). `PANEL_URL`
  boşsa panelin canlı adresi. Yeni sır yok. Sözleşmenin yetkili hâli panel
  deposunda `docs/PARASUT.md` §2b.
- **Yanıt:** 200 `{accessToken, expiresAt, companyId}`. Site anahtarı
  bellekte `expiresAt − 60 sn`'ye dek tutar (aynı sunucu örneğindeki bütün
  çalıştırmalar paylaşır; veritabanına yazılmaz). Paraşüt veri API'si 401
  dönerse panelden **bir kez** yeniden ister; ikinci 401'de döngü yok, hata
  verir ve fatura sonraki çalıştırmaya kalır.
- **Veri çağrıları değişmedi:** `{PARASUT_BASE_URL}/v4/{firma}/…`
  (varsayılan `https://api.parasut.com`, panelin kullandığı adresle aynı),
  `Authorization: Bearer <anahtar>`.
- **Parola yedeği (10 Aralık'a dek):** panele ulaşılamazsa (ağ, zaman aşımı)
  ya da panel kendi tarafında düşerse (5xx, 503 `not_configured` /
  `not_connected` / `refresh_failed`, yol yok) ve `PARASUT_CLIENT_ID`,
  `_SECRET`, `_USERNAME`, `_PASSWORD` tanımlıysa bugünkü parola yolu
  kullanılır. **10 Aralık 2026 00:00 (İstanbul)'dan sonra yedek yok.**
  Panelin reddi yedeğe düşmez: 401 `unauthorized` (imza ya da saat), 409
  `company_mismatch` (firma numarası panelde bağlı hesabın firması değil),
  400/413 ve 429. Bunlar ayar hatasıdır, panelde ve günlükte açıkça yazar.
- **Fatura kaybolmaz:** anahtar alınamazsa çalıştırma durur, kayıt
  "yeniden denenecek" durumda kalır (deneme hakkı harcanmaz); neden
  Faturalar → "Bağlantı ve çalışma" kartında ve kaydın son hatasında görünür.
- **Günlük:** her anahtar alımında tek satır,
  `[parasut] anahtar kaynak=panel|parola durum=<HTTP> [neden=<kod>]`
  (`durum=0`: yanıt gelmedi). Belirteç, parola, imza anahtarı ve firma
  numarası hiçbir günlüğe, hata iletisine ve işlem geçmişine yazılmaz.
- **Panelde görünen:** Faturalar → "Bağlantı ve çalışma" kartında
  "Paraşüt bağlantısı: Asil yönetim paneli üzerinden" (10 Aralık'a dek
  "; parola 10 Aralık'a dek yedek"); bu satır ayardan çıkan beklentidir.
  Gerçekte kullanılan yol son çalıştırmanın özetindedir: parola yedeğine
  düşüldüyse kartta sarı bir uyarı panelin nedenini yazar (ör. "Asil
  yönetim panelinde Paraşüt hesabı bağlı değil"); anahtar almayan boş bir
  çalıştırma son uyarıyı korur, panel yeniden anahtar verince uyarı kalkar.
  "Paraşüt bağlantısını sına" anahtarın nereden alındığını, yedeğe
  düşüldüyse panelin nedenini söyler (işlem geçmişine yalnız kaynak ve
  panelin hata kodu yazılır).
- **10 Aralık'tan sonra:** Vercel'den `PARASUT_USERNAME` ve
  `PARASUT_PASSWORD` silinebilir (`PARASUT_CLIENT_ID` ve
  `PARASUT_CLIENT_SECRET` de yalnız parola yolunda kullanılıyor). Panel
  bağlantısı tanımlıyken zorunlu Paraşüt değişkeni yalnız
  `PARASUT_COMPANY_ID`'dir. Silmek bu değişikliğin işi değil; sahibi yapar.
- **Kod ve deneme:** `src/lib/invoice/parasut-panel-token.ts` (istek,
  sınıflama, günlük satırı), `parasut-client.ts` › `accessToken`;
  `npm run test:parasut` (`tests/parasut/`).

## 1. Kurulum

1. **Ayrı bir Paraşüt API kullanıcısı aç.** Paraşüt'te sitenin kullanacağı
   bir kullanıcı ekle (köşk panelinin, lafmaliyet'in kullanıcısı değil):
   satış faturası oluşturma, müşteri ve ürün/hizmet ekleme, e-Arşiv
   resmileştirme yetkisi yeterli. Neden ayrı: Paraşüt her oturum
   yenilemesinde yeni bir yenileme belirteci verir (eskisi geçersiz olur) ve
   istek sınırı (10 saniyede 10 istek) paylaşılır; iki uygulama aynı
   kullanıcıyla birbirinin oturumunu düşürebilir.
2. **API istemci bilgisini iste.** destek@parasut.com'a yaz: "API erişimi
   için client_id ve client_secret". Firma numarası (company id) Paraşüt
   adresindeki sayıdır (`uygulama.parasut.com/<firma no>/...`).
3. **Vercel'e ortam değişkenlerini ekle** (Production; değerler yalnız
   sunucuda okunur, `.env.example`'da açıklamalı):

   | Değişken | Değer |
   |---|---|
   | `PARASUT_COMPANY_ID` | firma numarası (Asil yönetim panelinde bağlı Paraşüt hesabının firması) |
   | `KARAOKE_SYNC_SECRET`, `PANEL_URL` | Asil yönetim paneli bağlantısı (pinglerle aynı; §0): anahtar buradan alınır |
   | `PARASUT_CLIENT_ID`, `PARASUT_CLIENT_SECRET` | parola yedeği, 10 Aralık 2026'ya dek (§0); panel bağlantısı yoksa zorunlu |
   | `PARASUT_USERNAME`, `PARASUT_PASSWORD` | parola yedeği, 10 Aralık 2026'ya dek (§0); panel bağlantısı yoksa zorunlu |
   | `PARASUT_BASE_URL` | boş bırak (varsayılan `https://api.parasut.com`) |
   | `EARSIV_START_AT` | otomasyonun başladığı gün, ör. `23.10.2026` (İstanbul saatiyle o günün başı) |
   | `EARSIV_PAYMENT_ACCOUNT_ID` | isteğe bağlı: Paraşüt'teki "PayNkolay" kasa/banka hesabının numarası |
   | `EARSIV_MODE` | önce `draft` |

   `EARSIV_START_AT` zorunludur: yalnız bu andan **sonra ödenen** siparişler
   ve bu andan **sonra biten** karaoke saatleri otomatik faturalanır. Daha
   önce elle kesilmiş faturalar böylece iki kez kesilmez. Yalnız günü yaz:
   `23.10.2026` ya da `2026-10-23`, İstanbul saatiyle o günün 00:00'ı
   demektir. Günün ortasından başlatmak istersen saati ekle
   (`23.10.2026 14:00`, yine İstanbul saati); saat dilimiyle yazılmış bir an
   (`2026-10-23T00:00:00+03:00`) da olduğu gibi okunur. Kaydettikten sonra
   Faturalar → "Bağlantı ve çalışma" kartındaki "Başlangıç"ın beklediğin gün
   ve saat olduğuna bak. Tanımsızsa ya da gün okunamıyorsa (`31.02.2026`,
   `23/10/2026`) panel "ayar hatası" gösterir ve hiçbir şey yapılmaz.

   **Üretimde `15.10.2026`** (operatör, 22 Eki 2026): PayNkolay o gün
   canlıya geçti ve o günden beri sanal POS'la ödenen karaoke ve
   siparişlerin faturası kesilmemişti. Tarama son 10 günü okur
   (`SWEEP_DAYS`), bu yüzden geriye çekilen başlangıç en fazla 10 gün
   öncesini kapsar; daha eskisi elle kesilir. Bu kayıtların bir kısmının 7
   günlük süresi geçmiş olabilir: panel kırmızı gösterir, fatura yine kesilir
   (geç kesim usulsüzlük cezası doğurabilir, kesmemek daha ağırdır;
   muhasebeciye sor).

   Değişkenler girilip site yeniden yayına alınınca Faturalar → "Bağlantı
   ve çalışma" kartındaki **"Paraşüt bağlantısını sına"** düğmesine bas:
   site bir erişim anahtarı alır (Asil yönetim panelinden; 10 Aralık'a dek
   panel düşerse parolayla) ve firmayı okur, fatura kesmez. Anahtarın
   nereden geldiğini, ret gelirse neyin yanlış olduğunu söyler (değer
   göstermez).

   `EARSIV_PAYMENT_ACCOUNT_ID` verilirse fatura "peşin satış" olarak
   tahsilatıyla birlikte kaydedilir (`cash_sale`); verilmezse tahsilat
   Paraşüt'te elle eşleştirilir.
4. **Kargo firmalarını gir.** Panel → Faturalar → Kargo firmaları: her satıra
   `Ad | Ticaret unvanı | VKN`. "Ad", kargoya verirken "Kargo firması"
   kutusuna yazılan addır (Yurtiçi, Aras…). Unvan ve VKN firmanın vergi
   levhasından alınır; **uydurma değer yazılmaz**, VKN'nin kontrol hanesi
   denetlenir. Listede olmayan firmayla gönderilen kolinin faturası "elle
   kesilecek" olur.
5. **Taslak modu (`EARSIV_MODE=draft`): her fatura senin onayınla
   kesinleşir** (operatör, 22 Eki 2026: _"faturayı kes diyince kessin ama
   draftını bana göstersin, final sonra kesebilsin"_). Site faturaları
   Paraşüt'te **taslak** olarak hazırlar (kendiliğinden, ya da kartta
   "Faturayı kes" ile hemen); taslak kendiliğinden resmileşmez, müşteriye
   bir şey gitmez. Sipariş ya da rezervasyon sayfasındaki e-Arşiv kartı
   taslağı gösterir: alıcı, TCKN yer tutucusu, fatura adresi, satırlar (adet,
   KDV oranı, indirim, KDV dahil tutar), KDV dökümü, genel toplam ve
   Paraşüt'te nerede olduğu (Satışlar > Faturalar, açıklaması
   "L'Affogato #10234" ya da "Karaoke krk-…"; "Paraşüt'ü aç" firmanın
   sayfasını açar). Doğruysa **"Faturayı kesinleştir"**: o taslak bugünün
   tarihiyle e-Arşiv olur, numarası ve ETTN'si kayda yazılır, PDF müşteriye
   e-postayla gider. Kontrol edilecekler: müşteri adı, il/ilçe, satırlar,
   KDV oranları, indirim, kargo/kurye satırı, toplam, tahsilat hesabı.

   Yanlış bir şey görürsen:
   - **Ad, adres ya da bir satır:** taslağı Paraşüt'te düzelt, sonra
     panelde "Faturayı kesinleştir". Site Paraşüt'teki hâli kesinleştirir;
     tek şartı genel toplamın siparişin tutarıyla tutmasıdır (tutmazsa
     kesinleştirmez, taslağa dokunmaz, iki tutarı yazar).
   - **Dünden kalan taslak:** e-Arşiv kesinleştiği günün tarihini taşır.
     Site eski tarihli taslağı kendiliğinden silmez (Paraşüt'te
     düzelttiğin bir taslak olabilir), kesinleştirmeyi reddedip söyler:
     **"Taslağı yenile"** (taslak silinir, siparişten bugünün tarihiyle
     yeniden hazırlanır; Paraşüt'te yaptığın değişiklikler gider) ya da
     tarihi Paraşüt'te bugüne çek.
   - **Faturayı Paraşüt'te kendin kestiysen:** "Paraşüt'te elle kestim" ile
     numarasını yaz; yoksa kayıt taslak kalır, panel uyarmaya devam eder.
   - **e-Arşiv işi hata verirse** (Paraşüt'ün nedeni kartta yazar) kayıt
     yine taslağa döner; düzeltip yeniden kesinleştir.

   Onay yalnız gördüğün taslak içindir: Paraşüt'te silinmiş bir taslağı
   site yeniden hazırlar ve yine senin onayını bekler. Bir taslağın
   kesinleştirilmesi yarıda kalırsa (Paraşüt yavaş) sonraki çalıştırma
   onu bitirir ve e-postayı gönderir. Bekleyen taslaklar Genel bakış'ta
   ("N taslak kesinleştirmeni bekliyor") ve Faturalar → Dikkat'te görünür.
6. **Canlı (`EARSIV_MODE=live`).** Her faturanın tek tek onaylanması
   istenmediğinde. Canlıda faturalar kendiliğinden kesinleşir; taslak
   durumundaki kayıtlar da sıraya girer: önceki günden kalan taslak silinip
   bugünün tarihiyle yeniden oluşturulur (e-Arşiv, resmileştiği günün
   tarihini taşır), sonra resmileştirilir.

Panelde ayar durumu: Faturalar → "Bağlantı ve çalışma" (mod, başlangıç, eksik
değişkenlerin **adları**, son çalıştırma). Değerler hiçbir ekranda görünmez.

## 2. Ne zaman kesilir

| Kaynak | Ne zaman | Son gün (VUK 231/5) | `shipment` |
|---|---|---|---|
| Mağaza kolisi (`fulfillment: shipping`) | "Kargoya ver" basılınca (`shippedAt`) | kargoya verilişten 7 gün | taşıyıcının unvanı + VKN + gönderi günü |
| Kurye (köşkün kendi kuryesi) | kuryeye verilince ya da tamamlanınca; ikisi de yoksa ödemeden 3 saat sonra | teslimden (yoksa ödemeden) 7 gün | şirketin kendi unvanı + VKN'si (kurye adı/TCKN gönderilmez) |
| Gel-al, masaya servis | hazır / servis edildi ya da tamamlandı; ikisi de yoksa ödemeden 3 saat sonra | teslimden (yoksa ödemeden) 7 gün | yok |
| Karaoke (ödenmiş) | rezervasyon saati bitince | saatin bitişinden 7 gün | yok |

Üç yol aynı işi yapar:

- **Kancalar:** sipariş ödenince, kargoya / kuryeye verilince ya da hazır
  olunca, tamamlanınca, iptal ve iadede `after()` ile yanıttan sonra o
  sipariş için en fazla 25 saniye. Siparişin akışını bekletmez, bozamaz.
- **Günlük cron** (`/api/cron/daily`, 09:00 İstanbul): son 10 günün ödenmiş
  siparişleri ve karaoke rezervasyonları, açık kayıtlar ve vadesi gelen her
  şey, en fazla 120 saniye. Karaoke faturası böylece ertesi sabah kesilir.
- **Panel:** Faturalar → "Şimdi çalıştır" (50 saniye), ya da kesim zamanı
  gelmiş tek bir kayıtta (kafe siparişi teslim edildi, koli kargoya verildi,
  karaoke saati bitti) sipariş / rezervasyon sayfasındaki fatura kartından
  **"Faturayı kes"**: yalnız o kaydı, ertesi sabahı beklemeden işler ve
  sonucu hemen söyler. Taslak modunda sonuç bir taslaktır (kartta görünür,
  "Faturayı kesinleştir" ile kesinleşir, §1 adım 5); canlıda fatura
  numarasıdır. Karaoke faturası saat bitmeden kesilmez: rezervasyon o ana
  kadar iptal ve iade edilebilir.

Her fatura için sıra: müşteri kaydı (e-postaya göre önbellekte; ad ya da adres
değişince güncellenir) → ürün kodları (`LAF-KAFE-10`, `LAF-MAGAZA-10`,
`LAF-MAGAZA-20`, `LAF-TESLIMAT-20`, `LAF-HIZMET-20`; yoksa oluşturulur) →
satış faturası → **toplam kontrolü** (Paraşüt'ün "Genel Toplam"ı siparişin
KDV dahil toplamıyla en fazla 0,01 TL farklı olabilir; tutmazsa taslak silinir,
kayıt "elle kesilecek: tutar tutmadı" olur, iki tutar yazılır) → (taslak
modunda burada durur) → e-Arşiv resmileştirme → fatura numarası ve ETTN →
PDF → müşteriye e-posta (`e-arsiv-fatura` şablonu, PDF ekli). Her Paraşüt
kimliği alındığı anda kaydedilir: yarıda kesilen bir çalıştırma kaldığı
yerden devam eder, aynı sipariş için ikinci fatura açmaz (yanıtı kaybolan
istekten sonra Paraşüt'te önce aranır).

Satırlar: her kalem kendi satış anındaki KDV oranıyla, birim fiyat KDV hariç;
promosyon indirimi kalemlere fişteki gibi orantılı dağıtılır ve satır
indirimi olarak yazılır; kargo/kurye bedeli kendi oranıyla ayrı satırdır.
Faturanın notu "Sipariş no: …"; koli faturasında "İrsaliye yerine geçer."
Karaoke faturasının tek satırının ürünü yalnız **"Hizmet"** (operatör, 22
Eki 2026: adında oda ya da KDV oranı yazmaz; oran faturanın KDV
sütununda). Satırın açıklaması işin cinsini ve süresini söyler, **tarih
yazmaz**: "Karaoke odası kullanımı, 2 saat"; geç iptalde köşkün tuttuğu pay
"Karaoke odası geç iptal bedeli, 2 saat". VUK 230/5 faturada işin cinsini
ve miktarını ister ("Hizmet" tek başına onu söylemez), hizmetin gününü
istemez: faturanın kendi tarihi vardır, hizmet günü rezervasyon kaydında
durur ve 7 günlük süre (VUK 231/5) ondan sayılır. Ürün kodu
`LAF-HIZMET-20`; eski adıyla açılmış "Karaoke odası (KDV %20)" ürünü
(`LAF-KARAOKE-20`) Paraşüt'te kullanılmadan kalır. Değişiklikten önce
hazırlanmış bir karaoke taslağı varsa "Taslağı yenile" ile yeni adla
hazırlanır.

## 3. Neler elle kalır ve neden

| Durum | Neden |
|---|---|
| Panelden girilen (kasada çalınan) sipariş | Belgesi kasanın ÖKC fişidir; fatura kaydı hiç açılmaz |
| Kurumsal fatura istenen sipariş | Artık elle değil: müşteri ödemede istediyse kendiliğinden (§10, şahıs şirketinin TCKN'si dahil); sonradan istediyse siparişin fatura kartından **"Fatura oluştur"** (§8), alıcı "Kurumsal". Sihirbaz yalnız VKN alır: sonradan istenen şahıs şirketi (TCKN) faturası "Elle kesilecek" ile Paraşüt'te kesilir |
| Cüzdanla, sıfır tutarla, panelden elle tahsil edilen ödeme | e-Arşiv'in ödeme şekli muhasebeciyle netleşmedi |
| Ödül kuponu (damga, kilometre taşı, davet) ya da tutarın tamamını karşılayan kupon | Faturada indirim mi ödeme aracı mı olacağı muhasebeciyle netleşmedi |
| Fatura kesilmeden iade yapılmış sipariş | Tutar ve belge muhasebeciyle |
| Satırında KDV oranı olmayan eski sipariş | Oran tahmin edilmez |
| Kargo firması listede yok / VKN eksik | Taşıyıcının VKN'si uydurulmaz |
| Fatura ili/ilçesi okunamadı | Faturalar'da adresi düzenle, "Yeniden dene" |
| Paraşüt toplamı tutmadı | Elle kes |
| 5 denemede kesilemedi | Son hata kayıtta; elle kes ya da sorunu giderip yeniden dene |

Elle kesilen faturanın numarası Faturalar'da "Paraşüt'te elle kestim" ile
girilir; kayıt "elle kesildi" olur ve bir daha otomatik kesilmez (olay
kaydına düşer).

**Faturadan sonra iade:** kesilmiş faturaya site dokunmaz. Sipariş "Faturalı
siparişte iade" dikkat işaretini alır, fatura kartında ve Faturalar'da
"iade faturası / gider pusulası gerekir" yazar; belge muhasebeciyle Paraşüt'te
düzenlenir, sonra Faturalar'daki satırda ya da fatura kartında **"İade
belgesini kestim"** ile belgenin numarası yazılır (23 Eki 2026). Bu, iadeyi
Dikkat'ten, Genel bakış'tan ve kenar çubuğundaki sayaçtan çıkarır ve
siparişin işaretini de kaldırır; siparişte "Dikkat işaretini kaldır" da
iadeyi numarasız kapatır. Önceden bu iade hiçbir yoldan kapanmıyordu: satır
Dikkat'te ve sayaçta sonsuza dek kalıyordu. Sonra yeni bir iade gelirse
satır yeniden işaretlenir (`refundNotedAt` > `refundHandledAt`). İade
belgesini site kesmez; Paraşüt'te hangi türde durduğu ve köşkün panelinin
onu nasıl görmesi gerektiği §9.3'te.

## 4. Günlük rutin

- **Genel bakış**'taki e-Arşiv satırı: son günü geçen (kırmızı), 2 gün içinde
  dolan, kesinleştirmeni bekleyen taslak, elle kesilecek, hata veren,
  faturalı siparişte iade, e-postası gitmeyen faturalar ve ayar hatası.
  Tıklayınca Faturalar → Dikkat. Taslak modunda her sabah: Dikkat'teki
  taslakları aç, kontrol et, "Faturayı kesinleştir".
- **Koli:** "Kargoya ver"den sonra sipariş sayfasındaki e-Arşiv kartında
  "Faturayı yazdır / indir" belirir (birkaç saniye; görünmezse sayfayı yenile
  ya da Faturalar → Şimdi çalıştır). Çıktı paketin içine konur, irsaliye
  yerine geçer. PDF her seferinde Paraşüt'ten taze alınır, tarayıcı
  Paraşüt'e yönlendirilmez.
- **Üye:** faturasını `/uye/hesap/siparislerim/<no>` sayfasından indirir
  (yalnız kendi siparişi; 5 dakikada en fazla 10 indirme).

## 5. Giden veri (KVKK)

Paraşüt'e giden: müşterinin adı (siparişteki ad), e-posta adresi, fatura
ili, ilçesi ve siparişteki adres metni (**telefon numaraları metinden
çıkarılır**), sipariş/rezervasyon numarası ve tarihi, kalemler, tutarlar,
KDV, ödeme tarihi ve aracısı (PayNkolay), kolide taşıyıcının unvanı ve VKN'si.
Gitmeyen: telefon, TCKN (alıcı vergi numarası alanına GİB'in nihai tüketici
yer tutucusu `11111111111` yazılır), kart bilgisi. Paraşüt KVKK Aydınlatma
Metni §14'te veri işleyen olarak adlıdır.

Sihirbazda kurumsal alıcı seçilirse (§8) Paraşüt'e kişinin adı yerine
şirketin unvanı, VKN'si ve vergi dairesi, varsa fatura e-postası gider;
şirketin VKN'si e-Fatura kutusunu öğrenmek için Paraşüt'e sorulur.
Müşteri ödemede kurumsal fatura isterse (§10) aynısı olur; şahıs şirketinde
vergi numarası sahibinin TCKN'sidir ve müşteri onu fatura için kendisi verir
(VUK m.230: faturada alıcının vergi numarası). Siparişte `orders."invoiceBuyer"`
sütununda durur; hiçbir günlüğe yazılmaz.

Sitede tutulan: `invoices` (kayıt başına durum, Paraşüt kimlikleri, il/ilçe/
adres, tutar, KDV dökümü; ad ve e-posta **tutulmaz**, gerektiğinde siparişten
okunur; sihirbazdan gelen kayıtta şirketin unvanı, VKN'si, vergi dairesi,
yazıldıysa fatura e-postası ve isteyen yöneticinin adresi:
`20261022220000_invoice_buyer.sql`), `invoice_contacts` (e-posta, şirkette
`vkn:<numara>` → Paraşüt müşteri numarası, adın kendisi değil yalnız
değişiklik izi), `invoice_state` (Paraşüt oturum
belirteci, Paraşüt'ün sırlarından türeyen anahtarla şifreli; ürün
numaraları; kargo firmaları; son çalıştırma). PDF saklanmaz.

## 6. Arıza

- **Asil yönetim paneli anahtar vermedi** (§0): 409 firma eşleşmedi
  (`PARASUT_COMPANY_ID`), 401 imza reddedildi (`KARAOKE_SYNC_SECRET` iki
  projede aynı mı, saat doğru mu), 503 panelde Paraşüt hesabı bağlı değil
  ("Paraşüt hesabını bağla") ya da yenileme düştü. Çalıştırma durur, kayıt
  yeniden denenecek kalır; neden kartta yazar. 10 Aralık'a dek 503/5xx'te
  parola yedeği devreye girer ve fatura kesilmeye devam eder; kart o zaman
  sarı uyarıyla panelin nedenini gösterir: 10 Aralık'tan önce giderilmeli.
- **Paraşüt girişi reddedildi** (parola yedeği, 10 Aralık'a dek):
  kullanıcı/parola/istemci bilgisi yanlış; çalıştırma durur, panelde ayar
  satırında görünür.
- **İstek sınırı (429):** istemci `Retry-After` kadar bekler (en fazla 60 sn);
  kalan iş sonraki çalıştırmaya kalır.
- **e-Arşiv işi hata verdi:** Paraşüt'ün hata satırları kayda olduğu gibi
  (maskeli) yazılır; sık görülen: "Alıcı il/ilçe adresi doldurulmalı" (adresi
  düzenle). 5 denemeden sonra elle. Taslak modunda bir kesinleştirme hata
  verirse kayıt taslağa döner ve neden kartta yazar.
- **Belirteç sorunu:** Paraşüt sırları değişirse eski (parola yolunun)
  belirteci okunamaz ve parola ile yeniden giriş yapılır; elle bir şey
  gerekmez. Panelden alınan anahtar yalnız bellekte durur.

## 7. Muhasebeciye açık sorular

1. **Nihai tüketici yer tutucusu:** TCKN vermeyen tüketiciye `11111111111`
   ile e-Arşiv kesmek uygun mu (GİB duyurusu, 2018)? TÜRMOB'un Ocak 2026
   bülteni bunu açıkça kabul ediyor: vergi mükellefi olmayan müşteri TCKN'sini
   paylaşmak istemezse alıcı numarası alanına `11111111111` girilebilir. Site
   bu yüzden TCKN sormaz (KVKK m.4 veri en aza indirme). Karaoke ve gel-al /
   masa faturasında alıcı adresi bilinmediği için il/ilçe hizmetin verildiği
   yer (Tuzla / İstanbul), sokak boş gider; müşteri adresini verirse kesimden
   önce "Fatura adresini düzenle" ile yazılır. Muhasebeciye teyit için
   bırakıldı.
2. **Köşkün kendi kuryesi:** e-Arşiv `shipment` bloğuna şirketin kendi
   unvanı ve VKN'si yazılıyor; kurye adı ve TCKN gönderilmiyor. Uygun mu?
3. **Ödül kuponu:** damga/kilometre taşı/davet kuponu faturada indirim mi,
   ödeme aracı mı (bugün panel "ödeme aracı" dökümü gösteriyor, Ödül Programı
   §18 ve Mobil Uygulama Koşulları "indirim olarak" diyor)? Netleşene kadar
   bu siparişler elle.
4. **Cüzdan ve sıfır tutar:** cüzdanla ödenen siparişte `payment_type` ne
   olmalı; tamamı kuponla ödenen (0 TL) sipariş için belge nasıl?
5. **Faturadan sonraki iade:** nihai tüketicide gider pusulası mı, iade
   faturası mı; kısmi iadede tutar?
6. **Karaoke:** fatura saatin bittiği günden itibaren 7 gün içinde (ertesi
   sabah) kesiliyor; günlük toplu fatura yerine rezervasyon başına fatura
   uygun mu? "gelinmedi" bilgisi satıra yazılmıyor (site bilmiyor).
7. **Koli faturası notu:** faturanın notuna "İrsaliye yerine geçer." yazılıyor;
   Paraşüt'ün internet satışı şablonu bunu kendisi basıyorsa tekrar mı olur?
   Gönderim saati (dakikasıyla) Paraşüt şablonunda görünüyor mu?
8. **Paraşüt'ün e-postası:** Paraşüt, API ile resmileşen e-Arşiv'i müşteriye
   kendisi de gönderiyor mu? Gönderiyorsa sitenin e-postası ikinci kopya
   olur; Paraşüt'te kapatılmalı.
9. **Yuvarlama:** satır KDV'si yarım kuruşta yukarı mı yuvarlanıyor? Toplam
   kontrolü 0,01 TL tolerans tanır; daha büyük farkta kayıt elle kesilir.

## 8. Siparişten fatura: sihirbaz ve e-Fatura (22 Ekim 2026)

Operatör: _"normal e-ticaret siparişlerinde de siparişin içinden fatura
oluşturabileyim ... bu fatura oluşturma sihirbazını da güzel oluştur"_ ve
_"e-Arşiv yerine e-Fatura yapabilir miyiz, biz hep e-Fatura çalışıyoruz"_.

**Nereden:** sipariş sayfasındaki fatura kartı → **"Fatura oluştur"**
(taslak varsa "Alıcıyı / adresi değiştir"), ya da Faturalar → satırın ⋯
menüsü. Sayfa: `/admin/siparisler/<id>/fatura` (`invoices` rolü: sahip ve
yönetici). Otomatik fatura kapalıyken (`EARSIV_MODE=off`) görünmez.

**Dört adım:**

1. **Alıcı:** *Bireysel* (nihai tüketici, siparişteki ad, TCKN yerine
   `11111111111`) ya da *Kurumsal* (ticaret unvanı, 10 haneli **VKN**, vergi
   dairesi). VKN GİB'in kontrol hanesiyle denetlenir; şahıs şirketinin
   TCKN'si alınmaz (KVKK: gerçek kişinin kimlik numarası sitede tutulmaz),
   o fatura "Elle kesilecek" ile Paraşüt'te kesilir. İsteğe bağlı **fatura
   e-postası**: PDF oraya gider (boşsa siparişteki adrese).
2. **Fatura adresi:** il (81 il), ilçe, adres. Siparişten okunan adres
   gelir; okunamadıysa sihirbaz sorar (bu durumda sipariş "elle" kalmaz).
3. **Satırlar:** siparişin satırları Paraşüt'e gidecekleri gibi (satış
   anındaki KDV oranı, satırlara dağıtılmış indirim, kargo/kurye ayrı
   kalem), KDV dökümü ve genel toplam. Burada değişmez.
4. **Özet:** alıcı, vergi bilgisi, adres, e-posta, belge türü, tutar ve ne
   olacağı. Düğme taslak modunda **"Taslağı oluştur"** (taslak zaten varsa
   "Taslağı yeniden oluştur"), canlı modda "Faturayı kes". Paraşüt'te bu
   sipariş için kesinleşmemiş bir satış faturası zaten varsa (taslak ya da
   hata veren bir çalıştırmanın bıraktığı) her durumda silinir ve sihirbazda
   yazılan alıcı ve adresle bugünün tarihiyle yeniden hazırlanır (satır
   işlemi `request`, 22 Ekim 2026): eskisi kalsaydı ilk hazırlandığı adres
   ve vergi dairesiyle kesinleşirdi. Yanıtı kaybolmuş bir oluşturma da önce
   hazırlandığı müşteri kaydının altında aranır; alıcı değiştiyse silinir,
   Paraşüt'te bir sipariş için iki satış kalmaz.

Sonra sipariş sayfasına dönülür; taslak kartta satır satır görünür ve her
taslak gibi **"Faturayı kesinleştir"** ile kesilir (§1 adım 5). Onay
kartın gösterdiği taslağa bağlıdır: arada başka bir sekmeden ya da
"Taslağı yenile" ile yeniden hazırlanmış (yeni Paraşüt kimliği) taslak
okunmadan kesinleşmez, sayfayı yenilemen istenir. Paraşüt süre içinde
yanıt vermezse panel "resmileştiriyor" demez: kayıt sıraya döner ve bir
sonraki çalıştırmada kaldığı yerden devam eder.

**Ne zaman kullanılabilir** (`invoiceWizardRefusal`): sipariş online ve
ödenmiş; iptal ya da iade edilmemiş; ödeme PayNkolay; ödül kuponu, cüzdan,
sıfır tutar, oranı olmayan eski sipariş değil; kolisi kargoya verilmiş
(e-Arşiv taşıyıcıyı yazar); fatura kesilmemiş, elle kesilmemiş, şu an
işlenmiyor ve resmileştirmesi başlamamış. Kullanılamıyorsa sayfa nedenini
yazar. `EARSIV_START_AT`'ten **önce** ödenmiş sipariş de sihirbazla kesilir
(kayıt `requestedBy` ile işaretlenir ve tarama onu kapsam dışı saymaz);
yasal son günü yine teslimden 7 gündür, geçmişse kart kırmızı yazar. Kafe
siparişi sihirbazdan istenince teslimi ya da 3 saati beklemez.

**e-Fatura mı e-Arşiv mi:** kesinleştirme anında şirketin VKN'si Paraşüt'e
sorulur (`GET e_invoice_inbox_checks?tax_number=&issue_date=`, her
seferinde; kayıt önbelleğe alınmaz, şirket her gün kaydolabilir ya da hesabını
kapatabilir; 1 Aralık 2026'ya dek eski `e_invoice_inboxes` kullanılıyordu, §10):

- **GİB'de e-Fatura kullanıcısı:** `POST e_invoices`, senaryo **TEMELFATURA**
  (`basic`; alıcı ticari faturadaki gibi reddedemez), alıcı kutusu en son
  kaydedilen adres. e-Fatura'da internet satışı ve gönderi bloğu yoktur.
  GİB faturayı şirketin kutusuna kendisi ulaştırır: sitenin e-postası
  **gitmez**, kart "e-Fatura: alıcının GİB kutusuna gitti" yazar, "E-postayı
  yeniden gönder" çıkmaz. PDF yine "Faturayı yazdır / indir"de.
- **Değilse:** e-Arşiv, alıcı vergi numarası şirketin VKN'si ve vergi
  dairesiyle; PDF fatura e-postasına (yoksa siparişteki adrese) gider.

Bireysel alıcıya e-Fatura kesilmez: nihai tüketicinin e-Fatura kutusu
yoktur, belgesi e-Arşiv'dir (VUK GT 509: e-Fatura yalnız GİB'e kayıtlı iki mükellef arasında düzenlenir, LEGAL-REDLINES "Her fatura elektronik"). "Biz hep
e-Fatura çalışıyoruz" alışılmış durum için: şirketler arası faturalar
Paraşüt'te zaten e-Fatura olarak kesilir; sihirbaz bunu online siparişe
getirir.

Paraşüt'teki müşteri kaydı şirkette VKN'ye göre tutulur (`vkn:<numara>`):
aynı kişinin bireysel ve kurumsal faturası ayrı kayıtlara gider. Paraşüt'te
başka bir alıcı için hazırlanmış taslak (alıcı sonradan değişti) asla
olduğu gibi kesinleşmez: kuyruk onu yeni alıcıyla yeniden hazırlar,
"Faturayı kesinleştir" ise "Taslağı yenile" der. Olay
kaydına şirketin unvanı ve VKN'si, il ve ilçe yazılır; e-posta ve adres
metni yazılmaz.

Kod: `src/lib/invoice/order-request.ts` (sihirbazın okuduğu her şey),
`store.ts` `requestOrderInvoice`, `invoice-core.ts` (`buyerOf`,
`invoiceWizardRefusal`, `eInvoiceBody`, `pickEInvoiceInbox`), `run.ts` (5.
adım), `src/app/admin/faturalar/actions.ts` `createOrderInvoiceAction`,
`src/components/admin/invoice-wizard.tsx`. Testler:
`tests/invoice-core.test.ts`, `tests/invoice-run.test.ts`,
`tests/invoice-wizard-action.test.ts`,
`tests/db-integration-invoices.test.ts` ("the invoice wizard's request").

**Muhasebeciye:** (10) e-Fatura senaryosu TEMELFATURA mı TİCARİFATURA mı
olmalı? Bugün temel. (11) e-Fatura'ya kesilen online siparişin notunda
"Sipariş no" yeterli mi?

## 9. Panel bu kayıtları okur (23 Ekim 2026)

Köşkün paneli (ladmin.laffogato.net, `RiosenBeq/lafmaliyet`) aynı Paraşüt
firmasından **gider faturalarını** (`purchase_bills`) ve **gelen
e-Faturaları** okur. Denetimde iki projenin de aynı beş değişkeni
(`PARASUT_CLIENT_ID`, `_SECRET`, `_USERNAME`, `_PASSWORD`, `_COMPANY_ID`)
tanımladığı görüldü; değerler okunamadığı için firmanın aynı olduğu
doğrulanamadı. Vercel'de iki projenin `PARASUT_COMPANY_ID`'si yan yana
karşılaştırılmalı; kullanıcılar ayrı olmalı (§1 adım 1), firma aynıdır.

Panel sitenin açtığı kayıtları kendi gideri ya da tedarikçisi sanmasın diye
burada sitenin Paraşüt'e **tam olarak** ne yazdığı durur. Kaynak kod
(`src/lib/invoice/`), alan adları Paraşüt API v4 şartnamesi
(`github.com/parasutcom/api-doc`, `spec/swagger.yaml`, 5d48af8; aynı dosyayı
apidocs.parasut.com gösterir; `tests/_support/parasut-fields.ts`). Bu
bölümdeki kod gerçeklerini `tests/earsiv-panel-records.test.ts` tutar.

### 9.1 Sitenin attığı istekler (tam liste)

| İstek | Ne zaman |
|---|---|
| `POST /oauth/token` | giriş ve oturum yenileme |
| `GET contacts?page[size]=1` | "Paraşüt bağlantısını sına" (yazmaz) |
| `POST contacts`, `PUT contacts/{id}` | müşteri kaydı yoksa açılır; ad, adres ya da şirket bilgisi değişince güncellenir |
| `GET products?filter[code]=`, `POST products` | faturanın ürün kodu Paraşüt'te yoksa bir kez açılır |
| `POST sales_invoices` | satış faturası (taslak) |
| `GET sales_invoices/{id}?include=active_e_document`, `GET sales_invoices?filter[contact_id]=&filter[issue_date]=` | okuma; yanıtı kaybolan oluşturmayı arama |
| `DELETE sales_invoices/{id}` | **yalnız resmileşmemiş taslak** (tutar tutmadı, "Taslağı yenile", alıcı değişti, sipariş kapsam dışı kaldı) |
| `GET e_invoice_inbox_checks?tax_number=&issue_date=` | yalnız kurumsal alıcıda (sihirbaz ya da ödemede istenen kurumsal fatura, §10), kesinleştirirken |
| `POST e_archives` ya da `POST e_invoices` | resmileştirme |
| `GET trackable_jobs/{id}` | resmileştirme işinin sonucu |
| `GET e_archives/{id}/pdf`, `GET e_invoices/{id}/pdf` | PDF (e-posta, "Faturayı yazdır / indir", üye indirmesi) |

Site **hiç** dokunmaz: `purchase_bills` (gider faturası; okumaz da),
`sales_invoices/{id}/cancel` (iptal), `item_type: "refund"` olan hiçbir
belge, `item_categories`, `tags`, ayrı tahsilat isteği (`payments`).
Tahsilat yalnız `EARSIV_PAYMENT_ACCOUNT_ID` verilince faturanın kendi
`cash_sale` alanlarıyla, aynı istekte yazılır.

### 9.2 Kayıt kayıt ne oluşur

**Müşteri (`contacts`), `contactAttributes`:**

- `account_type: "customer"`: **her zaman**, açarken de güncellerken de.
  Site tedarikçi (`supplier`) kaydı açmaz.
- `contact_type`: bireyselde `person`, sihirbazdaki kurumsal alıcıda
  `company`.
- `name`: bireyselde siparişteki ad (boşsa "Nihai tüketici"), kurumsalda
  ticaret unvanı. Sabit bir ek ya da kod yok.
- `tax_number`: bireyselde `11111111111` (nihai tüketici yer tutucusu),
  kurumsalda VKN; `tax_office` yalnız kurumsalda.
- `email` (yalnız gerçek bir adres), `address`, `district`, `city`,
  `country: "Türkiye"`, `is_abroad: false`. Telefon, TCKN, IBAN, kategori
  (`category`), `short_name` gönderilmez.
- Sitede e-postaya (kurumsalda `vkn:<numara>`) göre önbelleklenir; e-postası
  olmayan sipariş her faturada yeni bir müşteri kaydı açar.

**Ürün (`products`), `productBody`:** kod hep **`LAF-`** ile başlar:
`LAF-KAFE-10` "Kafe siparişi (KDV %10)", `LAF-MAGAZA-10` / `LAF-MAGAZA-20`
"Mağaza ürünü (KDV %…)", `LAF-TESLIMAT-20` "Kargo / kurye bedeli (KDV %20)",
`LAF-HIZMET-20` "Hizmet" (karaoke; eski `LAF-KARAOKE-20` "Karaoke odası
(KDV %20)" kullanılmadan kalır). `vat_rate`, `unit: "Adet"`,
`currency: "TRL"`; alış fiyatı, stok takibi, kategori yok.

**Satış faturası (`sales_invoices`), `salesInvoiceBody`:**
`item_type: "invoice"` (hiçbir zaman `refund`, `cancelled`, `estimate`);
`description` sabit işaret: `L'Affogato #10234` ya da `Karaoke krk-…`;
`order_no`, `order_date`; `invoice_note` "Sipariş no: 10234." (kolide
"… İrsaliye yerine geçer."), karaokede "Karaoke rezervasyonu: krk-…";
`issue_date` = `due_date` = kesildiği gün; `currency: "TRL"`; alıcının
vergi numarası ve fatura adresi; varsa `cash_sale`, `payment_account_id`,
`payment_date`, `payment_description: "PayNkolay"`. İlişkiler: `contact`
(yukarıdaki müşteri), `details` (satırlar, her biri bir `LAF-` ürünüyle).

**e-Belge:** satış faturasının `active_e_document`'ı.

- `e_archives` (bireysel ve e-Fatura kullanıcısı olmayan şirket):
  `internet_sale` (`url`, `payment_type: "KREDIKARTI/BANKAKARTI"`,
  `payment_platform: "PayNkolay"`, `payment_date`) ve kolide / kuryede
  `shipment`. e-Arşiv'in yönü yoktur, GİB'e raporlanır, kimsenin gelen
  kutusuna düşmez.
- `e_invoices` (GİB'de kayıtlı şirket): `scenario: "basic"`, `to` = alıcının
  kutusu. Paraşüt'te **giden** (`direction: "outbound"`, `from_vkn` köşkün
  VKN'si) bir e-Fatura'dır.

### 9.3 İade ve iptal: site belge kesmez

Sitenin kodunda iade ya da iptal belgesi oluşturan bir istek **yoktur**.
Faturası kesilmiş siparişte sonradan iade olursa site yalnız işaret koyar
(§3 "Faturadan sonra iade"); iade belgesini operatör ya da muhasebeci
Paraşüt'te **elle** keser, sitede yalnız numarası (`refundDocNo`, "İade
belgesini kestim") tutulur. Belgenin Paraşüt'teki türü onu nasıl açtığına
bağlıdır (Paraşüt kullanım kılavuzu "İade faturası oluşturmak" ve
"Elektronik faturada iptal / iade işlemleri"; parasut.com buradan
açılamadı, arama sonuçlarındaki metinlerden okundu):

- **Önerilen yol: sitenin satış faturasında "Düzenle ▾ → İade oluştur".**
  Paraşüt bu iadeyi **Giderler > Gider listesi**ne kaydeder: API'de
  `purchase_bills`, `item_type: "refund"` (satış iadesi), `supplier`
  ilişkisi sitenin açtığı **müşteri** kaydıdır (`account_type: "customer"`),
  satırlar aynı `LAF-` ürünleriyle gelir. Panelin "eksi tutarlı tedarikçi
  faturası" olarak gördüğü belge budur. İade kalemleri ve tutarı
  muhasebeciyle (nihai tüketicide gider pusulası mı iade faturası mı, §7
  soru 5).
- **e-Arşiv'i 7 gün içinde iptal** ("Düzenle ▾ → İptal et"): satış faturası
  `item_type: "cancelled"` olur (API'de `DELETE sales_invoices/{id}/cancel`),
  gider tarafında kayıt açılmaz. Site iptal etmez ve iptali görmez:
  kesilmiş faturanın durumunu bir daha okumaz, kayıt sitede "kesildi"
  kalır; siparişin iadesi §3'teki gibi kapatılır.
- **e-Fatura kesilmiş şirketin iadesi:** TEMELFATURA reddedilemez; alıcı
  kendi iade e-Faturasını keser (`invoice_type_code: "IADE"`). Paraşüt'te
  **gelen** e-Fatura olarak düşer (`direction: "inbound"`, `from_vkn` =
  alıcının VKN'si, yani sitenin kurumsal müşteri carisindeki
  `tax_number`). Panel onu iki yoldan görür:
  - Paraşüt'te içeri alınırsa `purchase_bills`'te; iade (`item_type:
    "refund"`) olarak kaydedilmelidir.
  - İçeri alınmasa da `GET e_invoices` listesinde. Bu liste ucu v4
    şartnamesinde yoktur ama çalışır: panel gelen e-Faturaları onunla okur
    (lafmaliyet `src/server/parasut/einvoice.ts`, canlı denemeyle 20 Ekim
    2026; yalnız `sort=-issue_date` kabul eder, süzgeç almaz). İçeri
    alınmamış iade e-Faturası orada `relationships.invoice` boş bir
    kayıttır: `supplier` ilişkisi ve `LAF-` ürün kodu yoktur, satırları
    yalnız imzalı UBL'dedir ve alıcının kendi adlarını taşır. §9.4'ün ilk
    üç kuralı bu kayda uygulanamaz; onu kural 5 ayırır.

### 9.4 Panel bunları nasıl ayırt eder

1. **`purchase_bills` içinde `item_type: "refund"` gider değildir.**
   Paraşüt'ün modelinde gider tarafındaki iade, bir satışın iadesidir
   (alış iadesi tersine Satışlar > Faturalar'a düşer). `refund` kayıtlar
   giderden değil, ayrı (satış iadesi, gelirden düşüm) sayılmalıdır.
   Liste **süzülmeden** okunmaya devam etmeli. Panel Paraşüt'te iptal
   edilen faturayı iki yoldan görür: listede `item_type: "cancelled"`
   gelen kayıt ve listede artık görünmeyen kayıtlarının tek tek yeniden
   okunması (`GET purchase_bills/{id}`; lafmaliyet `shouldImport`,
   `retire`). Liste en yeni kaydın tarihinden ~75 gün geride durur
   (eşitleme penceresi). Listede görünmeyen kayıt yalnız bu pencere
   içindeyse ve yalnız yarıda kalıp sürdürülmemiş tam bir turdan sonra
   yeniden okunur; pencereden eski kayıtlardan yalnız ödenmemiş olanlar;
   ikisi birlikte çalıştırma başına en çok 8 kayıt. Paraşüt'ten açtığı
   kaydı siler, Excel'den ya da elle girilmiş kaydın bağını çözüp kontrol
   notu düşer. İptal edilen faturanın varsayılan listede gelip gelmediği
   doğrulanmadı. `filter[item_type]=purchase_bill` penceredeki iptali ve
   `refund` kayıtların güncellenmesini yalnız bu dar yeniden okumaya
   bırakır; kullanılmamalıdır. Pencereden eski, ödenmiş bir kaydın iptalini
   (bütün `refund`'lar ödenmiş açılır) günlük eşitleme süzgeçle de
   süzgeçsiz de görmez. Görmenin yolları:
   - panelin "Tarihten eşitle" düğmesi, kayıttan önceki bir tarihle
     (iptal listede görünmüyorsa tur tek çalıştırmada bitmeli: yarıda
     kalıp sürdürülen turda yeniden okuma yoktur);
   - "Oturumu sıfırla"dan sonraki eşitleme: pencereyi
     `PARASUT_SYNC_FROM`'a ya da (boşsa) bu yılın başına çeker; boşken
     yılın ilk aylarında daraltır ve önceki yılın kaydına ulaşmaz. Bu
     tur da, iptal listede görünmüyorsa, tek çalıştırmada bitmeli;
   - Tedarikçiler'deki "Geçmiş faturaları al": o tedarikçinin listesini
     baştan okur, yeniden okuması yoktur (iptal listede görünüyorsa).
2. **Karşı tarafın `account_type`'ı.** `supplier` ilişkisindeki cari
   (`include=supplier`) `account_type: "customer"` ise tedarikçi değildir.
   Sitenin açtığı her cari `customer`'dır; panelin tedarikçi listesi
   `GET contacts?filter[account_type]=supplier` ile alınırsa bunlar hiç
   gelmez.
3. **Ürün kodu `LAF-`.** Satırındaki ürünün kodu `LAF-` ile başlayan belge
   sitenin bir satışından türemiştir (`include=details.product`).
4. **Satış faturaları.** Site yalnız `sales_invoices` yazar; açıklaması
   `L'Affogato #…` ya da `Karaoke …` ile başlar. Sitenin e-Fatura'ları
   `outbound`'dur; gelen e-Fatura okuması `inbound` ile sınırlıysa sitenin
   hiçbir belgesi oraya girmez. Sitenin satışından doğan tek `inbound`
   belge kurumsal alıcının iade e-Faturasıdır (kural 5).
5. **Gelen iade e-Faturası (`GET e_invoices`, `invoice_type_code:
   "IADE"`).** İade faturasını malı geri veren keser: köşke gelen bir
   `IADE`, köşkün sattığı bir şeyin iadesidir, tedarikçi gideri değildir.
   `from_vkn` sitenin bir carisinin `tax_number`'ı ise (cari `account_type:
   "customer"`; `GET contacts?filter[tax_number]=…`) belge sitenin
   satışının iadesidir. Panel onu gider olarak açmamalı ya da açtığı kaydı
   satış iadesi (gelirden düşüm) olarak ayırmalıdır. Site kurumsal alıcıya
   §8'den beri e-Fatura kestiği için bu belge artık gelebilir.

### 9.5 Siteye ayrı bir etiket: öneri, uygulanmadı

Paraşüt buna izin verir: v4'te `contacts` ve `products` bir
`relationships.category` alır (`item_categories`, `category_type: "Contact"`
ya da `"Product"`); `tags` yalnız satış ve gider faturalarında vardır,
carinin `code` alanı yoktur. Sabit bir kategori ("L'Affogato site") bu
yüzden mümkündür, ama bugün eklenmedi:

- Ayırt etmek için gerekmiyor: `account_type: "customer"`, `LAF-` kodu ve
  `item_type: "refund"` yukarıdaki kuralları zaten verir. Asıl sorunlu
  belge iadedir: operatörün elle açtığı `purchase_bills` kaydı ya da
  kurumsal alıcının gelen iade e-Faturası (kural 5). İkisini de site
  yazmaz; carinin ya da ürünün kategorisi onları işaretlemez.
- Yeni bir istek ve yetki ister (kategoriyi bulmak ya da açmak), canlı
  bilgi olmadan burada sınanamaz.
- 15 Ekim'den beri açılmış cariler ve ürünler işaretsiz kalır: ürünler bir
  kez açılıp önbelleğe alınır, cariler yalnız değişince güncellenir; geriye
  dönük işaret her kayda ayrı `PUT` ister. `PUT` her seferinde kategoriyi
  yazarsa muhasebecinin elle verdiği kategoriyi ezer.

Gerekirse ayrı bir PR: operatör kategoriyi Paraşüt'te elle açar (tür
Müşteri / Ürün), numarası bir ortam değişkeniyle verilir, site onu yalnız
yeni cari ve ürün açarken (`POST`) gönderir.

## 10. Ödemede kurumsal fatura ve e-Fatura (EF1, 30 Kasım 2026)

Sahip (30 Kas 16:14): _"zaten e-Arşiv kesiyor, ben e-Fatura kesmesini
istiyorum mümkünse"_. Yasal kural değişmedi: e-Fatura yalnız alıcı GİB'de
e-Fatura kullanıcısıysa (şirket ya da kayıtlı şahıs şirketi) kesilir;
bireysel müşterinin belgesi e-Arşiv'dir (VUK GT 509, §8). §8'in sihirbazı
bunu panelden yapıyordu; artık müşteri ödemede kendisi ister.

**Nerede istenir:**

- **Web** (`/odeme`, 1. adım Teslimat): "Kurumsal fatura istiyorum (isteğe
  bağlı)" kutusu. İşaretlenince altı alan açılır: şirket unvanı, VKN / TCKN,
  vergi dairesi, fatura adresi, ilçe, il. 2. adımda teslimat özetinin altında
  "Kurumsal fatura: <unvan> · VKN <numara>" görünür. Kutu işaretli değilse
  form bu alanları hiç göndermez.
- **Uygulama** (`POST /api/mobile/v1/orders`): isteğe bağlı `corporateInvoice`
  nesnesi (`docs/API-MOBILE.md` §3). Eski uygulama sürümünün gövdesi aynen
  kabul edilir ve "kurumsal fatura yok" demektir.

**Kurallar** (tek kopya `src/lib/invoice/corporate.ts`; tarayıcı yazarken,
sunucu yeniden denetler): unvan 3-200 karakter; vergi numarası 10 haneli VKN
(GİB kontrol hanesi) ya da 11 haneli TCKN (iki kontrol hanesi, ilk hane 0
değil, `11111111111` değil), boşluk / nokta / tire atılır; vergi dairesi
("V.D." eki atılır); il 81 ilden biri (yazım resmîye çevrilir: "istanbul" →
"İstanbul"); ilçe; adres 5-300 karakter. Biri tutmazsa sipariş açılmaz, web
o alanı gösterir, uygulama 400 `invalid_body` ve Türkçe ileti alır.

**Sipariş:** `orders."invoiceBuyer"` (jsonb, varsayılan `'{}'`;
`db/migrations/20261130220000_order_invoice_buyer.sql`, yalnız sütun ekler,
tekrar koşulabilir, hiçbir satırı değiştirmez). Kurumsal fatura istenmeyen
siparişin INSERT'i bu sütunu hiç yazmaz: satır eskisiyle bayt bayt aynıdır.
Kart reddedilip yeniden denenince eski bekleyen sipariş yalnız kurumsal
fatura bilgisi de aynıysa yeniden kullanılır (`src/lib/checkout/reuse.ts`);
değiştiyse yeni sipariş açılır.

**Fatura:** plan (`planOrderInvoice`) siparişteki şirketi `buyer` olarak,
fatura adresini `billing` olarak taşır (kolide de: koli teslimat adresine
gider, fatura şirketin adresine kesilir). Tarama bunu kayda yazar
(`buyerKind: "company"`, unvan, numara, vergi dairesi, il/ilçe/adres):
panelin fatura kartı, listesi ve sihirbazı şirketi gösterir; TCKN'li alıcı
"TCKN …" diye yazılır. Sihirbazda bir kişinin seçtiği alıcı
(`requestedBy`) her zaman önce gelir; tarama onu ezmez. Sonrası §8'deki
gibi: müşteri kaydı `vkn:<numara>` anahtarıyla (VKN'de `company`, 11 haneli
TCKN'de `person`, aşağıda); satış faturası şirketin vergi numarası ve
dairesiyle; kesinleştirirken
`GET e_invoice_inbox_checks?tax_number=<numara>&issue_date=<bugün>`:

| Kutu sorgusu | Sonuç |
|---|---|
| Kutu var (GİB'de e-Fatura kullanıcısı) | **e-Fatura** (`POST e_invoices`, TEMELFATURA, kutuya). Sitenin e-postası gitmez |
| Boş liste (kayıtlı değil, ya da hesabı o tarihte kapanmış TCKN) | **e-Arşiv**, alıcı şirket (vergi numarası, dairesi, adresi); PDF siparişteki e-postaya |
| Sorgu sonuçsuz: her 4xx (ör. modül yok 403, hesabı kapanmış VKN 422) ve 5xx, 429, yanıt yok, liste olmayan ya da adressiz yanıt | **Ne e-Arşiv ne e-Fatura.** Kayıt "yeniden denenecek" olur (5, 15, 60, 180 dk), sorgu her denemede yeniden sorulur; **5** denemede "elle kesilecek" (`manualCode: attempts`). Panel satırı nedeni yazar: "e-Fatura kutusu sorgulanamadı (Paraşüt durum=…)", varsa Paraşüt'ün kendi nedeni |
| Oturum (anahtar) ya da çalıştırmanın süresi | Her yerdeki gibi: çalıştırma durur, kayıt sonra sürer |

**Neden sorgu düşünce e-Arşiv yok (1 Aralık 2026, bağımsız inceleme):**
iki e-Fatura kullanıcısı arasında e-Fatura zorunludur; e-Arşiv düzenlenmemiş
sayılır (VUK 509 GT, VUK 353 özel usulsüzlük) ve alıcı KDV'yi indiremez. Bu
yüzden yalnız Paraşüt'ün **başarılı** "kayıtlı değil" yanıtı e-Arşiv yapar.
Bu, 22 Ekim'den beri sihirbazın davranışıdır (§8) ve sihirbazda şirket
yapılmış siparişler için de aynen sürer. Yasal süre 7 gündür; 5 deneme
yaklaşık 4,5 saat sürer, kalan süre kişinindir (panel son günü gösterir).

**Uç (1 Aralık 2026):** Paraşüt `e_invoice_inboxes`'ı kullanımdan kaldırdı
(devhub.parasut.com, `listEInvoiceInboxes` "kullanımdan kalktı"); yerine
`e_invoice_inbox_checks` aynı kutuları döner ve GİB'in hesap kapatma
listesini (UserTempList) belge tarihine göre uygular: hesabı kapanmış TCKN
için boş liste (e-Arşiv), hesabı kapanmış VKN için 422 (kişiye). Parametre
`tax_number` belgede "Alıcının VKN'si veya TCKN'si"; `issue_date` belgenin
tarihidir (canlıda kesinleştirme bugünün tarihiyle olur).

**TCKN (şahıs şirketi):** Paraşüt'ün müşteri kaydında `tax_number`
"Vergi numarası/TC kimlik no", `contact_type` `person` ya da `company`;
belge türü numaranın uzunluğuna bağlayan bir kural yazmaz, ad/soyad alanı
yoktur (yalnız `name`). Güvenli taraf: 11 haneli numara `person` gönderilir
(bugün her nihai tüketici e-Arşiv'i canlıda böyle kesiliyor), 10 haneli VKN
`company` (§8). Canlıda henüz TCKN'li bir kurumsal fatura kesilmedi: ilkinin
panelde kesildiği ve PDF'te unvanın doğru göründüğü denetlenmeli; Paraşüt
reddederse kayıt 5 denemede kişiye kalır.

Günlüğe vergi numarası, unvan, ad ve adres yazılmaz; kayıttaki neden yalnız
HTTP durumunu ve Paraşüt'ün maskelenmiş nedenini taşır.

**Kurumsal fatura istenmeyen sipariş:** hiçbir şey değişmedi. Kutu sorgusu
yapılmaz; alıcı nihai tüketici (`11111111111`), e-Arşiv, PDF siparişteki
e-postaya. Saklanan değer kuraldan geçmiyorsa (ör. kontrol hanesi yanlış)
sipariş de böyle faturalanır: yarım dolu kurumsal fatura kesilmez.

**Paraşüt'te gereken:** e-Fatura kesmek için Paraşüt hesabında **e-Fatura
kullanıcılığı (GİB'e e-Fatura mükellefi kaydı ve Paraşüt'te e-Fatura
modülü)** açık olmalı. Kapalıysa kutu sorgusu ya da `e_invoices` reddedilir:
iki durumda da kayıt yeniden denenir ve 5 denemede "elle kesilecek" olur
(kart Paraşüt'ün nedenini yazar); kendiliğinden e-Arşiv kesilmez. Sahip 30 Kasım'da hesapta e-Fatura modülünün
açık olduğunu bildirdi. §8 (22 Eki) ile panel zaten e-Fatura kesebiliyor
olmalıydı; canlıda bir e-Fatura kesildiği bu değişiklikte doğrulanmadı
(canlı Paraşüt'e deneme faturası kesilmez): ilk kurumsal siparişin faturası
panelde e-Fatura olarak görünmeli.

**Sınanması:** `npm run test:efatura` (`tests/efatura/`; CI'da da koşar, `test:parasut` ile):
sahte Paraşüt ve bellekte veritabanıyla e-Fatura / e-Arşiv dallanması
(kayıtlı şirket, TCKN'li şahıs şirketi, taslak modu, kayıtlı olmayan şirket,
sonuçsuz sorgu (403, 422, 429, 503, yanıtsız, bozuk yanıt) e-Arşiv'e
düşmez, 5 denemede kişiye; kapanmış VKN'nin nedeni; yanıtsız sorgudan sonra
e-Fatura; sihirbazda şirket yapılmış sipariş, kurumsal alan yok, bozuk saklı değer, `{}`, sihirbazın
önceliği), VKN / TCKN ve alan kuralları, web formu, kart yeniden denemesi,
plan, mobil sözleşme (eski gövde aynen kabul, yeni alanın iletileri).
Göç: `npm run test:goc` (gerçek Postgres'e karşı da).

**10 Aralık:** bu değişiklik Paraşüt bağlantısına dokunmaz (§0). Asil
yönetim panelinden anahtar alınıyor; panel bağlantısı tanımlıyken zorunlu
Paraşüt değişkeni yalnız `PARASUT_COMPANY_ID`. 10 Aralık 00:00'dan sonra
parola yolu kodda hiç kullanılmaz, bu yüzden `PARASUT_USERNAME` /
`PARASUT_PASSWORD` silinince e-Arşiv ve e-Fatura **durmaz**. Durdurabilecek
olan panelin Paraşüt bağlantısının düşmesidir (Faturalar → "Paraşüt
bağlantısını sına").

### 10.1 Kalanlar (1 Aralık 2026; EF1 sonrası)

Sahip 1 Aralık'ta e-Fatura işinin laffogato.net e-ticareti için yeterli olduğunu, üzerinde daha fazla durulmamasını
söyledi. Açık kalanlar, öncelik sırasıyla:

1. **İlk gerçek kurumsal sipariş:** panelde faturanın e-Fatura (kutu kayıtlıysa) ya da e-Arşiv (kayıtlı değilse)
   kesildiğine, PDF'te unvan ve vergi numarasının doğru göründüğüne bakılır. Canlıda ne yeni kutu sorgusu ucu
   (`e_invoice_inbox_checks`) ne de TCKN'li (şahıs şirketi) kurumsal fatura denendi. Ters giderse kayıt 5 denemede
   "elle kesilecek" olur: yanlış e-Arşiv kesilmez.
2. **Uygulama deposu:** `docs/API-MOBILE.md` değişti (`POST /orders` isteğe bağlı `corporateInvoice`); belge
   uygulama deposuna (lafmobil) kopyalanır ve oradaki `RECONCILED` özeti güncellenir. Uygulama alanı kullanmaya
   başlayana dek hiçbir şey değişmez.
3. **Hukuk metinleri:** Mesafeli Satış Sözleşmesi hâlâ "kurumsal bilgiyi e-postayla bildirin" ve "e-Arşiv olarak
   düzenlenir" diyor; KVKK metni şahıs şirketi TCKN'sinin ödemede alınmasını anmıyor. Avukat okumasıyla güncellenir
   (kod değişmez).
4. **Panel sihirbazı yalnız VKN alıyor** (22 Eki KVKK kararı): sonradan istenen şahıs şirketi (TCKN) faturası
   Paraşüt'te elle kesilir.
5. **10 Aralık'tan sonra:** Vercel `laffogato` projesinden `PARASUT_USERNAME` ve `PARASUT_PASSWORD` silinir (yukarıda:
   silinince fatura kesimi durmaz).
