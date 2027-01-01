import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MenuCategory } from "@/components/laffogato/data";
import { campaignMailFieldsFor } from "@/lib/admin/campaign-mail-schema";
import {
  MENU_INVITE_FIRST_DAY,
  MENU_INVITE_PLACES,
  menuInviteCampaignId,
  menuInviteFields,
  menuInviteTurn,
  nextMenuInviteTurn,
  normalizeMenuInvite,
  pickMenuInviteItems,
  shortText,
  upcomingMenuInviteTurn,
} from "@/lib/email/menu-invite-core";
import { renderEmail } from "@/lib/email/render";
import { EMAIL_TEXT } from "@/lib/email/text";
import { MENU_CATEGORY_ROUTES } from "@/lib/seo/pages";

const h = vi.hoisted(() => ({
  settings: { menuInvite: {} as unknown },
  menu: {} as Record<string, unknown>,
  gateFresh: true,
  audience: 12,
  recent: [] as unknown[],
  rows: new Map<string, { status: string; fields: unknown }>(),
  queued: [] as string[],
  countArgs: [] as unknown[],
}));

vi.mock("@/lib/admin/store", () => ({
  getSettings: async () => h.settings,
  listMenuForCustomerLive: async () => h.menu,
}));
vi.mock("@/lib/iys/gate", () => ({
  iysSendGate: async () => ({
    fresh: h.gateFresh,
    message: h.gateFresh ? "" : "İYS kontrolü eski.",
  }),
}));
vi.mock("@/lib/db", () => {
  const q = {
    select: () => q,
    gte: () => q,
    neq: () => q,
    limit: async () => ({ data: h.recent, error: null }),
  };
  return { TABLES: { campaignEmails: "x" }, getDb: () => ({ from: () => q }) };
});
vi.mock("@/lib/email/campaigns", () => ({
  prefForTemplate: () => "marketing",
  countCampaignAudience: async (...args: unknown[]) => {
    h.countArgs = args;
    return h.audience;
  },
  getCampaignEmail: async (id: string) =>
    h.rows.has(id) ? { id, ...h.rows.get(id)! } : null,
  createCampaignEmail: async (c: { id: string; fields: unknown }) => {
    if (h.rows.has(c.id)) throw new Error("duplicate key");
    h.rows.set(c.id, { status: "draft", fields: c.fields });
  },
  updateCampaignEmail: async (id: string, c: { fields: unknown }) => {
    h.rows.set(id, { status: "draft", fields: c.fields });
  },
  queueCampaignEmail: async (id: string) => {
    h.queued.push(id);
    h.rows.get(id)!.status = "queued";
    return { total: h.audience };
  },
}));

const { menuInviteNeedsIysCheck, runMenuInvite } =
  await import("@/lib/email/menu-invite");

const item = (name: string, over: object = {}) => ({
  name,
  desc: `${name} açıklaması.`,
  price: "180₺",
  hue: "x",
  image: `/gorsel/menu/${encodeURIComponent(name)}?v=1`,
  ...over,
});
const cat = (...items: object[]) =>
  ({ title: "", sub: "", italian: "", note: "", items }) as MenuCategory;
const MENU: Record<string, MenuCategory> = {
  matcha: cat(item("Matcha Latte", { price: "250₺", priceL: "280₺" })),
  espresso: cat(item("Espresso"), item("Latte"), item("Mocha")),
  hot: cat(item("Tea"), item("Salep")),
  dessert: cat(
    item("San Sebastian"),
    item("Brownie"),
    item("Fotoğrafsız", { image: undefined }),
    item("Fiyatsız", { price: "-" }),
    item("Likörlü Kek"),
  ),
  "ice-coffee": cat(item("Cold Brew")),
  cold: cat(item("Su"), item("Cool Lime")),
  snack: cat(item("Karabuğday Simit")),
  extras: cat(item("Syrup")),
};
const at = (day: string, time = "15:00") => new Date(`${day}T${time}:00+03:00`);

describe("takvim", () => {
  it("ilk gün bir perşembedir; öncesinde sıra yok", () => {
    expect(new Date(`${MENU_INVITE_FIRST_DAY}T12:00:00Z`).getUTCDay()).toBe(4);
    expect(menuInviteTurn("2027-01-13", 2)).toBeNull();
    expect(nextMenuInviteTurn("2027-01-02", 2).day).toBe("2027-01-14");
  });

  it("iki haftada bir, pazara kadar açık, pazartesi kapalı", () => {
    expect(menuInviteTurn("2027-01-14", 2)).toEqual({
      day: "2027-01-14",
      index: 0,
    });
    expect(menuInviteTurn("2027-01-17", 2)?.day).toBe("2027-01-14");
    expect(menuInviteTurn("2027-01-18", 2)).toBeNull();
    expect(menuInviteTurn("2027-01-21", 2)).toBeNull();
    expect(menuInviteTurn("2027-01-28", 2)).toEqual({
      day: "2027-01-28",
      index: 1,
    });
    expect(menuInviteTurn("2027-01-21", 1)?.index).toBe(1);
    expect(menuInviteTurn("2027-02-11", 4)?.index).toBe(1);
  });

  it("panelin 'sıradaki'si: açık sıra gidene kadar o, sonra bir sonraki", () => {
    const id = menuInviteCampaignId("2027-01-14");
    expect(upcomingMenuInviteTurn("2027-01-15", 2, []).day).toBe("2027-01-14");
    expect(upcomingMenuInviteTurn("2027-01-14", 2, [id]).day).toBe(
      "2027-01-28",
    );
    expect(upcomingMenuInviteTurn("2027-01-20", 2, [id]).day).toBe(
      "2027-01-28",
    );
  });

  it("ayar: bozuk değer varsayılana döner", () => {
    const on = { enabled: true, everyWeeks: 2 };
    expect(normalizeMenuInvite({})).toEqual(on);
    expect(normalizeMenuInvite(null)).toEqual(on);
    expect(normalizeMenuInvite({ everyWeeks: 3 })).toEqual(on);
    expect(normalizeMenuInvite({ enabled: false, everyWeeks: 4 })).toEqual({
      enabled: false,
      everyWeeks: 4,
    });
  });
});

describe("dört ürün", () => {
  it("yerler menünün gerçek kategori anahtarlarıdır", () => {
    const keys = MENU_CATEGORY_ROUTES.map((r) => r.menuKey);
    for (const key of MENU_INVITE_PLACES.flat()) expect(keys).toContain(key);
  });

  it("fotoğrafı ve fiyatı olan dört farklı kalem; su, çay ve ekstra yok", () => {
    for (let i = 0; i < 40; i++) {
      const names = pickMenuInviteItems(MENU, i)!.map((it) => it.name);
      expect(new Set(names).size).toBe(4);
      for (const no of ["Su", "Tea", "Espresso", "Syrup", "Likörlü Kek"])
        expect(names).not.toContain(no);
      expect(names).not.toContain("Fiyatsız");
      expect(names).not.toContain("Fotoğrafsız");
    }
  });

  it("dört yer dört ayrı raftandır; rafı boş kalan yer menüden dolar", () => {
    for (let i = 0; i < 12; i++) {
      const paths = pickMenuInviteItems(MENU, i)!.map((it) => it.path);
      expect(paths[1]).toBe("/menu/tatlilar");
      expect(paths[3]).toBe("/menu/atistirmaliklar");
    }
    const noSnack = { ...MENU, snack: cat() };
    expect(pickMenuInviteItems(noSnack, 0)).toHaveLength(4);
  });

  it("her sırada ürünler değişir", () => {
    const first = (i: number) => pickMenuInviteItems(MENU, i)![0].name;
    expect(new Set([0, 1, 2, 3].map(first)).size).toBe(4);
  });

  it("dört kalem yoksa davet yok", () => {
    expect(pickMenuInviteItems({}, 0)).toBeNull();
    expect(
      pickMenuInviteItems(
        { espresso: cat(item("A"), item("B"), item("C")) },
        0,
      ),
    ).toBeNull();
    expect(
      pickMenuInviteItems(
        { espresso: cat(item("A"), item("B"), item("C"), item("D")) },
        0,
      ),
    ).toHaveLength(4);
  });
});

describe("şablon", () => {
  const fields = menuInviteFields(pickMenuInviteItems(MENU, 0)!, {
    origin: "https://laffogato.net",
    today: "2027-01-14",
  });
  const unsubscribeUrl = "https://laffogato.net/api/bulten/cikis?token=t";
  const render = (vars: object) =>
    renderEmail("menu-davet", {
      vars: { ...fields, ...vars },
      text: EMAIL_TEXT["menu-davet"],
      unsubscribeUrl,
    });

  it("doldurulmamış alan kalmaz; fotoğraf, fiyat ve çıkış iki yarıda da", () => {
    const mail = render({ AD: "Ayşe" });
    expect(mail.subject).toBe("Matcha Latte ve San Sebastian sizi bekliyor");
    expect(mail.html.match(/\/gorsel\/menu\//g)).toHaveLength(4);
    expect(mail.html).toContain("M 250₺ · L 280₺");
    expect(mail.html).toContain("14 Ocak 2027");
    expect(mail.html).toContain(
      'lang="en" href="https://laffogato.net/menu/matcha"',
    );
    for (const half of [mail.html, mail.text]) {
      expect(half).toContain("Köşkte sizi bekliyoruz");
      expect(half).toContain("Merhaba Ayşe,");
      expect(half).toContain(unsubscribeUrl);
      expect(half).toContain("MERSİS");
      expect(half).toContain("Görseller temsilidir.");
      expect(half).not.toMatch(/\[[A-Z0-9_]+\]|<!--\/?IF|undefined/);
    }
    expect(mail.unsubscribeUrl).toBe(unsubscribeUrl);
    expect(render({}).html).toContain("Merhaba, bu hafta");
  });

  it("paketteki WebP fotoğraf JPEG verebilen adresle, yüklenen kendi adresiyle", () => {
    const four = pickMenuInviteItems(MENU, 0)!;
    const f = menuInviteFields(
      [
        { ...four[0], image: "/menu/studio/a b.webp" },
        { ...four[1], name: "Donostia (L'Af Special)" },
        { ...four[2], image: "https://img.example/x.webp" },
        { ...four[3], name: "Türk Lokumu" },
      ],
      { origin: "https://laffogato.net", today: "2027-01-14" },
    );
    expect(f.URUN_1_GORSEL_URL).toBe(
      "https://laffogato.net/_next/image?url=%2Fmenu%2Fstudio%2Fa%2520b.webp&w=640&q=75",
    );
    expect(f.URUN_2_GORSEL_URL).toMatch(
      /^https:\/\/laffogato\.net\/gorsel\/menu\/.+\?v=1$/,
    );
    expect(f.URUN_3_GORSEL_URL).toBe("https://img.example/x.webp");
    expect(f.KAMPANYA_BASLIK).toBe("Matcha Latte ve Donostia sizi bekliyor");
    expect([f.URUN_2_DIL, f.URUN_4_DIL]).toEqual(["en", "tr"]);
  });

  it("çıkış bağlantısı olmadan derlenmez (6563)", () => {
    expect(() =>
      renderEmail("menu-davet", {
        vars: fields,
        text: EMAIL_TEXT["menu-davet"],
      }),
    ).toThrow(/6563/);
  });

  it("her alan panelin sözlüğünde ve sınırının içinde", () => {
    const known = new Map(
      campaignMailFieldsFor("menu-davet").map((f) => [f.key, f.max]),
    );
    const long = menuInviteFields(
      pickMenuInviteItems(MENU, 0)!.map((it) => ({
        ...it,
        name: "Uzun adlı bir kalem ".repeat(3).trim(),
        desc: "Çok uzun bir açıklama ".repeat(20),
      })),
      { origin: "https://laffogato.net", today: "2027-09-30" },
    );
    for (const set of [fields, long])
      for (const [key, value] of Object.entries(set)) {
        expect(known.has(key), key).toBe(true);
        expect(value.length, key).toBeLessThanOrEqual(known.get(key)!);
      }
    expect(long.KAMPANYA_BASLIK).toBe("Menüden dört lezzet sizi bekliyor");
    expect(shortText("Tarçınlı, sıcak ve koyu", 12)).toBe("Tarçınlı…");
  });
});

describe("gönderme kararı", () => {
  beforeEach(() => {
    Object.assign(h, {
      settings: { menuInvite: {} },
      menu: MENU,
      gateFresh: true,
      audience: 12,
      recent: [],
      queued: [],
    });
    h.rows.clear();
  });

  it("günü gelince bir kez kuyruğa alır, ikinci çalışmada almaz", async () => {
    expect(await runMenuInvite(at("2027-01-13"))).toEqual({
      status: "not-due",
      next: "2027-01-14",
    });
    const id = "cmail-menu-2027-01-14";
    expect(await runMenuInvite(at("2027-01-14"))).toEqual({
      status: "queued",
      id,
      total: 12,
    });
    expect(h.countArgs).toEqual(["both", "marketing"]);
    expect((await runMenuInvite(at("2027-01-14", "16:00"))).status).toBe(
      "done",
    );
    expect((await runMenuInvite(at("2027-01-16"))).status).toBe("done");
    expect(h.queued).toEqual([id]);
  });

  it("İYS kontrolü eskiyse hiçbir şey yazmaz; ertesi gün yeniden dener", async () => {
    h.gateFresh = false;
    expect((await runMenuInvite(at("2027-01-14"))).status).toBe("iys-stale");
    expect(h.rows.size).toBe(0);
    h.gateFresh = true;
    expect((await runMenuInvite(at("2027-01-15"))).status).toBe("queued");
    h.rows.clear();
    expect((await runMenuInvite(at("2027-01-18"))).status).toBe("not-due");
  });

  it("kapalıyken, kitle boşken, menü yetersizken, başka kampanya varken gitmez", async () => {
    h.settings.menuInvite = { enabled: false };
    expect((await runMenuInvite(at("2027-01-14"))).status).toBe("off");
    h.settings.menuInvite = {};
    h.audience = 0;
    expect((await runMenuInvite(at("2027-01-14"))).status).toBe("no-audience");
    h.audience = 5;
    h.menu = {};
    expect((await runMenuInvite(at("2027-01-14"))).status).toBe("no-items");
    h.menu = MENU;
    h.recent = [{ id: "cmail-baska" }];
    expect((await runMenuInvite(at("2027-01-14"))).status).toBe("busy");
    expect(h.rows.size).toBe(0);
    expect(h.queued).toEqual([]);
  });

  it("İYS kontrolü eskiyse panel iki gün önceden hatırlatır", async () => {
    h.gateFresh = false;
    expect(await menuInviteNeedsIysCheck(at("2027-01-11"))).toBeNull();
    expect(await menuInviteNeedsIysCheck(at("2027-01-12"))).toBe("2027-01-14");
    expect(await menuInviteNeedsIysCheck(at("2027-01-16"))).toBe("2027-01-14");
    h.rows.set("cmail-menu-2027-01-14", { status: "sent", fields: {} });
    expect(await menuInviteNeedsIysCheck(at("2027-01-16"))).toBeNull();
    h.gateFresh = true;
    expect(await menuInviteNeedsIysCheck(at("2027-01-27"))).toBeNull();
    h.gateFresh = false;
    h.settings.menuInvite = { enabled: false };
    expect(await menuInviteNeedsIysCheck(at("2027-01-27"))).toBeNull();
  });

  it("yarım kalan taslak o günün fiyatıyla tamamlanır", async () => {
    const id = "cmail-menu-2027-01-14";
    h.rows.set(id, { status: "draft", fields: { eski: "1" } });
    expect((await runMenuInvite(at("2027-01-15"))).status).toBe("queued");
    expect(JSON.stringify(h.rows.get(id)!.fields)).toContain("15 Ocak 2027");
  });
});
