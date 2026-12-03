import { describe, expect, it } from "vitest";

import {
  baseAt,
  dueHomePrices,
  homePriceWrite,
  latestAppliedAt,
  nextPriceAt,
  priceAt,
  priceRowsQuery,
  splitPriceRows,
  withBranchPrice,
  withHomePrice,
  type BranchPriceRow,
} from "@/lib/panel/branch-prices-core";

// Tuzla'nın zamanlı fiyatı, saf çekirdek (branch-prices-core.ts `baseAt`):
// tabana işlenmemiş ve anı gelmiş en yeni Tuzla satırı tabanın yerine geçer;
// Marina kendi satırı yoksa bu tabana düşer, varsa kendi satırı geçerlidir.

const NOW = new Date("2026-12-03T09:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

const latte = { priceMinor: 13000, priceMinorL: 15000 };
const cake = { priceMinor: 18000, priceMinorL: 0 };

function row(
  effectiveFrom: string,
  priceMinor: number | null,
  priceMinorL = 0,
  over: Partial<BranchPriceRow> = {},
): BranchPriceRow {
  return {
    menuItemId: "mnu-0007",
    branch: "tuzla",
    priceMinor,
    priceMinorL,
    effectiveFrom,
    createdAt: "2026-12-02T10:00:00.000Z",
    createdBy: "panel:Ayşe",
    appliedAt: null,
    ...over,
  };
}

const PAST = iso(NOW.getTime() - HOUR);
const EARLIER = iso(NOW.getTime() - 5 * HOUR);
const FUTURE = iso(NOW.getTime() + 20 * HOUR);

describe("baseAt: Tuzla'nın o anki tabanı", () => {
  it("satır yoksa kalemin kendi fiyatı", () => {
    expect(baseAt(latte, [], NOW)).toEqual({
      priceMinor: 13000,
      priceMinorL: 15000,
      from: null,
    });
    expect(baseAt(latte, undefined, NOW).from).toBeNull();
  });

  it("anı gelmemiş satır tabanı değiştirmez", () => {
    expect(baseAt(latte, [row(FUTURE, 14000, 16000)], NOW)).toEqual({
      priceMinor: 13000,
      priceMinorL: 15000,
      from: null,
    });
  });

  it("anı gelmiş, tabana işlenmemiş satır tabanın yerine geçer", () => {
    expect(baseAt(latte, [row(PAST, 14000, 16000)], NOW)).toEqual({
      priceMinor: 14000,
      priceMinorL: 16000,
      from: PAST,
    });
    // Anı tam şimdi: geçerli.
    expect(
      baseAt(latte, [row(iso(NOW.getTime()), 14000)], NOW).priceMinor,
    ).toBe(14000);
  });

  it("tabana işlenmiş satır okunmaz (taban zaten odur, sonraki elle yazım kazanır)", () => {
    expect(
      baseAt(
        latte,
        [
          row(PAST, 14000, 16000, {
            appliedAt: iso(NOW.getTime() - 50 * 60_000),
          }),
        ],
        NOW,
      ),
    ).toEqual({ priceMinor: 13000, priceMinorL: 15000, from: null });
  });

  it("iki satırın anı gelmişse en yenisi", () => {
    expect(
      baseAt(
        latte,
        [row(PAST, 14500), row(EARLIER, 14000), row(FUTURE, 99000)],
        NOW,
      ),
    ).toMatchObject({ priceMinor: 14500, from: PAST });
  });

  it("L 0: tabanın L'si kalır; tek boylu kalem tek boylu kalır", () => {
    expect(baseAt(latte, [row(PAST, 14000, 0)], NOW)).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 15000,
    });
    expect(baseAt(cake, [row(PAST, 19000, 21000)], NOW)).toMatchObject({
      priceMinor: 19000,
      priceMinorL: 0,
    });
  });

  it("işlenmiş satırdan eski ya da aynı anlı bekleyen satır okunmaz", () => {
    const applied = row(PAST, 14500, 0, { appliedAt: iso(NOW.getTime()) });
    // Taban zaten 14500 (işlendi); eski anlı bekleyen satır onu geri almaz.
    expect(
      baseAt(
        { priceMinor: 14500, priceMinorL: 15000 },
        [applied, row(EARLIER, 14000)],
        NOW,
      ),
    ).toMatchObject({ priceMinor: 14500, from: null });
    expect(
      baseAt(
        { priceMinor: 14500, priceMinorL: 15000 },
        [applied, row(PAST, 99000)],
        NOW,
      ).priceMinor,
    ).toBe(14500);
    // İşlenmişten yeni olan okunur.
    const later = iso(NOW.getTime() - 10 * 60_000);
    expect(
      baseAt(
        { priceMinor: 14500, priceMinorL: 15000 },
        [applied, row(later, 15000)],
        NOW,
      ),
    ).toMatchObject({ priceMinor: 15000, from: later });
    expect(latestAppliedAt([applied, row(EARLIER, 1)])).toBe(Date.parse(PAST));
    expect(latestAppliedAt([row(EARLIER, 1)])).toBeNull();
  });

  it("başka şubenin satırı ve null fiyat taban sayılmaz", () => {
    expect(
      baseAt(
        latte,
        [row(PAST, 14000, 0, { branch: "marina" }), row(PAST, null)],
        NOW,
      ),
    ).toMatchObject({ priceMinor: 13000, from: null });
  });
});

describe("priceAt: Marina Tuzla'nın tabanına düşer, kendi satırı varsa o", () => {
  const tuzlaDue = row(PAST, 14000, 16000);
  const marinaOwn = row(EARLIER, 14500, 16500, { branch: "marina" });

  it("Marina'nın satırı yokken Tuzla'nın anı gelmiş satırını izler", () => {
    expect(priceAt(latte, "marina", [], [tuzlaDue], NOW)).toEqual({
      priceMinor: 14000,
      priceMinorL: 16000,
      from: null,
      basePriceMinor: 14000,
      basePriceMinorL: 16000,
      baseFrom: PAST,
    });
  });

  it("Marina'nın kendi satırı geçerliyse o kazanır; taban yine Tuzla'nınki", () => {
    expect(priceAt(latte, "marina", [marinaOwn], [tuzlaDue], NOW)).toEqual({
      priceMinor: 14500,
      priceMinorL: 16500,
      from: EARLIER,
      basePriceMinor: 14000,
      basePriceMinorL: 16000,
      baseFrom: PAST,
    });
  });

  it("Marina'nın 'tabana dön' satırı Tuzla'nın o anki tabanına döner", () => {
    const back = row(EARLIER, null, 0, { branch: "marina" });
    expect(priceAt(latte, "marina", [back], [tuzlaDue], NOW)).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 16000,
    });
  });

  it("Tuzla'da fiyat tabanın kendisidir; `from` tabanın satırı", () => {
    expect(priceAt(latte, "tuzla", [marinaOwn], [tuzlaDue], NOW)).toMatchObject(
      {
        priceMinor: 14000,
        priceMinorL: 16000,
        from: PAST,
      },
    );
  });

  it("withBranchPrice: basePriceMinor geçerli taban; dördüncü argüman yoksa eskisi gibi", () => {
    expect(withBranchPrice(latte, [], NOW, [tuzlaDue])).toMatchObject({
      priceMinor: 14000,
      basePriceMinor: 14000,
      basePriceMinorL: 16000,
      priceFrom: null,
    });
    expect(withBranchPrice(latte, [marinaOwn], NOW)).toMatchObject({
      priceMinor: 14500,
      basePriceMinor: 13000,
      priceFrom: EARLIER,
    });
  });

  it("withHomePrice: Tuzla okumasının biçimi aynı, yalnız değer", () => {
    const item = { id: "mnu-0007", ...latte };
    expect(withHomePrice(item, [], NOW)).toBe(item);
    expect(withHomePrice(item, [tuzlaDue], NOW)).toEqual({
      id: "mnu-0007",
      priceMinor: 14000,
      priceMinorL: 16000,
    });
  });
});

describe("okuma ve sonraki an", () => {
  it("priceRowsQuery: Tuzla yalnız bekleyenleri, öteki şube kendi satırıyla birlikte", () => {
    expect(priceRowsQuery("tuzla")).toEqual({ pendingOnly: true });
    expect(priceRowsQuery("marina")).toEqual({ withPendingHome: true });
  });

  it("splitPriceRows: şubenin satırları ve Tuzla'nın bekleyenleri ayrılır", () => {
    const own = row(EARLIER, 14500, 0, { branch: "marina" });
    const pending = row(FUTURE, 14000);
    const applied = row(PAST, 13500, 0, { appliedAt: PAST });
    expect(splitPriceRows([own, pending, applied], "marina")).toEqual({
      own: [own],
      home: [pending],
    });
    expect(splitPriceRows([own, pending, applied], "tuzla")).toEqual({
      own: [],
      home: [pending],
    });
  });

  it("Tuzla'nın gelecek satırı Marina'nın da sonraki anıdır", () => {
    const marinaLater = row(iso(NOW.getTime() + 40 * HOUR), 15000, 0, {
      branch: "marina",
    });
    expect(nextPriceAt([marinaLater, row(FUTURE, 14000)], NOW)).toBe(FUTURE);
  });
});

describe("dueHomePrices ve homePriceWrite: tabana işleme planı", () => {
  it("kalem başına anı gelmiş bekleyenler, eskiden yeniye; en yenisi yazılır", () => {
    const a = row(EARLIER, 14000);
    const b = row(PAST, 14500);
    const other = row(PAST, 9000, 0, { menuItemId: "mnu-0001" });
    expect(
      dueHomePrices(
        [b, row(FUTURE, 99000), a, row(PAST, 1, 0, { appliedAt: PAST }), other],
        NOW,
      ),
    ).toEqual([
      { menuItemId: "mnu-0001", latest: other, older: [] },
      { menuItemId: "mnu-0007", latest: b, older: [a] },
    ]);
    expect(dueHomePrices([row(FUTURE, 14000)], NOW)).toEqual([]);
  });

  it("homePriceWrite: M her zaman; L yalnız kendi L'si varsa ve kalem L satıyorsa", () => {
    expect(homePriceWrite(latte, row(PAST, 14000, 16000))).toEqual({
      priceMinor: 14000,
      priceMinorL: 16000,
    });
    expect(homePriceWrite(latte, row(PAST, 14000, 0))).toEqual({
      priceMinor: 14000,
    });
    // Site L'yi o arada kapattı: L yazılmaz, açılmaz.
    expect(homePriceWrite(cake, row(PAST, 19000, 21000))).toEqual({
      priceMinor: 19000,
    });
    // Taban zaten o fiyat: yazılacak bir şey yok.
    expect(homePriceWrite(latte, row(PAST, 13000, 15000))).toEqual({});
  });
});
