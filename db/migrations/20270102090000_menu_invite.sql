-- The automatic menu invitation (1 Oca 2027; docs/EMAIL-RESEND.md "Menü
-- daveti"): a commercial e-mail with four items of the live menu, to the
-- people who consented, every N weeks.
--
--   settings."menuInvite"
--     { "enabled": true | false, "everyWeeks": 1 | 2 | 4 }
--
-- `{}` (the default) reads as the code's own default: on, every two weeks,
-- the first one on 14 January 2027. The switch is in the panel (Kampanyalar
-- › Menü daveti). Who may receive it, the İYS gate and the way out are the
-- campaign tables' existing rules; this column adds none and loosens none.
--
-- Schema only: one column, no data written. Re-runnable (`if not exists`).
-- Rollback (the code reads a missing column as {}, so drop it only together
-- with the code):
--   alter table public.settings drop column if exists "menuInvite";

alter table public.settings add column if not exists "menuInvite" jsonb not null default '{}'::jsonb;
