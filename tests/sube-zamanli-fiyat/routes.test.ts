import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { homePriceWrite } from "@/lib/panel/branch-prices-core";
import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// Tuzla'nın zamanlı fiyatı uçta ve tabana işlenmesi (docs/PANEL-MENU.md
// "Şube fiyatı"): köşkün paneli `branch: "tuzla"` ile `branchPrice` yazar,
// satır Marina'nınkiyle aynı tabloda durur; anı gelince okumada tabanın
// yerine geçer ve bir kez `menu_items`'a işlenir (home-prices.ts gerçek
// kodu). Tablolar bellekte: `menu_item_branch_prices` satırları ve kalemler.

type Row = {
  menuItemId: string;
  branch: string;
  priceMinor: number | null;
  priceMinorL: number;
  effectiveFrom: string;
  createdAt: string;
  createdBy: string;
  appliedAt?: string | null;
};
type Item = {
  id: string;
  name: string;
  categoryKey: string;
  priceMinor: number;
  priceMinorL: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: string;
};

const db = vi.hoisted(() => ({
  rows: [] as Row[],
  items: [] as Item[],
  /** Base prices written by the fold (the SQL function's step 4). */
  baseWrites: 0,
}));

const store = vi.hoisted(() => ({
  getMenuItemForPanel: vi.fn(),
  listMenuItemsForPanel: vi.fn(),
  setMenuItemSaleFields: vi.fn(),
  markMenuPricesChanged: vi.fn(),
  listMenuItems: vi.fn(),
  getSettings: vi.fn(),
  MENU_CATEGORY_KEYS: ["espresso", "dessert"],
  MENU_CATEGORY_LABELS: { espresso: "Espresso", dessert: "Tatlılar" },
}));
const availability = vi.hoisted(() => ({
  getBranchAvailability: vi.fn(),
  listBranchAvailability: vi.fn(),
  listNotListedRows: vi.fn(),
  writeBranchAvailability: vi.fn(),
}));
const prices = vi.hoisted(() => ({
  listBranchPrices: vi.fn(),
  insertBranchPrice: vi.fn(),
  deleteFutureBranchPrice: vi.fn(),
  foldHomePrice: vi.fn(),
}));
const panelImages = vi.hoisted(() => ({ listMenuImagesForPanel: vi.fn() }));
const audit = vi.hoisted(() => ({ safeAudit: vi.fn() }));

vi.mock("@/lib/admin/store", () => store);
vi.mock("@/lib/admin/menu-availability", () => availability);
vi.mock("@/lib/admin/menu-branch-prices", () => prices);
vi.mock("@/lib/admin/menu-panel-images", () => panelImages);
vi.mock("@/lib/admin/audit", () => audit);

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";
const NOW = Date.parse("2026-12-03T09:00:00.000Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();

const latte: Item = {
  id: "mnu-0007",
  name: "Latte",
  categoryKey: "espresso",
  priceMinor: 13000,
  priceMinorL: 15000,
  isActive: true,
  sortOrder: 1,
  updatedAt: "2026-11-20T08:00:00.000Z",
};
const cake: Item = {
  id: "mnu-0059",
  name: "Cheesecake",
  categoryKey: "dessert",
  priceMinor: 18000,
  priceMinorL: 0,
  isActive: true,
  sortOrder: 1,
  updatedAt: "2026-11-20T08:00:00.000Z",
};

function row(
  effectiveFrom: string,
  priceMinor: number | null,
  priceMinorL = 0,
  over: Partial<Row> = {},
): Row {
  return {
    menuItemId: "mnu-0007",
    branch: "tuzla",
    priceMinor,
    priceMinorL,
    effectiveFrom,
    createdAt: iso(NOW - HOUR),
    createdBy: "panel:Ayşe",
    appliedAt: null,
    ...over,
  };
}

function signed(
  who: "panel" | "lafpos",
  method: "GET" | "POST",
  path: string,
  body?: object,
): Request {
  const url = new URL(path, BASE);
  const raw = body === undefined ? "" : JSON.stringify(body);
  const key = who === "panel" ? PANEL_KEY : LAFPOS_KEY;
  return new Request(url, {
    method,
    headers: {
      ...signedHeaders(key, method, url, raw),
      ...(raw ? { "content-type": "application/json" } : {}),
    },
    ...(raw ? { body: raw } : {}),
  });
}

async function get(who: "panel" | "lafpos", query = "") {
  const { GET } = await import("@/app/api/panel/menu/route");
  const res = await GET(signed(who, "GET", `/api/panel/menu${query}`));
  return { status: res.status, body: await res.json() };
}

async function post(body: object, who: "panel" | "lafpos" = "panel") {
  const { POST } = await import("@/app/api/panel/menu/route");
  const res = await POST(signed(who, "POST", "/api/panel/menu", body));
  return { status: res.status, body: await res.json() };
}

function itemOf(body: { items: { id: string }[] }, id = "mnu-0007") {
  return body.items.find((i) => i.id === id) as Record<string, unknown>;
}

const env = { ...process.env };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.LAFPOS_BRANCHES;
  delete process.env.SITE_BRANCHES;
  for (const group of [store, availability, prices, panelImages, audit]) {
    for (const fn of Object.values(group)) {
      if (typeof fn === "function" && "mockReset" in fn) fn.mockReset();
    }
  }
  db.items = [{ ...latte }, { ...cake }];
  db.rows = [];
  db.baseWrites = 0;

  store.listMenuItemsForPanel.mockImplementation(async () =>
    db.items.map((i) => ({ ...i })),
  );
  store.getMenuItemForPanel.mockImplementation(async (id: string) => {
    const it = db.items.find((i) => i.id === id);
    return it ? { ...it } : null;
  });
  // The store's conditional UPDATE: only while `where` still holds.
  store.setMenuItemSaleFields.mockImplementation(
    async (id: string, fields: Partial<Item>, where?: Partial<Item> | null) => {
      const it = db.items.find((i) => i.id === id);
      if (!it) return null;
      for (const [k, v] of Object.entries(where ?? {})) {
        if (it[k as keyof Item] !== v) return null;
      }
      Object.assign(it, fields, { updatedAt: new Date().toISOString() });
      return { ...it };
    },
  );
  store.getSettings.mockResolvedValue({
    taxRates: { menu: 10 },
    menuPricesChangedAt: "",
  });
  availability.listBranchAvailability.mockResolvedValue(new Map());
  availability.listNotListedRows.mockResolvedValue([]);
  availability.getBranchAvailability.mockResolvedValue(null);
  panelImages.listMenuImagesForPanel.mockResolvedValue(new Map());

  // menu-branch-prices.ts over the table in memory, its filters as the SQL.
  prices.listBranchPrices.mockImplementation(
    async (
      branch?: string,
      ids?: string[],
      opts: { pendingOnly?: boolean; withPendingHome?: boolean } = {},
    ) =>
      db.rows
        .filter((r) => {
          if (ids && !ids.includes(r.menuItemId)) return false;
          if (opts.pendingOnly && r.appliedAt) return false;
          if (branch === undefined) return true;
          if (opts.withPendingHome && branch !== "tuzla") {
            return (
              r.branch === branch || (r.branch === "tuzla" && !r.appliedAt)
            );
          }
          return r.branch === branch;
        })
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .map((r) => ({ ...r })),
  );
  prices.insertBranchPrice.mockImplementation(async (r: Row) => {
    if (!db.items.some((i) => i.id === r.menuItemId)) {
      return { ok: false, reason: "gone" };
    }
    if (
      db.rows.some(
        (x) =>
          x.menuItemId === r.menuItemId &&
          x.branch === r.branch &&
          x.effectiveFrom === r.effectiveFrom,
      )
    ) {
      return { ok: false, reason: "stale" };
    }
    const stored = { ...r, appliedAt: null };
    db.rows.push(stored);
    return { ok: true, row: { ...r } };
  });
  prices.deleteFutureBranchPrice.mockImplementation(
    async (id: string, branch: string, from: string, notBefore: Date) => {
      const i = db.rows.findIndex(
        (x) =>
          x.menuItemId === id &&
          x.branch === branch &&
          x.effectiveFrom === from &&
          x.effectiveFrom >= notBefore.toISOString() &&
          !x.appliedAt,
      );
      if (i < 0) return false;
      db.rows.splice(i, 1);
      return true;
    },
  );
  // `apply_due_home_price` (SQL, one transaction) over the tables in memory;
  // the real function runs in fold-db.test.ts against Postgres.
  prices.foldHomePrice.mockImplementation(
    async (id: string, branch: string, now: Date) => {
      const it = db.items.find((i) => i.id === id);
      if (!it) return [];
      const at = now.toISOString();
      const due = db.rows.filter(
        (r) =>
          r.menuItemId === id &&
          r.branch === branch &&
          !r.appliedAt &&
          r.effectiveFrom <= at,
      );
      const latest = due
        .filter((r) => r.priceMinor !== null)
        .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
        .at(-1);
      if (!latest) return [];
      const newest = db.rows
        .filter(
          (r) => r.menuItemId === id && r.branch === branch && r.appliedAt,
        )
        .map((r) => r.effectiveFrom)
        .sort()
        .at(-1);
      const previous = { m: it.priceMinor, l: it.priceMinorL };
      let written = false;
      if (!newest || newest < latest.effectiveFrom) {
        const fields = homePriceWrite(it, latest);
        if (Object.keys(fields).length > 0) {
          Object.assign(it, fields, { updatedAt: at });
          db.baseWrites++;
          written = true;
        }
      }
      for (const r of due) r.appliedAt = at;
      return due.map((r) => ({
        menuItemId: id,
        effectiveFrom: r.effectiveFrom,
        createdBy: r.createdBy,
        name: it.name,
        previousMinor: previous.m,
        previousMinorL: previous.l,
        priceMinor: it.priceMinor,
        priceMinorL: it.priceMinorL,
        written: written && r === latest,
      }));
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  process.env = { ...env };
});

const LATER = iso(NOW + 20 * HOUR); // yarın 05:00 İstanbul gibi
const tuzlaWrite = (branchPrice: object, extra: object = {}) => ({
  id: "mnu-0007",
  branch: "tuzla",
  actor: "Ayşe",
  branchPrice,
  ...extra,
});

describe("okuma: writes.homeBranchPrice ve Tuzla'nın satırları", () => {
  it("bayrak duyurulur; panele Tuzla'nın satırları appliedAt ile gider, sonraki an Tuzla'da da", async () => {
    db.rows = [
      row(LATER, 14000, 16000),
      row(iso(NOW - 24 * HOUR), 12500, 0, { appliedAt: iso(NOW - 23 * HOUR) }),
    ];
    const res = await get("panel");
    expect(res.status).toBe(200);
    expect(res.body.writes.homeBranchPrice).toBe(true);
    expect(res.body.branch).toBe("tuzla");
    expect(res.body.nextPriceAt).toBe(LATER);
    expect(res.body.branchPrices).toEqual([
      {
        id: "mnu-0007",
        branch: "tuzla",
        priceMinor: 12500,
        priceMinorL: 0,
        effectiveFrom: iso(NOW - 24 * HOUR),
        createdAt: iso(NOW - HOUR),
        appliedAt: iso(NOW - 23 * HOUR),
      },
      {
        id: "mnu-0007",
        branch: "tuzla",
        priceMinor: 14000,
        priceMinorL: 16000,
        effectiveFrom: LATER,
        createdAt: iso(NOW - HOUR),
        appliedAt: null,
      },
    ]);
    // Anı gelmemiş: taban aynen, Tuzla okumasının biçimi aynı.
    const item = itemOf(res.body);
    expect(item).toMatchObject({ priceMinor: 13000, priceMinorL: 15000 });
    expect(item).not.toHaveProperty("basePriceMinor");
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
  });

  it("anı gelince okuma satırı tabana bir kez işler: menu_items, fiyat listesi tarihi, olay kaydı, appliedAt", async () => {
    db.rows = [row(LATER, 14000, 16000)];
    vi.setSystemTime(Date.parse(LATER) + 10 * MIN);
    const res = await get("panel");
    expect(itemOf(res.body)).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 16000,
    });
    expect(db.items[0]).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 16000,
    });
    expect(db.baseWrites).toBe(1);
    // Tek çağrı, tek işlem (apply_due_home_price).
    expect(prices.foldHomePrice).toHaveBeenCalledWith(
      "mnu-0007",
      "tuzla",
      new Date(Date.parse(LATER) + 10 * MIN),
    );
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(store.markMenuPricesChanged).toHaveBeenCalledWith(new Date(LATER));
    expect(audit.safeAudit).toHaveBeenCalledWith({
      action: "update",
      entity: "menu_item",
      entityId: "mnu-0007",
      actor: "panel:Ayşe",
      payload: {
        name: "Latte",
        priceMinor: 14000,
        priceMinorL: 16000,
        branch: "tuzla",
        scheduledFrom: LATER,
        via: "panel",
      },
    });
    expect(db.rows[0].appliedAt).toBe(iso(Date.parse(LATER) + 10 * MIN));
    expect(res.body.branchPrices[0].appliedAt).toBe(db.rows[0].appliedAt);

    // İkinci okuma bir şey yazmaz.
    await get("panel");
    expect(db.baseWrites).toBe(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
  });

  it("Marina'nın kasası: kendi satırı yokken Tuzla'nın anı gelmiş fiyatına düşer, kendi satırı varsa o", async () => {
    db.rows = [
      row(LATER, 14000, 16000),
      row(iso(NOW - HOUR), 14500, 16500, {
        menuItemId: "mnu-0059",
        branch: "marina",
        priceMinorL: 0,
      }),
      row(LATER, 19000, 0, { menuItemId: "mnu-0059" }),
    ];
    // Anı gelmeden: taban.
    let res = await get("lafpos");
    expect(res.body.branch).toBe("marina");
    expect(itemOf(res.body)).toMatchObject({
      priceMinor: 13000,
      basePriceMinor: 13000,
      priceFrom: null,
    });
    expect(res.body.nextPriceAt).toBe(LATER);
    // İşleme başarısız olsa da (okuma anında yazılamaz) okuma doğru fiyatı verir.
    prices.foldHomePrice.mockRejectedValue(new Error("db down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.setSystemTime(Date.parse(LATER) + MIN);
    res = await get("lafpos");
    log.mockRestore();
    expect(itemOf(res.body)).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 16000,
      basePriceMinor: 14000,
      basePriceMinorL: 16000,
      priceFrom: null,
    });
    // Marina'nın kendi satırı Tuzla'nın yeni tabanından önce gelir.
    expect(itemOf(res.body, "mnu-0059")).toMatchObject({
      priceMinor: 14500,
      priceMinorL: 0,
      basePriceMinor: 19000,
    });
    expect(db.items[0].priceMinor).toBe(13000);
  });
});

describe("POST branchPrice branch: tuzla", () => {
  it("yarından geçerli Tuzla fiyatı yazılır; taban değişmez, yanıt Tuzla'nın satırları", async () => {
    const res = await post(
      tuzlaWrite({
        priceMinor: 14000,
        priceMinorL: 16000,
        effectiveFrom: LATER,
      }),
    );
    expect(res.status).toBe(200);
    expect(prices.insertBranchPrice).toHaveBeenCalledWith({
      menuItemId: "mnu-0007",
      branch: "tuzla",
      priceMinor: 14000,
      priceMinorL: 16000,
      effectiveFrom: LATER,
      createdAt: iso(NOW),
      createdBy: "panel:Ayşe",
    });
    expect(res.body.item).toMatchObject({
      priceMinor: 13000,
      priceMinorL: 15000,
    });
    expect(res.body.item).not.toHaveProperty("basePriceMinor");
    expect(res.body.branchPrices).toEqual([
      {
        id: "mnu-0007",
        branch: "tuzla",
        priceMinor: 14000,
        priceMinorL: 16000,
        effectiveFrom: LATER,
        createdAt: iso(NOW),
        appliedAt: null,
      },
    ]);
    expect(store.setMenuItemSaleFields).not.toHaveBeenCalled();
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
    expect(audit.safeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: "panel:Ayşe",
        payload: expect.objectContaining({ branch: "tuzla", via: "panel" }),
      }),
    );
  });

  it("Tuzla'ya priceMinor null (tabana dön) 400 branchPrice.priceMinor; hiçbir şey okunmaz", async () => {
    const res = await post(
      tuzlaWrite({ priceMinor: null, effectiveFrom: LATER }),
    );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: "invalid",
      field: "branchPrice.priceMinor",
    });
    expect(prices.insertBranchPrice).not.toHaveBeenCalled();
    expect(store.getMenuItemForPanel).not.toHaveBeenCalled();
  });

  it("seçenek kalemi Tuzla'da da 400 id; LafPOS 403", async () => {
    const option = await post(
      tuzlaWrite(
        { priceMinor: 2000, effectiveFrom: LATER },
        { id: "mnu-0081" },
      ),
    );
    expect(option.status).toBe(400);
    expect(option.body).toEqual({ error: "invalid", field: "id" });
    const till = await post(
      tuzlaWrite({ priceMinor: 14000, effectiveFrom: LATER }),
      "lafpos",
    );
    expect(till.status).toBe(403);
    expect(prices.insertBranchPrice).not.toHaveBeenCalled();
  });

  it("tek boylu kaleme L: 409 single_size; geçmiş an 400", async () => {
    const l = await post(
      tuzlaWrite(
        { priceMinor: 19000, priceMinorL: 21000, effectiveFrom: LATER },
        { id: "mnu-0059" },
      ),
    );
    expect(l.status).toBe(409);
    expect(l.body).toEqual({ error: "single_size" });
    const past = await post(
      tuzlaWrite({ priceMinor: 14000, effectiveFrom: iso(NOW - 10 * MIN) }),
    );
    expect(past.status).toBe(400);
    expect(past.body.field).toBe("branchPrice.effectiveFrom");
    expect(prices.insertBranchPrice).not.toHaveBeenCalled();
  });

  it("aynı yazım yeniden gelirse 200 ve aynı gövde; ikinci satır ve olay kaydı yok", async () => {
    const body = tuzlaWrite({ priceMinor: 14000, effectiveFrom: LATER });
    const first = await post(body);
    vi.setSystemTime(NOW + 9_000);
    const again = await post(body);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(db.rows).toHaveLength(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    // O anda başka fiyat: 409 stale, Tuzla'nın satırlarıyla.
    const other = await post(
      tuzlaWrite({ priceMinor: 14500, effectiveFrom: LATER }),
    );
    expect(other.status).toBe(409);
    expect(other.body.error).toBe("stale");
    expect(other.body.branchPrices).toHaveLength(1);
  });

  it("şimdiki an ('Hemen' branchPrice ile): saklanır ve hemen tabana işlenir", async () => {
    const at = iso(NOW - 2 * MIN);
    const res = await post(
      tuzlaWrite({ priceMinor: 14000, effectiveFrom: at }),
    );
    expect(res.status).toBe(200);
    expect(db.items[0].priceMinor).toBe(14000);
    // L'si yok: tabanın L'si kalır.
    expect(db.items[0].priceMinorL).toBe(15000);
    expect(db.rows[0].appliedAt).toBe(iso(NOW));
    expect(res.body.item).toMatchObject({
      priceMinor: 14000,
      priceMinorL: 15000,
    });
    expect(res.body.branchPrices[0].appliedAt).toBe(iso(NOW));
    // Aynı istek yeniden gelirse de başarı (satır işlenmiş olsa da).
    const again = await post(
      tuzlaWrite({ priceMinor: 14000, effectiveFrom: at }),
    );
    expect(again.status).toBe(200);
    expect(db.baseWrites).toBe(1);
  });

  it("işlenmiş Tuzla satırından eski ya da aynı anlı yeni satır: 409 stale, yazılmaz", async () => {
    // 1 dakika önce geçerli olan satır tabana işlendi; panelin eski görünümü
    // 5 dakikalık pay içinde 3 dakika öncesine fiyat gönderiyor.
    db.rows = [row(iso(NOW - MIN), 14000, 0, { appliedAt: iso(NOW - 30_000) })];
    db.items[0].priceMinor = 14000;
    for (const effectiveFrom of [iso(NOW - 3 * MIN), iso(NOW - MIN)]) {
      const res = await post(tuzlaWrite({ priceMinor: 15500, effectiveFrom }));
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: "stale",
        item: expect.objectContaining({ id: "mnu-0007", priceMinor: 14000 }),
        branchPrices: [
          expect.objectContaining({ appliedAt: iso(NOW - 30_000) }),
        ],
      });
    }
    expect(prices.insertBranchPrice).not.toHaveBeenCalled();
    expect(db.items[0].priceMinor).toBe(14000);
    // Aynı satırın yeniden gönderimi (zaten işlenmiş) yine başarı.
    const same = await post(
      tuzlaWrite({ priceMinor: 14000, effectiveFrom: iso(NOW - MIN) }),
    );
    expect(same.status).toBe(200);
  });

  it("iptal: henüz gelmemiş satır silinir; tabana işlenmiş satır 409 stale", async () => {
    db.rows = [
      row(LATER, 14000),
      row(iso(NOW - HOUR), 12500, 0, { appliedAt: iso(NOW - 50 * MIN) }),
    ];
    const ok = await post(tuzlaWrite({ effectiveFrom: LATER, cancel: true }));
    expect(ok.status).toBe(200);
    expect(prices.deleteFutureBranchPrice).toHaveBeenCalledWith(
      "mnu-0007",
      "tuzla",
      LATER,
      new Date(NOW),
    );
    expect(db.rows.map((r) => r.effectiveFrom)).toEqual([iso(NOW - HOUR)]);

    prices.deleteFutureBranchPrice.mockClear();
    const applied = await post(
      tuzlaWrite({ effectiveFrom: iso(NOW - HOUR), cancel: true }),
    );
    expect(applied.status).toBe(409);
    expect(applied.body.error).toBe("stale");
    expect(applied.body.branchPrices).toEqual([
      expect.objectContaining({
        branch: "tuzla",
        appliedAt: iso(NOW - 50 * MIN),
      }),
    ]);
    expect(prices.deleteFutureBranchPrice).not.toHaveBeenCalled();
  });

  it("Marina'nın yanıtında Tuzla'nın satırları yok; taban Tuzla'nın geçerli fiyatı", async () => {
    db.rows = [row(iso(NOW - HOUR), 14000)];
    // İşlenmeden kalsın: okumanın çözümü görülsün.
    prices.foldHomePrice.mockResolvedValue([]);
    const res = await post({
      id: "mnu-0007",
      branch: "marina",
      actor: "Ayşe",
      branchPrice: { priceMinor: 15500, effectiveFrom: LATER },
    });
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({
      priceMinor: 14000,
      basePriceMinor: 14000,
      priceFrom: null,
    });
    expect(res.body.branchPrices).toEqual([
      expect.objectContaining({ branch: "marina", effectiveFrom: LATER }),
    ]);
  });
});

describe("elle taban yazımı zamanlı satırdan sonra gelir", () => {
  it("anı gelmiş satır önce işlenir, sonra elle yazılan fiyat kalır", async () => {
    db.rows = [row(iso(NOW - HOUR), 14000)];
    const res = await post({
      id: "mnu-0007",
      priceMinor: 15000,
      actor: "Ayşe",
    });
    expect(res.status).toBe(200);
    expect(db.items[0].priceMinor).toBe(15000);
    expect(db.rows[0].appliedAt).toBe(iso(NOW));
    expect(res.body.item).toMatchObject({ priceMinor: 15000 });
    // Sonraki okuma işlenmiş satırı okumaz: elle yazılan fiyat kalır.
    expect(itemOf((await get("panel")).body)).toMatchObject({
      priceMinor: 15000,
    });
  });

  it("panelin eski expect'i (işlemeden önceki taban) 409 stale alır", async () => {
    db.rows = [row(iso(NOW - HOUR), 14000)];
    const res = await post({
      id: "mnu-0007",
      priceMinor: 15000,
      actor: "Ayşe",
      expect: { priceMinor: 12000 },
    });
    expect(res.status).toBe(409);
    expect(res.body.item).toMatchObject({ priceMinor: 14000 });
  });
});

describe("applyDueHomePrices", () => {
  it("iki kez koşmak bir kez yazar; iki satırın anı gelmişse yeni olan yazılır, eskisi işlenmiş sayılır", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    db.rows = [
      row(iso(NOW - 3 * HOUR), 14000),
      row(iso(NOW - HOUR), 14500, 16500),
      row(LATER, 99000),
    ];
    const first = await applyDueHomePrices(new Date(NOW));
    expect(first).toEqual([
      {
        menuItemId: "mnu-0007",
        effectiveFrom: iso(NOW - 3 * HOUR),
        written: false,
      },
      { menuItemId: "mnu-0007", effectiveFrom: iso(NOW - HOUR), written: true },
    ]);
    expect(db.items[0]).toMatchObject({
      priceMinor: 14500,
      priceMinorL: 16500,
    });
    expect(db.baseWrites).toBe(1);
    expect(prices.foldHomePrice).toHaveBeenCalledTimes(1);
    expect(db.rows.map((r) => !!r.appliedAt)).toEqual([true, true, false]);
    expect(await applyDueHomePrices(new Date(NOW))).toEqual([]);
    expect(db.baseWrites).toBe(1);
  });

  it("aynı anda iki koşu: satırı yalnız biri alır, taban bir kez yazılır", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    db.rows = [row(iso(NOW - HOUR), 14000)];
    const [a, b] = await Promise.all([
      applyDueHomePrices(new Date(NOW)),
      applyDueHomePrices(new Date(NOW)),
    ]);
    expect([...a, ...b]).toHaveLength(1);
    expect(db.baseWrites).toBe(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
  });

  it("işleme başarısız olursa satır bekler: okuyucular yine zamanlı fiyatı verir, sonraki koşu işler", async () => {
    const { applyDueHomePrices, safeApplyDueHomePrices } =
      await import("@/lib/admin/home-prices");
    db.rows = [row(iso(NOW - HOUR), 14000)];
    prices.foldHomePrice.mockRejectedValueOnce(new Error("timeout"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await safeApplyDueHomePrices(new Date(NOW))).toEqual([]);
    log.mockRestore();
    expect(db.rows[0].appliedAt).toBeNull();
    expect(db.items[0].priceMinor).toBe(13000);
    expect(audit.safeAudit).not.toHaveBeenCalled();
    expect(await applyDueHomePrices(new Date(NOW))).toEqual([
      { menuItemId: "mnu-0007", effectiveFrom: iso(NOW - HOUR), written: true },
    ]);
    expect(db.items[0].priceMinor).toBe(14000);
  });

  it("daha yeni bir satır başka koşuda işlendiyse eskisi tabana yazılmaz", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    db.rows = [
      row(iso(NOW - 2 * HOUR), 14000),
      row(iso(NOW - HOUR), 14500, 0, { appliedAt: iso(NOW - MIN) }),
    ];
    const res = await applyDueHomePrices(new Date(NOW));
    expect(res).toEqual([
      {
        menuItemId: "mnu-0007",
        effectiveFrom: iso(NOW - 2 * HOUR),
        written: false,
      },
    ]);
    expect(db.baseWrites).toBe(0);
  });

  it("fiyat listesinin tarihi geri gitmez", async () => {
    const { applyDueHomePrices } = await import("@/lib/admin/home-prices");
    store.getSettings.mockResolvedValue({
      taxRates: { menu: 10 },
      menuPricesChangedAt: iso(NOW - 10 * MIN),
    });
    db.rows = [row(iso(NOW - HOUR), 14000)];
    await applyDueHomePrices(new Date(NOW));
    expect(db.items[0].priceMinor).toBe(14000);
    expect(store.markMenuPricesChanged).not.toHaveBeenCalled();
  });
});
