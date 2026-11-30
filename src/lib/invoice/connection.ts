// "Paraşüt bağlantısını sına" on Faturalar: one access token (from the
// Asil panel, or the password fallback until 10 December 2026) and one read
// of the company, so the operator knows the variables in Vercel are right
// before the first order needs them. It cuts nothing, writes nothing in
// Paraşüt and works whatever EARSIV_MODE is. The answer names what is
// wrong and where the token came from, never a value.

import { parasutMissing, parasutReadConfig } from "./config";
import { maskText } from "./invoice-core";
import {
  ParasutAuthError,
  ParasutClient,
  ParasutError,
  ParasutPanelTokenError,
  type ParasutDeps,
} from "./parasut-client";
import type { TokenSource } from "./parasut-panel-token";

type Env = Record<string, string | undefined>;

export type ParasutCheck =
  | {
      ok: true;
      source: TokenSource | null;
      /**
       * When the password login stood in: the panel's code and why, in a
       * few Turkish words (parasut-panel-token.ts › panelFallbackReason).
       */
      fallback: { code: string; reason: string } | null;
    }
  | { ok: false; error: string };

/** How long the check may take before it gives up. */
const CHECK_BUDGET_MS = 20_000;

export async function checkParasutConnection(
  env: Env,
  deps: ParasutDeps,
): Promise<ParasutCheck> {
  const cfg = parasutReadConfig(env);
  if (!cfg) {
    const missing = parasutMissing(env);
    return {
      ok: false,
      error:
        missing.length > 0
          ? `Paraşüt bilgileri eksik: ${missing.join(", ")}.`
          : "PARASUT_BASE_URL https ile başlayan bir sunucu adresi olmalı.",
    };
  }
  const client = new ParasutClient(cfg, deps);
  client.setDeadline((deps.now ?? Date.now)() + CHECK_BUDGET_MS);
  try {
    // The smallest read that needs both the login and the company.
    await client.request("GET", "contacts", { query: { "page[size]": 1 } });
    return {
      ok: true,
      source: client.tokenSource,
      fallback: client.panelFallback,
    };
  } catch (err) {
    if (err instanceof ParasutPanelTokenError) {
      return { ok: false, error: err.message };
    }
    if (err instanceof ParasutAuthError && client.tokenSource === "panel") {
      return { ok: false, error: err.message };
    }
    if (err instanceof ParasutAuthError) {
      return {
        ok: false,
        error:
          "Paraşüt girişi reddedildi: kullanıcı adı, şifre ya da uygulama kimliği / sırrı yanlış.",
      };
    }
    if (
      err instanceof ParasutError &&
      (err.status === 403 || err.status === 404)
    ) {
      return {
        ok: false,
        error:
          "Giriş yapıldı ama PARASUT_COMPANY_ID'deki firma okunamadı: firma numarasını ve Paraşüt kullanıcısının o firmaya erişimini kontrol et.",
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Paraşüt'e ulaşılamadı: ${maskText(message)}` };
  }
}
