import { describe, expect, it } from "vitest";

import { nameLang } from "@/components/laffogato/name-lang";

// Names are set in capitals by CSS, and the browser maps the case by the
// element's `lang`. Under the page's `lang="tr"` an English name came out with
// a dotted capital İ ("AMERİCANO"); the name's own `lang` fixes that.

describe("nameLang", () => {
  it.each([
    ["Americano", "en"],
    ["Spanish Latte", "en"],
    ["White Chocolate Mocha", "en"],
    ["Iced Chai Tea Latte", "en"],
    ["Donostia (L'Af Special)", "en"],
    ["Türk Kahvesi", "tr"],
    ["Medine Tatlısı", "tr"],
    ["Çikolatalı Cup", "tr"],
    ["Fıstıklı", "tr"],
    ["Ağaç Çileği", "tr"],
    ["İrmik Helvası", "tr"],
    ["Şekerpare", "tr"],
    ["ÖZEL KARIŞIM", "tr"],
  ])("%s -> %s", (name, lang) => {
    expect(nameLang(name)).toBe(lang);
  });

  it("reads a decomposed Turkish letter (u + combining diaeresis) as Turkish", () => {
    expect(nameLang("Türk Kahvesi")).toBe("tr");
  });

  it("is English for an empty name", () => {
    expect(nameLang("")).toBe("en");
  });

  it("gives the capitals the page should show under that language", () => {
    const caps = (name: string) => name.toLocaleUpperCase(nameLang(name));
    expect(caps("Americano")).toBe("AMERICANO");
    expect(caps("Spanish Latte")).toBe("SPANISH LATTE");
    expect(caps("Iced Chai Tea Latte")).toBe("ICED CHAI TEA LATTE");
    expect(caps("Türk Kahvesi")).toBe("TÜRK KAHVESİ");
    expect(caps("Medine Tatlısı")).toBe("MEDİNE TATLISI");
    // The bug: Turkish rules on an English name.
    expect("Americano".toLocaleUpperCase("tr")).toBe("AMERİCANO");
  });
});
