/**
 * The colour tones a menu item's `hue` and a shop product's `img` can take,
 * in one list (2 Dec 2026). The menu action, the menu form, the product
 * schema and the product wizard all read it; before, each kept its own copy
 * and the product side had drifted to eleven keys (no `dark`, `strawberry`,
 * `bougainvillea`).
 *
 * Client-safe and pure. The app reads `hue` as free text (lafmobil
 * `src/theme/backdrops.ts` `HUE_TO_BACKDROP`, the same fourteen keys), so a
 * key in this list never needs a contract change; `HUE_TO_FAMILY` in
 * `families.ts` is typed over it and turns every key into a scene family, so
 * a key added here without a family fails the type check there.
 */

/** The fourteen tones, in the order of the menu form's select. */
export const HUE_KEYS = [
  "cream",
  "warm",
  "stone",
  "caramel",
  "espresso",
  "dark",
  "matcha",
  "pistachio",
  "strawberry",
  "rose",
  "bougainvillea",
  "dawn",
  "gold",
  "sky",
] as const;

export type HueKey = (typeof HUE_KEYS)[number];

/** Turkish names for the panel's select lists. */
export const HUE_LABELS: Readonly<Record<HueKey, string>> = {
  cream: "Krem",
  warm: "Sıcak",
  stone: "Taş",
  caramel: "Karamel",
  espresso: "Espresso",
  dark: "Koyu",
  matcha: "Matcha",
  pistachio: "Antep fıstığı",
  strawberry: "Çilek",
  rose: "Gül",
  bougainvillea: "Begonvil",
  dawn: "Şafak",
  gold: "Altın",
  sky: "Gök",
};

/** `[key, label]` pairs in list order, for `<option>` rows. */
export const HUE_OPTIONS: readonly (readonly [HueKey, string])[] = HUE_KEYS.map(
  (key) => [key, HUE_LABELS[key]] as const,
);

/** What an unknown or empty tone falls back to (the panel's old default). */
export const DEFAULT_HUE: HueKey = "cream";

export function isHueKey(value: unknown): value is HueKey {
  return (
    typeof value === "string" && (HUE_KEYS as readonly string[]).includes(value)
  );
}
