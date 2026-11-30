-- Menü adları Türkçe — ikinci geçiş: sıcak kardeşler, meyveler, kategoriler.
--
-- 22 Eyl'deki ilk geçiş yalnız "Iced …" kalemlerini ve sıcak çikolataları
-- çevirmişti; kardeşleri İngilizce kaldı ("Salted Caramel Latte" ile "Buzlu
-- Tuzlu Karamel Latte" aynı vitrinde). Bu geçiş aynı ilkeyi bütün karta
-- uygular: uluslararası içecek/yöntem adı KALIR (Cold Brew, Flat White,
-- Cortado, Frappe, Smoothie, Cheesecake, Tiramisu), İngilizce SIFAT ve
-- KISALTMA Türkçeleşir (Salted Caramel → Tuzlu Karamel, Esp. → Espresso,
-- White Choc. → Beyaz Çikolatalı), meyve adları Türkçe (Blueberry → Yaban
-- Mersini). Kategori başlıkları da: "Espresso Based" → "Espresso",
-- "Ice Coffee" → "Soğuk Kahve", "Ice Tea" → "Soğuk Çay".
--
-- İDEMPOTENT ve GÜVENLİ: her satır `id` VE hâlâ eski adı taşıyorsa güncellenir;
-- operatörün zaten değiştirdiği bir satır olduğu gibi kalır. Uygulamanın ve
-- sitenin tohumları aynı haritayla aynı gün güncellendi.
--
-- Rollback: aynı satırları ters yönde güncelleyen bir migration; şema yok.
--
-- BİR KEZ KOŞAR (30 Kas 2026): her ifade bu dosyanın kendi `_migrations`
-- satırına bağlı; paket yeniden koşunca sahibin panelden verdiği ad (eski
-- İngilizce adla aynı olsa da) yerinde kalır. 20260922120000'deki nota ve
-- docs/DATABASE.md "Veri göçü bir kez koşar"a bakın.

update public.menu_items set name = 'Çilekli Matcha' where id = 'mnu-0002' and name = 'Strawberry Matcha' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Espresso Macchiato' where id = 'mnu-0011' and name = 'Esp. Macchiato' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'İspanyol Latte' where id = 'mnu-0012' and name = 'Spanish Latte' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Beyaz Çikolatalı Mocha' where id = 'mnu-0014' and name = 'White Choc. Mocha' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Karamel Latte' where id = 'mnu-0015' and name = 'Caramel Latte' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Tuzlu Karamel Latte' where id = 'mnu-0016' and name = 'Salted Caramel Latte' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Balkabağı Latte' where id = 'mnu-0018' and name = 'Pumpkin Spice Latte' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Buzlu Chai' where id = 'mnu-0021' and name = 'Chai Tea' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Sürpriz İçecek' where id = 'mnu-0032' and name = 'Surprise Drink' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Chai Latte' where id = 'mnu-0037' and name = 'Chai Tea Latte' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Çay' where id = 'mnu-0042' and name = 'Tea' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Karamel Frappe' where id = 'mnu-0046' and name = 'Caramel Frappe' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Yaban Mersini' where id = 'mnu-0047' and name = 'Blueberry' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Elma' where id = 'mnu-0049' and name = 'Apple' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Çilek' where id = 'mnu-0051' and name = 'Strawberry' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Frambuaz' where id = 'mnu-0052' and name = 'Raspberry' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Çarkıfelek' where id = 'mnu-0053' and name = 'Passionfruit' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Ananas' where id = 'mnu-0054' and name = 'Pineapple' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Limonlu Soğuk Çay' where id = 'mnu-0055' and name = 'Lemon Tea' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Şeftalili Soğuk Çay' where id = 'mnu-0056' and name = 'Peach Tea' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Donostia (L''Af Özel)' where id = 'mnu-0057' and name = 'Donostia (L''Af Special)' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Yaban Mersinli San Sebastian' where id = 'mnu-0059' and name = 'Blueberry San Sebastian' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'L''Af Kahve' where id = 'mnu-0061' and name = 'L''Af Coffee' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Çıtır Granola Bar (Kenya)' where id = 'mnu-0076' and name = 'Crunchy Granola Bar (Kenya)' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.menu_items set name = 'Şurup' where id = 'mnu-0080' and name = 'Syrup' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');

update public.categories set label = 'Espresso' where (id = 'espresso' or slug = 'espresso') and label = 'Espresso Based' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.categories set label = 'Soğuk Kahve' where (id = 'ice-coffee' or slug = 'ice-coffee') and label = 'Ice Coffee' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.categories set label = 'Soğuk İçecekler' where (id = 'cold' or slug = 'cold') and label = 'Cold Drinks' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.categories set label = 'Sıcak İçecekler' where (id = 'hot' or slug = 'hot') and label = 'Hot Drinks' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.categories set label = 'Soğuk Çay' where (id = 'ice-tea' or slug = 'ice-tea') and label = 'Ice Tea' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
update public.categories set label = 'Ekstralar' where (id = 'extras' or slug = 'extras') and label = 'Extras' and not exists (select 1 from public._migrations where name = '20260922130000_turkish_menu_names_pass2.sql');
