// Pure: the branches' opening hours as the site's written texts say them
// (4 Dec 2026).
//
// The SSS (and its FAQPage JSON-LD), the Marina guide and the visit page's
// description used to carry the hours as fixed numbers (Tuzla 09:00 - 02:00,
// Marina 10:00 - 23:00), so a week saved in the köşk's panel (the hours card,
// docs/PANEL-HOURS.md) changed the order check, /ziyaret and the app but not
// them. They now write a token where the hours go and fill it from the same
// rule every other reader uses (`branchHoursView`): Tuzla's week from the
// settings, another branch's week from the panel, else its line in the code.
// public/llms*.txt are static files and carry no hours (they point at
// /ziyaret instead).

import type { WeeklyHours } from "@/lib/admin/days";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import { branchHoursView, type BranchHoursMap } from "@/lib/mobile/branch-hours";
import { branchHoursLabel, hoursLabel } from "@/lib/mobile/menu-mapper";
import { MARINA_BRANCH } from "@/lib/seo/branches";

/** Where a text says a branch's hours. */
export const HOURS_TOKEN = {
  tuzla: "{{TUZLA_SAAT}}",
  marina: "{{MARINA_SAAT}}",
} as const;

/** Each branch's one-line hours, as the footer and the app print them. */
export interface SiteHoursLines {
  /** "Her gün 09:00 - 02:00", or runs of days ("Pzt-Cum ... · Cmt-Paz ..."). */
  tuzla: string;
  /** "10:00 - 23:00" (the code's line), or the week the panel wrote. */
  marina: string;
}

/**
 * The lines from the settings as the public pages read them. Without them
 * (a caller that has none) the code's lines, as the footer falls back.
 */
export function siteHoursLines(settings?: {
  weeklyHours?: WeeklyHours;
  branchHours?: BranchHoursMap;
}): SiteHoursLines {
  const week = settings?.weeklyHours;
  const marina = week
    ? branchHoursLabel(
        branchHoursView(MARINA_BRANCH.id, week, settings?.branchHours ?? {}),
      )
    : "";
  return {
    tuzla: week ? hoursLabel(week) : LEGAL_ENTITY.cafeHours.display,
    marina: marina || MARINA_BRANCH.hoursLabel,
  };
}

/**
 * `text` with its hour tokens filled. A token inside a sentence reads "her
 * gün 09:00 - 02:00" (lower case); a token that is the whole text (a table
 * cell) keeps "Her gün".
 */
export function fillHours(text: string, lines: SiteHoursLines): string {
  let out = text;
  for (const key of Object.keys(HOURS_TOKEN) as (keyof SiteHoursLines)[]) {
    const token = HOURS_TOKEN[key];
    if (!out.includes(token)) continue;
    const line = lines[key];
    out =
      out.trim() === token
        ? line
        : out.split(token).join(line.replace(/^Her gün/, "her gün"));
  }
  return out;
}
