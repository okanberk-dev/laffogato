// The language of a product or menu item name, for its element's `lang`.
//
// Names are set in capitals by CSS (`text-transform: uppercase` on `.t-title`,
// `.t-display`, `.cart-item-name`, ...), and the browser picks the case
// mapping from the element's language. The page is `lang="tr"`, so an English
// name like "Americano" came out as "AMERİCANO" (dotted İ). A name with a
// letter only Turkish uses keeps Turkish rules ("Türk Kahvesi" -> "TÜRK
// KAHVESİ"); any other name is English ("Spanish Latte" -> "SPANISH LATTE").
// Screen readers read the name in that language too. The visible text never
// changes, only the attribute.

const TURKISH_LETTER = /[çÇğĞıİöÖşŞüÜ]/;

export type NameLang = "tr" | "en";

export function nameLang(name: string): NameLang {
  // NFC first: a decomposed "ü" (u + U+0308) is still a Turkish letter.
  return TURKISH_LETTER.test(name.normalize("NFC")) ? "tr" : "en";
}
