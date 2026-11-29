// "Paraşüt bağlantısını sına" on Faturalar: one read of the company with the
// account a branch's invoices would use now (its own connection, the home
// branch's, or the password login of before; access-core.ts), so the
// operator knows it works before the first order needs it. It cuts nothing,
// writes nothing in Paraşüt and works whatever EARSIV_MODE is. The answer
// names what is wrong, never a value.

import { branchLabel } from "@/lib/panel/branches";

import type { AccessChoice } from "./access-core";
import { maskText } from "./invoice-core";
import {
  ParasutAuthError,
  ParasutError,
  type ParasutClient,
} from "./parasut-client";

export type ParasutCheck =
  | { ok: true; message: string }
  | { ok: false; error: string };

/** How long the check may take before it gives up. */
const CHECK_BUDGET_MS = 20_000;

/** What `InvoiceAccess` offers the check (access.ts). */
export interface CheckAccess {
  choose(row: null, branch: string): Promise<AccessChoice>;
  clientFor(
    row: null,
    branch: string,
  ): Promise<Pick<ParasutClient, "companyId" | "setDeadline" | "request">>;
}

function via(choice: Extract<AccessChoice, { ok: true }>, branch: string) {
  if (choice.via === "password") return "eski kullanıcı adı ve şifreyle giriş";
  return choice.branch === branch
    ? `${branchLabel(branch)} şubesinin bağlantısı`
    : `${branchLabel(choice.branch)} şubesinin bağlantısı (${branchLabel(branch)} kendi hesabını bağlamadı)`;
}

export async function checkParasutConnection(
  access: CheckAccess,
  branch: string,
  now: () => number = Date.now,
): Promise<ParasutCheck> {
  const choice = await access.choose(null, branch);
  if (!choice.ok) return { ok: false, error: choice.message };
  try {
    const client = await access.clientFor(null, branch);
    client.setDeadline(now() + CHECK_BUDGET_MS);
    // The smallest read that needs both the sign-in and the company.
    await client.request("GET", "contacts", { query: { "page[size]": 1 } });
    return {
      ok: true,
      message: `Paraşüt bağlantısı çalışıyor (${via(choice, branch)}): giriş yapıldı ve ${client.companyId} numaralı firma okunabildi.`,
    };
  } catch (err) {
    // A refused sign-in, or a session that is gone: the sentence is the
    // client's own (which value to check, or "yeniden bağla").
    if (err instanceof ParasutAuthError) {
      return { ok: false, error: maskText(err.message) };
    }
    if (
      err instanceof ParasutError &&
      (err.status === 403 || err.status === 404)
    ) {
      return {
        ok: false,
        error: `Giriş yapıldı ama ${choice.companyId} numaralı firma okunamadı: firma numarasını ve Paraşüt'te bağlantıyı kuran kullanıcının "Uygulama Entegrasyonları" iznini kontrol et (Ayarlar › Kullanıcılar › Düzenle).`,
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Paraşüt'e ulaşılamadı: ${maskText(message)}` };
  }
}
