import "server-only";

import { isDegradedRequest } from "@/lib/db/health";
import { LEGAL_DOCS } from "@/lib/legal/documents";
import {
  effectiveKaraokeCancelPolicy,
  karaokeCancellationRules,
} from "@/lib/mobile/karaoke-time";
import {
  STAMP_MIN_ORDER_MINOR,
  STAMP_STEP_MINOR,
  TIER_LABELS,
} from "@/lib/mobile/loyalty-core";
import { istanbulClock } from "@/lib/mobile/venue";
import { venueContact } from "@/lib/seo/contact";
import { siteFaq } from "@/lib/seo/faq";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import { guideWithHours } from "@/lib/seo/guide-hours";
import { publishedGuides } from "@/lib/seo/guides";
import { siteHoursLines } from "@/lib/seo/hours-text";
import { karaokeFaq } from "@/lib/seo/karaoke-faq";
import type { LlmsInput } from "@/lib/seo/llms";
import { IS_PRODUCTION_DEPLOY } from "@/lib/seo/site";
import {
  getSiteSettings,
  listSiteMenu,
  listSiteShopProducts,
} from "@/lib/seo/site-data";
import { priceLabel } from "@/lib/utils/format";

/**
 * An hour of shared cache: assistants fetch these a few times a day, and a
 * burst of them must not become a burst of function calls.
 */
const CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=3600";

function plain(status: number, text: string, headers?: HeadersInit): Response {
  return new Response(text, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

/**
 * Both llms files: what the pages read, through the site's cache
 * (site-data.ts), written by `build`. A closed site has none, as it has no
 * sitemap; with the database away the answer is 503 rather than a text that
 * says the house sells nothing.
 */
export async function llmsResponse(
  build: (input: LlmsInput) => string,
): Promise<Response> {
  const [settings, menu, products] = await Promise.all([
    getSiteSettings(),
    listSiteMenu(),
    listSiteShopProducts(),
  ]);
  if (isDegradedRequest()) {
    return plain(503, "Temporarily unavailable", { "Retry-After": "3600" });
  }
  if (!IS_PRODUCTION_DEPLOY || !settings.seoIndexable) {
    return plain(404, "Not found");
  }

  const now = new Date();
  const hours = siteHoursLines(settings);
  const contact = venueContact(settings);
  const { ordering, karaoke, loyalty } = settings.mobileApp;
  const flat = settings.shippingFlatMinor;
  const freeFrom = settings.shippingFreeThresholdMinor;

  return plain(
    200,
    build({
      asOf: guideDayLabel(istanbulClock(now).date),
      phone: contact.phone,
      email: contact.email,
      addressLines: contact.addressLines,
      hours,
      menu,
      products,
      faq: siteFaq(hours),
      karaokeFaq: karaokeFaq({
        capacity: settings.karaokeCapacity,
        hourlyMinor: settings.karaokeHourlyMinor,
        firstHour: karaoke.firstHour,
        closeHour: karaoke.closeHour,
        maxHours: karaoke.maxHours,
        prepay: settings.karaokePrepay,
        topTierDiscountPct: karaoke.oroDiscountPct,
        topTierLabel: TIER_LABELS.oro,
        cancellationRules: karaokeCancellationRules(
          effectiveKaraokeCancelPolicy(settings),
        ).rules,
      }),
      guides: publishedGuides(now).map((g) => guideWithHours(g, hours)),
      legal: LEGAL_DOCS.map((l) => ({ slug: l.slug, title: l.title })),
      ordering: {
        pickup: ordering.cafeEnabled && ordering.pickupEnabled,
        table: ordering.cafeEnabled && ordering.tableEnabled,
        courier: ordering.cafeEnabled && ordering.deliveryEnabled,
      },
      loyalty: `${loyalty.stampTarget} damgada bir ödül (${loyalty.rewardTitle.toLocaleLowerCase("tr-TR")}); uygulamadan verilen ${priceLabel(STAMP_MIN_ORDER_MINOR)} ve üzeri kafe siparişinde başlayan her ${priceLabel(STAMP_STEP_MINOR)} bir damga kazandırır.`,
      shipping: `Mağaza siparişleri Türkiye geneline kargoyla gönderilir; ${
        flat > 0
          ? `kargo ücreti ${priceLabel(flat)}${
              freeFrom > 0
                ? `, ${priceLabel(freeFrom)} ve üzeri siparişte ücretsiz`
                : ""
            }`
          : "kargo ücretsizdir"
      }.`,
    }),
    { "Cache-Control": CACHE_CONTROL },
  );
}
