// Server side only in practice: hours-text.ts reads the hours through
// menu-mapper.ts, which a client component must not pull in. guides.ts is
// imported by the home page's client code, so the filling lives here.

import type { Guide } from "./guides";
import { fillHours, type SiteHoursLines } from "./hours-text";

/**
 * The guide with each branch's hours filled in (src/lib/seo/hours-text.ts):
 * a guide that names a branch's hours writes a token, so the page and its
 * JSON-LD say the week the köşk's panel keeps, not a number from the day the
 * guide was written. The page reads the guide through this; the hub, the
 * sitemap and the cards use only titles and excerpts, which carry no hours.
 */
export function guideWithHours(guide: Guide, lines: SiteHoursLines): Guide {
  const f = (t: string) => fillHours(t, lines);
  return {
    ...guide,
    sections: guide.sections.map((s) => ({
      ...s,
      heading: f(s.heading),
      paragraphs: s.paragraphs?.map(f),
      bullets: s.bullets?.map(f),
      ordered: s.ordered?.map(f),
      table: s.table?.map((r) => ({ key: f(r.key), value: f(r.value) })),
      closing: s.closing?.map(f),
    })),
    faq: guide.faq.map((e) => ({ q: f(e.q), a: f(e.a) })),
  };
}
