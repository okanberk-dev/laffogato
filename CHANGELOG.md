# Sürüm notları

Site (laffogato.net) ve Asil yönetim paneliyle konuşan uçlar için kullanıcıya dönük değişiklikler. En yeni sürüm
üstte. Sürüm numarası `package.json`'daki `version` alanıdır; yönetim panelinde Ayarlar sayfasının altında görünür,
müşteri sayfalarında görünmez. Kural: kullanıcıya dönük her PR sürümü artırır ve buraya bir satır ekler (CLAUDE.md ›
Çalışma Kuralları).

## 0.13.1 (2 Ocak 2027)

- Dilim Pizza ve L'Af Mango'nun menü fotoğrafları artık sitenin kendi dosyalarından gelir; görüntü değişmez, fotoğraf her seferinde veritabanından okunmaz.

## 0.13.0 (2 Ocak 2027)

- Karaoke ödemesini yarıda bırakan kişi karaoke sayfasına döndüğünde, takvimin üstünde yarım kalan rezervasyonunu görür: gün ve saat, bu saatin neden dolu göründüğü, ödemenin son saati ve "Ödemeyi tamamla" düğmesi (rezervasyonun kendi sayfasına götürür). Üye kendi rezervasyonunu, üyeliksiz misafir aynı tarayıcıdan yaptığı rezervasyonu görür; ödeme sayfası yeniden açılabildiği sürece (rezervasyondan sonraki 30 dakika). E-posta gönderilmez.
- Karaoke takviminde bugünün geçmiş saatleri artık "dolu" değil "geçti" yazar ve üstü çizilmez; dolu saatler eskisi gibi.
- Üyeliksiz yapılıp ödenen karaoke rezervasyonunun sayfasında üye olmanın ne kazandırdığı yazar (bilgiler formda hazır gelir, yeni rezervasyonlar hesapta durur, uygulama siparişlerinde damga) ve "Üye ol" ile "Uygulamayı indir" düğmeleri çıkar. Mevcut rezervasyon hesaba taşınmaz; sayfa bunu söyler.
- Çerez Politikası, yarım kalan rezervasyonu hatırlayan 30 dakikalık çerezi de listeler.

## 0.12.1 (2 Ocak 2027)

- Yönetim panelinin menüsünde karaoke sayısı artık mavi: bugünkü rezervasyon bir bilgi, iş değil. Kırmızı sayı yalnız bekleyen işte kalır (açık sipariş, dikkat isteyen fatura).
- Yeni uygulama duyurusu taslak olarak başlar. "Yayında" işaretlenmezse düğme "Taslak olarak kaydet" der ve duyuru uygulamada görünmez; işaretlenince "Duyuruyu yayınla" der. Önceden "Duyuruyu oluştur" duyuruyu hemen bütün telefonlara çıkarıyordu.
- Genel bakış'taki "Son 7 gün" net cirosu, içinde karaoke ön ödemesi varsa siparişten ve karaokeden geleni ayrı yazar ("Sipariş ₺0,00 · karaoke ₺4.000,00").
- Sekmeli bölümlerde konum satırı ilk sekmeyi de adlandırır: Duyurular listesi artık "Uygulama akışı › Duyurular", yeni duyuru "Uygulama akışı › Duyurular › Yeni" der (Gönderiler'deki gibi). Bülten, Slaytlar, Site metinleri ve Ayarlar'ın ilk sekmesi de aynı biçimde görünür. Menü daveti sayfası da "Ayrıntı" yerine kendi adıyla yazar.

## 0.12.0 (2 Ocak 2027)

- Ticari e-posta izni olan üyelere ve bülten abonelerine iki haftada bir kendiliğinden giden menü daveti: o günkü menüden fotoğrafı, açıklaması ve fiyatıyla dört ürün, menüye ve yol tarifine bağlantı. İlki 14 Ocak 2027 Perşembe, 15:00. Her e-postada tek tıkla çıkış var.
- Panelde Bülten › Kampanyalar › Menü daveti: açma kapama, sıklık (her hafta, iki haftada bir, dört haftada bir), sıradaki gün, kaç kişiye gideceği, önizleme ve test gönderimi.
- İYS ret kontrolü güncel değilse davet gitmez; Genel bakış bunu iki gün önceden hatırlatır.

## 0.11.0 (2 Ocak 2027)

- Menü ve mağaza kategorilerinin altında o kategoriye özel sorular ve yanıtlar var: hangi kalemler var, ne kadar, laktozsuz süt, alerjen, saatler, kargo ve iade. Yanıtlar canlı menüden ve ayarlardan gelir, fiyat değişince kendiliğinden değişir.
- Menüdeki kalemler, kategoriler ve mağaza ürünleri ilgili rehber yazısına bağlanıyor.
- Yapay zekâ asistanlarının okuduğu site özeti (llms.txt) artık elle tutulmuyor: güncel menü, fiyat, saat ve yazılardan kendiliğinden hazırlanıyor.
- Rehber yazıları RSS akışıyla da takip edilebiliyor (laffogato.net/rehber/feed.xml).
- Ürünü olmayan mağaza rafları (şu an Hediye ve Giyim) arama sonuçlarına gönderilmiyor; ürün eklenince kendiliğinden geri döner.
- Franchise sayfası paylaşıldığında kendi görselli kartıyla görünüyor.

## 0.10.0 (1 Ocak 2027)

- Rehber yazıları artık takvimle kendiliğinden yayımlanıyor. 5 Ocak ile 26 Şubat arasında her salı ve cuma yeni bir yazı çıkar: salep, sıcak çikolata, moka pot, kahvede kafein, Türk kahvesi, mocha, filtre kahve, cookie, americano, Tuzla'da Sevgililer Günü, limonlu cheesecake, cantucci, arabica ve robusta, süt köpüğü, kahve saklama ve Tuzla'da gezilecek yerler. Yazı günü gelene kadar sitede görünmez.
- Rehber sayfası yenilendi: en üstte son yazılar, altında kahve ve içecekler, tarifler ve Tuzla rafları. Anasayfa en yeni iki yazıyı gösterir.
- Yazılarda yayın tarihi, pişirme süresi ve kaynaklar da yazıyor.
- Yönetim paneli: Site metinleri › Rehber, hangi yazının ne zaman çıkacağını gösterir ve sıradaki yazıların önizlemesini açar.

## 0.9.12 (1 Ocak 2027)

- Mağaza ve kategori sayfaları dar telefonlarda (320 px: iPhone SE ya da ekran yakınlaştırması açık telefonlar) yana kaymıyor. Filtre, sıralama ve görünüm düğmeleri ekrana sığıyor; sepet paneli de artık ekran genişliğinde açılıyor.
- Menü aramasında yan yana duran iki temizleme çarpısı teke indi.
- "Moka - Bialetti × L'Affogato" gibi adlarda ve ödeme özetinde çarpı işareti leke gibi çıkıyordu, düzgün görünüyor.
- Ziyaret sayfasının Ulaşım bölümünde adresle ulaşım kutuları arasına boşluk geldi.
- Yönetim paneli: Yeni ürün, Kullanıcılar ve Görseller sayfaları telefonda yana kaymıyor.

## 0.9.11 (31 Aralık 2026)

- Chai tea latte rehberinin Google'da görünen açıklamasındaki yazım hatası düzeltildi.

## 0.9.10 (31 Aralık 2026)

- İspanyol latte ve chai tea latte rehberlerinin Google'da görünen başlığı ve açıklaması yenilendi: insanların en çok sorduğu "içinde ne var" sorusunu, tarifin süresini ve ölçüsünü söyler. Sayfaların metni aynı.

## 0.9.9 (31 Aralık 2026)

- Google artık karaoke takviminin her gün ve saat bağlantısını ayrı bir sayfa gibi taramıyor (robots.txt). Karaoke sayfasının kendisi aramada kalır; Google'ın tarama payı, henüz hiç taramadığı mağaza, menü ve rehber sayfalarına kalır.
- Site haritası sayfaların son güncellemesini 29 Aralık 2026 olarak bildirir (26 Eylül yazıyordu); Google yenilenen sayfaları yeniden taramak için bu tarihe bakar.

## 0.9.8 (30 Aralık 2026)

- İki şubenin menüsü Yandex Haritalar'a kendiliğinden gidebilir. Site, köşkün ve Marina'nın menüsünü Yandex'in okuduğu biçimde ayrı birer adreste yayınlar (laffogato.net/yandex/tuzla.xml ve laffogato.net/yandex/marina.xml): ürünler, şubenin o anki fiyatı, görsel ve "Görsel temsilidir" notu. Panelde değişen fiyat, tükenen ya da menüden kalkan ürün için artık elle liste yüklemek gerekmez.

## 0.9.7 (29 Aralık 2026)

- İletişim e-postası değişti: info@laffogato.net. Sayfa altı, ziyaret ve ürün sayfaları, sipariş ve bülten çıkış sayfaları, sözleşmeler, şirket bilgileri ve yapay zekâ araçlarına verilen site özetleri yeni adresi yazar. Ayarlar'da ayrı bir adres girilmemişse operasyon bildirimleri ve müşterinin yanıtları da bu adrese gelir. E-postaların gönderen adresi aynı kaldı.

## 0.9.6 (29 Aralık 2026)

- L'Affogato Marina'nın adresi artık yerini söyler: Viaport Marina Tuzla'da, MAD Parfüm'ün yanı. Ziyaret sayfasındaki Marina kartı, Tuzla Marina rehberi, sipariş e-postaları, yapay zekâ araçlarına verilen site özetleri ve uygulamaya giden şube bilgisi aynı yeri yazar.
- Marina kartındaki harita bağlantısı marinayı değil, şubenin kendi kaydını arar.

## 0.9.5 (29 Aralık 2026)

- Şirketin MERSİS numarası düzeltildi: 0631211090400001. Şirket bilgileri, sözleşmeler, sayfa altı ve kampanya e-postaları yanlış bir numara yazıyordu.

## 0.9.4 (29 Aralık 2026)

- L'Affogato Marina'nın telefonu değişti: +90 533 225 59 69. Ziyaret sayfasındaki Marina kartı, Tuzla Marina rehberi, yapay zekâ araçlarına verilen site özetleri ve uygulamaya giden şube bilgisi yeni numarayı yazar.
- Ziyaret sayfasında Tuzla köşkü kartı da telefonunu gösterir (+90 536 429 09 19). İki kartta "Mesajına hemen dönemezsek bizi ara." yazar; sayfanın iletişim bölümünde iki şubenin numarası ayrı satırdadır.
- Anasayfada yeni bölüm: "Canın ne çekiyor?" Sıcak çikolata, Strawberry Matcha, tiramisu ve L'Af Mango kareleri menüdeki kategorilerine götürür. Menüden kalkan ürünün karesi de kalkar. Kareler yapay zekâ ile üretildi, altında yazar.
- Geniş ekranda Marina kartının adresi daracık bir sütuna sıkışmıyor; adres, saat ve açık / kapalı bilgisi alt alta.
- Veritabanına ulaşılamadığında site köşkün kapanışını 01:00 gösterir (02:00 yazıyordu).

## 0.9.3 (29 Aralık 2026)

- Yönetim panelinde Site metinleri › Görseller'den yüklenen fotoğraflar artık anasayfa, menü, mağaza, hikâye ve ziyaret sayfalarında da görünür. Önceden kaydediliyor ama bu sayfalar sitenin kendi fotoğrafını göstermeye devam ediyordu; Marina kartının fotoğrafı da bu yüzden boş kalıyordu.

## 0.9.2 (29 Aralık 2026)

- Köşkün adresi sitenin her yerinde Google'daki gibi: Postane Mah. 29 Ekim Cad. No: 28. Yol tarifi bağlantıları, rehberler ve sıkça sorulan sorular da bu adresi kullanır. Sözleşmelerde ve şirket bilgilerinde vergi levhasındaki şirket adresi olduğu gibi durur.
- Ziyaret sayfasındaki L'Affogato Marina kartı fotoğraf gösterebilir. Fotoğraf yönetim panelinde Site metinleri › Görseller › "L'Affogato Marina kartı" alanından yüklenir ve değişir.
- Şirket bilgileri sayfasındaki kafe çalışma saati 09:00 - 01:00 oldu (02:00 yazıyordu).

## 0.9.1 (29 Aralık 2026)

- Sıkça sorulan sorular artık içecek fiyatı yazmaz, güncel menüye yönlendirir. Önceden menüyle çelişen eski fiyatlar yazıyordu (Matcha Latte 215₺, menüde 250₺); arama motorlarına verilen hâli de aynıydı. Yapay zekâ araçlarına verilen site özetlerinden de menü fiyatları kalktı.
- L'Affogato Marina'nın telefonu (+90 543 412 33 80) ziyaret sayfasındaki Marina kartında, Tuzla Marina rehberinde ve uygulamaya giden şube bilgisinde yer alır; önceden "çok yakında" yazıyordu.
- Sıkça sorulan sorular ve site özetleri köşkün 1 Ocak'ta kapalı olduğunu artık söylemez: köşk 1 Ocak'ta açık.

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
