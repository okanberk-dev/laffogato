import "server-only";

import { presentationCache } from "@/lib/cache/presentation";
import { getDb, TABLES } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import type { AnyOfCondition } from "@/lib/db/sql";
import { panelImageAddress } from "@/lib/panel/menu-link-core";

import { imageVersion } from "./image-bytes";
import { menuImagePath } from "./image-url";

/**
 * The photo addresses of the köşk's panel read (S2, 30 Kas 2026;
 * docs/PANEL-MENU.md "İçerik alanları"): id → the address the customer menu
 * prints for the item's photo (`servedImage` + `menuImagePath` +
 * `imageVersion`, store.ts `listMenuForCustomerLive`), never the photo.
 *
 * The panel read and LafPOS's read run often, and an uploaded photo is a
 * data URL of up to 2 MB in the row (docs/GORSEL-DEPOSU.md: such values ran
 * Neon's transfer quota out on 26 Kas 2026). So no list query here selects
 * a data URL:
 *
 * - a URL or a site path (`http…`, `/…`, R2's photos and the bundled ones)
 *   is read as it is: a few dozen bytes;
 * - for an uploaded photo (`data:image/…`) only its id and `updatedAt`
 *   leave the database. Its stamp (`imageVersion`, a digest of the value)
 *   is read once per (id, `updatedAt`) and kept in the Data Cache
 *   (src/lib/cache/presentation.ts; a saved photo moves the item's
 *   `updatedAt`, so the key changes with it and no tag is needed); the
 *   day-long `revalidate` reads it again at most once a day.
 *
 * With the cache off (tests, `LAF_DATA_CACHE=off`) every read reads the
 * uploaded photos, one row each, as the customer menu always does.
 */

/*
 * All three filters are case-sensitive LIKE, never ILIKE (inceleme, 30 Kas
 * 2026): on a UTF8 database ILIKE lower()s the whole value before matching,
 * so every panel and LafPOS read lower-cased each stored data URL in full,
 * three times (measured on Postgres 16 with 25 photos of 164 KB: 41 ms
 * against 0.3 ms). A case-sensitive prefix stops at the first byte.
 *
 * - `data:image/%`: every writer stores it in lower case and every reader
 *   tells it by the lower-case prefix (`isDataImage`, `parseMenuImage` in
 *   src/app/admin/menu/actions.ts, image-bytes.ts), so LIKE picks exactly
 *   the rows the customer menu serves as `/gorsel/menu/…`.
 * - `/%`: no letter to fold.
 * - an http(s) URL: the admin form keeps the case it was typed in
 *   (`/^https:\/\//i`), so `HTTPS://…` can be in a row. `h%` or `H%` is a
 *   superset of every casing of `http` and never a data URL (`d…`);
 *   `panelImageAddress` then keeps only a site path or an http(s) URL.
 */

/** A photo stored as an address: read as it is. */
const STORED_AS_ADDRESS: readonly AnyOfCondition[] = [
  { column: "image", op: "like", value: "/%" },
  { column: "image", op: "like", value: "h%" },
  { column: "image", op: "like", value: "H%" },
];

/** A photo uploaded before the R2 move: a data URL in the row. */
const STORED_AS_DATA = "data:image/%";

/** One uploaded photo's stamp ("" when the row moved on meanwhile). */
async function readUploadedStamp(id: string, updatedAt: string) {
  const { data, error, status } = await getDb()
    .from(TABLES.menuItems)
    .select<{ image: string }>("image")
    .eq("id", id)
    .eq("updatedAt", updatedAt)
    .maybeSingle();
  if (error) raiseDbError("menuImageStamp", error, status);
  return imageVersion((data as { image?: string } | null)?.image);
}

const uploadedStamp = presentationCache(
  "panel-menu-image-stamp",
  readUploadedStamp,
  [],
);

/**
 * Every item's photo address (or only `id`'s); an item without a photo, or
 * with a value that is no address, is not in the map.
 */
export async function listMenuImagesForPanel(
  id?: string,
): Promise<Map<string, string>> {
  const sb = getDb();
  let addresses = sb
    .from(TABLES.menuItems)
    .select<{ id: string; image: string }>("id, image")
    .anyOf(STORED_AS_ADDRESS);
  let uploaded = sb
    .from(TABLES.menuItems)
    .select<{ id: string; updatedAt: string }>("id, updatedAt")
    .like("image", STORED_AS_DATA);
  if (id !== undefined) {
    addresses = addresses.eq("id", id);
    uploaded = uploaded.eq("id", id);
  }
  const [a, u] = await Promise.all([addresses, uploaded]);
  if (a.error) raiseDbError("listMenuImagesForPanel", a.error, a.status);
  if (u.error) raiseDbError("listMenuImagesForPanel", u.error, u.status);
  const out = new Map<string, string>();
  for (const row of (a.data ?? []) as { id: string; image: string }[]) {
    const address = panelImageAddress(row.id, row.image, "");
    if (address) out.set(row.id, address);
  }
  const stamps = await Promise.all(
    ((u.data ?? []) as { id: string; updatedAt: string }[]).map(
      async (row) =>
        [row.id, await uploadedStamp(row.id, String(row.updatedAt))] as const,
    ),
  );
  // The served path `servedImage` gives a data URL (no stamp when the row
  // moved on between the two reads: the next read has it).
  for (const [itemId, stamp] of stamps) {
    out.set(itemId, menuImagePath(itemId, stamp));
  }
  return out;
}
