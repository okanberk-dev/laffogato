import "server-only";

import { randomBytes } from "node:crypto";

import { unstable_cache } from "next/cache";

import type { WeeklyHours } from "@/lib/admin/days";
import { getSettings } from "@/lib/admin/store";
import {
  presentationCache,
  presentationCacheEnabled,
  presentationCacheKey,
} from "@/lib/cache/presentation";
import {
  TAG_ACCESS,
  TAG_INVOICES,
  TAG_KARAOKE,
  TAG_MENU,
  TAG_ORDERS,
  TAG_SITE,
  TAG_VENUE,
  panelMenuTag,
  type CacheTag,
} from "@/lib/cache/tags";
import {
  branchHoursView,
  type BranchHoursMap,
} from "@/lib/mobile/branch-hours";
import {
  getBranchOverrides,
  isCafeOpenNow,
  type VenueManualOverride,
} from "@/lib/mobile/venue";
import { HOME_BRANCH } from "@/lib/panel/branches";
import { OTHER_BRANCHES } from "@/lib/seo/branches";

import {
  ORDER_ALERT_BUSY_OFFSETS_MIN,
  isChangeMarker,
} from "./order-alerts-core";
import { rememberedRead } from "./remembered-read";

/**
 * "Has anything changed since you last asked?", answered without the
 * database.
 *
 * The panel's background polls (the new-order bell, the nav badges, the
 * order list's count) asked the database every 10 to 60 seconds, and the
 * database (Neon, free plan) only sleeps after five idle minutes: a panel
 * tab left open kept it awake for the whole opening day, and a till screen
 * for the whole night (docs/DATABASE.md "Uyanmalar").
 *
 * A marker is a random token kept in the Data Cache under the table's tag.
 * There is no database read inside: a miss simply makes a new token. Every
 * write to the table expires the tag (src/lib/cache/tags.ts, from the data
 * layer), so the next read makes a new token, and a poll that holds the old
 * one knows to read again. A marker that cannot be read is null, and null
 * always means "read the database": a broken cache costs compute, never a
 * missed order.
 *
 * Markers carry no data. Whatever is read when one moves goes through the
 * normal checks (the account re-read, rule 30). Every panel marker also
 * sits under `live:access`, which every write to the panel accounts
 * expires: a user deactivated, demoted or given a new password moves it
 * too, so the "nothing changed" answer lasts only while no account changed
 * since the full answer that re-read this session's account (the poll
 * cursors are bound to that session, poll-binding.ts). The two markers
 * that are not a panel poll's, LafPOS's order and karaoke signals
 * (`readPosOrdersMarker`, `readPosKaraokeMarker`), sit under `live:orders`
 * and `live:karaoke` alone.
 */

export type ChangeMarkerKind = "orders" | "karaoke" | "invoices";

const MARKER_TAGS: Record<ChangeMarkerKind, readonly string[]> = {
  orders: [TAG_ORDERS, TAG_ACCESS],
  karaoke: [TAG_KARAOKE, TAG_ACCESS],
  // The Faturalar badge (invoiceAttentionSignalAction).
  invoices: [TAG_INVOICES, TAG_ACCESS],
};

/** "<now base36>-<64 random bits base36>" (order-alerts-core `isChangeMarker`). */
export function newChangeMarker(now: number = Date.now()): string {
  return `${now.toString(36)}-${randomBytes(8).readBigUInt64BE().toString(36)}`;
}

/** The current marker of `kind`, or null when the cache cannot say. */
export async function readChangeMarker(
  kind: ChangeMarkerKind,
): Promise<string | null> {
  return readMarker(kind, MARKER_TAGS[kind]);
}

/**
 * LafPOS's order signal (`GET /api/pos/orders/version`, docs/LAFPOS.md):
 * a marker like the others, under `live:orders` alone. Not under
 * `live:access`: LafPOS holds no panel session to re-read, it signs every
 * request with its own key, so an account write has nothing to tell it.
 * Kept out of `ChangeMarkerKind` so that no panel poll can pick a marker
 * that ignores rule 30.
 */
export async function readPosOrdersMarker(): Promise<string | null> {
  return readMarker("pos-orders", [TAG_ORDERS]);
}

/**
 * LafPOS's karaoke signal, the `karaoke` beside `version` in the same
 * answer: under `live:karaoke` alone, for the reason above. A booking made,
 * paid, confirmed, moved or cancelled expires it, and LafPOS then pulls
 * `GET /api/panel/karaoke` (docs/LAFPOS.md).
 */
export async function readPosKaraokeMarker(): Promise<string | null> {
  return readMarker("pos-karaoke", [TAG_KARAOKE]);
}

/**
 * LafPOS's menu marker (`menu` in `GET /api/pos/orders/version`): moves when
 * a menu write expires `pub:menu` (a price or "Tükendi" changed here or from
 * the panel), so the till syncs within its 20-second ask instead of its
 * 15-minute menu poll and does not sell at the old price.
 */
export async function readPosMenuMarker(): Promise<string | null> {
  return readMarker("pos-menu", [TAG_MENU]);
}

/**
 * One branch's panel-menu marker (`panel` in `GET /api/pos/orders/version`,
 * 29 Kas 2026): moves when the köşk's panel (ladmin) says it wrote that
 * branch's menu (`POST /api/panel/menu/mark`, which expires
 * `panelMenuTag(branch)`), and the branch's till then pulls the panel's
 * menu (`GET /api/panel/pos/menu` on ladmin). Under the branch's own tag
 * alone: another branch's mark and every database write leave it as it
 * was. No database read, like the others; null when the cache cannot say.
 */
export async function readPanelMenuMarker(
  branch: string,
): Promise<string | null> {
  return readMarker(`pos-panel-menu-${branch}`, [panelMenuTag(branch)]);
}

/**
 * The app menu's marker (`GET /api/mobile/v1/menu`): moves when a menu item
 * or a branch's "Satışta / Tükendi" is written (`pub:menu`) or the settings
 * are (`pub:site`: the KDV defaults are in the body). The route keeps the
 * body's ETag under it (remembered-read.ts), so "has the menu changed?" is
 * answered 304 without the database; the menu itself is always read live.
 */
export async function readMobileMenuMarker(): Promise<string | null> {
  return readMarker("mobile-menu", [TAG_MENU, TAG_SITE]);
}

/**
 * One branch's view of a LafPOS marker (23 Kas 2026): a digest of what that
 * branch's till would read (its bar screen, its menu), kept under the
 * global marker in the Data Cache.
 *
 * The tags are per table, not per branch: the data layer's write hook knows
 * the table it wrote, not the row's branch (an update goes by id), so
 * `live:orders` moves for every branch's order. Handed out as it is, Marina's
 * till pulled its (unchanged) list after every Tuzla order. Instead, when
 * the global marker has moved, the branch's answer is read once and its
 * digest is the branch's value: it moves only when that branch's answer
 * does. While the global marker stands nothing is read, as before; the read
 * follows a write by at most one poll, while the database is awake from it.
 *
 * `remembered-read.ts`'s rules hold (the marker read first; a digest read
 * within five seconds of the marker's making is answered but not kept), with
 * no hourly round (`hourly: false`). A digest that cannot be read gives the
 * global marker back: the till pulls on every branch's write, as before,
 * never misses its own. A failed read is not retried on every poll: for
 * `BRANCH_MARKER_RETRY_MS` under the same global marker this instance does not
 * read the database (a failing database would otherwise be asked every 20 s by
 * every till). The Data Cache is still asked: a digest another instance kept
 * under that marker is answered, so a till whose polls land on both instances
 * does not see the two values alternate and pull on every poll.
 */
const BRANCH_MARKER_RETRY_MS = 2 * 60_000;
const failedBranchMarkers = new Map<string, number>();

/** The read a resting branch marker hands the Data Cache: never stored. */
class BranchMarkerResting extends Error {
  constructor() {
    super("branch marker resting after a failed read");
  }
}

export async function readBranchMarker(opts: {
  /** Names the entry, with the branch. */
  name: string;
  branch: string;
  /** The global marker, read first. */
  marker: string;
  tags: readonly CacheTag[];
  nowMs: number;
  /** The branch's answer, digested (no personal data: it is cached). */
  digest: () => Promise<string>;
}): Promise<string> {
  const failedKey = `${opts.name}|${opts.branch}|${opts.marker}`;
  const retryAt = failedBranchMarkers.get(failedKey);
  const resting = retryAt !== undefined && opts.nowMs < retryAt;
  try {
    const read = await rememberedRead<string, string>({
      name: opts.name,
      scope: opts.branch,
      marker: opts.marker,
      tags: opts.tags,
      nowMs: opts.nowMs,
      // Resting: only a kept digest answers, the database is not read
      read: resting
        ? () => Promise.reject(new BranchMarkerResting())
        : opts.digest,
      remember: (digest) => (digest ? digest : null),
      hourly: false,
    });
    const value = read.from === "database" ? read.live : read.remembered;
    return typeof value === "string" && value !== "" ? value : opts.marker;
  } catch (err) {
    // Nothing kept and the database not read: the global marker, the two
    // minutes run on from the first failure
    if (resting) return opts.marker;
    // Kept small: an entry is dropped once its two minutes are over (swept
    // here, on the next failure). It holds one entry per name, branch and
    // global marker that failed lately: two names, the branches
    // `chooseBranch` accepts, markers that move only on writes
    for (const [key, at] of failedBranchMarkers) {
      if (at <= opts.nowMs) failedBranchMarkers.delete(key);
    }
    failedBranchMarkers.set(failedKey, opts.nowMs + BRANCH_MARKER_RETRY_MS);
    console.warn(
      `[change-marker] ${opts.name} for ${opts.branch} unread, the global marker stands in: ${err instanceof Error ? err.message : String(err)}`,
    );
    return opts.marker;
  }
}

async function readMarker(
  name: string,
  tags: readonly string[],
): Promise<string | null> {
  if (!presentationCacheEnabled()) return null;
  try {
    const marker = await unstable_cache(
      async () => newChangeMarker(),
      presentationCacheKey(`laf-marker-${name}`),
      { tags: [...tags] },
    )();
    return isChangeMarker(marker) ? marker : null;
  } catch {
    return null;
  }
}

// ── Is the köşk busy? (only the bell's cadence depends on it) ────────────

/**
 * Open now, within the next hour, or closed under half an hour ago: the
 * override first, the posted hours otherwise (`ORDER_ALERT_BUSY_OFFSETS_MIN`).
 * Any branch that takes table orders counts (1 Ara 2026): Marina takes them
 * by its own hours whatever the köşk's override says, so "Kapalı" at Tuzla
 * must not put the bell on its hourly sleep while Marina is open. Each
 * branch's own override counts too (`branchOverrides`, by branch id; DN-site-a):
 * Marina switched to Açık outside its hours keeps the bell awake.
 */
export function busyAt(
  hours: WeeklyHours,
  override: VenueManualOverride,
  nowMs: number,
  branchOverrides: Readonly<Record<string, VenueManualOverride>> = {},
  /** `settings.branchHours`: a branch's week the panel wrote (4 Ara 2026). */
  stored: BranchHoursMap = {},
): boolean {
  // A branch counts when it has hours of its own (written by the panel or
  // the site's line), never by Tuzla's stand-in.
  const others = OTHER_BRANCHES.map((b) =>
    branchHoursView(b.id, hours, stored),
  ).filter((v) => v.weeklyHours !== null);
  return ORDER_ALERT_BUSY_OFFSETS_MIN.some((min) => {
    const at = new Date(nowMs + min * 60_000);
    return (
      isCafeOpenNow(hours, override, at) ||
      others.some((v) =>
        isCafeOpenNow(
          v.weeklyHours as WeeklyHours,
          branchOverrides[v.branch] ?? "auto",
          at,
        ),
      )
    );
  });
}

const cachedBusyInputs = presentationCache(
  "panel-busy-inputs",
  async (): Promise<{
    weeklyHours: WeeklyHours;
    manualOverride: VenueManualOverride;
    branchOverrides: Record<string, VenueManualOverride>;
    branchHours: BranchHoursMap;
  }> => {
    const [settings, overrides] = await Promise.all([
      getSettings(),
      getBranchOverrides([HOME_BRANCH, ...OTHER_BRANCHES.map((b) => b.id)]),
    ]);
    return {
      weeklyHours: settings.weeklyHours,
      manualOverride: overrides[HOME_BRANCH] ?? "auto",
      branchOverrides: overrides,
      branchHours: settings.branchHours,
    };
  },
  [TAG_SITE, TAG_VENUE],
);

/**
 * `busyAt` from the cached hours and overrides, for the "nothing changed"
 * answer. It decides only how soon the bell asks again; whether an app
 * order may be placed is decided live, in `placeAppOrder`. A read that fails
 * answers "busy": a missed sleep costs compute, a missed order costs a guest.
 */
export async function cachedBusyWindow(nowMs: number): Promise<boolean> {
  try {
    const { weeklyHours, manualOverride, branchOverrides, branchHours } =
      await cachedBusyInputs();
    return busyAt(
      weeklyHours,
      manualOverride,
      nowMs,
      branchOverrides,
      branchHours,
    );
  } catch {
    return true;
  }
}
