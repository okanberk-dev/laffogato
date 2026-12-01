import { describe, expect, it } from "vitest";

import {
  alcoholRefusalMessage,
  findAlcoholInChange,
  findAlcoholTerm,
} from "@/lib/menu/alcohol-core";

// Alkollü ürün kuralı (LM-S4, 2 Aralık 2026): uygulama App Store'da 4+;
// menüye ve mağazaya alkollü ürün adı ya da açıklaması yazılamaz. Liste dar:
// yanlış pozitif paneli ve kasayı kilitler.

describe("findAlcoholTerm: reddedilenler (eşleşen sözcük yazıldığı gibi döner)", () => {
  it.each([
    ["Baileys Latte", "Baileys"],
    ["Kahlua Latte", "Kahlua"],
    ["Viskili Kahve", "Viskili"],
    ["Whisky Sour", "Whisky"],
    ["WHISKY SOUR", "WHISKY"],
    ["Whiskey", "Whiskey"],
    ["Rum Baba", "Rum"],
    ["Rom Kokteyli", "Rom"],
    ["Romlu Pasta", "Romlu"],
    ["Espresso Martini", "Martini"],
    ["Votka Tonik", "Votka"],
    ["Vodka Red Bull", "Vodka"],
    ["Gin Tonic", "Gin"],
    ["Kırmızı Şarap", "Şarap"],
    ["KIRMIZI ŞARAP", "ŞARAP"],
    ["kirmizi sarap", "sarap"],
    ["Red Wine", "Wine"],
    ["Draft Beer", "Beer"],
    ["Bira", "Bira"],
    ["Biralı Pizza", "Biralı"],
    ["Rakı", "Rakı"],
    ["RAKI MASASI", "RAKI"],
    ["Tekila Shot", "Tekila"],
    ["Tequila Sunrise", "Tequila"],
    ["Şampanya", "Şampanya"],
    ["Champagne", "Champagne"],
    ["Prosecco", "Prosecco"],
    ["Aperol Spritz", "Aperol"],
    ["Konyak", "Konyak"],
    ["Cognac", "Cognac"],
    ["Brandy Alexander", "Brandy"],
    ["Likörlü Çikolata", "Likörlü"],
    ["LİKÖRLÜ ÇİKOLATA", "LİKÖRLÜ"],
    ["Coffee Liqueur", "Liqueur"],
    ["Alkollü İçecek", "Alkollü"],
    ["ALKOLLÜ", "ALKOLLÜ"],
    ["Irish Coffee", "Irish Coffee"],
    ["IRISH COFFEE", "IRISH COFFEE"],
    ["Alcoholic Ginger Beer", "Alcoholic"],
    // "aromatik" / "aromatic" bir aroma ya da şurup sözü değildir
    ["Aromatik Rom Latte", "Rom"],
    ["Viskili aromatik kahve", "Viskili"],
    ["Aromatic rum latte", "rum"],
    ["Aromatik espresso ve votka", "votka"],
    // Markanın kendi yazımı (aksanlı harf)
    ["Kahlúa Latte", "Kahlúa"],
    ["KAHLÚA", "KAHLÚA"],
    // Kısa sözcüklerde araç, yönelme, çoğul ve bulunma ekleri
    ["Romla tatlandırılmış", "Romla"],
    ["Romla zenginleştirilmiş tiramisu", "Romla"],
    ["Rakıyla", "Rakıyla"],
    ["Birayla", "Birayla"],
    ["Biraya", "Biraya"],
    ["Biralar", "Biralar"],
    ["Birada pişmiş", "Birada"],
    ["beers", "beers"],
    ["wines", "wines"],
    ["Whiskies", "Whiskies"],
    // Olumsuzlama bir bağlaçla kesilir
    ["Alkolsüz kahve ve rom", "rom"],
    ["Virgin latte with rum", "rum"],
    // "alkolsüz" terimden çok uzakta
    ["Alkolsüz bir akşam için bir kadeh şarap", "şarap"],
  ])("%s -> %s", (text, term) => {
    expect(findAlcoholTerm([text])).toBe(term);
  });

  it("açıklamadaki cümlede de bulur", () => {
    expect(findAlcoholTerm(["Üzerine bir kadeh rom eklenir."])).toBe("rom");
    expect(findAlcoholTerm(["Tatlı. Alkol oranı yüksektir."])).toBe("Alkol");
  });

  it("birden çok metinden ilk eşleşeni döner", () => {
    expect(findAlcoholTerm(["Latte", "Kahlua ile"])).toBe("Kahlua");
    expect(findAlcoholTerm(["Latte", "Sütlü"])).toBeNull();
  });

  it("ayrışık yazım (I + birleşen nokta, o + birleşen iki nokta) birleşik gibi okunur", () => {
    // Dönen sözcük birleştirilmiş (NFC) haliyle yazılır: "LİKÖR".
    expect(findAlcoholTerm(["LI\u0307KO\u0308R"])).toBe("LİKÖR");
    expect(findAlcoholTerm(["S\u0327arap"])).toBe("Şarap");
  });
});

describe("findAlcoholTerm: geçenler", () => {
  it.each([
    // Bugünkü menüden örnekler ve komşu adlar
    "Affogato",
    "Iced Latte",
    "Tiramisu",
    "Cinnamon Roll",
    "Amaretto Latte",
    "Irish Cream Latte",
    "Spanish Latte",
    "Çilekli Matcha",
    "Türk Kahvesi",
    "Çin Çayı",
    "Cinnamon Latte",
    // Listede olmayanlar: şurup ve alkolsüz içecek adları
    "Mojito",
    "Marsala Sosu",
    // Sözcük sınırı: kelimenin içinde ya da başka kelimenin başında
    "Ginger Lemonade",
    "Gingerbread Latte",
    "Roma Salatası",
    "Biraz Sütlü",
    "Rumeli Kahvesi",
    "Winery",
    "Yüksek rakım kahvesi",
    // Alkolsüz olduğu söylenenler
    "Alkolsüz Bira",
    "ALKOLSÜZ BİRA",
    "Alkolsüz şarap",
    "Alkolsüz kırmızı şarap",
    "Alkolsüz Ginger Beer",
    "Non-alcoholic Ginger Beer",
    "%0 alkol",
    "0% alcohol beer",
    "Virgin Mojito",
    "Virgin Rum Punch",
    "Non-alcoholic Beer",
    "Non alkollü bira",
    "Alcohol-free beer",
    "Bira 0.0",
    "0.0 Bira",
    "Bira 0,0",
    "Bira (alkolsüz)",
    // Şurup ve aroma tatları
    "Rom aromalı şurup",
    "Rom Aromalı Latte",
    "Rum flavour syrup",
    "Whiskey flavored syrup",
    "Baileys şurubu",
    "Şarap aroması",
    // Benzerlik ekleri ve komşu sözcükler
    "Şarapsı asidite",
    "Şarapımsı bir tat",
    "Martinik",
    "Martinique Roast",
    "Romantik Latte",
    "Rumba Rolls",
    "Ginseng Latte",
    // Alkol yok diyen açıklama
    "Alkol içermez.",
    "Alkol içermeyen bir içecek",
    "Alcohol free",
    "Kafein ve alkol yoktur.",
  ])("%s", (text) => {
    expect(findAlcoholTerm([text])).toBeNull();
  });

  it("boş ve boşluk metni", () => {
    expect(findAlcoholTerm([])).toBeNull();
    expect(findAlcoholTerm(["", "   "])).toBeNull();
  });
});

describe("findAlcoholTerm: olumsuzlama yalnız kendi ifadesinde", () => {
  it("aroma sözcüğü başka bir cümledeki alkolü temize çıkarmaz", () => {
    expect(findAlcoholTerm(["Vanilya aromalı. Viskili sos."])).toBe("Viskili");
    expect(findAlcoholTerm(["Rom aromalı şurup, viski"])).toBe("viski");
  });

  it("alkolsüz olan ile alkollü olan ayrı ifadede ayrı sayılır", () => {
    expect(findAlcoholTerm(["Alkolsüz bira / Bira"])).toBe("Bira");
    expect(findAlcoholTerm(["Alkolsüz, bira"])).toBe("bira");
  });
});

describe("alcoholRefusalMessage", () => {
  it("menü için Türkçe ve eşleşen sözcüğü söyler", () => {
    expect(alcoholRefusalMessage("menu", "Viskili")).toBe(
      "Alkollü ürün menüye eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Viskili\")",
    );
  });

  it("mağaza için mağazaya der", () => {
    expect(alcoholRefusalMessage("shop", "Rom")).toBe(
      "Alkollü ürün mağazaya eklenemez: uygulama App Store'da 4+ yaş derecesinde. (\"Rom\")",
    );
  });
});

describe("findAlcoholInChange: yalnız değişen alan denetlenir", () => {
  it("yeni kalem (previous yok): ad ve açıklama denetlenir, ilk eşleşen alan döner", () => {
    expect(
      findAlcoholInChange([
        { field: "name", next: "Latte" },
        { field: "desc", next: "Üstüne rom eklenir" },
      ]),
    ).toEqual({ field: "desc", term: "rom" });
    expect(
      findAlcoholInChange([
        { field: "name", next: "Baileys Latte" },
        { field: "desc", next: "Üstüne rom eklenir" },
      ]),
    ).toEqual({ field: "name", term: "Baileys" });
    expect(
      findAlcoholInChange([
        { field: "name", next: "Latte" },
        { field: "desc", next: "Sütlü" },
      ]),
    ).toBeNull();
  });

  it("eski kayıt başka alan yüzünden kilitlenmez: aynı ad (kırpılmış) denetlenmez", () => {
    const stored = { name: "Baileys Latte", desc: "Rom ile" };
    expect(
      findAlcoholInChange([
        { field: "name", next: "Baileys Latte", previous: stored.name },
        { field: "desc", next: "Rom ile ", previous: stored.desc },
      ]),
    ).toBeNull();
  });

  it("değişen alan denetlenir: ad aynı kalıp açıklama alkollüye dönerse ret", () => {
    expect(
      findAlcoholInChange([
        { field: "name", next: "Latte", previous: "Latte" },
        { field: "desc", next: "Viski ile", previous: "Sütlü" },
      ]),
    ).toEqual({ field: "desc", term: "Viski" });
  });

  it("alkollü ad temiz bir ada çevrilebilir (düzeltmek kilitlenmez)", () => {
    expect(
      findAlcoholInChange([
        { field: "name", next: "Latte", previous: "Baileys Latte" },
      ]),
    ).toBeNull();
  });

  it("depoda değer yoksa (null) ve yeni değer alkollüyse ret", () => {
    expect(
      findAlcoholInChange([{ field: "brand", next: "Jack Rum", previous: null }]),
    ).toEqual({ field: "brand", term: "Rum" });
  });
});
