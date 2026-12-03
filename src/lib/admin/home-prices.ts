import "server-only";

import { safeAudit } from "@/lib/admin/audit";
import {
  claimHomePrice,
  listBranchPrices,
} from "@/lib/admin/menu-branch-prices";
import {
  getMenuItemForPanel,
  getSettings,
  markMenuPricesChanged,
  setMenuItemSaleFields,
} from "@/lib/admin/store";
import {
  dueHomePrices,
  homePriceWrite,
  type BranchPriceRow,
} from "@/lib/panel/branch-prices-core";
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
 * a write, on the panel's menu read and `branchPrice` write, and in the
 * daily cron as a backstop.
 *
 * Per item, the due rows not yet applied, oldest first: the latest is the
 * base from then on, the older ones are superseded. Each is claimed with a
 * conditional UPDATE (`"appliedAt" is null`, `claimHomePrice`); only the run
 * that claims the latest writes the base, and only when no newer home row
 * was applied meanwhile. The base write is conditional on the prices read
 * just before it (`setMenuItemSaleFields` with `where`): a manual write or
 * another run landing in between is newer and is left standing.
 *
 * The write goes through the same path as the panel's base write: one
 * UPDATE of `menu_items` (which expires `pub:menu`, pings the köşk's panel
 * `menu.changed` and moves LafPOS's menu marker, src/lib/db/index.ts
 * `onWrite`), the price list's date (`markMenuPricesChanged`) and an audit
 * row `update` under the writer of the row ("panel:<name>").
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
  for (const { menuItemId, latest, older } of dueHomePrices(
    pending.filter((r) => r.branch === HOME_BRANCH),
    now,
  )) {
    // The latest first: whoever claims it writes the base.
    const claimed = await claimHomePrice(
      menuItemId,
      HOME_BRANCH,
      latest.effectiveFrom,
      now,
    );
    // Superseded by the latest: marked applied, never written.
    for (const row of older) {
      if (
        await claimHomePrice(menuItemId, HOME_BRANCH, row.effectiveFrom, now)
      ) {
        out.push({
          menuItemId,
          effectiveFrom: row.effectiveFrom,
          written: false,
        });
      }
    }
    if (!claimed) continue;
    out.push({
      menuItemId,
      effectiveFrom: latest.effectiveFrom,
      written: await writeBase(latest),
    });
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

/** The claimed row's price into the base; true when this run wrote it. */
async function writeBase(row: BranchPriceRow): Promise<boolean> {
  const [item, rows] = await Promise.all([
    getMenuItemForPanel(row.menuItemId),
    listBranchPrices(HOME_BRANCH, [row.menuItemId]),
  ]);
  if (!item) return false;
  // A newer home row was applied meanwhile (another run): it is the base.
  if (
    rows.some(
      (r) =>
        r.branch === HOME_BRANCH &&
        !!r.appliedAt &&
        r.effectiveFrom > row.effectiveFrom,
    )
  ) {
    return false;
  }
  const fields = homePriceWrite(item, row);
  if (Object.keys(fields).length === 0) return false;
  const written = await setMenuItemSaleFields(row.menuItemId, fields, {
    priceMinor: item.priceMinor,
    priceMinorL: item.priceMinorL,
  });
  if (!written) return false;
  await markPriceListDay(new Date(row.effectiveFrom));
  await safeAudit({
    action: "update",
    entity: "menu_item",
    entityId: row.menuItemId,
    actor: row.createdBy || "system:scheduled",
    payload: {
      name: written.name,
      ...fields,
      branch: HOME_BRANCH,
      scheduledFrom: row.effectiveFrom,
      via: row.createdBy.startsWith("panel:") ? "panel" : "system",
    },
  });
  return true;
}

/**
 * The price list's date moves to the instant the price took effect (the
 * printed list's "uygulanmaya başladığı tarih"), never back: a later change
 * already marked stays.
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
