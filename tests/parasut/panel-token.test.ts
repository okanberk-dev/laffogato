import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  earsivConfigStatus,
  parasutMissing,
  parasutReadConfig,
  type ParasutConfig,
} from "@/lib/invoice/config";
import { checkParasutConnection } from "@/lib/invoice/connection";
import {
  ParasutAuthError,
  ParasutClient,
  ParasutPanelTokenError,
  type TokenStore,
} from "@/lib/invoice/parasut-client";
import {
  PANEL_TOKEN_MARGIN_MS,
  PARASUT_TOKEN_PATH,
  PASSWORD_GRANT_ENDS_AT,
  tokenSourceText,
} from "@/lib/invoice/parasut-panel-token";
import {
  runInvoicesWith,
  type InvoiceDeps,
  type RunSummary,
} from "@/lib/invoice/run";
import type { InvoiceStore } from "@/lib/invoice/store";
import {
  sign,
  TIMESTAMP_HEADER,
  SIGNATURE_HEADER,
  verifySignature,
} from "@/lib/panel/karaoke-sync-core";

// PT1: Paraşüt `grant_type=password`'ü 10 Aralık 2026'da kapatıyor; site
// erişim anahtarını Asil yönetim panelinin aracısından alır
// (POST /api/panel/parasut/anahtar, panelin docs/PARASUT.md §2b). Kural
// src/lib/invoice/parasut-panel-token.ts ve parasut-client.ts.

const SECRET = "test-secret-0123456789-abcdefghijklmnop";
const PANEL = "https://panel.test";
const COMPANY = "424242";
const PASSWORD = "parola-gizli-degeri";
const PANEL_TOKEN_A = "panel-erisim-belirteci-AAAA";
const PANEL_TOKEN_B = "panel-erisim-belirteci-BBBB";
const PASSWORD_TOKEN = "parola-erisim-belirteci-CCCC";
const REFRESH = "parola-yenileme-belirteci-DDDD";

/** 1 Aralık 2026 12:00 İstanbul: parola yedeği açık. */
const BEFORE = Date.UTC(2026, 11, 1, 9, 0, 0);
/** 10 Aralık 2026 12:00 İstanbul: yedek kapandı. */
const AFTER = Date.UTC(2026, 11, 10, 9, 0, 0);

const ENV = {
  KARAOKE_SYNC_SECRET: SECRET,
  PANEL_URL: PANEL,
  PARASUT_COMPANY_ID: COMPANY,
  PARASUT_CLIENT_ID: "istemci",
  PARASUT_CLIENT_SECRET: "istemci-sirri",
  PARASUT_USERNAME: "site@ornek.test",
  PARASUT_PASSWORD: PASSWORD,
};

const SENSITIVE = [
  PANEL_TOKEN_A,
  PANEL_TOKEN_B,
  PASSWORD_TOKEN,
  REFRESH,
  PASSWORD,
  SECRET,
  COMPANY,
];

function memoryTokens(): TokenStore {
  const data = new Map<string, string>();
  const leases = new Map<string, { owner: string; until: string }>();
  return {
    read: async (k) => data.get(k) ?? null,
    write: async (k, v) => void data.set(k, v),
    lease: async (k, owner, nowIso, untilIso) => {
      const cur = leases.get(k);
      if (cur && cur.owner !== owner && cur.until > nowIso) return false;
      leases.set(k, { owner, until: untilIso });
      return true;
    },
  };
}

type Reply = Response | Error | (() => Response | Error);

interface Fake {
  fetch: typeof fetch;
  panelCalls: { url: URL; headers: Record<string, string>; body: string }[];
  oauthCalls: URLSearchParams[];
  dataCalls: { url: string; auth: string }[];
  panel: Reply[];
  data: Reply[];
  oauth: Reply[];
}

function json(status: number, body: unknown, headers = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function panelOk(token: string, expiresAt: number): Response {
  return json(200, {
    accessToken: token,
    expiresAt: new Date(expiresAt).toISOString(),
    companyId: COMPANY,
  });
}

function fake(): Fake {
  const f: Fake = {
    panelCalls: [],
    oauthCalls: [],
    dataCalls: [],
    panel: [],
    data: [],
    oauth: [],
    fetch: (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const next = (queue: Reply[], fallback: () => Response) => {
        const r = queue.length ? queue.shift()! : fallback();
        const v = typeof r === "function" ? r() : r;
        if (v instanceof Error) throw v;
        return v;
      };
      if (url.origin === PANEL) {
        f.panelCalls.push({
          url,
          headers: Object.fromEntries(
            new Headers(init?.headers as HeadersInit).entries(),
          ),
          body: String(init?.body ?? ""),
        });
        return next(f.panel, () => json(500, { error: "server_error" }));
      }
      if (url.pathname === "/oauth/token") {
        f.oauthCalls.push(new URLSearchParams(String(init?.body ?? "")));
        return next(f.oauth, () =>
          json(200, {
            access_token: PASSWORD_TOKEN,
            refresh_token: REFRESH,
            expires_in: 7200,
          }),
        );
      }
      f.dataCalls.push({
        url: url.toString(),
        auth:
          new Headers(init?.headers as HeadersInit).get("authorization") ?? "",
      });
      return next(f.data, () => json(200, { data: [] }));
    }) as typeof fetch,
  };
  return f;
}

function config(env: Record<string, string | undefined> = ENV): ParasutConfig {
  const cfg = parasutReadConfig(env);
  if (!cfg) throw new Error("config yok");
  return cfg;
}

let logs: string[];
let clock: number;

function client(f: Fake, cfg = config()) {
  return new ParasutClient(cfg, {
    tokens: memoryTokens(),
    fetch: f.fetch,
    sleep: async () => undefined,
    now: () => clock,
    panelTokens: new Map(),
    log: (line) => logs.push(line),
  });
}

/** Every console line too, so a token never slips out another way. */
let consoleLines: string[];

beforeEach(() => {
  logs = [];
  consoleLines = [];
  clock = BEFORE;
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map(String).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

function expectNoSecrets(texts: string[]) {
  for (const t of texts) {
    for (const s of SENSITIVE) expect(t).not.toContain(s);
  }
}

describe("imza: panelin doğrulayıcısıyla aynı biçim", () => {
  it("iki depoda sabit vektörler (panelin tests/karaoke.test.ts)", () => {
    const T = 1760000000;
    const get = new URL(
      "https://laffogato.net/api/panel/karaoke?to=2026-12-31&from=2026-10-20",
    );
    expect(
      sign(SECRET, { timestamp: T, method: "GET", url: get, body: "" }),
    ).toBe("13a147fac8db7d7012e86b1a83c230ac4c2a5d15bef73877e3ebe1e6d668a1e4");
    // Aracının yolu ve gövdesi; değer panelin src/lib/karaoke/signature.ts'i
    // ile hesaplandı (30 Kas 2026).
    const araci = new URL(`https://ladmin.laffogato.net${PARASUT_TOKEN_PATH}`);
    expect(
      sign(SECRET, {
        timestamp: T,
        method: "POST",
        url: araci,
        body: '{"companyId":"424242"}',
      }),
    ).toBe("b0776f1b6c4319f0fe738eb49665d1d7d783b8513c7304089b40f0b2f1b15abb");
  });

  it("gönderilen istek: POST, yol, gövde {companyId}, imza gövdenin kendisi", async () => {
    clock = 1760000000 * 1000;
    const f = fake();
    f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    await client(f).accessToken();
    expect(f.panelCalls).toHaveLength(1);
    const call = f.panelCalls[0];
    expect(call.url.pathname).toBe(PARASUT_TOKEN_PATH);
    expect(call.url.search).toBe("");
    expect(call.body).toBe('{"companyId":"424242"}');
    expect(call.headers["content-type"]).toBe("application/json");
    expect(call.headers[SIGNATURE_HEADER]).toBe(
      "v1=b0776f1b6c4319f0fe738eb49665d1d7d783b8513c7304089b40f0b2f1b15abb",
    );
    expect(
      verifySignature(SECRET, {
        method: "POST",
        url: call.url,
        body: call.body,
        timestamp: call.headers[TIMESTAMP_HEADER],
        signature: call.headers[SIGNATURE_HEADER],
        nowMs: clock + 4 * 60_000,
      }),
    ).toBe(true);
  });
});

describe("anahtar panelden", () => {
  it("alınır, önbelleğe girer, veri çağrısı bugünkü taban adresle gider", async () => {
    const f = fake();
    f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    const c = client(f);
    await c.request("GET", "contacts", { query: { "page[size]": 1 } });
    await c.request("GET", "contacts");
    expect(f.panelCalls).toHaveLength(1);
    expect(f.oauthCalls).toHaveLength(0);
    expect(f.dataCalls.map((d) => d.auth)).toEqual([
      `Bearer ${PANEL_TOKEN_A}`,
      `Bearer ${PANEL_TOKEN_A}`,
    ]);
    expect(f.dataCalls[0].url).toBe(
      `https://api.parasut.com/v4/${COMPANY}/contacts?page%5Bsize%5D=1`,
    );
    expect(c.tokenSource).toBe("panel");
    expect(logs).toEqual(["[parasut] anahtar kaynak=panel durum=200"]);
  });

  it("önbellek aynı sunucudaki istemciler arasında paylaşılır", async () => {
    const f = fake();
    f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    const shared = new Map();
    const make = () =>
      new ParasutClient(config(), {
        tokens: memoryTokens(),
        fetch: f.fetch,
        sleep: async () => undefined,
        now: () => clock,
        panelTokens: shared,
        log: (l) => logs.push(l),
      });
    expect(await make().accessToken()).toBe(PANEL_TOKEN_A);
    expect(await make().accessToken()).toBe(PANEL_TOKEN_A);
    expect(f.panelCalls).toHaveLength(1);
  });

  it("süresinin bitmesine bir dakika kala yeniden alınır", async () => {
    const f = fake();
    const expires = clock + 10 * 60_000;
    f.panel.push(
      panelOk(PANEL_TOKEN_A, expires),
      panelOk(PANEL_TOKEN_B, expires + 3_600_000),
    );
    const c = client(f);
    expect(await c.accessToken()).toBe(PANEL_TOKEN_A);
    clock = expires - PANEL_TOKEN_MARGIN_MS - 1;
    expect(await c.accessToken()).toBe(PANEL_TOKEN_A);
    clock = expires - PANEL_TOKEN_MARGIN_MS;
    expect(await c.accessToken()).toBe(PANEL_TOKEN_B);
    expect(f.panelCalls).toHaveLength(2);
  });

  it("Paraşüt 401 dönerse aracıdan bir kez yeniden alınır", async () => {
    const f = fake();
    f.panel.push(
      panelOk(PANEL_TOKEN_A, clock + 3_600_000),
      panelOk(PANEL_TOKEN_B, clock + 3_600_000),
    );
    f.data.push(json(401, { errors: [{ title: "Unauthorized" }] }));
    const c = client(f);
    await c.request("GET", "contacts");
    expect(f.panelCalls).toHaveLength(2);
    expect(f.dataCalls.map((d) => d.auth)).toEqual([
      `Bearer ${PANEL_TOKEN_A}`,
      `Bearer ${PANEL_TOKEN_B}`,
    ]);
    // Yenisi önbellekte: sonraki istek panele gitmez.
    await c.request("GET", "contacts");
    expect(f.panelCalls).toHaveLength(2);
  });

  it("ikinci 401'de döngü yok: hata, fatura bekletilir (yetki hatası)", async () => {
    const f = fake();
    f.panel.push(
      panelOk(PANEL_TOKEN_A, clock + 3_600_000),
      panelOk(PANEL_TOKEN_A, clock + 3_600_000),
    );
    f.data.push(json(401, {}), json(401, {}), json(401, {}));
    const c = client(f);
    const err = await c.request("GET", "contacts").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ParasutAuthError);
    expect(f.panelCalls).toHaveLength(2);
    expect(f.dataCalls).toHaveLength(2);
    expect(f.oauthCalls).toHaveLength(0);
  });
});

describe("parola yedeği", () => {
  it("10 Aralık öncesi aracı 503 dönerse parolayla giriş", async () => {
    const f = fake();
    f.panel.push(json(503, { error: "not_connected" }));
    const c = client(f);
    await c.request("GET", "contacts");
    expect(f.oauthCalls).toHaveLength(1);
    expect(f.oauthCalls[0].get("grant_type")).toBe("password");
    expect(f.dataCalls[0].auth).toBe(`Bearer ${PASSWORD_TOKEN}`);
    expect(c.tokenSource).toBe("parola");
    expect(logs).toEqual([
      "[parasut] anahtar kaynak=panel durum=503 neden=not_connected",
      "[parasut] anahtar kaynak=parola durum=200",
    ]);
    // Yedekteyken her istekte panel yeniden yoklanmaz.
    await c.request("GET", "contacts");
    expect(f.panelCalls).toHaveLength(1);
  });

  it("10 Aralık öncesi aracıya ulaşılamazsa (ağ, 5xx, yol yok) parolayla giriş", async () => {
    for (const reply of [
      new TypeError("fetch failed"),
      json(500, { error: "server_error" }),
      json(502, "bad gateway"),
      json(404, "not found"),
    ]) {
      const f = fake();
      f.panel.push(reply);
      const c = client(f);
      await c.request("GET", "contacts");
      expect(f.oauthCalls).toHaveLength(1);
      expect(c.tokenSource).toBe("parola");
    }
  });

  it("10 Aralık 00:00 İstanbul'dan sonra yedek yok", async () => {
    expect(PASSWORD_GRANT_ENDS_AT).toBe(
      Date.parse("2026-12-10T00:00:00+03:00"),
    );
    for (const at of [PASSWORD_GRANT_ENDS_AT, AFTER]) {
      clock = at;
      const f = fake();
      f.panel.push(json(503, { error: "refresh_failed" }));
      const err = await client(f)
        .request("GET", "contacts")
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ParasutPanelTokenError);
      // run.ts yetki hatasını kaybetmez: kayıt yeniden denenecek kalır.
      expect(err).toBeInstanceOf(ParasutAuthError);
      expect((err as ParasutPanelTokenError).code).toBe("refresh_failed");
      expect(f.oauthCalls).toHaveLength(0);
      expect(f.dataCalls).toHaveLength(0);
    }
    clock = PASSWORD_GRANT_ENDS_AT - 1;
    const f = fake();
    f.panel.push(json(503, { error: "refresh_failed" }));
    await client(f).request("GET", "contacts");
    expect(f.oauthCalls).toHaveLength(1);
  });

  it("409 company_mismatch ve 401 unauthorized yedeğe düşmez", async () => {
    for (const [status, code] of [
      [409, "company_mismatch"],
      [401, "unauthorized"],
      [400, "invalid"],
      [429, "rate_limited"],
    ] as const) {
      const f = fake();
      f.panel.push(json(status, { error: code }, { "retry-after": "60" }));
      const err = await client(f)
        .request("GET", "contacts")
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ParasutPanelTokenError);
      expect((err as ParasutPanelTokenError).code).toBe(code);
      expect(f.oauthCalls).toHaveLength(0);
      expect(f.dataCalls).toHaveLength(0);
      expect(logs.at(-1)).toBe(
        `[parasut] anahtar kaynak=panel durum=${status} neden=${code}`,
      );
    }
  });

  it("başka firmanın anahtarı kabul edilmez", async () => {
    const f = fake();
    f.panel.push(
      json(200, {
        accessToken: PANEL_TOKEN_A,
        expiresAt: new Date(clock + 3_600_000).toISOString(),
        companyId: "999999",
      }),
    );
    const err = await client(f)
      .accessToken()
      .catch((e: unknown) => e);
    expect((err as ParasutPanelTokenError).code).toBe("company_mismatch");
    expect(f.oauthCalls).toHaveLength(0);
  });

  it("parola bilgileri yoksa yedek yok; panel bağlantısı yoksa ve parola varsa parola", async () => {
    const panelOnly = config({
      KARAOKE_SYNC_SECRET: SECRET,
      PANEL_URL: PANEL,
      PARASUT_COMPANY_ID: COMPANY,
    });
    const f = fake();
    f.panel.push(json(503, { error: "not_connected" }));
    const err = await client(f, panelOnly)
      .accessToken()
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ParasutPanelTokenError);
    expect(f.oauthCalls).toHaveLength(0);

    const noPanel = config({ ...ENV, KARAOKE_SYNC_SECRET: undefined });
    const g = fake();
    const c = client(g, noPanel);
    expect(await c.accessToken()).toBe(PASSWORD_TOKEN);
    expect(g.panelCalls).toHaveLength(0);
    expect(logs).toContain(
      "[parasut] anahtar kaynak=panel durum=0 neden=site_not_configured",
    );
    clock = AFTER;
    const h = fake();
    const err2 = await client(h, noPanel)
      .accessToken()
      .catch((e: unknown) => e);
    expect((err2 as ParasutPanelTokenError).code).toBe("site_not_configured");
    expect(h.oauthCalls).toHaveLength(0);
  });
});

describe("günlükte, hatada ve sınama yanıtında sır yok", () => {
  it("belirteç, parola, anahtar ve firma numarası hiçbir satırda yok", async () => {
    const texts: string[] = [];
    const runs: Array<(f: Fake) => void> = [
      (f) => f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000)),
      (f) => {
        f.panel.push(
          panelOk(PANEL_TOKEN_A, clock + 3_600_000),
          panelOk(PANEL_TOKEN_B, clock + 3_600_000),
        );
        f.data.push(json(401, {}), json(401, {}));
      },
      (f) => f.panel.push(json(503, { error: "not_connected" })),
      (f) => {
        f.panel.push(json(503, { error: "not_connected" }));
        f.oauth.push(
          json(401, { error: "invalid_grant", error_description: "bad" }),
        );
      },
      (f) => f.panel.push(json(409, { error: "company_mismatch" })),
      (f) => f.panel.push(json(401, { error: "unauthorized" })),
      (f) => f.panel.push(new TypeError(`connect failed ${PANEL}`)),
    ];
    for (const at of [BEFORE, AFTER]) {
      for (const setup of runs) {
        clock = at;
        const f = fake();
        setup(f);
        try {
          await client(f).request("GET", "contacts");
        } catch (e) {
          texts.push(String((e as Error).message));
        }
        const check = await checkParasutConnection(
          { ...ENV },
          {
            tokens: memoryTokens(),
            fetch: (() => {
              const g = fake();
              setup(g);
              return g.fetch;
            })(),
            sleep: async () => undefined,
            now: () => clock,
            panelTokens: new Map(),
            log: (l) => logs.push(l),
          },
        );
        texts.push(JSON.stringify(check));
      }
    }
    expect(logs.length).toBeGreaterThan(10);
    expectNoSecrets([...logs, ...consoleLines, ...texts]);
    for (const line of logs) {
      expect(line).toMatch(
        /^\[parasut\] anahtar kaynak=(panel|parola) durum=\d+( neden=[a-z_]+)?$/,
      );
    }
    // Kullanıcıya görünen metinde iç adlar geçmez.
    for (const t of texts) expect(t).not.toMatch(/lafmaliyet|ladmin/i);
  });
});

describe("ayarlar", () => {
  it("panel bağlantısıyla parola değişkenleri zorunlu değil", () => {
    const env = {
      EARSIV_MODE: "draft",
      EARSIV_START_AT: "15.10.2026",
      KARAOKE_SYNC_SECRET: SECRET,
      PARASUT_COMPANY_ID: COMPANY,
    };
    expect(parasutMissing(env)).toEqual([]);
    const status = earsivConfigStatus(env);
    expect(status.errors).toEqual([]);
    expect(status.config?.parasut.panel?.panelUrl).toBe(
      "https://ladmin.laffogato.net",
    );
    expect(parasutMissing({ KARAOKE_SYNC_SECRET: SECRET })).toEqual([
      "PARASUT_COMPANY_ID",
    ]);
  });

  it("panel bağlantısı yoksa bugünkü gibi beş değişken", () => {
    expect(parasutMissing({ PARASUT_COMPANY_ID: COMPANY })).toEqual([
      "PARASUT_CLIENT_ID",
      "PARASUT_CLIENT_SECRET",
      "PARASUT_USERNAME",
      "PARASUT_PASSWORD",
    ]);
    expect(
      parasutReadConfig({ ...ENV, KARAOKE_SYNC_SECRET: "kisa" })?.panel,
    ).toBeNull();
  });

  it("Faturalar kartındaki bağlantı satırı", () => {
    const panel = config().panel;
    expect(tokenSourceText({ panel, passwordLogin: true }, BEFORE)).toBe(
      "Asil yönetim paneli üzerinden; parola 10 Aralık'a dek yedek",
    );
    expect(tokenSourceText({ panel, passwordLogin: true }, AFTER)).toBe(
      "Asil yönetim paneli üzerinden",
    );
    expect(
      tokenSourceText({ panel: null, passwordLogin: true }, BEFORE),
    ).toMatch(/^parola \(10 Aralık'a dek yedek\)/);
    expect(
      tokenSourceText({ panel: null, passwordLogin: true }, AFTER),
    ).toMatch(/^yok/);
  });
});

describe("parola yedeğinin nedeni yöneticiye görünür", () => {
  it("istemci panelin nedenini tutar; panel dönünce siler", async () => {
    const f = fake();
    f.panel.push(json(503, { error: "not_connected" }));
    const c = client(f);
    expect(c.panelFallback).toBeNull();
    await c.request("GET", "contacts");
    expect(c.panelFallback?.code).toBe("not_connected");
    expect(c.panelFallback?.reason).toMatch(/Paraşüt hesabı bağlı değil/);
    // 401 sonrası panel yeniden sorulur; anahtar verirse neden silinir.
    f.data.push(json(401, {}));
    f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    await c.request("GET", "contacts");
    expect(c.tokenSource).toBe("panel");
    expect(c.panelFallback).toBeNull();
  });

  it("sına düğmesi panelin gerçek nedenini döndürür, 'ulaşılamadı' demez", async () => {
    for (const [reply, code, text] of [
      [
        json(503, { error: "not_connected" }),
        "not_connected",
        /Paraşüt hesabı bağlı değil/,
      ],
      [
        json(503, { error: "refresh_failed" }),
        "refresh_failed",
        /yenileyemedi/,
      ],
      [new TypeError("fetch failed"), "network", /ulaşılamadı/],
    ] as const) {
      const f = fake();
      f.panel.push(reply);
      const r = await checkParasutConnection(
        { ...ENV },
        {
          tokens: memoryTokens(),
          fetch: f.fetch,
          sleep: async () => undefined,
          now: () => clock,
          panelTokens: new Map(),
          log: (l) => logs.push(l),
        },
      );
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.source).toBe("parola");
      expect(r.fallback?.code).toBe(code);
      expect(r.fallback?.reason).toMatch(text);
      expectNoSecrets([JSON.stringify(r)]);
    }
    const f = fake();
    f.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    const ok = await checkParasutConnection(
      { ...ENV },
      {
        tokens: memoryTokens(),
        fetch: f.fetch,
        sleep: async () => undefined,
        now: () => clock,
        panelTokens: new Map(),
        log: (l) => logs.push(l),
      },
    );
    expect(ok).toEqual({ ok: true, source: "panel", fallback: null });
  });

  it("çalıştırma özeti kaynağı ve uyarıyı yazar; boş gün son uyarıyı korur", async () => {
    const state = new Map<string, unknown>();
    const known: Partial<InvoiceStore> = {
      readState: async <T>(k: string) => (state.get(k) as T) ?? null,
      writeState: async (k: string, v: unknown) =>
        void state.set(k, structuredClone(v)),
      carriers: async () => [],
      claim: async () => [],
    };
    // Taramanın okuduğu her şey boş; run.ts taramadaki hatayı yakalar.
    const store = new Proxy(known, {
      get: (t, k: string) =>
        k in t ? t[k as keyof InvoiceStore] : async () => [],
    }) as InvoiceStore;
    const env = {
      ...ENV,
      EARSIV_MODE: "draft",
      EARSIV_START_AT: "15.10.2026",
    };
    const run = async (c: ParasutClient): Promise<RunSummary> =>
      runInvoicesWith(
        {
          env,
          production: false,
          now: () => new Date(clock),
          store,
          client: () => c,
          mail: async () => ({ ok: true }),
          siteUrl: "https://site.test",
          karaokeRate: async () => 20,
          sleep: async () => undefined,
        } satisfies InvoiceDeps,
        { reason: "cron", budgetMs: 60_000 },
      );

    // Panel 503 not_connected: parola yedeği; özet nedeni söyler.
    const f1 = fake();
    f1.panel.push(json(503, { error: "not_connected" }));
    const c1 = client(f1);
    await c1.request("GET", "contacts");
    const s1 = await run(c1);
    expect(s1.tokenSource).toBe("parola");
    expect(s1.errors.join(" ")).not.toMatch(/parola yedeği/i);
    expect(s1.warnings).toHaveLength(1);
    expect(s1.warnings?.[0]).toMatch(/Paraşüt hesabı bağlı değil/);
    expect(s1.warnings?.[0]).toMatch(/10 Aralık/);
    expectNoSecrets([JSON.stringify(s1)]);

    // Anahtar alınmayan çalıştırma (işlenecek kayıt yok) son uyarıyı korur.
    const s2 = await run(client(fake()));
    expect(s2.tokenSource).toBe("parola");
    expect(s2.warnings).toEqual(s1.warnings);

    // Panel yeniden anahtar verince uyarı kalkar.
    const f3 = fake();
    f3.panel.push(panelOk(PANEL_TOKEN_A, clock + 3_600_000));
    const c3 = client(f3);
    await c3.request("GET", "contacts");
    const s3 = await run(c3);
    expect(s3.tokenSource).toBe("panel");
    expect(s3.warnings).toBeUndefined();

    // 10 Aralık'tan sonra eski yedek uyarısı taşınmaz (yedek yok).
    await run(c1);
    clock = AFTER;
    const s4 = await run(client(fake()));
    expect(s4.tokenSource).toBeUndefined();
    expect(s4.warnings).toBeUndefined();
  });
});
