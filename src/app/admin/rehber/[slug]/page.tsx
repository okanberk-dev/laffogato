import { notFound } from "next/navigation";

import { PageHeader } from "@/components/admin/forms";
import { PageShell } from "@/components/admin/ui";
import { GuideArticle } from "@/components/laffogato/guide-article";
import { requireRole } from "@/lib/admin/auth";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import { guideWithHours } from "@/lib/seo/guide-hours";
import {
  findGuide,
  guidePublishedDay,
  isGuidePublished,
  relatedGuides,
} from "@/lib/seo/guides";
import { siteHoursLines } from "@/lib/seo/hours-text";
import { getSiteSettings } from "@/lib/seo/site-data";

export const metadata = { title: "Admin · Rehber önizlemesi" };
export const dynamic = "force-dynamic";

/**
 * A guide as it will stand on the site, before its day: the same body as
 * /rehber/<slug> (guide-article.tsx), inside the panel because the panel's
 * session cookie is only sent under /admin. `data-site-preview` gives it the
 * site's own type and buttons back (globals.css).
 */
export default async function AdminGuidePreviewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireRole("content");
  const { slug } = await params;
  const found = findGuide(slug);
  if (!found) notFound();
  const now = new Date();
  const day = guideDayLabel(guidePublishedDay(found), { weekday: true });
  const guide = guideWithHours(found, siteHoursLines(await getSiteSettings()));
  return (
    <PageShell>
      <PageHeader
        title={guide.title}
        description={
          isGuidePublished(guide, now)
            ? `Yayında: ${day}.`
            : `Önizleme. ${day} günü kendiliğinden yayına girer; o güne kadar sitede görünmez.`
        }
      />
      <div
        data-site-preview=""
        className="overflow-hidden rounded-xl border border-[var(--admin-border)] bg-white"
      >
        <GuideArticle
          guide={guide}
          related={relatedGuides(guide, now)}
          titleAs="h2"
        />
      </div>
    </PageShell>
  );
}
