-- Signing out of the panel revokes that session on the server (SHE-27,
-- decision D33 revisited, 2 Ara 2026; docs/AUDIT.md). "Çıkış" used to
-- delete only this browser's cookie: a copy of the same
-- `laffogato_panel_session` value stayed good for the rest of its seven
-- days while its signature and credential fingerprint held.
--
-- One row per signed-out session, not one per account: signing out on the
-- köşk computer kills that session and every copy of it, the owner's open
-- session on the phone stays. The cookie's format is unchanged; nobody signs
-- in again because of this table.
--
--   "tokenHash"  HMAC-SHA256 (hex) under the session key of the session's
--                four signed fields, read from a cookie whose signature was
--                checked (src/lib/admin/session-revocation-core.ts). The
--                token itself is never written.
--   email        the account the session belonged to (lower case)
--   "expiresAt"  when the cookie itself expires (ISO); after it the row
--                says nothing a signature check does not already say
--   "revokedAt"  when it was signed out (ISO)
--
-- Destruction: no retention.ts rule (that file mirrors the published
-- policy). Expired rows are deleted on every sign-out and by the daily cron
-- (`admin-session-revocations`); a row lives at most until its cookie would
-- have expired, seven days after sign-in, plus a day (docs/DATABASE.md).
--
-- Schema only: a new, empty table. Re-runnable (`if not exists`); a replay
-- of the bundle changes nothing. Rollback (signed-out copies work again
-- until they expire):
--   drop table if exists public.admin_session_revocations;

create table if not exists public.admin_session_revocations (
  "tokenHash" text primary key,
  email       text not null,
  "expiresAt" text not null,
  "revokedAt" text not null
);

create index if not exists admin_session_revocations_expires_idx
  on public.admin_session_revocations ("expiresAt");

alter table public.admin_session_revocations enable row level security;
