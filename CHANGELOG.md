# Sürüm notları

Site (laffogato.net) ve Asil yönetim paneliyle konuşan uçlar için kullanıcıya dönük değişiklikler. En yeni sürüm
üstte. Sürüm numarası `package.json`'daki `version` alanıdır; yönetim panelinde Ayarlar sayfasının altında görünür,
müşteri sayfalarında görünmez. Kural: kullanıcıya dönük her PR sürümü artırır ve buraya bir satır ekler (CLAUDE.md ›
Çalışma Kuralları).

## 0.10.0 (20 Aralık 2026)

- Karaoke ödemesini yarıda bırakan kişi karaoke sayfasına döndüğünde, takvimin üstünde yarım kalan rezervasyonunu görür: gün ve saat, bu saatin neden dolu göründüğü, ödemenin son saati ve "Ödemeyi tamamla" düğmesi (rezervasyonun kendi sayfasına götürür). Üye kendi rezervasyonunu, üyeliksiz misafir aynı tarayıcıdan yaptığı rezervasyonu görür; ödeme sayfası yeniden açılabildiği sürece (rezervasyondan sonraki 30 dakika). E-posta gönderilmez.
- Karaoke takviminde bugünün geçmiş saatleri artık "dolu" değil "geçti" yazar ve üstü çizilmez; dolu saatler eskisi gibi.
- Üyeliksiz yapılıp ödenen karaoke rezervasyonunun sayfasında üye olmanın ne kazandırdığı yazar (bilgiler formda hazır gelir, yeni rezervasyonlar hesapta durur, uygulama siparişlerinde damga) ve "Üye ol" ile "Uygulamayı indir" düğmeleri çıkar. Mevcut rezervasyon hesaba taşınmaz; sayfa bunu söyler.

## 0.9.0 (19 Aralık 2026)

- Barista paneli: kasa yetkisi olan üye (uygulamadaki barista, yetkiyi yönetim panelinde Kullanıcılar sayfası verir) artık sitede de damga verebilir. laffogato.net/barista'da üyenin uygulamadaki QR'ını kamerayla okutur ya da altındaki 8 karakteri yazar, damga sayısını (1-5) seçer; damga uygulamadaki kasa ekranıyla aynı kurallarla düşer (QR 2 dakika geçerli, tek kullanımlık, kendi koduna damga yok). Masa QR'ı okutulursa ekran bunu söyler, damga denemez. Oturumda verilen damgalar sayfada listelenir, sayfa kapanınca silinir.
- Barista siteye giriş yapınca doğrudan barista paneline gelir (Google ile girişte de); öbür üyeler eskisi gibi hesap sayfasına. Bir sayfadan girişe yönlendirilen barista o sayfaya döner. Hesap menüsünde ve hesap sayfasında baristaya "Barista paneli" bağlantısı görünür.

## 0.8.1 (4 Aralık 2026)

- Şubelerin açılış saatleri artık yalnız Asil yönetim panelinden değişir. Sitenin yönetim panelindeki Ayarlar › Saatler sekmesi Tuzla'nın ve Marina'nın haftasını gösterir ama kaydetmez; önceden Tuzla'nın saati iki yerden yazılabiliyor, son kaydeden geçiyordu.
- Panelden girilen saat sitenin yazılı metinlerine de yansır: sıkça sorulan sorular (arama motorlarına verilen hâli de), Tuzla Marina rehberi ve ziyaret sayfasının arama açıklaması. Yapay zekâ araçlarına verilen site özetleri saat yazmaz, ziyaret sayfasına yönlendirir. 1 Ocak kapanışı artık yalnız Tuzla köşkü için söylenir; panelde haftada kapalı bir gün varken sıkça sorulan sorular "tüm yıl hizmet veriyoruz" demez.
- Uygulamanın canlı durum bilgisi (Wi-Fi, gürültü, priz, not) bir günden eskiyse artık "bilinmiyor" görünür; Tuzla'da 23 Ekim'den kalma bilgi bugünün bilgisi gibi gösteriliyordu. Sitenin yönetim panelindeki Canlı durum formu bilginin eskidiğini yazar; kaydedilince bir gün boyunca görünür. Şubenin Açık / Kapalı anahtarı bu bilgiyi tazelemez. Marina için bu bilgi girilmediğinden Marina hep "bilinmiyor" der.

## 0.8.0 (4 Aralık 2026)

- Marina'nın açılış saatleri artık Asil yönetim panelinden gün gün düzenlenebilir. Girilen saatler masadan siparişte hemen geçerli olur; ziyaret sayfası, sipariş e-postaları ve mobil uygulama (birkaç dakika içinde) yeni saati yazar. Kapalı bir gün sipariş denenirse ileti açılış gününü de söyler ("açılış yarın 11:00"). Panelden saat girilene kadar Marina bugünkü gibi her gün 10:00 - 23:00 açık sayılır.

## 0.7.0 (4 Aralık 2026)

- Raporlar, Gün sonu ve Siparişler'de şube seçilebilir: "Tümü" (varsayılan, bugünkü görünüm), "Tuzla" ya da "Marina". Seçilen şubenin rakamları aynı biçimde, yalnız o şubenin siparişlerinden hesaplanır; seçim adreste durur, dönem ve gün değişince korunur. Karaoke, kasa damgaları ve mağaza stoğu Tuzla köşkünün olduğu için Marina'da sayılmaz, sayfa bunu yazar.

## 0.6.0 (3 Aralık 2026)

- Asil yönetim panelinden ileri bir saate ("Yarın 05:00" gibi) planlanan fiyat artık Tuzla'da da Marina'daki gibi o saatte geçerli olur: sitede, uygulamada, masanın QR menüsünde ve siparişte; Marina'da kendi fiyatı olmayan ürün de Tuzla'nın yeni fiyatını alır.

## 0.5.2 (3 Aralık 2026)

- Marina'daki masa siparişinin e-postaları (ödeme alındı, iptal, iade) artık Tuzla köşkünün değil Marina'nın adını, adresini, saatini ve yol tarifini yazar ("Marina şubesinde sizi bekliyoruz"); Tuzla siparişlerinin e-postası değişmedi.
- Sipariş listesinden indirilen CSV'nin sonuna "Şube" sütunu eklendi; diğer sütunların yeri değişmedi.
- Ziyaret sayfasında Marina kartı da Tuzla'daki gibi "Şu an açık / kapalı" satırını gösterir.
- Mobil uygulama ayarlarındaki yardım metni düzeltildi: Canlı durum'da her şubenin kendi Açık / Kapalı anahtarı var.

## 0.5.1 (3 Aralık 2026)

- Raporlar'da sitede kartla ödenen karaoke ön ödemesi artık Net ciro, Brüt ciro ve İade'ye ve grafiğe sayılır (ödendiği güne yazılır); kutucukların altında cironun ne kadarının karaoke olduğu yazar. Sipariş sayısı ve ortalama sepet yalnız siparişlerden hesaplanır; köşkte elle eklenen rezervasyon sayılmaz. Genel bakıştaki 14 günlük ciro da karaokeyi içerir.

## 0.5.0 (2 Aralık 2026)

- Yeni sipariş e-postasının alıcıları şubeye göre ayrılabilir: Ayarlar › Sipariş bildirimi'nde her şube kendi rollerini ve adreslerini seçebilir; seçmeyen şube genel listeyi kullanır, bugün hiçbir şube seçmediği için kimsenin e-postası değişmez.

## 0.4.1 (2 Aralık 2026)

- Panelde ürün sihirbazı da menü formundaki 14 renk tonunu sunar (Koyu, Çilek ve Begonvil eklendi); renk listesi tek yerde tutulur.

## 0.4.0 (2 Aralık 2026)

- Sitede bir uygulama karşılama sayfası açıldı (`/uygulama`); arkadaşından davet koduyla gelen ziyaretçi kodu sayfanın başında görür, kopyalar ve uygulamada nereye gireceğini öğrenir.

## 0.3.0 (2 Aralık 2026)

- Uygulama, gece yarısından sonra açık kalan saatleri sunucudan öğrenir (#330).

## 0.2.4 (2 Aralık 2026)

- Yönetim panelinin olay kaydı 10 yıl, kaydın yapıldığı yılın sonundan itibaren saklanır (TTK m.82/6) (#329).

## 0.2.3 (2 Aralık 2026)

- Uygulamadan hesabını silen üyenin giriş kimliği, hesap kimliğe bağlı görünmese de silinir (#328).

## 0.2.2 (2 Aralık 2026)

- Alkollü bir ürün adı ya da açıklaması menüye ve mağazaya kaydedilmez; uygulama 4+ yaş derecesinde kalır (#327).

## 0.2.1 (2 Aralık 2026)

- Yönetim panelinden çıkış yapınca o oturum sunucuda da kapanır; oturum çerezinin bir kopyası artık kullanılamaz,
  aynı hesabın başka cihazdaki oturumu açık kalır (#326).

## 0.2.0 (1 Aralık 2026)

- Menüden kaldırılan ürünler artık menüde görünmez; yönetim panelinde "Kaldırılanlar" listesinden geri getirilir (#317).
- Kurumsal fatura: ödeme sayfasında kurumsal fatura isteyen alıcı vergi numarasını girer (şahıs şirketi TCKN'sini
  de girebilir); GİB'de e-Fatura kullanıcısıysa e-Fatura, değilse e-Arşiv kesilir (#318).
- Marina'daki masa siparişleri Marina'nın kendi saatlerine göre alınır; personel e-postalarında ve yönetim panelinde
  siparişin hangi şubeye ait olduğu yazar (#320).
- Sadakat rozetleri ve hediye ürünler ürünün adına değil kimliğine bağlandı; ürünün adı değişse de rozet kaybolmaz
  (#316, #321).
- Asil yönetim panelinden bir menü ürünü başka bir kategoriye taşınabilir (#322).
- Uygulama şubeleri ve bir masanın hangi şubeye ait olduğunu sunucudan öğrenir (#323).
- Yönetim panelinde Ayarlar sayfasının altında sitenin sürümü ve yayına giren sürüm kodu görünür.

## 0.1.0

İlk sürüm numarası; ayrı sürüm notu tutulmadı.
