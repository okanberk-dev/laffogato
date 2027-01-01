import "server-only";

import { newGuidePaths } from "./indexnow-core";
import { IS_PRODUCTION_DEPLOY, SITE } from "./site";

/**
 * Tells IndexNow (Bing, Yandex and the others that share it) about the posts
 * that went out today, so they are crawled in hours. The daily cron calls it
 * (src/app/api/cron/daily); scripts/indexnow.mjs is the same call by hand,
 * with the same key: public by design, it proves the site is ours by being
 * served at /<key>.txt (docs/SEO.md "IndexNow"). Only public addresses of
 * this site are sent. Google does not take part: it reads the sitemap.
 */
const KEY = "45eddf5af665eb07607713cd177afc06";
const ENDPOINT = "https://api.indexnow.org/indexnow";
const TIMEOUT_MS = 8_000;

export async function announceNewGuides(
  now: Date,
): Promise<{ sent: number; status?: number }> {
  const paths = newGuidePaths(now);
  // A preview deployment must not speak for the live site.
  if (paths.length === 0 || !IS_PRODUCTION_DEPLOY) return { sent: 0 };
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: new URL(SITE.url).host,
      key: KEY,
      keyLocation: `${SITE.url}/${KEY}.txt`,
      urlList: paths.map((p) => `${SITE.url}${p}`),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 200 and 202 both mean accepted.
  if (!res.ok) throw new Error(`IndexNow: HTTP ${res.status}`);
  return { sent: paths.length, status: res.status };
}
