import { OG_JPEG, OG_SIZE, ogJpeg } from "@/lib/seo/og-card";
import { franchiseCard } from "@/lib/seo/og-pages";
import { SITE } from "@/lib/seo/site";

/** /franchise's link preview. Drawn at build time; no database. */
export const runtime = "nodejs";
export const alt = `${SITE.name} franchise başvurusu`;
export const size = OG_SIZE;
export const contentType = OG_JPEG;

export default async function Image() {
  return ogJpeg(await franchiseCard());
}
