import { beforeEach, describe, expect, it, vi } from "vitest";

// The server half with its database and mail provider replaced: what these
// tests look at is WHO the order's branch makes it mail.

const state = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  order: {} as Record<string, unknown>,
  batches: [] as string[][],
  claims: [] as string[],
}));

vi.mock("@/lib/admin/store", () => ({
  getSettings: async () => state.settings,
  getOrder: async () => state.order,
}));
vi.mock("@/lib/admin/users", () => ({
  listAdminUsers: async () => [
    { email: "sahip@laffogato.net", role: "owner", isActive: true },
    { email: "mudur@laffogato.net", role: "manager", isActive: true },
    { email: "kasiyer@laffogato.net", role: "cashier", isActive: true },
  ],
}));
vi.mock("@/lib/admin/auth", () => ({ listEnvAdminContacts: () => [] }));
vi.mock("@/lib/email/order-notices", () => ({
  claimOrderNotice: async (id: string, kind: string) => {
    state.claims.push(`${id}:${kind}`);
    return true;
  },
  settleOrderNotice: async () => undefined,
}));
vi.mock("@/lib/email/send", () => ({
  BATCH_LIMIT: 100,
  renderOperatorNotice: (m: { to: string }) => ({
    subject: "s",
    html: "<p>h</p>",
    text: `t ${m.to}`,
  }),
  deliverBatch: async (messages: Array<{ to: string }>) => {
    state.batches.push(messages.map((m) => m.to).sort());
    return { ok: true };
  },
}));

import { notifyStaffNewOrder } from "@/lib/email/staff-order-notice";

const baseSettings = {
  orderNotifyEnabled: true,
  orderNotifyRoles: ["owner", "manager", "cashier"],
  orderNotifyEmails: "mutfak@laffogato.net",
  notificationEmail: "operasyon@laffogato.net",
};

function order(branch: string | undefined) {
  return {
    id: "ord-1",
    orderNo: 10001,
    status: "paid",
    paidAt: new Date().toISOString(),
    customerName: "Ayşe Yılmaz",
    totalMinor: 12000,
    items: [],
    ...(branch === undefined ? {} : { branch }),
  };
}

const ALL = [
  "kasiyer@laffogato.net",
  "mudur@laffogato.net",
  "mutfak@laffogato.net",
  "operasyon@laffogato.net",
  "sahip@laffogato.net",
];

beforeEach(() => {
  state.batches = [];
  state.claims = [];
  state.settings = { ...baseSettings };
});

describe("notifyStaffNewOrder by branch", () => {
  it("no branch entries: both branches and a branchless row reach the general list", async () => {
    for (const branch of ["tuzla", "marina", undefined]) {
      state.batches = [];
      state.order = order(branch);
      expect(
        await notifyStaffNewOrder("ord-1", { provider: "paynkolay" }),
      ).toBe("sent");
      expect(state.batches).toEqual([ALL]);
    }
  });

  it("a Marina order goes to Marina's own list only; Tuzla's goes to the general list", async () => {
    state.settings = {
      ...baseSettings,
      orderNotifyBranches: {
        marina: { roles: ["manager"], emails: "marina-bar@laffogato.net" },
      },
    };
    state.order = order("marina");
    await notifyStaffNewOrder("ord-1", { provider: "paynkolay" });
    expect(state.batches).toEqual([
      ["marina-bar@laffogato.net", "mudur@laffogato.net"],
    ]);

    state.batches = [];
    state.order = order("tuzla");
    await notifyStaffNewOrder("ord-1", { provider: "paynkolay" });
    expect(state.batches).toEqual([ALL]);
  });

  it("a branchless order is Tuzla's", async () => {
    state.settings = {
      ...baseSettings,
      orderNotifyBranches: { tuzla: { roles: ["owner"], emails: "" } },
    };
    state.order = order(undefined);
    await notifyStaffNewOrder("ord-1", { provider: "paynkolay" });
    expect(state.batches).toEqual([["sahip@laffogato.net"]]);
  });

  it("the switch off mails nobody, entry or not", async () => {
    state.settings = {
      ...baseSettings,
      orderNotifyEnabled: false,
      orderNotifyBranches: { marina: { roles: ["owner"], emails: "" } },
    };
    state.order = order("marina");
    expect(await notifyStaffNewOrder("ord-1", { provider: "paynkolay" })).toBe(
      "not_due",
    );
    expect(state.batches).toEqual([]);
    expect(state.claims).toEqual([]);
  });

  it("a branch list with nobody in it sends nothing and takes no claim", async () => {
    state.settings = {
      ...baseSettings,
      orderNotifyBranches: { marina: { roles: [], emails: "" } },
    };
    state.order = order("marina");
    expect(await notifyStaffNewOrder("ord-1", { provider: "paynkolay" })).toBe(
      "not_due",
    );
    expect(state.batches).toEqual([]);
    expect(state.claims).toEqual([]);
  });

  it("the once-per-order claim is the same kind as before", async () => {
    state.order = order("marina");
    await notifyStaffNewOrder("ord-1", { provider: "paynkolay" });
    expect(state.claims).toEqual(["ord-1:staff-new"]);
  });
});
