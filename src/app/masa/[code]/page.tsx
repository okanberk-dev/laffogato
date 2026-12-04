import type { Metadata } from "next";

import { LaffogatoApp } from "@/components/laffogato/app";
import { TableBanner } from "@/components/laffogato/table-banner";
import { clientIp } from "@/lib/admin/rate-limit";
import { getSettings } from "@/lib/admin/store";
import { isDbUnreachable } from "@/lib/db/health";
import { cafeClosedMessage } from "@/lib/mobile/orders";
import { lookupTableLimited } from "@/lib/mobile/tables";
import { branchClosedForOrder, getBranchOverride } from "@/lib/mobile/venue";
import { HOME_BRANCH } from "@/lib/panel/branches";
import { loadAppProps } from "@/lib/seo/app-props";

export const dynamic = "force-dynamic";

/**
 * `/masa/<code>` - what a table's printed QR opens in a browser. On an iPhone
 * with the app the association hands the URL to the app instead (AASA
 * `/masa/*` since 5 Kas 2026; Android's `/masa/` prefix ships with its first
 * Play build, docs/API-MOBILE.md §22), so this page is for a guest without
 * the app: the banner says to order from it, or to ask the staff.
 *
 * The menu, view-only as on /menu, under a banner naming the table. An unknown,
 * retired or rotated code still gets the menu, with a neutral line - never a
 * 404 and never a redirect: a guest holding an old card should still see
 * what the köşk serves.
 *
 * Kept out of search: one URL per table, all showing the same menu.
 */
export const metadata: Metadata = {
  title: "Masa · Menü",
  robots: { index: false, follow: false },
};

async function tableFor(
  code: string,
): Promise<{ name: string; branch: string } | null> {
  try {
    const lookup = await lookupTableLimited(code, await clientIp());
    return lookup.ok ? lookup.table : null;
  } catch (err) {
    // The banner is a nicety; the menu below has its own outage handling.
    if (!isDbUnreachable(err)) console.error("[masa] table lookup failed", err);
    return null;
  }
}

/**
 * What the banner says when the table's branch is not taking orders (1 Ara
 * 2026): the same sentence the order's 409 `cafe_closed` carries, by that
 * branch's own hours and its own Açık / Kapalı switch. Null when it is
 * open, and always for the home branch: Tuzla's page is as it was. A failed
 * read is no note (the banner is a nicety; the order still decides).
 */
async function closedNoteFor(branch: string): Promise<string | null> {
  if (branch === HOME_BRANCH) return null;
  try {
    const [settings, override] = await Promise.all([
      getSettings(),
      getBranchOverride(branch),
    ]);
    const closed = branchClosedForOrder(
      branch,
      settings.weeklyHours,
      override,
      null,
      new Date(),
      settings.branchHours,
    );
    return closed
      ? cafeClosedMessage(closed.branch, closed.opensAt, closed.manual)
      : null;
  } catch (err) {
    if (!isDbUnreachable(err)) console.error("[masa] branch state failed", err);
    return null;
  }
}

export default async function TablePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  // The table first: its branch's "Satışta / Tükendi" is the menu's
  // (src/lib/panel/branches.ts); a code that names nothing shows Tuzla's.
  const table = await tableFor(code);
  const tableName = table?.name ?? null;
  const closedNote = table ? await closedNoteFor(table.branch) : null;
  const { appProps } = await loadAppProps({
    withShopHero: false,
    menuBranch: table?.branch,
  });
  return (
    <LaffogatoApp
      {...appProps}
      initialRoute="menu"
      leadSlot={<TableBanner tableName={tableName} closedNote={closedNote} />}
    />
  );
}
