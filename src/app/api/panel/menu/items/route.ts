import { NextResponse } from "next/server";

import { listAuditLogs, safeAudit } from "@/lib/admin/audit";
import { getBranchAvailability } from "@/lib/admin/menu-availability";
import {
  createMenuItem,
  listMenuItemsForPanel,
  markMenuPricesChanged,
  MENU_CATEGORY_KEYS,
  MENU_CATEGORY_LABELS,
  NO_BACKDROP,
  type MenuCategoryKey,
  type MenuItemPanelView,
} from "@/lib/admin/store";
import { HOME_BRANCH } from "@/lib/panel/branches";
import { itemAtBranch } from "@/lib/panel/menu-availability-core";
import {
  findSameName,
  openedByRequest,
  PANEL_MENU_CREATE_HUE,
  parsePanelMenuCreate,
  sortOrderAtEnd,
} from "@/lib/panel/menu-create-core";
import {
  PANEL_MENU_MAX_BODY_BYTES,
  panelAuditActor,
  toPanelMenuItem,
} from "@/lib/panel/menu-link-core";
import {
  signedBy,
  signedCallerKeys,
  signedKeyHeader,
  type SignedBy,
} from "@/lib/panel/signed-callers";

/**
 * `POST /api/panel/menu/items`: the köşk's panel opens a menu item
 * (menu-create-core.ts, docs/PANEL-MENU.md "Kalem açma"). The read
 * announces it (`writes.create` in `GET /api/panel/menu`).
 *
 * `{requestId, actor, name, categoryKey, priceMinor, priceMinorL?,
 * taxRatePct?, onMenu?, desc?}`. In this order: the panel's key (LafPOS's
 * key: 403 once its signature is checked, the body never parsed, nothing
 * read), the body, the menu's items, the same name. An item with the same
 * name: 409 `{error: "duplicate_name", item}`, or, when that item's
 * `create` audit row carries this `requestId`, 200 `{item, created: false}`
 * (the same open sent again, nothing written). Otherwise the site's own
 * `createMenuItem`, at the end of its category, then the price list's mark
 * when it is on the menu (as the menu form) and the audit row `create`,
 * "panel:<actor>", with the `requestId`: 201 `{item, created: true}`. The
 * write expires `pub:menu` in the data layer: the site, the table's QR menu
 * and the app show the item, the panel gets its ping and every till's menu
 * marker moves.
 *
 * `item` is the read's shape for the home branch, the panel's own read.
 * Signed like the menu route (karaoke-sync-core.ts). No panel key: 503.
 * Bad, missing or stale signature: 401. Body over 4 KB: 413.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function deny(status: number, error: string, extra: object = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

/** An item in the read's shape, as the home branch (the panel's read) sees it. */
async function homeShape(item: MenuItemPanelView) {
  const row = await getBranchAvailability(item.id, HOME_BRANCH);
  return toPanelMenuItem(
    itemAtBranch(item, row),
    MENU_CATEGORY_LABELS[item.categoryKey] ?? item.categoryKey,
  );
}

function answer(status: number, body: object, signer: SignedBy) {
  return NextResponse.json(body, {
    status,
    headers: { ...NO_STORE, ...signedKeyHeader(signer) },
  });
}

export async function POST(request: Request) {
  // Both keys are checked so that LafPOS's is told 403, not 401; only the
  // panel's opens an item.
  const keys = signedCallerKeys(process.env, ["panel", "lafpos"]);
  if (!keys?.panel) return deny(503, "not_configured");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > PANEL_MENU_MAX_BODY_BYTES) return deny(413, "too_large");
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > PANEL_MENU_MAX_BODY_BYTES) {
    return deny(413, "too_large");
  }
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "POST", url, body);
  if (!signer) return deny(401, "unauthorized");
  // The till's key sits on the café's machine: a stolen machine must not
  // put a new item, at a price of its choosing, on the app's menu.
  if (signer.caller !== "panel") return deny(403, "forbidden");
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return deny(400, "invalid", { field: "body" });
  }
  const parsed = parsePanelMenuCreate(raw, MENU_CATEGORY_KEYS);
  if (!parsed.ok) return deny(400, "invalid", { field: parsed.field });
  const { create } = parsed;

  let items: MenuItemPanelView[];
  try {
    items = await listMenuItemsForPanel();
    const same = findSameName(items, create.name);
    if (same) {
      // The open's own row says whether this request made the item: read
      // by the (entity, entityId) index, only when the name is taken.
      const rows = await listAuditLogs({
        entity: "menu_item",
        entityId: same.id,
        action: "create",
        limit: 20,
      });
      const item = await homeShape(same);
      return openedByRequest(rows, create.requestId)
        ? answer(200, { item, created: false }, signer)
        : deny(409, "duplicate_name", { item });
    }
  } catch (err) {
    console.error("[panel-menu] menu could not be read for an open", err);
    return deny(503, "unavailable");
  }

  let created: MenuItemPanelView;
  try {
    // The menu form's new item with its photo, tags and allergens left
    // empty: no photo (no scene pick), the form's colour, allergens "not
    // entered" (null).
    created = await createMenuItem({
      ...NO_BACKDROP,
      categoryKey: create.categoryKey as MenuCategoryKey,
      name: create.name,
      desc: create.desc,
      priceMinor: create.priceMinor,
      priceMinorL: create.priceMinorL,
      hue: PANEL_MENU_CREATE_HUE,
      image: "",
      tags: [],
      taxRatePct: create.taxRatePct,
      allergens: null,
      isActive: create.onMenu,
      sortOrder: sortOrderAtEnd(items, create.categoryKey),
    });
  } catch (err) {
    console.error("[panel-menu] item could not be opened", err);
    return deny(503, "unavailable");
  }

  // From here on the item is open: nothing below may turn it into an
  // error, or the panel would not link the item it opened. The mark and
  // the audit row never throw.
  // A price on the menu that was not there before: the list changed.
  if (created.isActive) await markMenuPricesChanged(new Date());
  await safeAudit({
    action: "create",
    entity: "menu_item",
    entityId: created.id,
    actor: panelAuditActor(create.actor, "panel"),
    payload: {
      name: created.name,
      categoryKey: created.categoryKey,
      priceMinor: created.priceMinor,
      priceMinorL: created.priceMinorL,
      taxRatePct: create.taxRatePct,
      onMenu: created.isActive,
      requestId: create.requestId,
      via: "panel",
    },
  });
  // A new item has no branch row: as the home branch reads it.
  const item = toPanelMenuItem(
    itemAtBranch(created, null),
    MENU_CATEGORY_LABELS[created.categoryKey] ?? created.categoryKey,
  );
  return answer(201, { item, created: true }, signer);
}
