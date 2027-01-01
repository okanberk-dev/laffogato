import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { GuideArticle } from "@/components/laffogato/guide-article";
import { guideGraphLd } from "@/lib/seo/guide-structured-data";
import { guideWithHours } from "@/lib/seo/guide-hours";
import {
  findGuide,
  guidePublishedDay,
  isGuidePublished,
  relatedGuides,
  type Guide,
} from "@/lib/seo/guides";
import { siteHoursLines } from "@/lib/seo/hours-text";
import { SITE, brandedTitle, metaDescription } from "@/lib/seo/site";
import { JsonLd } from "@/lib/seo/json-ld";
import { getSiteSettings } from "@/lib/seo/site-data";

/**
 * The guide at this address, once its day has come. Before that it is a 404
 * like any unknown address; the panel reads it at /admin/rehber/<slug>.
 */
function publishedGuide(slug: string): Guide | undefined {
  const guide = findGuide(slug);
  return guide && isGuidePublished(guide, new Date()) ? guide : undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = publishedGuide(slug);
  if (!guide) return {};
  const url = `/rehber/${slug}`;
  return {
    title: brandedTitle(guide.metaTitle),
    description: metaDescription(guide.metaDescription),
    keywords: guide.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: guide.metaTitle,
      description: guide.metaDescription,
      url,
      type: "article",
      siteName: SITE.name,
      locale: SITE.locale,
      publishedTime: guidePublishedDay(guide),
      modifiedTime: guide.updatedAt,
      // No `images`: the guide's own card (opengraph-image.tsx beside this
      // file) fills og:image, and an `images` key here would hide it.
    },
    twitter: {
      card: "summary_large_image",
      title: guide.metaTitle,
      description: guide.metaDescription,
    },
  };
}

export default async function GuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = publishedGuide(slug);
  if (!found) notFound();
  // A guide that names a branch's hours says the week the köşk's panel keeps
  // (hours-text.ts); the layout already read these settings in this request.
  const guide = guideWithHours(found, siteHoursLines(await getSiteSettings()));

  return (
    <>
      <JsonLd data={guideGraphLd(guide)} />
      <GuideArticle guide={guide} related={relatedGuides(guide, new Date())} />
    </>
  );
}
