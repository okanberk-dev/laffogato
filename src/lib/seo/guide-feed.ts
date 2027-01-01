/**
 * /rehber/feed.xml: the guides as an RSS 2.0 feed, newest first. Feed
 * readers, Bing and the assistants that follow a site learn of a scheduled
 * post the day it goes out, with nobody announcing it. Pure.
 */

import { guidePublishedDay, type Guide } from "./guides";
import { SITE } from "./site";

/** Posts a feed carries. */
const SHOWN = 30;

const esc = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** The guide's day as RFC 822, at the hour it opened (00:00 in Istanbul). */
function pubDate(guide: Guide): string {
  return new Date(`${guidePublishedDay(guide)}T00:00:00+03:00`).toUTCString();
}

/** `guides`: published ones, newest first (`newestGuides(now)`). */
export function guideFeedXml(guides: readonly Guide[]): string {
  const items = guides.slice(0, SHOWN).map((g) => {
    const link = `${SITE.url}/rehber/${g.slug}`;
    return [
      "    <item>",
      `      <title>${esc(g.title)}</title>`,
      `      <link>${link}</link>`,
      `      <guid isPermaLink="true">${link}</guid>`,
      `      <pubDate>${pubDate(g)}</pubDate>`,
      `      <description>${esc(g.excerpt)}</description>`,
      ...(g.image
        ? [
            `      <media:content url="${SITE.url}${g.image.src}" medium="image" type="image/webp" />`,
          ]
        : []),
      "    </item>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">',
    "  <channel>",
    `    <title>${esc(`${SITE.name} Rehber`)}</title>`,
    `    <link>${SITE.url}/rehber</link>`,
    "    <description>Kahve demleme yöntemleri, tarifler ve Tuzla üzerine yazılar.</description>",
    `    <language>${SITE.language}</language>`,
    `    <atom:link href="${SITE.url}/rehber/feed.xml" rel="self" type="application/rss+xml" />`,
    ...(guides[0]
      ? [`    <lastBuildDate>${pubDate(guides[0])}</lastBuildDate>`]
      : []),
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
