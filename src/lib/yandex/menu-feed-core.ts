import { MENU_ALLERGENS } from "@/lib/menu/allergens";
import type {
  MobileMenuCategory,
  MobileMenuItem,
} from "@/lib/mobile/menu-mapper";

/**
 * The café menu as a Yandex YML feed (30 Ara 2026, docs/YANDEX-MENU.md).
 *
 * Yandex Business lists a branch's products on Yandex Maps. Its source is
 * either a file someone uploads by hand or a feed address Yandex downloads
 * on its own; the hand-made file went stale with every price change. This
 * builds the feed from the menu the app reads, so a price changed in the
 * panel reaches Yandex without anyone uploading anything.
 *
 * Pure (no `server-only`, no database): the route and the tests share it.
 */

export interface YandexFeedInput {
  categories: readonly MobileMenuCategory[];
  /** The place's name on the map: "L'Affogato", "L'Affogato Marina". */
  shopName: string;
  /** The registered company behind it. */
  company: string;
  siteUrl: string;
  now: Date;
}

export interface YandexFeed {
  xml: string;
  /** Products in the feed. The route refuses to serve a feed with none. */
  offers: number;
}

/** Not products of their own: syrup, extra shot, alternative milk. */
const LEFT_OUT_CATEGORIES: ReadonlySet<string> = new Set(["extras"]);

/**
 * Pictures that show another maker's product in our packaging (the Koska
 * bar in an L'Af wrapper). Named by file, not by item: once the panel holds
 * another photo for the item, that one is sent.
 */
const LEFT_OUT_PICTURES: ReadonlySet<string> = new Set([
  "/menu/studio/hazelnuts.webp",
]);

/** The signature items' line for visitors who do not read Turkish. */
const ENGLISH_LINES: Readonly<Record<string, string>> = {
  "mnu-0002": "Cold milk and matcha over a layer of fresh strawberry.",
  "mnu-0003": "Iced matcha latte with ice cream and matcha powder.",
  "mnu-0004": "Hot espresso over ice cream.",
  "mnu-0057": "A slice of our house San Sebastian cheesecake.",
  "mnu-0071": "A warm cookie topped with a scoop of ice cream.",
  "mnu-0096": "Hot espresso over pistachio ice cream. Contains tree nuts.",
};

/** The menu photos are illustrations; the site says so under its own menu. */
const PICTURE_NOTE = "Görsel temsilidir.";

/** Text for an XML element; characters XML 1.0 cannot carry are dropped. */
function xmlText(value: string): string {
  return value
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Kuruş as the feed's lira: 25000 is "250", 12550 is "125.50". */
function lira(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

/** "2026-12-30 11:20" at the café (Europe/Istanbul is UTC+3 all year). */
function feedDate(now: Date): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}

function pictureOf(item: MobileMenuItem, siteUrl: string): string | null {
  if (!item.image) return null;
  const path = item.image.startsWith(siteUrl)
    ? item.image.slice(siteUrl.length)
    : item.image;
  return LEFT_OUT_PICTURES.has(path) ? null : item.image;
}

function sentence(text: string): string {
  const t = text.trim();
  return t === "" || /[.!?]$/.test(t) ? t : `${t}.`;
}

function descriptionOf(item: MobileMenuItem, hasPicture: boolean): string {
  const parts = [sentence(item.description)];
  if (
    item.priceLargeMinor !== null &&
    item.priceLargeMinor !== item.priceMinor
  ) {
    parts.push(
      `Fiyat M boy içindir, L boy ${lira(item.priceLargeMinor).replace(".", ",")} TL.`,
    );
  }
  // Only what the panel holds: an item with nothing entered says nothing.
  const allergens = MENU_ALLERGENS.filter((a) =>
    item.allergens?.includes(a.key),
  );
  if (allergens.length > 0) {
    parts.push(`Alerjen: ${allergens.map((a) => a.label).join(", ")}.`);
  }
  if (hasPicture) parts.push(PICTURE_NOTE);
  const english = ENGLISH_LINES[item.id];
  if (english) parts.push(`/ ${english}`);
  return parts.filter((p) => p !== "").join(" ");
}

export function buildYandexFeed(input: YandexFeedInput): YandexFeed {
  const categories: string[] = [];
  const offers: string[] = [];
  for (const category of input.categories) {
    if (LEFT_OUT_CATEGORIES.has(category.key)) continue;
    const items = category.items.filter((it) => it.priceMinor > 0);
    if (items.length === 0) continue;
    const categoryId = categories.length + 1;
    categories.push(
      `<category id="${categoryId}">${xmlText(category.title)}</category>`,
    );
    for (const item of items) {
      const picture = pictureOf(item, input.siteUrl);
      const description = xmlText(descriptionOf(item, picture !== null));
      offers.push(
        [
          `<offer id="${xmlText(item.id)}" available="true">`,
          `<name>${xmlText(item.name)}</name>`,
          `<price>${lira(item.priceMinor)}</price>`,
          "<currencyId>TRY</currencyId>",
          `<categoryId>${categoryId}</categoryId>`,
          ...(picture ? [`<picture>${xmlText(picture)}</picture>`] : []),
          `<description>${description}</description>`,
          `<shortDescription>${description}</shortDescription>`,
          "</offer>",
        ].join(""),
      );
    }
  }
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<yml_catalog date="${feedDate(input.now)}">`,
    "<shop>",
    `<name>${xmlText(input.shopName)}</name>`,
    `<company>${xmlText(input.company)}</company>`,
    `<url>${xmlText(input.siteUrl)}</url>`,
    '<currencies><currency id="TRY" rate="1"/></currencies>',
    `<categories>${categories.join("")}</categories>`,
    "<offers>",
    ...offers,
    "</offers>",
    "</shop>",
    "</yml_catalog>",
    "",
  ].join("\n");
  return { xml, offers: offers.length };
}
