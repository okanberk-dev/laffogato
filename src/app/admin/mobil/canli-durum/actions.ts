"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  actionError,
  actionOk,
  fieldErrorsFromIssues,
  type ActionResult,
} from "@/lib/admin/action-result";
import { logAudit } from "@/lib/admin/audit";
import { requireRole } from "@/lib/admin/auth";
import { isDbUnreachable } from "@/lib/db/health";
import {
  patchVenueStatus,
  setBranchOverride,
  venueRowId,
  VENUE_NOISE_LEVELS,
  VENUE_OVERRIDES,
  VENUE_WIFI_LEVELS,
} from "@/lib/mobile/venue";
import { branchLabel, isBranchId, siteBranches } from "@/lib/panel/branches";

const UNREACHABLE =
  "Veritabanına şu an ulaşılamıyor. Kısa süre içinde tekrar dene.";

/**
 * Whether a branch is open is its own switch, set per branch by
 * `saveBranchOverrideAction` below (1 Ara 2026): "Saatlere göre" (the
 * default, "auto"), "Elle açık" or "Elle kapalı". The Ortam form on this
 * page (Wi-Fi, noise, power, note) does not touch it: saving it used to put
 * the köşk back on "auto" (21 Kas 2026, when the panel had no switch), and
 * would now undo a switch the staff just set. A `manualOverride` posted to
 * THIS action is ignored.
 */

// No table counts (operator, 22 Kas 2026: "boş masa sayısını da kaldır"):
// the app gets `freeTables: null` (lib/mobile/venue.ts toLiveStatus), and a
// posted freeTables / totalTables is ignored.
const fields = z.object({
  wifi: z.enum(VENUE_WIFI_LEVELS, { error: "Wi-Fi seçimi geçersiz." }),
  noise: z.enum(VENUE_NOISE_LEVELS, { error: "Gürültü seçimi geçersiz." }),
  power: z.boolean(),
  note: z.string().trim().max(200, "Not en fazla 200 karakter olabilir."),
});

function refusal(
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey>;
    message: string;
  }>,
): ActionResult {
  // The message is under its field; the line by the button only points
  // there (one announcement, not the same sentence twice).
  const fieldErrors = fieldErrorsFromIssues(issues);
  return actionError(
    Object.keys(fieldErrors).length
      ? "Formdaki uyarıları gider."
      : (issues[0]?.message ?? "Form geçersiz."),
    fieldErrors,
  );
}

/**
 * Rol kapısı burada da açılır: sayfadaki `requireRole` bir Server Action'ı
 * korumaz - action, sayfadan bağımsız çağrılabilen bir POST ucudur.
 *
 * `venue` (owner, manager, staff) saves the form: Wi-Fi, noise, power and
 * the note, one UPDATE of those columns (patchVenueStatus), so nothing else
 * in the row (the köşk's Açık / Kapalı switch included) is touched.
 *
 * Answers with an ActionResult for ActionForm, which posts by hand.
 */
export async function saveVenueStatusAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole("venue");

  const parsed = fields.safeParse({
    wifi: String(formData.get("wifi") ?? "stable"),
    noise: String(formData.get("noise") ?? "medium"),
    power: formData.get("power") === "on",
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) return refusal(parsed.error.issues);

  try {
    const saved = await patchVenueStatus(parsed.data);
    if (!saved) return actionError("Canlı durum kaydedilemedi.");
    await logAudit({
      action: "update",
      entity: "venue_status",
      entityId: "main",
      payload: {
        manualOverride: saved.manualOverride,
        wifi: saved.wifi,
        noise: saved.noise,
        power: saved.power,
      },
    });
  } catch (err) {
    if (isDbUnreachable(err)) return actionError(UNREACHABLE);
    throw err;
  }

  revalidatePath("/admin/mobil/canli-durum");
  return actionOk("Canlı durum kaydedildi. Uygulama 30 saniye içinde görür.");
}

const branchSwitch = z.object({
  branch: z
    .string()
    .refine(
      (b) => isBranchId(b) && siteBranches(process.env).includes(b),
      "Şube geçersiz.",
    ),
  override: z.enum(VENUE_OVERRIDES, { error: "Seçim geçersiz." }),
});

/**
 * One branch's Açık / Kapalı switch (1 Ara 2026): `branch` is a branch the
 * site knows, `override` "auto" (by its posted hours), "open" or "closed".
 * Tuzla's and Marina's are written separately, each by its own form: the
 * form names the branch it was rendered for, and a branch posted that the
 * site does not know is refused before anything is written.
 *
 * Same role gate as the form above (`venue`): the köşk shift may close
 * Marina early for an event, as it may its own.
 */
export async function saveBranchOverrideAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireRole("venue");

  const parsed = branchSwitch.safeParse({
    branch: String(formData.get("branch") ?? ""),
    override: String(formData.get("override") ?? ""),
  });
  if (!parsed.success) return refusal(parsed.error.issues);
  const { branch, override } = parsed.data;

  try {
    const saved = await setBranchOverride(branch, override);
    await logAudit({
      action: "update",
      entity: "venue_status",
      entityId: venueRowId(branch),
      payload: { branch, manualOverride: saved.manualOverride },
    });
  } catch (err) {
    if (isDbUnreachable(err)) return actionError(UNREACHABLE);
    throw err;
  }

  revalidatePath("/admin/mobil/canli-durum");
  const name = branchLabel(branch);
  return actionOk(
    override === "open"
      ? `${name} elle açık. Uygulama 30 saniye içinde görür.`
      : override === "closed"
        ? `${name} elle kapalı: sipariş almaz. Uygulama 30 saniye içinde görür.`
        : `${name} çalışma saatlerine göre. Uygulama 30 saniye içinde görür.`,
  );
}
