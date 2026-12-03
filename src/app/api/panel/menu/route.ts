import { NextResponse } from "next/server";

import { safeAudit } from "@/lib/admin/audit";
import {
  getBranchAvailability,
  listBranchAvailability,
  listNotListedRows,
  writeBranchAvailability,
  writeBranchListed,
} from "@/lib/admin/menu-availability";
import {
  deleteFutureBranchPrice,
  insertBranchPrice,
  listBranchPrices,
} from "@/lib/admin/menu-branch-prices";
import {
  applyDueHomePrices,
  safeApplyDueHomePrices,
} from "@/lib/admin/home-prices";
import { listMenuImagesForPanel } from "@/lib/admin/menu-panel-images";
import {
  archiveMenuItem,
  getMenuItemForPanel,
  getSettings,
  listMenuItemsForPanel,
  markMenuPricesChanged,
  restoreMenuItem,
  MENU_CATEGORY_KEYS,
  MENU_CATEGORY_LABELS,
  setMenuItemSaleFields,
  type MenuItemPanelView,
  type MenuItemSaleFields,
} from "@/lib/admin/store";
import {
  changedSaleFields,
  changesPrice,
  opensLargeSize,
  PANEL_MENU_MAX_BODY_BYTES,
  PANEL_MENU_VERSION,
  PANEL_MENU_WRITES,
  panelAuditActor,
  panelMenuCategories,
  parsePanelMenuChange,
  saleFieldsOf,
  saleWriteGuard,
  sortForPanelMenu,
  staleSaleFields,
  toPanelMenuItem,
  type PanelMenuChange,
  type PanelMenuContent,
} from "@/lib/panel/menu-link-core";
import {
  branchPricesByItem,
  branchPriceTimeProblem,
  dueHomePrices,
  latestAppliedAt,
  nextPriceAt,
  pendingHomeRows,
  priceRowsQuery,
  sameBranchPrice,
  splitPriceRows,
  toPanelBranchPrice,
  withBranchPrice,
  withHomePrice,
  type BranchPriceRow,
  type BranchPriceWrite,
} from "@/lib/panel/branch-prices-core";
import {
  chooseBranch,
  HOME_BRANCH,
  siteBranches,
  splitBranch,
} from "@/lib/panel/branches";
import {
  itemAtBranch,
  listedAt,
  listedBranches,
  notListedByItem,
  planAvailabilityWrite,
  planListedWrite,
  reopenRowTo,
  soldAtBranch,
  type BranchAvailability,
} from "@/lib/panel/menu-availability-core";
import {
  signedBy,
  signedCallerKeys,
  signedKeyHeader,
  type SignedBy,
  type SignedCaller,
} from "@/lib/panel/signed-callers";
import {
  archivedStamp,
  asArchivedView,
  isArchived,
  mayArchive,
  notArchived,
  planArchiveWrite,
} from "@/lib/panel/menu-archive-core";
import { findSameName, sortOrderAtEnd } from "@/lib/panel/menu-create-core";
import { OPTION_MENU_ITEM_IDS } from "@/lib/mobile/customization";
import {
  alcoholRefusalMessage,
  findAlcoholInChange,
} from "@/lib/menu/alcohol-core";
import { menuItemTaxRate, type TaxRates } from "@/lib/utils/kdv";

/**
 * The köşk's panel (ladmin.laffogato.net) reading and writing the menu's
 * sale fields (src/lib/panel/menu-link-core.ts, docs/PANEL-MENU.md).
 *
 * - `GET /api/panel/menu`: every item, on the menu or not, in the
 *   whitelisted shape: id, name, category, prices, state, Sıra, updatedAt;
 *   and `writes: {expect: true}`, the optional request fields the write
 *   takes (menu-link-core `PANEL_MENU_WRITES`). Since 29 Kas 2026 also
 *   `homeBranch`, `categories` (`[{key, label}]`, the menu's order) and
 *   `writes.create`: the panel may open an item (`items/route.ts`).
 * - `POST /api/panel/menu` `{id, priceMinor?, priceMinorL?, isActive?,
 *   actor, expect?}`: one item's prices and/or state, by the menu form's
 *   rules. In this order: parse, the item, `single_size`, then only the
 *   fields that differ (none: 200 and the item as it is, `expect` unread).
 *   A differing field whose `expect` the site no longer holds is not
 *   written: 409 `{error:"stale", item}` with the item as it is. Otherwise
 *   one UPDATE of those columns, conditional on the expected ones (a row
 *   that moved in between: the same 409), with an audit row
 *   "panel:<actor>"; the answer is the item as it now is, which the panel
 *   stores. The write expires `pub:menu`: the site, the tables' QR menu and
 *   the app show it, and the panel gets the usual ping.
 *
 * The name (29 Kas 2026): `name` renames the item, the panel's key only
 * (LafPOS 403 `{field:"name"}`), by the menu form's rule (trimmed, 1-120
 * characters), the alcohol rule (a new name that names an alcoholic product:
 * 400 `{field:"name"}`, LM-S4) and the panel's open's same-name rule (menu-create-core
 * `findSameName`): another item already named so, 409 `{error:
 * "duplicate_name", item, same: {id, name}}`, nothing written. `expect.name`
 * guards it like the prices. The audit row carries the old name
 * (`previousName`). The name is every branch's (the site, the app and every
 * till read it); `/api/mobile/v1` keeps its shape, only the value moves.
 *
 * Per branch since 21 Kas 2026 (branches.ts, menu-availability-core.ts):
 * the read is for one branch (`?branch=`, else the caller's own: the panel
 * Tuzla, LafPOS its `LAFPOS_BRANCHES`) and says which (`branch`); each
 * item's `isActive` is "sold at that branch", `onMenu` the site's own flag,
 * `updatedAt` the later of the item's stamp and the branch's. A write's
 * `isActive` (`branch` in the body, the same default) writes that branch's
 * "Satışta / Tükendi" only. `priceMinor` / `priceMinorL` write the item's
 * own columns, the base price (the home branch's, and every branch's
 * without a price of its own); a branch's own price is a `branchPrice`
 * row (below). Opening an item the site took off the menu: the panel puts
 * it back on the menu, LafPOS gets 409 `{error:"site_closed", item}`.
 *
 * Şube fiyatı since 23 Kas 2026 (branch-prices-core.ts): a read for a
 * branch other than the home branch gives each item's price in force there
 * now (`priceMinor` / `priceMinorL`) beside its base price
 * (`basePriceMinor` / `basePriceMinorL`) and since when (`priceFrom`), and
 * the branch's next price instant (`nextPriceAt`, null for none). The home
 * branch's read is the base price, as before. The panel's read, for any
 * branch, also carries every branch's rows (`branchPrices`). The panel
 * writes one with `branchPrice: {priceMinor, priceMinorL?, effectiveFrom}`
 * (or takes back one not yet in force: `{effectiveFrom, cancel: true}`),
 * alone; LafPOS may not (403). The answer to any write for such a branch
 * shows the item as that branch's read does.
 *
 * Tuzla's scheduled price since 3 Ara 2026 (`writes.homeBranchPrice`;
 * branch-prices-core.ts `baseAt`, home-prices.ts): a `branchPrice` naming
 * the home branch is a scheduled base price, stored as a home row. Until it
 * is folded into the item's own columns, the base every read shows (`priceMinor`
 * at home, `basePriceMinor` and the fallback elsewhere) is that row's from
 * its instant on; the home read also says the next such instant
 * (`nextPriceAt`, added). The panel's read and `branchPrice` write, and every
 * base price write, first fold the due rows in (`safeApplyDueHomePrices`).
 * `branchPrices` rows carry `appliedAt` (added; null but on a home row
 * folded in).
 *
 * Content fields since 30 Kas 2026 (S2): every item of the read and of
 * every write answer also carries `taxRatePct` (the rate in force,
 * `menuItemTaxRate`: the item's own, else the settings' menu rate),
 * `image` (the customer menu's address of the photo, never the photo:
 * menu-panel-images.ts), `desc`, `allergens` and `tags`. Added after the
 * older fields, `version` stays 1 (menu-link-core `PANEL_MENU_VERSION`).
 * The write takes none of them.
 *
 * The item's branches since 30 Kas 2026 (S3, Ş-E3; menu-availability-core.ts):
 * every item of the read and of every write answer also carries `listed`
 * (whether the read's branch has it on its menu at all; false is not sold
 * there and not a "Tükendi") and `branches` (the site's branches that list
 * it, `SITE_BRANCHES` order). After the content fields, `version` 1.
 *
 * The item's branches written (S3b, 30 Kas 2026; `writes.listed`):
 * `{id, branch, listed, actor, expect?}`, the panel's key only (LafPOS 403
 * `{field:"listed"}`), `branch` named (else 400 `{field:"branch"}`),
 * `listed` alone (with a sale field or a `branchPrice`: 400
 * `{field:"listed"}`), not for an option's item (400 `{field:"id"}`). The
 * branch's row goes on or off that branch's menu, its "Satışta / Tükendi"
 * left as it is (`writeBranchListed`, conditional on the row read: a write
 * in between is 409 `stale`). Already so: 200 and the item as it is,
 * `expect` unread. `expect.listed` other than the site's: 409 `stale`.
 * The answer is the item as that branch reads it (`listed`, `branches`).
 *
 * Opening an item at a branch that does not list it (S3b): only the
 * panel's key naming that branch in the body lists it there. LafPOS's key
 * (an older till's "Satışa aç" too) and the panel's write naming no branch
 * get 409 `{error:"not_listed", item}`, nothing written. The panel's
 * reopen naming no branch puts the item back on the menu and opens the home
 * branch's row only where that branch lists it (`reopenRowTo`): it never
 * lists a branch by itself.
 *
 * "Menüden kaldır" (S4, M-C1, 30 Kas 2026; menu-archive-core.ts,
 * `writes.archive`): every item of the read and of every write answer also
 * carries `archived` (after `branches`; true only for an item taken off the
 * menu, which then reads `onMenu: false`, `isActive: false`). The panel's
 * key writes `{id, archived, actor}`, `archived` alone (with a sale field,
 * a `branchPrice` or a `listed`: 400 `{field:"archived"}`), not for an
 * option's item (400 `{field:"id"}`); LafPOS's key 403
 * `{field:"archived"}`, the item not read. True: `"archivedAt"` set and the
 * menu's flag off in one UPDATE; false: cleared and the flag on. Already
 * so: 200 and the item as it is, nothing written. The branch rows and
 * prices are not touched. Audit `archive` / `restore`. An `isActive: true`
 * for an archived item: the panel gets 409 `{error:"archived", item}` (put
 * it back first), LafPOS 409 `site_closed` as for any item off the menu.
 * The rename's same-name rule skips archived items.
 *
 * The category (S5, 1 Ara 2026; `writes.category`): `categoryKey` moves the
 * item to another of the site's categories, a sale field like the name: the
 * panel's key only (LafPOS 403 `{field:"categoryKey"}`, the item not read),
 * one of `MENU_CATEGORY_KEYS` (else 400 `{field:"categoryKey"}`), with the
 * prices, the state and the name in one UPDATE, not with `branchPrice`,
 * `listed` or `archived` (400 on that field). `expect.categoryKey` guards it
 * like the prices (409 `stale`, conditional UPDATE). The same category:
 * 200, nothing written or audited. The item goes to the end of the new
 * category (`sortOrderAtEnd`, as an opened item does), written in the same
 * UPDATE. An archived item may be moved like it may be renamed (it lands
 * there when put back). The audit row `update` carries `categoryKey` and
 * `previousCategoryKey`. `/api/mobile/v1` keeps its shape, only the value
 * moves; what the category decides for the item's options and orders is in
 * docs/PANEL-MENU.md "Kalemin kategorisi".
 *
 * Server to server, no cookie: signed with the shared `KARAOKE_SYNC_SECRET`
 * like the karaoke route (CLAUDE.md rule 7), or by LafPOS, the café's till,
 * with its own `LAFPOS_SYNC_SECRET` (signed-callers.ts, docs/LAFPOS.md):
 * its writes are audited "lafpos:<actor>". Neither key set: 503. Bad,
 * missing or stale signature: 401, nothing more said. `src/proxy.ts` lets
 * every `/api/*` path through untouched.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** The panel, and LafPOS with its own key. */
const CALLERS: readonly SignedCaller[] = ["panel", "lafpos"];

function deny(status: number, error: string, extra: object = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

type BranchView = MenuItemPanelView & { onMenu: boolean };

/**
 * What a read resolves for the content fields (S2): the settings' KDV
 * rates and the photo addresses, id → address; and for the item's branches
 * (S3): the site's branches and, by item, those that do not list it.
 */
interface ReadContent {
  rates: TaxRates;
  images: ReadonlyMap<string, string>;
  known: readonly string[];
  notListed: ReadonlyMap<string, ReadonlySet<string>>;
}

function contentOf(item: BranchView, content: ReadContent): PanelMenuContent {
  return {
    taxRatePct: menuItemTaxRate(item, content.rates),
    image: content.images.get(item.id) ?? null,
    branches: listedBranches(content.known, content.notListed.get(item.id)),
  };
}

/**
 * An item in the read's shape for `branch`: at a branch other than home,
 * priced as there at `now` from its rows there (`withBranchPrice`); at
 * every branch over the base in force, a due home row not yet folded in
 * (`withHomePrice`, 3 Ara 2026). `prices` may hold the branch's rows and
 * the home rows: each is taken by its branch. The write's rules
 * (`changedSaleFields`, `expect`) stay on the base view: the item's own
 * columns are what they guard.
 */
function shape(
  item: BranchView,
  branch: string,
  prices: readonly BranchPriceRow[],
  content: ReadContent,
  now: Date = new Date(),
) {
  // Applied ones too where read (the panel's): `baseAt` takes the pending
  // ones and skips one not later than an applied one.
  const homeRows = prices.filter((r) => r.branch === HOME_BRANCH);
  return toPanelMenuItem(
    branch === HOME_BRANCH
      ? withHomePrice(item, homeRows, now)
      : withBranchPrice(
          item,
          prices.filter((r) => r.branch === branch),
          now,
          homeRows,
        ),
    MENU_CATEGORY_LABELS[item.categoryKey] ?? item.categoryKey,
    contentOf(item, content),
  );
}

interface AtBranch {
  view: BranchView;
  row: BranchAvailability | null;
  /**
   * The item's own rows at the branch and its home rows not yet folded into
   * the base; at home, every home row of the item (3 Ara 2026).
   */
  prices: BranchPriceRow[];
  /** The rates and its photo's address (S2). */
  content: ReadContent;
}

/** One item and its branch's rows, as that branch sees it; null when gone. */
async function readAtBranch(
  id: string,
  branch: string,
): Promise<AtBranch | null> {
  const [item, row, prices, settings, images, notListed] = await Promise.all([
    getMenuItemForPanel(id),
    getBranchAvailability(id, branch),
    readPriceRows(branch, [id]),
    getSettings(),
    listMenuImagesForPanel(id),
    listNotListedRows([id]),
  ]);
  return item
    ? {
        view: asArchivedView(itemAtBranch(item, row)),
        row,
        prices,
        content: {
          rates: settings.taxRates,
          images,
          known: siteBranches(process.env),
          notListed: notListedByItem(notListed),
        },
      }
    : null;
}

/**
 * The price rows a read for `branch` needs (3 Ara 2026): the branch's own
 * and the home rows not yet folded into the base; at home, every home row
 * (`all`, the panel's history) or only those not yet folded in. `ids`
 * narrows to those items.
 */
async function readPriceRows(
  branch: string,
  ids?: readonly string[],
  homeHistory = true,
): Promise<BranchPriceRow[]> {
  if (branch === HOME_BRANCH && homeHistory) {
    const rows = await listBranchPrices(HOME_BRANCH, ids);
    return rows.filter((r) => r.branch === HOME_BRANCH);
  }
  const { own, home } = splitPriceRows(
    await listBranchPrices(branch, ids, priceRowsQuery(branch)),
    branch,
  );
  return [...own, ...home];
}

export async function GET(request: Request) {
  const keys = signedCallerKeys(process.env, CALLERS);
  if (!keys) return deny(503, "not_configured");
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "GET", url, "");
  if (!signer) return deny(401, "unauthorized");
  const { caller } = signer;
  const choice = chooseBranch(
    process.env,
    caller,
    url.searchParams.get("branch"),
  );
  if (!choice.ok) {
    return deny(choice.status, choice.error, { field: choice.field });
  }
  const { branch } = choice;
  // Stamped before the read, like the orders route: a write that lands
  // while the list is read is after `now`, so the panel does not take the
  // list's older value for that write's.
  let now = new Date();
  const home = branch === HOME_BRANCH;
  let items: BranchView[] = [];
  let priceRows: BranchPriceRow[] = [];
  let content: ReadContent | null = null;
  try {
    // The panel's columns only: never the photos (up to 2 MB each), only
    // their addresses (menu-panel-images.ts). The branch's own prices and
    // the home rows not yet folded into the base; the panel gets every
    // branch's. The settings for the rate in force (S2). The not listed
    // rows of every branch, few, for each item's `branches` (S3).
    for (let pass = 0; pass < 2; pass++) {
      const [all, rows, branchPrices, settings, images, notListed] =
        await Promise.all([
          listMenuItemsForPanel(),
          listBranchAvailability(branch),
          caller === "panel"
            ? listBranchPrices()
            : readPriceRows(branch, undefined, false),
          getSettings(),
          listMenuImagesForPanel(),
          listNotListedRows(),
        ]);
      items = all.map((item) =>
        asArchivedView(itemAtBranch(item, rows.get(item.id))),
      );
      priceRows = branchPrices;
      content = {
        rates: settings.taxRates,
        images,
        known: siteBranches(process.env),
        notListed: notListedByItem(notListed),
      };
      // Tuzla's scheduled prices already due are folded into the base once
      // (home-prices.ts), and the menu read again: the panel then sees the
      // base it guards its next write with (`expect`). Not folded (a
      // failure): the read still shows the due price (`withHomePrice`).
      if (pass > 0) break;
      const due = dueHomePrices(
        priceRows.filter((r) => r.branch === HOME_BRANCH),
        now,
      );
      if (due.length === 0) break;
      const applied = await safeApplyDueHomePrices(now);
      if (applied.length === 0) break;
      now = new Date();
    }
  } catch (err) {
    console.error("[panel-menu] menu could not be read", err);
    return deny(503, "unavailable");
  }
  if (!content) return deny(503, "unavailable");
  const readContent = content;
  const homeRows = priceRows.filter((r) => r.branch === HOME_BRANCH);
  const own = home ? [] : priceRows.filter((r) => r.branch === branch);
  // The rows that move a price here from now on: the branch's own and the
  // home rows not yet folded into the base.
  const here = [...own, ...pendingHomeRows(homeRows)];
  const byItem = branchPricesByItem([...own, ...homeRows]);
  return NextResponse.json(
    {
      version: PANEL_MENU_VERSION,
      now: now.toISOString(),
      branch,
      // The app's and the web's branch: a till of another branch tells its
      // own "Tükendi" from the site's by it (29 Kas 2026).
      homeBranch: HOME_BRANCH,
      // The site's categories in the menu's order: the panel's new product
      // picks one (`writes.create`, POST /api/panel/menu/items).
      categories: panelMenuCategories(MENU_CATEGORY_KEYS, MENU_CATEGORY_LABELS),
      items: sortForPanelMenu(
        items.map((item) =>
          shape(item, branch, byItem.get(item.id) ?? [], readContent, now),
        ),
        MENU_CATEGORY_KEYS,
      ),
      writes: PANEL_MENU_WRITES,
      // Nothing is written at that instant: LafPOS syncs its menu then.
      // At home too since 3 Ara 2026 (Tuzla's scheduled prices).
      nextPriceAt: nextPriceAt(here, now),
      // Every branch's rows, the home branch's too since 3 Ara 2026.
      ...(caller === "panel"
        ? { branchPrices: priceRows.map(toPanelBranchPrice) }
        : {}),
    },
    { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
  );
}

export async function POST(request: Request) {
  const keys = signedCallerKeys(process.env, CALLERS);
  if (!keys) return deny(503, "not_configured");
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > PANEL_MENU_MAX_BODY_BYTES) return deny(413, "too_large");
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > PANEL_MENU_MAX_BODY_BYTES) {
    return deny(413, "too_large");
  }
  const url = new URL(request.url);
  const signer = signedBy(keys, request, "POST", url, body);
  if (!signer) return deny(401, "unauthorized");
  const { caller } = signer;
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return deny(400, "invalid", { field: "body" });
  }
  const split = splitBranch(raw);
  // Named in the body (absent, "" and null name none): only then may the
  // panel list the item at a branch that does not (S3b).
  const branchNamed =
    split.branch !== undefined && split.branch !== null && split.branch !== "";
  const parsed = parsePanelMenuChange(split.rest, MENU_CATEGORY_KEYS);
  if (!parsed.ok) return deny(400, "invalid", { field: parsed.field });
  const { change } = parsed;
  // LafPOS writes Tükendi / Satışta only (docs/LAFPOS.md). Its key sits on
  // the café's machine; a stolen machine must not be able to change a price
  // the site and the app charge (src/lib/mobile/order-pricing.ts), nor the
  // name every branch and the app show.
  if (caller === "lafpos") {
    const priceField =
      change.priceMinor !== undefined
        ? "priceMinor"
        : change.priceMinorL !== undefined
          ? "priceMinorL"
          : change.branchPrice !== undefined
            ? "branchPrice"
            : change.name !== undefined
              ? "name"
              : change.categoryKey !== undefined
                ? "categoryKey"
                : change.listed !== undefined
                  ? "listed"
                  : change.archived !== undefined
                    ? "archived"
                    : null;
    if (priceField) return deny(403, "forbidden", { field: priceField });
  }
  // A branch's menu is changed for a branch the panel names, never for the
  // default one by omission (S3b).
  if (change.listed !== undefined && !branchNamed) {
    return deny(400, "invalid", { field: "branch" });
  }
  const choice = chooseBranch(process.env, caller, split.branch);
  if (!choice.ok) {
    return deny(choice.status, choice.error, { field: choice.field });
  }
  const { branch } = choice;
  if (change.branchPrice) {
    return writeBranchPrice(
      change,
      change.branchPrice,
      branch,
      branchNamed,
      signer,
    );
  }
  if (change.listed !== undefined) {
    return writeListed(change, change.listed, branch, signer);
  }
  if (change.archived !== undefined) {
    return writeArchived(change, change.archived, branch, signer);
  }

  try {
    // A base price write: Tuzla's scheduled prices already due go into the
    // base first, so this newer manual price wins over them (home-prices.ts).
    // Not the silent variant: should that fail, the manual price is not
    // written (503 below), or the next fold would put the older scheduled
    // price over it.
    if (change.priceMinor !== undefined || change.priceMinorL !== undefined) {
      await applyDueHomePrices(new Date(), [change.id]);
    }
    const read = await readAtBranch(change.id, branch);
    if (!read) return deny(404, "not_found");
    const { view, row } = read;
    // The site closed the L size; a stale panel may not open it again.
    if (opensLargeSize(view, saleFieldsOf(change))) {
      return deny(409, "single_size");
    }
    const fields = changedSaleFields(view, saleFieldsOf(change));
    // Nothing to change: the answer is the item as it is, whatever `expect`
    // says (the panel's "already sold out" rests on this 200).
    if (Object.keys(fields).length === 0) {
      return NextResponse.json(
        { item: shape(view, branch, read.prices, read.content) },
        { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
      );
    }
    // A new name that names an alcoholic product: the app is rated 4+
    // (LM-S4, alcohol-core.ts). Only a name this write changes is read, so
    // a panel sending the stored name along with a price is not refused for
    // an old item. The same 400 `invalid` `field: "name"` the name's own
    // rule answers with; `message` is the Turkish line.
    const alcohol =
      fields.name === undefined
        ? null
        : findAlcoholInChange([
            { field: "name", next: fields.name, previous: view.name },
          ]);
    if (alcohol) {
      return deny(400, "invalid", {
        field: "name",
        message: alcoholRefusalMessage("menu", alcohol.term),
      });
    }
    // An item taken off the menu (S4) opens only by "Menüye geri koy"
    // (`archived: false`): the panel's reopen is refused as such, LafPOS's
    // "Satışa aç" as for any item the site took off the menu.
    if (fields.isActive === true && isArchived(view)) {
      return deny(409, caller === "panel" ? "archived" : "site_closed", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    // A field the writer would change moved here after it read it: its
    // older view does not go over the newer value.
    if (staleSaleFields(view, fields, change.expect).length > 0) {
      return deny(409, "stale", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    // `expect.listed` (S3b) guards the write that may list the item here,
    // "Satışta / Tükendi": the panel's "Satışa aç" over a branch whose
    // menu another write took the item off since does not put it back.
    // A price or a name does not touch `listed`: there it is not read.
    if (
      fields.isActive !== undefined &&
      change.expect?.listed !== undefined &&
      change.expect.listed !== listedAt(row)
    ) {
      return deny(409, "stale", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    // Every item, once, for what a name or a move needs of the others.
    const all =
      fields.name !== undefined || fields.categoryKey !== undefined
        ? await listMenuItemsForPanel()
        : [];
    // A new name another item already has: two items a customer cannot
    // tell apart (the open's rule, menu-create-core `findSameName`).
    if (fields.name !== undefined) {
      // An archived item is no longer on any menu (S4, the open's rule).
      const others = notArchived(all).filter((other) => other.id !== change.id);
      const same = findSameName(others, fields.name);
      if (same) {
        return deny(409, "duplicate_name", {
          item: shape(view, branch, read.prices, read.content),
          same: { id: same.id, name: same.name },
        });
      }
    }
    // The item's own columns (the base price, the name, the category) and
    // its state, which goes to the branch's row. A move also sets the Sıra:
    // the end of the new category, as a new item gets (S5).
    const { isActive, ...own } = fields;
    const prices: MenuItemSaleFields =
      own.categoryKey !== undefined
        ? { ...own, sortOrder: sortOrderAtEnd(all, own.categoryKey) }
        : own;
    // Only the panel naming the branch lists the item there (S3b).
    const mayList = caller === "panel" && branchNamed;
    const availability =
      isActive === undefined
        ? ({ kind: "none" } as const)
        : planAvailabilityWrite(
            { onMenu: view.onMenu, branchRow: row },
            isActive,
            caller,
            mayList,
          );
    // Before any write: a refused half leaves the other half unwritten.
    if (availability.kind === "site_closed") {
      return deny(409, "site_closed", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    if (availability.kind === "not_listed") {
      return deny(409, "not_listed", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    const actor = panelAuditActor(change.actor, caller);

    // The prices: the item's own columns (the base price: the home
    // branch's, and every branch's without a row of its own) as before,
    // and the name (every branch's) in the same UPDATE. With `expect`,
    // conditional on the expected ones; without (an older panel), today's
    // plain UPDATE.
    if (Object.keys(prices).length > 0) {
      const guard = saleWriteGuard(view, own, change.expect);
      const next = guard
        ? await setMenuItemSaleFields(change.id, prices, guard)
        : await setMenuItemSaleFields(change.id, prices);
      if (!next) return await staleOrGone(change.id, branch);
    }
    // "Satışta / Tükendi": the branch's own row; the panel's reopen puts
    // the item back on the menu first.
    if (availability.kind === "reopen") {
      // Conditional on the flag still off and, in the store, on the item
      // not archived (S4): a "Menüden kaldır" between the read and here
      // leaves it archived, answered as such below.
      const next = await setMenuItemSaleFields(
        change.id,
        { isActive: true },
        { isActive: false },
      );
      if (!next) return await staleOrGone(change.id, branch, caller);
    }
    // The reopen opens the branch's closed row, and lists a not listed one
    // only when the panel named the branch (S3b, `reopenRowTo`).
    const rowTo =
      availability.kind === "branch"
        ? availability.isActive
        : availability.kind === "reopen"
          ? reopenRowTo(row, mayList)
          : null;
    if (rowTo !== null) {
      const written = await writeBranchAvailability(
        change.id,
        branch,
        rowTo,
        actor,
        row,
      );
      if (!written.ok) return await staleOrGone(change.id, branch);
    }

    // From here on the write is done: nothing below may turn it into an
    // error, or the panel would keep its old value beside the site's new
    // one. The mark and the audit row never throw.
    if (changesPrice(fields)) await markMenuPricesChanged(new Date());
    const after = await readAtBranch(change.id, branch).catch(() => null);
    const item = after?.view ?? {
      ...view,
      // The category is a checked key (`parsePanelMenuChange`).
      ...(prices as Partial<MenuItemPanelView>),
      ...(isActive !== undefined
        ? {
            // A reopen that left a not listed row: on the menu, not sold here.
            isActive:
              availability.kind === "reopen"
                ? soldAtBranch(
                    { isActive: true },
                    rowTo !== null ? { isActive: true } : row,
                  )
                : isActive,
          }
        : {}),
      ...(rowTo !== null ? { listed: true } : {}),
    };
    await safeAudit({
      action: "update",
      entity: "menu_item",
      entityId: change.id,
      actor,
      payload: {
        name: item.name,
        ...fields,
        ...(fields.name !== undefined ? { previousName: view.name } : {}),
        ...(fields.categoryKey !== undefined
          ? { previousCategoryKey: view.categoryKey }
          : {}),
        ...(isActive !== undefined ? { branch } : {}),
        ...(availability.kind === "reopen" ? { onMenu: true } : {}),
        via: caller,
      },
    });
    return NextResponse.json(
      {
        item: shape(
          item,
          branch,
          after?.prices ?? read.prices,
          after?.content ?? read.content,
        ),
      },
      { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
    );
  } catch (err) {
    console.error("[panel-menu] change could not be written", err);
    return deny(503, "unavailable");
  }
}

/**
 * `branchPrice`: the panel sets a branch's own price from an instant on, or
 * takes back one not yet in force (branch-prices-core.ts). In this order:
 * the branch (the home branch only when named in the body), the item (not
 * an option's: those price the app's and the till's options for every
 * branch), at home a price (`priceMinor` null: 400
 * `branchPrice.priceMinor`, the base is Tuzla's price), the instant (a new
 * row: at most five minutes ago, at most 90 days ahead), the item itself
 * (404), the site's sizes (an L for a single-size item: 409
 * `single_size`). The answer: the item as the branch's read shows it and
 * its rows there (`branchPrices`).
 *
 * The home branch (3 Ara 2026, `writes.homeBranchPrice`): the row is a
 * scheduled base price (home-prices.ts). The item's due rows are folded in
 * first; a new row already due (within the five minutes) is folded in at
 * once; a cancel takes back only a row not yet folded in and still ahead.
 *
 * A new row the site already holds exactly (same instant, M and L): the
 * same write sent again, its first answer lost (the panel's request timed
 * out after the row landed). Nothing is written or audited and the answer
 * is the success one. A different row at that instant, or a cancel of a
 * row that is not there or already in force: 409 `stale` with the item as
 * the branch sees it and its rows there (`branchPrices`), so the panel
 * sees what the site holds.
 *
 * "Satışta / Tükendi" is not touched; at a branch other than home neither
 * are the base price and the price list's date (`menuPricesChangedAt`,
 * Tuzla's printed list), which a home row moves when it is folded in.
 */
async function writeBranchPrice(
  change: PanelMenuChange,
  write: BranchPriceWrite,
  branch: string,
  branchNamed: boolean,
  signer: SignedBy,
) {
  const { caller } = signer;
  const home = branch === HOME_BRANCH;
  // Tuzla's price is set for Tuzla by name, never by omission: a panel that
  // predates this sends no branch and keeps its 400.
  if (home && !branchNamed) {
    return deny(400, "invalid", { field: "branch" });
  }
  if (OPTION_MENU_ITEM_IDS.includes(change.id)) {
    return deny(400, "invalid", { field: "id" });
  }
  if (home && !write.cancel && write.priceMinor === null) {
    return deny(400, "invalid", { field: "branchPrice.priceMinor" });
  }
  const now = new Date();
  if (
    !write.cancel &&
    branchPriceTimeProblem(write.effectiveFrom, now, false)
  ) {
    return deny(400, "invalid", { field: "branchPrice.effectiveFrom" });
  }
  try {
    // Tuzla's due rows into the base first (the item's own): the answer and
    // the panel's next `expect` read the base as it now is.
    await safeApplyDueHomePrices(now, [change.id]);
    const read = await readAtBranch(change.id, branch);
    if (!read) return deny(404, "not_found");
    const actor = panelAuditActor(change.actor, caller);
    const held = read.prices.find(
      (r) => r.branch === branch && r.effectiveFrom === write.effectiveFrom,
    );
    // The item's rows after the write, should the re-read below fail.
    let rowsAfter: BranchPriceRow[];
    if (write.cancel) {
      // A home row folded into the base is the base now: not taken back.
      if (
        !held ||
        held.appliedAt ||
        branchPriceTimeProblem(write.effectiveFrom, now, true)
      ) {
        return branchPriceStale(read, branch);
      }
      const deleted = await deleteFutureBranchPrice(
        change.id,
        branch,
        write.effectiveFrom,
        now,
      );
      if (!deleted) return await branchPriceSettled(change.id, branch, signer);
      rowsAfter = read.prices.filter(
        (r) => r.branch !== branch || r.effectiveFrom !== write.effectiveFrom,
      );
    } else {
      // Only the site opens an L size, at every branch at once.
      if (write.priceMinorL > 0 && !(read.view.priceMinorL > 0)) {
        return deny(409, "single_size");
      }
      // A home row not later than one already folded into the base would
      // never take effect (that one is the base from its instant on): the
      // panel's view is older than the site's (3 Ara 2026).
      const applied = home ? latestAppliedAt(read.prices) : null;
      if (
        !held &&
        applied !== null &&
        Date.parse(write.effectiveFrom) <= applied
      ) {
        return branchPriceStale(read, branch);
      }
      if (held) {
        return sameBranchPrice(held, write)
          ? branchPriceAnswer(
              read.view,
              branch,
              read.prices,
              read.content,
              signer,
            )
          : branchPriceStale(read, branch);
      }
      const written = await insertBranchPrice({
        menuItemId: change.id,
        branch,
        priceMinor: write.priceMinor,
        priceMinorL: write.priceMinorL,
        effectiveFrom: write.effectiveFrom,
        createdAt: now.toISOString(),
        createdBy: actor,
      });
      if (!written.ok) {
        // "stale": a row at that instant landed in between (the same
        // write sent twice at once, or another).
        return written.reason === "gone"
          ? deny(404, "not_found")
          : await branchPriceSettled(change.id, branch, signer, write);
      }
      rowsAfter = [...read.prices, written.row];
      // "Hemen" sent as a home row: due already, into the base at once.
      if (home && Date.parse(write.effectiveFrom) <= now.getTime()) {
        await safeApplyDueHomePrices(now, [change.id]);
      }
    }

    // From here on the write is done (as in POST above).
    const after = await readAtBranch(change.id, branch).catch(() => null);
    await safeAudit({
      action: "update",
      entity: "menu_item",
      entityId: change.id,
      actor,
      payload: {
        name: (after?.view ?? read.view).name,
        branch,
        branchPrice: write,
        via: caller,
      },
    });
    return branchPriceAnswer(
      after?.view ?? read.view,
      branch,
      after?.prices ?? rowsAfter,
      after?.content ?? read.content,
      signer,
    );
  } catch (err) {
    console.error("[panel-menu] branch price could not be written", err);
    return deny(503, "unavailable");
  }
}

/**
 * `listed` (S3b): the panel puts the item on or off `branch`'s menu. In
 * this order: the item (not an option's: those price the app's and the
 * till's options at every branch), the item itself (404), already so (200
 * and the item as it is, `expect` unread), `expect.listed` (409 `stale`),
 * then the branch's row, conditional on the row read (a write in between:
 * 409 `stale`, the item gone: 404). "Satışta / Tükendi" is left as it is;
 * prices and the price list's date are not touched. The answer: the item
 * as the branch reads it, `listed` and `branches` included.
 */
async function writeListed(
  change: PanelMenuChange,
  listed: boolean,
  branch: string,
  signer: SignedBy,
) {
  const { caller } = signer;
  if (OPTION_MENU_ITEM_IDS.includes(change.id)) {
    return deny(400, "invalid", { field: "id" });
  }
  try {
    const read = await readAtBranch(change.id, branch);
    if (!read) return deny(404, "not_found");
    const { view, row } = read;
    const plan = planListedWrite(row, listed);
    if (plan.kind === "none") {
      return NextResponse.json(
        { item: shape(view, branch, read.prices, read.content) },
        { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
      );
    }
    const expected = change.expect?.listed;
    if (expected !== undefined && expected !== listedAt(row)) {
      return deny(409, "stale", {
        item: shape(view, branch, read.prices, read.content),
      });
    }
    const actor = panelAuditActor(change.actor, caller);
    const written = await writeBranchListed(
      change.id,
      branch,
      plan.listed,
      actor,
      row,
    );
    if (!written.ok) {
      return written.reason === "gone"
        ? deny(404, "not_found")
        : await staleOrGone(change.id, branch);
    }

    // From here on the write is done (as in POST above).
    const after = await readAtBranch(change.id, branch).catch(() => null);
    const content = after?.content ?? {
      ...read.content,
      notListed: withNotListed(
        read.content.notListed,
        change.id,
        branch,
        plan.listed,
      ),
    };
    // The re-read failed: the item as read, with the row as written.
    const item =
      after?.view ??
      itemAtBranch({ ...read.view, isActive: read.view.onMenu }, written.row);
    await safeAudit({
      action: "update",
      entity: "menu_item",
      entityId: change.id,
      actor,
      payload: {
        name: item.name,
        branch,
        listed: plan.listed,
        via: caller,
      },
    });
    return NextResponse.json(
      { item: shape(item, branch, after?.prices ?? read.prices, content) },
      { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
    );
  } catch (err) {
    console.error("[panel-menu] listed could not be written", err);
    return deny(503, "unavailable");
  }
}

/**
 * `archived` (S4, M-C1): the panel takes the item off the menu at every
 * branch (true) or puts it back (false). In this order: the item (not an
 * option's: those price the app's and the till's options), the item itself
 * (404), already so (200 and the item as it is, nothing written), then one
 * conditional UPDATE (`archiveMenuItem` / `restoreMenuItem`); a write in
 * between that left it so answers as "already so", the item gone 404. The
 * branch rows ("Tükendi", not listed) and prices are left as they are, so a
 * restore finds each branch as it was. The price list's date is marked
 * (the printed list loses or regains a line), the audit row is `archive` /
 * `restore` and the table's write expires `pub:menu` (ping, signal,
 * caches). The answer: the item as the branch reads it.
 */
async function writeArchived(
  change: PanelMenuChange,
  archived: boolean,
  branch: string,
  signer: SignedBy,
) {
  const { caller } = signer;
  if (!mayArchive(change.id)) {
    return deny(400, "invalid", { field: "id" });
  }
  try {
    const read = await readAtBranch(change.id, branch);
    if (!read) return deny(404, "not_found");
    const answer = (at: AtBranch) =>
      NextResponse.json(
        { item: shape(at.view, branch, at.prices, at.content) },
        { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
      );
    const plan = planArchiveWrite(read.view, archived);
    if (plan.kind === "none") return answer(read);
    // Back on the menu beside another item of the same name (opened or
    // renamed while this one was archived, which the same-name rule does
    // not count): two items a customer cannot tell apart. The open's and
    // the rename's 409, nothing written.
    if (plan.kind === "restore") {
      const same = findSameName(
        notArchived(await listMenuItemsForPanel()).filter(
          (other) => other.id !== change.id,
        ),
        read.view.name,
      );
      if (same) {
        return deny(409, "duplicate_name", {
          item: shape(read.view, branch, read.prices, read.content),
          same: { id: same.id, name: same.name },
        });
      }
    }
    const now = new Date();
    const written =
      plan.kind === "archive"
        ? await archiveMenuItem(change.id, now)
        : await restoreMenuItem(change.id, now);
    if (!written) {
      // Another write landed in between: gone, or already so (the same
      // request sent twice at once), or moved back (read again: that).
      const again = await readAtBranch(change.id, branch);
      if (!again) return deny(404, "not_found");
      return answer(again);
    }

    // From here on the write is done (as in POST above).
    await markMenuPricesChanged(now);
    const after = await readAtBranch(change.id, branch).catch(() => null);
    const actor = panelAuditActor(change.actor, caller);
    const view = after?.view ?? asArchivedView(itemAtBranch(written, read.row));
    await safeAudit({
      action: plan.kind,
      entity: "menu_item",
      entityId: change.id,
      actor,
      payload: {
        name: view.name,
        archived,
        ...(plan.kind === "restore"
          ? { archivedAt: archivedStamp(read.view.archivedAt) }
          : {}),
        via: caller,
      },
    });
    return answer({
      view,
      row: after?.row ?? read.row,
      prices: after?.prices ?? read.prices,
      content: after?.content ?? read.content,
    });
  } catch (err) {
    console.error("[panel-menu] archived could not be written", err);
    return deny(503, "unavailable");
  }
}

/** The not listed branches by item with one item's `branch` set to `listed`. */
function withNotListed(
  byItem: ReadonlyMap<string, ReadonlySet<string>>,
  id: string,
  branch: string,
  listed: boolean,
): Map<string, Set<string>> {
  const out = new Map([...byItem].map(([k, v]) => [k, new Set(v)]));
  const set = out.get(id) ?? new Set<string>();
  if (listed) set.delete(branch);
  else set.add(branch);
  out.set(id, set);
  return out;
}

/** A `branchPrice` answer: the item as the branch reads it, and its rows there. */
function branchPriceAnswer(
  view: BranchView,
  branch: string,
  prices: readonly BranchPriceRow[],
  content: ReadContent,
  signer: SignedBy,
) {
  return NextResponse.json(
    {
      item: shape(view, branch, prices, content),
      branchPrices: prices
        .filter((r) => r.branch === branch)
        .map(toPanelBranchPrice),
    },
    { headers: { ...NO_STORE, ...signedKeyHeader(signer) } },
  );
}

/** A refused `branchPrice`: 409 `stale` with the item and its rows there. */
function branchPriceStale(read: AtBranch, branch: string) {
  return deny(409, "stale", {
    item: shape(read.view, branch, read.prices, read.content),
    branchPrices: read.prices
      .filter((r) => r.branch === branch)
      .map(toPanelBranchPrice),
  });
}

/**
 * A `branchPrice` write the table did not take (a row at that instant
 * landed in between, or the row to cancel left): read again. The row this
 * write would add, there exactly: the same write, answered as a success
 * (the request that wrote it audited it). Else 409 `stale` with the rows
 * the site holds, or 404 when the item is gone.
 */
async function branchPriceSettled(
  id: string,
  branch: string,
  signer: SignedBy,
  write?: Extract<BranchPriceWrite, { cancel: false }>,
) {
  const now = await readAtBranch(id, branch);
  if (!now) return deny(404, "not_found");
  const held = write
    ? now.prices.find(
        (r) => r.branch === branch && r.effectiveFrom === write.effectiveFrom,
      )
    : undefined;
  return held && write && sameBranchPrice(held, write)
    ? branchPriceAnswer(now.view, branch, now.prices, now.content, signer)
    : branchPriceStale(now, branch);
}

/**
 * A conditional write that touched nothing: the item moved in between
 * (409 `stale` with the item as it now is) or is gone (404).
 */
async function staleOrGone(
  id: string,
  branch: string,
  /** The reopen's caller: an item archived in between is answered so (S4). */
  reopenedBy?: SignedCaller,
) {
  const now = await readAtBranch(id, branch);
  if (!now) return deny(404, "not_found");
  const item = shape(now.view, branch, now.prices, now.content);
  if (reopenedBy && isArchived(now.view)) {
    return deny(409, reopenedBy === "panel" ? "archived" : "site_closed", {
      item,
    });
  }
  return deny(409, "stale", { item });
}
