import { Card, PageHeader, formatDateTime } from "@/components/admin/forms";
import {
  ActionMenu,
  ActionMenuLink,
  ActionMenuSeparator,
  Badge,
  BUTTON,
  ConfirmButton,
  EmptyState,
  PageShell,
} from "@/components/admin/ui";
import Link from "@/components/link";
import { requireRole } from "@/lib/admin/auth";
import {
  campaignAudienceCounts,
  campaignAudienceKey,
} from "@/lib/admin/campaign-mail";
import {
  CAMPAIGN_MAIL_AUDIENCE_LABELS,
  CAMPAIGN_MAIL_TEMPLATE_LABELS,
} from "@/lib/admin/campaign-mail-schema";
import { listCampaignEmails } from "@/lib/email/campaigns";
import { getMenuInviteSettings } from "@/lib/email/menu-invite";
import { MENU_INVITE_WEEKS_LABELS } from "@/lib/email/menu-invite-core";

import { deleteCampaignMailAction, sendCampaignMailAction } from "./actions";
import { CampaignSendForm } from "./campaign-mail-controls";
import { CampaignStatusPill, canSendCampaign } from "./campaign-status";

export const metadata = { title: "Admin · Kampanya e-postası" };
export const dynamic = "force-dynamic";
// "Gönder" on this page hands the batches to `after()`, which runs for the
// route's max duration; the runner itself stops at 240 s (campaign-mail.ts).
export const maxDuration = 300;

const LIST_PATH = "/admin/bulten/kampanya";

export default async function CampaignMailListPage() {
  await requireRole("newsletter");
  const [rows, invite] = await Promise.all([
    listCampaignEmails(),
    getMenuInviteSettings(),
  ]);

  // One dry count per distinct (audience, preference) among the rows that can
  // be sent from here - the confirm on "Gönder" quotes it. Two campaigns to
  // the same audience share a number, not a second query; the others are
  // asked at once.
  const counts = await campaignAudienceCounts(
    rows.filter((c) => canSendCampaign(c.status)),
  );

  return (
    <PageShell width="list">
      <PageHeader
        title="Kampanyalar"
        description="Rıza vermiş üyelere ve abonelere giden ticari e-postalar."
        help={
          <p>
            Taslak → test → gönder; gönderim arka planda parti parti çıkar,
            eksik kalan partileri günlük görev tamamlar.
          </p>
        }
        primary={{ href: `${LIST_PATH}/yeni`, label: "Yeni kampanya" }}
      />

      <Card className="mb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm">
            <span className="font-medium">Menü daveti</span>{" "}
            <span className="text-[var(--admin-text-soft)]">
              {invite.enabled
                ? `kendiliğinden gidiyor: ${MENU_INVITE_WEEKS_LABELS[invite.everyWeeks].toLocaleLowerCase("tr-TR")}, menüden dört ürünle.`
                : "kapalı."}
            </span>
          </p>
          <Link href={`${LIST_PATH}/menu-daveti`} className={BUTTON.ghost}>
            Ayar ve önizleme
          </Link>
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          title="Henüz kampanya yok."
          description="Yayına giren bir mobil gönderi de burada bir kampanya olarak görünür."
          action={
            <Link href={`${LIST_PATH}/yeni`} className={BUTTON.ghost}>
              Yeni kampanya
            </Link>
          }
        />
      ) : (
        <div className="grid gap-3">
          {rows.map((c) => {
            const sendable = canSendCampaign(c.status);
            const count =
              counts.get(campaignAudienceKey(c.audience, c.template)) ?? null;
            const audienceLabel =
              CAMPAIGN_MAIL_AUDIENCE_LABELS[c.audience] ?? c.audience;
            return (
              <Card key={c.id}>
                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge>
                        {CAMPAIGN_MAIL_TEMPLATE_LABELS[c.template] ??
                          c.template}
                      </Badge>
                      <CampaignStatusPill status={c.status} />
                    </div>
                    <p className="truncate font-medium text-[var(--admin-text)]">
                      <Link
                        href={`${LIST_PATH}/${c.id}`}
                        className="underline-offset-4 hover:text-[var(--admin-primary)] hover:underline"
                      >
                        {c.subject || "(başlıksız)"}
                      </Link>
                    </p>
                    <p className="text-sm text-[var(--admin-text-soft)]">
                      {audienceLabel}
                    </p>
                    {/* The failure count is real information: soft ink
                        (8.88:1), not the palette's light grey (2.59:1; PEO-10). */}
                    <p className="mt-1 text-xs text-[var(--admin-text-soft)]">
                      {c.status === "draft" ? (
                        c.scheduledAt ? (
                          `${formatDateTime(c.scheduledAt)} için zamanlandı`
                        ) : (
                          "Henüz kuyruğa alınmadı"
                        )
                      ) : (
                        <span>
                          {c.total} alıcı · {c.sentCount} gönderildi ·{" "}
                          <span
                            className={
                              c.failedCount > 0
                                ? "text-[var(--admin-danger-ink)]"
                                : undefined
                            }
                          >
                            {c.failedCount} başarısız
                          </span>
                        </span>
                      )}
                      {c.createdAt ? ` · ${formatDateTime(c.createdAt)}` : ""}
                      {c.createdBy ? ` · ${c.createdBy}` : ""}
                    </p>
                    {c.sourcePostId && (
                      <p className="mt-1 text-xs text-[var(--admin-text-soft)]">
                        Mobil gönderiden:{" "}
                        <Link
                          href={`/admin/mobil/gonderiler/${c.sourcePostId}`}
                          className="text-[var(--admin-primary)] underline underline-offset-4"
                        >
                          {c.sourcePostId}
                        </Link>
                      </p>
                    )}
                    {c.lastError && (
                      <p className="mt-1 text-xs break-words text-[var(--admin-danger-ink)]">
                        {c.lastError}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    {sendable && (
                      <CampaignSendForm
                        action={sendCampaignMailAction.bind(null, c.id)}
                        audienceCount={count}
                        audienceLabel={audienceLabel}
                        label={
                          c.status === "failed" ? "Yeniden gönder" : "Gönder"
                        }
                      />
                    )}
                    <ActionMenu
                      label={`${c.subject || "Başlıksız kampanya"} işlemleri`}
                    >
                      <ActionMenuLink href={`${LIST_PATH}/${c.id}`}>
                        {c.status === "draft" ? "Düzenle" : "Ayrıntı"}
                      </ActionMenuLink>
                      {c.status === "draft" && (
                        <>
                          <ActionMenuSeparator />
                          <ConfirmButton
                            action={deleteCampaignMailAction}
                            hidden={{ id: c.id }}
                            label="Sil"
                            ariaLabel={`Sil: ${c.subject || "başlıksız taslak"}`}
                            variant="menuDanger"
                            title="Taslak silinsin mi?"
                            description="Taslak kalıcı olarak silinir. Kuyruğa alınmış ya da gönderilmiş bir kampanya silinmez."
                          />
                        </>
                      )}
                    </ActionMenu>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
