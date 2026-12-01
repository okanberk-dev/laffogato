import { isDbUnreachable } from "@/lib/db/health";
import { apiError, apiJson } from "@/lib/mobile/respond";
import { getLiveStatus } from "@/lib/mobile/venue";
import { HOME_BRANCH, isBranchId, siteBranches } from "@/lib/panel/branches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

/**
 * GET /api/mobile/v1/live-status - docs/API-MOBILE.md §6.
 *
 * Public: the same "are they open, is there a free table" question a passer-by
 * answers by looking through the window. Thirty seconds of shared cache is
 * shorter than it takes the staff to walk to the panel and back - and no
 * `stale-while-revalidate`, because the panel tells staff "the app sees it
 * within 30 seconds" and an SWR window of two minutes made that untrue.
 *
 * `?branch=` (1 Ara 2026, optional; docs/API-MOBILE.md §6): the answer for
 * that branch - its own hours and its own Açık / Kapalı switch, which the
 * staff set per branch in Canlı durum. Absent or empty: the köşk's (Tuzla),
 * unchanged. A branch the site does not know: 400 `invalid_branch`, as
 * `/menu?branch=`. The query is part of the shared cache's key, so a
 * branch's answer is never served for another's.
 */
export async function GET(request: Request) {
  try {
    const requested = new URL(request.url).searchParams.get("branch");
    let branch = HOME_BRANCH;
    if (requested !== null && requested !== "") {
      if (
        !isBranchId(requested) ||
        !siteBranches(process.env).includes(requested)
      ) {
        return apiError(400, "invalid_branch", "Bu şubenin durumu bulunamadı.");
      }
      branch = requested;
    }
    const status = await getLiveStatus(new Date(), branch);
    return apiJson(status, {
      headers: {
        "Cache-Control": "public, s-maxage=30",
      },
    });
  } catch (err) {
    if (isDbUnreachable(err)) {
      return apiError(
        503,
        "unavailable",
        "Canlı duruma şu an ulaşılamıyor. Kısa süre içinde tekrar dene.",
      );
    }
    console.error("[api/mobile/v1/live-status]", err);
    return apiError(500, "internal", "Beklenmeyen bir hata oluştu.");
  }
}
