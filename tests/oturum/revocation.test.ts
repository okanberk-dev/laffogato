import { createHmac } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Panel çıkışı oturumu sunucuda da kapatır (SHE-27, karar D33'ün dönüşü,
// 2 Ara 2026; docs/AUDIT.md). Çıkış yalnız o oturumu ve kopyalarını
// öldürür; aynı hesabın öbür oturumu açık kalır; çerezin biçimi aynı.
// Kurallar src/lib/admin/session-revocation-core.ts, kayıt
// session-revocation.ts, doğrulama auth.ts `sessionFromToken`.

// ---------------------------------------------------------------- taklitler

const fake = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const tables = new Map<string, Row[]>();
  const failing = new Set<string>();
  // Tables whose statements hang (a database that neither answers nor
  // refuses) until `release` is called.
  const hanging = new Set<string>();
  const held: (() => void)[] = [];
  const release = () => held.splice(0).forEach((go) => go());
  const writes: { table: string; op: string; payload: unknown }[] = [];

  function rows(table: string): Row[] {
    if (!tables.has(table)) tables.set(table, []);
    return tables.get(table)!;
  }

  function from(table: string) {
    let op: "select" | "upsert" | "insert" | "delete" = "select";
    const filters: ((r: Row) => boolean)[] = [];
    let single = false;
    let returning = false;
    let payload: Row | Row[] | undefined;
    let options: { onConflict?: string; ignoreDuplicates?: boolean } = {};

    const run = () => {
      if (failing.has(table) || failing.has("*")) {
        return {
          data: null,
          error: { message: "connect ECONNREFUSED", code: "" },
        };
      }
      const list = rows(table);
      const match = (r: Row) => filters.every((f) => f(r));
      if (op === "select") {
        const found = list.filter(match).map((r) => ({ ...r }));
        return { data: single ? (found[0] ?? null) : found, error: null };
      }
      writes.push({ table, op, payload });
      if (op === "delete") {
        const gone = list.filter(match);
        tables.set(
          table,
          list.filter((r) => !match(r)),
        );
        return { data: returning ? gone : null, error: null };
      }
      const incoming = Array.isArray(payload) ? payload : [payload!];
      const key = options.onConflict ?? "id";
      for (const row of incoming) {
        const at = list.findIndex((r) => r[key] === row[key]);
        if (at === -1) list.push({ ...row });
        else if (op === "insert") {
          return { data: null, error: { message: "duplicate", code: "23505" } };
        } else if (!options.ignoreDuplicates) list[at] = { ...row };
      }
      return { data: null, error: null };
    };

    const builder = {
      select() {
        if (op !== "select") returning = true;
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((r) => r[column] === value);
        return builder;
      },
      lt(column: string, value: unknown) {
        filters.push((r) => String(r[column]) < String(value));
        return builder;
      },
      maybeSingle() {
        single = true;
        return builder;
      },
      upsert(row: Row | Row[], opts: typeof options = {}) {
        op = "upsert";
        payload = row;
        options = opts;
        return builder;
      },
      insert(row: Row | Row[]) {
        op = "insert";
        payload = row;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      then<A, B>(
        resolve: (v: ReturnType<typeof run>) => A,
        reject?: (e: unknown) => B,
      ) {
        const gate =
          hanging.has(table) && op !== "select"
            ? new Promise<void>((go) => held.push(go))
            : Promise.resolve();
        return gate.then(run).then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    tables,
    failing,
    hanging,
    release,
    writes,
    rows,
    getDb: () => ({ from }),
  };
});

const jar = vi.hoisted(() => {
  const values = new Map<string, string>();
  const deleted: { name: string; path: string }[] = [];
  return {
    values,
    deleted,
    get: (name: string) =>
      values.has(name) ? { name, value: values.get(name)! } : undefined,
    delete: (c: { name: string; path: string }) => {
      deleted.push(c);
      values.delete(c.name);
    },
    set: (name: string, value: string) => values.set(name, value),
    has: (name: string) => values.has(name),
    getAll: () => [...values].map(([name, value]) => ({ name, value })),
  };
});

// after(): the callbacks queue here and a test runs them, as the response
// would have finished.
const later = vi.hoisted(() => ({ queue: [] as (() => unknown)[] }));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => {
    later.queue.push(fn);
  },
}));

async function runAfter() {
  const queued = later.queue.splice(0);
  for (const fn of queued) await fn();
}

vi.mock("next/headers", () => ({
  cookies: async () => jar,
  headers: async () => new Headers(),
}));

vi.mock("@/lib/db", async () => {
  // Table names as the data layer spells them; no pool, no network.
  const TABLES = new Proxy({} as Record<string, string>, {
    get: (_, key: string) =>
      key.replace(/[A-Z0-9]/g, (c) => `_${c.toLowerCase()}`),
  });
  return { getDb: () => fake.getDb(), TABLES };
});

import {
  AdminSessionUnavailableError,
  isAdminSessionUnavailable,
  readSessionFromCookieValue,
  REVOCATION_WAIT_MS,
  sessionFromToken,
  signOutAdmin,
} from "@/lib/admin/auth";
import { adminSessionKey } from "@/lib/admin/session-key";
import { purgeExpiredRevocations } from "@/lib/admin/session-revocation";
import {
  revocationKey,
  revocationPurgeCutoff,
  revocationRow,
  sessionStanding,
} from "@/lib/admin/session-revocation-core";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin/session-cookie";

// ------------------------------------------------------------------ hesaplar

const SECRET = "oturum-testi-icin-uzun-bir-sir-0123456789abcdef";
const ENV_EMAIL = "sahip@ornek.com";
const ENV_LOGIN = "acil-durum-girisi";
const DB_EMAIL = "mudur@ornek.com";
const DB_HASH = "$2a$10$bubirbcryptozetiyerinegecenmetin000000000000000000000";
const REVOCATIONS = "admin_session_revocations";
const DAY = 24 * 60 * 60 * 1000;

function fingerprint(source: "db" | "env", material: string): string {
  return createHmac("sha256", SECRET)
    .update(`fp|${source}|${material}`)
    .digest("hex")
    .slice(0, 24);
}

/** A cookie value exactly as signInAdmin issues it (auth.ts signToken). */
function token(
  email: string,
  role: string,
  fp: string,
  expiresAt = Date.now() + 7 * DAY,
): string {
  const payload = `${email}|${role}|${expiresAt}|${fp}`;
  const sig = createHmac("sha256", adminSessionKey(SECRET))
    .update(payload)
    .digest("hex");
  return `${payload}|${sig}`;
}

const envToken = (offsetMs = 0) =>
  token(
    ENV_EMAIL,
    "owner",
    fingerprint("env", ENV_LOGIN),
    Date.now() + 7 * DAY - offsetMs,
  );
const dbToken = (offsetMs = 0) =>
  token(
    DB_EMAIL,
    "manager",
    fingerprint("db", DB_HASH),
    Date.now() + 7 * DAY - offsetMs,
  );

async function signOutWith(
  value: string,
  options?: Parameters<typeof signOutAdmin>[0],
) {
  jar.values.set(ADMIN_SESSION_COOKIE, value);
  return signOutAdmin(options);
}

/** The four signed fields of a cookie value, as verifyToken reads them. */
function fields(value: string) {
  const [email, role, exp, fingerprint] = value.split("|");
  return { email, role, expiresAt: Number(exp), fingerprint };
}

beforeEach(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  process.env.ADMIN_EMAIL = ENV_EMAIL;
  process.env.ADMIN_PASSWORD = ENV_LOGIN;
  delete process.env.ADMIN_USERS;
  fake.tables.clear();
  fake.failing.clear();
  fake.hanging.clear();
  fake.release();
  fake.writes.length = 0;
  later.queue.length = 0;
  vi.useRealTimers();
  jar.values.clear();
  jar.deleted.length = 0;
  fake.rows("admin_users").push({
    email: DB_EMAIL,
    role: "manager",
    passwordHash: DB_HASH,
    isActive: true,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

// --------------------------------------------------------------- (a) + (b)

describe("çıkış o oturumu kapatır, öbürünü değil", () => {
  for (const [label, make, email] of [
    ["panel hesabı", dbToken, DB_EMAIL],
    ["ortam (acil durum) hesabı", envToken, ENV_EMAIL],
  ] as const) {
    it(`${label}: çıkılan çerezin kopyası düşer, aynı hesabın başka oturumu açık kalır`, async () => {
      const signedOut = make(0);
      const other = make(60_000);
      expect(await sessionFromToken(signedOut)).toMatchObject({ email });
      expect(await sessionFromToken(other)).toMatchObject({ email });

      expect(await signOutWith(signedOut)).toBe("revoked");
      // Çerez önce, koşulsuz silinir.
      expect(jar.has(ADMIN_SESSION_COOKIE)).toBe(false);
      expect(jar.deleted).toContainEqual({
        name: ADMIN_SESSION_COOKIE,
        path: "/admin",
      });

      // (a) Kopya (aynı değer) artık giriş sayılmaz.
      expect(await sessionFromToken(signedOut)).toBeNull();
      // (b) Aynı hesabın başka oturumu durur.
      expect(await sessionFromToken(other)).toMatchObject({ email });
    });
  }

  it("çerezin biçimi değişmedi: çıkış öncesi verilmiş beş parçalı belirteç geçerli", async () => {
    const value = dbToken();
    expect(value.split("|")).toHaveLength(5);
    expect(await sessionFromToken(value)).toEqual({
      email: DB_EMAIL,
      role: "manager",
      expiresAt: Number(value.split("|")[2]),
    });
  });

  it("aynı çerezle ikinci çıkış satırı çoğaltmaz", async () => {
    const value = dbToken();
    expect(await signOutWith(value)).toBe("revoked");
    expect(await signOutWith(value)).toBe("revoked");
    expect(fake.rows(REVOCATIONS)).toHaveLength(1);
  });

  it("imzası geçersiz ya da süresi dolmuş çerez: yazılacak oturum yok", async () => {
    const value = dbToken();
    expect(await signOutWith(value.slice(0, -2) + "00")).toBe("no-session");
    expect(
      await signOutWith(
        token(DB_EMAIL, "manager", fingerprint("db", DB_HASH), Date.now() - 1),
      ),
    ).toBe("no-session");
    jar.values.clear();
    expect(await signOutAdmin()).toBe("no-session");
    expect(fake.rows(REVOCATIONS)).toHaveLength(0);
  });
});

// ------------------------------------------------------- ham belirteç yazılmaz

describe("iptal satırı", () => {
  it("yalnız belirtecin özeti, adres ve iki zaman; ham belirteç hiçbir yerde yok", async () => {
    const value = dbToken();
    const [, , exp, fp, sig] = value.split("|");
    await signOutWith(value);
    const [row] = fake.rows(REVOCATIONS);
    expect(Object.keys(row).sort()).toEqual(
      ["email", "expiresAt", "revokedAt", "tokenHash"].sort(),
    );
    expect(row.tokenHash).toBe(
      revocationKey(fields(value), adminSessionKey(SECRET)),
    );
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.email).toBe(DB_EMAIL);
    expect(row.expiresAt).toBe(new Date(Number(exp)).toISOString());
    const written = JSON.stringify(fake.writes);
    expect(written).not.toContain(value);
    expect(written).not.toContain(sig);
    expect(written).not.toContain(fp);
  });

  it("özet anahtarlıdır: düz sha256 değil, başka anahtarla başka", () => {
    const value = dbToken();
    const a = revocationKey(fields(value), adminSessionKey(SECRET));
    const b = revocationKey(fields(value), adminSessionKey(`${SECRET}-baska`));
    expect(a).not.toBe(b);
    expect(
      revocationKey(fields(dbToken(60_000)), adminSessionKey(SECRET)),
    ).not.toBe(a);
  });

  it("adres küçük harfe çevrilir", () => {
    const row = revocationRow({
      session: {
        email: " Mudur@Ornek.com ",
        role: "manager",
        expiresAt: 0,
        fingerprint: "x",
      },
      sessionKey: adminSessionKey(SECRET),
      nowMs: 0,
    });
    expect(row.email).toBe(DB_EMAIL);
  });
});

// ------------------------------------------------------------------- (c) imha

describe("süresi geçmiş iptal satırları silinir", () => {
  const seed = (hash: string, expiresAt: number) =>
    fake.rows(REVOCATIONS).push({
      tokenHash: hash,
      email: DB_EMAIL,
      expiresAt: new Date(expiresAt).toISOString(),
      revokedAt: new Date(expiresAt - DAY).toISOString(),
    });

  it("her çıkışta: çerezi dolmuş satır gider, dolmamış kalır", async () => {
    seed("eski", Date.now() - 1000);
    seed("taze", Date.now() + DAY);
    await signOutWith(dbToken());
    const hashes = fake.rows(REVOCATIONS).map((r) => r.tokenHash);
    expect(hashes).not.toContain("eski");
    expect(hashes).toContain("taze");
    expect(hashes).toHaveLength(2);
  });

  it("günlük işte: sayıyı döner, adres değil", async () => {
    seed("bir", Date.now() - 2 * DAY);
    seed("iki", Date.now() - 1);
    seed("uc", Date.now() + 1000);
    expect(await purgeExpiredRevocations()).toEqual({ purged: 2 });
    expect(fake.rows(REVOCATIONS).map((r) => r.tokenHash)).toEqual(["uc"]);
  });

  it("sınır çerezin kendi süresidir", () => {
    expect(revocationPurgeCutoff(Date.UTC(2026, 11, 2))).toBe(
      "2026-12-02T00:00:00.000Z",
    );
  });

  it("imha düşerse çıkış yine yazılmış sayılır", async () => {
    const real = fake.getDb;
    // İlk çağrı (upsert) geçer, ikincisi (delete) düşer.
    let calls = 0;
    const spy = vi.spyOn(fake, "getDb").mockImplementation(() => {
      calls += 1;
      if (calls === 2) fake.failing.add(REVOCATIONS);
      return real();
    });
    try {
      expect(await signOutWith(dbToken())).toBe("revoked");
    } finally {
      spy.mockRestore();
    }
  });
});

// ------------------------------------------------- (d) veritabanı yanıt vermezse

describe("veritabanı yanıt vermezse", () => {
  it("çıkış yine çerezi siler ve hata atmaz", async () => {
    fake.failing.add("*");
    const value = dbToken();
    expect(await signOutWith(value)).toBe("not-written");
    expect(jar.has(ADMIN_SESSION_COOKIE)).toBe(false);
    // Günlüğe ne adres ne belirteç.
    const logged = JSON.stringify(
      vi.mocked(console.error).mock.calls.map((c) => c.map(String)),
    );
    expect(logged).not.toContain(DB_EMAIL);
    expect(logged).not.toContain(value.split("|")[4]);
  });

  it("panel hesabı: okunamayan iptal listesi 'çıkış' sayılmaz, AdminSessionUnavailableError", async () => {
    fake.failing.add(REVOCATIONS);
    const err = await sessionFromToken(dbToken()).catch((e) => e);
    expect(isAdminSessionUnavailable(err)).toBe(true);
    expect(err).toBeInstanceOf(AdminSessionUnavailableError);
  });

  it("panel hesabı: hesap da liste de okunamıyorsa yine AdminSessionUnavailableError", async () => {
    fake.failing.add("*");
    const err = await sessionFromToken(dbToken()).catch((e) => e);
    expect(isAdminSessionUnavailable(err)).toBe(true);
  });

  it("ortam hesabı: kesintide oturum sürer (bugünkü davranış)", async () => {
    fake.failing.add(REVOCATIONS);
    expect(await sessionFromToken(envToken())).toMatchObject({
      email: ENV_EMAIL,
    });
    fake.failing.add("*");
    expect(await sessionFromToken(envToken())).toMatchObject({
      email: ENV_EMAIL,
      role: "owner",
    });
  });

  it("liste okunabiliyorsa iptal edilmiş ortam oturumu kesintide de düşer", async () => {
    const value = envToken();
    await signOutWith(value);
    // Panel satırı okunamıyor (hesap ortam kaydından), liste okunuyor.
    fake.failing.add("admin_users");
    expect(await sessionFromToken(value)).toBeNull();
  });
});

// ---------------------------------------- kopyanın yazımı değiştirilse de düşer

describe("iptal edilen oturum başka yazımla geri gelmez (#326 incelemesi)", () => {
  // Number() ve Buffer.from(hex) gevşek okur: aynı oturumun bu yazımları
  // imza denetiminden geçiyordu ve her birinin iptal özeti ayrıydı.
  const variants: [string, (v: string) => string][] = [
    [
      "imza büyük harfle",
      (v) => {
        const p = v.split("|");
        p[4] = p[4].toUpperCase();
        return p.join("|");
      },
    ],
    [
      "bitiş zamanının başında sıfır",
      (v) => {
        const p = v.split("|");
        p[2] = `0${p[2]}`;
        return p.join("|");
      },
    ],
    ["sonuna fazladan karakter", (v) => `${v}0`],
    ["sonuna geçersiz karakter", (v) => `${v}z`],
    [
      "bitiş zamanı üslü yazımla",
      (v) => {
        const p = v.split("|");
        p[2] = Number(p[2]).toExponential();
        return p.join("|");
      },
    ],
    [
      "bitiş zamanının önünde boşluk",
      (v) => {
        const p = v.split("|");
        p[2] = ` ${p[2]}`;
        return p.join("|");
      },
    ],
  ];

  for (const [label, make, email] of [
    ["panel hesabı", dbToken, DB_EMAIL],
    ["ortam hesabı", envToken, ENV_EMAIL],
  ] as const) {
    it(`${label}: çıkıştan sonra hiçbir yazım oturum açmaz`, async () => {
      const value = make();
      expect(await signOutWith(value)).toBe("revoked");
      expect(await sessionFromToken(value)).toBeNull();
      for (const [name, respell] of variants) {
        const copy = respell(value);
        expect(copy, name).not.toBe(value);
        expect(await sessionFromToken(copy), name).toBeNull();
        // Proxy de (yalnız imza) bu yazımları tanımaz.
        expect(readSessionFromCookieValue(copy), name).toBeNull();
      }
      // Aynı hesabın öbür oturumu açık.
      expect(await sessionFromToken(make(60_000))).toMatchObject({ email });
    });
  }

  it("başka yazımla çıkış tabloya satır eklemez", async () => {
    const value = dbToken();
    expect(await signOutWith(value)).toBe("revoked");
    for (const [, respell] of variants) {
      expect(await signOutWith(respell(value))).toBe("no-session");
    }
    expect(fake.rows(REVOCATIONS)).toHaveLength(1);
  });

  it("özet çerezin metninden değil imzalı alanlardan: aynı oturum, aynı özet", () => {
    const value = dbToken();
    const key = adminSessionKey(SECRET);
    const f = fields(value);
    expect(revocationKey({ ...f, expiresAt: f.expiresAt + 0.4 }, key)).toBe(
      revocationKey(f, key),
    );
    expect(revocationKey({ ...f, role: "owner" }, key)).not.toBe(
      revocationKey(f, key),
    );
  });

  it("bugün verilen (kanonik) belirteç geçerli kalır: kimse yeniden giriş yapmaz", async () => {
    expect(await sessionFromToken(dbToken())).toMatchObject({
      email: DB_EMAIL,
    });
    expect(readSessionFromCookieValue(envToken())).toMatchObject({
      email: ENV_EMAIL,
    });
  });
});

// ------------------------------------- askıda kalan veritabanı çıkışı bekletmez

describe("veritabanı askıda kalırsa çıkış yanıtı bekletilmez", () => {
  it("yazım süresi dolunca 'pending', yazım after() içinde biter", async () => {
    vi.useFakeTimers();
    fake.hanging.add(REVOCATIONS);
    const value = dbToken();
    const heard: boolean[] = [];
    const out = signOutWith(value, { onLateOutcome: (w) => heard.push(w) });
    await vi.advanceTimersByTimeAsync(REVOCATION_WAIT_MS);
    expect(await out).toBe("pending");
    // Çerez yanıtla birlikte gider: yanıt veritabanını beklemedi.
    expect(jar.has(ADMIN_SESSION_COOKIE)).toBe(false);
    expect(later.queue).toHaveLength(1);
    vi.useRealTimers();

    // Veritabanı sonunda yanıt verir; after() yazımı tamamlar.
    fake.hanging.clear();
    const done = runAfter();
    fake.release();
    await done;
    expect(heard).toEqual([true]);
    expect(fake.rows(REVOCATIONS)).toHaveLength(1);
    expect(await sessionFromToken(value)).toBeNull();
  });

  it("geç yazım da düşerse bildirim 'yazılamadı' der", async () => {
    vi.useFakeTimers();
    fake.hanging.add(REVOCATIONS);
    fake.failing.add(REVOCATIONS);
    const heard: boolean[] = [];
    const out = signOutWith(dbToken(), {
      onLateOutcome: (w) => heard.push(w),
    });
    await vi.advanceTimersByTimeAsync(REVOCATION_WAIT_MS);
    expect(await out).toBe("pending");
    vi.useRealTimers();
    const done = runAfter();
    fake.release();
    await done;
    expect(heard).toEqual([false]);
  });

  it("süre içinde yanıt veren veritabanında after() kuyruğu boş", async () => {
    expect(await signOutWith(dbToken())).toBe("revoked");
    expect(later.queue).toHaveLength(0);
  });
});

// ------------------------------------------------------------- saf karar tablosu

describe("sessionStanding", () => {
  const ok = { revoked: false } as const;
  const revoked = { revoked: true } as const;
  const unreadable = { unreadable: true } as const;
  const cases: [
    string,
    Parameters<typeof sessionStanding>[0],
    ReturnType<typeof sessionStanding>,
  ][] = [
    [
      "geçerli panel oturumu",
      { source: "db", outage: false, fingerprintMatches: true, revocation: ok },
      "valid",
    ],
    [
      "iptal edilmiş panel oturumu",
      {
        source: "db",
        outage: false,
        fingerprintMatches: true,
        revocation: revoked,
      },
      "signed-out",
    ],
    [
      "iptal edilmiş ortam oturumu",
      {
        source: "env",
        outage: false,
        fingerprintMatches: true,
        revocation: revoked,
      },
      "signed-out",
    ],
    [
      "parmak izi düşmüş",
      {
        source: "db",
        outage: false,
        fingerprintMatches: false,
        revocation: ok,
      },
      "signed-out",
    ],
    [
      "parmak izi düşmüş, liste okunamıyor",
      {
        source: "db",
        outage: false,
        fingerprintMatches: false,
        revocation: unreadable,
      },
      "signed-out",
    ],
    [
      "panel satırı okunamıyor, ortam kaydı kefil olamaz",
      {
        source: "env",
        outage: true,
        fingerprintMatches: false,
        revocation: unreadable,
      },
      "unavailable",
    ],
    [
      "panel hesabı, liste okunamıyor",
      {
        source: "db",
        outage: false,
        fingerprintMatches: true,
        revocation: unreadable,
      },
      "unavailable",
    ],
    [
      "ortam hesabı, liste okunamıyor",
      {
        source: "env",
        outage: false,
        fingerprintMatches: true,
        revocation: unreadable,
      },
      "valid",
    ],
    [
      "ortam hesabı kesintide",
      {
        source: "env",
        outage: true,
        fingerprintMatches: true,
        revocation: unreadable,
      },
      "valid",
    ],
  ];
  for (const [label, input, expected] of cases) {
    it(`${label}: ${expected}`, () => {
      expect(sessionStanding(input)).toBe(expected);
    });
  }
});
