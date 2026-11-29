import { safeAudit } from "@/lib/admin/audit";
import { getAdminSession, isAdminSessionUnavailable } from "@/lib/admin/auth";
import { canAccess } from "@/lib/admin/roles";
import { isDbUnreachable } from "@/lib/db/health";
import {
  ParasutConnectError,
  productionOAuthDeps,
  startParasutConnect,
} from "@/lib/invoice/oauth";
import { INVOICES_PATH } from "@/lib/invoice/panel-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
} as const;

/**
 * `POST /admin/faturalar/parasut/baglan` - "Paraşüt hesabını bağla"
 * (docs/EARSIV.md §1): starts connecting a branch's Paraşüt account and
 * answers `{ url }`, Paraşüt's own sign-in and consent screen, which the
 * button then opens.
 *
 * Only the panel's own button starts it: a POST from this origin, in an
 * admin's session, with the `invoices` role. An address typed in the bar, a
 * link, or a form on another site starts nothing (the GET below only goes
 * back to Faturalar). The answer is JSON read by the button and not a
 * redirect: the panel's Content-Security-Policy keeps `form-action` to this
 * site, and a form whose answer redirects to Paraşüt is stopped by it.
 *
 * The PKCE verifier, the state, the branch and the admin are kept, sealed,
 * until Paraşüt sends the admin back to `parasut/geri` (oauth.ts). Nothing
 * secret is in the answer: the address carries the Client ID, the state and
 * the PKCE challenge, as OAuth has it.
 *
 * A route handler is not behind `requireRole` and `proxy.ts` only redirects
 * page views, so the origin, the session and the role are checked here.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return answer(
      { error: "forbidden", message: "Bu istek kabul edilmedi." },
      403,
    );
  }
  let session;
  try {
    session = await getAdminSession();
  } catch (err) {
    if (!isAdminSessionUnavailable(err) && !isDbUnreachable(err)) throw err;
    return answer(
      {
        error: "unavailable",
        message: "Oturum şu an doğrulanamadı. Birazdan yeniden dene.",
      },
      503,
    );
  }
  if (!session) {
    return answer({ error: "unauthorized", message: "Giriş gerekli." }, 401);
  }
  if (!canAccess("invoices", session.role)) {
    return answer(
      { error: "forbidden", message: "Bu işleme yetkin yok." },
      403,
    );
  }
  let branch = "";
  try {
    branch = String((await request.formData()).get("branch") ?? "").trim();
  } catch {
    branch = "";
  }
  try {
    const url = await startParasutConnect(
      branch,
      session.email,
      await productionOAuthDeps(),
    );
    await safeAudit({
      action: "update",
      entity: "invoice",
      entityId: `parasut:${branch}`,
      actor: session.email,
      payload: { event: "parasut_connect_started", branch },
    });
    return answer({ url }, 200);
  } catch (err) {
    if (err instanceof ParasutConnectError) {
      return answer({ error: "refused", message: err.message }, 409);
    }
    // The name only: an error here can carry a row.
    console.error(
      "[earsiv] connect start failed:",
      err instanceof Error ? err.name : "unknown",
    );
    return answer(
      {
        error: "failed",
        message: "Bağlantı başlatılamadı. Birazdan yeniden dene.",
      },
      500,
    );
  }
}

/** An old link or the address bar: nothing is started. */
export async function GET() {
  return new Response(null, {
    status: 303,
    headers: { Location: INVOICES_PATH, ...NO_STORE },
  });
}

function answer(body: object, status: number): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

/**
 * Only the panel's own page: Sec-Fetch-Site "same-origin", or on an older
 * browser an Origin whose host is ours (as `/admin/gorsel-yukle`).
 */
function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    return false;
  }
}
