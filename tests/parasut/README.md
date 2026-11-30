# Paraşüt anahtarı testleri

30 Kasım 2026'da PT1 için eklendi (`docs/EARSIV.md` §0). Paraşüt parolayla
belirteç almayı (`grant_type=password`) 10 Aralık 2026'da kapatıyor; site
erişim anahtarını Asil yönetim panelinin aracısından imzalı istekle alır.
CI'da da koşar (1 Aralık 2026'dan beri, `.github/workflows/ci.yml`). Veritabanı ve ağ yok: panel, Paraşüt'ün `/oauth/token`'ı ve
veri API'si sahte `fetch` ile taklit edilir.

```bash
npm run test:parasut
```

| Dosya                 | Ne tutar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `panel-token.test.ts` | İmza: iki deponun sabit vektörü ve aracının yolu için panelin imzalayıcısıyla hesaplanmış vektör; giden istek (POST, yol, gövde `{companyId}`). Anahtar panelden alınır, önbelleğe girer, süresi dolunca yeniden alınır, Paraşüt 401'inde bir kez yenilenir, ikinci 401'de döngü yok. 10 Aralık öncesi 503 / ağ / 5xx / 404'te parola yedeği; sonrasında yedek yok; 409, 401, 400, 429'da yedek yok. Günlükte, hatada ve sınama yanıtında belirteç, parola, anahtar ve firma numarası yok. Ayarlar ve kart satırı. Parola yedeğinde panelin nedeni istemcide, sına yanıtında ve çalıştırma özetinde (`tokenSource`, `warnings`; boş çalıştırma son uyarıyı korur). |
