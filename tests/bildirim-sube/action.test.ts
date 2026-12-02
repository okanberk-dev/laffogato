import { beforeEach, describe, expect, it, vi } from "vitest";

// Ayarlar → Sipariş bildirimi's save action with the session, the store and
// the audit log replaced: field names, Zod refusals, confirm questions, what
// is written and that no address reaches the audit row.

const state = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  written: [] as Array<Record<string, unknown>>,
  audits: [] as Array<Record<string, unknown>>,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/admin/auth", () => ({
  requireRole: async () => ({ role: "owner" }),
  listEnvAdminContacts: () => [],
}));
vi.mock("@/lib/admin/users", () => ({
  listAdminUsers: async () => [
    { email: "sahip@laffogato.net", role: "owner", isActive: true },
    { email: "mudur@laffogato.net", role: "manager", isActive: true },
  ],
}));
vi.mock("@/lib/admin/store", () => ({
  DAYS_OF_WEEK: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  getSettings: async () => state.settings,
  updateSettings: async (input: Record<string, unknown>) => {
    state.written.push(input);
    state.settings = { ...state.settings, ...input };
    return state.settings;
  },
}));
vi.mock("@/lib/admin/audit", () => ({
  safeAudit: async (row: Record<string, unknown>) => {
    state.audits.push(row);
  },
}));

import { saveNotificationsAction } from "@/app/admin/ayarlar/actions";
import { branchNotifyField } from "@/app/admin/ayarlar/settings-core";

const BASE = {
  orderNotifyEnabled: true,
  orderNotifyRoles: ["owner", "manager"],
  orderNotifyEmails: "mutfak@laffogato.net",
  notificationEmail: "operasyon@laffogato.net",
  orderNotifyBranches: {},
};

function form(
  fields: Array<[string, string]>,
  opts: { general?: boolean } = {},
): FormData {
  const fd = new FormData();
  fd.set("notificationEmail", "operasyon@laffogato.net");
  fd.set("orderNotifyEnabled", "on");
  fd.append("orderNotifyRoles", "owner");
  fd.append("orderNotifyRoles", "manager");
  fd.set("orderNotifyEmails", "mutfak@laffogato.net");
  void opts;
  for (const [k, v] of fields) fd.append(k, v);
  return fd;
}

const mode = (id: string) => branchNotifyField("mode", id);
const roles = (id: string) => branchNotifyField("roles", id);
const emails = (id: string) => branchNotifyField("emails", id);

beforeEach(() => {
  state.settings = { ...BASE };
  state.written = [];
  state.audits = [];
});

describe("saveNotificationsAction: branch lists", () => {
  it("field names are the ones the form builds", () => {
    expect(mode("marina")).toBe("orderNotifyBranchMode__marina");
    expect(roles("marina")).toBe("orderNotifyBranchRoles__marina");
    expect(emails("marina")).toBe("orderNotifyBranchEmails__marina");
  });

  it("'own' saves that branch's roles (in the panel's order) and addresses; the other branch is untouched", async () => {
    const out = await saveNotificationsAction(
      {},
      form([
        [mode("marina"), "own"],
        [roles("marina"), "manager"],
        [roles("marina"), "owner"],
        [emails("marina"), "Marina-Bar@laffogato.net, bar2@laffogato.net"],
        [mode("tuzla"), "general"],
      ]),
    );
    expect(out.error).toBeUndefined();
    expect(out.message).toBe("Bildirim ayarları kaydedildi.");
    expect(state.written).toHaveLength(1);
    expect(state.written[0].orderNotifyBranches).toEqual({
      marina: {
        roles: ["owner", "manager"],
        emails: "marina-bar@laffogato.net\nbar2@laffogato.net",
      },
    });
    // The general fields are written as before.
    expect(state.written[0].orderNotifyEmails).toBe("mutfak@laffogato.net");
  });

  it("the audit row carries counts and domains, never an address", async () => {
    await saveNotificationsAction(
      {},
      form([
        [mode("marina"), "own"],
        [roles("marina"), "owner"],
        [emails("marina"), "marina-bar@laffogato.net"],
        [mode("tuzla"), "general"],
      ]),
    );
    expect(state.audits).toHaveLength(1);
    const text = JSON.stringify(state.audits[0]);
    expect(text).not.toContain("marina-bar@");
    expect(text).not.toContain("mutfak@");
    expect(text).toContain(
      "Marina: kendi alıcıları (1 rol, 1 adres: laffogato.net)",
    );
    expect(text).toContain("Tuzla: genel liste");
  });

  it("'general' removes the branch's entry", async () => {
    state.settings = {
      ...BASE,
      orderNotifyBranches: {
        marina: { roles: ["owner"], emails: "bar@laffogato.net" },
      },
    };
    await saveNotificationsAction({}, form([[mode("marina"), "general"]]));
    expect(state.written[0].orderNotifyBranches).toEqual({});
  });

  it("a branch whose fields are not posted keeps its entry (old page, hand-made POST)", async () => {
    state.settings = {
      ...BASE,
      orderNotifyBranches: {
        marina: { roles: ["owner"], emails: "bar@laffogato.net" },
      },
    };
    // Nothing else changed: no write, no audit row.
    const same = await saveNotificationsAction({}, form([]));
    expect(same.message).toBe("Değişiklik yok; kayıtlı ayarlar aynı kaldı.");
    expect(state.written).toHaveLength(0);
    expect(state.audits).toHaveLength(0);
    // A general change leaves the branch alone.
    const fd = form([]);
    fd.set("orderNotifyEmails", "baska@laffogato.net");
    await saveNotificationsAction({}, fd);
    expect(state.written[0].orderNotifyBranches).toEqual({
      marina: { roles: ["owner"], emails: "bar@laffogato.net" },
    });
  });

  it("an entry of a branch the site does not know is kept", async () => {
    state.settings = {
      ...BASE,
      orderNotifyBranches: { bodrum: { roles: ["owner"], emails: "" } },
    };
    const fd = form([
      [mode("marina"), "own"],
      [roles("marina"), "owner"],
    ]);
    await saveNotificationsAction({}, fd);
    expect(state.written[0].orderNotifyBranches).toEqual({
      bodrum: { roles: ["owner"], emails: "" },
      marina: { roles: ["owner"], emails: "" },
    });
  });

  it("a bad or personal address is refused on that branch's own field, nothing written", async () => {
    const bad = await saveNotificationsAction(
      {},
      form([
        [mode("marina"), "own"],
        [roles("marina"), "owner"],
        [emails("marina"), "not-an-address"],
      ]),
    );
    expect(bad.fieldErrors?.[emails("marina")]).toContain("Marina:");
    expect(bad.fieldErrors?.[emails("marina")]).toContain("Geçersiz e-posta");
    const gmail = await saveNotificationsAction(
      {},
      form([
        [mode("marina"), "own"],
        [roles("marina"), "owner"],
        [emails("marina"), "biri@gmail.com"],
      ]),
    );
    expect(gmail.fieldErrors?.[emails("marina")]).toContain("kişisel");
    const role = await saveNotificationsAction(
      {},
      form([
        [mode("marina"), "own"],
        [roles("marina"), "root"],
      ]),
    );
    expect(role.fieldErrors?.[roles("marina")]).toContain(
      "Rol seçimi geçersiz",
    );
    expect(state.written).toHaveLength(0);
  });

  it("an own list with nobody in it asks first, and saves once confirmed", async () => {
    const fields: Array<[string, string]> = [
      [mode("marina"), "own"],
      [emails("marina"), ""],
    ];
    const ask = await saveNotificationsAction({}, form(fields));
    expect(ask.confirm?.keys).toContain("no-recipients-marina");
    expect(ask.confirm?.lines.join(" ")).toContain("Marina");
    expect(state.written).toHaveLength(0);
    const fd = form(fields);
    fd.append("confirmed", "no-recipients-marina");
    const done = await saveNotificationsAction({}, fd);
    expect(done.message).toBe("Bildirim ayarları kaydedildi.");
    expect(state.written[0].orderNotifyBranches).toEqual({
      marina: { roles: [], emails: "" },
    });
  });

  it("a general list nobody receives still asks while a branch uses it", async () => {
    const fd = form([]);
    fd.delete("orderNotifyRoles");
    fd.set("orderNotifyEmails", "");
    fd.set("notificationEmail", "");
    const ask = await saveNotificationsAction({}, fd);
    expect(ask.confirm?.keys).toEqual(["no-recipients"]);
  });
});
