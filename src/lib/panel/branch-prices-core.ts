import { z } from "zod";

import { CATALOG_MONEY_MAX_MINOR } from "@/lib/utils/format";

import { HOME_BRANCH } from "./branches";

/**
 * Şube fiyatı: a menu item's selling price at one branch (23 Kas 2026; the
 * owner's decision of 4 Kas 2026, lafmaliyet docs/SUBE.md, approved for
 * build on 23 Kas 2026; db/migrations/20261123180000_menu_item_branch_prices.sql,
 * docs/PANEL-MENU.md "Şube fiyatı").
 *
 * `menu_items."priceMinor"` / `"priceMinorL"` stay the base price: the
 * site's pages, the app's menu and every order at the home branch (Tuzla)
 * charge it, and so does another branch until it has a price of its own.
 * A branch's own price is a row in `menu_item_branch_prices`, written by the
 * köşk's panel (lafmaliyet Fiyatlar, signed `POST /api/panel/menu`
 * `branchPrice`) for an instant: "from 25 Kas 05:00, Marina's latte is
 * 145 / 165 TL". The rows are append-only: a row is the branch's price from
 * its `effectiveFrom` until the next row's, so the table is its own history
 * (lafmaliyet's "Eski fiyattan satılanlar" report reads it). Only a row
 * still in the future may be taken back (cancel); one in force is replaced
 * by a newer row. `priceMinor: null` is "from then on, the base price
 * again".
 *
 * The sizes are the site's: an item the site keeps single-size (L 0) has no
 * L at any branch; a row with no L of its own (0) keeps the base L.
 *
 * Tuzla's scheduled price (3 Ara 2026; db/migrations/
 * 20261203120000_menu_item_branch_prices_applied.sql): the panel may write a
 * row for the home branch too. Such a row is a scheduled base price: while
 * not yet folded into `menu_items` (`appliedAt` null) and due, the latest
 * one replaces the base everywhere the base is read (`baseAt`): at Tuzla and
 * at every branch without a price of its own. Once due it is folded into the
 * base exactly once (src/lib/admin/home-prices.ts `applyDueHomePrices`) and
 * read no more, so a later manual base write wins over it. A home row never
 * says "the base again" (`priceMinor` null): the base is Tuzla's price.
 *
 * Pure: the routes, the store's loaders and the tests share it.
 */

/** A stored row (the table's columns). */
export interface BranchPriceRow {
  menuItemId: string;
  branch: string;
  /** Kuruş, KDV included: M or the only size; null = the base price again. */
  priceMinor: number | null;
  /** Kuruş, KDV included: L; 0 = the base L (or none, for a single size). */
  priceMinorL: number;
  /** ISO-8601 UTC (`toISOString`), so text order is time order. */
  effectiveFrom: string;
  createdAt: string;
  /** "panel:<name>", the audit actor. Never leaves the site. */
  createdBy: string;
  /**
   * A home row only: when it was folded into the base price (ISO, as
   * `effectiveFrom`), null while not yet. Absent on a row read before the
   * column existed, and on every other branch's row: read as null.
   */
  appliedAt?: string | null;
}

/** What pricing needs of a row. */
export type BranchPriceRule = Pick<
  BranchPriceRow,
  "priceMinor" | "priceMinorL" | "effectiveFrom"
>;

/** What the home branch's scheduled base price needs of a row. */
export type HomePriceRule = BranchPriceRule &
  Partial<Pick<BranchPriceRow, "branch" | "appliedAt">>;

/** An item's price at a branch at an instant. */
export interface PriceAtBranch {
  priceMinor: number;
  priceMinorL: number;
  /** The branch row in force, or null when the base price is. */
  from: string | null;
}

/** A new row may start at most this long ago (clock skew between the two sites). */
export const BRANCH_PRICE_PAST_SLACK_MS = 5 * 60_000;

/** And at most this far ahead. */
export const BRANCH_PRICE_MAX_AHEAD_MS = 90 * 24 * 60 * 60_000;

function at(instant: string): number {
  const ms = Date.parse(instant);
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
}

/** The row in force at `when`: the latest whose `effectiveFrom` is not after it. */
function ruleAt<T extends BranchPriceRule>(
  rows: readonly T[] | undefined,
  when: Date,
): T | null {
  const now = when.getTime();
  let best: T | null = null;
  for (const r of rows ?? []) {
    if (at(r.effectiveFrom) > now) continue;
    if (!best || at(r.effectiveFrom) > at(best.effectiveFrom)) best = r;
  }
  return best;
}

/**
 * An item's price at a branch at `when`, given that item's rows at that
 * branch (any order). No row in force, or a `null` one: the base price.
 */
export function priceAtBranch(
  item: { priceMinor: number; priceMinorL: number },
  rows: readonly BranchPriceRule[] | undefined,
  when: Date,
): PriceAtBranch {
  const baseL = item.priceMinorL > 0 ? item.priceMinorL : 0;
  const rule = ruleAt(rows, when);
  if (!rule || rule.priceMinor === null) {
    return { priceMinor: item.priceMinor, priceMinorL: baseL, from: null };
  }
  return {
    priceMinor: rule.priceMinor,
    // The site's sizes: closed there, closed here; no L of the row's own,
    // the base L.
    priceMinorL:
      baseL > 0 ? (rule.priceMinorL > 0 ? rule.priceMinorL : baseL) : 0,
    from: rule.effectiveFrom,
  };
}

/**
 * Whether a home row still waits to be folded into the base price: the
 * home branch's (a row without a branch is taken as given), not applied,
 * with a price (a home row never has null; one would mean nothing).
 */
export function isPendingHomeRow(row: HomePriceRule): boolean {
  return (
    (row.branch === undefined || row.branch === HOME_BRANCH) &&
    !row.appliedAt &&
    row.priceMinor !== null
  );
}

/** The home rows not yet folded into the base (any item). */
export function pendingHomeRows<T extends HomePriceRule>(
  rows: readonly T[],
): T[] {
  return rows.filter(isPendingHomeRow);
}

/** How a branch's price rows are read (menu-branch-prices.ts `listBranchPrices`). */
export interface PriceRowsQuery {
  /** Only the rows not yet folded into the base. */
  pendingOnly?: boolean;
  /** A branch other than home: its rows and the home rows pending, in one read. */
  withPendingHome?: boolean;
}

/**
 * The read every price at `branch` needs (3 Ara 2026): at home, its rows
 * not yet folded into the base; elsewhere, the branch's rows and those.
 */
export function priceRowsQuery(branch: string): PriceRowsQuery {
  return branch === HOME_BRANCH
    ? { pendingOnly: true }
    : { withPendingHome: true };
}

/**
 * The rows of a `priceRowsQuery` read, parted: the branch's own (none at
 * home) and the home rows not yet folded into the base.
 */
export function splitPriceRows<T extends BranchPriceRow>(
  rows: readonly T[],
  branch: string,
): { own: T[]; home: T[] } {
  return {
    own: branch === HOME_BRANCH ? [] : rows.filter((r) => r.branch === branch),
    home: pendingHomeRows(rows.filter((r) => r.branch === HOME_BRANCH)),
  };
}

/**
 * An item's base price at `when` (3 Ara 2026): the latest of its home rows
 * not yet applied whose `effectiveFrom` is not after `when` replaces the
 * stored base (`priceMinor`; its L when it has one of its own, else the
 * base L; a single-size item stays single-size); else the stored base.
 * `from`: that row's instant, null on the stored base. Tuzla's price, and
 * every other branch's without a row of its own.
 *
 * A pending row not later than a row already applied (given among
 * `homeRows`) is not read: the applied one is the base from its instant on,
 * and the fold marks the older one applied without writing it
 * (`apply_due_home_price`). The route refuses such a row (409 `stale`);
 * one landing in a race with a fold is folded away by the same request.
 */
export function baseAt(
  item: { priceMinor: number; priceMinorL: number },
  homeRows: readonly HomePriceRule[] | undefined,
  when: Date,
): PriceAtBranch {
  const baseL = item.priceMinorL > 0 ? item.priceMinorL : 0;
  const rows = homeRows ?? [];
  const applied = latestAppliedAt(rows);
  const rule = ruleAt(
    pendingHomeRows(rows).filter(
      (r) => applied === null || at(r.effectiveFrom) > applied,
    ),
    when,
  );
  if (!rule || rule.priceMinor === null) {
    return { priceMinor: item.priceMinor, priceMinorL: baseL, from: null };
  }
  return {
    priceMinor: rule.priceMinor,
    priceMinorL:
      baseL > 0 ? (rule.priceMinorL > 0 ? rule.priceMinorL : baseL) : 0,
    from: rule.effectiveFrom,
  };
}

/**
 * The latest instant among home rows already folded into the base, as ms,
 * or null: a row at or before it can no longer become the base.
 */
export function latestAppliedAt(rows: readonly HomePriceRule[]): number | null {
  let out: number | null = null;
  for (const r of rows) {
    if (r.branch !== undefined && r.branch !== HOME_BRANCH) continue;
    if (!r.appliedAt) continue;
    const ms = at(r.effectiveFrom);
    if (Number.isFinite(ms) && (out === null || ms > out)) out = ms;
  }
  return out;
}

/** An item's price at a branch at `when`, with the base `baseAt` gives. */
export interface PriceAt extends PriceAtBranch {
  /** The base price in force (`baseAt`). */
  basePriceMinor: number;
  basePriceMinorL: number;
  /** The home row the base comes from, null on the stored base. */
  baseFrom: string | null;
}

/**
 * An item's price at `branch` at `when`: the base at `when` (`baseAt`,
 * from its pending home rows), then, at a branch other than home, the
 * branch's own row in force over it (`priceAtBranch`). At home, `from` is
 * the base's row, so "since when" reads the same at every branch.
 */
export function priceAt(
  item: { priceMinor: number; priceMinorL: number },
  branch: string,
  ownRows: readonly BranchPriceRule[] | undefined,
  homeRows: readonly HomePriceRule[] | undefined,
  when: Date,
): PriceAt {
  const base = baseAt(item, homeRows, when);
  const price =
    branch === HOME_BRANCH ? base : priceAtBranch(base, ownRows, when);
  return {
    ...price,
    basePriceMinor: base.priceMinor,
    basePriceMinorL: base.priceMinorL,
    baseFrom: base.from,
  };
}

/**
 * The home rows due at `now` and not yet applied, oldest first by item:
 * what `applyDueHomePrices` folds into the base. Per item the latest is the
 * base from then on; the older ones are superseded (marked applied, never
 * written).
 */
export function dueHomePrices<T extends HomePriceRule & { menuItemId: string }>(
  rows: readonly T[],
  now: Date,
): Array<{ menuItemId: string; latest: T; older: T[] }> {
  const t = now.getTime();
  const due = pendingHomeRows(rows).filter((r) => at(r.effectiveFrom) <= t);
  const out: Array<{ menuItemId: string; latest: T; older: T[] }> = [];
  for (const [menuItemId, list] of branchPricesByItem(due)) {
    const sorted = [...list].sort(
      (a, b) => at(a.effectiveFrom) - at(b.effectiveFrom),
    );
    out.push({
      menuItemId,
      latest: sorted[sorted.length - 1],
      older: sorted.slice(0, -1),
    });
  }
  return out.sort((a, b) =>
    a.menuItemId < b.menuItemId ? -1 : a.menuItemId > b.menuItemId ? 1 : 0,
  );
}

/**
 * The base columns a due home row writes over `item`'s: its M, and its L
 * only when it has one of its own and the item still sells an L (the site
 * may have closed the L since the row was written). Empty when the base
 * already holds that price. The rule `apply_due_home_price` (SQL,
 * 20261203130000) applies in step 4; kept here as its pure statement (the
 * tests' stand-in for the function uses it).
 */
export function homePriceWrite(
  item: { priceMinor: number; priceMinorL: number },
  row: BranchPriceRule,
): { priceMinor?: number; priceMinorL?: number } {
  if (row.priceMinor === null) return {};
  const out: { priceMinor?: number; priceMinorL?: number } = {};
  if (row.priceMinor !== item.priceMinor) out.priceMinor = row.priceMinor;
  if (
    row.priceMinorL > 0 &&
    item.priceMinorL > 0 &&
    row.priceMinorL !== item.priceMinorL
  ) {
    out.priceMinorL = row.priceMinorL;
  }
  return out;
}

/**
 * A stored item as a branch's signed read shows it: `priceMinor` /
 * `priceMinorL` the price in force there now, beside the base price and
 * since when the branch's own holds (`priceFrom`, null on the base price).
 */
export function withBranchPrice<
  T extends { priceMinor: number; priceMinorL: number },
>(
  item: T,
  rows: readonly BranchPriceRule[] | undefined,
  when: Date,
  /** The item's home rows: the base is the one in force (`baseAt`). */
  homeRows: readonly HomePriceRule[] = [],
): T & {
  basePriceMinor: number;
  basePriceMinorL: number;
  priceFrom: string | null;
} {
  const base = baseAt(item, homeRows, when);
  const price = priceAtBranch(base, rows, when);
  return {
    ...item,
    priceMinor: price.priceMinor,
    priceMinorL: price.priceMinorL,
    basePriceMinor: base.priceMinor,
    basePriceMinorL: base.priceMinorL,
    priceFrom: price.from,
  };
}

/**
 * A stored item as the home branch's read shows it: `priceMinor` /
 * `priceMinorL` the base in force (`baseAt`), nothing added (the home
 * read's shape is as before 23 Kas 2026).
 */
export function withHomePrice<
  T extends { priceMinor: number; priceMinorL: number },
>(item: T, homeRows: readonly HomePriceRule[] | undefined, when: Date): T {
  const base = baseAt(item, homeRows, when);
  return base.from === null
    ? item
    : { ...item, priceMinor: base.priceMinor, priceMinorL: base.priceMinorL };
}

/** The rows by item id. */
export function branchPricesByItem<T extends { menuItemId: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const list = out.get(r.menuItemId);
    if (list) list.push(r);
    else out.set(r.menuItemId, [r]);
  }
  return out;
}

/**
 * The next instant a price changes at the branch whose rows these are (any
 * item): the earliest `effectiveFrom` after `now`, or null. Nothing is
 * written at that instant, so nothing expires a cache or moves a marker:
 * LafPOS syncs its menu then (`nextPriceAt` of the signed read), and the
 * app's menu remembers its ETag only until then (`validUntil`).
 */
export function nextPriceAt(
  rows: readonly Pick<BranchPriceRow, "effectiveFrom">[],
  now: Date,
): string | null {
  const t = now.getTime();
  let next: string | null = null;
  for (const r of rows) {
    const ms = at(r.effectiveFrom);
    if (ms <= t || !Number.isFinite(ms)) continue;
    if (next === null || ms < at(next)) next = r.effectiveFrom;
  }
  return next;
}

/**
 * The latest instant at or before `now` at which a branch's price changed
 * ("" when none has): a cached view of the branch's prices is good while
 * this stays the same, so it is part of the cache key (site-data.ts
 * `listSiteMenu`).
 */
export function priceEpoch(
  rows: readonly Pick<BranchPriceRow, "effectiveFrom">[],
  now: Date,
): string {
  return (
    ruleAt(
      rows.map((r) => ({ ...r, priceMinor: 0, priceMinorL: 0 })),
      now,
    )?.effectiveFrom ?? ""
  );
}

const ISO_INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * An instant from a request, as stored: ISO-8601 with its offset (`Z` or
 * `+03:00`; one without is ambiguous between the panel's Istanbul and the
 * server's UTC), a real calendar day, normalised to `toISOString`. Null
 * otherwise.
 */
export function normalizeInstant(raw: string): string | null {
  if (!ISO_INSTANT.test(raw)) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  // Date.parse rolls 30 Feb over to March; the day written must exist.
  const [y, m, d] = raw.slice(0, 10).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  return new Date(ms).toISOString();
}

/**
 * Why a row's instant may not be written now, or null. A new row: at most
 * `BRANCH_PRICE_PAST_SLACK_MS` ago (no price is set for the past: sales
 * already rung stay as they were) and at most `BRANCH_PRICE_MAX_AHEAD_MS`
 * ahead. A cancel: only a row not yet in force.
 */
export function branchPriceTimeProblem(
  effectiveFrom: string,
  now: Date,
  cancel: boolean,
): "past" | "too_far" | "in_effect" | null {
  const ms = at(effectiveFrom);
  const t = now.getTime();
  if (cancel) return ms > t ? null : "in_effect";
  if (ms < t - BRANCH_PRICE_PAST_SLACK_MS) return "past";
  if (ms > t + BRANCH_PRICE_MAX_AHEAD_MS) return "too_far";
  return null;
}

/** A `branchPrice` write, parsed. */
export type BranchPriceWrite =
  | {
      cancel: false;
      priceMinor: number | null;
      priceMinorL: number;
      effectiveFrom: string;
    }
  | { cancel: true; effectiveFrom: string };

const money = (min: number) =>
  z.number().int().min(min).max(CATALOG_MONEY_MAX_MINOR);

/**
 * `branchPrice` of `POST /api/panel/menu`: `{priceMinor, priceMinorL?,
 * effectiveFrom}` (a new row; `priceMinor` null = the base price again) or
 * `{effectiveFrom, cancel: true}` (take back a row not yet in force).
 * Strict, like the rest of the write.
 */
export const branchPriceSchema = z
  .object({
    priceMinor: money(1).nullable().optional(),
    priceMinorL: money(0).optional(),
    effectiveFrom: z.string().max(40),
    cancel: z.boolean().optional(),
  })
  .strict();

/**
 * Parses a raw `branchPrice`. On a refusal, the field that broke a rule as
 * `branchPrice.<key>` ("branchPrice" for the object itself).
 */
export function parseBranchPriceWrite(
  raw: unknown,
): { ok: true; write: BranchPriceWrite } | { ok: false; field: string } {
  const parsed = branchPriceSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const key = issue?.path[0];
    return {
      ok: false,
      field:
        typeof key === "string" && issue?.code !== "unrecognized_keys"
          ? `branchPrice.${key}`
          : "branchPrice",
    };
  }
  const b = parsed.data;
  const effectiveFrom = normalizeInstant(b.effectiveFrom);
  if (b.cancel !== undefined) {
    if (
      b.cancel !== true ||
      b.priceMinor !== undefined ||
      b.priceMinorL !== undefined
    ) {
      return { ok: false, field: "branchPrice.cancel" };
    }
    if (!effectiveFrom)
      return { ok: false, field: "branchPrice.effectiveFrom" };
    return { ok: true, write: { cancel: true, effectiveFrom } };
  }
  if (b.priceMinor === undefined) {
    return { ok: false, field: "branchPrice.priceMinor" };
  }
  const priceMinorL = b.priceMinorL ?? 0;
  // Back to the base price: both sizes, so no L of its own.
  if (b.priceMinor === null && priceMinorL !== 0) {
    return { ok: false, field: "branchPrice.priceMinorL" };
  }
  if (!effectiveFrom) return { ok: false, field: "branchPrice.effectiveFrom" };
  return {
    ok: true,
    write: {
      cancel: false,
      priceMinor: b.priceMinor,
      priceMinorL,
      effectiveFrom,
    },
  };
}

/**
 * Whether a stored row is exactly what a new-row write would add: the same
 * instant and the same M and L. The row being there already is then the
 * same write landing twice (a re-send whose first answer was lost), which
 * the route answers as a success; a different price at that instant is
 * another write (409 `stale`). The item and branch are the caller's to
 * match.
 */
export function sameBranchPrice(
  row: BranchPriceRule,
  write: Extract<BranchPriceWrite, { cancel: false }>,
): boolean {
  return (
    row.effectiveFrom === write.effectiveFrom &&
    row.priceMinor === write.priceMinor &&
    row.priceMinorL === write.priceMinorL
  );
}

/** A row as the panel reads it (`branchPrices` of the signed read). */
export interface PanelBranchPrice {
  id: string;
  branch: string;
  priceMinor: number | null;
  priceMinorL: number;
  effectiveFrom: string;
  createdAt: string;
  /**
   * 3 Ara 2026, added: when a home row was folded into the base price
   * (`menu_items`), null while not yet and on every other branch's row.
   */
  appliedAt: string | null;
}

/** The whitelist: the writer's name stays in the site's audit log. */
export function toPanelBranchPrice(row: BranchPriceRow): PanelBranchPrice {
  return {
    id: row.menuItemId,
    branch: row.branch,
    priceMinor: row.priceMinor,
    priceMinorL: row.priceMinorL,
    effectiveFrom: row.effectiveFrom,
    createdAt: row.createdAt,
    appliedAt: row.appliedAt ?? null,
  };
}
