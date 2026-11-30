-- Correct a settings row written before the tax certificate was on hand.
--
-- `defaultSettings()` carries the right contact details, but the seed only
-- writes them when the table is empty — so an installation seeded earlier kept
-- the pre-correction e-mail and street name, and went on serving them in the
-- footer and the contact block of every page while /hukuk (which reads the
-- legal entity, not settings) showed the corrected ones. Two sources, two
-- answers, and the wrong one was the one customers were told to write to.
--
-- Deliberately narrow: each column is only touched while it still holds the
-- exact superseded value, so anything an owner has since typed themselves is
-- left alone, and running this twice changes nothing.
--
-- Runs once (30 Nov 2026): every data statement here is guarded on this
-- file's own `_migrations` row, so a replay of the whole db/schema.sql
-- bundle leaves what the operator has since written alone, even a value
-- that matches the old one again. docs/DATABASE.md "Veri göçü bir kez koşar".

update public.settings
  set email = 'info@nextgenlab.com.tr'
  where id = 'main'
    and email in ('tuzla@laffogato.it', 'merhaba@laffogato.it')
   and not exists (
     select 1
       from public._migrations as applied
      where applied.name = '20260901180000_settings_identity_backfill.sql'
   );

update public.settings
  set address = 'Postane Mah. Atatürk Cad. No: 28 İç Kapı No: 1 (Menemenci Cumhur' || chr(8217) || 'un yanı), 34940 Tuzla / İstanbul'
  where id = 'main'
    and address like '%29 Ekim%'
   and not exists (
     select 1
       from public._migrations as applied
      where applied.name = '20260901180000_settings_identity_backfill.sql'
   );
