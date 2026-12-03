import { z } from "zod";

import { isDataImage, menuImagePath } from "@/lib/admin/image-url";
import {
  normalizeMenuAllergens,
  type MenuAllergen,
} from "@/lib/menu/allergens";
import { CATALOG_MONEY_MAX_MINOR } from "@/lib/utils/format";
import { isTaxRate } from "@/lib/utils/kdv";

import {
  parseBranchPriceWrite,
  type BranchPriceWrite,
} from "./branch-prices-core";
import { isArchived } from "./menu-archive-core";
import type { SignedCaller } from "./signed-callers";

/**
 * The menu link between this site and the köşk's back-office panel
 * (ladmin.laffogato.net, the `lafmaliyet` project): the panel keeps a copy
 * of each linked item's sale price and on-menu state for its cost and
 * waste figures, and an admin there may change them. The site is the one
 * source of both (docs/PANEL-MENU.md):
 *
 * 1. **Ping, site → panel.** A write that expires `pub:menu` sends
 *    `POST /api/menu/ping` to the panel after the response
 *    (src/lib/panel/menu-ping.ts). It carries no item.
 * 2. **Read, panel → site.** `GET /api/panel/menu`: every item, in the
 *    whitelisted shape below.
 * 3. **Write, panel → site.** `POST /api/panel/menu`: one item's price(s),
 *    on-menu state and/or name (29 Kas 2026), checked by the same rules as
 *    the menu form. The
 *    panel stores its change only after this answers 2xx. With `expect`
 *    (the values the panel's copy holds) a field that moved here meanwhile
 *    is not written over: 409 `stale` with the item as it is
 *    (`staleSaleFields`, docs/PANEL-SENKRON.md).
 *
 * Signed like the karaoke link (src/lib/panel/karaoke-sync-core.ts), with
 * the same secret; LafPOS, the café's till, reads and writes the same way
 * with a key of its own (signed-callers.ts, docs/LAFPOS.md). Pure: the
 * route and the tests share it.
 */

/**
 * The shape's version: the panel refuses a list it does not know. Both
 * readers take exactly 1 (lafmaliyet src/lib/site-menu/schema.ts
 * `z.literal(SITE_MENU_VERSION)`, lafpos server/sync/laffogato-link.ts
 * `unknownSiteListVersion`) and drop fields they do not know, so a new
 * field is added under 1 (the content fields, S2, and the item's branches,
 * S3, 30 Kas 2026); a 2 would stop every panel and till in the field from
 * reading the menu.
 */
export const PANEL_MENU_VERSION = 1;

/** A write's body is a few dozen bytes; anything past this is refused. */
export const PANEL_MENU_MAX_BODY_BYTES = 4096;

/** The panel user's name as the audit row carries it. */
export const PANEL_MENU_ACTOR_MAX = 80;

/** The longest name the menu form takes (menu-item-schema.ts). */
export const PANEL_MENU_NAME_MAX = 120;

/**
 * The read's capability flag (`writes` at the top level of
 * `GET /api/panel/menu`): the optional request fields the write takes on
 * top of the first version's. The write's schema is strict, so a field the
 * site does not know is a 400; the panel sends `expect` only after a read
 * that carried `expect: true` (lafmaliyet src/lib/site-menu/schema.ts), and
 * on a 400 whose field is "expect" or "body" it tries once without it.
 * A new optional field joins here in the same change that accepts it.
 * `branch` (21 Kas 2026): the write may name the branch it acts for
 * (src/lib/panel/branches.ts); without it the caller's own (the panel:
 * Tuzla, LafPOS: its `LAFPOS_BRANCHES`). `branchPrice` (23 Kas 2026): the
 * panel may set a branch's own selling price from an instant on
 * (branch-prices-core.ts); lafmaliyet offers its branch prices only after
 * a read that carried it. `create` (29 Kas 2026) is a route, not a field:
 * `POST /api/panel/menu/items` opens an item (menu-create-core.ts); the
 * panel offers "Sitede de satılsın" only after a read that carried it.
 * `name` (29 Kas 2026): the panel may rename an item (the owner: the
 * ModPOS names back on the site, the app and the till, one name in all
 * three); lafmaliyet offers "Sitedeki adı" only after a read that carried
 * it. `listed` (S3b, 30 Kas 2026): the panel may put an item on or off one
 * branch's menu (`{id, branch, listed}`, `expect.listed`). `createBranches`
 * (S3b) is a field of the open's route, not of this write:
 * `POST /api/panel/menu/items` takes `branches`, the branches whose menu
 * the new item is on (menu-create-core.ts). P5 offers "Hangi şubede" only
 * after a read that carried them. `archive` (S4, M-C1, 30 Kas 2026): the
 * panel may take an item off the menu at every branch or put it back
 * (`{id, archived, actor}`, menu-archive-core.ts); P10 offers "Menüden
 * kaldır" only after a read that carried it. `category` (S5, 1 Ara 2026):
 * the panel may move an existing item to another of the site's categories
 * (`categoryKey`, `expect.categoryKey`); it offers that only after a read
 * that carried it. `homeBranchPrice` (3 Ara 2026): `branchPrice` may name
 * the home branch (Tuzla), a scheduled base price (branch-prices-core.ts
 * `baseAt`); the panel sends a Tuzla `branchPrice` only after a read that
 * carried it ("Hemen" stays a plain `priceMinor` write).
 */
export const PANEL_MENU_WRITES = {
  expect: true,
  branch: true,
  branchPrice: true,
  create: true,
  name: true,
  listed: true,
  createBranches: true,
  archive: true,
  category: true,
  homeBranchPrice: true,
} as const;

/**
 * The site's menu categories as the read lists them (`categories`, 29 Kas
 * 2026): key and the site's own label, in the menu's order. The panel's
 * new product picks the site's category from these.
 */
export function panelMenuCategories(
  keys: readonly string[],
  labels: Readonly<Record<string, string>>,
): Array<{ key: string; label: string }> {
  return keys.map((key) => ({ key, label: labels[key] ?? key }));
}

/** One item as the panel reads it: prices, state and what names it. */
export interface PanelMenuItem {
  id: string;
  name: string;
  categoryKey: string;
  categoryLabel: string;
  /** Kuruş, KDV included: M, or the only price. */
  priceMinor: number;
  /** Kuruş, KDV included: L, or 0 for a single-size item. */
  priceMinorL: number;
  /**
   * Sold at the branch the read is for ("Satışta"); false is "Tükendi"
   * there, or off the menu (`onMenu`). Since 21 Kas 2026 per branch
   * (menu-availability-core.ts).
   */
  isActive: boolean;
  /**
   * On the site's menu at all (`menu_items."isActive"`, every branch; added
   * 21 Kas 2026). False: the site took it off and only the panel puts it
   * back; LafPOS's "Satışa aç" gets 409 `site_closed`.
   */
  onMenu: boolean;
  sortOrder: number;
  /** The later of the item's stamp and the branch's own (`itemAtBranch`). */
  updatedAt: string;
  /**
   * A read for a branch other than the home branch (23 Kas 2026,
   * branch-prices-core.ts `withBranchPrice`): `priceMinor` / `priceMinorL`
   * above are the price in force at that branch now, these the item's own
   * (base) price, and `priceFrom` since when the branch's own holds (null:
   * the base price). The home branch's read has none of the three. Since
   * 3 Ara 2026 the base is the one in force: a due Tuzla row not yet folded
   * into the item's columns (`baseAt`), at home `priceMinor` itself.
   */
  basePriceMinor?: number;
  basePriceMinorL?: number;
  priceFrom?: string | null;
  /**
   * The content fields (S2, 30 Kas 2026): what the panel copies and later
   * hands to the till. Every read and every write answer carries all five,
   * whatever the branch and the key; nothing here is written by
   * `POST /api/panel/menu` (its schema stays strict).
   *
   * The KDV rate inside `priceMinor`, whole %: the item's own, else the menu
   * rate of Ayarlar › Vergi (`menuItemTaxRate`, the rate an order line and
   * so the receipt and the e-Arşiv invoice carry). Null only when it could
   * not be worked out.
   */
  taxRatePct: number | null;
  /**
   * The photo's address, the one the customer menu prints (`servedImage`):
   * a URL or site path as stored, an uploaded photo as
   * `/gorsel/menu/<id>?v=<stamp>`. Never the photo itself (no `data:`);
   * null without a photo.
   */
  image: string | null;
  /** The description the customer reads (Turkish, one language); null when empty. */
  desc: string | null;
  /**
   * The TGK Ek-1 allergen groups, keys of src/lib/menu/allergens.ts in that
   * list's order. [] both for "none" and for "not entered yet": the two
   * are not told apart here.
   */
  allergens: MenuAllergen[];
  /** The app's tags as stored (signature, new, iced, nuts); [] for none. */
  tags: string[];
  /**
   * The item's branches (S3, 30 Kas 2026; menu-availability-core.ts),
   * added after the content fields. Every read and every write answer
   * carries both, whatever the branch and the key. Since S3b the panel's
   * key writes `listed` for one branch (`{id, branch, listed}`,
   * `writes.listed`); `branches` is read only.
   *
   * Whether the branch the read is for has the item on its menu at all.
   * False: not sold there (`isActive` is false too), and not a "Tükendi"
   * either: a till leaves it off its sale screen and its sold-out list. An
   * older till reads `isActive: false` alone, as a "Tükendi", as before.
   */
  listed: boolean;
  /**
   * The site's branches (`SITE_BRANCHES`, in their order) whose menu has
   * the item, on sale there or sold out there. An item no branch's row
   * leaves out lists every branch (today's rule: no row, listed).
   */
  branches: string[];
  /**
   * Taken off the menu at every branch (S4, M-C1, 30 Kas 2026;
   * `menu_items."archivedAt"`, menu-archive-core.ts), added after the
   * item's branches. True only for an archived item, which also reads
   * `onMenu: false` and `isActive: false` whatever its flag says: an older
   * reader sees an item the site took off the menu, as before. The panel's
   * key writes it (`{id, archived, actor}`, `writes.archive`).
   */
  archived: boolean;
}

/** The longest image address the read passes on; a longer value reads as none. */
export const PANEL_MENU_IMAGE_MAX = 2048;

/**
 * The address the panel reads for a stored photo, the customer menu's
 * (`servedImage(stored, menuImagePath(id, version))`): an uploaded data URL
 * becomes its served path, stamped with `version` (`imageVersion`); a URL
 * or a site path passes through; anything else (empty, another `data:`
 * value, a stray word) is no photo.
 */
export function panelImageAddress(
  id: string,
  stored: string | null | undefined,
  version: string,
): string | null {
  if (typeof stored !== "string" || stored === "") return null;
  return safeImageAddress(
    isDataImage(stored) ? menuImagePath(id, version) : stored,
  );
}

/** An address the read may carry: a site path or an http(s) URL, never data. */
function safeImageAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > PANEL_MENU_IMAGE_MAX) return null;
  if (/^data:/i.test(value)) return null;
  return value.startsWith("/") || /^https?:\/\//i.test(value) ? value : null;
}

/**
 * What a read resolves beside the item's own columns (S2): the rate in
 * force (`menuItemTaxRate` with the settings' rates) and the photo's
 * address (`listMenuImagesForPanel`, src/lib/admin/menu-panel-images.ts).
 */
export interface PanelMenuContent {
  taxRatePct: number | null;
  image: string | null;
  /** The branches that list the item (S3, `listedBranches`). */
  branches: readonly string[];
}

/** The fields of a stored item the panel's shape is made from. */
export interface MenuItemForPanel {
  id: string;
  name: string;
  categoryKey: string;
  priceMinor: number;
  priceMinorL: number;
  isActive: boolean;
  /** The site's own flag; absent (an item read without a branch) is `isActive`. */
  onMenu?: boolean;
  /** Listed at the read's branch (`itemAtBranch`); absent is listed. */
  listed?: boolean;
  /** When the item was taken off the menu (S4); null or absent: it was not. */
  archivedAt?: unknown;
  sortOrder: number;
  updatedAt: string;
  /** Set together, for a branch other than home (`withBranchPrice`). */
  basePriceMinor?: number;
  basePriceMinorL?: number;
  priceFrom?: string | null;
  /** The stored columns of the content fields (S2); the rate and the photo come resolved. */
  desc?: string | null;
  tags?: unknown;
  allergens?: unknown;
}

/**
 * A stored item in the panel's shape: a whitelist, so a column added to
 * `menu_items` later (a cost, a supplier) does not leave the site unless it
 * is added here on purpose. `content`: the rate in force and the photo's
 * address, resolved by the caller (S2).
 */
export function toPanelMenuItem(
  item: MenuItemForPanel,
  categoryLabel: string,
  content: PanelMenuContent,
): PanelMenuItem {
  // S4: an archived item is off the menu and not sold, whatever its flag.
  const archived = isArchived(item);
  return {
    id: item.id,
    name: item.name,
    categoryKey: item.categoryKey,
    categoryLabel,
    priceMinor: item.priceMinor,
    priceMinorL: item.priceMinorL > 0 ? item.priceMinorL : 0,
    isActive: archived ? false : item.isActive,
    onMenu: archived ? false : (item.onMenu ?? item.isActive),
    sortOrder: item.sortOrder,
    updatedAt: item.updatedAt,
    ...(item.basePriceMinor !== undefined
      ? {
          basePriceMinor: item.basePriceMinor,
          basePriceMinorL:
            (item.basePriceMinorL ?? 0) > 0 ? item.basePriceMinorL : 0,
          priceFrom: item.priceFrom ?? null,
        }
      : {}),
    // S2: added after every older field, none of which moved.
    taxRatePct: isTaxRate(content.taxRatePct) ? content.taxRatePct : null,
    image: safeImageAddress(content.image),
    desc:
      typeof item.desc === "string" && item.desc.trim() !== ""
        ? item.desc
        : null,
    allergens: normalizeMenuAllergens(item.allergens) ?? [],
    tags: Array.isArray(item.tags)
      ? item.tags.filter((t): t is string => typeof t === "string")
      : [],
    // S3: added after the content fields, none of which moved.
    listed: item.listed !== false,
    branches: [...content.branches],
    // S4: added after the item's branches, none of which moved.
    archived,
  };
}

/**
 * The list in the menu's own order: category (the site's order of
 * categories), then Sıra, then name, then id so two calls agree.
 */
export function sortForPanelMenu(
  items: readonly PanelMenuItem[],
  categoryOrder: readonly string[],
): PanelMenuItem[] {
  const rank = new Map(categoryOrder.map((key, i) => [key, i]));
  const at = (key: string) => rank.get(key) ?? categoryOrder.length;
  return [...items].sort(
    (a, b) =>
      at(a.categoryKey) - at(b.categoryKey) ||
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name, "tr") ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

const money = (min: number) =>
  z.number().int().min(min).max(CATALOG_MONEY_MAX_MINOR);

/**
 * What the writer last read of the fields it writes: the panel's copy of
 * the item. Any of the three; a value the site's rules would refuse as a
 * new price (an M of 0) may still be one the writer read.
 */
const expectSchema = z
  .object({
    priceMinor: money(0).optional(),
    priceMinorL: money(0).optional(),
    isActive: z.boolean().optional(),
    // Any name the writer read: an older one may be longer than today's rule.
    name: z.string().max(500).optional(),
    // S3b: whether the branch listed the item when the writer read it.
    listed: z.boolean().optional(),
    // S5: the category the writer read; any key it held, so one the site
    // dropped since is a 409 `stale`, not a 400.
    categoryKey: z.string().max(200).optional(),
  })
  .strict();

/** The menu form's name rule: trimmed, 1-120 characters. */
const nameSchema = z.string().trim().min(1).max(PANEL_MENU_NAME_MAX);

/**
 * A write from the panel. Every field but `id` and `actor` is optional and
 * at least one of the five sale fields (the two prices, the state, the
 * name, the category) must be there; what is absent is
 * left as it is. The rules are the menu form's
 * (src/lib/admin/menu-item-schema.ts): whole kuruş, an M price above zero
 * (0 ₺ is a free cup, CAT-05), an L price of 0 for a single-size item, the
 * catalogue's ceiling. `expect` is optional and announced by the read
 * (`PANEL_MENU_WRITES`); a broken one names the field "expect".
 *
 * Or, instead of the three (23 Kas 2026), `branchPrice`: a branch's own
 * price from an instant on, or taking back one not yet in force
 * (branch-prices-core.ts `branchPriceSchema`, checked there).
 *
 * Or, alone too (S3b, 30 Kas 2026), `listed`: the item on or off the
 * branch's menu (the body's `branch`, which the route then requires);
 * `expect.listed` guards it like the sale fields.
 *
 * Or, alone too (S4, M-C1, 30 Kas 2026), `archived`: the item off the menu
 * at every branch (true) or back on it (false; menu-archive-core.ts). An
 * `expect` beside it is read by nothing: the write is "make it so".
 *
 * `categoryKey` (S5, 1 Ara 2026) is a sale field like the name: it comes
 * with the prices and the state in one write, `expect.categoryKey` guards
 * it, and not with `branchPrice`, `listed` or `archived`.
 */
export const panelMenuChangeSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,63}$/),
    priceMinor: money(1).optional(),
    priceMinorL: money(0).optional(),
    isActive: z.boolean().optional(),
    name: nameSchema.optional(),
    // S5: the shape here; that it is one of the site's categories is
    // `parsePanelMenuChange`'s, which gets the site's keys.
    categoryKey: z.string().trim().min(1).max(64).optional(),
    actor: z.string().trim().min(1).max(PANEL_MENU_ACTOR_MAX),
    expect: expectSchema.optional(),
    branchPrice: z.unknown().optional(),
    listed: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export type PanelMenuChange = Omit<
  z.infer<typeof panelMenuChangeSchema>,
  "branchPrice"
> & {
  /** Parsed and normalised (branch-prices-core.ts `parseBranchPriceWrite`). */
  branchPrice?: BranchPriceWrite;
};

/**
 * The sale fields a change may carry: the two prices, the state and, since
 * 29 Kas 2026, the name (the customer's name on the site, the app and the
 * till; LafPOS takes it from the menu as before).
 */
export type PanelMenuSaleFields = Partial<
  Pick<
    PanelMenuItem,
    "priceMinor" | "priceMinorL" | "isActive" | "name" | "categoryKey"
  >
>;

/** The stored item's fields a change is compared with. */
type SaleView = Pick<
  PanelMenuItem,
  "priceMinor" | "priceMinorL" | "isActive" | "name" | "categoryKey"
>;

/**
 * Parses a write's raw JSON. On a refusal, the first field that broke a
 * rule (or "body" for a body that is not an object, "fields" when none of
 * the five is there): the panel shows which one. `categoryKeys`, the
 * site's categories (S5): a `categoryKey` outside them is "categoryKey"
 * (checked before anything else is: the field itself is broken); without
 * them only its shape is. A `branchPrice` comes
 * alone: with a sale field "branchPrice" (a branch's price is not the
 * item's), with `expect` "expect" (it guards the item's own fields; the
 * panel then tries once without it); a broken one names its key
 * ("branchPrice.effectiveFrom"). A `listed` comes alone too: with a sale
 * field or a `branchPrice`, "listed" (membership is not a sale field; the
 * panel lists first, then writes the rest). An `archived` comes alone as
 * well: with a sale field, a `branchPrice` or a `listed`, "archived" (S4).
 */
export function parsePanelMenuChange(
  raw: unknown,
  categoryKeys?: readonly string[],
): { ok: true; change: PanelMenuChange } | { ok: false; field: string } {
  const parsed = panelMenuChangeSchema.safeParse(raw);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, field: typeof path === "string" ? path : "body" };
  }
  const { branchPrice, ...c } = parsed.data;
  if (
    c.categoryKey !== undefined &&
    categoryKeys !== undefined &&
    !categoryKeys.includes(c.categoryKey)
  ) {
    return { ok: false, field: "categoryKey" };
  }
  if (c.archived !== undefined) {
    if (
      branchPrice !== undefined ||
      c.listed !== undefined ||
      c.priceMinor !== undefined ||
      c.priceMinorL !== undefined ||
      c.isActive !== undefined ||
      c.name !== undefined ||
      c.categoryKey !== undefined
    ) {
      return { ok: false, field: "archived" };
    }
    return { ok: true, change: c };
  }
  if (c.listed !== undefined) {
    if (
      branchPrice !== undefined ||
      c.priceMinor !== undefined ||
      c.priceMinorL !== undefined ||
      c.isActive !== undefined ||
      c.name !== undefined ||
      c.categoryKey !== undefined
    ) {
      return { ok: false, field: "listed" };
    }
    return { ok: true, change: c };
  }
  if (branchPrice !== undefined) {
    if (
      c.priceMinor !== undefined ||
      c.priceMinorL !== undefined ||
      c.isActive !== undefined ||
      c.name !== undefined ||
      c.categoryKey !== undefined
    ) {
      return { ok: false, field: "branchPrice" };
    }
    if (c.expect !== undefined) return { ok: false, field: "expect" };
    const write = parseBranchPriceWrite(branchPrice);
    if (!write.ok) return write;
    return { ok: true, change: { ...c, branchPrice: write.write } };
  }
  if (
    c.priceMinor === undefined &&
    c.priceMinorL === undefined &&
    c.isActive === undefined &&
    c.name === undefined &&
    c.categoryKey === undefined
  ) {
    return { ok: false, field: "fields" };
  }
  return { ok: true, change: c };
}

/** The sale fields of a change, without its id and actor. */
export function saleFieldsOf(change: PanelMenuChange): PanelMenuSaleFields {
  const out: PanelMenuSaleFields = {};
  if (change.priceMinor !== undefined) out.priceMinor = change.priceMinor;
  if (change.priceMinorL !== undefined) out.priceMinorL = change.priceMinorL;
  if (change.isActive !== undefined) out.isActive = change.isActive;
  if (change.name !== undefined) out.name = change.name;
  if (change.categoryKey !== undefined) out.categoryKey = change.categoryKey;
  return out;
}

/**
 * Only what differs from the stored item: the write, the audit row and the
 * "prices changed" mark carry real changes only, so the panel re-sending a
 * value it already has writes nothing.
 */
export function changedSaleFields(
  current: SaleView,
  wanted: PanelMenuSaleFields,
): PanelMenuSaleFields {
  const out: PanelMenuSaleFields = {};
  if (
    wanted.priceMinor !== undefined &&
    wanted.priceMinor !== current.priceMinor
  ) {
    out.priceMinor = wanted.priceMinor;
  }
  if (
    wanted.priceMinorL !== undefined &&
    wanted.priceMinorL !== (current.priceMinorL > 0 ? current.priceMinorL : 0)
  ) {
    out.priceMinorL = wanted.priceMinorL;
  }
  if (wanted.isActive !== undefined && wanted.isActive !== current.isActive) {
    out.isActive = wanted.isActive;
  }
  // Exactly as typed (trimmed): "Iced latte" → "Iced Latte" is a change.
  if (wanted.name !== undefined && wanted.name !== current.name) {
    out.name = wanted.name;
  }
  // S5: a key as the site stores it; the same key is no move.
  if (
    wanted.categoryKey !== undefined &&
    wanted.categoryKey !== current.categoryKey
  ) {
    out.categoryKey = wanted.categoryKey;
  }
  return out;
}

/**
 * The changed fields (`changedSaleFields`) whose expected value the site no
 * longer holds: someone moved them here (the menu form, another panel tab,
 * LafPOS) after the writer read them, and writing would put the writer's
 * older view over theirs. Only the fields the write would change are
 * checked; a field with no expectation, or none at all, is never stale.
 * The L price compares as the panel reads it (0 for a single size).
 */
export function staleSaleFields(
  current: SaleView,
  fields: PanelMenuSaleFields,
  expected: PanelMenuSaleFields | undefined,
): Array<keyof PanelMenuSaleFields> {
  if (!expected) return [];
  const out: Array<keyof PanelMenuSaleFields> = [];
  if (
    fields.priceMinor !== undefined &&
    expected.priceMinor !== undefined &&
    expected.priceMinor !== current.priceMinor
  ) {
    out.push("priceMinor");
  }
  if (
    fields.priceMinorL !== undefined &&
    expected.priceMinorL !== undefined &&
    expected.priceMinorL !== (current.priceMinorL > 0 ? current.priceMinorL : 0)
  ) {
    out.push("priceMinorL");
  }
  if (
    fields.isActive !== undefined &&
    expected.isActive !== undefined &&
    expected.isActive !== current.isActive
  ) {
    out.push("isActive");
  }
  if (
    fields.name !== undefined &&
    expected.name !== undefined &&
    expected.name !== current.name
  ) {
    out.push("name");
  }
  if (
    fields.categoryKey !== undefined &&
    expected.categoryKey !== undefined &&
    expected.categoryKey !== current.categoryKey
  ) {
    out.push("categoryKey");
  }
  return out;
}

/**
 * The write's condition when it carries `expect`: each changed field that
 * has an expectation, at the value the site read a moment ago (which the
 * expectation matched, `staleSaleFields` being empty). The UPDATE then
 * touches the row only if those columns still hold it, so a write landing
 * between the read and this one is not put back either. Null without an
 * expectation for any changed field: the write is unconditional, as before
 * `expect` existed.
 */
export function saleWriteGuard(
  current: SaleView,
  fields: PanelMenuSaleFields,
  expected: PanelMenuSaleFields | undefined,
): PanelMenuSaleFields | null {
  if (!expected) return null;
  const out: PanelMenuSaleFields = {};
  if (fields.priceMinor !== undefined && expected.priceMinor !== undefined) {
    out.priceMinor = current.priceMinor;
  }
  if (fields.priceMinorL !== undefined && expected.priceMinorL !== undefined) {
    out.priceMinorL = current.priceMinorL;
  }
  if (fields.isActive !== undefined && expected.isActive !== undefined) {
    out.isActive = current.isActive;
  }
  if (fields.name !== undefined && expected.name !== undefined) {
    out.name = current.name;
  }
  if (fields.categoryKey !== undefined && expected.categoryKey !== undefined) {
    out.categoryKey = current.categoryKey;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Whether a change gives an L price to an item the site keeps single-size.
 * Only the site opens an L size: the panel's copy may be minutes old, and
 * an L price sent from it after the operator closed the size here would
 * open it again. Closing L (0) and moving an open L stay the panel's.
 */
export function opensLargeSize(
  current: Pick<PanelMenuItem, "priceMinorL">,
  wanted: PanelMenuSaleFields,
): boolean {
  return (
    wanted.priceMinorL !== undefined &&
    wanted.priceMinorL > 0 &&
    !(current.priceMinorL > 0)
  );
}

/** Whether a set of changes moves a price (the price list's date then may be stale). */
export function changesPrice(fields: PanelMenuSaleFields): boolean {
  return fields.priceMinor !== undefined || fields.priceMinorL !== undefined;
}

/**
 * The audit row's actor for a change the panel made: `panel:Selin`; one
 * LafPOS made with its own key reads `lafpos:Selin` (docs/LAFPOS.md).
 */
export function panelAuditActor(
  actor: string,
  caller: SignedCaller = "panel",
): string {
  return `${caller}:${actor.trim().slice(0, PANEL_MENU_ACTOR_MAX)}`;
}
