import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WeeklyHours } from "@/lib/admin/days";
import { dailyWeeklyHours } from "@/lib/mobile/branch-hours";
import { signedHeaders } from "@/lib/panel/karaoke-sync-core";

// İmzalı `GET` / `POST /api/panel/hours` (docs/PANEL-HOURS.md). Ayarlar
// bellekte: `getSettings` ve `updateSettings` taklit; `writeBranchHours`
// mağazadakinin aynısı, kararı veren `planBranchHours` gerçek kod (mağazanın
// iç çağrıları taklit edilemiyor).

const mem = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  writes: 0,
}));
const audit = vi.hoisted(() => ({ safeAudit: vi.fn() }));

vi.mock("@/lib/admin/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/store")>();
  const getSettings = async () => structuredClone(mem.settings);
  const updateSettings = async (input: Record<string, unknown>) => {
    mem.writes += 1;
    mem.settings = { ...mem.settings, ...structuredClone(input) };
    return structuredClone(mem.settings);
  };
  // The store's own `writeBranchHours`, over these two: read, plan
  // (`planBranchHours`, the real one), write.
  const writeBranchHours = async (
    branch: string,
    weeklyHours: WeeklyHours | null,
    now: Date = new Date(),
  ) => {
    const { planBranchHours } = await import("@/lib/mobile/branch-hours");
    const before = (await getSettings()) as never as Parameters<
      typeof planBranchHours
    >[0];
    const plan = planBranchHours(before, branch, weeklyHours, now);
    if (!plan.update) {
      return {
        before: plan.before,
        after: plan.before,
        changed: false,
        settings: before,
      };
    }
    const settings = await updateSettings(plan.update);
    return { before: plan.before, after: plan.after, changed: true, settings };
  };
  return {
    ...actual,
    getSettings,
    getPublicSettings: getSettings,
    updateSettings,
    writeBranchHours,
  };
});
vi.mock("@/lib/admin/audit", () => audit);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const PANEL_KEY = "panel-key-for-tests-0123456789-abcdefghij";
const LAFPOS_KEY = "lafpos-key-for-tests-0123456789-abcdefghij";
const BASE = "https://laffogato.net";
const NOW = Date.parse("2026-12-04T09:00:00.000Z");

const TUZLA = dailyWeeklyHours({ open: "09:00", close: "02:00" });
const MARINA: WeeklyHours = {
  ...dailyWeeklyHours({ open: "11:00", close: "22:00" }),
  mon: { open: "11:00", close: "22:00", closed: true },
};

function signed(
  who: "panel" | "lafpos",
  method: "GET" | "POST",
  body?: unknown,
  rawBody?: string,
): Request {
  const url = new URL("/api/panel/hours", BASE);
  const raw = rawBody ?? (body === undefined ? "" : JSON.stringify(body));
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

async function get(who: "panel" | "lafpos" = "panel") {
  const { GET } = await import("@/app/api/panel/hours/route");
  const res = await GET(signed(who, "GET"));
  return { status: res.status, body: await res.json() };
}

async function post(body: unknown, who: "panel" | "lafpos" = "panel") {
  const { POST } = await import("@/app/api/panel/hours/route");
  const res = await POST(signed(who, "POST", body));
  return { status: res.status, body: await res.json() };
}

const env = { ...process.env };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.KARAOKE_SYNC_SECRET = PANEL_KEY;
  process.env.LAFPOS_SYNC_SECRET = LAFPOS_KEY;
  delete process.env.SITE_BRANCHES;
  delete process.env.LAFPOS_BRANCHES;
  audit.safeAudit.mockReset();
  mem.settings = { weeklyHours: TUZLA, openingHours: "", branchHours: {} };
  mem.writes = 0;
});

afterEach(() => {
  vi.useRealTimers();
  process.env = { ...env };
});

describe("GET /api/panel/hours", () => {
  it("Tuzla önce, Marina kodun satırıyla (yazılmamış)", async () => {
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.version).toBe(1);
    expect(body.branches.map((b: { branch: string }) => b.branch)).toEqual([
      "tuzla",
      "marina",
    ]);
    expect(body.branches[0]).toMatchObject({
      source: "settings",
      label: "Her gün 09:00 - 02:00",
      weeklyHours: TUZLA,
    });
    expect(body.branches[1]).toMatchObject({
      source: "site",
      label: "10:00 - 23:00",
      updatedAt: "",
    });
  });
  it("LafPOS'un anahtarı ve imzasız istek 401", async () => {
    expect((await get("lafpos")).status).toBe(401);
    const { GET } = await import("@/app/api/panel/hours/route");
    const res = await GET(new Request(new URL("/api/panel/hours", BASE)));
    expect(res.status).toBe(401);
  });
  it("anahtar yoksa 503", async () => {
    delete process.env.KARAOKE_SYNC_SECRET;
    expect((await get()).status).toBe(503);
  });
});

describe("POST /api/panel/hours", () => {
  it("Marina'nın haftasını yazar, okumada görünür, olay kaydı düşer", async () => {
    const res = await post({
      branch: "marina",
      weeklyHours: MARINA,
      actor: "Okan",
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      branch: "marina",
      changed: true,
    });
    expect(res.body.hours).toMatchObject({
      branch: "marina",
      source: "panel",
      weeklyHours: MARINA,
      label: "Pzt Kapalı · Sal-Paz 11:00 - 22:00",
      updatedAt: new Date(NOW).toISOString(),
    });
    // Tuzla'nın haftası yerinde.
    expect(mem.settings.weeklyHours).toEqual(TUZLA);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
    expect(audit.safeAudit.mock.calls[0][0]).toMatchObject({
      action: "update",
      entity: "settings",
      entityId: "hours:marina",
      actor: "panel:Okan",
    });
    const read = await get();
    expect(read.body.branches[1]).toMatchObject({
      source: "panel",
      weeklyHours: MARINA,
    });
  });
  it("aynı hafta ikinci kez: değişiklik yok, yazım ve kayıt yok", async () => {
    await post({ branch: "marina", weeklyHours: MARINA });
    const again = await post({ branch: "marina", weeklyHours: MARINA });
    expect(again.body.changed).toBe(false);
    expect(mem.writes).toBe(1);
    expect(audit.safeAudit).toHaveBeenCalledTimes(1);
  });
  it("null Marina'yı kodun satırına döndürür", async () => {
    await post({ branch: "marina", weeklyHours: MARINA });
    const back = await post({ branch: "marina", weeklyHours: null });
    expect(back.body).toMatchObject({ changed: true });
    expect(back.body.hours).toMatchObject({
      source: "site",
      label: "10:00 - 23:00",
    });
    expect(mem.settings.branchHours).toEqual({});
  });
  it("Tuzla'nın haftası ayarların haftasına yazılır; null reddedilir", async () => {
    const week = dailyWeeklyHours({ open: "08:00", close: "01:00" });
    const res = await post({ branch: "tuzla", weeklyHours: week });
    expect(res.body.hours).toMatchObject({
      source: "settings",
      label: "Her gün 08:00 - 01:00",
    });
    expect(mem.settings.weeklyHours).toEqual(week);
    expect(mem.settings.openingHours).toContain("mon 08:00-01:00");
    expect(mem.settings.branchHours).toEqual({});
    expect(await post({ branch: "tuzla", weeklyHours: null })).toEqual({
      status: 400,
      body: { error: "invalid", field: "weeklyHours" },
    });
  });
  it("şube söylenmezse, bilinmezse ya da gövde bozuksa yazmaz", async () => {
    expect(await post({ weeklyHours: MARINA })).toEqual({
      status: 400,
      body: { error: "invalid", field: "branch" },
    });
    expect(
      (await post({ branch: "kadikoy", weeklyHours: MARINA })).status,
    ).toBe(400);
    expect(
      await post({
        branch: "marina",
        weeklyHours: {
          ...MARINA,
          tue: { open: "25:00", close: "22:00", closed: false },
        },
      }),
    ).toEqual({
      status: 400,
      body: { error: "invalid", field: "weeklyHours.tue.open" },
    });
    const { POST } = await import("@/app/api/panel/hours/route");
    const bad = await POST(signed("panel", "POST", undefined, "{not json"));
    expect(bad.status).toBe(400);
    expect(mem.writes).toBe(0);
  });
  it("LafPOS yazamaz (401), büyük gövde 413", async () => {
    expect(
      (await post({ branch: "marina", weeklyHours: MARINA }, "lafpos")).status,
    ).toBe(401);
    const { POST } = await import("@/app/api/panel/hours/route");
    const big = await POST(
      signed(
        "panel",
        "POST",
        undefined,
        JSON.stringify({ branch: "marina", pad: "x".repeat(9000) }),
      ),
    );
    expect(big.status).toBe(413);
    expect(mem.writes).toBe(0);
  });
});
