import { beforeEach, describe, expect, it, vi } from "vitest";

// baristaStampAction (src/app/barista/actions.ts): uygulamanın
// POST /api/mobile/v1/staff/stamp sırasıyla aynı denetimler, aynı kütüphane.
// "use server" dosyasındaki action herkese açık bir POST ucudur (kural 27):
// oturumu ve yetkiyi sayfadan bağımsız kendisi açar.

const auth = vi.hoisted(() => ({ getActiveCustomer: vi.fn() }));
const staff = vi.hoisted(() => ({ isActiveBarista: vi.fn() }));
const limit = vi.hoisted(() => ({
  checkLoginLimit: vi.fn(),
  clientIp: vi.fn(),
  recordLoginFailure: vi.fn(),
}));
const counter = vi.hoisted(() => ({ redeemCounterToken: vi.fn() }));
const audit = vi.hoisted(() => ({ safeAudit: vi.fn() }));

vi.mock("@/lib/customer/auth", () => auth);
vi.mock("@/lib/admin/staff-members", () => staff);
vi.mock("@/lib/admin/rate-limit", () => limit);
vi.mock("@/lib/mobile/counter", () => counter);
vi.mock("@/lib/admin/audit", () => audit);

const { baristaStampAction } = await import("@/app/barista/actions");

const BARISTA = {
  id: "cus-9001",
  email: "barista@test.local",
  name: "Ali Barista",
  emailVerified: true,
  isActive: true,
};

const RECEIPT = {
  ok: true as const,
  redemption: {
    name: "Eda Yılmaz",
    memberLabel: "u**@test.local",
    code: "K7P42M9X",
    stampsGiven: 2,
    loyalty: { stamps: 7, stampTarget: 10, rewardsReady: 0 },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.getActiveCustomer.mockResolvedValue(BARISTA);
  staff.isActiveBarista.mockResolvedValue(true);
  limit.clientIp.mockResolvedValue("203.0.113.7");
  limit.checkLoginLimit.mockResolvedValue({
    blocked: false,
    retryAfterSeconds: 0,
  });
  limit.recordLoginFailure.mockResolvedValue(undefined);
  counter.redeemCounterToken.mockResolvedValue(RECEIPT);
  audit.safeAudit.mockResolvedValue(undefined);
});

const scan = (over: Partial<{ kind: string; value: string; stamps: number }> = {}) =>
  baristaStampAction({
    kind: "token",
    value: "UYETOKEN0001AAAAAAAAAAAAAA",
    stamps: 2,
    ...over,
  });

describe("who may stamp", () => {
  it("refuses a signed-out visitor before anything else", async () => {
    auth.getActiveCustomer.mockResolvedValue(null);
    expect(await scan()).toMatchObject({ code: "signed_out" });
    expect(staff.isActiveBarista).not.toHaveBeenCalled();
    expect(counter.redeemCounterToken).not.toHaveBeenCalled();
  });

  it("refuses an unverified address even with a grant", async () => {
    auth.getActiveCustomer.mockResolvedValue({
      ...BARISTA,
      emailVerified: false,
    });
    expect(await scan()).toMatchObject({ code: "email_unverified" });
    expect(staff.isActiveBarista).not.toHaveBeenCalled();
    expect(counter.redeemCounterToken).not.toHaveBeenCalled();
  });

  it("refuses a member without the grant before reading the body", async () => {
    staff.isActiveBarista.mockResolvedValue(false);
    // A malformed body still answers not_staff: nothing about the code leaks.
    expect(await scan({ kind: "email", value: "" })).toMatchObject({
      code: "not_staff",
    });
    expect(staff.isActiveBarista).toHaveBeenCalledWith(BARISTA.email);
    expect(limit.checkLoginLimit).not.toHaveBeenCalled();
    expect(counter.redeemCounterToken).not.toHaveBeenCalled();
  });
});

describe("the request", () => {
  it("refuses a body the app's schema refuses", async () => {
    expect(await scan({ kind: "email" })).toMatchObject({
      code: "invalid_request",
    });
    expect(await scan({ value: "   " })).toMatchObject({
      code: "invalid_request",
      error: "Önce bir QR okut ya da kod yaz.",
    });
    expect(counter.redeemCounterToken).not.toHaveBeenCalled();
  });

  it("spends the app's own budget (staff-stamp, per IP and barista)", async () => {
    limit.checkLoginLimit.mockResolvedValue({
      blocked: true,
      retryAfterSeconds: 42,
    });
    const state = await scan();
    expect(state).toMatchObject({ code: "rate_limited" });
    expect(state.error).toContain("42 saniye");
    expect(limit.checkLoginLimit).toHaveBeenCalledWith(
      "staff-stamp",
      "203.0.113.7",
      BARISTA.email,
    );
    expect(counter.redeemCounterToken).not.toHaveBeenCalled();
  });
});

describe("a scan", () => {
  it("stamps through the till's function as the barista", async () => {
    const state = await scan({ value: "  UYETOKEN0001AAAAAAAAAAAAAA  " });
    expect(counter.redeemCounterToken).toHaveBeenCalledWith({
      kind: "token",
      value: "UYETOKEN0001AAAAAAAAAAAAAA",
      stamps: 2,
      actor: BARISTA.email,
      note: "Site",
      refuseOwner: BARISTA.email,
    });
    expect(state).toEqual({
      result: {
        name: "Eda Yılmaz",
        memberLabel: "u**@test.local",
        code: "K7P42M9X",
        stampsGiven: 2,
        stamps: 7,
        stampTarget: 10,
        rewardsReady: 0,
      },
    });
    expect(audit.safeAudit).toHaveBeenCalledWith({
      action: "update",
      entity: "counter_token",
      entityId: "K7P42M9X",
      payload: { kind: "token", stamps: 2, via: "web" },
      actor: BARISTA.email,
    });
    expect(limit.recordLoginFailure).not.toHaveBeenCalled();
  });

  it("counts only a code that matched nothing as guessing", async () => {
    counter.redeemCounterToken.mockResolvedValue({
      ok: false,
      error: "not_found",
      message: "Kod bulunamadı.",
    });
    const state = await scan({ kind: "code", value: "ZZZZZZZZ" });
    expect(state).toMatchObject({ code: "not_found" });
    expect(state.error).toContain("Kod bulunamadı");
    expect(limit.recordLoginFailure).toHaveBeenCalledWith(
      "staff-stamp",
      "203.0.113.7",
      BARISTA.email,
    );

    limit.recordLoginFailure.mockClear();
    for (const error of ["expired", "already_used", "self_stamp"] as const) {
      counter.redeemCounterToken.mockResolvedValue({
        ok: false,
        error,
        message: `server says ${error}`,
      });
      expect(await scan()).toEqual({
        code: error,
        error: `server says ${error}`,
      });
    }
    expect(limit.recordLoginFailure).not.toHaveBeenCalled();
    expect(audit.safeAudit).not.toHaveBeenCalled();
  });

  it("answers a scan stopped after stamping as spent, never as retry", async () => {
    counter.redeemCounterToken.mockResolvedValue({
      ok: false,
      error: "partial",
      message: "Damga verilmiş olabilir, üyenin kartını kontrol et.",
      stampsWritten: 1,
      stampsAsked: 2,
      code: "K7P42M9X",
      memberLabel: "u**@test.local",
      cause: new Error("insert failed"),
    });
    expect(await scan()).toEqual({
      code: "partial",
      error: "Damga verilmiş olabilir, üyenin kartını kontrol et.",
      partial: true,
    });
    expect(audit.safeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        entityId: "K7P42M9X",
        payload: {
          kind: "token",
          stamps: 1,
          asked: 2,
          partial: true,
          via: "web",
        },
      }),
    );
  });

  it("tells an outage from a failure", async () => {
    counter.redeemCounterToken.mockRejectedValue(
      Object.assign(new Error("connect ECONNREFUSED"), {
        __dbUnreachable: true,
      }),
    );
    expect(await scan()).toMatchObject({ code: "unavailable" });

    counter.redeemCounterToken.mockRejectedValue(new Error("boom"));
    expect(await scan()).toMatchObject({ code: "failed" });

    staff.isActiveBarista.mockRejectedValue(new Error("grant unreadable"));
    expect(await scan()).toMatchObject({ code: "failed" });
  });
});
