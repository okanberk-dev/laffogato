import Image from "next/image";

import { siteImage, type SiteImages } from "@/lib/admin/site-images-core";
import {
  STAMP_MIN_ORDER_MINOR,
  STAMP_STEP_MINOR,
} from "@/lib/mobile/loyalty-core";

import { AppStoreLinks } from "./app-links";
import { AppPhones, TableOrderBand } from "./app-showcase";
import { canOptimizeImage } from "./local-image";

/**
 * The app, as the reference shows its subscriptions: the pitch and its
 * button on the left, three ruled points under it, three phones beside
 * (app-showcase.tsx), then the table-order band with the section's
 * photograph.
 * Only what the app does: table and pickup ordering (the courier only while
 * Mobil → Ayarlar offers it), the stamp card at the panel's target, order
 * stages.
 */
export function AppBlock({
  stampTarget,
  courierEnabled,
  tableOrderEnabled,
  pickupMinutes,
  images,
  showStore = true,
}: {
  stampTarget: number;
  courierEnabled: boolean;
  /** Mobil → Ayarlar → Masaya sipariş. Off: no table line, phone or band. */
  tableOrderEnabled: boolean;
  pickupMinutes: number;
  images?: SiteImages;
  /** `false` leaves the store buttons out: the page already shows them
      above (the /uygulama opener). */
  showStore?: boolean;
}) {
  // The stamp rule as loyalty-core counts it: one stamp per started step
  // from the minimum up (₺140-₺320 one, up to ₺640 two), app cafe orders
  // only. The same sentence as the campaigns page.
  const min = Math.round(STAMP_MIN_ORDER_MINOR / 100);
  const step = Math.round(STAMP_STEP_MINOR / 100);
  const points = [
    ...(tableOrderEnabled
      ? [
          {
            title: "Masadan sipariş",
            body: "Masandaki QR'ı okut, menüden seç, uygulamada öde. Siparişin masana gelir.",
          },
        ]
      : []),
    {
      title: `Gel-al ${pickupMinutes} dakikada`,
      body: courierEnabled
        ? "Yoldayken sipariş ver, hazır olunca telefonuna bildirim gelsin. Tuzla içi kurye de uygulamada."
        : "Yoldayken sipariş ver, hazır olunca telefonuna bildirim gelsin. Sıra beklemeden al.",
    },
    {
      title: `${stampTarget} damgada bir içecek`,
      body: `Uygulamadan verilen ${min} TL ve üzeri kafe siparişi damga kazandırır: ${step} TL'ye kadar bir, ${step * 2} TL'ye kadar iki. Dolan kart ücretsiz içecek kuponuna dönüşür.`,
    },
  ];
  const photo = siteImage(images, "home.app");
  return (
    <>
      <section
        id="uygulama"
        className="section section--band"
        aria-labelledby="home-app-title"
      >
        <div className="wrap app-block">
          <div className="app-block-copy">
            <p className="t-label">L&rsquo;Affogato uygulaması</p>
            <h2 id="home-app-title" className="t-display">
              {tableOrderEnabled
                ? "Siparişin uygulamada, kahven masanda"
                : "Siparişin uygulamada, kahven hazır"}
            </h2>
            <p className="t-body">
              {tableOrderEnabled
                ? "Masandan ya da yoldayken sipariş ver, uygulamada öde."
                : "Yoldayken sipariş ver, uygulamada öde, sıra beklemeden al."}{" "}
              Kafe siparişlerin damga toplar, kartın dolunca içecek bizden.
            </p>
            {showStore ? <AppStoreLinks className="app-block-store" /> : null}
            <ul className="ruled-list" role="list">
              {points.map((pt) => (
                <li key={pt.title}>
                  <h3 className="t-label">{pt.title}</h3>
                  <p className="t-body">{pt.body}</p>
                </li>
              ))}
            </ul>
            <p className="t-small t-muted">
              Uygulama ve sitede aynı üyelik. Gel-al siparişi ve karaoke odası
              Tuzla köşkü içindir.
            </p>
          </div>
          <AppPhones className="app-block-phones" table={tableOrderEnabled} />
        </div>
      </section>
      {tableOrderEnabled ? (
        <TableOrderBand
          headingId="home-table-title"
          media={
            <div className="media ratio-6-5">
              <Image
                src={photo.src}
                unoptimized={!canOptimizeImage(photo.src)}
                alt={photo.alt}
                fill
                loading="lazy"
                sizes="(max-width: 1023px) 100vw, 50vw"
              />
            </div>
          }
        >
          <p className="t-small table-order-note">
            Uygulaman yoksa QR menüyü tarayıcıda açar; sipariş vermek için
            uygulamayı indirmen yeter.
          </p>
        </TableOrderBand>
      ) : null}
    </>
  );
}
