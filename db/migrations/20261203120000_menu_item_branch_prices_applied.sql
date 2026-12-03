-- Tuzla'nın zamanlı fiyatı (3 Dec 2026; src/lib/panel/branch-prices-core.ts
-- `baseAt`, src/lib/admin/home-prices.ts, docs/PANEL-MENU.md "Şube fiyatı").
--
-- Until now the köşk's panel could schedule a price for a later instant
-- ("Yarın 05:00") only at a branch other than home: Marina's own price is a
-- row in menu_item_branch_prices, but Tuzla's (HOME_BRANCH) is the item's
-- base price in menu_items, so a Tuzla row was refused. Now the panel may
-- write a row for branch 'tuzla' too: a scheduled base price. Read time
-- resolves it (an unapplied home row whose "effectiveFrom" has passed
-- replaces the base, at Tuzla and at every branch without a price of its
-- own), and once due it is folded into menu_items."priceMinor" /
-- "priceMinorL" exactly once, so a later manual base write wins over it.
--
--   menu_item_branch_prices."appliedAt"
--                       null: not folded into the base yet. Set (ISO-8601
--                       UTC, as "effectiveFrom") by the one run that claimed
--                       the row (`update ... where "appliedAt" is null`).
--                       Only home rows ever get it; another branch's rows
--                       stay null and are read exactly as before.
--
-- Schema only: one nullable column and a partial index, no data written.
-- Re-runnable (`if not exists`); a replay of the bundle changes nothing.
--
-- Rollback (roll the code back first: it reads the column; a home row left
-- in the table is then ignored by the old code, which reads no home rows):
--   drop index if exists public.menu_item_branch_prices_pending_idx;
--   alter table public.menu_item_branch_prices
--     drop constraint if exists menu_item_branch_prices_applied_check;
--   alter table public.menu_item_branch_prices drop column if exists "appliedAt";

alter table public.menu_item_branch_prices
  add column if not exists "appliedAt" text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'menu_item_branch_prices_applied_check'
  ) then
    alter table public.menu_item_branch_prices
      add constraint menu_item_branch_prices_applied_check
      check ("appliedAt" is null or "appliedAt" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$');
  end if;
end
$$;

-- The rows with no "appliedAt": the home branch's scheduled prices not yet
-- folded into the base, but also every other branch's row (those never get
-- one). Every menu, order and panel read asks for the first kind
-- (`branch = 'tuzla' and "appliedAt" is null`), which this index serves
-- without reading the home branch's applied history.
create index if not exists menu_item_branch_prices_pending_idx
  on public.menu_item_branch_prices (branch, "effectiveFrom")
  where "appliedAt" is null;

-- NOTE: no insert into `_migrations` (scripts/db-migrate.mjs does it).
