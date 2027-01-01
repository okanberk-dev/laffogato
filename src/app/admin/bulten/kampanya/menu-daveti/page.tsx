import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { BackLink } from "@/components/admin/back-link";
import {
  Card,
  Checkbox,
  Field,
  formatDateTime,
  PageHeader,
  Select,
} from "@/components/admin/forms";
import { EYEBROW, MONO_STYLE } from "@/components/admin/ui/styles";
import Link from "@/components/link";
import { requireRole } from "@/lib/admin/auth";
import { campaignAudienceCount } from "@/lib/admin/campaign-mail";
import {
  campaignServerVars,
  listCampaignEmails,
  previewCampaignEmail,
} from "@/lib/email/campaigns";
import {
  buildMenuInvite,
  getMenuInviteSettings,
  MENU_INVITE_AUDIENCE,
  MENU_INVITE_TEMPLATE,
} from "@/lib/email/menu-invite";
import {
  MENU_INVITE_WEEKS,
  MENU_INVITE_WEEKS_LABELS,
  upcomingMenuInviteTurn,
} from "@/lib/email/menu-invite-core";
import { iysSendGate } from "@/lib/iys/gate";
import { istanbulClock } from "@/lib/mobile/venue";
import { guideDayLabel } from "@/lib/seo/guide-dates";

import { saveMenuInviteAction, sendMenuInviteTestAction } from "../actions";
import { CampaignTestForm } from "../campaign-mail-controls";

export const metadata = { title: "Admin · Menü daveti" };
export const dynamic = "force-dynamic";

const LIST_PATH = "/admin/bulten/kampanya";
const DT = "text-[var(--admin-text-soft)]";
const NOTE = "mt-3 text-xs text-[var(--admin-text-soft)]";
const TEXT_LINK =
  "text-[var(--admin-primary)] underline underline-offset-4 hover:text-[var(--admin-primary-hover)]";

/** The automatic menu invitation: its switch, its next turn, its preview. */
export default async function MenuInvitePage() {
  const session = await requireRole("newsletter");
  const now = new Date();
  const today = istanbulClock(now).date;
  const [settings, campaigns, count, gate] = await Promise.all([
    getMenuInviteSettings(),
    listCampaignEmails(),
    campaignAudienceCount(MENU_INVITE_AUDIENCE, MENU_INVITE_TEMPLATE),
    iysSendGate(now),
  ]);
  const sent = campaigns.filter((c) => c.template === MENU_INVITE_TEMPLATE);
  const last = sent[0];

  const turn = upcomingMenuInviteTurn(
    today,
    settings.everyWeeks,
    sent.filter((c) => c.status !== "draft").map((c) => c.id),
  );

  const fields = await buildMenuInvite(turn.index, now);
  const preview = fields
    ? previewCampaignEmail(
        { template: MENU_INVITE_TEMPLATE, fields },
        { name: "Örnek Üye" },
        await campaignServerVars(MENU_INVITE_TEMPLATE),
      )
    : null;

  return (
    <main className="w-full px-4 pt-5 pb-10 sm:px-5 lg:px-6 lg:pt-6">
      <BackLink href={LIST_PATH}>Kampanyalar</BackLink>
      <PageHeader
        title="Menü daveti"
        description="Ticari e-posta izni olan üyelere ve bülten abonelerine, o günkü menüden dört ürünle kendiliğinden giden davet."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_360px] lg:items-start">
        <Card>
          <h2 className={`mb-3 ${EYEBROW}`} style={MONO_STYLE}>
            Önizleme
          </h2>
          {preview ? (
            <>
              <p className="mb-3 text-sm">
                <span className={DT}>Konu:</span> {preview.subject}
              </p>
              {/* Sandboxed, as the campaign page's own preview. */}
              <iframe
                title="Menü daveti önizleme"
                srcDoc={preview.html}
                sandbox=""
                referrerPolicy="no-referrer"
                className="h-[900px] w-full rounded-lg border border-[var(--admin-border)] bg-white"
              />
              <p className={NOTE}>
                Ürünler, fotoğraflar ve fiyatlar gönderim günü menüden yeniden
                okunur.
              </p>
            </>
          ) : (
            <p role="alert" className="text-sm text-[var(--admin-warning)]">
              Menüde fotoğrafı ve fiyatı olan dört kalem yok; davet bu hâlde
              gitmez.
            </p>
          )}
        </Card>

        <aside className="order-first grid gap-4 lg:sticky lg:top-6 lg:order-last">
          <Card>
            <h2 className={`mb-3 ${EYEBROW}`} style={MONO_STYLE}>
              Ayar
            </h2>
            <ActionForm action={saveMenuInviteAction} className="grid gap-4">
              <Checkbox
                name="enabled"
                label="Kendiliğinden gönder"
                defaultChecked={settings.enabled}
              />
              <Field label="Sıklık">
                <Select
                  name="everyWeeks"
                  defaultValue={String(settings.everyWeeks)}
                >
                  {MENU_INVITE_WEEKS.map((w) => (
                    <option key={w} value={w}>
                      {MENU_INVITE_WEEKS_LABELS[w]}
                    </option>
                  ))}
                </Select>
              </Field>
              <SubmitButton>Kaydet</SubmitButton>
            </ActionForm>
          </Card>

          <Card>
            <h2 className={`mb-3 ${EYEBROW}`} style={MONO_STYLE}>
              Durum
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className={DT}>Sıradaki</dt>
              <dd>
                {settings.enabled
                  ? `${guideDayLabel(turn.day, { weekday: true })}, 15:00`
                  : "Kapalı"}
              </dd>
              <dt className={DT}>Kitle</dt>
              <dd>{count === null ? "Sayılamadı" : `${count} adres`}</dd>
              <dt className={DT}>Son gönderim</dt>
              <dd>
                {last ? (
                  <Link href={`${LIST_PATH}/${last.id}`} className={TEXT_LINK}>
                    {formatDateTime(last.queuedAt || last.createdAt)}
                  </Link>
                ) : (
                  "Henüz yok"
                )}
              </dd>
            </dl>
            {!gate.fresh && (
              <p
                role="alert"
                className="mt-3 text-xs text-[var(--admin-warning)]"
              >
                {gate.message}{" "}
                <Link href="/admin/iys" className={TEXT_LINK}>
                  İYS sayfasını aç
                </Link>
              </p>
            )}
            <p className={NOTE}>
              Perşembe günü engel varsa (İYS kontrolü eski, son iki günde başka
              kampanya gitmiş) pazara kadar her gün yeniden dener, sonra o
              sırayı atlar.
            </p>
          </Card>

          <Card>
            <h2 className={`mb-3 ${EYEBROW}`} style={MONO_STYLE}>
              Test
            </h2>
            <CampaignTestForm
              action={sendMenuInviteTestAction}
              defaultTo={session.email}
            />
          </Card>
        </aside>
      </div>
    </main>
  );
}
