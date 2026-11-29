"use server";

import { revalidatePath } from "next/cache";

import {
  actionError,
  actionOk,
  fieldErrorsFromIssues,
  type ActionResult,
} from "@/lib/admin/action-result";
import { safeAudit } from "@/lib/admin/audit";
import { requireRole } from "@/lib/admin/auth";
import {
  disconnectParasut,
  productionOAuthDeps,
  saveConnectionSettings,
} from "@/lib/invoice/oauth";
import { connectionSettingsInput } from "@/lib/invoice/oauth-core";
import { INVOICES_PATH } from "@/lib/invoice/panel-core";
import { branchLabel, siteBranches } from "@/lib/panel/branches";

// Faturalar › Paraşüt bağlantısı (docs/EARSIV.md §1). Every export here is a
// public POST endpoint (CLAUDE.md rule 27): each one checks the session and
// the `invoices` role itself. Nothing here answers, logs or audits a secret
// or a token: the audit rows carry the branch and which fields changed.
// Starting a connection and Paraşüt's return are route handlers beside this
// file (parasut/baglan, parasut/geri).

/** "Kaydet": a branch's Client ID, Client Secret and company number. */
export async function saveParasutSettingsAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireRole("invoices");
  const parsed = connectionSettingsInput.safeParse({
    branch: String(formData.get("branch") ?? ""),
    clientId: String(formData.get("clientId") ?? ""),
    clientSecret: String(formData.get("clientSecret") ?? ""),
    companyId: String(formData.get("companyId") ?? ""),
  });
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? "Form geçersiz.",
      fieldErrorsFromIssues(parsed.error.issues),
    );
  }
  const r = await saveConnectionSettings(
    parsed.data,
    session.email,
    await productionOAuthDeps(),
  );
  if (!r.ok) {
    return actionError(r.error, r.field ? { [r.field]: r.error } : undefined);
  }
  const branch = parsed.data.branch;
  await safeAudit({
    action: "update",
    entity: "invoice",
    entityId: `parasut:${branch}`,
    actor: session.email,
    payload: {
      event: "parasut_settings",
      branch,
      // Names only: never a value.
      changed: r.changed,
      removed: r.removed,
      disconnected: r.disconnected,
    },
  });
  revalidatePath(INVOICES_PATH);
  const label = branchLabel(branch);
  if (r.removed) {
    return actionOk(
      `${label} şubesinin kendi Paraşüt ayarları silindi; faturaları ana şubenin hesabından kesilir.`,
    );
  }
  if (r.disconnected) {
    return actionOk(
      `Kaydedildi. Uygulama bilgisi değiştiği için ${label} şubesinin bağlantısı düştü: "Paraşüt hesabını bağla" ile yeniden bağla.`,
      "warning",
    );
  }
  return actionOk(
    r.changed.length > 0
      ? `Kaydedildi. Sıradaki adım: "Paraşüt hesabını bağla".`
      : "Değişiklik yok.",
  );
}

/** "Bağlantıyı kes": the branch's session goes, its settings stay. */
export async function disconnectParasutAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const session = await requireRole("invoices");
  const branch = String(formData.get("branch") ?? "").trim();
  if (!siteBranches(process.env).includes(branch)) {
    return actionError("Şube tanınmıyor; sayfayı yenileyip tekrar dene.");
  }
  await disconnectParasut(branch, await productionOAuthDeps());
  await safeAudit({
    action: "update",
    entity: "invoice",
    entityId: `parasut:${branch}`,
    actor: session.email,
    payload: { event: "parasut_disconnected", branch },
  });
  revalidatePath(INVOICES_PATH);
  return actionOk(
    `${branchLabel(branch)} şubesinin Paraşüt bağlantısı kesildi. Paraşüt'teki izni de kaldırmak için: Paraşüt › Profilim › Uygulama Entegrasyonları › Durdur.`,
    "warning",
  );
}
