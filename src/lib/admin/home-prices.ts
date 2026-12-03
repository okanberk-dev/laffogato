import "server-only";

import { safeAudit } from "@/lib/admin/audit";
import {
  foldHomePrice,
  listBranchPrices,
  type FoldedHomePrice,
} from "@/lib/admin/menu-branch-prices";
import { getSettings, markMenuPricesChanged } from "@/lib/admin/store";
import { dueHomePrices } from "@/lib/panel/branch-prices-core";
import { HOME_BRANCH } from "@/lib/panel/branches";

/**
 * Tuzla's scheduled price folded into the base (3 Ara 2026;
 * branch-prices-core.ts `baseAt`, docs/PANEL-MENU.md "Şube fiyatı").
 *
 * A home row of `menu_item_branch_prices` is a base price from its instant
 * on. Every reader already resolves it then (`baseAt`), so correctness never
 * waits on this; what this does is fold a due row into `menu_items` once,
 * so the row is read no more and a later manual base write (the panel's
 * `priceMinor`, the site's own menu form) wins over it. It runs before such
 * a write, on the panel's menu read and `branchPrice` write, on the site's
 * menu pages, and in the daily cron as a backstop.
 *
 * Per item with a due row, one call of the SQL function
 * `apply_due_home_price` (menu-branch-prices.ts `foldHomePrice`), one
 * transaction: the item's row locked, every due row not yet applied marked
 * applied, the latest one's price written into the base unless a later row
 * was applied before. A failure leaves both as they were (the row still
 * pending, the readers still resolving it); two runs at once wait for each
 * other on the item's row, and the second finds nothing left to do.
 *
 * The call is a menu write like the panel's base write (src/lib/cache/
 * tags.ts `RPC_TAGS`): `pub:menu` expires, the köşk's panel gets its
 * `menu.changed` ping and LafPOS's menu marker moves (src/lib/db/index.ts
 * `onWrite`). After a written price: the price list's date
 * (`markMenuPricesChanged`) and an audit row `update` under the writer of
 * the row ("panel:<name>").
 */

/** One row folded (or found superseded) by a run. */
export interface AppliedHomePrice {
  menuItemId: string;
  effectiveFrom: string;
  /** Whether this run wrote the base (false: already so, or newer won). */
  written: boolean;
}

/**
 * Folds the home rows due at `now` into the base; `ids` narrows to those
 * items (a write's own). Throws on a database error; see
 * `safeApplyDueHomePrices` for the callers that must not fail by it.
 */
export async function applyDueHomePrices(
  now: Date = new Date(),
  ids?: readonly string[],
): Promise<AppliedHomePrice[]> {
  const pending = await listBranchPrices(HOME_BRANCH, ids, {
    pendingOnly: true,
  });
  const out: AppliedHomePrice[] = [];
  for (const { menuItemId } of dueHomePrices(
    pending.filter((r) => r.branch === HOME_BRANCH),
    now,
  )) {
    const folded = await foldHomePrice(menuItemId, HOME_BRANCH, now);
    // Oldest first, whatever order the function returned them in.
    folded.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
    for (const row of folded) {
      out.push({
        menuItemId: row.menuItemId,
        effectiveFrom: row.effectiveFrom,
        written: row.written,
      });
      if (row.written) await afterWrite(row);
    }
  }
  return out;
}

/** `applyDueHomePrices` that logs instead of throwing: [] on a failure. */
export async function safeApplyDueHomePrices(
  now: Date = new Date(),
  ids?: readonly string[],
): Promise<AppliedHomePrice[]> {
  try {
    return await applyDueHomePrices(now, ids);
  } catch (err) {
    console.error("[home-prices] scheduled prices could not be applied", err);
    return [];
  }
}

/** The price list's date and the audit row; neither throws. */
async function afterWrite(row: FoldedHomePrice): Promise<void> {
  await markPriceListDay(new Date(row.effectiveFrom));
  await safeAudit({
    action: "update",
    entity: "menu_item",
    entityId: row.menuItemId,
    actor: row.createdBy || "system:scheduled",
    payload: {
      name: row.name,
      ...(row.priceMinor !== row.previousMinor
        ? { priceMinor: row.priceMinor }
        : {}),
      ...(row.priceMinorL !== row.previousMinorL
        ? { priceMinorL: row.priceMinorL }
        : {}),
      branch: HOME_BRANCH,
      scheduledFrom: row.effectiveFrom,
      via: row.createdBy.startsWith("panel:") ? "panel" : "system",
    },
  });
}

/**
 * The price list's date moves to the instant the price took effect (the
 * printed list's "uygulanmaya başladığı tarih"), never back: a later change
 * already marked stays. Never throws (`markMenuPricesChanged` neither).
 */
async function markPriceListDay(at: Date): Promise<void> {
  try {
    const marked = Date.parse((await getSettings()).menuPricesChangedAt ?? "");
    if (Number.isFinite(marked) && marked >= at.getTime()) return;
  } catch {
    // Unread: mark anyway, as a base write does.
  }
  await markMenuPricesChanged(at);
}
