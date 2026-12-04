// Client-safe (no server-only, no database): the branch filter of the
// site panel's Raporlar, Gün sonu and order list (4 Dec 2026).
//
// The owner's rule for branches (TUT-1): the same report, the same format
// and the same behaviour at every branch, each with its own data. Until
// now the three screens summed Tuzla and Marina together. `?sube=` narrows
// them to one branch; without it they read every branch, exactly as before
// ("Tümü"), so a bookmark or a link from elsewhere shows what it showed.
//
// What belongs to a branch:
//
// - An order: `orders.branch` (src/lib/panel/branches.ts): the table's
//   branch for a table order, Tuzla (`HOME_BRANCH`) for everything else.
// - The karaoke room, the till's loyalty stamps (/admin/kasa) and the
//   online shop's stock: the Tuzla köşk's alone (`KARAOKE_BRANCH`; the app
//   and the web serve Tuzla, CLAUDE.md "Marina şubesi"). They count under
//   Tuzla and under Tümü, and at another branch they are none.

import {
  HOME_BRANCH,
  KARAOKE_BRANCH,
  branchLabel,
  siteBranches,
} from "@/lib/panel/branches";

/** The URL parameter: `?sube=marina`. Absent: every branch (Tümü). */
export const BRANCH_FILTER_PARAM = "sube";

/** The label of the unfiltered view. */
export const BRANCH_FILTER_ALL_LABEL = "Tümü";

/**
 * The branches a screen can be narrowed to, Tuzla first: the ones this
 * deployment knows (`SITE_BRANCHES`; unset, and in a browser bundle,
 * Tuzla and Marina).
 */
export function filterBranches(): string[] {
  return siteBranches(typeof process !== "undefined" ? process.env : {});
}

/** `{value, label}` per branch, for a select or a row of links. */
export function branchFilterOptions(
  branches: readonly string[] = filterBranches(),
): Array<{ value: string; label: string }> {
  return branches.map((b) => ({ value: b, label: branchLabel(b) }));
}

/**
 * The branch `?sube=` names, if it is one the site knows; null (Tümü) for
 * anything else: absent, empty, malformed or unknown. An array (a repeated
 * parameter) is read by its first value.
 */
export function parseBranchFilter(
  raw: unknown,
  branches: readonly string[] = filterBranches(),
): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && branches.includes(value) ? value : null;
}

/**
 * Whether the view counts what only the Tuzla köşk has: the karaoke room,
 * the till's stamps and the shop's stock. True for Tümü and for Tuzla.
 */
export function viewIncludesHome(branch: string | null): boolean {
  return branch === null || branch === HOME_BRANCH;
}

/** Whether the view counts the karaoke room (Tümü or the room's branch). */
export function viewIncludesKaraoke(branch: string | null): boolean {
  return branch === null || branch === KARAOKE_BRANCH;
}

/** Whether a row with this branch (absent: Tuzla) is in the view. */
export function inBranchView(
  rowBranch: string | null | undefined,
  branch: string | null,
): boolean {
  return branch === null || (rowBranch || HOME_BRANCH) === branch;
}

/** "Marina" for a view of one branch, "" for Tümü: for headings. */
export function branchViewLabel(branch: string | null): string {
  return branch ? branchLabel(branch) : "";
}

/**
 * `path?query` with `sube` set to the branch (or removed for Tümü), the
 * other parameters kept in their order.
 */
export function withBranchParam(href: string, branch: string | null): string {
  const at = href.indexOf("?");
  const path = at < 0 ? href : href.slice(0, at);
  const q = new URLSearchParams(at < 0 ? "" : href.slice(at + 1));
  if (branch) q.set(BRANCH_FILTER_PARAM, branch);
  else q.delete(BRANCH_FILTER_PARAM);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
