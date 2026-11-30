import { z } from "zod";

import { foldTr } from "@/lib/admin/text-fold";
import { CATALOG_MONEY_MAX_MINOR } from "@/lib/utils/format";
import { isTaxRate } from "@/lib/utils/kdv";

import { HOME_BRANCH, siteBranches } from "./branches";
import { PANEL_MENU_ACTOR_MAX, PANEL_MENU_NAME_MAX } from "./menu-link-core";

/**
 * The köşk's panel opening a menu item on this site (29 Kas 2026,
 * `POST /api/panel/menu/items`, docs/PANEL-MENU.md "Kalem açma"). The
 * owner added a product in the panel and the till never got it: the panel
 * opened it in its own database only, and the till takes its menu from
 * here. Now the panel opens the site's item first, then its own product
 * linked to it.
 *
 * The item is opened by the site's own core (`createMenuItem`: the menu
 * id counter, the `pub:menu` expiry, the panel's ping and the tills'
 * marker all come with the write, src/lib/db/index.ts), with what the menu
 * form gives a new item when its photo, tags and allergens are left empty.
 *
 * Safe to send again without a schema change: the request's `requestId`
 * (the panel's, fixed while its window is open) is written into the
 * item's `create` audit row. An item not taken off the menu with the same
 * name (`menuNameKey`) refuses the open: 409 `duplicate_name`, unless that
 * item's `create` row carries this very `requestId`, which makes the
 * request a repeat of one that already landed (its answer lost): 200 and
 * the item, `created: false`.
 *
 * The item is the home branch's (Tuzla's, the app's and the web's): every
 * other branch the site knows gets it off its menu (its own
 * `menu_item_availability` row, not listed since 30 Kas 2026, S3; a
 * "Tükendi" before) as it opens (`branchesClosedAtOpen`). The owner,
 * 29 Kas 2026: each branch adds its own products, and only the Tuzla köşk
 * follows the site and the app. Until S3b another branch's till opened it
 * with its own "Satışa aç", which listed it there; since S3b only the
 * panel lists it at a branch (its `listed` write, menu-link-core.ts), the
 * till's "Satışa aç" gets 409 `not_listed`.
 *
 * `branches` (S3b, 30 Kas 2026; `writes.createBranches`): the branches
 * whose menu the new item is on, known ones (`SITE_BRANCHES`), at least
 * one. Every other known branch, the home branch included when it is not
 * named, gets a not listed row (`branchesNotListedAtOpen`): a Marina-only
 * item is never on the web or in the app without a branch. Absent: the
 * home branch's item, as before.
 *
 * Pure: the route and the tests share it.
 */

/** A new item's colour (`hue`): the menu form's default for every category. */
export const PANEL_MENU_CREATE_HUE = "cream";

/** The longest name the menu form takes (menu-link-core.ts, menu-item-schema.ts). */
export { PANEL_MENU_NAME_MAX };

/** The longest description the panel may send. */
export const PANEL_MENU_DESC_MAX = 500;

const money = (min: number) =>
  z.number().int().min(min).max(CATALOG_MONEY_MAX_MINOR);

/**
 * The request, strict: a field the site does not know is a 400 under its
 * name. The menu form's rules (menu-item-schema.ts): the name trimmed and
 * 1-120 characters, whole kuruş, an M price above zero (0 ₺ is a free cup,
 * CAT-05), an L price of 0 for a single-size item, the catalogue's ceiling,
 * the item's own KDV rate a whole number from 0 to 100 or null for the
 * menu's default (`isTaxRate`, as `parseTaxRateInput` reads the form).
 */
function createSchema(
  categoryKeys: readonly string[],
  branchKeys: readonly string[],
) {
  return z
    .object({
      requestId: z.guid().transform((id) => id.toLowerCase()),
      actor: z.string().trim().min(1).max(PANEL_MENU_ACTOR_MAX),
      name: z.string().trim().min(1).max(PANEL_MENU_NAME_MAX),
      categoryKey: z
        .string()
        .refine((key) => categoryKeys.includes(key), "unknown category"),
      priceMinor: money(1),
      priceMinorL: money(0).optional().default(0),
      taxRatePct: z
        .number()
        .refine(isTaxRate, "not a KDV rate")
        .nullable()
        .optional()
        .default(null),
      onMenu: z.boolean().optional().default(true),
      desc: z.string().trim().max(PANEL_MENU_DESC_MAX).optional().default(""),
      // S3b: known branches, at least one; repeats count once.
      branches: z
        .array(
          z.string().refine((b) => branchKeys.includes(b), "unknown branch"),
        )
        .min(1)
        .max(32)
        .transform((list) => [...new Set(list)])
        .optional(),
    })
    .strict();
}

/** A request to open an item, parsed and normalised. */
export interface PanelMenuCreate {
  /** Lower-case. */
  requestId: string;
  actor: string;
  name: string;
  categoryKey: string;
  priceMinor: number;
  priceMinorL: number;
  taxRatePct: number | null;
  onMenu: boolean;
  desc: string;
  /** S3b: the branches whose menu the item is on; absent: the home branch's item. */
  branches?: string[];
}

/**
 * Parses an open's raw JSON against the site's categories and branches
 * (`SITE_BRANCHES`; the default list when not given). On a refusal, the
 * first field that broke a rule, or "body" for a body that is not an
 * object: the panel shows which one.
 */
export function parsePanelMenuCreate(
  raw: unknown,
  categoryKeys: readonly string[],
  branchKeys: readonly string[] = siteBranches({}),
): { ok: true; create: PanelMenuCreate } | { ok: false; field: string } {
  const parsed = createSchema(categoryKeys, branchKeys).safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // A key the strict object does not know names itself.
    if (issue?.code === "unrecognized_keys" && issue.keys[0]) {
      return { ok: false, field: issue.keys[0] };
    }
    const path = issue?.path[0];
    return { ok: false, field: typeof path === "string" ? path : "body" };
  }
  return { ok: true, create: parsed.data };
}

/**
 * A name as the same-name rule compares it: the Turkish fold of the panel's
 * search boxes (`foldTr`: Turkish lower case, the dotted and dotless i
 * alike, so "ICED LATTE" meets "Iced Latte"), every run of spaces as one,
 * no spaces at either end. Two names with the same key are the same item
 * to a customer reading the menu.
 */
export function menuNameKey(name: string): string {
  return foldTr(name.normalize("NFC")).replace(/\s+/g, " ").trim();
}

/** The item with the same name (`menuNameKey`), or null. */
export function findSameName<T extends { name: string }>(
  items: readonly T[],
  name: string,
): T | null {
  const key = menuNameKey(name);
  return items.find((item) => menuNameKey(item.name) === key) ?? null;
}

/**
 * The branches an item the panel opens is not listed at (S3; closed with a
 * "Tükendi" until 30 Kas 2026): every branch the site knows
 * (`SITE_BRANCHES`) but the home branch, in that order.
 */
export function branchesClosedAtOpen(
  env: Record<string, string | undefined>,
): string[] {
  return siteBranches(env).filter((branch) => branch !== HOME_BRANCH);
}

/**
 * The branches a new item is not listed at (S3b): without `branches` (an
 * older panel) every known branch but home (`branchesClosedAtOpen`); with
 * them every known branch they do not name, the home branch included.
 */
export function branchesNotListedAtOpen(
  env: Record<string, string | undefined>,
  branches: readonly string[] | undefined,
): string[] {
  if (!branches) return branchesClosedAtOpen(env);
  return siteBranches(env).filter((branch) => !branches.includes(branch));
}

/**
 * Where a new item goes in its category: after the last one (the menu
 * draws Sıra ascending, menu-panel.ts `compareMenuRows`). The first item
 * of an empty category is 0, as the form's default.
 */
export function sortOrderAtEnd(
  items: readonly { categoryKey: string; sortOrder: number }[],
  categoryKey: string,
): number {
  let last: number | null = null;
  for (const item of items) {
    if (item.categoryKey !== categoryKey) continue;
    if (!Number.isFinite(item.sortOrder)) continue;
    if (last === null || item.sortOrder > last) last = item.sortOrder;
  }
  return last === null ? 0 : last + 1;
}

/**
 * Whether one of an item's audit rows is the `create` that this
 * `requestId` made: the open already landed and this is its repeat.
 */
export function openedByRequest(
  rows: readonly { action: string; payload: Record<string, unknown> }[],
  requestId: string,
): boolean {
  return openingRow(rows, requestId) !== null;
}

/** The `create` audit row this `requestId` made, or null. */
function openingRow<
  T extends { action: string; payload: Record<string, unknown> },
>(rows: readonly T[], requestId: string): T | null {
  const wanted = requestId.toLowerCase();
  return (
    rows.find(
      (row) =>
        row.action === "create" &&
        typeof row.payload.requestId === "string" &&
        row.payload.requestId.toLowerCase() === wanted,
    ) ?? null
  );
}

/**
 * The `branches` the open this `requestId` made was sent with (its `create`
 * audit row, S3b), or undefined: an open without them (an older panel), or
 * none by this request. A repeat reads them, not its own body's: it fills
 * the not listed rows the first open meant to write and did not
 * (items/route.ts, `fillNotListed`).
 */
export function branchesOpenedWith(
  rows: readonly { action: string; payload: Record<string, unknown> }[],
  requestId: string,
): string[] | undefined {
  const branches = openingRow(rows, requestId)?.payload.branches;
  if (!Array.isArray(branches) || branches.length === 0) return undefined;
  if (!branches.every((b): b is string => typeof b === "string")) {
    return undefined;
  }
  return branches;
}
