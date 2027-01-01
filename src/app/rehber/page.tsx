import Image from "next/image";
import type { Metadata } from "next";

import { PageHero } from "@/components/laffogato/page-hero";
import Link from "@/components/link";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import { guideHubLd } from "@/lib/seo/guide-structured-data";
import {
  guidePublishedDay,
  newestGuides,
  publishedGuides,
  type Guide,
  type GuideTopic,
} from "@/lib/seo/guides";
import { SITE } from "@/lib/seo/site";
import { JsonLd } from "@/lib/seo/json-ld";

const TITLE = "Kahve Rehberi: Tarifler ve Demleme Yöntemleri";
const DESCRIPTION =
  "Kahve demleme yöntemleri, kahve çeşitlerinin farkları, tatlı ve sıcak içecek tarifleri, Tuzla rehberi: köşkün barından adım adım, ölçülü Türkçe yazılar.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/rehber",
    types: { "application/rss+xml": "/rehber/feed.xml" },
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "/rehber",
    type: "website",
    siteName: SITE.name,
    locale: SITE.locale,
    // No `images`: /rehber draws its own card (opengraph-image.tsx).
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

const SHELVES: { topic: GuideTopic; id: string; title: string }[] = [
  { topic: "kahve", id: "kahve", title: "Kahve ve içecekler" },
  { topic: "tarif", id: "tarifler", title: "Tarifler" },
  { topic: "tuzla", id: "tuzla", title: "Tuzla" },
];

/** How many of the newest posts open the page. */
const NEWEST = 3;

function GuideCard({ guide }: { guide: Guide }) {
  return (
    <Link href={`/rehber/${guide.slug}`} className="guide-hub-card">
      <span className="t-display guide-hub-name">{guide.title}</span>
      {guide.image ? (
        <span className="media ratio-6-5">
          <Image
            src={guide.image.src}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 360px"
          />
        </span>
      ) : (
        <span />
      )}
      <span className="t-small">{guide.excerpt}</span>
      <span className="t-label">
        {guideDayLabel(guidePublishedDay(guide))} · {guide.readingMinutes} dk
        okuma
      </span>
    </Link>
  );
}

/**
 * Drawn per request (the segment's layout is dynamic), so a guide waiting
 * for its day (guides.ts `publishedAt`) joins this page at that day's
 * midnight in Istanbul, with no deploy and no job.
 */
export default function GuideHubPage() {
  const now = new Date();
  const guides = publishedGuides(now);
  // The opening row is photographs: a guide without one waits on its shelf.
  const newest = newestGuides(now)
    .filter((g) => g.image)
    .slice(0, NEWEST);
  const rest = guides.filter((g) => !newest.includes(g));

  return (
    <div className="guide-page guide-page-hub">
      <JsonLd data={guideHubLd(guides)} />

      {/* The opener spans the page; the breadcrumb and the cards under it
          share the site's content width. */}
      <PageHero
        image={{ src: "/rehber/espresso-cesitleri.webp" }}
        title="Rehber"
        lede="Bir affogato neden hemen içilir, matcha neden kaynar suyla acılaşır, tiramisu kaç saat dinlenir, cold brew neden saatlerce demlenir: hepsi tek tek, uygulanabilir biçimde."
      />

      <div className="wrap guide-hub">
        <nav className="guide-breadcrumb" aria-label="breadcrumb">
          <Link href="/">Ana Sayfa</Link>
          <span aria-hidden>/</span>
          <span>Rehber</span>
        </nav>

        <section aria-labelledby="rehber-yeni">
          <h2 id="rehber-yeni" className="t-display guide-hub-title">
            Son yazılar
          </h2>
          <ul className="guide-hub-grid" role="list">
            {newest.map((g) => (
              <li key={g.slug}>
                <GuideCard guide={g} />
              </li>
            ))}
          </ul>
        </section>

        {SHELVES.map((shelf) => {
          const items = rest.filter((g) => g.topic === shelf.topic);
          if (items.length === 0) return null;
          return (
            <section key={shelf.id} aria-labelledby={`rehber-${shelf.id}`}>
              <h2
                id={`rehber-${shelf.id}`}
                className="t-display guide-hub-title"
              >
                {shelf.title}
              </h2>
              <ul className="guide-hub-grid" role="list">
                {items.map((g) => (
                  <li key={g.slug}>
                    <GuideCard guide={g} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
