/**
 * The alcohol rule for what the site's menu and shop may hold (2 Aralık 2026,
 * LM-S4). The app is rated 4+ on the App Store and the catalogue carries no
 * alcohol (lafmobil decision of 24 Eyl 2026): `GET /api/mobile/v1/menu` and
 * `GET /api/mobile/v1/shop` publish whatever the site stores, with no filter
 * of their own, and the till builds its menu from the same public endpoint,
 * so an item filtered out of the feed would never exist at the till. The rule
 * is therefore on the WRITE side: a name or description that names an
 * alcoholic product is refused wherever the menu or the shop is written
 * (the menu form, the köşk panel's open and rename, the shop wizard, the CSV
 * import), and nothing that is read changes.
 *
 * The word list is narrow on purpose: a false positive locks the panel and
 * the till out of a legitimate item. What is NOT on it, and why:
 * `amaretto`, `irish cream`, `mojito`, `marsala` (syrups and alcohol-free
 * drinks go by these names), `cin` ("Çin", "cinnamon").
 *
 * Pure and client-safe: the actions, the route and the tests share it.
 */

/**
 * A listed word, folded (`foldForAlcohol`). One entry is one word, or several
 * for a phrase ("irish coffee"). How a text word meets the last word of an
 * entry is `matchesWord`.
 */
const ALCOHOL_TERMS: readonly (readonly string[])[] = [
  ["alkol"], // alkollü, alkolik: the Turkish suffix runs on (`matchesWord`)
  ["alcohol"], // alcoholic
  ["likor"], // likör, likörlü
  ["liqueur"],
  ["rom"],
  ["rum"],
  ["viski"],
  ["whisky"],
  ["whiskey"],
  ["whiskies"],
  ["votka"],
  ["vodka"],
  ["gin"],
  ["sarap"], // şarap
  ["wine"],
  ["bira"],
  ["beer"],
  ["baileys"],
  ["kahlua"],
  ["raki"], // rakı
  ["tekila"],
  ["tequila"],
  ["sampanya"], // şampanya
  ["champagne"],
  ["prosecco"],
  ["aperol"],
  ["martini"],
  ["konyak"],
  ["cognac"],
  ["brandy"],
  ["irish", "coffee"],
];

const FOLD: Record<string, string> = {
  "ı": "i",
  "ş": "s",
  "ç": "c",
  "ğ": "g",
  "ö": "o",
  "ü": "u",
  "â": "a",
  "î": "i",
  "û": "u",
  // Accented Latin letters of brand and loan words ("Kahlúa", "Café"). Only
  // the letters a menu realistically spells; anything else stays as it is.
  "á": "a",
  "à": "a",
  "ä": "a",
  "ã": "a",
  "å": "a",
  "é": "e",
  "è": "e",
  "ê": "e",
  "ë": "e",
  "í": "i",
  "ì": "i",
  "ï": "i",
  "ó": "o",
  "ò": "o",
  "ô": "o",
  "õ": "o",
  "ú": "u",
  "ù": "u",
  "ñ": "n",
  "ý": "y",
  "ÿ": "y",
};

/**
 * The text as the rule compares it: Turkish lower case ("İ" is "i", "I" is
 * "ı"), then every Turkish letter as its plain Latin one, so "ŞARAP", "şarap"
 * and "SARAP" meet and "WHISKY" does not become "whısky". Every character
 * maps to exactly one, so a position in the folded text is a position in the
 * original (after NFC). "0.0" and "0,0" (an alcohol-free strength) become
 * "0x0", also one for one, so the point does not read as a sentence end.
 */
function foldForAlcohol(text: string): string {
  return text
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replace(/[^\u0000-\u007f]/g, (c) => FOLD[c] ?? c)
    .replace(/(?<![0-9a-z])0[.,]0(?![0-9a-z])/g, "0x0");
}

/** Where one sentence, clause or listed item ends: its words are one phrase. */
const PHRASE_BREAK = /[.,;:!?\n\r/|]|\s[-–—]\s/g;

interface Word {
  /** Folded. */
  w: string;
  start: number;
  end: number;
  phrase: number;
  /** A bare "0" next to a percent sign ("%0 alkol", "0% alcohol"). */
  zeroPct: boolean;
}

function wordsOf(folded: string): Word[] {
  const breaks: number[] = [];
  for (const m of folded.matchAll(PHRASE_BREAK)) breaks.push(m.index ?? 0);
  const out: Word[] = [];
  let phrase = 0;
  let next = 0;
  for (const m of folded.matchAll(/[a-z0-9]+/g)) {
    const start = m.index ?? 0;
    while (next < breaks.length && breaks[next] < start) {
      phrase += 1;
      next += 1;
    }
    const end = start + m[0].length;
    const zeroPct =
      m[0] === "0" && (folded[start - 1] === "%" || folded[end] === "%");
    out.push({ w: m[0], start, end, phrase, zeroPct });
  }
  return out;
}

/** A word that says the product has no alcohol, in front of the match. */
const NEGATES_BEFORE = new Set(["alkolsuz", "virgin", "nonalcoholic", "0x0"]);

/** The same, right after: "Bira 0.0", "Bira (alkolsüz)". */
const NEGATES_AFTER = new Set(["alkolsuz", "0x0"]);

/**
 * How many words in front of the match a denial still reaches ("Alkolsüz
 * kırmızı şarap", "Non-alcoholic Ginger Beer"): the denial and the match are
 * one noun phrase. A conjunction between them ends it ("Alkolsüz kahve ve
 * rom" still names rom).
 */
const NEGATES_REACH = 3;
const PHRASE_JOINERS = new Set([
  "ve",
  "ile",
  "veya",
  "ama",
  "and",
  "with",
  "or",
  "but",
]);

/** "Alkol içermez", "alcohol free": the word is being denied, not offered. */
const DENIED_AFTER = new Set([
  "icermez",
  "icermeyen",
  "icermiyor",
  "icermemektedir",
  "yoktur",
  "degildir",
  "free",
]);

/**
 * A syrup or flavouring in the same phrase ("Rom aromalı", "rum syrup"). The
 * words are listed with their suffixes, not matched by prefix: "aromatik" and
 * "aromatic" describe a drink that really holds the spirit.
 */
const FLAVOUR_WORD =
  /^(aroma(li|si|lar|lari|yla|ya)?|flavou?r(s|ed|ing)?|surup(lu|lar|lari|la)?|surub(u|a|un|unu|uyla|unda|undan)|syrups?)$/;

/**
 * What a listed word of four letters or fewer may carry: the Turkish suffixes
 * a menu text puts on a product ("romlu", "romla", "birayla", "biraya",
 * "biralar", "rakıyı", "birada") and, for the English words, the plural.
 * Never a bare vowel, so "rom" is not "Roma" (the city), "bira" is not
 * "biraz", "rum" is not "Rumeli", "gin" is not "ginger".
 */
const SHORT_SUFFIX =
  /^(li|lu|la|le|yla|yle|ya|ye|yi|lar|ler|lari|leri|da|de|dan|den)$/;
const ENGLISH_PLURAL = new Set(["rum", "gin", "wine", "beer"]);

/** Listed words that take the short suffixes even though they are long. */
const SUFFIXES_ONLY = new Set(["martini"]); // "Martinik" is not a martini.

/**
 * Words that start with the listed one but are not the product: "şarapsı"
 * (winey) and "şarapsız" (without wine), tasting-note words of the coffee
 * trade.
 */
const NOT_THE_PRODUCT: Record<string, RegExp> = {
  sarap: /^(si|imsi|msi|siz)/,
};

/**
 * Whether a word of the text is the listed (last) word. A word of five
 * letters or more also takes a Turkish suffix ("viskili", "likörlü": the
 * rest of the word is anything); a shorter one only the suffixes of
 * `SHORT_SUFFIX`. "alkolsüz" starts with "alkol" and is the negation itself.
 */
function matchesWord(word: string, term: string): boolean {
  if (word === term) return true;
  if (term === "alkol" && word.startsWith("alkolsuz")) return false;
  if (!word.startsWith(term)) return false;
  const rest = word.slice(term.length);
  if (term.length >= 5 && !SUFFIXES_ONLY.has(term)) {
    return !NOT_THE_PRODUCT[term]?.test(rest);
  }
  if (rest === "s" && ENGLISH_PLURAL.has(term)) return true;
  return SHORT_SUFFIX.test(rest);
}

/** Whether word `k` says the product has no alcohol. */
function negatesAt(words: readonly Word[], k: number): boolean {
  const w = words[k];
  if (NEGATES_BEFORE.has(w.w) || w.zeroPct) return true;
  const prev = words[k - 1];
  if (!prev || prev.phrase !== w.phrase) return false;
  // "Non-alcoholic", "non alkollü": the word after "non" is the denial.
  if (
    prev.w === "non" &&
    (w.w.startsWith("alcohol") || w.w.startsWith("alkol"))
  ) {
    return true;
  }
  // "Alcohol-free", "alkol free".
  return w.w === "free" && (prev.w === "alcohol" || prev.w === "alkol");
}

/** Whether the match words[i..j] are said to be alcohol-free or a flavour. */
function isDenied(words: readonly Word[], i: number, j: number): boolean {
  const after = words[j + 1];
  const phrase = words[i].phrase;
  // "Non-alcoholic" and "non alkollü" themselves: the match is the denial.
  if (negatesAt(words, i)) return true;
  // A denial in front, within reach and not past a conjunction.
  for (let k = i - 1; k >= 0 && k >= i - NEGATES_REACH; k -= 1) {
    if (words[k].phrase !== phrase || PHRASE_JOINERS.has(words[k].w)) break;
    if (negatesAt(words, k)) return true;
  }
  if (after && after.phrase === phrase && NEGATES_AFTER.has(after.w)) {
    return true;
  }
  if (
    (words[i].w.startsWith("alkol") || words[i].w.startsWith("alcohol")) &&
    i === j &&
    after &&
    after.phrase === phrase &&
    DENIED_AFTER.has(after.w)
  ) {
    return true;
  }
  return words.some((w) => w.phrase === phrase && FLAVOUR_WORD.test(w.w));
}

/** The first alcohol word in one text, as the text spells it, or null. */
function termIn(text: string): string | null {
  const normal = text.normalize("NFC");
  const words = wordsOf(foldForAlcohol(normal));
  for (let i = 0; i < words.length; i += 1) {
    for (const term of ALCOHOL_TERMS) {
      const j = i + term.length - 1;
      if (j >= words.length) continue;
      let hit = true;
      for (let k = 0; k < term.length; k += 1) {
        const word = words[i + k];
        const listed = term[k];
        const last = k === term.length - 1;
        // Words of one phrase entry follow each other inside one phrase.
        if (word.phrase !== words[i].phrase) hit = false;
        else if (last ? !matchesWord(word.w, listed) : word.w !== listed) {
          hit = false;
        }
        if (!hit) break;
      }
      if (!hit) continue;
      if (isDenied(words, i, j)) continue;
      return normal.slice(words[i].start, words[j].end);
    }
  }
  return null;
}

/**
 * The first alcohol word among `texts` as it is written there ("Viskili",
 * "RUM"), or null when none names an alcoholic product. A word is not
 * counted when "alkolsüz", "non-alcoholic", "virgin", "0.0" or "%0" stands
 * in front of it in the same phrase, up to three words back and not past a
 * conjunction (or "0.0" / "alkolsüz" right after), when "alkol" is followed
 * by "içermez" and the like, or when a flavouring word ("aroma", "aromalı",
 * "flavour", "şurup", "syrup") is in the same phrase.
 */
export function findAlcoholTerm(texts: readonly string[]): string | null {
  for (const text of texts) {
    const found = termIn(text);
    if (found !== null) return found;
  }
  return null;
}

/** Where the refused text was headed: the answer says "menüye" or "mağazaya". */
export type AlcoholPlace = "menu" | "shop";

/** The answer under the field, in Turkish, naming the word that matched. */
export function alcoholRefusalMessage(
  place: AlcoholPlace,
  term: string,
): string {
  const to = place === "menu" ? "menüye" : "mağazaya";
  return `Alkollü ürün ${to} eklenemez: uygulama App Store'da 4+ yaş derecesinde. ("${term}")`;
}

/** One text field of a write, and the value the stored row holds. */
export interface AlcoholField {
  /** The field's name in the form or the request (`name`, `desc`, `brand`). */
  field: string;
  next: string;
  /**
   * What is stored now. Absent (a new item): the text is checked. Present: it
   * is checked only if it differs, so an old row that already says something
   * this rule would refuse is not locked out by an edit of another field.
   */
  previous?: string | null;
}

/**
 * The first field whose text this write CHANGES (or sets, for a new item) to
 * one that names an alcoholic product: `{field, term}`, or null. Compared
 * trimmed, as the schemas store them.
 */
export function findAlcoholInChange(
  fields: readonly AlcoholField[],
): { field: string; term: string } | null {
  for (const f of fields) {
    if (f.previous !== undefined && f.previous !== null) {
      if (f.previous.trim() === f.next.trim()) continue;
    }
    const term = termIn(f.next);
    if (term !== null) return { field: f.field, term };
  }
  return null;
}
