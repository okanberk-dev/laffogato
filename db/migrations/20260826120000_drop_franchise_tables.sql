-- Drop the franchise tables.
--
-- The franchise page and its admin screens were removed from the app; nothing
-- in src/ references these tables any more, so they are schema for a feature
-- that no longer exists. Dropping them keeps the database honest about what
-- the product actually is.
--
-- `if exists` so the migration is safe on a database created after this point,
-- and `cascade` to take the indexes and constraints with them.
--
-- franchise_applications came back on 22 Nov 2026
-- (20261122135425_franchise_applications.sql, the site's /franchise form)
-- under the same name. Its drop is therefore guarded on this file's own
-- `_migrations` row (30 Nov 2026): a replay of the whole db/schema.sql bundle
-- (a hand apply, or the app's bootstrap before it ran only missing files)
-- would otherwise drop the live table with every application in it, and
-- 20261122135425 would create it again empty. The other two names were
-- never reused: a replay creates them empty in 20260602120000 and drops them
-- here again, which is what keeps them gone, so they stay unguarded.

do $$
begin
  if not exists (
    select 1
      from public._migrations
     where name = '20260826120000_drop_franchise_tables.sql'
  ) then
    drop table if exists public.franchise_applications cascade;
  end if;
end
$$;
drop table if exists public.franchise_process cascade;
drop table if exists public.franchise_packages cascade;
