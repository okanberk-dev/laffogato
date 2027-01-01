import { Fragment } from "react";

import Link from "@/components/link";
import { venueContact, type VenueContact } from "@/lib/seo/contact";
import type { FaqEntry } from "@/lib/seo/faq";
import { newestGuides, publishedGuides, type Guide } from "@/lib/seo/guides";
import { SITE } from "@/lib/seo/site";

/** Guides this block links to; the hub, one link up, has them all. */
const GUIDE_CHIPS = 16;

/**
 * The guides the page itself is about, then the newest posts (a page a
 * search engine has not seen yet gains the most from a link on every menu
 * and shop page), then the hub's own order. Only guides whose day has come
 * (guides.ts).
 */
function guideChips(now: Date, first: readonly Guide[]) {
  const newest = newestGuides(now).slice(0, GUIDE_CHIPS / 2);
  return [...new Set([...first, ...newest, ...publishedGuides(now)])].slice(
    0,
    GUIDE_CHIPS,
  );
}

/**
 * Server-rendered FAQ + rich content block.
 *
 * Lives at the bottom of the home page, with the site's own questions, and
 * of every menu and shop category, with that category's
 * (src/lib/seo/category-faq.ts). Two reasons it exists:
 *
 * 1. **SEO/GEO** - search engines and LLM crawlers see semantic
 *    `<section>/<h2>/<details>` markup with all the brand-defining facts
 *    (location, hours, signature item, heritage) on a single HTML page.
 *    Hash-routed SPA sections (`#menu`, `#shop`, ...) don't get indexed
 *    independently, so the canonical answer set must live on `/`.
 *
 * 2. **Accessibility** - users hitting "find on page" (Cmd-F) for
 *    "saat", "vegan", "kargo" land on a single block of answers
 *    instead of bouncing through tabs.
 *
 * Styled from globals.css (`.seo-block`): it used to carry its own inline
 * colours, which is how the retired house green outlived two palettes here.
 */
export function SeoContent({
  faq,
  contact = venueContact(),
  title = "L\u2019Affogato hakkında merak edilenler",
  lede = "Tuzla\u2019daki kafe, menü, yenilebilir kup ve online sipariş hakkında en çok sorulan soruların yanıtları.",
  guides = [],
}: {
  /** Every entry is shown: the page's FAQPage JSON-LD carries the same list. */
  faq: FaqEntry[];
  title?: string;
  lede?: string;
  /** Guides about what this page shows, linked first. */
  guides?: readonly Guide[];
  /** Ayarlar → Genel / Saatler (`venueContact(settings)`); bundled values when absent. */
  contact?: VenueContact;
}) {
  return (
    <section id="sss" aria-labelledby="sss-heading" className="seo-block">
      <div className="seo-block-inner">
        <div className="eyebrow">Sıkça sorulan sorular</div>
        {/* `.section-title`, not `.h1`: at clamp(36px, 5vw, 56px) this h2 was
            set LARGER than the page's own h1 sitting above it. */}
        <h2 id="sss-heading" className="section-title seo-block-title">
          {title}
        </h2>
        <p className="seo-block-lede">{lede}</p>

        {/* All of them: Google reads only questions the visitor can see,
            and five of the home page's eleven used to live in the JSON-LD
            alone. An inset grouped list: one panel, a hairline between questions,
            the disclosure chevron drawn in CSS (`.seo-faq summary::after`). */}
        <div className="seo-faq">
          {faq.map((entry, idx) => (
            <details key={idx}>
              <summary className="seo-faq-q">{entry.q}</summary>
              <p>{entry.a}</p>
            </details>
          ))}
        </div>

        <div className="seo-facts">
          <div>
            <h3 className="seo-facts-label">Adres</h3>
            <address>
              {SITE.address.venue}
              {contact.addressLines.map((line, i) => (
                <Fragment key={i}>
                  <br />
                  {line}
                </Fragment>
              ))}
              <br />
              Türkiye
            </address>
          </div>
          <div>
            <h3 className="seo-facts-label">İletişim</h3>
            <p>
              <a href={`tel:${contact.phoneTel}`}>{contact.phone}</a>
              <br />
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </p>
          </div>
          <div>
            <h3 className="seo-facts-label">Saatler</h3>
            <p>
              {contact.hoursRows.map(([label, value], i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {label ? `${label}: ${value}` : value}
                </Fragment>
              ))}
            </p>
          </div>
          <div>
            <h3 className="seo-facts-label">Ulaşım</h3>
            <p>
              Marmaray Tuzla · 6 dk
              <br />
              E-5 / TEM Tuzla · 4 dk
              <br />
              Sabiha Gökçen · 15 dk
              <br />
              Ücretsiz vale
            </p>
          </div>
        </div>

        {/* Internal links into the rehber hub. This block renders on the home
            page and on every menu and shop category page, so the guides - which
            are the pages built to earn search traffic - are reachable from the
            site's highest-traffic surfaces rather than the footer alone. */}
        <div className="seo-guides">
          <h3 className="seo-facts-label">
            <Link href="/rehber">Daha fazlası - Rehber</Link>
          </h3>
          <ul>
            {guideChips(new Date(), guides).map((g) => (
              <li key={g.slug}>
                <Link href={`/rehber/${g.slug}`} className="chip-link">
                  {g.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <p className="seo-note">
          <strong>L&rsquo;Affogato Italia · sede principale</strong> -{" "}
          {SITE.parent.address}. İstanbul Tuzla şubesi, 1897&rsquo;de
          Bologna&rsquo;da kurulan markanın İtalya dışındaki ilk şubesidir. Tüm
          kahve, Bologna&rsquo;da Mancuso ailesi tarafından haftalık olarak
          kavrulur; matcha Japonya Uji bölgesinden, pistacchio Sicilya
          Bronte&rsquo;dan, fındık IGP Piemonte&rsquo;den, çikolata Sicilya
          Modica&rsquo;dan tedarik edilir.
        </p>
      </div>
    </section>
  );
}
