import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDb, type ExecutorResult } from "@/lib/db/client";
import type { CompiledQuery } from "@/lib/db/sql";

// DN-site-a (1 Ara 2026): her şubenin kendi elle Açık / Kapalı anahtarı.
// Tuzla'nınki `venue_status` `main` satırı, öteki şubeninki `branch:<kimlik>`
// satırı (göç yok); yazım, okuma, GET /live-status?branch=, panel eylemi ve
// /masa başlığı. Veritabanı bellekte: gerçek `venue.ts` ve gerçek SQL derleyici
// koşar, satırlar bir Map'te durur.

type Row = Record<string, unknown>;

const mem = vi.hoisted(() => ({
  rows: new Map<string, Row>(),
  writes: [] as string[],
}));

async function execute(query: CompiledQuery): Promise<ExecutorResult> {
  const { text, params } = query;
  if (/^SELECT \* FROM "venue_status" WHERE "id" IN/.test(text)) {
    const rows = (params as string[])
      .map((id) => mem.rows.get(id))
      .filter((r): r is Row => Boolean(r));
    return { rows, rowCount: rows.length };
  }
  if (/^SELECT \* FROM "venue_status" WHERE "id" = \$1/.test(text)) {
    const row = mem.rows.get(String(params[0]));
    return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
  }
  const insert = /^INSERT INTO "venue_status" \((.+?)\) VALUES/.exec(text);
  if (insert) {
    mem.writes.push(text);
    const cols = insert[1].split(", ").map((c) => c.replace(/"/g, ""));
    const row: Row = {};
    cols.forEach((c, i) => (row[c] = params[i]));
    const id = String(row.id);
    if (/DO NOTHING/.test(text)) {
      if (mem.rows.has(id)) return { rows: [], rowCount: 0 };
      mem.rows.set(id, row);
      return { rows: [row], rowCount: 1 };
    }
    mem.rows.set(id, row);
    return { rows: [], rowCount: 1 };
  }
  const update = /^UPDATE "venue_status" SET (.+) WHERE "id" = \$(\d+)/.exec(
    text,
  );
  if (update) {
    mem.writes.push(text);
    const id = String(params[Number(update[2]) - 1]);
    const row = mem.rows.get(id);
    if (!row) return { rows: [], rowCount: 0 };
    for (const m of update[1].matchAll(/"(\w+)" = \$(\d+)/g)) {
      row[m[1]] = params[Number(m[2]) - 1];
    }
    return { rows: [row], rowCount: 1 };
  }
  throw new Error(`unexpected query: ${text}`);
}

vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db = createDb(execute);
  return { ...actual, getDb: () => db };
});

const weekly = () => {
  const day = { open: "09:00", close: "01:00", closed: false };
  return Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [
      d,
      { ...day },
    ]),
  );
};

const store = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/admin/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/store")>();
  return { ...actual, getSettings: store.getSettings };
});

const panel = vi.hoisted(() => ({
  requireRole: vi.fn(async () => ({ role: "staff" })),
  logAudit: vi.fn(async () => undefined),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/admin/auth", () => ({ requireRole: panel.requireRole }));
vi.mock("@/lib/admin/audit", () => ({ logAudit: panel.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: panel.revalidatePath }));

/** An instant at `hhmm` on 1 Ara 2026 (Salı), köşkün saatiyle (UTC+3). */
function istanbul(hhmm: string, day = 1): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2026, 11, day, h - 3, m));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(istanbul("14:00"));
  mem.rows.clear();
  mem.writes = [];
  panel.requireRole.mockClear();
  panel.logAudit.mockClear();
  panel.revalidatePath.mockClear();
  delete process.env.SITE_BRANCHES;
  store.getSettings.mockResolvedValue({
    weeklyHours: weekly(),
    karaokeCapacity: 8,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

async function live(query = "") {
  const { GET } = await import("@/app/api/mobile/v1/live-status/route");
  const res = await GET(
    new Request(`https://laffogato.net/api/mobile/v1/live-status${query}`),
  );
  return { res, body: (await res.json()) as Record<string, unknown> };
}

describe("Şubenin kendi satırı (göçsüz)", () => {
  it("Tuzla `main`, öteki şube `branch:<kimlik>`; 'main' adlı şube Tuzla'nın satırına çarpmaz", async () => {
    const { venueRowId } = await import("@/lib/mobile/venue");
    expect(venueRowId("tuzla")).toBe("main");
    expect(venueRowId("marina")).toBe("branch:marina");
    // `:` bir şube kimliğinde olamaz (BRANCH_ID_PATTERN), 'main' adlı şube de
    // Tuzla'nın satırını okuyamaz.
    expect(venueRowId("main")).toBe("branch:main");
  });

  it("satırı olmayan şube 'saatlere göre' (auto) okunur", async () => {
    const { getBranchOverrides, getBranchOverride } =
      await import("@/lib/mobile/venue");
    expect(await getBranchOverrides(["tuzla", "marina"])).toEqual({
      tuzla: "auto",
      marina: "auto",
    });
    expect(await getBranchOverride("marina")).toBe("auto");
  });

  it("Marina'yı kapatmak yalnız Marina'nın satırını yazar; Tuzla'ya dokunmaz", async () => {
    const { setBranchOverride, getBranchOverrides } =
      await import("@/lib/mobile/venue");
    await setBranchOverride("marina", "closed");
    expect([...mem.rows.keys()]).toEqual(["branch:marina"]);
    expect(await getBranchOverrides(["tuzla", "marina"])).toEqual({
      tuzla: "auto",
      marina: "closed",
    });
    await setBranchOverride("marina", "auto");
    expect(await getBranchOverrides(["tuzla", "marina"])).toEqual({
      tuzla: "auto",
      marina: "auto",
    });
  });

  it("Tuzla'yı kapatmak `main` satırının yalnız o sütununu yazar; Wi-Fi ve not yerinde, Marina'ya dokunmaz", async () => {
    mem.rows.set("main", {
      id: "main",
      manualOverride: "auto",
      freeTables: 0,
      totalTables: 20,
      wifi: "slow",
      noise: "high",
      power: false,
      note: "Gece etkinliği",
      updatedAt: "2026-11-30T10:00:00.000Z",
    });
    const { setBranchOverride, getBranchOverrides } =
      await import("@/lib/mobile/venue");
    await setBranchOverride("tuzla", "closed");
    expect(mem.rows.get("main")).toMatchObject({
      manualOverride: "closed",
      wifi: "slow",
      noise: "high",
      power: false,
      note: "Gece etkinliği",
      // The switch is not a room report: it does not renew the report's age
      // (4 Ara 2026, ROOM_REPORT_MAX_AGE_MIN).
      updatedAt: "2026-11-30T10:00:00.000Z",
    });
    expect(mem.rows.has("branch:marina")).toBe(false);
    expect(await getBranchOverrides(["tuzla", "marina"])).toEqual({
      tuzla: "closed",
      marina: "auto",
    });
  });

  it("geçersiz değer 'auto'ya düşer (kapalı kalmaz)", async () => {
    const { setBranchOverride } = await import("@/lib/mobile/venue");
    await setBranchOverride("marina", "bogus" as never);
    expect(mem.rows.get("branch:marina")?.manualOverride).toBe("auto");
  });
});

describe("GET /live-status", () => {
  it("şubesiz çağrı Tuzla'nın yanıtı; hiç bildirilmemiş oda null (4 Ara 2026)", async () => {
    const { res, body } = await live();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=30");
    expect(body).toEqual({
      branch: "tuzla",
      isOpen: true,
      openLabel: "Şu an açık",
      updatedAt: "",
      updatedAgoMinutes: null,
      freeTables: null,
      totalTables: 20,
      wifi: null,
      noise: null,
      power: null,
      note: "",
      hours: { weekday: "09:00 - 01:00", weekend: "09:00 - 01:00" },
      karaoke: { available: true, label: "Rezervasyonla" },
    });
  });

  it("boş ya da 'tuzla' `branch` Tuzla'dır", async () => {
    const plain = (await live()).body;
    expect((await live("?branch=")).body).toEqual(plain);
    expect((await live("?branch=tuzla")).body).toEqual(plain);
  });

  it("Tuzla'nın eski elle seçimi aynı çalışır: Kapalı → kapalı, Açık → saat dışında açık", async () => {
    const { setBranchOverride } = await import("@/lib/mobile/venue");
    await setBranchOverride("tuzla", "closed");
    expect((await live()).body).toMatchObject({
      isOpen: false,
      openLabel: "Şu an kapalı",
    });
    await setBranchOverride("tuzla", "open");
    vi.setSystemTime(istanbul("04:00"));
    expect((await live()).body).toMatchObject({ isOpen: true });
  });

  it("Marina kendi saatinde: 14:00 açık, 23:30 kapalı (Tuzla 01:00'e dek açık)", async () => {
    expect((await live("?branch=marina")).body).toMatchObject({
      branch: "marina",
      isOpen: true,
      hours: { weekday: "10:00 - 23:00", weekend: "10:00 - 23:00" },
      karaoke: { available: false, label: "Şu an yok" },
      freeTables: null,
      totalTables: 0,
    });
    vi.setSystemTime(istanbul("23:30"));
    expect((await live("?branch=marina")).body).toMatchObject({
      isOpen: false,
      openLabel: "Şu an kapalı",
    });
    expect((await live()).body).toMatchObject({ isOpen: true });
  });

  it("Marina elle kapalı → Marina kapalı, Tuzla açık", async () => {
    const { setBranchOverride } = await import("@/lib/mobile/venue");
    await setBranchOverride("marina", "closed");
    expect((await live("?branch=marina")).body).toMatchObject({
      branch: "marina",
      isOpen: false,
      openLabel: "Şu an kapalı",
    });
    expect((await live()).body).toMatchObject({
      branch: "tuzla",
      isOpen: true,
      openLabel: "Şu an açık",
    });
  });

  it("Marina elle açık saat dışında açar; Tuzla'yı etkilemez", async () => {
    const { setBranchOverride } = await import("@/lib/mobile/venue");
    await setBranchOverride("marina", "open");
    vi.setSystemTime(istanbul("23:30"));
    expect((await live("?branch=marina")).body).toMatchObject({
      isOpen: true,
    });
    await setBranchOverride("tuzla", "closed");
    expect((await live("?branch=marina")).body).toMatchObject({
      isOpen: true,
    });
  });

  it("bilinmeyen ya da bozuk şube 400 invalid_branch", async () => {
    for (const q of ["?branch=nope", "?branch=A", "?branch=marina%27"]) {
      const { res, body } = await live(q);
      expect(res.status, q).toBe(400);
      expect(body.error, q).toBe("invalid_branch");
    }
  });

  it("SITE_BRANCHES ile eklenen şube sürümsüz sorulabilir; kendi satırı yoksa Tuzla'nın yazılı saati, Tuzla'nın seçimi değil", async () => {
    process.env.SITE_BRANCHES = "tuzla,marina,kadikoy";
    const { setBranchOverride } = await import("@/lib/mobile/venue");
    await setBranchOverride("tuzla", "closed");
    expect((await live("?branch=kadikoy")).body).toMatchObject({
      branch: "kadikoy",
      isOpen: true,
    });
    await setBranchOverride("kadikoy", "closed");
    expect((await live("?branch=kadikoy")).body).toMatchObject({
      isOpen: false,
    });
  });
});

describe("Sipariş kapısı şubenin kendi anahtarına bakar", () => {
  it("branchClosedForOrder: her şube kendi seçimiyle", async () => {
    const { branchClosedForOrder } = await import("@/lib/mobile/venue");
    const hours = weekly() as never;
    const at = istanbul("14:00");
    // Marina elle kapalı: açılış saati söylenmez, `manual` işaretli.
    expect(branchClosedForOrder("marina", hours, "closed", null, at)).toEqual({
      branch: "marina",
      opensAt: null,
      manual: true,
    });
    // Aynı anda Tuzla (kendi seçimi auto) açık.
    expect(branchClosedForOrder("tuzla", hours, "auto", null, at)).toBeNull();
    // Tuzla elle kapalı: eski sonuç, `manual` yok (eski metin).
    expect(branchClosedForOrder("tuzla", hours, "closed", null, at)).toEqual({
      branch: "tuzla",
      opensAt: null,
    });
    // Marina'nın kendi Açık'ı saat dışında açar; saat dışı 'auto' eskisi gibi.
    expect(
      branchClosedForOrder("marina", hours, "open", null, istanbul("23:30")),
    ).toBeNull();
    expect(
      branchClosedForOrder("marina", hours, "auto", null, istanbul("23:30")),
    ).toEqual({ branch: "marina", opensAt: "10:00" });
  });

  it("anlaşılır metin: Marina elle kapalı, Tuzla'nınki eskisi gibi", async () => {
    const { cafeClosedMessage, failureFromResult } =
      await import("@/lib/mobile/orders");
    expect(cafeClosedMessage("marina", null, true)).toBe(
      "Marina şu an sipariş almıyor. Bir görevliye sorabilirsin.",
    );
    expect(cafeClosedMessage("marina", "10:00")).toBe(
      "Marina şu an kapalı; açılış 10:00.",
    );
    expect(cafeClosedMessage("tuzla", null)).toBe(
      "Köşk şu an kapalı - açılış saatlerinde tekrar dene.",
    );
    expect(cafeClosedMessage()).toBe(
      "Köşk şu an kapalı - açılış saatlerinde tekrar dene.",
    );
    expect(
      failureFromResult({
        ok: false,
        reason: "cafe_closed",
        branch: "marina",
        opensAt: null,
        manual: true,
      }),
    ).toEqual({
      status: 409,
      code: "cafe_closed",
      message: "Marina şu an sipariş almıyor. Bir görevliye sorabilirsin.",
    });
  });
});

describe("Panel eylemleri", () => {
  it("Marina'yı elle kapatır: yalnız Marina'nın satırı, denetim kaydında şube", async () => {
    const { saveBranchOverrideAction } =
      await import("@/app/admin/mobil/canli-durum/actions");
    const res = await saveBranchOverrideAction(
      null,
      form({ branch: "marina", override: "closed" }),
    );
    expect(res).toMatchObject({ ok: true });
    expect(res.ok && res.message).toContain("Marina elle kapalı");
    expect(panel.requireRole).toHaveBeenCalledWith("venue");
    expect(mem.rows.get("branch:marina")?.manualOverride).toBe("closed");
    expect(mem.rows.has("main")).toBe(false);
    expect(panel.logAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "venue_status",
        entityId: "branch:marina",
        payload: { branch: "marina", manualOverride: "closed" },
      }),
    );
  });

  it("Tuzla ve Marina ayrı yazılır: biri öbürünü değiştirmez", async () => {
    const { saveBranchOverrideAction } =
      await import("@/app/admin/mobil/canli-durum/actions");
    await saveBranchOverrideAction(
      null,
      form({ branch: "tuzla", override: "open" }),
    );
    await saveBranchOverrideAction(
      null,
      form({ branch: "marina", override: "closed" }),
    );
    expect(mem.rows.get("main")?.manualOverride).toBe("open");
    expect(mem.rows.get("branch:marina")?.manualOverride).toBe("closed");
    await saveBranchOverrideAction(
      null,
      form({ branch: "marina", override: "auto" }),
    );
    expect(mem.rows.get("main")?.manualOverride).toBe("open");
    expect(mem.rows.get("branch:marina")?.manualOverride).toBe("auto");
  });

  it("bilinmeyen şube ve geçersiz seçim reddedilir, hiçbir şey yazılmaz", async () => {
    const { saveBranchOverrideAction } =
      await import("@/app/admin/mobil/canli-durum/actions");
    for (const f of [
      { branch: "nope", override: "closed" },
      { branch: "", override: "closed" },
      { branch: "marina", override: "kapat" },
      { branch: "marina", override: "" },
      { branch: "main", override: "closed" },
    ]) {
      const res = await saveBranchOverrideAction(null, form(f));
      expect(res.ok, JSON.stringify(f)).toBe(false);
    }
    expect(mem.writes).toEqual([]);
    expect(panel.logAudit).not.toHaveBeenCalled();
  });

  it("Ortam formu (Wi-Fi, gürültü, priz, not) Tuzla'nın seçimini ve Marina'nınkini bozmaz", async () => {
    const { saveBranchOverrideAction, saveVenueStatusAction } =
      await import("@/app/admin/mobil/canli-durum/actions");
    await saveBranchOverrideAction(
      null,
      form({ branch: "tuzla", override: "closed" }),
    );
    await saveBranchOverrideAction(
      null,
      form({ branch: "marina", override: "closed" }),
    );
    const res = await saveVenueStatusAction(
      null,
      form({ wifi: "slow", noise: "low", power: "on", note: "Yağmur" }),
    );
    expect(res.ok).toBe(true);
    expect(mem.rows.get("main")).toMatchObject({
      manualOverride: "closed",
      wifi: "slow",
      note: "Yağmur",
    });
    expect(mem.rows.get("branch:marina")?.manualOverride).toBe("closed");
  });
});

describe("/masa başlığı", () => {
  it("kapalı şubenin notunu masanın adının altında gösterir; not yoksa eski başlık", async () => {
    const { TableBanner } = await import("@/components/laffogato/table-banner");
    const closed = renderToStaticMarkup(
      createElement(TableBanner, {
        tableName: "Masa 4",
        closedNote: "Marina şu an sipariş almıyor. Bir görevliye sorabilirsin.",
      }),
    );
    expect(closed).toContain("Marina şu an sipariş almıyor.");
    const open = renderToStaticMarkup(
      createElement(TableBanner, { tableName: "Masa 4" }),
    );
    expect(open).not.toContain("sipariş almıyor");
    expect(open).toContain("Masa 4");
  });
});
