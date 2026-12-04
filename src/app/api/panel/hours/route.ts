import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { safeAudit } from "@/lib/admin/audit";
import {
  getSettings,
  writeBranchHours,
  type AdminSettings,
  type BranchHoursWrite,
} from "@/lib/admin/store";
import { branchHoursView } from "@/lib/mobile/branch-hours";
import { branchHoursLabel, hoursLabel } from "@/lib/mobile/menu-mapper";
import {
  HOME_BRANCH,
  chooseBranch,
  siteBranches,
  splitBranch,
} from "@/lib/panel/branches";
import {
  PANEL_HOURS_MAX_BODY_BYTES,
  PANEL_HOURS_VERSION,
  panelHoursItem,
  parsePanelHoursWrite,
  type PanelHoursItem,
} from "@/lib/panel/hours-link-core";
import {
  signedBy,
  signedCallerKeys,
  signedKeyHeader,
  type SignedCaller,
} from "@/lib/panel/signed-callers";

/**
 * A branch's opening hours, from the köşk's panel (4 Dec 2026;
 * docs/PANEL-HOURS.md).
 *
 *   GET  /api/panel/hours            every branch the site knows, Tuzla first
 *   POST /api/panel/hours            { branch, weeklyHours | null, actor? }
 *
 * Signed with the panel's key alone (`KARAOKE_SYNC_SECRET`, the same
 * signature as every `/api/panel/*` route); LafPOS's key is 401. Tuzla's
 * week is `settings.weeklyHours` (written only here; Ayarlar › Saatler
 * shows it read-only); another
 * branch's is its entry in `settings.branchHours`, `null` taking it out
 * (back to the site's line for it: Marina 10:00 - 23:00). Every reader of a
 * branch's hours goes by the result at once: its table orders, `/masa`,
 * `GET /api/mobile/v1/live-status?branch=` and `/bootstrap`, `/ziyaret`
 * and its order mails (src/lib/mobile/branch-hours.ts).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** The köşk's panel alone, with its own key. */
const CALLERS: readonly SignedCaller[] = ["panel"];

function deny(status: number, error: string, extra: object = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

function itemFor(
  branch: string,
  settings: Pick<AdminSettings, "weeklyHours" | "branchHours">,
): PanelHoursItem {
  const view = branchHoursView(
    branch,
    settings.weeklyHours,
    settings.branchHours,
  );
  const label =
    view.source === "settings" && view.weeklyHours
      ? hoursLabel(view.weeklyHours)
      : branchHoursLabel(view);
  return panelHoursItem(view, label);
}

export async function GET(request: Request) {
  const keys = signedCallerKeys(process.env, CALLERS);
  if (!keys) return deny(503, "not_configured");
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "GET", url, "");
  if (!signer) return deny(401, "unauthorized");
  let settings: AdminSettings;
  try {
    settings = await getSettings();
  } catch (err) {
    console.error("[panel-hours] settings could not be read", err);
    return deny(503, "unavailable");
  }
  const known = siteBranches(process.env);
  const branches = [HOME_BRANCH, ...known.filter((b) => b !== HOME_BRANCH)].map(
    (b) => itemFor(b, settings),
  );
  return NextResponse.json(
    { version: PANEL_HOURS_VERSION, branches },
    { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
  );
}

export async function POST(request: Request) {
  const keys = signedCallerKeys(process.env, CALLERS);
  if (!keys) return deny(503, "not_configured");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > PANEL_HOURS_MAX_BODY_BYTES) return deny(413, "too_large");
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > PANEL_HOURS_MAX_BODY_BYTES) {
    return deny(413, "too_large");
  }
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "POST", url, body);
  if (!signer) return deny(401, "unauthorized");
  const { caller } = signer;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return deny(400, "invalid", { field: "body" });
  }
  const split = splitBranch(raw);
  // The branch is said, never assumed: a write without one would land on
  // Tuzla's live hours (`chooseBranch`'s default for the panel).
  if (typeof split.branch !== "string" || split.branch === "") {
    return deny(400, "invalid", { field: "branch" });
  }
  const choice = chooseBranch(process.env, caller, split.branch);
  if (!choice.ok) {
    return deny(choice.status, choice.error, { field: choice.field });
  }
  const { branch } = choice;
  const parsed = parsePanelHoursWrite(split.rest);
  if (!parsed.ok) return deny(400, "invalid", { field: parsed.field });
  if (branch === HOME_BRANCH && parsed.weeklyHours === null) {
    // Tuzla has no default to go back to: its week is the settings'.
    return deny(400, "invalid", { field: "weeklyHours" });
  }

  let result: BranchHoursWrite;
  try {
    result = await writeBranchHours(branch, parsed.weeklyHours);
  } catch (err) {
    console.error("[panel-hours] hours could not be written", err);
    return deny(503, "unavailable");
  }
  // From here on the write is done: nothing below may turn it into an
  // error, or the panel would show a save the site has taken as failed.
  if (result.changed) {
    await safeAudit({
      action: "update",
      entity: "settings",
      entityId: `hours:${branch}`,
      actor: `${caller}:${parsed.actor}`,
      payload: {
        branch,
        before: result.before,
        after: result.after,
        via: caller,
      },
    });
    try {
      // The settings write already expired the cached reads (`pub:site`);
      // the pages that print hours are drawn again too, as after Ayarlar.
      revalidatePath("/");
      revalidatePath("/ziyaret");
      revalidatePath("/admin/ayarlar");
      revalidatePath("/admin/mobil/canli-durum");
    } catch (err) {
      console.error("[panel-hours] pages could not be revalidated", err);
    }
  }
  return NextResponse.json(
    {
      ok: true,
      branch,
      changed: result.changed,
      hours: itemFor(branch, result.settings),
    },
    { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
  );
}
