import { beforeEach, describe, expect, it, vi } from "vitest";

// Hesap silmede hangi Supabase kimliği silinir (LM-S5, 2 Ara 2026;
// docs/AUDIT.md). Satırda bağ doluysa satırınki (eskisi gibi); satır
// bağsızsa ve istek kimliği doğrulanmış bir taşıyıcıdan geliyorsa (uygulamanın
// DELETE /me'si) taşıyıcınınki; kimlik silinemezse ve satır bağsızsa kapanan
// satır taşıyıcının kimliğini taşır, böylece köprü onu reddeder. Panelin
// "Hesabı sil"i taşıyıcı vermez, davranışı değişmez. Kurallar
// src/lib/mobile/identity-closure-core.ts, uygulama me.ts `deleteMe`.

// ---------------------------------------------------------------- taklitler

const fake = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const tables = new Map<string, Row[]>();
  const writes: { table: string; op: string; payload: unknown }[] = [];
  const warnings: string[] = [];

  function rows(table: string): Row[] {
    if (!tables.has(table)) tables.set(table, []);
    return tables.get(table)!;
  }

  function from(table: string) {
    let op: "select" | "update" | "delete" = "select";
    const filters: ((r: Row) => boolean)[] = [];
    let single = false;
    let payload: Row = {};

    const run = () => {
      const match = (r: Row) => filters.every((f) => f(r));
      const list = rows(table);
      if (op === "select") {
        if (fake_failSelect.table === table) {
          return { data: null, error: { message: "boom" } };
        }
        const found = list.filter(match).map((r) => ({ ...r }));
        return { data: single ? (found[0] ?? null) : found, error: null };
      }
      writes.push({ table, op, payload });
      if (op === "delete") {
        tables.set(
          table,
          list.filter((r) => !match(r)),
        );
        return { data: null, error: null };
      }
      for (const r of list.filter(match)) Object.assign(r, payload);
      return { data: null, error: null };
    };

    // `%` is the only wildcard these tests' patterns use.
    const likeToRegex = (pattern: string) =>
      new RegExp(
        `^${pattern
          .split("%")
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*")}$`,
        "i",
      );

    const builder = {
      select() {
        return builder;
      },
      update(p: Row) {
        op = "update";
        payload = p;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((r) => r[column] === value);
        return builder;
      },
      ilike(column: string, pattern: string) {
        const rx = likeToRegex(pattern);
        filters.push((r) => rx.test(String(r[column] ?? "")));
        return builder;
      },
      limit() {
        return builder;
      },
      in(column: string, values: unknown[]) {
        filters.push((r) => values.includes(r[column]));
        return builder;
      },
      maybeSingle() {
        single = true;
        return Promise.resolve(run());
      },
      then<T>(resolve: (v: unknown) => T) {
        return Promise.resolve(run()).then(resolve);
      },
    };
    return builder;
  }

  const fake_failSelect = { table: "" };
  const identity = {
    outcome: "deleted" as "deleted" | "skipped" | "failed",
    calls: [] as string[],
  };

  return {
    tables,
    writes,
    warnings,
    rows,
    from,
    identity,
    failSelect: fake_failSelect,
  };
});

vi.mock("@/lib/db", () => ({
  getDb: () => ({ from: fake.from }),
  // Every table name is its own key; the module only reads them.
  TABLES: new Proxy({}, { get: (_t, key) => String(key) }),
}));
vi.mock("@/lib/db/health", () => ({
  raiseDbError: (ctx: string, error: { message: string }) => {
    throw new Error(`${ctx}: ${error.message}`);
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  deleteSupabaseIdentity: async (id: string) => {
    fake.identity.calls.push(id);
    // The real one answers "skipped" for an empty id whatever the key.
    return id.trim() ? fake.identity.outcome : "skipped";
  },
}));

// Everything else deleteMe touches is outside this question: no orders, no
// request, no saved card, no karaoke, no devices.
vi.mock("@/lib/admin/store", () => ({
  customerOrdersByEmail: async () => [],
  cancelUnpaidOrdersOfClosingAccount: async () => 0,
  getMenuItem: async () => null,
  getSettings: async () => ({}),
}));
vi.mock("@/lib/admin/staff-members", () => ({
  isActiveBarista: async () => false,
}));
vi.mock("@/lib/customer/consent-ledger", () => ({
  appendConsentChanges: async () => undefined,
}));
vi.mock("@/lib/push/devices", () => ({
  forgetDevicesOf: async () => undefined,
}));
vi.mock("@/lib/customer/deletion-request", () => ({
  getDeletionRequest: async () => null,
}));
vi.mock("@/lib/customer/store", () => ({
  getCardUserKey: async () => null,
  getSealedCardUserKey: async () => null,
  getCustomerByEmail: async () => null,
  updateCustomerProfile: async () => null,
  updateNotificationPrefs: async () => null,
  usualColumnValue: () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({}),
}));
vi.mock("@/lib/customer/coupons", () => ({
  grantWelcomeCoupon: async () => undefined,
}));
vi.mock("@/lib/payment", () => ({ getPaymentProvider: () => ({}) }));
vi.mock("@/lib/payment/card-purge", () => ({
  queueCardPurge: async () => undefined,
}));
vi.mock("@/lib/payment/paynkolay", () => ({
  PaynkolayPaymentProvider: class {},
}));
vi.mock("@/lib/newsletter/store", () => ({
  subscribeNewsletter: async () => undefined,
  unsubscribeNewsletterByEmail: async () => undefined,
}));
vi.mock("@/lib/mobile/invite", () => ({ getInviteSummary: async () => ({}) }));
vi.mock("@/lib/mobile/loyalty", () => ({ getLoyalty: async () => ({}) }));
vi.mock("@/lib/mobile/me-mapper", () => ({ toMe: () => ({}) }));
vi.mock("@/lib/mobile/milestones", () => ({
  listMilestoneGrants: async () => [],
}));
vi.mock("@/lib/mobile/milestones-core", () => ({
  milestoneRoadmap: () => [],
  perksByTier: () => ({}),
}));
vi.mock("@/lib/mobile/karaoke-payment", () => ({
  cancelKaraokeForClosedAccount: async () => undefined,
}));
vi.mock("@/lib/mobile/karaoke", () => ({ listMine: async () => [] }));

import { anonymizedEmail, deleteMe } from "@/lib/mobile/me";
import { ensureCustomerForSupabaseUser } from "@/lib/customer/supabase-bridge";

// ----------------------------------------------------------------- yardımcı

const EMAIL = "uye@example.com";
const ROW_ID = "cus-0001";
const CARRIER = "11111111-1111-4111-8111-111111111111";
const LINKED = "22222222-2222-4222-8222-222222222222";

function seed(supabaseUserId: string) {
  fake.rows("customers").push({
    id: ROW_ID,
    email: EMAIL,
    name: "Üye Kişi",
    isActive: true,
    supabaseUserId,
  });
}

function customerRow() {
  return fake.rows("customers").find((r) => r.id === ROW_ID)!;
}

function member() {
  return { id: ROW_ID, email: EMAIL, notificationPrefs: {} } as never;
}

let logged: string;

beforeEach(() => {
  fake.tables.clear();
  fake.writes.length = 0;
  fake.identity.calls.length = 0;
  fake.identity.outcome = "deleted";
  fake.failSelect.table = "";
  logged = "";
  const grab = (...args: unknown[]) => {
    logged += `${args.map(String).join(" ")}\n`;
  };
  vi.spyOn(console, "warn").mockImplementation(grab);
  vi.spyOn(console, "error").mockImplementation(grab);
});

// ------------------------------------------------------------------- testler

describe("deleteMe: which Supabase identity goes", () => {
  it("(a) a linked row: the row's identity is deleted, not the bearer's", async () => {
    seed(LINKED);
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "deleted" });
    expect(fake.identity.calls).toEqual([LINKED]);
    // Today's behaviour: the closed row keeps the id of the deleted identity.
    expect(customerRow().supabaseUserId).toBe(LINKED);
    expect(customerRow().email).toBe(anonymizedEmail(ROW_ID));
    expect(customerRow().isActive).toBe(false);
  });

  it("(a2) a linked row that differs from the bearer: only the row's goes, logged without an id", async () => {
    seed(LINKED);
    await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(fake.identity.calls).toEqual([LINKED]);
    expect(logged).toMatch(/differs from the signed-in one/);
    expect(logged).not.toContain(LINKED);
    expect(logged).not.toContain(CARRIER);
  });

  it("(a3) a linked row that matches the bearer: one delete, no warning", async () => {
    seed(LINKED);
    await deleteMe(member(), { bearerIdentityId: LINKED });
    expect(fake.identity.calls).toEqual([LINKED]);
    expect(logged).not.toMatch(/differs/);
  });

  it("(a4) a linked row whose delete fails keeps its id (as before)", async () => {
    seed(LINKED);
    fake.identity.outcome = "failed";
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "failed" });
    expect(customerRow().supabaseUserId).toBe(LINKED);
  });

  it("(b) an unlinked row with a bearer: the bearer's identity is deleted", async () => {
    seed("");
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "deleted" });
    expect(fake.identity.calls).toEqual([CARRIER]);
    // Deleted, and the closed row keeps the id like a linked row does: a
    // deleted user's id refuses nothing that could sign in, and taking it
    // back would open a window in which the closed row refuses nothing.
    expect(customerRow().supabaseUserId).toBe(CARRIER);
    expect(customerRow().isActive).toBe(false);
    expect(logged).not.toContain(CARRIER);
  });

  it("(c) an unlinked row, no service-role key: 'skipped' and the closed row names the bearer", async () => {
    seed("");
    fake.identity.outcome = "skipped";
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "skipped" });
    expect(fake.identity.calls).toEqual([CARRIER]);
    expect(customerRow().supabaseUserId).toBe(CARRIER);
    expect(customerRow().isActive).toBe(false);
    // The reason is the missing key, with neither an address nor an id.
    expect(logged).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(logged).not.toContain(CARRIER);
    expect(logged).not.toContain(EMAIL);
  });

  it("(c2) an unlinked row, Supabase refuses: 'failed' and the closed row names the bearer", async () => {
    seed("");
    fake.identity.outcome = "failed";
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "failed" });
    expect(customerRow().supabaseUserId).toBe(CARRIER);
  });

  it("(c3) the id is written by the closing statement itself, not by a later one", async () => {
    seed("");
    fake.identity.outcome = "skipped";
    await deleteMe(member(), { bearerIdentityId: CARRIER });
    const closing = fake.writes.find(
      (w) =>
        w.table === "customers" &&
        w.op === "update" &&
        (w.payload as { isActive?: boolean }).isActive === false,
    );
    expect(
      (closing?.payload as { supabaseUserId?: string }).supabaseUserId,
    ).toBe(CARRIER);
    // No second write to the column when the identity survived.
    const touching = fake.writes.filter(
      (w) =>
        w.table === "customers" &&
        w.op === "update" &&
        "supabaseUserId" in (w.payload as object),
    );
    expect(touching).toHaveLength(1);
  });

  it("(c4) the bridge refuses that identity afterwards: no new membership", async () => {
    // The closed row is the record `identityRevoked` reads; the e-mail is
    // free again, so only the id can refuse the sign-in.
    seed("");
    fake.identity.outcome = "skipped";
    await deleteMe(member(), { bearerIdentityId: CARRIER });
    const rowsBefore = fake.rows("customers").length;
    const result = await ensureCustomerForSupabaseUser({
      id: CARRIER,
      email: EMAIL,
      email_confirmed_at: "2026-12-01T10:00:00.000Z",
    } as never);
    expect(result).toEqual({ ok: false, reason: "account_disabled" });
    expect(fake.rows("customers")).toHaveLength(rowsBefore);
  });

  it("(d) an unlinked row and no bearer (the panel's closure): 'skipped' as today, no write to the column", async () => {
    seed("");
    const result = await deleteMe(member(), { by: "admin" });
    expect(result).toEqual({ ok: true, identity: "skipped" });
    expect(fake.identity.calls).toEqual([""]);
    expect(customerRow().supabaseUserId).toBe("");
    expect(
      fake.writes.some(
        (w) =>
          w.table === "customers" && "supabaseUserId" in (w.payload as object),
      ),
    ).toBe(false);
    expect(logged).toMatch(/never linked/);
  });

  it("(d2) a linked row on the panel's closure: the row's identity goes, as today", async () => {
    seed(LINKED);
    const result = await deleteMe(member(), { by: "admin" });
    expect(result).toEqual({ ok: true, identity: "deleted" });
    expect(fake.identity.calls).toEqual([LINKED]);
  });

  it("(e) a second DELETE on the same token (the row is gone by its address): names no identity, deletes and writes nothing", async () => {
    seed("");
    await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(fake.identity.calls).toEqual([CARRIER]);
    expect(customerRow().supabaseUserId).toBe(CARRIER);
    fake.writes.length = 0;
    logged = "";
    const second = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(second).toEqual({ ok: true, identity: "skipped" });
    // Only an empty id reached the delete: the identity the first closure
    // left on the closed row is not named again, and the row keeps it.
    expect(fake.identity.calls).toEqual([CARRIER, ""]);
    expect(customerRow().supabaseUserId).toBe(CARRIER);
    expect(
      fake.writes.some(
        (w) =>
          w.table === "customers" && "supabaseUserId" in (w.payload as object),
      ),
    ).toBe(false);
    expect(logged).toMatch(/no member row was found/);
    expect(logged).not.toContain(CARRIER);
    expect(logged).not.toContain(EMAIL);
  });

  it("(e2) a row that cannot be read is not an unlinked one: no identity named, the log says why", async () => {
    seed("");
    fake.failSelect.table = "customers";
    const result = await deleteMe(member(), { bearerIdentityId: CARRIER });
    expect(result).toEqual({ ok: true, identity: "skipped" });
    expect(fake.identity.calls).toEqual([""]);
    expect(customerRow().supabaseUserId).toBe("");
    expect(logged).toMatch(/could not be read/);
    expect(logged).not.toMatch(/never linked/);
    expect(logged).not.toContain(CARRIER);
  });

  it("a blank bearer id counts as none", async () => {
    seed("");
    const result = await deleteMe(member(), { bearerIdentityId: "   " });
    expect(result).toEqual({ ok: true, identity: "skipped" });
    expect(customerRow().supabaseUserId).toBe("");
  });
});
