-- The company's public contact address moved to the site's own domain.
--
-- The code's constants (`LEGAL_ENTITY`, `SITE`, `LOCATION`,
-- `defaultSettings()`) carry the new address, but the footer, /ziyaret and
-- the product pages read this row first, so without it every page would go
-- on naming the old mailbox beside legal texts naming the new one.
--
-- Deliberately narrow: only while the row still holds the exact superseded
-- value, so an address the owner has typed since is left alone. The sender
-- and any recipient set in Ayarlar are separate columns and stay as they
-- are; a recipient or reply-to left empty falls back to this one.
--
-- Runs once: guarded on this file's own `_migrations` row, so a replay of
-- the whole db/schema.sql bundle never undoes a later choice.
-- docs/DATABASE.md "Veri göçü bir kez koşar".

update public.settings
  set email = 'info@laffogato.net'
  where id = 'main'
    and email = 'info@nextgenlab.com.tr'
   and not exists (
     select 1
       from public._migrations as applied
      where applied.name = '20261229173500_settings_contact_email.sql'
   );
