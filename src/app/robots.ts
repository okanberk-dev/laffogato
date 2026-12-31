import type { MetadataRoute } from "next";

import { getSiteSettings } from "@/lib/seo/site-data";
import { IS_PRODUCTION_DEPLOY, SITE } from "@/lib/seo/site";

// Dynamic: the admin's "open to search engines" switch is read at request
// time. It used to be force-static and never read the setting at all, so
// turning the site off in Ayarlar changed nothing.
export const dynamic = "force-dynamic";

/** Paths no crawler should follow, on any user-agent. */
const PRIVATE_PATHS = [
  "/admin",
  "/admin/",
  "/api/",
  "/uye",
  "/uye/",
  "/odeme",
  // The barista panel (19 Ara 2026): a sign-in page for staff.
  "/barista",
];

/**
 * The karaoke calendar's day and hour links. Every day adds a new
 * `/karaoke?tarih=…` (and one per `&saat=…`), all canonical to /karaoke, so
 * the set never ends: in Dec 2026 Search Console listed 110 of them as
 * "alternate page with proper canonical tag" while 30 real pages from the
 * sitemap (/magaza among them) still waited for their first crawl. /karaoke
 * itself stays open.
 */
const CALENDAR_PATHS = ["/karaoke?tarih="];

/**
 * Crawlers named individually so their access is explicit - search engines
 * and the AI crawlers `llms.txt` is written for.
 *
 * Each still carries the private-path disallow list. A named group REPLACES
 * the `*` group for that agent rather than adding to it, so listing a bot with
 * a bare `allow: "/"` handed it /admin, /api, /odeme and /uye.
 */
const NAMED_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "GoogleOther",
  "Applebot",
  "Applebot-Extended",
  "Bingbot",
  "DuckDuckBot",
  "YandexBot",
  "Amazonbot",
  "Meta-ExternalAgent",
  "Bytespider",
];

/**
 * Link unfurlers fetch the one address somebody shared; they do not walk the
 * calendar. A shared `/karaoke?tarih=…` keeps its preview card.
 */
const LINK_UNFURLERS = ["FacebookExternalHit", "Twitterbot", "LinkedInBot"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Preview / development deployments: tell every crawler to stay away so
  // they don't compete with the production domain in search results.
  if (!IS_PRODUCTION_DEPLOY) {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
      sitemap: `${SITE.url}/sitemap.xml`,
    };
  }

  // A database outage must not silently open a site the owner closed, nor
  // close one they left open. `getSiteSettings` degrades to the defaults,
  // where `seoIndexable` is true - the same answer as an untouched install.
  const settings = await getSiteSettings();
  if (!settings.seoIndexable) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  return {
    rules: [
      ...["*", ...NAMED_CRAWLERS].map((userAgent) => ({
        userAgent,
        allow: ["/"],
        disallow: [...PRIVATE_PATHS, ...CALENDAR_PATHS],
      })),
      ...LINK_UNFURLERS.map((userAgent) => ({
        userAgent,
        allow: ["/"],
        disallow: PRIVATE_PATHS,
      })),
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
