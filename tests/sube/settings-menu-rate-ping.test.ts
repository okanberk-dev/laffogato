import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";
import { LEGAL_TAX_RATES, type TaxRates } from "@/lib/utils/kdv";

// Ayarlarda menünün KDV oranı değişince panele `menu.changed` (S2 inceleme,
// 30 Kas 2026): panelin okumasındaki `taxRatePct`, kendi oranı olmayan
// kalemde ayarın menü oranıdır; ayar yazımı `pub:site`'ı düşürür,
// `pub:menu`'yü değil, yani veri katmanının kancası ping atmaz. Ping
// `updateSettings`'ten, yalnız o oran gerçekten değiştiğinde gider. Veri
// katmanı bellekte tek satırlık bir `settings` tablosu; ping taklit.

const ping = vi.hoisted(() => ({ pingPanelMenu: vi.fn() }));
vi.mock("@/lib/panel/menu-ping", () => ({
  pingPanelMenu: ping.pingPanelMenu,
  sendPanelMenuPing: vi.fn(),
}));

const fake = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  upserts: 0,
  /** The next n reads of the row fail. */
  failSettingsReads: 0,
}));

/** Only what `ensureSeed`, `getSettings` and `updateSettings` send. */
async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text, params } = query;
  if (text.startsWith("SELECT count(*)")) {
    // Every table already seeded: `ensureSeed` writes nothing.
    return { rows: [{ count: 1 }], rowCount: 1 };
  }
  if (text.startsWith('SELECT * FROM "settings"')) {
    if (fake.failSettingsReads > 0) {
      fake.failSettingsReads -= 1;
      throw new Error("connection reset");
    }
    return { rows: [{ ...fake.row }], rowCount: 1 };
  }
  if (text.startsWith('INSERT INTO "settings"')) {
    const cols = /\(([^)]*)\) VALUES/
      .exec(text)![1]
      .split(", ")
      .map((c) => c.replace(/"/g, ""));
    cols.forEach((c, i) => {
      const v = params[i];
      fake.row[c] = c === "taxRates" ? JSON.parse(String(v)) : v;
    });
    fake.upserts += 1;
    return { rows: [], rowCount: 1 };
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

const RATES: TaxRates = { ...LEGAL_TAX_RATES };

beforeEach(() => {
  ping.pingPanelMenu.mockReset();
  fake.upserts = 0;
  fake.failSettingsReads = 0;
  fake.row = { id: "main", name: "Laffogato", taxRates: { ...RATES } };
});

describe("updateSettings ve panelin menü pingi", () => {
  it("menünün oranı değişince bir ping", async () => {
    const { updateSettings } = await import("@/lib/admin/store");
    const saved = await updateSettings({ taxRates: { ...RATES, menu: 8 } });
    expect(saved.taxRates.menu).toBe(8);
    expect(ping.pingPanelMenu).toHaveBeenCalledTimes(1);
  });

  it("aynı oranla kayıt: ping yok", async () => {
    const { updateSettings } = await import("@/lib/admin/store");
    await updateSettings({ taxRates: { ...RATES } });
    expect(fake.upserts).toBe(1);
    expect(ping.pingPanelMenu).not.toHaveBeenCalled();
  });

  it("yalnız başka bir oran (çekirdek, karaoke) değişince: ping yok", async () => {
    const { updateSettings } = await import("@/lib/admin/store");
    await updateSettings({ taxRates: { ...RATES, beans: 1, karaoke: 10 } });
    expect(ping.pingPanelMenu).not.toHaveBeenCalled();
  });

  it("başka bir ayar alanı: ping yok", async () => {
    const { updateSettings } = await import("@/lib/admin/store");
    await updateSettings({ name: "Laffogato Tuzla" });
    await updateSettings({ menuPricesChangedAt: "2026-11-30T09:00:00.000Z" });
    expect(fake.upserts).toBe(2);
    expect(ping.pingPanelMenu).not.toHaveBeenCalled();
  });

  it("ping hata verse de kayıt durur", async () => {
    ping.pingPanelMenu.mockImplementation(() => {
      throw new Error("panel down");
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { updateSettings } = await import("@/lib/admin/store");
    const saved = await updateSettings({ taxRates: { ...RATES, menu: 1 } });
    expect(saved.taxRates.menu).toBe(1);
    expect(fake.row.taxRates).toEqual({ ...RATES, menu: 1 });
    expect(ping.pingPanelMenu).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  it("önceki oran okunamazsa kayıt sürer, ping gider", async () => {
    const { updateSettings } = await import("@/lib/admin/store");
    // Fails the read before the write only; the one after it answers.
    fake.failSettingsReads = 1;
    const saved = await updateSettings({ taxRates: { ...RATES } });
    expect(saved.taxRates.menu).toBe(10);
    expect(fake.upserts).toBe(1);
    expect(ping.pingPanelMenu).toHaveBeenCalledTimes(1);
  });
});
