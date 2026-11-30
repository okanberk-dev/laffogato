import "server-only";

import { getDb, TABLES, type DbError } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import type { BranchAvailability } from "@/lib/panel/menu-availability-core";

/**
 * The `menu_item_availability` rows: "Satışta / Tükendi" per branch
 * (db/migrations/20261121150719_branches.sql). The rules are in
 * src/lib/panel/menu-availability-core.ts; this file only reads and writes.
 *
 * Every write here expires `pub:menu` (src/lib/cache/tags.ts): the site's
 * menu, the app's /menu and the table's QR menu re-read, the köşk's panel is
 * pinged (`menu.changed`) and LafPOS's menu marker moves.
 *
 * `listed` (30 Kas 2026, S3; db/migrations/20261130140000_menu_item_listed.sql):
 * whether the branch's menu has the item at all. The signed "Satışta /
 * Tükendi" write leaves every row it writes listed (opening an item there
 * lists it there, only the panel naming the branch since S3b); only the
 * panel's open (`writeBranchNotListed`) and, since S3b, its `listed` write
 * (`writeBranchListed`) write a not listed row.
 */

function checkErr(error: DbError | null, ctx: string): void {
  if (error) raiseDbError(ctx, error, error.code === "" ? 0 : 400);
}

function toRow(raw: Record<string, unknown>): BranchAvailability {
  return {
    menuItemId: String(raw.menuItemId ?? ""),
    branch: String(raw.branch ?? ""),
    isActive: raw.isActive !== false,
    updatedAt: String(raw.updatedAt ?? ""),
    updatedBy: String(raw.updatedBy ?? ""),
    listed: raw.listed !== false,
  };
}

function rowsOf(data: unknown): BranchAvailability[] {
  return ((data as Record<string, unknown>[] | null) ?? []).map(toRow);
}

/** A branch's rows, by item id. */
export async function listBranchAvailability(
  branch: string,
  ids?: readonly string[],
): Promise<Map<string, BranchAvailability>> {
  if (ids && ids.length === 0) return new Map();
  let query = getDb()
    .from(TABLES.menuItemAvailability)
    .select("*")
    .eq("branch", branch);
  if (ids) query = query.in("menuItemId", [...ids]);
  const { data, error } = await query;
  checkErr(error, "menuAvailability.list");
  return new Map(rowsOf(data).map((r) => [r.menuItemId, r]));
}

/**
 * The not listed rows (S3), of `ids` when given: few (an item the panel
 * opened, at every branch but home), read beside a branch's own rows for
 * the panel's `branches`.
 */
export async function listNotListedRows(
  ids?: readonly string[],
): Promise<BranchAvailability[]> {
  if (ids && ids.length === 0) return [];
  let query = getDb()
    .from(TABLES.menuItemAvailability)
    .select("*")
    .eq("listed", false);
  if (ids) query = query.in("menuItemId", [...ids]);
  const { data, error } = await query;
  checkErr(error, "menuAvailability.notListed");
  return rowsOf(data);
}

/** Every branch's rows (the site panel's menu list). */
export async function listAllBranchAvailability(): Promise<
  BranchAvailability[]
> {
  const { data, error } = await getDb()
    .from(TABLES.menuItemAvailability)
    .select("*");
  checkErr(error, "menuAvailability.listAll");
  return rowsOf(data);
}

/** One item's row at a branch, or null (no row: "Satışta"). */
export async function getBranchAvailability(
  menuItemId: string,
  branch: string,
): Promise<BranchAvailability | null> {
  const { data, error } = await getDb()
    .from(TABLES.menuItemAvailability)
    .select("*")
    .eq("menuItemId", menuItemId)
    .eq("branch", branch)
    .maybeSingle();
  checkErr(error, "menuAvailability.get");
  return data ? toRow(data as Record<string, unknown>) : null;
}

/**
 * Writes an item's row at a branch, conditional on the row the caller read
 * (`seen`): null inserts one (another write that inserted first wins:
 * "stale"), a row updates it only while it still holds `seen.isActive` and
 * `seen.updatedAt`. "gone": the item no longer exists (the row's foreign
 * key). The answer is the row as written, listed: a write that opens an
 * item at a branch that did not list it lists it there.
 */
export async function writeBranchAvailability(
  menuItemId: string,
  branch: string,
  isActive: boolean,
  updatedBy: string,
  seen: BranchAvailability | null,
  now: Date = new Date(),
): Promise<
  | { ok: true; row: BranchAvailability }
  | { ok: false; reason: "stale" | "gone" }
> {
  const row: BranchAvailability = {
    menuItemId,
    branch,
    isActive,
    updatedAt: now.toISOString(),
    updatedBy: updatedBy.slice(0, 120),
    listed: true,
  };
  const db = getDb();
  if (!seen) {
    const { error } = await db.from(TABLES.menuItemAvailability).insert(row);
    if (error?.code === "23505") return { ok: false, reason: "stale" };
    if (error?.code === "23503") return { ok: false, reason: "gone" };
    checkErr(error, "menuAvailability.insert");
    return { ok: true, row };
  }
  const { data, error } = await db
    .from(TABLES.menuItemAvailability)
    .update({
      isActive: row.isActive,
      updatedAt: row.updatedAt,
      updatedBy: row.updatedBy,
      listed: true,
    })
    .eq("menuItemId", menuItemId)
    .eq("branch", branch)
    .eq("isActive", seen.isActive)
    .eq("updatedAt", seen.updatedAt)
    .eq("listed", seen.listed !== false)
    .select("menuItemId");
  checkErr(error, "menuAvailability.update");
  const moved = ((data as unknown[] | null) ?? []).length > 0;
  return moved ? { ok: true, row } : { ok: false, reason: "stale" };
}

/**
 * The panel's `listed` write (S3b, POST /api/panel/menu `{id, branch,
 * listed}`): the item on or off `branch`'s menu, its "Satışta / Tükendi"
 * left as it is. Conditional on the row the caller read (`seen`), as
 * `writeBranchAvailability`: null inserts one (only to take the item off:
 * no row is already listed), "Satışta" open, so listing it again later puts
 * it on sale there; another write that inserted first wins ("stale"). A
 * row updates only while it still holds `seen`'s state and stamp. "gone":
 * the item no longer exists.
 */
export async function writeBranchListed(
  menuItemId: string,
  branch: string,
  listed: boolean,
  updatedBy: string,
  seen: BranchAvailability | null,
  now: Date = new Date(),
): Promise<
  | { ok: true; row: BranchAvailability }
  | { ok: false; reason: "stale" | "gone" }
> {
  const row: BranchAvailability = {
    menuItemId,
    branch,
    isActive: seen ? seen.isActive : true,
    updatedAt: now.toISOString(),
    updatedBy: updatedBy.slice(0, 120),
    listed,
  };
  const db = getDb();
  if (!seen) {
    const { error } = await db.from(TABLES.menuItemAvailability).insert(row);
    if (error?.code === "23505") return { ok: false, reason: "stale" };
    if (error?.code === "23503") return { ok: false, reason: "gone" };
    checkErr(error, "menuAvailability.listed.insert");
    return { ok: true, row };
  }
  const { data, error } = await db
    .from(TABLES.menuItemAvailability)
    .update({
      listed,
      updatedAt: row.updatedAt,
      updatedBy: row.updatedBy,
    })
    .eq("menuItemId", menuItemId)
    .eq("branch", branch)
    .eq("isActive", seen.isActive)
    .eq("updatedAt", seen.updatedAt)
    .eq("listed", seen.listed !== false)
    .select("menuItemId");
  checkErr(error, "menuAvailability.listed.update");
  const moved = ((data as unknown[] | null) ?? []).length > 0;
  return moved ? { ok: true, row } : { ok: false, reason: "stale" };
}

/**
 * The panel's open (POST /api/panel/menu/items): a new item is not on
 * `branch`'s menu (S3). Inserts the row, none read first (a new item has
 * none): not listed, its "Satışta" left open, so the branch listing it later
 * puts it on sale there. "stale": a row is already there; "gone": the item
 * no longer exists.
 */
export async function writeBranchNotListed(
  menuItemId: string,
  branch: string,
  updatedBy: string,
  now: Date = new Date(),
): Promise<
  | { ok: true; row: BranchAvailability }
  | { ok: false; reason: "stale" | "gone" }
> {
  const row: BranchAvailability = {
    menuItemId,
    branch,
    isActive: true,
    updatedAt: now.toISOString(),
    updatedBy: updatedBy.slice(0, 120),
    listed: false,
  };
  const { error } = await getDb().from(TABLES.menuItemAvailability).insert(row);
  if (error?.code === "23505") return { ok: false, reason: "stale" };
  if (error?.code === "23503") return { ok: false, reason: "gone" };
  checkErr(error, "menuAvailability.notListed.insert");
  return { ok: true, row };
}
