import "server-only";

import { getSettings, listMenuForCustomerLive } from "@/lib/admin/store";
import { getDb, TABLES } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import { iysSendGate } from "@/lib/iys/gate";
import { istanbulClock } from "@/lib/mobile/venue";

import {
  countCampaignAudience,
  createCampaignEmail,
  getCampaignEmail,
  prefForTemplate,
  queueCampaignEmail,
  updateCampaignEmail,
  type CampaignAudience,
} from "./campaigns";
import {
  menuInviteCampaignId,
  menuInviteFields,
  menuInviteInstant,
  menuInviteIsNear,
  menuInviteTurn,
  nextMenuInviteTurn,
  normalizeMenuInvite,
  pickMenuInviteItems,
  upcomingMenuInviteTurn,
  type MenuInviteSettings,
} from "./menu-invite-core";

/**
 * The reading half of the menu invitation (menu-invite-core.ts): once a day,
 * from /api/cron/campaign-emails (15:00 in Tuzla), before that run's sender.
 *
 *   • TETİKLEYİCİ: the turn's Thursday (or the three days after it, when
 *     that Thursday was blocked), if the panel's switch is on.
 *   • İZİN SINIFI: commercial. It goes through `queueCampaignEmail`, so the
 *     audience is the database's own rule (members with marketing consent
 *     and newsletter subscribers, each ONAY in İYS, no suppressed address)
 *     and every message carries the one-click way out. Nothing leaves while
 *     the İYS refusal check is older than three business days.
 *   • IDEMPOTENCY: the campaign's id is the turn's day. A second run, a
 *     retry or two runs at once meet the same primary key.
 *
 * The menu is read live, not from the site's cache: the prices in the
 * message are the ones in force the minute it is queued.
 */

/** A mail client cannot reach a preview host (templates/README.md "Görseller"). */
const MAIL_ORIGIN = "https://laffogato.net";
export const MENU_INVITE_TEMPLATE = "menu-davet" as const;
export const MENU_INVITE_AUDIENCE: CampaignAudience = "both";
const MENU_INVITE_AUTHOR = "Menü daveti (otomatik)";
/** No invitation within two days of another campaign. */
const QUIET_MS = 48 * 60 * 60_000;

export type MenuInviteOutcome =
  | { status: "off" }
  | { status: "not-due"; next: string }
  | { status: "done"; id: string }
  /** The İYS refusal check is stale: nothing written, tomorrow tries again. */
  | { status: "iys-stale"; message: string }
  /** Another campaign went out in the last two days. */
  | { status: "busy" }
  | { status: "no-audience" }
  /** Fewer than four items with a photo and a price. */
  | { status: "no-items" }
  | { status: "queued"; id: string; total: number };

/** What the invitation would say with today's menu, or null (no four items). */
export async function buildMenuInvite(
  index: number,
  now: Date,
): Promise<Record<string, string> | null> {
  const items = pickMenuInviteItems(await listMenuForCustomerLive(), index);
  return items
    ? menuInviteFields(items, {
        origin: MAIL_ORIGIN,
        today: istanbulClock(now).date,
      })
    : null;
}

export async function getMenuInviteSettings(): Promise<MenuInviteSettings> {
  return normalizeMenuInvite((await getSettings()).menuInvite);
}

/** Whether another campaign was queued inside the quiet window. */
async function otherCampaignSince(
  sinceIso: string,
  ownId: string,
): Promise<boolean> {
  const { data, error } = await getDb()
    .from(TABLES.campaignEmails)
    .select("id")
    .gte("queuedAt", sinceIso)
    .neq("id", ownId)
    .limit(1);
  if (error)
    raiseDbError("otherCampaignSince", error, error.code === "" ? 0 : 400);
  return ((data as unknown[] | null) ?? []).length > 0;
}

/** Queues the turn's invitation when one is due. The caller's sender runs it. */
export async function runMenuInvite(
  now: Date = new Date(),
): Promise<MenuInviteOutcome> {
  const settings = await getMenuInviteSettings();
  if (!settings.enabled) return { status: "off" };

  const today = istanbulClock(now).date;
  const turn = menuInviteTurn(today, settings.everyWeeks);
  if (!turn) {
    return {
      status: "not-due",
      next: nextMenuInviteTurn(today, settings.everyWeeks).day,
    };
  }
  const id = menuInviteCampaignId(turn.day);
  const existing = await getCampaignEmail(id);
  if (existing && existing.status !== "draft") return { status: "done", id };

  // Asked before anything is written: a blocked day leaves no draft behind.
  const gate = await iysSendGate(now);
  if (!gate.fresh) return { status: "iys-stale", message: gate.message };
  const since = new Date(now.getTime() - QUIET_MS).toISOString();
  if (await otherCampaignSince(since, id)) return { status: "busy" };
  const audience = await countCampaignAudience(
    MENU_INVITE_AUDIENCE,
    prefForTemplate(MENU_INVITE_TEMPLATE),
  );
  if (audience === 0) return { status: "no-audience" };
  const fields = await buildMenuInvite(turn.index, now);
  if (!fields) return { status: "no-items" };

  const input = {
    template: MENU_INVITE_TEMPLATE,
    audience: MENU_INVITE_AUDIENCE,
    fields,
    createdBy: MENU_INVITE_AUTHOR,
  };
  // A draft under this id is a run that stopped between the two writes: it
  // gets today's prices and goes on.
  if (existing) await updateCampaignEmail(id, input);
  else await createCampaignEmail({ ...input, id });
  const { total } = await queueCampaignEmail(id);
  return { status: "queued", id, total };
}

/**
 * The day of an invitation that will not leave unless somebody makes the İYS
 * check first, or null. The check is done by hand and holds three business
 * days: without this line on the dashboard a turn would pass in silence.
 * Most days it is one settings read and a date.
 */
export async function menuInviteNeedsIysCheck(
  now: Date = new Date(),
): Promise<string | null> {
  const settings = await getMenuInviteSettings();
  if (!settings.enabled) return null;
  const today = istanbulClock(now).date;
  const open = menuInviteTurn(today, settings.everyWeeks);
  const row = open && (await getCampaignEmail(menuInviteCampaignId(open.day)));
  const turn = upcomingMenuInviteTurn(
    today,
    settings.everyWeeks,
    row && row.status !== "draft" ? [row.id] : [],
  );
  if (!menuInviteIsNear(turn.day, today)) return null;
  const at = menuInviteInstant(turn.day);
  const gate = await iysSendGate(at > now ? at : now);
  return gate.fresh ? null : turn.day;
}
