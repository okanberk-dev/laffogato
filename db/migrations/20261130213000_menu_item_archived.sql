-- Menüden kaldır (M-C1, S4; 30 Nov 2026; the Asil panel's design
-- docs/planlar/menu-yonetimi.md §4.5 and §6.1; tests/sube/menu-archive*.test.ts).
--
-- "Tükendi" is one branch's, for today; "Menüden kaldır" is every branch's,
-- for good: the item is no longer sold (the app, the web, the table's QR
-- menu, order pricing, every till), its history stays, and "Menüye geri
-- koy" brings it back. Until now the menu's own flag (`"isActive"`) was the
-- only way to take an item off, and it reads the same as a draft or a
-- one-tap "Tükendi" on the site's list.
--
-- One added column: `"archivedAt"`, null for every item (none is archived
-- yet). Set: the item was taken off the menu then (`POST /api/panel/menu`
-- `{archived: true}`, or the site's list "Menüden kaldır"), and the menu's
-- flag is off in the same UPDATE. Every customer face also reads it
-- (src/lib/panel/menu-archive-core.ts), so a flag switched back on by
-- mistake does not sell an archived item.
--
-- Additive and safe to run again: `add column if not exists`, no default to
-- backfill, no row touched. The bundle may re-run it (src/lib/db/bootstrap.ts,
-- docs/DATABASE.md "Veri göçü bir kez koşar"); nothing changes then.
--
-- Rollback: revert the code; the column may stay (older code does not read
-- it). Before that, an archived item whose flag someone switched back on
-- would be sold again by the older code: none is, as long as the site's
-- list and the panel refuse to open an archived item, which this change
-- makes them do.

alter table public.menu_items
  add column if not exists "archivedAt" timestamptz;

-- NOTE: no insert into `_migrations` (scripts/db-migrate.mjs does it).
