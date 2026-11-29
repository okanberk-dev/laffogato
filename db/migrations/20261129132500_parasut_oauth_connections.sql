-- Paraşüt OAuth connections, one per branch (29 Nov 2026; docs/EARSIV.md §1).
--
-- The site signed in to Paraşüt with a user name and password
-- (grant_type=password). Paraşüt closes that login on 10 Dec 2026: from that
-- day no e-Arşiv invoice could be cut. The site now connects the way the
-- köşk's panel does since 24 Nov 2026: OAuth 2.0 Authorization Code + PKCE
-- against id.parasut.com, once, from the panel (Faturalar › Paraşüt
-- bağlantısı). The owner's condition (28 Nov 2026): each branch can add its
-- own Paraşüt account, and one branch connecting, refreshing or dropping
-- out never touches another's. So: one row per branch, locked on its own.
--
--   parasut_connections
--     One row per branch that typed its own DevHub client ("tuzla",
--     "marina"; src/lib/panel/branches.ts). "clientId" and "companyId" are
--     plain; "clientSecret" and "session" (the access and refresh tokens)
--     are sealed with AES-256-GCM under a key derived from
--     ADMIN_SESSION_SECRET (src/lib/invoice/oauth-box.ts): the database
--     alone cannot open them, and a value copied to another branch's row
--     does not open there. session = '' means "not connected". A refresh
--     runs with the row locked (SELECT ... FOR UPDATE), because Paraşüt's
--     refresh token is single-use: two requests refreshing at once would
--     spend the same one. "lastError" says why a session was dropped
--     (invalid_grant) or why the last refresh failed; never a token.
--
--   parasut_connect_requests
--     A connection being made: found only by the SHA-256 of the `state`
--     that came back from Paraşüt (the state itself is not stored in the
--     clear), single-use (deleted as it is read) and good for 10 minutes.
--     The PKCE verifier, the redirect address and the admin who started it
--     are in the sealed value.
--
--   invoices."parasutCompanyId"
--     The Paraşüt company a row's records (contact, sales invoice,
--     e-document) were made in, written before the first of them. A branch
--     that later connects its own account must not look for another
--     company's draft in it. '' on every row made before this migration:
--     those were all made with the one account of the day.
--
-- Additive only: two new tables and one column with a default. Row level
-- security on, no policy, like every other table. Re-runnable.
--
-- Rollback (roll the code back first; with no row here the old code signs
-- in with the password as before):
--   alter table public.invoices drop column if exists "parasutCompanyId";
--   drop table if exists public.parasut_connect_requests;
--   drop table if exists public.parasut_connections;

create table if not exists public.parasut_connections (
  branch          text primary key,
  "clientId"      text not null default '',
  "clientSecret"  text not null default '',
  "companyId"     text not null default '',
  session         text not null default '',
  "connectedAt"   text not null default '',
  "connectedBy"   text not null default '',
  "refreshedAt"   text not null default '',
  "lastError"     text not null default '',
  "lastErrorAt"   text not null default '',
  "updatedAt"     text not null,
  "updatedBy"     text not null default '',
  -- lafmaliyet's branch id rule (branches_id_ck there).
  constraint parasut_connections_branch_check
    check (branch ~ '^[a-z][a-z0-9-]{1,23}$'),
  constraint parasut_connections_company_check
    check ("companyId" ~ '^[0-9]{0,12}$')
);

alter table public.parasut_connections enable row level security;

create table if not exists public.parasut_connect_requests (
  "stateHash"  text primary key,
  branch       text not null,
  sealed       text not null,
  "createdAt"  text not null,
  "expiresAt"  text not null,
  constraint parasut_connect_requests_hash_check
    check ("stateHash" ~ '^[a-f0-9]{64}$'),
  constraint parasut_connect_requests_branch_check
    check (branch ~ '^[a-z][a-z0-9-]{1,23}$')
);

create index if not exists parasut_connect_requests_branch_idx
  on public.parasut_connect_requests (branch);

alter table public.parasut_connect_requests enable row level security;

alter table public.invoices
  add column if not exists "parasutCompanyId" text not null default '';
