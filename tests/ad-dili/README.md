# Ürün adının dili

30 Kasım 2026'da eklendi: menüdeki kalemlerin bir kısmı İngilizce adlandı
("Americano", "Spanish Latte") ve site adları CSS ile büyük harfe çevirdiği
için sayfanın `lang="tr"`'si altında "AMERİCANO" görünüyordu. Adı taşıyan
öğe artık kendi `lang`'ını alır (`src/components/laffogato/name-lang.ts`):
Türkçeye özgü harf (ç, ğ, ı, İ, ö, ş, ü) varsa `tr`, yoksa `en`. Görünür
metin değişmez. 16 Kasım 2026'da kaldırılan `tests/` klasörünün geri gelmesi
değildir, yalnız bu değişikliği tutar (`tests/sube/` gibi). CI'da koşmaz.

```bash
npm run test:ad-dili
```

| Dosya               | Ne tutar                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `name-lang.test.ts` | İngilizce adlar `en`, Türkçe harfli adlar `tr` (ayrışık "ü" dahil); o dilin büyük harfi: `AMERICANO`, `TÜRK KAHVESİ` |

`lang` alan yerler: menü kartı (`/menu`, `/menu/<kategori>`, masa QR'ı
`/masa/<kod>`), ana sayfa vitrini ve "Evde L'Affogato", mağaza kartı ve hızlı
bakış, ürün sayfasının başlığı, arama sonuçları, sepet satırı ve öneriler,
ödeme satırı (yalnız ad; boy / çeşit sayfanın Türkçesinde), favoriler.
