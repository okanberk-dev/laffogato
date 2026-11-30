-- The corporate invoice a customer asks for at checkout (EF1, 30 Nov 2026;
-- docs/EARSIV.md §10, src/lib/invoice/corporate.ts). The web checkout and
-- the app's `POST /orders` (`corporateInvoice`, optional) may now name the
-- buyer of the order's invoice: legal title, 10-digit VKN or 11-digit
-- TCKN, tax office and billing address. The invoice run cuts the order's
-- invoice to that buyer: an e-Fatura when the number is a GİB e-Fatura
-- user (Paraşüt `e_invoice_inboxes`), an e-Arşiv otherwise.
--
--   "invoiceBuyer"  {title, taxNumber, taxOffice, city, district, address}
--                   or '{}' (no corporate invoice; every existing row)
--
-- Schema only: one added column with a default. No existing row is
-- changed (they all read '{}', invoiced to the final consumer as before).
-- Re-runnable (`add column if not exists`); a replay of the bundle changes
-- nothing. Rollback:
--   alter table public.orders drop column if exists "invoiceBuyer";

alter table public.orders
  add column if not exists "invoiceBuyer" jsonb not null default '{}'::jsonb;
