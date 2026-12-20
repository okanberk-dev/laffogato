import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BaristaConsole } from "@/components/barista/barista-console";
import { BaristaFrame } from "@/components/barista/barista-frame";
import { VerifyNotice } from "@/components/customer/verify-notice";
import Link from "@/components/link";
import { isActiveBarista } from "@/lib/admin/staff-members";
import { getActiveCustomer } from "@/lib/customer/auth";
import { isDbUnreachable } from "@/lib/db/health";
import { BARISTA_PATH } from "@/lib/barista/scan-core";

export const metadata: Metadata = {
  title: "Barista paneli · L'Affogato",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * The barista panel (19 Ara 2026; operator: "lafmobilde nasıl barista
 * tanımlıyorsak burda da barista tanımlayalım ve barista paneli olsun ...
 * barista olan giriş yapınca barista paneline gitsin, qr okutma vs olacağı
 * için önemli").
 *
 * A barista is defined once, for the app and the site alike: a member
 * account the panel has given the till (`staff_members`, /admin/kullanicilar
 * › "Uygulamadan kasa (barista)"); the app reads it as `/me.staff.till`.
 * Signing in on the site with that account lands here (`memberHomePath`),
 * and the desk scans the member's QR with the till's own rules.
 *
 * The page only decides what to draw; the action behind the desk opens the
 * session and the grant again for itself (CLAUDE.md rule 27).
 */
export default async function BaristaPage() {
  const customer = await getActiveCustomer();
  if (!customer) redirect(`/uye/giris?next=${BARISTA_PATH}`);

  let barista = false;
  let unreadable = false;
  try {
    barista = await isActiveBarista(customer.email);
  } catch (err) {
    if (!isDbUnreachable(err)) console.error("[barista] grant unreadable", err);
    unreadable = true;
  }

  const firstName = (customer.name || "").trim().split(/\s+/)[0] ?? "";

  return (
    <BaristaFrame firstName={firstName}>
      <div className="barista-wrap">
        <header className="barista-head">
          <p className="t-label">Kasa · damga</p>
          <h1 className="t-display t-display--xl">Barista paneli</h1>
          {barista && customer.emailVerified ? (
            <p className="t-body barista-lede">
              Üye ödedi ve uygulamadaki QR&apos;ını gösterdi: çerçeveye tut,
              damga düşsün. Kamera okumazsa QR&apos;ın altındaki 8 karakteri
              yaz.
            </p>
          ) : null}
        </header>

        {unreadable ? (
          <section className="barista-panel barista-gate" role="alert">
            <h2 className="t-title">Yetkin şu an okunamadı</h2>
            <p className="t-body">
              Kasa yetkini kontrol edemedik. Birkaç saniye sonra sayfayı
              yenile.
            </p>
            <Link href={BARISTA_PATH} className="btn btn-dark btn-wide">
              Yeniden dene
            </Link>
          </section>
        ) : !barista ? (
          <section className="barista-panel barista-gate">
            <h2 className="t-title">Bu ekran baristalar için</h2>
            <p className="t-body">
              Kasada damga vermek, panelden kasaya atanmış baristaların işidir.
              Yetkiyi yönetim panelinden yönetici verir. Kendi damganı almak
              için uygulamadaki kasa kodunu barista ya da kasaya okut.
            </p>
            <Link href="/uye/hesap" className="btn btn-dark btn-wide">
              Hesabıma dön
            </Link>
          </section>
        ) : !customer.emailVerified ? (
          <section className="barista-panel barista-gate">
            <h2 className="t-title">Önce kendi e-postanı doğrula</h2>
            <p className="t-body">
              Kasa yetkisi e-posta adresine bağlı. Damga verebilmek için
              adresini doğrulaman gerekiyor; doğruladıktan sonra bu sayfayı
              yenile.
            </p>
            <VerifyNotice email={customer.email} compact />
          </section>
        ) : (
          <BaristaConsole />
        )}
      </div>
    </BaristaFrame>
  );
}
