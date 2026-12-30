# Menü beslemesi: Yandex Haritalar

Operatör, 30 Ara 2026: menü Yandex'e elle yüklenmesin, fiyat değişince kendiliğinden gitsin.

Yandex Business bir şubenin ürünlerini iki yoldan alır: elle yüklenen bir dosya ya da Yandex'in kendisinin indirdiği
bir besleme adresi (YML). Site ikinci yolu verir.

| Şube   | Adres                                     | Yandex kaydı   |
| ------ | ----------------------------------------- | -------------- |
| Köşk   | `https://laffogato.net/yandex/tuzla.xml`  | `171096450878` |
| Marina | `https://laffogato.net/yandex/marina.xml` | `94297954314`  |

**Bağlama (şube başına bir kez):** Yandex Business › şube › Ürün ve hizmetler › Kaynak › YML beslemesi › adresi
yapıştır › Ekle. Geri almak: aynı pencerede "Manuel olarak dosyadan".

## Ne gider

`src/app/yandex/[file]/route.ts` menüyü uygulamanın okuduğu yerden okur (`readMobileMenu(şube)`): şubenin satışta olan
kalemleri, şubenin o anki fiyatı. `src/lib/yandex/menu-feed-core.ts` beslemeyi kurar:

- Fiyat M boyundur; L boy farklıysa açıklamada yazar.
- "Ekstralar" (şurup, ekstra shot, alternatif süt) gitmez: tek başına satılan ürün değildir.
- Görsel giden her ürünün açıklamasında "Görsel temsilidir." vardır (menü görsellerinin çoğu yapay zekâ üretimidir,
  `docs/MENU-PHOTOS.md`).
- `hazelnuts.webp` gitmez: Koska'nın barını L'Af ambalajında gösterir. Kaleme panelden başka bir fotoğraf yüklenince o
  gider.
- Alerjen yalnız panelde girilmişse yazar.
- Altı imza ürününde İngilizce bir satır da vardır (`ENGLISH_LINES`).

## Kurallar

- Ürünsüz besleme Yandex'e "listeyi boşalt" demektir. Menü okunamazsa ya da boşsa uç 503 verir, boş besleme vermez.
- Bilinmeyen şube 404 (`siteBranches`). Yeni bir şube `SITE_BRANCHES`'e eklenince adresi kendiliğinden açılır.
- CDN 10 dakika tutar. Yandex'in ne sıklıkla indirdiği Yandex'e bağlıdır; değişiklik haritaya onun kontrolünden sonra
  düşer.
- Adresler Yandex'te kayıtlıdır, yeniden adlandırılmaz.

Testler: `npm run test:yandex` (CI'da; veritabanı ve ağ yok).
