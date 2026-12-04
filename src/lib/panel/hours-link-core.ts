// Pure (no server-only, no database): the signed hours route's wire
// (`GET` / `POST /api/panel/hours`, 4 Dec 2026; docs/PANEL-HOURS.md).
//
// The köşk's panel (lafmaliyet) keeps a branch's settings; a branch's
// opening hours live on the site, which takes the orders by them. The panel
// reads every branch's week and writes one branch's week at a time, signed
// with the panel's key (`KARAOKE_SYNC_SECRET`); LafPOS's key is refused.

import type { WeeklyHours } from "@/lib/admin/days";
import {
  parseWeeklyHours,
  type BranchHoursSource,
  type BranchHoursView,
} from "@/lib/mobile/branch-hours";

/** The wire's version: a reader checks it before trusting the shape. */
export const PANEL_HOURS_VERSION = 1;

/** A week is ~600 bytes; anything far larger is not a week. */
export const PANEL_HOURS_MAX_BODY_BYTES = 8 * 1024;

/** Who the panel says made the change, kept short in the audit row. */
export const PANEL_HOURS_ACTOR_MAX = 80;

/** One branch's hours on the wire. */
export interface PanelHoursItem {
  branch: string;
  /** The week the branch goes by; null only when `source` is "none". */
  weeklyHours: WeeklyHours | null;
  /**
   * "settings": Tuzla's (`settings.weeklyHours`, written only by this
   * route; Ayarlar › Saatler shows it read-only); "panel": the
   * week this route wrote; "site": the site's line in its code (Marina
   * 10:00 - 23:00) while none was written; "none": the site knows no hours
   * for it (its table orders then go by Tuzla's posted hours).
   */
  source: BranchHoursSource;
  /** The one line the site and the app print ("Her gün 10:00 - 23:00"). */
  label: string;
  /** When this route wrote it ("panel" only), else "". */
  updatedAt: string;
}

export function panelHoursItem(
  view: BranchHoursView,
  label: string,
): PanelHoursItem {
  return {
    branch: view.branch,
    weeklyHours: view.weeklyHours,
    source: view.source,
    label,
    updatedAt: view.updatedAt,
  };
}

export type PanelHoursWrite =
  | {
      ok: true;
      /** The week to set; null: back to the site's default (not Tuzla). */
      weeklyHours: WeeklyHours | null;
      actor: string;
    }
  | { ok: false; field: string };

/**
 * The body of a write, its `branch` already split off (`splitBranch`):
 * `{ weeklyHours: {mon…sun} | null, actor?: string }`, nothing else.
 */
export function parsePanelHoursWrite(raw: unknown): PanelHoursWrite {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, field: "body" };
  }
  const r = raw as Record<string, unknown>;
  for (const key of Object.keys(r)) {
    if (key !== "weeklyHours" && key !== "actor") {
      return { ok: false, field: key };
    }
  }
  if (r.actor !== undefined && typeof r.actor !== "string") {
    return { ok: false, field: "actor" };
  }
  const actor =
    (typeof r.actor === "string" ? r.actor.trim() : "").slice(
      0,
      PANEL_HOURS_ACTOR_MAX,
    ) || "panel";
  if (!("weeklyHours" in r)) return { ok: false, field: "weeklyHours" };
  if (r.weeklyHours === null) return { ok: true, weeklyHours: null, actor };
  const week = parseWeeklyHours(r.weeklyHours);
  if (!week.ok) return { ok: false, field: week.field };
  return { ok: true, weeklyHours: week.weeklyHours, actor };
}
