import type { Metadata } from "next";

import { siteHoursLines } from "@/lib/seo/hours-text";
import { visitDescription } from "@/lib/seo/pages";
import { pageMetadata, renderSectionPage } from "@/lib/seo/section-page";
import { getSiteSettings } from "@/lib/seo/site-data";

export const dynamic = "force-dynamic";

/** The description says the köşk's hours as the settings keep them. */
export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  return pageMetadata("visit", {
    description: visitDescription(siteHoursLines(settings).tuzla),
  });
}

export default function ZiyaretPage() {
  return renderSectionPage("visit");
}
