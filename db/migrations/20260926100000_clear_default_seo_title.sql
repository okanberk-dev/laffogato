-- The home page reads settings."seoTitle" first and falls back to its own
-- keyword title ("Tuzla'da İtalyan Kahve, Affogato & Gelato - L'Affogato").
-- The seeded default was the short "L'Affogato - Tuzla", so the fallback was
-- never reached and the home page ranked on an 18-character title. Clear the
-- value only where it is still that untouched default; an operator's own
-- title stays.
--
-- Runs once (30 Nov 2026): every data statement here is guarded on this
-- file's own `_migrations` row, so a replay of the whole db/schema.sql
-- bundle leaves what the operator has since written alone, even a value
-- that matches the old one again. docs/DATABASE.md "Veri göçü bir kez koşar".
--
-- NOTE: no `insert into public._migrations` here. scripts/db-migrate.mjs does
-- that itself, inside the same transaction.

update public.settings
   set "seoTitle" = ''
 where "seoTitle" = 'L''Affogato - Tuzla'
   and not exists (
     select 1
       from public._migrations as applied
      where applied.name = '20260926100000_clear_default_seo_title.sql'
   );
