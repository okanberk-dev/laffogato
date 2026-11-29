import "server-only";

import {
  productionInvoiceAccess,
  storedRowBranch,
  type AccessRow,
} from "./access";
import { parasutBaseUrl, parasutReadConfig } from "./config";
import { invoicePdfName, type InvoiceRow } from "./invoice-core";
import { oauthBoxReady } from "./oauth-box";
import { ParasutNotConnectedError } from "./parasut-client";

/**
 * Whether issued invoices can be read back from Paraşüt at all: the
 * password login's credentials are set, or a connected account could be
 * (EARSIV_MODE does not matter). Without either no surface offers a
 * download, and the routes answer 404 instead of a 503 that "birazdan
 * yeniden dene" could never cure. Whether the invoice's own company is
 * connected right now is asked when the PDF is (fetchInvoicePdf): that is
 * in the database, and this is read while a page draws.
 */
export function invoicePdfAvailable(): boolean {
  if (parasutBaseUrl(process.env) === null) return false;
  return parasutReadConfig(process.env) !== null || oauthBoxReady();
}

/**
 * An issued invoice's PDF, fresh from Paraşüt: its one-hour URL is asked
 * for, downloaded here (https, size-capped, `%PDF` checked) and streamed to
 * the panel or the member; the browser never goes to Paraşüt and the file
 * is not stored. Read from the company the invoice was cut in (its
 * branch's connection, the home branch's or the password login:
 * access-core.ts), whatever EARSIV_MODE says, so invoices cut while the
 * automation was on stay downloadable after it is turned off. Null when the
 * row has no e-document or that company has no way in; throws when Paraşüt
 * fails.
 */
export async function fetchInvoicePdf(
  row: Pick<InvoiceRow, "eDocumentType" | "sourceKind" | "sourceId"> &
    AccessRow,
  budgetMs = 25_000,
): Promise<Buffer | null> {
  if (!row.eDocumentId) return null;
  const access = await productionInvoiceAccess();
  if (!access) return null;
  access.setDeadline(Date.now() + budgetMs);
  let client;
  try {
    client = await access.clientFor(row, await storedRowBranch(row));
  } catch (err) {
    if (err instanceof ParasutNotConnectedError) return null;
    throw err;
  }
  const url = await client.pdfUrl(
    row.eDocumentType || "e_archives",
    row.eDocumentId,
    3,
  );
  if (!url) return null;
  return client.downloadPdf(url);
}

/** The PDF as a download: private, never cached, never sniffed. */
export function invoicePdfResponse(
  row: Pick<InvoiceRow, "invoiceNo" | "sourceLabel">,
  pdf: Buffer,
): Response {
  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoicePdfName(row)}"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function invoicePdfNotFound(): Response {
  return new Response("Bulunamadı.", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function invoicePdfUnavailable(): Response {
  return new Response("Fatura şu an alınamadı. Birazdan yeniden dene.", {
    status: 503,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Retry-After": "30",
    },
  });
}
