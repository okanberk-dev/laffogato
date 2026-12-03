import "server-only";

import { getDb, TABLES, type DbError } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import type {
  BranchPriceRow,
  PriceRowsQuery,
} from "@/lib/panel/branch-prices-core";
import { HOME_BRANCH } from "@/lib/panel/branches";

/**
 * The `menu_item_branch_prices` rows: a branch's own selling price
 * (db/migrations/20261123180000_menu_item_branch_prices.sql). The rules are
 * in src/lib/panel/branch-prices-core.ts; this file only reads and writes.
 *
 * Every write here expires `pub:menu` (src/lib/cache/tags.ts): the branch's
 * menu re-reads, the köşk's panel is pinged (`menu.changed`) and LafPOS's
 * menu marker moves.
 */

function checkErr(error: DbError | null, ctx: string): void {
  if (error) raiseDbError(ctx, error, error.code === "" ? 0 : 400);
}

function toRow(raw: Record<string, unknown>): BranchPriceRow {
  const price = raw.priceMinor;
  return {
    menuItemId: String(raw.menuItemId ?? ""),
    branch: String(raw.branch ?? ""),
    priceMinor: price === null || price === undefined ? null : Number(price),
    priceMinorL: Number(raw.priceMinorL ?? 0) || 0,
    effectiveFrom: String(raw.effectiveFrom ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    createdBy: String(raw.createdBy ?? ""),
    appliedAt:
      raw.appliedAt === null || raw.appliedAt === undefined
        ? null
        : String(raw.appliedAt),
  };
}

function rowsOf(data: unknown): BranchPriceRow[] {
  return ((data as Record<string, unknown>[] | null) ?? []).map(toRow);
}

/**
 * The rows, oldest first: one branch's (`branch`), else every branch's
 * (the köşk panel's read); `ids` narrows to those items. 3 Ara 2026
 * (branch-prices-core.ts `baseAt`, `priceRowsQuery`): `pendingOnly`, only
 * the rows not yet folded into the base (`"appliedAt"` null), what the home
 * branch's scheduled prices are read with; `withPendingHome`, at a branch
 * other than home, its rows and those home rows in the same read
 * (`splitPriceRows` parts them).
 */
export async function listBranchPrices(
  branch?: string,
  ids?: readonly string[],
  opts: PriceRowsQuery = {},
): Promise<BranchPriceRow[]> {
  if (ids && ids.length === 0) return [];
  let query = getDb().from(TABLES.menuItemBranchPrices).select("*");
  if (branch !== undefined && opts.withPendingHome && branch !== HOME_BRANCH) {
    // The branch's rows and the home rows not yet folded in, in one read
    // (the branch's own rows have no "appliedAt").
    query = query.in("branch", [branch, HOME_BRANCH]).anyOf([
      { column: "branch", op: "eq", value: branch },
      { column: "appliedAt", op: "eq", value: null },
    ]);
  } else if (branch !== undefined) {
    query = query.eq("branch", branch);
  }
  if (ids) query = query.in("menuItemId", [...ids]);
  if (opts.pendingOnly) query = query.eq("appliedAt", null);
  const { data, error } = await query
    .order("effectiveFrom")
    .order("menuItemId");
  checkErr(error, "menuBranchPrices.list");
  return rowsOf(data);
}

/**
 * Adds a row. "stale": the item already has a row at that branch and
 * instant (the panel's view of the item is older than the site's);
 * "gone": the item no longer exists (the row's foreign key).
 */
export async function insertBranchPrice(
  row: BranchPriceRow,
): Promise<
  { ok: true; row: BranchPriceRow } | { ok: false; reason: "stale" | "gone" }
> {
  // A new row is never applied: `"appliedAt"` is only ever set by
  // `claimHomePrice`, so it is not in the insert at all.
  const { appliedAt: _applied, ...fields } = row;
  void _applied;
  const written: BranchPriceRow = {
    ...fields,
    createdBy: row.createdBy.slice(0, 120),
  };
  const { error } = await getDb()
    .from(TABLES.menuItemBranchPrices)
    .insert(written);
  if (error?.code === "23505") return { ok: false, reason: "stale" };
  if (error?.code === "23503") return { ok: false, reason: "gone" };
  checkErr(error, "menuBranchPrices.insert");
  return { ok: true, row: written };
}

/**
 * Takes back a row not yet in force: deleted only while its instant is
 * still at or after `notBefore` (the caller's "now"; the row's own instant
 * is checked against it before) and it is not folded into the base (a home
 * row, 3 Ara 2026). False: no such row (cancelled already, or never there).
 */
export async function deleteFutureBranchPrice(
  menuItemId: string,
  branch: string,
  effectiveFrom: string,
  notBefore: Date,
): Promise<boolean> {
  const { data, error } = await getDb()
    .from(TABLES.menuItemBranchPrices)
    .delete()
    .eq("menuItemId", menuItemId)
    .eq("branch", branch)
    .eq("effectiveFrom", effectiveFrom)
    .gte("effectiveFrom", notBefore.toISOString())
    .eq("appliedAt", null)
    .select("menuItemId");
  checkErr(error, "menuBranchPrices.delete");
  return ((data as unknown[] | null) ?? []).length > 0;
}

/**
 * Claims a home row for folding into the base (3 Ara 2026,
 * home-prices.ts): sets `"appliedAt"` only while it is still null, so of
 * two runs at once exactly one gets true and writes the base. False: the
 * row is gone or another run claimed it.
 */
export async function claimHomePrice(
  menuItemId: string,
  branch: string,
  effectiveFrom: string,
  at: Date,
): Promise<boolean> {
  const { data, error } = await getDb()
    .from(TABLES.menuItemBranchPrices)
    .update({ appliedAt: at.toISOString() })
    .eq("menuItemId", menuItemId)
    .eq("branch", branch)
    .eq("effectiveFrom", effectiveFrom)
    .eq("appliedAt", null)
    .select("menuItemId");
  checkErr(error, "menuBranchPrices.claim");
  return ((data as unknown[] | null) ?? []).length > 0;
}
