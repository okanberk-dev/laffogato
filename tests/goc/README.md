# Göçlerin yeniden koşusu testleri

30 Kasım 2026'da eklendi: site #311'in yayını yeni bir göç getirdi, uygulama
`db/schema.sql` paketinin tamamını yeniden koştu ve 22 Eylül'ün iki ad göçü
sahibin o gece panelden İngilizce yaptığı 24 kalemi yeniden Türkçeye çevirdi.
Kural ve gerekçe: `docs/DATABASE.md` "Veri göçü bir kez koşar". 16 Kasım
2026'da kaldırılan `tests/` klasörünün geri gelmesi değildir, yalnız bu
değişikliği tutar (`tests/sube/` gibi). CI'da koşmaz.

```bash
npm run test:goc
# Gerçek Postgres'e karşı da (yerel sunucu; dosya kendi geçici veritabanlarını
# açar ve siler, verilen veritabanına yazmaz):
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres npm run test:goc
```

| Dosya               | Ne tutar |
| ------------------- | -------- |
| `bundle.test.ts`    | `db:bundle` deterministik; depodaki `db/schema.sql` ve `src/lib/db/schema-sql.ts` güncel; her göç bir kez, sırayla (`MIGRATIONS`, `MIGRATION_NAMES`, paketteki kayıt satırları). Veri değiştiren her üst düzey ifade (UPDATE, DELETE, INSERT, veri yazan CTE ve DO, DROP TABLE) kendi dosyasının `_migrations` korumasını taşır; koruma başka dosyanın adını taşımaz; ayrık durumlar gerekçesiyle `UNGUARDED_ON_PURPOSE`'ta. Veri yazan CTE'de koruma her yazan adımda ya da onun okuduğu korumalı kümede aranır (yalnız son `where`'deki koruma kırmızı). 0922 ad göçlerinin 22 + 31 ifadesi tek tek korumalı. `outOfOrderMigrations`: kayıtlı en yeni göçten eski bekleyen dosyalar |
| `rerun-db.test.ts`  | `TEST_DATABASE_URL` varsa: 0922 ad göçleri ilk koşuda 37 kalemi ve 6 kategoriyi çevirir, sahip adları eski İngilizceye döndürünce paketin yeniden koşusu dokunmaz; her korumalı göçün eşleşeceği satırlar yazılıp paket yeniden koşunca hiçbir tablonun satırı değişmez (franchise başvurusu dahil); bootstrap boş veritabanında her göçü koşar ve kaydeder (şema elle uygulanan paketle aynı); var olan veritabanında yalnız kaydı olmayan göç koşar (ilk göcün dizini geri gelmez), güncelken hiçbir şey koşmaz; `applyMissingMigrations` sırayla, bir kez, kaydederek koşar, düşen göç iz bırakmaz; kayıtlıdan eski dosya yine koşar, sonda ve `sıra dışı göç` uyarısıyla |

Korumasız göçlerle (origin/main, 30 Kas 2026) iki dosyada dört test kırmızıdır:
koruma kuralı, 0922 ifadeleri, ad testi ve tablo karşılaştırması
(`franchise_applications` 1 satırdan 0'a).
