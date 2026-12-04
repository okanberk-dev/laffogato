# Şubenin açılış saatleri: köşkün panelinden (4 Aralık 2026)

Marina'nın saatleri sitenin kodundaydı (`src/lib/seo/branches.ts`, her gün 10:00 - 23:00) ve yalnız bir sürümle
değişebiliyordu; Tuzla'nınki sitenin panelinde Ayarlar › Saatler'deydi. Sahip şubeyi Asil yönetim panelinde
(lafmaliyet) yönetir: panel artık bir şubenin haftasını imzalı uçla yazar, site siparişi ve bütün okumaları o
haftaya göre yapar.

## Uç

İmza her `/api/panel/*` ucundaki gibidir (`KARAOKE_SYNC_SECRET`, `X-Laffogato-Timestamp` + `X-Laffogato-Signature`,
docs/PANEL-KARAOKE.md). Yalnız panelin anahtarı; LafPOS'unki 401.

### `GET /api/panel/hours`

```json
{
  "version": 1,
  "branches": [
    { "branch": "tuzla", "weeklyHours": { "mon": { "open": "09:00", "close": "02:00", "closed": false }, "...": {} },
      "source": "settings", "label": "Her gün 09:00 - 02:00", "updatedAt": "" },
    { "branch": "marina", "weeklyHours": { "...": {} },
      "source": "site", "label": "10:00 - 23:00", "updatedAt": "" }
  ]
}
```

Tuzla önce, sonra sitenin tanıdığı şubeler (`SITE_BRANCHES`). `source`:

| Değer | Anlamı |
| --- | --- |
| `settings` | Tuzla'nın haftası (`settings.weeklyHours`; 4 Ara 2026 akşamından beri yalnız bu uç yazar) |
| `panel` | Bu ucun yazdığı hafta (`updatedAt` yazıldığı an) |
| `site` | Panel henüz yazmadı: sitenin kodundaki satır (Marina 10:00 - 23:00, her gün) |
| `none` | Site bu şube için saat bilmiyor (`weeklyHours: null`); masa siparişi Tuzla'nın saatine bakar (eskisi gibi) |

`label` sitenin ve uygulamanın bastığı tek satırdır.

### `POST /api/panel/hours`

```json
{ "branch": "marina",
  "weeklyHours": { "mon": { "open": "10:00", "close": "23:00", "closed": false }, "tue": {}, "...": {}, "sun": {} },
  "actor": "Okan" }
```

- `branch` zorunlu (verilmezse 400 `field: "branch"`: yazım hiçbir zaman Tuzla'ya varsayılmaz); bilinmeyen şube 400.
- `weeklyHours` yedi günün tamamı (`mon` … `sun`), her gün `open`, `close` ("HH:MM", 00:00-23:59) ve `closed`
  (boolean); başka alan yok. Kapanış açılıştan önce ya da ona eşitse gece yarısını geçer ("10:00" - "02:00"),
  "00:00" gece yarısıdır (Ayarlar › Saatler'in kuralı). Hatalı alan 400 `field: "weeklyHours.tue.close"`.
- `weeklyHours: null` şubenin kaydını siler: şube sitenin kodundaki satıra döner. Tuzla için null 400.
- `actor` (isteğe bağlı, en çok 80 karakter) olay kaydına `panel:<actor>` diye yazılır.
- Yanıt: `{ ok: true, branch, changed, hours: <GET'teki öğe> }`. Aynı hafta yeniden gönderilirse `changed: false`,
  yazım ve olay kaydı yok (idempotent).
- Kapalı iletisi gün söyler (4 Ara 2026): bugün açılacaksa "açılış 11:00", yarın şimdiki saatten sonra açılacaksa
  "açılış yarın 11:00", daha ileri bir günse "açılış Çarşamba 11:00".
- Panelden ilk kayıt, saat değişmese de satırı "Her gün 10:00 - 23:00" yapar (günleri sahip girmiş sayılır).
- Hatalar: 401 imza, 413 gövde 8 KB'tan büyük, 503 `not_configured` / `unavailable` (ayarlar okunamadı ya da
  yazılamadı: panel yeniden dener).

Tuzla'nın haftası `settings.weeklyHours`'a (ve `openingHours` metnine) yazılır. **Tek yazan bu uçtur** (4 Ara 2026
akşamı, denetim A9): sitenin Ayarlar › Saatler sekmesi salt okurdur, her şubenin haftasını ve kaynağını gösterir ve
"Asil yönetim panelinden düzenlenir" der; eskiden aynı alanı yazan `saveHoursAction` kaldırıldı (önceden iki yazan
vardı, son kaydeden geçerdi). `source: "settings"` değeri sözleşme gereği aynı kaldı; anlamı artık "Tuzla'nın haftası,
panelden yazılır". Öteki şubenin haftası `settings."branchHours"`'tadır (göç
`20261204090000_branch_hours.sql`). Bir yazım sütunun tamamını okuyup yazar: aynı anda iki şubeye iki yazım biri
ötekini ezebilir; panel her kaydedişte bir şube yazar ve yanıttaki haftayı gösterir.

## Kim okur

Kural tek yerde, `src/lib/mobile/branch-hours.ts` `branchHoursView`: panelin yazdığı hafta, yoksa kodun satırı,
yoksa (şube bilinmiyorsa) Tuzla'nın saatleri. Sipariş kabulü, `/masa` ve `live-status` yazım anında, önbellekli
okumalar (`/ziyaret`, e-posta) önbellek düşünce hemen; uygulamanın `/bootstrap`'ı CDN önbelleği yüzünden en çok
~5 dakika gecikebilir (Tuzla'nın saatlerinde de böyle):

- Masa siparişinin kabulü (`placeAppOrder`, 409 `cafe_closed` ve "açılış HH:MM" iletisi) ve `/masa/<kod>` başlığı.
- `GET /api/mobile/v1/live-status?branch=` (`isOpen`, `hours`) ve `/bootstrap` `branches[]` (`hours`, `hoursLabel`,
  `opensAt`, `closesAt`, `yesterdayClosesAt`). Biçim aynı, yalnız değerler panelin haftası.
- `/ziyaret`'te şubenin kartı (satır ve "Şu an açık / kapalı").
- Şubenin sipariş e-postalarında saat satırı (`[KOSK_SAAT]`).
- Saat söyleyen yazılı metinler (4 Ara 2026 akşamı, denetim A8): anasayfa, `/menu/<kategori>` ve `/magaza/<kategori>`
  SSS'si ve anasayfanın FAQPage JSON-LD'si, Marina rehberi (`/rehber/tuzla-marina-kafe`, sayfa ve JSON-LD) ve
  `/ziyaret` açıklaması (metadata). Metin sayı değil token yazar (`{{TUZLA_SAAT}}`, `{{MARINA_SAAT}}`), sayfa onu
  `src/lib/seo/hours-text.ts` `siteHoursLines(settings)` ile doldurur (Tuzla `hoursLabel`, öteki şube
  `branchHoursLabel(branchHoursView(...))`: uygulamanın ve alt bilginin satırı). `public/llms.txt` ve
  `public/llms-full.txt` statik dosyalardır, ayarı okuyamaz: saat yazmazlar, `/ziyaret`'e yönlendirirler.
  `/hukuk/sirket-bilgileri`'ndeki "Kafe çalışma saatleri" satırı hâlâ kodun sabitidir (`LEGAL_ENTITY.cafeHours`):
  hukuk metni değişikliği ayrı iştir.
- Sitenin panelinde Mobil › Canlı durum ve sipariş zilinin uyku aralığı.

Elle Açık / Kapalı anahtarı (Canlı durum) değişmedi: haftanın üstündedir.

Geri alma: kodu geri al; sütun kalabilir (kod okumaz) ya da
`alter table public.settings drop column if exists "branchHours";`.

Testler `tests/sube-saatleri/` (`npm run test:sube-saatleri`, CI'da; metinler `metinler.test.ts`).
