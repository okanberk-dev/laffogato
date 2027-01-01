import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { guideGraphLd, guideRecipeLd } from "@/lib/seo/guide-structured-data";
import {
  ALL_GUIDES,
  guidePublishedDay,
  isGuidePublished,
  newestGuides,
  publishedGuides,
  relatedGuides,
  type Guide,
} from "@/lib/seo/guides";
import { SCHEDULED_GUIDES } from "@/lib/seo/guides-scheduled";
import { newGuidePaths } from "@/lib/seo/indexnow-core";

const root = new URL("../../", import.meta.url).pathname;
const scheduled = ALL_GUIDES.filter((g) =>
  SCHEDULED_GUIDES.some((s) => s.slug === g.slug),
);
/** 00:00 on the köşk's clock (UTC+3) of the guide's day. */
const opening = (g: Guide) =>
  new Date(`${guidePublishedDay(g)}T00:00:00+03:00`);
const before = (d: Date) => new Date(d.getTime() - 1000);
const slugs = (gs: Guide[]) => gs.map((g) => g.slug);

/** Everything a reader sees of a guide, as one string. */
function prose(g: Guide): string {
  return [
    g.title,
    g.metaTitle,
    g.metaDescription,
    g.excerpt,
    ...g.sections.flatMap((s) => [
      s.heading,
      ...(s.paragraphs ?? []),
      ...(s.bullets ?? []),
      ...(s.ordered ?? []),
      ...(s.table ?? []).flatMap((r) => [r.key, r.value]),
      ...(s.closing ?? []),
    ]),
    ...g.faq.flatMap((f) => [f.q, f.a]),
    ...(g.recipe
      ? [
          g.recipe.name,
          g.recipe.description,
          ...g.recipe.ingredients,
          ...g.recipe.steps,
        ]
      : []),
    g.cta?.text ?? "",
    g.image?.alt ?? "",
  ].join("\n");
}

describe("the calendar", () => {
  it("is two posts a week, Tuesday and Friday, for two months", () => {
    expect(scheduled).toHaveLength(16);
    const days = scheduled.map(guidePublishedDay);
    expect(days[0]).toBe("2027-01-05");
    expect(days[15]).toBe("2027-02-26");
    expect(new Set(days).size).toBe(16);
    expect([...days].sort()).toEqual(days);
    days.forEach((d, i) => {
      const weekday = new Date(`${d}T12:00:00Z`).getUTCDay();
      expect(weekday, d).toBe(i % 2 === 0 ? 2 : 5);
    });
  });

  it("opens each post at midnight in Istanbul, not a second earlier", () => {
    for (const g of scheduled) {
      const at = opening(g);
      expect(isGuidePublished(g, before(at)), g.slug).toBe(false);
      expect(isGuidePublished(g, at), g.slug).toBe(true);
      expect(slugs(publishedGuides(before(at)))).not.toContain(g.slug);
      expect(slugs(publishedGuides(at))).toContain(g.slug);
      expect(newestGuides(at)[0].slug).toBe(g.slug);
    }
  });

  it("keeps every guide that was already out", () => {
    const first = before(opening(scheduled[0]));
    expect(publishedGuides(first)).toHaveLength(ALL_GUIDES.length - 16);
  });

  it("never links to a post that is not out yet", () => {
    for (const day of scheduled.map(opening)) {
      for (const g of publishedGuides(day)) {
        for (const r of relatedGuides(g, day)) {
          expect(isGuidePublished(r, day), `${g.slug} > ${r.slug}`).toBe(true);
        }
      }
    }
  });

  it("gives a post at least two links on its own day", () => {
    for (const g of scheduled) {
      const related = relatedGuides(g, opening(g));
      expect(related.length, g.slug).toBeGreaterThanOrEqual(2);
    }
  });

  it("is linked from another guide once the calendar has run", () => {
    const end = opening(scheduled[15]);
    for (const g of scheduled) {
      const from = publishedGuides(end).filter((o) =>
        slugs(relatedGuides(o, end)).includes(g.slug),
      );
      expect(from.length, g.slug).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("IndexNow", () => {
  it("names the day's post and the pages that list it", () => {
    const morning = new Date("2027-01-05T06:00:00Z");
    expect(newGuidePaths(morning)).toEqual([
      "/rehber/salep-tarifi",
      "/rehber",
      "/",
    ]);
    // The next morning once more, in case the first run failed.
    expect(newGuidePaths(new Date("2027-01-06T06:00:00Z"))).toHaveLength(3);
    expect(newGuidePaths(new Date("2027-01-07T06:00:00Z"))).toEqual([]);
    expect(newGuidePaths(new Date("2027-01-04T06:00:00Z"))).toEqual([]);
  });
});

describe("each scheduled post", () => {
  it.each(scheduled.map((g) => [g.slug, g] as const))("%s", (_, g) => {
    const text = prose(g);
    // Search: what a result shows without being cut.
    expect(g.metaTitle.length).toBeLessThanOrEqual(62);
    expect(g.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(g.metaDescription.length).toBeLessThanOrEqual(165);
    expect(g.updatedAt >= guidePublishedDay(g)).toBe(true);
    expect(g.topic).toMatch(/^(kahve|tarif|tuzla)$/);

    // The shape that answers a question: a direct first paragraph, real
    // sections, a table, a FAQ.
    const words = text.split(/\s+/).length;
    expect(words).toBeGreaterThan(550);
    const opener = g.sections[0].paragraphs?.[0].split(/\s+/).length ?? 0;
    expect(opener).toBeGreaterThanOrEqual(30);
    expect(opener).toBeLessThanOrEqual(75);
    expect(g.sections.length).toBeGreaterThanOrEqual(6);
    expect(g.sections.some((s) => s.table?.length)).toBe(true);
    expect(g.faq.length).toBeGreaterThanOrEqual(5);

    // The house's rules for copy.
    expect(text).not.toMatch(/—|\*\*|\[[^\]]+\]\(/);
    expect(text).not.toMatch(
      /zayıflat|kilo ver|tedavi|detoks|bağışıklık|iyileştir|hastalıkları önler|şifa|yağ yak/i,
    );
    expect(text).not.toMatch(/\bfal\b|kehanet|burç|vin santo|şarap|likör/i);
    expect(text).not.toMatch(/\d+\s?(TL|₺)/);
    // Hours are tokens, never numbers that go stale.
    expect(text).not.toMatch(/10:00|08:00|09:00/);

    // A photograph on disk, 3:2, light, with its photographer.
    const image = g.image;
    if (!image) throw new Error("no image");
    const size = statSync(join(root, "public", image.src)).size;
    expect(size).toBeLessThan(320_000);
    expect(image.width / image.height).toBeCloseTo(1.5, 1);
    if (g.slug === "tuzla-gezilecek-yerler") {
      expect(image.credit).toBeUndefined();
    } else {
      expect(image.credit?.source).toBe("Unsplash");
      expect(image.credit?.photoUrl).toMatch(
        /^https:\/\/unsplash\.com\/photos\/[\w-]{11,}$/,
      );
    }

    // Links: every related slug exists, the closing block stays on the site.
    for (const slug of g.related) {
      expect(slugs(ALL_GUIDES), slug).toContain(slug);
    }
    expect(g.cta?.links.length).toBeGreaterThan(0);
    for (const l of g.cta?.links ?? []) expect(l.href).toMatch(/^\/[a-z]/);
    for (const s of g.sources ?? []) expect(s.url).toMatch(/^https:\/\//);

    // Structured data says the page's own day and the recipe's own minutes.
    const graph = JSON.stringify(guideGraphLd(g));
    expect(graph).toContain(`"datePublished":"${guidePublishedDay(g)}"`);
    const recipe = guideRecipeLd(g);
    if (g.recipe && recipe) {
      const total = g.recipe.prepMinutes + (g.recipe.cookMinutes ?? 0);
      expect(recipe.totalTime).toBe(`PT${total}M`);
    }
  });
});

describe("who may read the whole registry", () => {
  /** A page that reads every guide would print one before its day. */
  const ALLOWED = [
    "src/app/admin/rehber/[slug]/page.tsx",
    "src/app/admin/rehber/page.tsx",
    "src/app/rehber/[slug]/opengraph-image.tsx",
    "src/app/rehber/[slug]/page.tsx",
    "src/lib/seo/guides.ts",
    "src/lib/seo/indexnow-core.ts",
  ];
  function files(dir: string): string[] {
    return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(`${dir}/${e.name}`)
        : /\.tsx?$/.test(e.name)
          ? [`${dir}/${e.name}`]
          : [],
    );
  }
  it("is a short, known list", () => {
    const readers = files("src").filter((f) =>
      /\b(ALL_GUIDES|findGuide|SCHEDULED_GUIDES|GUIDE_CONTENT)\b/.test(
        readFileSync(join(root, f), "utf8"),
      ),
    );
    const data = [
      "src/lib/seo/guide-content.ts",
      "src/lib/seo/guides-scheduled.ts",
    ];
    expect(readers.filter((f) => !data.includes(f)).sort()).toEqual(
      [...ALLOWED].sort(),
    );
  });

  it("keeps the registry out of client code", () => {
    const clients = files("src").filter((f) => {
      const s = readFileSync(join(root, f), "utf8");
      return (
        /^\s*"use client"/.test(s) &&
        /from "@\/lib\/seo\/(guides|guide-content|guides-scheduled|guide-links|guide-feed|llms)"/.test(
          s,
        )
      );
    });
    expect(clients).toEqual([]);
  });
});
