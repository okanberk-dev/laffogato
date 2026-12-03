-- Tuzla's scheduled price folded into the base in one transaction (3 Dec
-- 2026; src/lib/admin/home-prices.ts, src/lib/panel/branch-prices-core.ts
-- `baseAt`, docs/PANEL-MENU.md "Tuzla'nın zamanlı fiyatı").
--
-- The first version claimed a due home row (`"appliedAt"` set) and wrote
-- menu_items in separate statements: a failure in between left the row
-- applied and the base old, so the scheduled price was lost for good (the
-- readers skip applied rows), and two runs on different clocks could fold
-- an older row over a newer one. This function does it all in one call,
-- one transaction:
--
--   apply_due_home_price(p_item, p_branch, p_now, p_applied_at)
--     1. locks the item's menu_items row (FOR NO KEY UPDATE, so inserts
--        that reference the item are not blocked): runs on the same item,
--        and a manual base write, wait for each other;
--     2. takes the latest of the item's p_branch rows not yet applied, with
--        a price, whose "effectiveFrom" is not after p_now (none: returns
--        no row, writes nothing);
--     3. marks every due row of the item not yet applied as applied
--        (p_applied_at), the superseded older ones and any row not later
--        than one already applied included;
--     4. writes the latest one's M and L into the base, unless a row at or
--        after its instant was applied before (that one is the base): L 0
--        keeps the base L, a single-size item stays single-size, and the
--        same price writes nothing;
--     5. returns one row per row it marked, `written` true on the one whose
--        price it wrote, with the item's name and the price before and
--        after (the caller's audit row).
--
-- p_now and p_applied_at are ISO-8601 UTC as `toISOString()` writes them,
-- as "effectiveFrom": text order is time order. Returns rows: called
-- through rpcRows() (CLAUDE.md rule 23). A call expires the menu's tags
-- like a menu_items write (src/lib/cache/tags.ts RPC_TAGS): the panel's
-- `menu.changed` ping and LafPOS's menu marker follow.
--
-- Re-runnable (`create or replace`). Rollback (roll the code back first; it
-- calls the function):
--   drop function if exists public.apply_due_home_price(text, text, text, text);
--
-- NOTE: no insert into `_migrations` (scripts/db-migrate.mjs does it).

create or replace function public.apply_due_home_price(
  p_item       text,
  p_branch     text,
  p_now        text,
  p_applied_at text
)
returns table (
  item_id           text,
  effective_from    text,
  created_by        text,
  item_name         text,
  previous_minor    integer,
  previous_minor_l  integer,
  price_minor       integer,
  price_minor_l     integer,
  written           boolean
)
language plpgsql
set search_path = ''
as $$
declare
  cur        record;
  latest     record;
  newest     text;
  next_m     integer;
  next_l     integer;
  did_write  boolean := false;
begin
  select m.id, m.name, m."priceMinor" as pm, m."priceMinorL" as pl
    into cur
    from public.menu_items m
   where m.id = p_item
     for no key update;
  if not found then
    return;
  end if;

  select r."effectiveFrom" as ef, r."priceMinor" as pm, r."priceMinorL" as pl
    into latest
    from public.menu_item_branch_prices r
   where r."menuItemId" = p_item
     and r.branch = p_branch
     and r."appliedAt" is null
     and r."priceMinor" is not null
     and r."effectiveFrom" <= p_now
   order by r."effectiveFrom" desc
   limit 1;
  if not found then
    return;
  end if;

  select max(r."effectiveFrom")
    into newest
    from public.menu_item_branch_prices r
   where r."menuItemId" = p_item
     and r.branch = p_branch
     and r."appliedAt" is not null;

  next_m := cur.pm;
  next_l := cur.pl;
  if newest is null or newest < latest.ef then
    next_m := latest.pm;
    next_l := case
      when coalesce(cur.pl, 0) > 0 and latest.pl > 0 then latest.pl
      else cur.pl
    end;
    if next_m is distinct from cur.pm or next_l is distinct from cur.pl then
      update public.menu_items m
         set "priceMinor" = next_m,
             "priceMinorL" = next_l,
             "updatedAt" = p_applied_at
       where m.id = p_item;
      did_write := true;
    end if;
  end if;

  return query
    update public.menu_item_branch_prices r
       set "appliedAt" = p_applied_at
     where r."menuItemId" = p_item
       and r.branch = p_branch
       and r."appliedAt" is null
       and r."effectiveFrom" <= p_now
    returning r."menuItemId",
              r."effectiveFrom",
              r."createdBy",
              cur.name::text,
              cur.pm,
              cur.pl,
              next_m,
              next_l,
              (did_write and r."effectiveFrom" = latest.ef);
end;
$$;
