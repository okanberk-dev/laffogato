import type { MetadataRoute } from "next";

import { LEGAL_DOCS } from "@/lib/legal/documents";
import {
  guidePublishedDay,
  newestGuides,
  publishedGuides,
} from "@/lib/seo/guides";
import { allSeoRoutes, SHOP_CATEGORY_ROUTES } from "@/lib/seo/pages";
import { IS_PRODUCTION_DEPLOY, SITE } from "@/lib/seo/site";
import {
  getSiteSettings,
  listSitemapProducts,
  listSiteShopProducts,
} from "@/lib/seo/site-data";
import { isDegradedRequest } from "@/lib/db/health";

// Dynamic: the product list is read at request time, through the site's
// cache (src/lib/seo/site-data.ts). The build does not connect to the DB, so
// the read is guarded - an empty result simply omits product URLs rather than
// failing the build.
export const dynamic = "force-dynamic";

// Stable content-revision stamp for static/section routes - bump on major
// content updates. A request-time `new Date()` would report every URL as
// "just modified" on each crawl, noise that search engines learn to distrust.
// Product detail pages still use their real per-row updatedAt below.
const CONTENT_REVISION = new Date("2026-12-29T00:00:00.000Z");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // A closed site publishes no sitemap. Both switches matter: the admin's
  // "open to search engines" setting, and the preview-deployment guard that
  // keeps a Vercel preview from competing with the live domain.
  if (!IS_PRODUCTION_DEPLOY) return [];
  const settings = await getSiteSettings();
  if (!settings.seoIndexable) return [];

  const now = CONTENT_REVISION;

  // A shelf with no product is out of the index (src/app/magaza/[kategori]
  // emptyShelfRobots), so it is not listed either. During an outage every
  // shelf reads empty: then all of them stay.
  const shelves = new Set((await listSiteShopProducts()).map((p) => p.cat));
  const emptyShelves = new Set(
    isDegradedRequest()
      ? []
      : SHOP_CATEGORY_ROUTES.filter((c) => !shelves.has(c.productCat)).map(
          (c) => `/magaza/${c.slug}`,
        ),
  );

  const routes = allSeoRoutes().filter((r) => !emptyShelves.has(r.url));
  const main = routes.map((r) => ({
    url: `${SITE.url}${r.url}`,
    lastModified: now,
    changeFrequency: r.changefreq,
    priority: r.priority,
  }));

  // Active product detail pages (/magaza/urun/<slug>).
  let products: MetadataRoute.Sitemap = [];
  try {
    const all = await listSitemapProducts();
    products = all.map((p) => {
      // Site-relative uploads and public/ photos count too - made absolute,
      // as the image sitemap requires; they used to be dropped. Only those
      // two kinds reach here (listSitemapProducts).
      const imgs = p.images.map((u) =>
        u.startsWith("/") ? `${SITE.url}${u}` : u,
      );
      return {
        url: `${SITE.url}/magaza/urun/${p.slug}`,
        lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
        changeFrequency: "weekly" as const,
        priority: 0.8,
        ...(imgs.length ? { images: imgs } : {}),
      };
    });
  } catch {
    // No DB at build / connection issue - ship the sitemap without products.
  }

  // Guides - the editorial hub. Higher priority than the legal pages because
  // these are the pages built to earn search traffic.
  // A guide waiting for its day (guides.ts) is not listed before it, and the
  // hub is as new as the last guide that joined it.
  const at = new Date();
  const lastGuide = new Date(guidePublishedDay(newestGuides(at)[0]));
  const guideHub = {
    url: `${SITE.url}/rehber`,
    lastModified: lastGuide > now ? lastGuide : now,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  };
  // Each guide's photograph rides along as an image sitemap entry, so the
  // dish can surface in Google Images and in the recipe results.
  const guides = publishedGuides(at).map((g) => ({
    url: `${SITE.url}/rehber/${g.slug}`,
    lastModified: new Date(g.updatedAt),
    changeFrequency: "monthly" as const,
    priority: 0.75,
    ...(g.image ? { images: [`${SITE.url}${g.image.src}`] } : {}),
  }));

  const legalIndex = {
    url: `${SITE.url}/hukuk`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.4,
  };
  const legal = LEGAL_DOCS.map((d) => ({
    url: `${SITE.url}/hukuk/${d.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.5,
  }));

  return [...main, ...products, guideHub, ...guides, legalIndex, ...legal];
}
