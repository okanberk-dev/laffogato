-- Kalemin şubeleri (Ş-E3, S3; 30 Nov 2026; the Asil panel's design
-- docs/planlar/kasa-menu-panelden.md §8.1; tests/sube/menu-listed*.test.ts).
--
-- Until now a branch had two things of its own per item: "Satışta /
-- Tükendi" (`menu_item_availability`) and a price
-- (`menu_item_branch_prices`). "This item is not on this branch's menu at
-- all" had no place: since 29 Nov 2026 an item the panel opens is closed at
-- every other branch with a "Tükendi" row (POST /api/panel/menu/items), and
-- those rows fill that branch's Tükenenler list (Marina's till lists Tuzla's
-- products as sold out).
--
-- One added column: `listed`, default true. An item is sold at a branch
-- when it is on the menu (`menu_items."isActive"`), listed at that branch and
-- not sold out there (src/lib/panel/menu-availability-core.ts
-- `soldAtBranch`). No row: listed and on sale (today's rule). Every reader
-- of the rows (the app's menu, the web, the table's QR menu, order pricing,
-- the panel's read, the tills' version signal) goes through that rule.
--
-- Data step: the "Tükendi" rows the panel's open wrote (the `create` audit
-- row's `closedBranches`) become "not listed" (listed = false, "isActive" =
-- true), only while untouched since the open: still closed, written by the
-- open's actor, not after the audit row. A row a till or the panel wrote
-- later (opened, or opened and closed again) is that branch's own and stays
-- as it is. An open whose audit row was not written (`safeAudit` never
-- throws) keeps its "Tükendi" row; no harm. Nothing a customer sees changes:
-- a "Tükendi" item and a not listed one are both left out of the branch's
-- menu. The rows' stamps are not moved (lafmaliyet's sold-out marker keys on
-- them).
--
-- Re-runnable: the step only touches rows still listed and closed.
--
-- Rollback (before the code is reverted): every not listed row back to a
-- "Tükendi", so the older code, which does not read the column, does not put
-- them on sale (Marina-only items included, once the panel writes them):
--   update public.menu_item_availability
--      set "isActive" = false
--    where listed = false;
-- Then revert the code; the column may stay.

alter table public.menu_item_availability
  add column if not exists listed boolean not null default true;

-- One statement (data-modifying CTEs see one snapshot), so the file also
-- runs from db/schema.sql in a console that commits every statement.
with opened as (
  select a."entityId" as id,
         b.branch,
         a.actor,
         a."createdAt"
  from public.audit_logs a
  cross join lateral jsonb_array_elements_text(
    case
      when jsonb_typeof(a.payload -> 'closedBranches') = 'array'
        then a.payload -> 'closedBranches'
      else '[]'::jsonb
    end
  ) as b(branch)
  where a.entity = 'menu_item'
    and a.action = 'create'
    and a.payload ->> 'via' = 'panel'
)
update public.menu_item_availability r
   set listed = false,
       "isActive" = true
  from opened o
 where r."menuItemId" = o.id
   and r.branch = o.branch
   and r.branch <> 'tuzla'
   and r.listed = true
   and r."isActive" = false
   and r."updatedBy" = o.actor
   and r."updatedAt" <= o."createdAt";

-- NOTE: no insert into `_migrations` (scripts/db-migrate.mjs does it).
