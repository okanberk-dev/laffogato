import Image from "next/image";

import { Card, PageHeader } from "@/components/admin/forms";
import { Badge, PageShell } from "@/components/admin/ui";
import Link from "@/components/link";
import { requireRole } from "@/lib/admin/auth";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import {
  ALL_GUIDES,
  guidePublishedDay,
  isGuidePublished,
  type Guide,
} from "@/lib/seo/guides";

export const metadata = { title: "Admin · Rehber" };
export const dynamic = "force-dynamic";

function Row({ guide, waiting }: { guide: Guide; waiting: boolean }) {
  // The site answers 404 before the day, so a waiting post opens in here.
  const href = `${waiting ? "/admin" : ""}/rehber/${guide.slug}`;
  return (
    <li className="flex items-center gap-4 border-t border-[var(--admin-border)] py-3 first:border-t-0 first:pt-0 last:pb-0">
      <span className="relative hidden h-12 w-18 shrink-0 overflow-hidden rounded-md bg-[var(--admin-bg)] sm:block">
        {guide.image ? (
          <Image src={guide.image.src} alt="" fill sizes="72px" />
        ) : null}
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={href}
          target={waiting ? undefined : "_blank"}
          className="text-sm font-medium text-[var(--admin-text)] underline-offset-4 hover:underline"
        >
          {guide.title}
          {waiting ? null : <span className="sr-only"> (yeni sekmede)</span>}
        </Link>
        <p className="mt-0.5 text-xs text-[var(--admin-text-soft)]">
          {guideDayLabel(guidePublishedDay(guide), { weekday: true })}
        </p>
      </div>
      <Badge tone={waiting ? "warning" : "success"} dot>
        {waiting ? "Sırada" : "Yayında"}
      </Badge>
    </li>
  );
}

/**
 * The guides' calendar (1 Oca 2027): what is out, what waits and for which
 * day. Read only: the texts are code (src/lib/seo/guide-content*.ts) and a
 * post publishes itself (guides.ts). A waiting post opens as a preview
 * inside the panel.
 */
export default async function AdminGuidesPage() {
  await requireRole("content");
  const now = new Date();
  const waiting = ALL_GUIDES.filter((g) => !isGuidePublished(g, now)).sort(
    (a, b) => guidePublishedDay(a).localeCompare(guidePublishedDay(b)),
  );
  const out = ALL_GUIDES.filter((g) => isGuidePublished(g, now)).sort((a, b) =>
    guidePublishedDay(b).localeCompare(guidePublishedDay(a)),
  );
  return (
    <PageShell width="form">
      <PageHeader
        title="Rehber"
        description="Sitenin rehber yazıları ve yayın takvimi. Sıradaki yazılar günü gelince kendiliğinden yayına girer."
        help={
          <p>
            Sıradaki bir yazının adına dokununca önizlemesi açılır; yazı günü
            gelene kadar sitede görünmez. Bir yazının metnini, gününü ya da
            fotoğrafını değiştirmek için yazılımcına haber ver.
          </p>
        }
      />
      <div className="grid gap-6">
        {waiting.length > 0 ? (
          <Card>
            <h2 className="mb-4 text-base font-semibold tracking-tight text-[var(--admin-text)]">
              Sırada ({waiting.length})
            </h2>
            <ul>
              {waiting.map((g) => (
                <Row key={g.slug} guide={g} waiting />
              ))}
            </ul>
          </Card>
        ) : null}
        <Card>
          <h2 className="mb-4 text-base font-semibold tracking-tight text-[var(--admin-text)]">
            Yayında ({out.length})
          </h2>
          <ul>
            {out.map((g) => (
              <Row key={g.slug} guide={g} waiting={false} />
            ))}
          </ul>
        </Card>
      </div>
    </PageShell>
  );
}
