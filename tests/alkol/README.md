# Alkollü ürün kuralı

2 Aralık 2026'da eklendi (LM-S4): uygulama App Store'da 4+ yaş derecesinde ve
katalogda alkol yok (lafmobil karar 24 Eyl 2026). `GET /api/mobile/v1/menu` ve
`/shop` sitenin sakladığını süzgeçsiz yayınlar, kasa da menüsünü aynı herkese
açık uçtan kurar; bu yüzden alkollü bir ad ya da açıklama menüye ve mağazaya
**yazılamaz** (`src/lib/menu/alcohol-core.ts`; ayrıntı `docs/PANEL-MENU.md`
"Alkollü ad ve açıklama yazılamaz"). 16 Kasım 2026'da kaldırılan `tests/`
klasörünün geri gelmesi değildir, yalnız bu değişikliği tutar (`tests/sube/`
gibi). CI'da koşmaz; veritabanı, ağ ve tarayıcı yok.

```bash
npm run test:alkol
```

| Dosya                    | Ne tutar                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `alcohol-core.test.ts`   | Eşleşen ve eşleşmeyen örnekler: Türkçe katlama (İ, ı, Ş, ayrışık harf, Kahlúa), sözcük sınırı (Roma, Ginger, Biraz, Rumeli, rakım geçer), son ek (viskili, likörlü, romla, birayla, beers), şarapsı ve Martinik, "alkolsüz / non-alcoholic / virgin / 0.0" ve aroma / şurup istisnası, bugünkü menünün adları; `findAlcoholInChange` yalnız değişen alanı okur, ileti Türkçe ve eşleşen sözcüğü söyler |
| `panel-routes.test.ts`   | İmzalı uçlar (veri katmanı taklit): `POST /api/panel/menu/items` ve `POST /api/panel/menu` `name` alkollüyse mevcut 400 `invalid` + `field` (yeni hata kodu yok), alkolsüz ad geçer, kasa 403 ve imzasız 401 eskisi gibi, alkollü adlı eski kalemin fiyatı ya da durumu kilitlenmez |
| `form-actions.test.ts`   | Menü formu, mağaza sihirbazı ve ürün CSV'si (oturum, veri katmanı ve yönlendirme taklit): alan altında Türkçe ret, alkolsüz kayıt geçer, var olan kayıt adı ve açıklaması değişmeden düzenlenince kilitlenmez |
