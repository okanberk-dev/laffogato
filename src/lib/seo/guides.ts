/**
 * Rehber - the site's editorial content hub.
 *
 * Why it exists: the brand's own terms are among the largest low-difficulty
 * queries in the Turkish market, and the site had nothing to answer them with.
 * Search volumes below are Semrush, Türkiye database, and drive what each page
 * is written to cover - they are recorded here so a later edit can see what the
 * page was aiming at rather than guessing.
 *
 *   affogato-nedir            ~27.000/ay  (affogato 18.1k · "dondurmalı kahve" 2.4k)
 *   matcha-nedir              ~53.000/ay  (matcha nedir 27.1k · matcha latte 12.1k)
 *   espresso-cesitleri        ~78.000/ay  (flat white 27.1k · türk kahvesi 27.1k · cortado 22.2k)
 *   san-sebastian-cheesecake  ~18.000/ay
 *   yenilebilir-kahve-fincani    ~600/ay  (yenilebilir bardak 320 · fincan 210; imza ürün)
 *   tiramisu-tarifi          ~200.000/ay (tiramisu 135k · tiramisu tarifi 74k)
 *   cold-brew-nedir           ~28.000/ay  (cold brew 18.1k · nedir 3.6k · tarifi 2.4k)
 *   frappe-nedir              ~28.000/ay  (frappe 18.1k · nedir 5.4k · nasıl yapılır 1.9k)
 *   spanish-latte-nedir       ~14.000/ay  (spanish latte 6.6k · nedir 5.4k)
 *   chai-tea-latte            ~13.000/ay  (chai tea latte 8.1k · chai latte 1.6k)
 *   magnolia-tarifi           doğrulanmadı (5 Kas 2026; Semrush erişimi yoktu)
 *   brownie-tarifi            doğrulanmadı (5 Kas 2026; Semrush erişimi yoktu)
 *   tuzla-karaoke             doğrulanmadı (22 Kas 2026; Semrush erişimi yoktu)
 *   tuzla-marina-kafe         doğrulanmadı (22 Kas 2026; Semrush erişimi yoktu)
 *   the sixteen of January and February 2027 (`SCHEDULED_GUIDES`)
 *                             doğrulanmadı (1 Oca 2027; Semrush erişimi yoktu,
 *                             talep yalnız Google'ın tamamlama önerilerinden)
 *
 * Content lives in `guide-content.ts` as plain data so it can move to the
 * database later without touching the route.
 *
 * **A guide can wait for its day** (operator, 1 Oca 2027: two posts a week,
 * published by themselves). `publishedAt` is the guide's first day on the
 * site, "YYYY-MM-DD" on the köşk's calendar. Until that day's midnight in
 * Istanbul nothing shows it: not the hub, the sitemap, the home page, another
 * guide's "Devamı" list, llms.txt or the structured data, and its own address
 * is a 404 (a signed-in panel user sees a preview there). Nothing runs to
 * publish it: every one of those pages is drawn per request and asks the
 * clock. So a page that lists guides reads `publishedGuides()`, never
 * `ALL_GUIDES`, and tests/rehber-takvimi holds that.
 */

import { istanbulDayOf } from "@/lib/admin/date-presets";

import {
  GUIDE_CONTENT,
  type GuideImage,
  type GuideSource,
} from "./guide-content";
import { SCHEDULED_GUIDES } from "./guides-scheduled";

export interface GuideSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  ordered?: string[];
  table?: { key: string; value: string }[];
  closing?: string[];
}

export interface GuideRecipe {
  name: string;
  description: string;
  prepMinutes: number;
  cookMinutes?: number;
  yield: string;
  ingredients: string[];
  steps: string[];
  category: string;
  cuisine: string;
}

/** The hub's three shelves. */
export type GuideTopic = "kahve" | "tarif" | "tuzla";

export interface Guide {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  excerpt: string;
  primaryKeyword: string;
  keywords: string[];
  readingMinutes: number;
  /** First day on the site ("YYYY-MM-DD", Istanbul); absent: `updatedAt`. */
  publishedAt?: string;
  updatedAt: string;
  topic: GuideTopic;
  sections: GuideSection[];
  faq: { q: string; a: string }[];
  recipe?: GuideRecipe;
  related: string[];
  sources?: GuideSource["sources"];
  cta?: GuideSource["cta"];
  image?: GuideImage;
}

export type { GuideImage, GuideSource };

/**
 * Hub order: the house's own two first (the affogato and the edible cup it
 * is served in), then by how much each can win in search.
 */
const ORDER = [
  "affogato-nedir",
  "yenilebilir-kahve-fincani",
  "tiramisu-tarifi",
  "espresso-cesitleri",
  "matcha-nedir",
  "cold-brew-nedir",
  "frappe-nedir",
  "san-sebastian-cheesecake",
  "spanish-latte-nedir",
  "chai-tea-latte",
  "magnolia-tarifi",
  "brownie-tarifi",
  // The köşk's own places: Tuzla's karaoke room and the Marina branch
  // (operator, 22 Kas 2026).
  "tuzla-karaoke",
  "tuzla-marina-kafe",
  // January and February 2027, in the order they go out.
  ...SCHEDULED_GUIDES.map((g) => g.slug),
];

function rank(slug: string): number {
  const i = ORDER.indexOf(slug);
  return i === -1 ? ORDER.length : i;
}

const TOPICS: Record<string, GuideTopic> = {
  "affogato-nedir": "kahve",
  "yenilebilir-kahve-fincani": "kahve",
  "espresso-cesitleri": "kahve",
  "matcha-nedir": "kahve",
  "cold-brew-nedir": "kahve",
  "frappe-nedir": "kahve",
  "spanish-latte-nedir": "kahve",
  "chai-tea-latte": "kahve",
  "moka-pot-nasil-kullanilir": "kahve",
  "kahvede-kafein-miktari": "kahve",
  "turk-kahvesi-nasil-yapilir": "kahve",
  "mocha-nedir": "kahve",
  "filtre-kahve-nasil-yapilir": "kahve",
  "americano-nedir": "kahve",
  "arabica-robusta-farki": "kahve",
  "sut-kopugu-nasil-yapilir": "kahve",
  "kahve-cekirdegi-nasil-saklanir": "kahve",
  "tuzla-karaoke": "tuzla",
  "tuzla-marina-kafe": "tuzla",
  "tuzla-sevgililer-gunu": "tuzla",
  "tuzla-gezilecek-yerler": "tuzla",
};

/**
 * Every guide the code carries, the ones still waiting for their day too.
 * For build-time lists (the link cards) and the panel's calendar only: a
 * page reads `publishedGuides()`.
 */
export const ALL_GUIDES: Guide[] = [...GUIDE_CONTENT]
  .map((g): Guide => ({ ...g, topic: TOPICS[g.slug] ?? "tarif" }))
  .sort((a, b) => rank(a.slug) - rank(b.slug));

/** The guide's first day on the site, "YYYY-MM-DD". */
export function guidePublishedDay(guide: Guide): string {
  return guide.publishedAt ?? guide.updatedAt;
}

/** Whether the guide's day has come, on the köşk's calendar. */
export function isGuidePublished(guide: Guide, now: Date): boolean {
  return guidePublishedDay(guide) <= istanbulDayOf(now);
}

/** The guides a visitor can read at `now`, in hub order. */
export function publishedGuides(now: Date): Guide[] {
  return ALL_GUIDES.filter((g) => isGuidePublished(g, now));
}

/** The published guides, newest first (hub order within a day). */
export function newestGuides(now: Date): Guide[] {
  return publishedGuides(now).sort((a, b) =>
    guidePublishedDay(b).localeCompare(guidePublishedDay(a)),
  );
}

/** A guide by its slug, its day come or not: the caller asks which. */
export function findGuide(slug: string): Guide | undefined {
  return ALL_GUIDES.find((g) => g.slug === slug);
}

/** Two rows of the "Devamı" grid. */
const RELATED_SHOWN = 4;

/**
 * Published guides this one points at, in the order it names them. A guide
 * may name more than are shown: the ones still waiting for their day drop
 * out, and the later ones give way as those come in.
 */
export function relatedGuides(guide: Guide, now: Date): Guide[] {
  return guide.related
    .filter((slug) => slug !== guide.slug)
    .map((slug) => findGuide(slug))
    .filter((g): g is Guide => g !== undefined && isGuidePublished(g, now))
    .slice(0, RELATED_SHOWN);
}
