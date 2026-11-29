import { NextResponse } from "next/server";

import { expireTags, panelMenuTag } from "@/lib/cache/tags";
import { chooseBranch } from "@/lib/panel/branches";
import {
  signedBy,
  signedCallerKeys,
  signedKeyHeader,
} from "@/lib/panel/signed-callers";

/**
 * `POST /api/panel/menu/mark`: the köşk's panel (ladmin) saying it wrote one
 * branch's menu (29 Kas 2026; lafmaliyet docs/planlar/kasa-menu-panelden.md
 * §3.5, carrier A). The site moves that branch's panel-menu marker
 * (change-marker.ts `readPanelMenuMarker`), the `panel` the branch's till
 * reads in `GET /api/pos/orders/version` every 20 seconds; on a new value
 * the till pulls the panel's own menu for its branch. The site keeps no
 * menu of the panel's: the marker carries no data.
 *
 * `{branch}`, the branch by `chooseBranch` (src/lib/panel/branches.ts):
 * unknown or malformed 400 `{error: "invalid", field: "branch"}`, none
 * named is the panel's default (the home branch). Other fields are ignored,
 * so a later panel may send more. In this order: the panel's key (LafPOS's
 * key: 403 once its signature is checked, the body never parsed: a till's
 * key must not make every till pull), the body, the branch. Then the
 * branch's tag expires (`panelMenuTag`): 200 `{ok: true}`.
 *
 * Nothing is read or written in the database: the tag lives in the Data
 * Cache only, so a mark does not wake the database (Neon) and the signal
 * stays as cheap as it was. The same mark twice moves the marker twice;
 * the till's pull is conditional, so a repeat costs one 304 at most.
 * Without the cache (`LAF_DATA_CACHE=off`) the expiry does nothing and the
 * signal sends no `panel`: the till then learns of the panel's menu from
 * its other carriers.
 *
 * Signed like the menu route (karaoke-sync-core.ts). No panel key: 503
 * `not_configured`. Bad, missing or stale signature: 401. Body over 1 KB:
 * 413.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** `{"branch":"…"}` is under 50 bytes; anything near this is not a mark. */
const PANEL_MENU_MARK_MAX_BODY_BYTES = 1024;

const NO_STORE = { "Cache-Control": "no-store" } as const;

function deny(status: number, error: string, extra: object = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
  // Both keys are checked so that LafPOS's is told 403, not 401; only the
  // panel's moves a marker.
  const keys = signedCallerKeys(process.env, ["panel", "lafpos"]);
  if (!keys?.panel) return deny(503, "not_configured");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > PANEL_MENU_MARK_MAX_BODY_BYTES) return deny(413, "too_large");
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > PANEL_MENU_MARK_MAX_BODY_BYTES) {
    return deny(413, "too_large");
  }
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "POST", url, body);
  if (!signer) return deny(401, "unauthorized");
  if (signer.caller !== "panel") return deny(403, "forbidden");
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return deny(400, "invalid", { field: "body" });
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return deny(400, "invalid", { field: "body" });
  }
  const choice = chooseBranch(
    process.env,
    signer.caller,
    (raw as { branch?: unknown }).branch,
  );
  if (!choice.ok) {
    return deny(choice.status, choice.error, { field: choice.field });
  }
  expireTags([panelMenuTag(choice.branch)]);
  return NextResponse.json(
    { ok: true },
    { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
  );
}
