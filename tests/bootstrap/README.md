# Bootstrap: dünün kapanışı testleri

2 Aralık 2026'da eklendi (lafmobil F018, karar 213): uygulama gece yarısından
sonraki dilimi ("09:00 - 01:00" saatinde 00:30) bugünün satırına sayıyordu;
sunucu onu dünün satırına yazar. `GET /api/mobile/v1/bootstrap` artık
`venue.yesterdayClosesAt` ve `venue.hoursDay` söyler (yalnız ekleme;
`docs/API-MOBILE.md` §10). 16 Kasım 2026'da kaldırılan `tests/` klasörünün geri
gelmesi değildir, yalnız bu değişikliği tutar (`tests/goc/` gibi). CI'da
koşmaz; veritabanı ve ağ yok.

```bash
npm run test:bootstrap
```

| Dosya                      | Ne tutar                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yesterday-closes.test.ts` | Dün "09:00 - 01:00" iken 00:30'da `yesterdayClosesAt` "01:00"; dün aynı gün kapanıyorsa, kapalıysa ve "18:00 - 00:00" iken ""; İstanbul gece yarısı sınırı (UTC 20:59 / 21:00); `hoursDay` İstanbul günü; her dakika için `isOpenByHours` ile tutarlılık (aynı kural, tek kaynak `hours-core.ts`); şubelerde aynı alan; rotada eski alanların aynı kalması |
