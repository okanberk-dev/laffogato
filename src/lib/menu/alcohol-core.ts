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
  "é": "e",
  "è": "e",
  "ê": "e",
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
    .replace(/[ışçğöüâîûéèê]/g, (c) => FOLD[c] ?? c)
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
    out.push({ w: m[0], start, end: start + m[0].length, phrase });
  }
  return out;
}

/** A word that says the product has no alcohol, right in front of the match. */
const NEGATES_BEFORE = new Set(["alkolsuz", "virgin", "nonalcoholic", "0x0"]);

/** The same, right after: "Bira 0.0", "Bira (alkolsüz)". */
const NEGATES_AFTER = new Set(["alkolsuz", "0x0"]);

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

/** A syrup or flavouring in the same phrase ("Rom aromalı", "rum syrup"). */
const FLAVOUR_PREFIXES = ["aroma", "flavo", "surup", "surub", "syrup"];

/**
 * Whether a word of the text is the listed (last) word. A word of five
 * letters or more also takes a Turkish suffix ("viskili", "likörlü": the
 * rest of the word is anything); a shorter one only "-li" / "-lu" ("rom" is
 * not "Roma", "gin" is not "ginger", "bira" is not "biraz", "rum" is not
 * "Rumeli"). "alkolsüz" starts with "alkol" and is the negation itself.
 */
function matchesWord(word: string, term: string): boolean {
  if (word === term) return true;
  if (term === "alkol" && word.startsWith("alkolsuz")) return false;
  if (term.length >= 5) return word.startsWith(term);
  return word === `${term}li` || word === `${term}lu`;
}

/** Whether the match words[i..j] are said to be alcohol-free or a flavour. */
function isDenied(words: readonly Word[], i: number, j: number): boolean {
  const before = words[i - 1];
  const before2 = words[i - 2];
  const after = words[j + 1];
  const phrase = words[i].phrase;
  const sameBefore = before && before.phrase === phrase;
  if (sameBefore && NEGATES_BEFORE.has(before.w)) return true;
  // "Non-alcoholic" and "non alkollü" themselves: the word is the denial.
  if (
    sameBefore &&
    before.w === "non" &&
    (words[i].w.startsWith("alcohol") || words[i].w.startsWith("alkol"))
  ) {
    return true;
  }
  // "Non-alcoholic beer", "non alkollü bira".
  if (
    sameBefore &&
    before2 &&
    before2.phrase === phrase &&
    before2.w === "non" &&
    (before.w === "alcoholic" || before.w.startsWith("alkol"))
  ) {
    return true;
  }
  // "Alcohol-free beer".
  if (
    sameBefore &&
    before.w === "free" &&
    before2 &&
    before2.phrase === phrase &&
    (before2.w === "alcohol" || before2.w === "alkol")
  ) {
    return true;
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
  return words.some(
    (w) =>
      w.phrase === phrase && FLAVOUR_PREFIXES.some((p) => w.w.startsWith(p)),
  );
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
 * counted when "alkolsüz", "non-alcoholic", "virgin" or "0.0" stands right in
 * front of it (or "0.0" / "alkolsüz" right after), when "alkol" is followed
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
