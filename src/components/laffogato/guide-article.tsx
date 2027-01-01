import Image from "next/image";

import Link from "@/components/link";
import { guideDayLabel } from "@/lib/seo/guide-dates";
import { recipeStepId } from "@/lib/seo/guide-structured-data";
import { guidePublishedDay, type Guide } from "@/lib/seo/guides";
import { SITE } from "@/lib/seo/site";

/** The closing block of a guide that names no page of its own. */
const HOUSE_CTA: NonNullable<Guide["cta"]> = {
  text: "Tuzla'daki köşkte hepsini tadabilirsin: menüye göz at ya da çekirdeği eve götür.",
  links: [
    { href: "/menu", label: "Menü" },
    { href: "/magaza", label: "Mağaza" },
  ],
};

/**
 * A guide as a reader sees it: /rehber/<slug> and the panel's preview of a
 * post still waiting for its day (/admin/rehber/<slug>) draw this same body.
 * A server component; the registry never reaches the browser.
 */
export function GuideArticle({
  guide,
  related,
  titleAs: Title = "h1",
}: {
  /** With its hours filled in (src/lib/seo/guide-hours.ts). */
  guide: Guide;
  related: Guide[];
  /** The panel's own header holds the page's h1. */
  titleAs?: "h1" | "h2";
}) {
  const published = guidePublishedDay(guide);
  const cta = guide.cta ?? HOUSE_CTA;
  return (
    <div className="guide-page">
      {/* The reference's brew-guide opener: the dish to the edges under the
          bar (the page's largest paint, so it loads eagerly), then the
          title. A stock photograph names its photographer, as the Unsplash
          licence asks politely and the house does gladly. */}
      <section className="page-hero guide-opener">
        {guide.image && (
          <figure className="page-hero-media media guide-hero">
            <Image
              src={guide.image.src}
              alt={guide.image.alt}
              fill
              priority
              sizes="100vw"
            />
            <figcaption>
              {guide.image.credit ? (
                <>
                  Fotoğraf:{" "}
                  <a
                    href={guide.image.credit.photoUrl}
                    target="_blank"
                    rel="noopener"
                  >
                    {guide.image.credit.name}
                  </a>
                  {guide.image.credit.source !== guide.image.credit.name &&
                    `, ${guide.image.credit.source}`}
                </>
              ) : (
                <>Fotoğraf: {"L'Affogato"}, Tuzla</>
              )}
            </figcaption>
          </figure>
        )}
        <div className="wrap page-hero-copy">
          <nav className="guide-breadcrumb" aria-label="breadcrumb">
            <Link href="/">Ana Sayfa</Link>
            <span aria-hidden>/</span>
            <Link href="/rehber">Rehber</Link>
            <span aria-hidden>/</span>
            <span>{guide.title}</span>
          </nav>
          <Title className="t-display">{guide.title}</Title>
        </div>
      </section>

      {/* The reading column beside the band panel (the reference's "What
          you'll need"): here the table of contents, which doubles as the
          jump-links Google shows beneath a result, so the headings carry
          ids and this list points at them. On a phone the panel follows
          the opening facts. */}
      <div
        className={
          guide.sections.length > 3
            ? "wrap guide-layout"
            : "wrap guide-layout guide-layout--solo"
        }
      >
        <header className="guide-head">
          <p className="t-body guide-lede">{guide.excerpt}</p>
          <dl className="guide-facts">
            <div>
              <dt className="t-label">Yazan</dt>
              <dd>{SITE.name}</dd>
            </div>
            <div>
              <dt className="t-label">Yayın</dt>
              <dd>
                <time dateTime={published}>{guideDayLabel(published)}</time>
              </dd>
            </div>
            {guide.updatedAt !== published && (
              <div>
                <dt className="t-label">Son güncelleme</dt>
                <dd>
                  <time dateTime={guide.updatedAt}>
                    {guideDayLabel(guide.updatedAt)}
                  </time>
                </dd>
              </div>
            )}
            <div>
              <dt className="t-label">Okuma</dt>
              <dd>{guide.readingMinutes} dakika</dd>
            </div>
            {guide.recipe ? (
              <>
                <div>
                  <dt className="t-label">Hazırlık</dt>
                  <dd>{guide.recipe.prepMinutes} dakika</dd>
                </div>
                {guide.recipe.cookMinutes ? (
                  <div>
                    <dt className="t-label">Pişirme</dt>
                    <dd>{guide.recipe.cookMinutes} dakika</dd>
                  </div>
                ) : null}
                <div>
                  <dt className="t-label">Miktar</dt>
                  <dd>{guide.recipe.yield}</dd>
                </div>
              </>
            ) : null}
          </dl>
        </header>

        {guide.sections.length > 3 && (
          <aside className="guide-aside">
            <nav className="guide-toc" aria-label="İçindekiler">
              <h2 className="guide-aside-title">İçindekiler</h2>
              <ol>
                {guide.sections.map((s, i) => (
                  <li key={i}>
                    <a href={`#bolum-${i + 1}`}>{s.heading}</a>
                  </li>
                ))}
                {guide.recipe ? (
                  <li>
                    <a href="#tarif">Tarif: {guide.recipe.name}</a>
                  </li>
                ) : null}
              </ol>
            </nav>
          </aside>
        )}

        <div className="guide-body">
          <article className="guide-article">
            {guide.sections.map((s, i) => (
              <section key={i} className="guide-section">
                <h2 id={`bolum-${i + 1}`}>{s.heading}</h2>
                {s.paragraphs?.map((p, j) => (
                  <p key={`p${j}`}>{p}</p>
                ))}
                {s.bullets && (
                  <ul className="guide-bullets">
                    {s.bullets.map((b, j) => (
                      <li key={`b${j}`}>{b}</li>
                    ))}
                  </ul>
                )}
                {s.ordered && (
                  <ol className="guide-ordered">
                    {s.ordered.map((o, j) => (
                      <li key={`o${j}`}>{o}</li>
                    ))}
                  </ol>
                )}
                {s.table && (
                  <div className="guide-table-wrap">
                    <table className="guide-table">
                      <tbody>
                        {s.table.map((row, j) => (
                          <tr key={`t${j}`}>
                            <th scope="row">{row.key}</th>
                            <td>{row.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {s.closing?.map((p, j) => (
                  <p key={`c${j}`}>{p}</p>
                ))}
              </section>
            ))}
          </article>

          {/* The recipe the page's Recipe JSON-LD describes, printed:
              structured data must describe what a reader can see. Each step
              carries the id its HowToStep `url` points at. */}
          {guide.recipe && (
            <section
              className="guide-recipe"
              id="tarif"
              aria-labelledby="tarif-baslik"
            >
              <p className="t-label">Tarif</p>
              <h2 id="tarif-baslik">{guide.recipe.name}</h2>
              <p className="guide-recipe-desc">{guide.recipe.description}</p>
              <dl className="guide-recipe-facts">
                <div>
                  <dt>Hazırlık</dt>
                  <dd>{guide.recipe.prepMinutes} dakika</dd>
                </div>
                {guide.recipe.cookMinutes ? (
                  <div>
                    <dt>Pişirme</dt>
                    <dd>{guide.recipe.cookMinutes} dakika</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Miktar</dt>
                  <dd>{guide.recipe.yield}</dd>
                </div>
              </dl>
              <h3>Malzemeler</h3>
              <ul className="guide-bullets">
                {guide.recipe.ingredients.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
              <h3>Yapılışı</h3>
              <ol className="guide-ordered">
                {guide.recipe.steps.map((step, i) => (
                  <li key={i} id={recipeStepId(i)}>
                    {step}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {guide.faq.length > 0 && (
            <section className="guide-faq">
              <h2>Sık sorulanlar</h2>
              <dl>
                {guide.faq.map((f, i) => (
                  <div key={i} className="guide-faq-item">
                    <dt>{f.q}</dt>
                    <dd>{f.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {guide.sources && guide.sources.length > 0 && (
            <section
              className="guide-sources"
              aria-labelledby="kaynaklar-baslik"
            >
              <h2 id="kaynaklar-baslik">Kaynaklar</h2>
              <ul className="guide-bullets">
                {guide.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <footer className="guide-foot">
            {related.length > 0 && (
              <div className="guide-related">
                <h2 className="guide-aside-title">Devamı</h2>
                <ul>
                  {related.map((g) => (
                    <li key={g.slug}>
                      <Link href={`/rehber/${g.slug}`}>
                        <span className="guide-related-title">{g.title}</span>
                        <span className="guide-related-excerpt">
                          {g.excerpt}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="guide-cta">
              <p>{cta.text}</p>
              <div className="guide-cta-actions">
                {cta.links.map((l, i) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={i === 0 ? "btn btn-light" : "btn btn-glass-dark"}
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
