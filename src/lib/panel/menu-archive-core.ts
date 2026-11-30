import { OPTION_MENU_ITEM_IDS } from "@/lib/mobile/customization";

/**
 * "Menüden kaldır" (M-C1, S4, 30 Kas 2026; the Asil panel's design
 * docs/planlar/menu-yonetimi.md §4.5, §6.1). Pure: the routes, the store,
 * the site's list and the tests share it.
 *
 * Three different things take an item off a menu, and none is the other:
 *
 * | | When | Where | Back |
 * | --- | --- | --- | --- |
 * | "Tükendi" | Out today, back tomorrow | One branch (its row) or, on the site's list, the menu's flag | "Satışa aç" |
 * | "Menüden kaldır" | No longer sold | Every branch, the app, the web | "Menüye geri koy" |
 * | "Sil" | Opened by mistake, never sold | Everywhere, for good | none |
 *
 * An archived item (`menu_items."archivedAt"` set) has the menu's flag off
 * too, written in the same UPDATE. Every customer face (the app's menu, the
 * web and the table's QR menu, order pricing, the loyalty gift) also reads
 * `archivedAt` through `isArchived`, so a flag switched back on by mistake
 * does not sell it. The branch rows ("Tükendi", `listed`) and the branch
 * prices stay as they are: "Menüye geri koy" finds them again.
 */

/**
 * Whether a stored item is archived. The column is `timestamptz`: `pg`
 * hands a Date, a test or an older reader may hand the ISO text; null,
 * absent and "" are not archived.
 */
export function isArchived(item: { archivedAt?: unknown }): boolean {
  const at = item.archivedAt;
  if (at === null || at === undefined || at === "") return false;
  return true;
}

/** The items a customer may still be sold: every one not archived. */
export function notArchived<T extends { archivedAt?: unknown }>(
  items: readonly T[],
): T[] {
  return items.filter((item) => !isArchived(item));
}

/**
 * The stamp as ISO text, whatever `pg` handed (a Date for `timestamptz`), or
 * null. For anything that crosses to a browser or into an audit payload.
 */
export function archivedStamp(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  }
  if (typeof value === "string" && value !== "") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  return null;
}

/**
 * An item as a branch's read shows it once archived: off the menu
 * (`onMenu` false) and not sold there (`isActive` false), whatever its flag
 * says. An older reader (a till or a panel that does not know `archived`)
 * then reads it as an item the site took off the menu, as before.
 */
export function asArchivedView<
  T extends { isActive: boolean; onMenu: boolean; archivedAt?: unknown },
>(item: T): T {
  return isArchived(item) ? { ...item, isActive: false, onMenu: false } : item;
}

/**
 * What a signed `archived` write does (`POST /api/panel/menu`
 * `{id, archived, actor}`):
 * - `archive`: the item is taken off the menu, every branch at once.
 * - `restore`: the item goes back on the menu (the menu's flag on); each
 *   branch's own rows ("Tükendi", not listed) and prices hold again.
 * - `none`: already so; nothing is written and the answer is the item as it
 *   is (a write sent twice, its first answer lost). A restore of an item
 *   that is not archived does not open its flag either: a draft or a
 *   site-wide "Tükendi" stays as it is.
 */
export type ArchiveWrite =
  { kind: "none" } | { kind: "archive" } | { kind: "restore" };

export function planArchiveWrite(
  item: { archivedAt?: unknown },
  archived: boolean,
): ArchiveWrite {
  const now = isArchived(item);
  if (archived === now) return { kind: "none" };
  return archived ? { kind: "archive" } : { kind: "restore" };
}

/**
 * Whether an item may be taken off the menu. An option's item (S8,
 * `OPTION_MENU_ITEM_IDS`: the syrup, the extra shot, the plant milk) prices
 * the app's and the tills' options from every item, archived or not
 * (`optionPricesFromMenu`): archiving it would take its line off a till
 * while the app still charged the option. The signed write answers 400
 * `field: "id"`, the site's list does not offer it.
 */
export function mayArchive(id: string): boolean {
  return !OPTION_MENU_ITEM_IDS.includes(id);
}

/** The site's list when an option's item is asked to be archived. */
export const OPTION_ITEM_ARCHIVE_REFUSAL =
  "Seçenek kalemi menüden kaldırılamaz: uygulamanın ve kasaların seçeneklerini fiyatlar. Tükendi ile gizleyebilirsiniz.";

/** The confirm dialog's words for "Menüden kaldır" (design §4.5). */
export function archiveConfirmText(name: string): string {
  return `${name} menüden kalkar: uygulamada, webde ve bütün kasalarda satılmaz. Geçmiş satışlar ve raporlar değişmez; Menüye geri koy ile dönersiniz.`;
}

/** The confirm dialog's words for "Sil", which only Kaldırılanlar offers (§4.5). */
export const DELETE_ARCHIVED_CONFIRM_TEXT =
  "Kalıcı olarak silinir; şube fiyatı geçmişi de gider ve panelle kasadaki bağ kopar. Artık satmıyorsanız silmeyin, kaldırılmış bırakın.";
