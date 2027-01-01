import type { GuideImage } from "../guide-content";

/**
 * A guide's Unsplash photograph (the free Unsplash License only, never
 * Unsplash+), cut by scripts/guide-photo.mjs to 1600 x 1067 at
 * public/rehber/<slug>.webp. Sources: docs/MEDIA-LICENSES.md.
 */
export function unsplashPhoto(
  slug: string,
  alt: string,
  credit: { name: string; user: string; photo: string },
): GuideImage {
  return {
    src: `/rehber/${slug}.webp`,
    alt,
    width: 1600,
    height: 1067,
    credit: {
      name: credit.name,
      url: `https://unsplash.com/@${credit.user}`,
      source: "Unsplash",
      photoUrl: `https://unsplash.com/photos/${credit.photo}`,
    },
  };
}
