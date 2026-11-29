import { safeAudit } from "@/lib/admin/audit";
import { getAdminSession, isAdminSessionUnavailable } from "@/lib/admin/auth";
import { setAdminFlash } from "@/lib/admin/flash";
import type { AdminFlashTone } from "@/lib/admin/flash-core";
import { canAccess } from "@/lib/admin/roles";
import { isDbUnreachable } from "@/lib/db/health";
import { productionInvoiceAccess } from "@/lib/invoice/access";
import { checkParasutConnection } from "@/lib/invoice/connection";
import {
  finishParasutConnect,
  ParasutConnectError,
  productionOAuthDeps,
} from "@/lib/invoice/oauth";
import { stateHash } from "@/lib/invoice/oauth-core";
import { INVOICES_PATH } from "@/lib/invoice/panel-core";
import { branchLabel } from "@/lib/panel/branches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
} as const;

/** Where the admin lands: Faturalar, at the connection card. */
const CARD = `${INVOICES_PATH}#parasut-baglantisi`;

/**
 * `GET /admin/faturalar/parasut/geri` - Paraşüt's return address, the one
 * written into DevHub's "Redirect URL" (docs/EARSIV.md §1). The
 * authorisation code is changed for the tokens here, and the session is
 * sealed into the row of the branch the connection was started for.
 *
 * The request is found only by the `state` that came back, and is deleted
 * as it is read: an unknown state, a stale one (10 minutes), a second use,
 * or an admin other than the one who started it leaves the code unused
 * (oauth.ts `finishParasutConnect`). The branch is never read from the
 * address: it is in the sealed request.
 *
 * Whatever happens the admin is sent straight on to Faturalar with a toast
 * (a cookie, never the address): the code and the state do not stay in the
 * address bar or the history, and nothing of them is logged.
 *
 * A route handler is not behind `requireRole`, so the session and the role
 * are checked here. The admin's cookie is `SameSite=Lax`: it comes along on
 * this top-level GET from Paraşüt.
 */
export async function GET(request: Request) {
  let session;
  try {
    session = await getAdminSession();
  } catch (err) {
    if (!isAdminSessionUnavailable(err) && !isDbUnreachable(err)) throw err;
    return new Response("Oturum şu an doğrulanamadı. Birazdan yeniden dene.", {
      status: 503,
      headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (!session) return go("/admin/giris");
  if (!canAccess("invoices", session.role)) return go("/admin");

  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const deps = await productionOAuthDeps();

  // Consent refused at Paraşüt: an error comes back instead of a code.
  const refused = params.get("error");
  if (refused) {
    // The request is spent either way.
    if (state) {
      await deps.store.takeRequest(stateHash(state)).catch(() => null);
    }
    return back(
      refused === "access_denied"
        ? "Paraşüt'te izin verilmedi; bağlantı kurulmadı."
        : `Paraşüt bağlantıyı tamamlamadı (${/^[a-z_]{1,40}$/.test(refused) ? refused : "hata"}). Yeniden dene.`,
      "danger",
    );
  }

  let branch: string;
  try {
    ({ branch } = await finishParasutConnect(
      { code: params.get("code"), state },
      { email: session.email },
      deps,
    ));
  } catch (err) {
    if (err instanceof ParasutConnectError) return back(err.message, "danger");
    console.error(
      "[earsiv] connect return failed:",
      err instanceof Error ? err.name : "unknown",
    );
    return back("Bağlantı tamamlanamadı. Birazdan yeniden dene.", "danger");
  }
  await safeAudit({
    action: "update",
    entity: "invoice",
    entityId: `parasut:${branch}`,
    actor: session.email,
    payload: { event: "parasut_connected", branch },
  });

  // One read, so the admin learns now whether the company number and the
  // user's permission are right. The connection stands either way.
  const label = branchLabel(branch);
  try {
    const access = await productionInvoiceAccess();
    const check = access ? await checkParasutConnection(access, branch) : null;
    if (check && !check.ok) {
      return back(
        `${label} şubesinin Paraşüt hesabı bağlandı, ama deneme okuması olmadı: ${check.error}`,
        "warning",
      );
    }
  } catch {
    // The check is a courtesy: "Bağlantıyı sına" is on the card.
  }
  return back(
    `${label} şubesinin Paraşüt hesabı bağlandı. Faturalar artık bu bağlantıyla kesilir.`,
    "success",
  );
}

async function back(message: string, tone: AdminFlashTone): Promise<Response> {
  await setAdminFlash(message, tone);
  return go(CARD);
}

/** 303 to one of this site's own paths. */
function go(path: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: path, ...NO_STORE },
  });
}
