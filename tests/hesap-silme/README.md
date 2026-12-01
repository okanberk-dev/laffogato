# Hesap silmede Supabase kimliği

2 Aralık 2026'da eklendi (LM-S5, `docs/AUDIT.md` §8). Uygulamadan hesap silmede
(`DELETE /me`) silinecek Supabase kimliği yalnız satırdaki `supabaseUserId`'den
okunuyordu; sütun boşsa kimlik, üyenin e-postası ve adıyla Supabase'de kalıyordu.
Artık satır bağsızsa isteğin doğrulanmış kimliği (taşıyıcı) silinir. 16 Kasım
2026'da kaldırılan `tests/` klasörünün geri gelmesi değildir, yalnız bu değişikliği
tutar (`tests/sube/` gibi). CI'da koşmaz. Veritabanı ve ağ yok: `@/lib/db` bellekte
bir tabloyla, `deleteSupabaseIdentity` bir taklitle değiştirilir; `deleteMe` ve
köprü (`ensureCustomerForSupabaseUser`) gerçek koddur.

```bash
npm run test:hesap-silme
```

| Dosya                        | Ne tutar |
| ---------------------------- | -------- |
| `delete-me-identity.test.ts` | (a) satır bağlıysa satırınki silinir, taşıyıcınınki değil (farklıysa adressiz uyarı, kimlik günlükte yok); (b) satır bağsız + taşıyıcı: taşıyıcınınki silinir, `deleted`, kapanan satır kimliği silinse de taşır; (c) satır bağsız + anahtar yok (ya da Supabase reddeder): `skipped` / `failed`, kapanan satır taşıyıcının kimliğini aynı `UPDATE`'te taşır ve köprü o kimliği `account_disabled` ile reddeder, yeni satır açılmaz; günlükte ne adres ne kimlik; (e) satır bulunamaz (ikinci `DELETE`) ya da okunamaz: kimlik adlandırılmaz, silinmez, satıra yazılmaz, günlükte doğru neden; (d) panel yolu (taşıyıcı yok): eskisi gibi `skipped`, sütuna yazım yok |
