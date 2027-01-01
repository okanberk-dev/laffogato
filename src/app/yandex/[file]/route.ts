import { isDbUnreachable } from "@/lib/db/health";
import { readMobileMenu } from "@/lib/mobile/menu";
import {
  branchLabel,
  HOME_BRANCH,
  isBranchId,
  siteBranches,
} from "@/lib/panel/branches";
import { SITE } from "@/lib/seo/site";
import { buildYandexFeed } from "@/lib/yandex/menu-feed-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * Yandex downloads the feed on its own schedule, a few times a day; ten
 * minutes of shared cache keeps anyone else's requests off the database.
 */
const FEED_CACHE_CONTROL = "public, s-maxage=600, stale-while-revalidate=600";

function plain(status: number, text: string, extra?: HeadersInit): Response {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      ...extra,
    },
  });
}

/**
 * `GET /yandex/<branch>.xml` - the branch's menu as a YML feed for Yandex
 * Business (docs/YANDEX-MENU.md). Public, like the menu itself.
 *
 * A feed with no offers is how Yandex is told to clear a list, so a menu
 * that could not be read, or came back empty, answers 503 and never an
 * empty feed.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  const branch = file.endsWith(".xml") ? file.slice(0, -4) : "";
  if (!isBranchId(branch) || !siteBranches(process.env).includes(branch)) {
    return plain(404, "Not found");
  }
  try {
    const now = new Date();
    const { menu } = await readMobileMenu(branch, now);
    const feed = buildYandexFeed({
      categories: menu.categories,
      shopName:
        branch === HOME_BRANCH
          ? SITE.name
          : `${SITE.name} ${branchLabel(branch)}`,
      company: SITE.legalName,
      siteUrl: SITE.url,
      now,
    });
    if (feed.offers === 0) {
      return plain(503, "Menu is empty", { "Retry-After": "3600" });
    }
    return new Response(feed.xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": FEED_CACHE_CONTROL,
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (err) {
    if (!isDbUnreachable(err)) console.error("[yandex/feed]", err);
    return plain(503, "Menu is not available right now", {
      "Retry-After": "3600",
    });
  }
}
