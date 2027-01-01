import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LaffogatoApp } from "@/components/laffogato/app";
import { SeoContent } from "@/components/laffogato/seo-content";
import { getActiveCustomer } from "@/lib/customer/auth";
import { shopCategoryFaq } from "@/lib/seo/category-faq";
import { shelfGuides } from "@/lib/seo/guide-links";
import { SHOP_CATEGORY_ROUTES } from "@/lib/seo/pages";
import { breadcrumbLd, faqLd, productListLd } from "@/lib/seo/structured-data";
import { isDegradedRequest } from "@/lib/db/health";
import { JsonLd } from "@/lib/seo/json-ld";
import { openGraphBase } from "@/lib/seo/site";
import { footerSettings, venueContact } from "@/lib/seo/contact";
import {
  getSiteSettings,
  listSiteMenu,
  listSiteShopHeroSlides,
  listSiteShopProducts,
  shopForRequest,
} from "@/lib/seo/site-data";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: Promise<{ kategori: string }>;
}

export function generateStaticParams() {
  return SHOP_CATEGORY_ROUTES.map((c) => ({ kategori: c.slug }));
}

export async function generateMetadata({
  params,
}: RouteParams): Promise<Metadata> {
  const { kategori } = await params;
  const cat = SHOP_CATEGORY_ROUTES.find((c) => c.slug === kategori);
  if (!cat) return { title: "Kategori bulunamadı" };
  const path = `/magaza/${cat.slug}`;
  return {
    ...(await emptyShelfRobots(cat.productCat)),
    title: cat.title,
    description: cat.description,
    keywords: cat.keywords,
    alternates: { canonical: path },
    openGraph: {
      ...openGraphBase(),
      title: cat.title,
      description: cat.description,
      url: path,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: cat.title,
      description: cat.description,
    },
  };
}

/**
 * A shelf with nothing on it stays open to visitors but out of the search
 * index (and the sitemap, src/app/sitemap.ts): an empty page under a
 * category's name is what a search engine files as a soft 404. It comes
 * back with its first product. Never during a database outage, when every
 * shelf reads empty.
 */
async function emptyShelfRobots(productCat: string): Promise<Metadata> {
  const products = await listSiteShopProducts();
  const empty = !products.some((p) => p.cat === productCat);
  return empty && !isDegradedRequest()
    ? { robots: { index: false, follow: true } }
    : {};
}

export default async function MagazaCategoryPage({ params }: RouteParams) {
  const { kategori } = await params;
  const cat = SHOP_CATEGORY_ROUTES.find((c) => c.slug === kategori);
  if (!cat) notFound();

  const [listed, settings, menu, customer, heroSlides] = await Promise.all([
    listSiteShopProducts(),
    getSiteSettings(),
    listSiteMenu(),
    getActiveCustomer(),
    listSiteShopHeroSlides(),
  ]);
  // Empty when this request saw the database down (the member's account is
  // read live), cached list or not.
  const allProducts = shopForRequest(listed);

  // Pre-filter shop products to the selected category for a focused landing
  // page. PageShop still renders its category sidebar so users can switch.
  const products = allProducts.filter((p) => p.cat === cat.productCat);

  const breadcrumb = breadcrumbLd([
    { name: "Ana Sayfa", url: "/" },
    { name: "Mağaza", url: "/magaza" },
    { name: cat.breadcrumbLabel, url: `/magaza/${cat.slug}` },
  ]);

  // The products this URL actually lists. Without it the category page had
  // only a breadcrumb, so a crawler saw the trail to the page but never what
  // was on it.
  const itemList = productListLd(
    products,
    {
      weeklyHours: settings.weeklyHours,
      shippingFlatMinor: settings.shippingFlatMinor,
      shippingFreeThresholdMinor: settings.shippingFreeThresholdMinor,
    },
    {
      path: `/magaza/${cat.slug}`,
      name: cat.title,
      description: cat.description,
    },
  );

  const faq = shopCategoryFaq(cat, products, settings);

  return (
    <>
      <JsonLd data={breadcrumb} />
      {itemList ? <JsonLd data={itemList} /> : null}
      <JsonLd data={faqLd(faq, `/magaza/${cat.slug}`)} />
      <LaffogatoApp
        degraded={isDegradedRequest()}
        initialRoute="shop"
        products={products}
        settings={footerSettings(settings)}
        menu={menu}
        seoSlot={
          <SeoContent
            faq={faq}
            contact={venueContact(settings)}
            title={`${cat.breadcrumbLabel} hakkında merak edilenler`}
            lede="Yanıtlar mağazanın bugünkü raflarından ve kargo ayarlarından gelir."
            guides={shelfGuides(cat.productCat, new Date())}
          />
        }
        wishlist={customer?.wishlist}
        isAuthenticated={!!customer}
        freeShippingThreshold={Math.round(
          settings.shippingFreeThresholdMinor / 100,
        )}
        shopHeroSlides={heroSlides.map((s) => ({
          id: s.id,
          title: s.title,
          subtitle: s.subtitle,
          imageUrl: s.imageUrl,
          ctaLabel: s.ctaLabel,
          ctaHref: s.ctaHref,
          textTheme: s.textTheme,
        }))}
      />
    </>
  );
}
