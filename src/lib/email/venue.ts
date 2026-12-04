/**
 * The venue's phone, address and hours in every mail footer, from Ayarlar.
 *
 * The 23 templates and the text signature carried "Her gün 09:00 - 02:00 ·
 * +90 536 429 09 19" and the address as literals, so an owner who moved the
 * closing time or the number in the panel saw the site follow and every mail
 * keep the old values (admin audit SYS-04). They are `[FIELD]`s now:
 *
 *   [KOSK_SAAT]    "Her gün 09:00 - 02:00" (the app's `hoursLabel`)
 *   [TELEFON]      "+90 536 429 09 19"
 *   [TELEFON_TEL]  "+905364290919", for `tel:`
 *   [KOSK_ADRES]   "Postane Mah. ..., 34940 Tuzla / İstanbul"
 *   [SUBE_AD]      "TUZLA" (the footer's "L'AFFOGATO · TUZLA · İSTANBUL")
 *   [KOSK_TANIM]   "200 yıllık restore Rum köşkü"
 *   [HARITA_URL]   the "Yol tarifi" link
 *   [KOSK_KARSILAMA] "Tuzla köşkünde" ("... sizi bekliyoruz.", ödeme alındı)
 *
 * An order made at another branch (a Marina table) lays that branch's
 * name, address, hours and map over them (`branchVenueVars`, TUT-1, 3 Ara
 * 2026): its mail used to print the köşk's address and hours.
 *
 * `commonVars` fills them with the bundled values, so a render with no
 * settings at hand (the dev preview, the tests) still has every field; the
 * send paths lay the panel's values over them (`loadVenueVars`).
 */

import type { AdminSettings } from "@/lib/admin/store";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import {
  branchHoursView,
  type BranchHoursView,
} from "@/lib/mobile/branch-hours";
import { HOME_BRANCH } from "@/lib/panel/branches";
import {
  branchAddressLines,
  branchMapUrl,
  otherBranchById,
} from "@/lib/seo/branches";
import { SITE } from "@/lib/seo/site";

import type { TemplateVars } from "./fill";

export interface VenueFacts {
  phone: string;
  phoneTel: string;
  addressLines: string[];
  hoursLabel: string;
}

export function venueVars(v: VenueFacts): TemplateVars {
  return {
    KOSK_SAAT: v.hoursLabel,
    TELEFON: v.phone,
    TELEFON_TEL: v.phoneTel,
    KOSK_ADRES: v.addressLines.join(", "),
    SUBE_AD: "TUZLA",
    KOSK_KARSILAMA: "Tuzla köşkünde",
    KOSK_TANIM: SITE.address.venue,
    HARITA_URL: `https://www.google.com/maps/search/?api=1&query=${SITE.geo.latitude},${SITE.geo.longitude}`,
  };
}

/**
 * The footer fields of a mail about an order made at `branch`: {} at the
 * köşk (the settings' values stand), else that branch's name, the address
 * lines and hours it has, and its map. The phone stays the köşk's: a branch
 * with no line of its own is reached through it.
 */
export function branchVenueVars(branch?: string | null): TemplateVars {
  if (!branch || branch === HOME_BRANCH) return {};
  const b = otherBranchById(branch);
  if (!b) return {};
  const short = b.name.replace(/^L'Affogato\s+/, "");
  const lines = branchAddressLines(b);
  const map = branchMapUrl(b);
  return {
    SUBE_AD: short.toLocaleUpperCase("tr-TR"),
    KOSK_TANIM: `${short} şubesi`,
    KOSK_KARSILAMA: `${short} şubesinde`,
    ...(lines.length > 0 ? { KOSK_ADRES: lines.join(", ") } : {}),
    ...(b.hoursLabel ? { KOSK_SAAT: b.hoursLabel } : {}),
    ...(map ? { HARITA_URL: map } : {}),
  };
}

/**
 * The hours line of a mail about an order made at `branch`, when the köşk's
 * panel wrote that branch's week (`settings.branchHours`, 4 Ara 2026):
 * `{ KOSK_SAAT }`, laid over `branchVenueVars`. {} at the köşk and for a
 * branch still on its line in seo/branches.ts (`branchVenueVars` has it).
 */
export function branchHoursVars(
  branch: string | null | undefined,
  settings: Pick<AdminSettings, "weeklyHours" | "branchHours">,
  /** menu-mapper.ts `branchHoursLabel` (passed in: no static import here). */
  labelOf: (view: BranchHoursView) => string,
): TemplateVars {
  if (!branch || branch === HOME_BRANCH || !otherBranchById(branch)) {
    return {};
  }
  const view = branchHoursView(
    branch,
    settings.weeklyHours,
    settings.branchHours,
  );
  if (view.source !== "panel") return {};
  const label = labelOf(view);
  return label ? { KOSK_SAAT: label } : {};
}

/**
 * `branchHoursVars` from the panel's settings. A read that fails keeps the
 * line from the code. Dynamic imports, as in `loadVenueVars`.
 */
export async function loadBranchHoursVars(
  branch?: string | null,
): Promise<TemplateVars> {
  if (!branch || branch === HOME_BRANCH || !otherBranchById(branch)) {
    return {};
  }
  try {
    const [{ getPublicSettings }, { branchHoursLabel }] = await Promise.all([
      import("@/lib/admin/store"),
      import("@/lib/mobile/menu-mapper"),
    ]);
    return branchHoursVars(branch, await getPublicSettings(), branchHoursLabel);
  } catch {
    return {};
  }
}

export const DEFAULT_VENUE_VARS: TemplateVars = venueVars({
  phone: SITE.phone,
  phoneTel: SITE.phoneE164,
  addressLines: [
    SITE.address.streetAddress,
    `${SITE.address.postalCode} ${SITE.address.addressLocality} / ${SITE.address.addressRegion}`,
  ],
  hoursLabel: LEGAL_ENTITY.cafeHours.display,
});

/**
 * The panel's values. Dynamic imports, as in `emailIdentity`: the store
 * imports the mail modules for order mail, and a static import both ways is a
 * cycle. A settings read that fails keeps the bundled footer: a password
 * reset is not dropped over the hours line.
 */
export async function loadVenueVars(): Promise<TemplateVars> {
  try {
    const [{ getPublicSettings }, { venueContact }] = await Promise.all([
      import("@/lib/admin/store"),
      import("@/lib/seo/contact"),
    ]);
    return venueVars(venueContact(await getPublicSettings()));
  } catch {
    return DEFAULT_VENUE_VARS;
  }
}
