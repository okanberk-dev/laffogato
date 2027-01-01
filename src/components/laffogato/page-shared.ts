import type { SiteImages } from "@/lib/admin/site-images-core";
/**
 * What the five SPA pages share. Each page lives in its own file
 * (home-page.tsx, menu-page.tsx, shop-page.tsx, story-page.tsx,
 * visit-page.tsx) so app.tsx can load only the one a route shows; this module
 * holds the props contract they are all rendered with and the one constant
 * two of them use.
 */

import type { MenuCategory, PRESS as SEED_PRESS, Product, STORY } from "./data";
import type { KaraokeFacts } from "./karaoke-today";
import type { Route } from "./route-paths";
import type { ShopHeroSlide } from "./shop-hero-slider";
import type { CartItem } from "./ui";

/** Menu item tags are stored as English keys; the site speaks Turkish. Only
    the two the prototype shows as badges are labelled - anything else is not
    worth a badge. */
export const MENU_TAG_LABELS: Record<string, string> = {
  signature: "İmza",
  new: "Yeni",
};

/** Minutes a pickup takes when the page has no settings (the column default). */
export const DEFAULT_PICKUP_MINUTES = 15;

/** A guide as the home page's row shows it (src/lib/seo/app-props.ts). */
export interface GuideRow {
  slug: string;
  title: string;
  excerpt: string;
  image: { src: string; alt: string };
}

/** The props LaffogatoApp (app.tsx) renders every page with. */
export interface PageProps {
  navigate: (r: Route) => void;
  /** Operator settings from /admin/ayarlar (contact, courier fee, the home
      page's pickup time and stamp count). */
  settings?: {
    phone?: string;
    email?: string;
    address?: string;
    courierFeeMinor?: number;
    /** Mobil → Ayarlar → Kurye (`mobileApp.ordering.deliveryEnabled`).
        `false` drops every courier line; absent reads as offered. */
    courierEnabled?: boolean;
    /** Mobil → Ayarlar → Masaya sipariş
        (`mobileApp.ordering.tableEnabled`). `false` drops the table-order
        band, phone and lines; absent reads as offered. */
    tableOrderEnabled?: boolean;
    pickupReadyMinutes?: number;
    stampTarget?: number;
    /** The day under the menu: "YYYY-MM-DD", or "" (not entered). */
    menuPricesEffectiveDate?: string;
  };
  addToCart: (item: CartItem) => void;
  openProduct: (p: Product | null) => void;
  /** Live products fed from the admin store; falls back to design seed. */
  products?: Product[];
  /** Live cafe menu fed from the admin store; falls back to design seed. */
  menu?: Record<string, MenuCategory>;
  /** Admin-managed shop hero slides (PageShop kullanır). */
  shopHeroSlides?: ShopHeroSlide[];
  /** Admin-managed editorial content; undefined ise data.ts seed'ine düşer. */
  press?: typeof SEED_PRESS;
  storyTimeline?: typeof STORY.heritage;
  /** The site's photographs from Görseller (/admin/gorseller); absent: the bundled ones. */
  images?: SiteImages;
  /** Admin-managed editable copy (key → value); undefined ise inline fallback. */
  content?: Record<string, string>;
  /** Visit page contact block from admin settings; undefined ise LOCATION seed. */
  visit?: {
    addressLines: string[];
    phone: string;
    email: string;
    /** Opening hours for the current day (server-computed). */
    todayHours?: string;
    hours: [string, string][];
    /**
     * Another branch's hours when the köşk's panel wrote its week (4 Ara
     * 2026), by branch id: the card's line and its "Şu an açık / kapalı"
     * rows. A branch absent here shows its line from seo/branches.ts.
     */
    branchHours?: Record<
      string,
      { hoursLabel: string; hours: [string, string][] }
    >;
  };
  /**
   * The karaoke room as the panel sets it, for the home page's band and
   * hero slide. Only `/` passes it (src/app/page.tsx).
   */
  karaoke?: KaraokeFacts;
  /**
   * Menu item name → the slug of its guide (src/lib/seo/guide-links.ts),
   * published ones only. Worked out on the server: the page is client code
   * and must not carry a guide that is still waiting for its day.
   */
  guideLinks?: Record<string, string>;
  /** The newest published guides. Only `/` passes them (src/app/page.tsx). */
  guides?: GuideRow[];
  /**
   * Ayarlar → "Ücretsiz kargo eşiği" in major units (₺), as the cart's
   * progress bar gets it; 0 or absent = free shipping is off and the shop
   * prints no threshold.
   */
  freeShippingThreshold?: number;
}
