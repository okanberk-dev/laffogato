import { istanbulDayOf } from "@/lib/admin/date-presets";

import { ALL_GUIDES, guidePublishedDay, isGuidePublished } from "./guides";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The addresses a day's new posts change, for IndexNow: each guide whose
 * first day is today or yesterday in Istanbul, then the two pages that list
 * the newest ones. Yesterday too, so a run that failed is made up for the
 * next morning; telling an engine the same address twice is harmless.
 * Empty on a day without a post, and then nothing is sent.
 */
export function newGuidePaths(now: Date): string[] {
  const since = istanbulDayOf(new Date(now.getTime() - DAY_MS));
  const fresh = ALL_GUIDES.filter(
    (g) => isGuidePublished(g, now) && guidePublishedDay(g) >= since,
  );
  return fresh.length === 0
    ? []
    : [...fresh.map((g) => `/rehber/${g.slug}`), "/rehber", "/"];
}
