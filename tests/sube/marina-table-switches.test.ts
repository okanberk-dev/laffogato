import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCustomer } from "@/lib/customer/store";
import type {
  PlaceOrderBody,
  PreviewOrderBody,
} from "@/lib/mobile/order-schema";

// Genel denetim (1 Ara 2026), bulgu 1, uygulamanın anahtarları: masa önce
// çözülür ki şube bilinsin. "Kafe siparişi" (cafeEnabled) Tuzla'nındır,
// Marina'nın masasını kapatmaz; "Masaya sipariş" (tableEnabled) iki şubede
// ortaktır. Mağaza katmanı taklit: `placeAppOrder`'a ne gittiği okunur.

const store = vi.hoisted(() => ({
  ordering: {
    cafeEnabled: true,
    deliveryEnabled: true,
    pickupEnabled: true,
    tableEnabled: true,
    closedMessage: "Uygulamadan sipariş şu an kapalı.",
  },
  placeAppOrder: vi.fn(),
  previewAppOrderLines: vi.fn(),
}));

vi.mock("@/lib/admin/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/store")>();
  return {
    ...actual,
    getSettings: async () => ({
      isShopOpen: true,
      taxRates: {},
      mobileApp: { ordering: { ...store.ordering } },
    }),
    placeAppOrder: store.placeAppOrder,
    previewAppOrderLines: store.previewAppOrderLines,
    expireStalePendingOrders: async () => 0,
    customerOrdersByEmail: async () => [],
    findAppOrderByClientId: async () => null,
  };
});

const tables = vi.hoisted(() => ({ lookupTableLimited: vi.fn() }));
vi.mock("@/lib/mobile/tables", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mobile/tables")>();
  return { ...actual, lookupTableLimited: tables.lookupTableLimited };
});

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/admin/rate-limit", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/admin/rate-limit")>();
  return { ...actual, clientIp: async () => "203.0.113.7" };
});
vi.mock("@/lib/payment", () => ({ getPaymentProvider: () => ({}) }));
vi.mock("@/lib/legal/store", () => ({
  checkoutConsentShown: async () => ({}),
}));

const customer: PublicCustomer = {
  id: "cus-1",
  email: "eda@example.com",
  name: "Eda Mancuso",
  phone: "",
  birthday: "",
  addresses: [],
  wishlist: [],
  notificationPrefs: {
    orderUpdates: true,
    marketing: false,
    newsletter: false,
  },
  emailVerified: true,
  isActive: true,
  createdAt: "2026-11-01T10:00:00.000Z",
  inviteCode: "",
  usual: null,
};

const LINE = {
  menuItemId: "mnu-0007",
  qty: 1,
  size: "single",
  options: {
    milk: "normal",
    roast: "intense",
    sugar: 0,
    syrup: "none",
    extraShot: false,
    note: "",
  },
};

function body(fulfillment: "table" | "pickup"): PlaceOrderBody {
  return {
    kind: "cafe",
    fulfillment,
    lines: [LINE],
    address: null,
    scheduledFor: null,
    promoCode: "",
    note: "",
    clientOrderId: "",
    payWithWallet: false,
    legalConsent: true,
    corporateInvoice: null,
    ...(fulfillment === "table" ? { tableCode: "ABCDEF1234" } : {}),
  } as unknown as PlaceOrderBody;
}

function atTable(branch: string) {
  tables.lookupTableLimited.mockResolvedValue({
    ok: true,
    table: { code: "ABCDEF1234", name: "4", branch },
  });
}

async function create(b: PlaceOrderBody) {
  const { createAppOrder } = await import("@/lib/mobile/orders");
  return createAppOrder(customer, b);
}

beforeEach(() => {
  Object.assign(store.ordering, {
    cafeEnabled: true,
    deliveryEnabled: true,
    pickupEnabled: true,
    tableEnabled: true,
  });
  store.placeAppOrder.mockReset();
  // Stops the flow right after the switches and the hours: nothing paid.
  store.placeAppOrder.mockResolvedValue({ ok: false, reason: "empty" });
  store.previewAppOrderLines.mockReset();
  store.previewAppOrderLines.mockResolvedValue({
    ok: false,
    result: { ok: false, reason: "empty" },
  });
  tables.lookupTableLimited.mockReset();
});

describe("POST /orders: anahtarlar şubeye göre", () => {
  it("cafeEnabled kapalıyken Marina masası kabul edilir ve Marina'nın siparişi olarak gider", async () => {
    store.ordering.cafeEnabled = false;
    atTable("marina");
    const r = await create(body("table"));
    // Reached the store: the switch did not refuse it.
    expect(r).toMatchObject({ ok: false, failure: { code: "empty_cart" } });
    expect(store.placeAppOrder).toHaveBeenCalledTimes(1);
    expect(store.placeAppOrder.mock.calls[0][0]).toMatchObject({
      fulfillment: "table",
      tableCode: "ABCDEF1234",
      branch: "marina",
    });
  });

  it("cafeEnabled kapalıyken Tuzla masası ve Tuzla gel-al'ı bugünkü gibi 409 ordering_closed", async () => {
    store.ordering.cafeEnabled = false;
    atTable("tuzla");
    for (const b of [body("table"), body("pickup")]) {
      const r = await create(b);
      expect(r).toEqual({
        ok: false,
        failure: {
          status: 409,
          code: "ordering_closed",
          message: "Uygulamadan sipariş şu an kapalı.",
        },
      });
    }
    expect(store.placeAppOrder).not.toHaveBeenCalled();
  });

  it("tableEnabled kapalıyken iki şubenin masası da 400 fulfillment_unavailable", async () => {
    store.ordering.tableEnabled = false;
    for (const branch of ["tuzla", "marina"]) {
      atTable(branch);
      const r = await create(body("table"));
      expect(r).toMatchObject({
        ok: false,
        failure: { status: 400, code: "fulfillment_unavailable" },
      });
    }
    expect(store.placeAppOrder).not.toHaveBeenCalled();
  });

  it("masa anahtarlardan önce çözülür: bilinmeyen masa 400 invalid_table", async () => {
    store.ordering.cafeEnabled = false;
    tables.lookupTableLimited.mockResolvedValue({
      ok: false,
      reason: "missing",
    });
    const r = await create(body("table"));
    expect(r).toMatchObject({ ok: false, failure: { code: "invalid_table" } });
  });

  it("Marina'nın kapalı saati müşteriye şubenin adıyla döner (409 cafe_closed, kod aynı)", async () => {
    atTable("marina");
    store.placeAppOrder.mockResolvedValue({
      ok: false,
      reason: "cafe_closed",
      branch: "marina",
      opensAt: "10:00",
    });
    const r = await create(body("table"));
    expect(r).toEqual({
      ok: false,
      failure: {
        status: 409,
        code: "cafe_closed",
        message: "Marina şu an kapalı; açılış 10:00.",
      },
    });
  });
});

describe("POST /orders/preview: aynı kapı", () => {
  function preview(fulfillment: "table" | "pickup"): PreviewOrderBody {
    const {
      legalConsent: _l,
      clientOrderId: _c,
      ...rest
    } = body(fulfillment) as unknown as Record<string, unknown>;
    void _l;
    void _c;
    return rest as unknown as PreviewOrderBody;
  }

  it("cafeEnabled kapalıyken Marina masasının sepeti fiyatlanır, Marina'nınki olarak", async () => {
    store.ordering.cafeEnabled = false;
    atTable("marina");
    const { previewAppOrder } = await import("@/lib/mobile/orders");
    const r = await previewAppOrder(preview("table"), customer);
    expect(r).toMatchObject({ ok: false, failure: { code: "empty_cart" } });
    expect(store.previewAppOrderLines.mock.calls[0][2]).toBe("marina");
  });

  it("cafeEnabled kapalıyken Tuzla masası 409 ordering_closed; tableEnabled kapalıyken Marina da reddedilir", async () => {
    const { previewAppOrder } = await import("@/lib/mobile/orders");
    store.ordering.cafeEnabled = false;
    atTable("tuzla");
    expect(await previewAppOrder(preview("table"), customer)).toMatchObject({
      ok: false,
      failure: { code: "ordering_closed" },
    });
    store.ordering.cafeEnabled = true;
    store.ordering.tableEnabled = false;
    atTable("marina");
    expect(await previewAppOrder(preview("table"), customer)).toMatchObject({
      ok: false,
      failure: { code: "fulfillment_unavailable" },
    });
    expect(store.previewAppOrderLines).not.toHaveBeenCalled();
  });
});

describe("cafe_closed metni", () => {
  it("Tuzla'nınki bugünkü sözcükler; başka şube adı ve açılışıyla", async () => {
    const { cafeClosedMessage, failureFromResult } =
      await import("@/lib/mobile/orders");
    const tuzla = "Köşk şu an kapalı - açılış saatlerinde tekrar dene.";
    expect(cafeClosedMessage()).toBe(tuzla);
    expect(cafeClosedMessage("tuzla", null)).toBe(tuzla);
    expect(cafeClosedMessage("marina", "10:00")).toBe(
      "Marina şu an kapalı; açılış 10:00.",
    );
    expect(cafeClosedMessage("marina", null)).toBe(
      "Marina şu an kapalı - açılış saatlerinde tekrar dene.",
    );
    // A result from before the branch fields reads as Tuzla's.
    expect(failureFromResult({ ok: false, reason: "cafe_closed" })).toEqual({
      status: 409,
      code: "cafe_closed",
      message: tuzla,
    });
  });
});
