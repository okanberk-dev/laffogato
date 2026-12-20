import { beforeEach, describe, expect, it, vi } from "vitest";

// Girişten sonra barista panele, öbür üyeler hesap sayfasına
// (src/lib/barista/landing.ts). Yetki okunamazsa giriş bozulmaz.

const staff = vi.hoisted(() => ({
  isActiveBarista: vi.fn<(email: string) => Promise<boolean>>(),
}));
vi.mock("@/lib/admin/staff-members", () => staff);

const { memberHomePath, MEMBER_HOME_PATH } = await import(
  "@/lib/barista/landing"
);

beforeEach(() => {
  staff.isActiveBarista.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("memberHomePath", () => {
  it("sends an active barista to the barista panel", async () => {
    staff.isActiveBarista.mockResolvedValue(true);
    expect(await memberHomePath("barista@test.local")).toBe("/barista");
    expect(staff.isActiveBarista).toHaveBeenCalledWith("barista@test.local");
  });

  it("sends everyone else to the account page", async () => {
    staff.isActiveBarista.mockResolvedValue(false);
    expect(await memberHomePath("uye@test.local")).toBe("/uye/hesap");
    expect(MEMBER_HOME_PATH).toBe("/uye/hesap");
  });

  it("never throws: an unreadable grant lands on the account page", async () => {
    staff.isActiveBarista.mockRejectedValue(new Error("boom"));
    expect(await memberHomePath("barista@test.local")).toBe("/uye/hesap");

    const down = Object.assign(new Error("connect ECONNREFUSED"), {
      __dbUnreachable: true,
    });
    staff.isActiveBarista.mockRejectedValue(down);
    expect(await memberHomePath("barista@test.local")).toBe("/uye/hesap");
  });
});
