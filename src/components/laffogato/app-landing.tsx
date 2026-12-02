import Link from "@/components/link";
import type { SiteImages } from "@/lib/admin/site-images-core";
import {
  isInviteCodeShape,
  normalizeInviteCode,
} from "@/lib/mobile/invite-code";

import { AppBlock } from "./app-block";
import { AppStoreLinks } from "./app-links";
import { InviteCodeCopy } from "./invite-code-copy";
import { PageHero } from "./page-hero";

/**
 * `/uygulama?davet=<KOD>`: the welcome page a friend's shared link opens
 * (LM-S1, 2 Ara 2026). The app's invite screen shares this address with the
 * member's code; the page says what the app is, puts the code in front of
 * the visitor and walks them from the store to the field where the app takes
 * it.
 *
 * A server component; only the copy button is client code. It reads nothing
 * from the database: the settings and photographs arrive from the site's
 * cache through the route (src/app/uygulama/page.tsx).
 */

/**
 * The code in `?davet=`, in the form the app's field and the server accept
 * ("laf-abc12" becomes "LAF-ABC12"), or "" for anything that is not one.
 *
 * It is the same normalizer and shape check `POST /invite/claim` uses, so a
 * code the page shows is a code the app takes. The raw value is cut first so
 * an enormous query cannot reach them, and a value that is not a code draws
 * no block and no error: the page is simply the app's page.
 */
export function inviteCodeFromParam(
  raw: string | string[] | undefined,
): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== "string") return "";
  const code = normalizeInviteCode(first.slice(0, 40));
  return isInviteCodeShape(code) ? code : "";
}

/** "15000" kuruş: "150 TL" (a fraction only when there is one). */
function lira(minor: number): string {
  const value = (minor / 100).toLocaleString("tr-TR", {
    maximumFractionDigits: 2,
  });
  return `${value} TL`;
}

export function AppLanding({
  inviteCode,
  inviteMinOrderMinor,
  inviteRewardCap,
  stampTarget,
  courierEnabled,
  tableOrderEnabled,
  pickupMinutes,
  images,
}: {
  /** A valid, normalized code (`inviteCodeFromParam`), or "". */
  inviteCode: string;
  /** What the server asks of the friend's first cafe order (kuruş). */
  inviteMinOrderMinor: number;
  /** How many invites may reward one inviter, ever (the server's cap). */
  inviteRewardCap: number;
  stampTarget: number;
  courierEnabled: boolean;
  /** Mobil → Ayarlar → Masaya sipariş. */
  tableOrderEnabled: boolean;
  pickupMinutes: number;
  images?: SiteImages;
}) {
  return (
    <>
      <PageHero
        title="L'Affogato uygulaması"
        lede="Menüyü gez, siparişini ver, uygulamada öde. Kafe siparişlerin damga toplar, kartın dolunca içecek bizden."
      >
        <AppStoreLinks className="app-landing-store" />
      </PageHero>
      {inviteCode ? (
        <InviteSection
          code={inviteCode}
          minOrderMinor={inviteMinOrderMinor}
          rewardCap={inviteRewardCap}
        />
      ) : null}
      <AppBlock
        stampTarget={stampTarget}
        courierEnabled={courierEnabled}
        tableOrderEnabled={tableOrderEnabled}
        pickupMinutes={pickupMinutes}
        images={images}
        showStore={false}
      />
    </>
  );
}

/**
 * The code, then three steps. The wording of the last step is the app's own
 * (lafmobil `src/i18n/screens/invite.ts`, `account.ts`): the Profil tab's
 * "Arkadaşını davet et" row opens the screen whose field is "Davet kodun
 * mu var?" and whose button is "Kodu kullan".
 *
 * The promise is the server's and the Ödül Programı Kuralları' (madde 17):
 * the friend's first paid cafe order, goods at least the minimum, courier
 * fee not counted. The friend gets a free drink; the inviter gets one too
 * only while fewer than the cap of their invites have been rewarded
 * (`rewardInviteOnFirstPaidOrder`), so the sentence says so instead of
 * promising "both of you". The minimum and the cap are the server's
 * constants, passed in.
 */
function InviteSection({
  code,
  minOrderMinor,
  rewardCap,
}: {
  code: string;
  minOrderMinor: number;
  rewardCap: number;
}) {
  const min = lira(minOrderMinor);
  return (
    <section className="section invite-landing" aria-labelledby="invite-title">
      <div className="wrap invite-landing-grid">
        <div className="invite-landing-copy">
          <p className="t-label t-muted">Davet</p>
          <h2 id="invite-title" className="t-display">
            Arkadaşının davet kodu
          </h2>
          <p className="t-body">
            Kodu uygulamada gir. Ürün tutarı en az {min} olan ilk ödenmiş kafe
            siparişinden sonra sana bir ücretsiz içecek kuponu tanımlanır; davet
            eden arkadaşına da, davet sınırı dolmadıysa.
          </p>
          <div className="invite-ticket">
            <p className="invite-code t-display t-display--xl tabular">
              {code}
            </p>
            <InviteCodeCopy code={code} />
          </div>
        </div>
        <ol className="invite-steps" role="list">
          <li>
            <span className="invite-steps-n t-label" aria-hidden="true">
              01
            </span>
            <div>
              <h3 className="t-title">Uygulamayı indir</h3>
              <p className="t-body">
                L&rsquo;Affogato uygulamasını telefonuna indir; mağaza düğmeleri
                sayfanın başında.
              </p>
            </div>
          </li>
          <li>
            <span className="invite-steps-n t-label" aria-hidden="true">
              02
            </span>
            <div>
              <h3 className="t-title">Üye ol</h3>
              <p className="t-body">
                Uygulamada üye ol. Kod, henüz ödemesi tamamlanmış siparişi
                olmayan hesapta girilir; siparişini vermeden önce gir.
              </p>
            </div>
          </li>
          <li>
            <span className="invite-steps-n t-label" aria-hidden="true">
              03
            </span>
            <div>
              <h3 className="t-title">Kodu uygulamada gir</h3>
              <p className="t-body">
                Profil sekmesinde &ldquo;Arkadaşını davet et&rdquo;i aç,
                &ldquo;Davet kodun mu var?&rdquo; alanına kodu yaz ve
                &ldquo;Kodu kullan&rdquo;a dokun.
              </p>
            </div>
          </li>
        </ol>
        <p className="t-small t-muted invite-landing-terms">
          Ürün tutarı indirim düşüldükten sonraki tutardır; kurye ücreti ve
          mağaza (kargo) siparişleri sayılmaz. Kod bir kez girilir, kimse kendi
          kodunu kullanamaz. Davet eden en fazla {rewardCap} davet için ödül
          alır. Ayrıntı:{" "}
          <Link className="link-u" href="/hukuk/odul-programi">
            Ödül Programı Kuralları
          </Link>
          , 17. madde.
        </p>
      </div>
    </section>
  );
}
