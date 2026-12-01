# İmha takvimi testleri

2 Aralık 2026'da eklendi: olay kaydının (`audit-logs`) imha kuralı 10 × 366
günü `createdAt`'ten sayıyordu; TTK m.82/6 ve VUK m.253 saklama süresini
kaydın yapıldığı takvim yılının BİTİMİNDEN başlatır. Kesim artık
`fromYearEnd` ile hesaplanır (`src/lib/retention-core.ts`). 16 Kasım 2026'da
kaldırılan `tests/` klasörünün geri gelmesi değildir, yalnız bu değişikliği
tutar (`tests/goc/` gibi). CI'da koşmaz; veritabanı ve ağ yok.

```bash
npm run test:imha
```

| Dosya            | Ne tutar |
| ---------------- | -------- |
| `imha.test.ts`   | Y yılında yazılan satır Y+11'in 1 Ocak 00:00 İstanbul'undan (önceki günün 21:00Z'si) önce imhaya uygun değil, o andan sonra uygun; İstanbul takvimi (UTC'de yıl sonu geçmiş ama İstanbul'da henüz sürüyor ya da tersi); artık yıl; kesimin metni; `audit-logs` kuralının biçimi ve `basis` cümlesinin hâlâ yayımlanmış politikada olması; öteki kuralların kesimi eski formülle aynı (`now - days`, `istanbulDay` kuralları `+03:00` yazımıyla); `cutoffFor` rapor ve imha yolunun ortak kesimi |
