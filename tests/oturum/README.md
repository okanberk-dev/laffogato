# Panel oturumu: çıkışta sunucu tarafı iptal

2 Aralık 2026'da eklendi (SHE-27, `docs/AUDIT.md` §11 ve §13 "Kabuk: giriş,
2FA ve oturum"). Panelden çıkış artık yalnız o tarayıcının çerezini silmez,
oturumu sunucuda da iptal eder: oturumun imzalı alanlarının oturum
anahtarıyla HMAC özeti `admin_session_revocations`'a yazılır ve o oturumun
her kopyası (başka yazımla da) reddedilir; aynı hesabın başka oturumu açık kalır. 16 Kasım 2026'da kaldırılan
`tests/` klasörünün geri gelmesi değildir, yalnız bu değişikliği tutar
(`tests/sube/` gibi). CI'da koşmaz. Veritabanı ve ağ yok: `@/lib/db` bellekte
bir tabloyla, `next/headers` bir çerez kavanozuyla taklit edilir.

```bash
npm run test:oturum
```

| Dosya                | Ne tutar |
| -------------------- | -------- |
| `revocation.test.ts` | Çıkılan çerezin kopyası (aynı değer) `sessionFromToken`'da null, aynı hesabın başka belirteci geçerli (panel ve ortam hesabı); beş parçalı belirteç biçimi aynı; ikinci çıkış satır çoğaltmaz; geçersiz ya da dolmuş çerezde satır yok; satır yalnız özet, adres ve iki zaman taşır, ham belirteç, imza ve parmak izi hiçbir yazımda yok; özet anahtarlıdır; çerezi dolmuş satırlar her çıkışta ve günlük işte silinir, imhanın düşmesi çıkışı bozmaz; veritabanı yokken çıkış çerezi siler ve hata atmaz, günlükte adres ya da belirteç yok; okunamayan liste panel hesabında `AdminSessionUnavailableError`, ortam hesabında oturum sürer; kopya yeniden yazılınca (büyük harf imza, başı sıfırlı ya da üslü bitiş, sonda fazladan karakter) ne `sessionFromToken` ne proxy onu tanır ve çıkışı tabloya satır eklemez; askıda kalan veritabanında çıkış `REVOCATION_WAIT_MS` sonra `pending` döner, yazım `after()` içinde biter ve sonucu bildirir; `sessionStanding` karar tablosu |
