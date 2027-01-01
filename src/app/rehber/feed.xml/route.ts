import { guideFeedXml } from "@/lib/seo/guide-feed";
import { newestGuides } from "@/lib/seo/guides";

export const runtime = "nodejs";
// The clock decides which guides are out (guides.ts), so never built once.
export const dynamic = "force-dynamic";

/** `GET /rehber/feed.xml`. Ten minutes of shared cache. */
export function GET() {
  return new Response(guideFeedXml(newestGuides(new Date())), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600",
    },
  });
}
