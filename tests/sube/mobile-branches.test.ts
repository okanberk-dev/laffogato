import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_MOBILE_APP_CONFIG } from "@/lib/mobile/app-config";
import { MARINA_BRANCH } from "@/lib/seo/branches";

// S6 (1 Ara 2026): uygulama şubeleri `GET /bootstrap`'tan (`branches`), bir
// masanın şubesini `GET /tables/{code}`'tan (`branch`, `branchName`) öğrenir.
// İkisi de yalnız ekleme: eski alanlar ve biçim aynı. Veritabanı yok: ayarlar
// ve masa kaydı taklit, rotanın gerçek kodu koşar (docs/API-MOBILE.md §10, §22).

const NOW = new Date("2026-12-01T09:00:00.000Z"); // Salı, İstanbul 12:00

const weekly = () => {
  const day = { open: "09:00", close: "01:00", closed: false };
  return {
    mon: { ...day },
    tue: { ...day },
    wed: { ...day },
    thu: { ...day },
    fri: { ...day },
    sat: { ...day },
    sun: { ...day },
  };
};

const store = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/admin/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/store")>();
  return { ...actual, getSettings: store.getSettings };
});

const tableDb = vi.hoisted(() => ({
  rows: new Map<
    string,
    { code: string; name: string; branch: string; active: boolean }
  >(),
}));
vi.mock("@/lib/admin/cafe-tables", async () => {
  const { normalizeTableCode } = await import("@/lib/admin/cafe-tables-core");
  return {
    resolveActiveTable: async (raw: unknown) => {
      const code = normalizeTableCode(raw);
      const row = code ? tableDb.rows.get(code) : undefined;
      if (!row) return null;
      if (!row.active) return "inactive";
      return { code: row.code, name: row.name, branch: row.branch };
    },
  };
});

const limiter = vi.hoisted(() => ({ misses: 0 }));
vi.mock("@/lib/admin/rate-limit", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/admin/rate-limit")>();
  return {
    ...actual,
    checkLoginLimit: async () => ({ blocked: false, retryAfterSeconds: 0 }),
    reserveLoginAttempt: async () => {
      limiter.misses += 1;
      return { blocked: false, retryAfterSeconds: 0 };
    },
  };
});

const BASE = "https://laffogato.net";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  limiter.misses = 0;
  store.getSettings.mockResolvedValue({
    phone: "+90 536 429 09 19",
    email: "info@example.com",
    address:
      "Postane Mah. Atatürk Cad. No: 28 İç Kapı No: 1 (Menemenci Cumhur’un yanı), 34940 Tuzla / İstanbul",
    weeklyHours: weekly(),
    courierFeeMinor: 5500,
    isShopOpen: true,
    mobileApp: DEFAULT_MOBILE_APP_CONFIG,
  });
  tableDb.rows.clear();
  tableDb.rows.set("7K3M9QX2TA", {
    code: "7K3M9QX2TA",
    name: "Bahçe 3",
    branch: "tuzla",
    active: true,
  });
  tableDb.rows.set("4MARN7B2CD", {
    code: "4MARN7B2CD",
    name: "Masa 4",
    branch: "marina",
    active: true,
  });
  tableDb.rows.set("9P4S1F00AB", {
    code: "9P4S1F00AB",
    name: "Pasif",
    branch: "marina",
    active: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function bootstrap() {
  const { GET } = await import("@/app/api/mobile/v1/bootstrap/route");
  const res = await GET();
  return { status: res.status, headers: res.headers, body: await res.json() };
}

async function table(code: string) {
  const { GET } = await import("@/app/api/mobile/v1/tables/[code]/route");
  const res = await GET(
    new Request(`${BASE}/api/mobile/v1/tables/${code}`) as never,
    { params: Promise.resolve({ code }) },
  );
  return { status: res.status, headers: res.headers, body: await res.json() };
}

describe("GET /api/mobile/v1/bootstrap: branches", () => {
  it("iki şube: Tuzla önde ve varsayılan, Marina ardından", async () => {
    const res = await bootstrap();
    expect(res.status).toBe(200);
    const ids = res.body.branches.map((b: { id: string }) => b.id);
    expect(ids).toEqual(["tuzla", "marina"]);
    expect(
      res.body.branches.map((b: { isDefault: boolean }) => b.isDefault),
    ).toEqual([true, false]);
    expect(res.body.branches.map((b: { name: string }) => b.name)).toEqual([
      "Tuzla",
      "Marina",
    ]);
  });

  it("Tuzla venue ile aynı gerçekleri söyler (tek kaynak)", async () => {
    const { body } = await bootstrap();
    const tuzla = body.branches[0];
    expect(tuzla).toMatchObject({
      id: "tuzla",
      fullName: "L'Affogato",
      addressLines: body.venue.addressLines,
      mapsQuery: body.venue.mapsQuery,
      phone: body.venue.phone,
      lat: body.venue.lat,
      lng: body.venue.lng,
      hours: body.venue.hours,
      hoursLabel: body.hoursLabel,
      opensAt: body.venue.opensAt,
      closesAt: body.venue.closesAt,
    });
  });

  it("Marina sitenin kayıtlı bilgisini söyler; bilinmeyen alan boş, uydurma yok", async () => {
    const { body } = await bootstrap();
    const marina = body.branches[1];
    expect(marina).toMatchObject({
      id: "marina",
      fullName: "L'Affogato Marina",
      addressLines: [
        "Viaport Marina Tuzla (MAD Parfüm'ün yanı), Cami Mah.",
        "34940 Tuzla / İstanbul",
      ],
      mapsQuery: MARINA_BRANCH.mapsQuery,
      phone: "+90 533 225 59 69",
      lat: 40.817266,
      lng: 29.3168543,
      hoursLabel: "10:00 - 23:00",
      opensAt: "10:00",
      closesAt: "23:00",
    });
    expect(marina.hours).toHaveLength(7);
    expect(marina.hours[0]).toEqual({
      label: "Pazartesi",
      value: "10:00 - 23:00",
    });
    expect(
      marina.hours.every((h: { value: string }) => h.value === "10:00 - 23:00"),
    ).toBe(true);
  });

  it("yalnız ekleme: eski alanlar aynı yerinde, yalnız `branches` yeni", async () => {
    const { body, headers } = await bootstrap();
    expect(Object.keys(body).sort()).toEqual(
      [
        "app",
        "branches",
        "courierEtaMinutes",
        "courierFeeMinor",
        "happyHour",
        "hoursLabel",
        "minSupportedAppVersion",
        "venue",
      ].sort(),
    );
    expect(Object.keys(body.venue).sort()).toEqual(
      [
        "addressLines",
        "closesAt",
        "email",
        "hours",
        "landmark",
        "lat",
        "lng",
        "mapsQuery",
        "name",
        "opensAt",
        "phone",
        "shortName",
        // LM-S3 (2 Ara 2026), yalnız ekleme.
        "hoursDay",
        "yesterdayClosesAt",
      ].sort(),
    );
    expect(body.courierFeeMinor).toBe(5500);
    expect(headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=3600",
    );
  });

  it("kişisel veri ve iç alan yok: yalnız izin verilen anahtarlar", async () => {
    const { body } = await bootstrap();
    for (const b of body.branches) {
      expect(Object.keys(b).sort()).toEqual(
        [
          "addressLines",
          "closesAt",
          "fullName",
          "hours",
          "hoursLabel",
          "id",
          "isDefault",
          "lat",
          "lng",
          "mapsQuery",
          "name",
          "opensAt",
          "phone",
          // LM-S3 (2 Ara 2026), yalnız ekleme.
          "yesterdayClosesAt",
        ].sort(),
      );
    }
  });

  it("SITE_BRANCHES Marina'yı saymıyorsa listede de yok (`/menu?branch=` 400 verirdi)", async () => {
    vi.stubEnv("SITE_BRANCHES", "tuzla");
    const { body } = await bootstrap();
    expect(body.branches.map((b: { id: string }) => b.id)).toEqual(["tuzla"]);
  });

  it("sitenin kamusal kaydı olmayan şube (yalnız panel ve kasa) listelenmez", async () => {
    vi.stubEnv("SITE_BRANCHES", "tuzla,marina,ankara");
    const { body } = await bootstrap();
    expect(body.branches.map((b: { id: string }) => b.id)).toEqual([
      "tuzla",
      "marina",
    ]);
  });

  it("veritabanına ulaşılamazsa 503 (uydurma liste yok)", async () => {
    const { DbUnreachableError } = await import("@/lib/db/health");
    store.getSettings.mockRejectedValue(new DbUnreachableError("test", "down"));
    const res = await bootstrap();
    expect(res.status).toBe(503);
    expect(res.body.branches).toBeUndefined();
  });
});

describe("GET /api/mobile/v1/tables/{code}: branch", () => {
  it("Marina masası: branch marina, branchName Marina", async () => {
    const res = await table("4MARN7B2CD");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      table: {
        code: "4MARN7B2CD",
        name: "Masa 4",
        branch: "marina",
        branchName: "Marina",
      },
    });
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("Tuzla masası: branch tuzla, branchName Tuzla", async () => {
    const res = await table("7K3M9QX2TA");
    expect(res.status).toBe(200);
    expect(res.body.table).toEqual({
      code: "7K3M9QX2TA",
      name: "Bahçe 3",
      branch: "tuzla",
      branchName: "Tuzla",
    });
  });

  it("kod gevşek okunur (küçük harf, tire) ve kanonik kodu söyler", async () => {
    const res = await table("4marn-7b2cd");
    expect(res.status).toBe(200);
    expect(res.body.table).toMatchObject({
      code: "4MARN7B2CD",
      branch: "marina",
    });
  });

  it("masaların şubesi bootstrap.branches'ta bulunur (menü `?branch=`'e verilebilir)", async () => {
    const { body } = await bootstrap();
    const known = body.branches.map((b: { id: string }) => b.id);
    for (const code of ["4MARN7B2CD", "7K3M9QX2TA"]) {
      expect(known).toContain((await table(code)).body.table.branch);
    }
  });

  it("kamusal kaydı olmayan şubenin masası: branch söylenir, bootstrap listesinde yok (§22)", async () => {
    vi.stubEnv("SITE_BRANCHES", "tuzla,marina,ankara");
    tableDb.rows.set("5ANKR7B2CD", {
      code: "5ANKR7B2CD",
      name: "Masa 5",
      branch: "ankara",
      active: true,
    });
    const { body } = await bootstrap();
    const { body: t } = await table("5ANKR7B2CD");
    expect(t.table.branch).toBe("ankara");
    expect(typeof t.table.branchName).toBe("string");
    expect(body.branches.map((b: { id: string }) => b.id)).not.toContain(
      "ankara",
    );
  });

  it("bilinmeyen masa 404 table_not_found, şube bilgisi sızmaz; sayaç eskisi gibi", async () => {
    const res = await table("ZZZZZZZZZZ");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: "table_not_found",
      message: "Masa bulunamadı. Masadaki QR kodunu yeniden okut.",
    });
    expect(limiter.misses).toBe(1);
    // Biçimsiz kod da aynı 404.
    const malformed = await table("x");
    expect(malformed.status).toBe(404);
    expect(malformed.body).toEqual(res.body);
  });

  it("pasif masa 410 table_inactive: branch söylenmez", async () => {
    const res = await table("9P4S1F00AB");
    expect(res.status).toBe(410);
    expect(res.body.error).toBe("table_inactive");
    expect(res.body.table).toBeUndefined();
    expect(limiter.misses).toBe(0);
  });
});
