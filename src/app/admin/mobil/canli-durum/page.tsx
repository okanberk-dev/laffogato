import Link from "@/components/link";
import { formatDateTime, PageHeader } from "@/components/admin/forms";
import { Badge } from "@/components/admin/ui";
import { Section } from "@/components/admin/ui/detail";
import { BUTTON } from "@/components/admin/ui/styles";
import { cx } from "@/components/laffogato/cx";
import { requireRole } from "@/lib/admin/auth";
import { DAY_LABELS, DAYS_OF_WEEK, type DayOfWeek } from "@/lib/admin/days";
import { canAccess } from "@/lib/admin/roles";
import { getSettings } from "@/lib/admin/store";
import { hoursLabelFor } from "@/lib/mobile/menu-mapper";
import {
  branchWeeklyHours,
  getBranchOverrides,
  getVenueStatus,
  isCafeOpenNow,
  istanbulClock,
  nextOpenChangeAt,
  ROOM_REPORT_MAX_AGE_MIN,
  VENUE_TIMEZONE,
} from "@/lib/mobile/venue";
import { HOME_BRANCH, branchLabel, siteBranches } from "@/lib/panel/branches";

import { BranchSwitchForm } from "./branch-switch-form";
import { VenueStatusForm } from "./venue-status-form";

export const metadata = { title: "Admin · Canlı durum" };
export const dynamic = "force-dynamic";

const CLOCK = new Intl.DateTimeFormat("tr-TR", {
  timeZone: VENUE_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * When the posted hours next turn the köşk, on the köşk's clock: "Kapanış
 * 23:00", "Açılış yarın 10:00", "Açılış Pazartesi 10:00". Worded without a
 * suffix on the time, so no vowel harmony to get wrong.
 */
function nextChangeText(at: Date | null, openNow: boolean, now: Date): string {
  if (!at) {
    return openNow ? "Önümüzdeki 24 saat açık." : "Önümüzdeki 24 saat kapalı.";
  }
  const day = istanbulClock(at);
  const when =
    day.date === istanbulClock(now).date
      ? ""
      : day.date === istanbulClock(new Date(now.getTime() + 86_400_000)).date
        ? "yarın "
        : `${DAY_LABELS[day.day]} `;
  return `${openNow ? "Kapanış" : "Açılış"} ${when}${CLOCK.format(at)}`;
}

/**
 * The Ortam form's saved line. The app shows the room report for a day
 * (`ROOM_REPORT_MAX_AGE_MIN`, toLiveStatus); an older one, or none, it shows
 * as not reported, and the line says so, so the shift knows a save brings
 * it back.
 */
function roomReportLine(updatedAt: string, now: Date): string {
  const hidden =
    "uygulama Wi-Fi, gürültü, priz ve notu göstermiyor. Kaydedince bir gün boyunca görünür.";
  if (!updatedAt) return `Henüz hiç kaydedilmedi: ${hidden}`;
  const saved = `Son güncelleme: ${formatDateTime(updatedAt)}`;
  const ageMin = (now.getTime() - Date.parse(updatedAt)) / 60_000;
  return ageMin > ROOM_REPORT_MAX_AGE_MIN
    ? `${saved}. Bir günden eski: ${hidden}`
    : saved;
}

function dayHours(
  hours: { open: string; close: string; closed: boolean } | undefined,
): string {
  if (!hours || hours.closed) return "Kapalı";
  return `${hours.open} – ${hours.close}`;
}

/**
 * Live venue panel. Feeds GET /api/mobile/v1/live-status from the
 * `venue_status` rows.
 *
 * Whether a branch is open follows its posted hours on its own (Ayarlar →
 * Saatler for Tuzla, the branch's own hours for another); each branch also
 * has its own manual switch (1 Ara 2026): "Saatlere göre" (the default),
 * "Elle açık" or "Elle kapalı", for an early close or a private night.
 * Tuzla's and Marina's are written separately and neither reaches the
 * other. What the staff enter about the room is the köşk's: Wi-Fi, noise,
 * power, note. The free-table count left on 22 Kas 2026 (the app gets
 * `freeTables: null`).
 *
 * Open to the köşk shift (`venue`, admin UI v2 decision D3).
 */
export default async function AdminVenueStatusPage() {
  const session = await requireRole("venue");
  const canEditHours = canAccess("settings", session.role);
  const branches = siteBranches(process.env);
  const [status, settings, overrides] = await Promise.all([
    getVenueStatus(),
    getSettings(),
    getBranchOverrides(branches),
  ]);
  const now = new Date();
  const today: DayOfWeek = istanbulClock(now).day;
  const branchStates = branches.map((branch) => {
    const hours = branchWeeklyHours(
      branch,
      settings.weeklyHours,
      settings.branchHours,
    );
    const mode = overrides[branch] ?? "auto";
    const open = isCafeOpenNow(hours, mode, now);
    return {
      branch,
      name: branchLabel(branch),
      mode,
      open,
      hoursLine: hoursLabelFor(hours, DAYS_OF_WEEK),
      next: nextOpenChangeAt(hours, mode, now),
    };
  });

  return (
    // A form page at the form width (PAGE_WIDTHS.form).
    <main className="w-full px-4 pt-5 pb-10 sm:px-5 lg:px-6 lg:pt-6 [&>:not(header)]:max-w-3xl">
      <PageHeader
        title="Canlı durum"
        description="Uygulamanın ana sayfasındaki açık/kapalı, Wi-Fi ve gürültü bilgisi."
      />

      <div className="grid gap-4 sm:gap-5">
        <Section
          title="Açık / kapalı"
          description="Her şube kendi çalışma saatlerinden kendiliğinden açılır ve kapanır; gerekirse şubeyi elle açıp kapatabilirsin."
          actions={
            canEditHours ? (
              <Link href="/admin/ayarlar?sekme=hours" className={BUTTON.ghost}>
                Saatleri gör
              </Link>
            ) : null
          }
        >
          <div className="grid gap-4">
            {branchStates.map((b) => (
              <div
                key={b.branch}
                className="rounded-lg bg-[var(--admin-surface-2)] p-4"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <h3 className="text-sm font-semibold text-[var(--admin-text)]">
                    {b.name}
                  </h3>
                  <Badge tone={b.open ? "success" : "neutral"} dot>
                    {b.open ? "Şu an açık" : "Şu an kapalı"}
                  </Badge>
                  <p className="text-sm text-[var(--admin-text-soft)]">
                    {b.mode === "auto"
                      ? `${nextChangeText(b.next, b.open, now)} (saatlere göre)`
                      : b.mode === "open"
                        ? "Elle açık: saatlere bakılmaz."
                        : "Elle kapalı: sipariş almaz."}
                  </p>
                </div>
                <p className="mt-1 text-xs text-[var(--admin-text-mute)]">
                  Çalışma saati: {b.hoursLine}
                </p>
                <BranchSwitchForm
                  branch={b.branch}
                  branchName={b.name}
                  current={b.mode}
                />
              </div>
            ))}
          </div>

          <p className="mt-5 text-xs font-medium text-[var(--admin-text-soft)]">
            {branchLabel(HOME_BRANCH)}: haftalık çalışma saatleri
          </p>
          <ul
            aria-label={`${branchLabel(HOME_BRANCH)}: haftalık çalışma saatleri`}
            className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {DAYS_OF_WEEK.map((day) => {
              const isToday = day === today;
              const hours = settings.weeklyHours[day];
              return (
                <li
                  key={day}
                  aria-current={isToday ? "date" : undefined}
                  className={cx(
                    "flex flex-col gap-0.5 rounded-lg px-3 py-2.5",
                    isToday
                      ? "bg-[var(--admin-inverse)] text-[var(--admin-inverse-ink)]"
                      : "bg-[var(--admin-surface-2)] text-[var(--admin-text)]",
                  )}
                >
                  <span
                    className={cx(
                      "text-xs",
                      isToday
                        ? "text-white/75"
                        : "text-[var(--admin-text-mute)]",
                    )}
                  >
                    {isToday ? "Bugün" : DAY_LABELS[day]}
                  </span>
                  <span
                    className="text-sm font-medium whitespace-nowrap"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {dayHours(hours)}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-[var(--admin-text-mute)]">
            Yukarıdaki hafta, {branchLabel(HOME_BRANCH)} köşkünün saatleridir
            (Asil yönetim panelinden girilir); uygulama ve kafe siparişi bu
            saatleri izler,
            site de aynı saatleri gösterir. Gece yarısını geçen kapanış (ör.
            02:00) önceki günün devamı sayılır. Elle seçim yalnız o şubeyi
            etkiler: Marina’yı kapatmak Tuzla’yı kapatmaz.
          </p>
        </Section>

        <VenueStatusForm
          savedAt={roomReportLine(status.updatedAt, now)}
          defaults={{
            wifi: status.wifi,
            noise: status.noise,
            power: status.power,
            note: status.note,
          }}
        />
      </div>
    </main>
  );
}
