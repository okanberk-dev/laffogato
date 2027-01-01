/**
 * "Menü daveti": the e-mail that invites a member back to the köşk with four
 * things from today's menu, each with its photo and its price (operator,
 * 1 Oca 2027: _"otomatik müşterilere izin verenlere mail gitsin çağırsın
 * menüden ürünler vs. gösterilsin"_).
 *
 * This file is the pure half: when one is due, which four items it carries
 * and what the template's fields say. `menu-invite.ts` reads and queues.
 * Nothing is written by hand: a name, a price and a photo are the live
 * menu's, read on the day the mail leaves.
 */

import type { MenuCategory, MenuItem } from "@/components/laffogato/data";
import { nameLang } from "@/components/laffogato/name-lang";
import { findAlcoholTerm } from "@/lib/menu/alcohol-core";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import { MENU_CATEGORY_ROUTES } from "@/lib/seo/pages";

// ── Settings ─────────────────────────────────────────────────────────────

/** How many weeks between two invitations. */
export const MENU_INVITE_WEEKS = [1, 2, 4] as const;
export type MenuInviteWeeks = (typeof MENU_INVITE_WEEKS)[number];

export const MENU_INVITE_WEEKS_LABELS: Record<MenuInviteWeeks, string> = {
  1: "Her hafta",
  2: "İki haftada bir",
  4: "Dört haftada bir",
};

/** `settings."menuInvite"`. */
export interface MenuInviteSettings {
  enabled: boolean;
  everyWeeks: MenuInviteWeeks;
}

export const MENU_INVITE_DEFAULT: MenuInviteSettings = {
  enabled: true,
  everyWeeks: 2,
};

/** The stored jsonb as the code may trust it; a missing key is the default. */
export function normalizeMenuInvite(raw: unknown): MenuInviteSettings {
  const value =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const weeks = MENU_INVITE_WEEKS.find((w) => w === value.everyWeeks);
  return {
    enabled:
      typeof value.enabled === "boolean"
        ? value.enabled
        : MENU_INVITE_DEFAULT.enabled,
    everyWeeks: weeks ?? MENU_INVITE_DEFAULT.everyWeeks,
  };
}

// ── Calendar ─────────────────────────────────────────────────────────────

/** The first invitation: a Thursday. Every later one is counted from it. */
export const MENU_INVITE_FIRST_DAY = "2027-01-14";
/**
 * Days after its own day an invitation may still leave. The İYS check is
 * done by hand, so a Thursday on which it was stale gets until Sunday; after
 * that the turn is skipped, and the next one is a whole interval away.
 */
export const MENU_INVITE_GRACE_DAYS = 3;

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const dayText = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export interface MenuInviteTurn {
  /** The turn's own day, "2027-01-14": it names the campaign. */
  day: string;
  /** 0 for the first one; moves the product choice along. */
  index: number;
}

/** The turn that may leave on `today` ("YYYY-MM-DD", Istanbul), or null. */
export function menuInviteTurn(
  today: string,
  everyWeeks: MenuInviteWeeks,
): MenuInviteTurn | null {
  const first = dayNumber(MENU_INVITE_FIRST_DAY);
  const since = dayNumber(today) - first;
  if (!Number.isFinite(since) || since < 0) return null;
  const period = everyWeeks * 7;
  const index = Math.floor(since / period);
  return since % period <= MENU_INVITE_GRACE_DAYS
    ? { day: dayText(first + index * period), index }
    : null;
}

/** The first turn whose day is `today` or later. */
export function nextMenuInviteTurn(
  today: string,
  everyWeeks: MenuInviteWeeks,
): MenuInviteTurn {
  const first = dayNumber(MENU_INVITE_FIRST_DAY);
  const period = everyWeeks * 7;
  const index = Math.max(0, Math.ceil((dayNumber(today) - first) / period));
  return { day: dayText(first + index * period), index };
}

/** Days before a turn from which the dashboard asks for the İYS check. */
export const MENU_INVITE_NOTICE_DAYS = 2;

/** Whether a turn leaves in the next days, or is open right now. */
export function menuInviteIsNear(day: string, today: string): boolean {
  return dayNumber(day) - dayNumber(today) <= MENU_INVITE_NOTICE_DAYS;
}

/** When the turn's cron runs: 15:00 in Tuzla (vercel.json, 12:00 UTC). */
export const menuInviteInstant = (day: string) =>
  new Date(`${day}T15:00:00+03:00`);

/** One campaign per turn: the id is the turn, so a second insert fails. */
export const menuInviteCampaignId = (day: string) => `cmail-menu-${day}`;

/**
 * What the panel calls "Sıradaki": the open turn while it has not gone, else
 * the one after it. `goneIds`: the invitations already queued or sent.
 */
export function upcomingMenuInviteTurn(
  today: string,
  everyWeeks: MenuInviteWeeks,
  goneIds: readonly string[],
): MenuInviteTurn {
  const open = menuInviteTurn(today, everyWeeks);
  if (open && !goneIds.includes(menuInviteCampaignId(open.day))) return open;
  return nextMenuInviteTurn(dayText(dayNumber(today) + 1), everyWeeks);
}

// ── The four items ───────────────────────────────────────────────────────

export interface MenuInviteItem {
  name: string;
  desc: string;
  price: string;
  priceL?: string;
  image: string;
  /** `/menu/<slug>` of its category. */
  path: string;
}

/** Nobody is invited out for a glass of water. */
const PLAIN = /^(su|soda|tea|çay|espresso)$/i;

/**
 * A hot cup, a dessert, a cold one, then something to eat. The menu's own
 * category keys, which are not always the page's slug ("dessert" is
 * /menu/tatlilar).
 */
export const MENU_INVITE_PLACES: readonly (readonly string[])[] = [
  ["matcha", "espresso", "hot"],
  ["dessert"],
  ["ice-coffee", "frappe", "smoothie", "frozen", "cold"],
  ["snack"],
];

const printable = (it: MenuItem) =>
  Boolean(it.image) &&
  /\d/.test(it.price) &&
  it.name.trim().length <= 60 &&
  !PLAIN.test(it.name.trim()) &&
  // The menu takes no such name (docs/PANEL-MENU.md); an older row is still
  // not put in an advertisement.
  findAlcoholTerm([it.name, it.desc]) === null;

/** The categories' items taken in turns: a, b, c, a, b, c ... */
function interleave(lists: readonly MenuInviteItem[][]): MenuInviteItem[] {
  const out: MenuInviteItem[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) if (list[i]) out.push(list[i]);
  }
  return out;
}

/**
 * Four different items for turn `index`, or null when the menu does not have
 * four with a photo and a price. Each turn moves every place one item along,
 * so a member sees the whole menu before seeing a thing twice.
 */
export function pickMenuInviteItems(
  menu: Record<string, MenuCategory>,
  index: number,
): MenuInviteItem[] | null {
  const shelf = (route: (typeof MENU_CATEGORY_ROUTES)[number]) =>
    (menu[route.menuKey]?.items ?? []).filter(printable).map((it) => ({
      name: it.name.trim(),
      desc: it.desc,
      price: it.price,
      ...(it.priceL && /\d/.test(it.priceL) ? { priceL: it.priceL } : {}),
      image: it.image!,
      path: `/menu/${route.slug}`,
    }));
  const byKey = new Map(
    MENU_CATEGORY_ROUTES.map((r) => [r.menuKey as string, shelf(r)]),
  );
  const everything = interleave(
    [...new Set(MENU_INVITE_PLACES.flat())].map((key) => byKey.get(key) ?? []),
  );

  const picked: MenuInviteItem[] = [];
  const free = (list: readonly MenuInviteItem[]) =>
    list.filter((it) => !picked.some((p) => p.name === it.name));
  for (const keys of MENU_INVITE_PLACES) {
    const own = free(interleave(keys.map((key) => byKey.get(key) ?? [])));
    const list = own.length > 0 ? own : free(everything);
    if (list.length === 0) return null;
    picked.push(list[index % list.length]);
  }
  return picked;
}

// ── The fields ───────────────────────────────────────────────────────────

/** At most `max` characters, cut at a word. */
export function shortText(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.·-]+$/, "")}…`;
}

/** "Donostia (L'Af Special)" is "Donostia" in a subject line. */
const shortName = (it: MenuInviteItem) =>
  it.name.replace(/\s*\([^)]*\)\s*$/, "") || it.name;

/**
 * The photo's address for a mail client. The menu's bundled photos are WebP,
 * which classic Outlook does not draw: those go through the site's image
 * route, which answers JPEG to a reader that does not ask for WebP. An
 * uploaded photo is already a JPEG and keeps its own address (the image
 * route refuses one with a query).
 */
function mailPhoto(image: string, origin: string): string {
  const url = new URL(image, origin);
  return url.origin === origin && url.pathname.endsWith(".webp") && !url.search
    ? `${origin}/_next/image?url=${encodeURIComponent(url.pathname)}&w=640&q=75`
    : url.href;
}

const priceText = (it: MenuInviteItem) =>
  it.priceL ? `M ${it.price} · L ${it.priceL}` : it.price;

/**
 * The `menu-davet` template's fields. `origin` is the address a mail client
 * can reach (always the live domain, README "Görseller"); `today` the day
 * the prices were read.
 */
export function menuInviteFields(
  items: readonly MenuInviteItem[],
  { origin, today }: { origin: string; today: string },
): Record<string, string> {
  const [cup, sweet, cold, bite] = items;
  const title = `${shortName(cup)} ve ${shortName(sweet)} sizi bekliyor`;
  const fields: Record<string, string> = {
    KAMPANYA_EYEBROW: "MENÜDEN",
    KAMPANYA_BASLIK:
      title.length <= 80 ? title : "Menüden dört lezzet sizi bekliyor",
    KAMPANYA_ALT: shortText(
      `Yanında ${shortName(cold)} ve ${shortName(bite)}: bu hafta menüden dört öneri.`,
      140,
    ),
    KAMPANYA_METIN:
      "bu hafta menümüzden dört lezzet seçtik. Yolunuz Tuzla'ya düşerse köşke uğrayın.",
    KAMPANYA_BUTON: "Menünün tamamı",
    KAMPANYA_URL: `${origin}/menu`,
    KAMPANYA_DIPNOT: `Fiyatlar ${guideDayLabel(today)} tarihinde Tuzla köşkü menüsünden alındı, KDV dahildir ve değişebilir. Görseller temsilidir.`,
  };
  items.forEach((it, i) => {
    const n = i + 1;
    fields[`URUN_${n}_AD`] = it.name;
    // A menu item need not have a description; the template's line is fixed.
    fields[`URUN_${n}_NOT`] =
      shortText(it.desc, 90) || "Ayrıntısı menü sayfamızda.";
    fields[`URUN_${n}_FIYAT`] = priceText(it);
    fields[`URUN_${n}_GORSEL_URL`] = mailPhoto(it.image, origin);
    // The template sets the names in capitals: an English one must not get
    // the Turkish dotted İ (name-lang.ts).
    fields[`URUN_${n}_DIL`] = nameLang(it.name);
    fields[`URUN_${n}_URL`] = `${origin}${it.path}`;
  });
  return fields;
}
