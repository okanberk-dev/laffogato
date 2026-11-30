import type { SignedCaller } from "./signed-callers";

/**
 * "Satışta / Tükendi" per branch (21 Kas 2026; the owner's decision of
 * 4 Kas 2026, lafmaliyet docs/SUBE.md; db/migrations/
 * 20261121150719_branches.sql, docs/PANEL-MENU.md "Şube").
 *
 * Two flags make an item sold at a branch:
 *
 * - `menu_items."isActive"`, **on the menu** at all (`onMenu` below): the
 *   site's own menu form and list write it, for every branch at once.
 * - the branch's row in `menu_item_availability`, if it has one: that
 *   branch's "Tükendi" (false) or "Satışta" (true). No row is "Satışta".
 * - since 30 Kas 2026 (Ş-E3, S3) the same row's `listed`: whether the item
 *   is on that branch's menu at all. False: the branch does not sell it,
 *   whatever "Satışta" says (an item the panel opened for Tuzla, at Marina;
 *   a Marina-only item, at Tuzla). No row is listed. The till and the panel
 *   tell it from a "Tükendi" by the read's `listed`; every customer face
 *   (the web, the app, the table's QR menu, order pricing) leaves both out.
 *
 * The signed callers write the second one only, for the branch they act
 * for (branches.ts): Tuzla's barista closing the cheesecake on the köşk's
 * panel no longer closes it at Marina's till, and Marina's till running
 * out of tiramisu no longer takes it off Tuzla's app and QR menu. One
 * exception keeps what the panel could do before: the panel (the owner's
 * back office) opening an item the site took off the menu puts it back on
 * the menu. LafPOS may not (409 `site_closed`): a café machine does not
 * put back what the site or another branch's manager took off.
 *
 * Pure: the routes, the store's loaders and the tests share it.
 */

/** A branch's own row. */
export interface BranchAvailability {
  menuItemId: string;
  branch: string;
  isActive: boolean;
  /** The branch's own stamp, ISO text. */
  updatedAt: string;
  /** "panel:<name>" or "lafpos:<name>", the audit actor of the last write. */
  updatedBy: string;
  /** On this branch's menu at all (S3, 30 Kas 2026); false: not sold here. */
  listed: boolean;
}

/** The fields of a row the sale rule reads; `listed` absent is listed. */
export type BranchSaleRow = Pick<BranchAvailability, "isActive"> & {
  listed?: boolean;
};

/** Whether a branch's row (if any) lists the item there. */
export function listedAt(row: BranchSaleRow | null | undefined): boolean {
  return row ? row.listed !== false : true;
}

/** The later of two ISO stamps ("" is earliest). */
export function laterStamp(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isFinite(ta) && Number.isFinite(tb)) return tb > ta ? b : a;
  return b > a ? b : a;
}

/**
 * Whether an item is sold at the branch whose row (if any) is `row`: on
 * the menu, listed there and not sold out there. The one place the rule
 * lives: every reader of the rows goes through it.
 */
export function soldAtBranch(
  item: { isActive: boolean },
  row: BranchSaleRow | null | undefined,
): boolean {
  return item.isActive && listedAt(row) && (row ? row.isActive : true);
}

/**
 * The branches that list an item (the panel's read, `branches`): `known`
 * (the site's branches, in their order) but those whose row says not
 * listed. `notListed`: the item's not listed branches.
 */
export function listedBranches(
  known: readonly string[],
  notListed: ReadonlySet<string> | readonly string[] | undefined,
): string[] {
  if (!notListed) return [...known];
  const off = new Set(notListed);
  return known.filter((b) => !off.has(b));
}

/** The not listed rows by item id: each item's branches that do not list it. */
export function notListedByItem(
  rows: readonly Pick<BranchAvailability, "menuItemId" | "branch" | "listed">[],
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.listed !== false) continue;
    const set = out.get(r.menuItemId) ?? new Set<string>();
    set.add(r.branch);
    out.set(r.menuItemId, set);
  }
  return out;
}

/**
 * A stored item as one branch sees it: `isActive` is "sold here",
 * `onMenu` the site's own flag, `listed` whether the branch's menu has it
 * at all (S3), and `updatedAt` the later of the item's stamp and the
 * branch's, so a change at another branch does not move it (the köşk
 * panel's sold-out card keys on it: lafmaliyet src/lib/site-menu/sold-out.ts
 * `markerValid`).
 */
export function itemAtBranch<
  T extends { isActive: boolean; updatedAt: string },
>(
  item: T,
  row: BranchAvailability | null | undefined,
): T & { onMenu: boolean; listed: boolean } {
  return {
    ...item,
    onMenu: item.isActive,
    listed: listedAt(row),
    isActive: soldAtBranch(item, row),
    updatedAt: laterStamp(item.updatedAt, row?.updatedAt ?? ""),
  };
}

/** The items sold at a branch, given that branch's rows by item id. */
export function itemsSoldAtBranch<T extends { id: string; isActive: boolean }>(
  items: readonly T[],
  rows: ReadonlyMap<string, BranchSaleRow>,
): T[] {
  return items.filter((it) => soldAtBranch(it, rows.get(it.id)));
}

/**
 * What a signed "Satışta / Tükendi" write does.
 *
 * Opening an item at a branch that does not list it (S3b, 30 Kas 2026):
 * only the panel's key, naming that branch in the body (`mayList`), lists
 * it there, as since S3. Anyone else gets 409 `not_listed` and nothing is
 * written: LafPOS's key (a till's "Satışa aç", an older one included) and
 * the panel's write that names no branch. Before S3b the till's "Satışa aç"
 * listed it, which once the panel writes Marina-only items (P5: their Tuzla
 * row not listed) would have put such an item on sale at Tuzla, on the web
 * and in the app without a branch, at Marina's base price. Every row the
 * write leaves is listed. Membership itself is the panel's `listed` write
 * (menu-link-core.ts, `writeBranchListed`).
 */
export type AvailabilityWrite =
  /** Already so at this branch: nothing is written. */
  | { kind: "none" }
  /** The branch's own row, to `isActive` (and listed). */
  | { kind: "branch"; isActive: boolean }
  /**
   * The panel puts an item the site took off back on the menu (and the
   * branch's row: a closed one opens; a not listed one is listed only with
   * `mayList`, the route decides).
   */
  | { kind: "reopen" }
  /** LafPOS asked to open an item the site took off the menu: 409 `site_closed`. */
  | { kind: "site_closed" }
  /**
   * Opening an item the branch does not list, without the right to list it
   * there (`mayList` false): 409 `not_listed`, nothing written (S3b).
   */
  | { kind: "not_listed" };

/**
 * `mayList`: the write may list the item at the branch (S3b): only the
 * panel's key naming the branch in the body. Absent is false, so a caller
 * that does not say so never lists a branch by itself.
 */
export function planAvailabilityWrite(
  current: {
    onMenu: boolean;
    branchRow: BranchSaleRow | null;
  },
  wanted: boolean,
  caller: SignedCaller,
  mayList = false,
): AvailabilityWrite {
  // Not listed here is not on sale here: closing it writes nothing.
  const branchOpen =
    listedAt(current.branchRow) &&
    (current.branchRow ? current.branchRow.isActive : true);
  if (!wanted) {
    return current.onMenu && branchOpen
      ? { kind: "branch", isActive: false }
      : { kind: "none" };
  }
  if (!current.onMenu) {
    return caller === "panel" ? { kind: "reopen" } : { kind: "site_closed" };
  }
  if (branchOpen) return { kind: "none" };
  if (!listedAt(current.branchRow) && !(caller === "panel" && mayList)) {
    return { kind: "not_listed" };
  }
  return { kind: "branch", isActive: true };
}

/**
 * The branch row a panel's reopen (`kind: "reopen"`) writes, given the row
 * it read: a listed, closed row opens; a not listed row is listed (and
 * opened) only with `mayList`, the panel naming that branch (S3b); otherwise
 * nothing. A reopen without a branch thus opens the item where it is
 * listed and never lists the home branch by itself (a Marina-only item put
 * back on the menu stays off Tuzla's, the web's and the app's).
 */
export function reopenRowTo(
  row: BranchSaleRow | null,
  mayList: boolean,
): true | null {
  if (!row) return null;
  if (listedAt(row)) return row.isActive ? null : true;
  return mayList ? true : null;
}

/**
 * A panel's `listed` write at a branch (S3b): "none" when the row already
 * says so (nothing written, the answer is the item as it is), else the row
 * to `listed`, its "Satışta / Tükendi" left as it is.
 */
export function planListedWrite(
  row: BranchSaleRow | null,
  listed: boolean,
): { kind: "none" } | { kind: "write"; listed: boolean } {
  return listedAt(row) === listed
    ? { kind: "none" }
    : { kind: "write", listed };
}

/** `branches` in `order`, then any `order` does not name, sorted. */
function inOrder(branches: ReadonlySet<string>, order: readonly string[]) {
  return [
    ...order.filter((b) => branches.has(b)),
    ...[...branches].filter((b) => !order.includes(b)).sort(),
  ];
}

/**
 * The site panel's view of an item's branches (Kafe menüsü): the branches
 * whose row says "Tükendi", in `order`. A not listed row is not a "Tükendi"
 * (`notListedBranches`).
 */
export function soldOutBranches(
  rows: readonly (Pick<BranchAvailability, "branch" | "isActive"> & {
    listed?: boolean;
  })[],
  order: readonly string[],
): string[] {
  return inOrder(
    new Set(
      rows
        .filter((r) => !r.isActive && r.listed !== false)
        .map((r) => r.branch),
    ),
    order,
  );
}

/** The branches whose row says the item is not on their menu (S3), in `order`. */
export function notListedBranches(
  rows: readonly Pick<BranchAvailability, "branch" | "listed">[],
  order: readonly string[],
): string[] {
  return inOrder(
    new Set(rows.filter((r) => r.listed === false).map((r) => r.branch)),
    order,
  );
}
