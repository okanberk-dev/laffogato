import type { Metadata } from "next";

import {
  AppLanding,
  inviteCodeFromParam,
} from "@/components/laffogato/app-landing";
import { SiteChrome } from "@/components/laffogato/site-chrome";
import { INVITE_MIN_ORDER_MINOR, INVITE_REWARD_CAP } from "@/lib/mobile/invite";
import { footerSettings } from "@/lib/seo/contact";
import { JsonLd } from "@/lib/seo/json-ld";
import { openGraphBase } from "@/lib/seo/site";
import { getSiteImages, getSiteSettings } from "@/lib/seo/site-data";
import { breadcrumbLd } from "@/lib/seo/structured-data";

export const dynamic = "force-dynamic";

const TITLE = "Uygulama | L'Affogato";
const DESCRIPTION =
  "L'Affogato uygulamasıyla menüyü gez, gel-al siparişini ver, uygulamada öde; kafe siparişlerin damga toplasın, kartın dolunca içecek bizden.";

/**
 * Out of search on purpose (CLAUDE.md Güvenlik Kuralları 15): a landing page
 * is opened only with Semrush numbers behind it, and this one exists to
 * receive a shared link, not to rank. It is also not in the sitemap. The
 * canonical is the bare path, so no `?davet=` address is ever the page's
 * own; the title, description and Open Graph card are fixed strings, so a
 * friend's code never reaches a link preview. The code does not travel with
 * a click either: the store links carry `rel="noreferrer"`, and the site's
 * `Referrer-Policy: strict-origin-when-cross-origin` (next.config.ts) sends
 * other sites only the origin. A page-level `referrer: no-referrer` is left
 * out on purpose: it makes the browser send `Origin: null` with this page's
 * own form posts (the header's sign-out button), which a Server Action
 * refuses.
 */
export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/uygulama" },
  robots: { index: false, follow: true },
  openGraph: {
    ...openGraphBase(),
    title: TITLE,
    description: DESCRIPTION,
    url: "/uygulama",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
};

/**
 * `/uygulama` (LM-S1, 2 Ara 2026). A page view wakes no database: the
 * settings and photographs come from the site's cache
 * (src/lib/seo/site-data.ts). The code in `?davet=` is read here, checked
 * for shape and handed down; it is looked up nowhere, logged nowhere and
 * written nowhere. `/uygulama/dogrula` (the e-mail confirmation) is its own
 * route and is not touched.
 */
export default async function AppLandingRoute({
  searchParams,
}: {
  searchParams: Promise<{ davet?: string | string[] }>;
}) {
  const [{ davet }, settings, images] = await Promise.all([
    searchParams,
    getSiteSettings(),
    getSiteImages(),
  ]);

  return (
    <>
      <JsonLd
        data={breadcrumbLd([
          { name: "Ana Sayfa", url: "/" },
          { name: "Uygulama", url: "/uygulama" },
        ])}
      />
      <SiteChrome settings={footerSettings(settings)}>
        <AppLanding
          inviteCode={inviteCodeFromParam(davet)}
          inviteMinOrderMinor={INVITE_MIN_ORDER_MINOR}
          inviteRewardCap={INVITE_REWARD_CAP}
          stampTarget={settings.mobileApp.loyalty.stampTarget}
          courierEnabled={settings.mobileApp.ordering.deliveryEnabled}
          tableOrderEnabled={settings.mobileApp.ordering.tableEnabled}
          pickupMinutes={settings.pickupReadyMinutes}
          images={images}
        />
      </SiteChrome>
    </>
  );
}
