import { beforeEach, describe, expect, it, vi } from "vitest";

// `GET /yandex/<şube>.xml` (docs/YANDEX-MENU.md). Menü bellekte:
// `readMobileMenu` taklit, besleme ve şube kuralı gerçek kod.

const menu = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/mobile/menu", () => ({ readMobileMenu: menu.read }));

import { GET } from "@/app/yandex/[file]/route";

const get = (file: string) =>
  GET(new Request(`https://laffogato.net/yandex/${file}`), {
    params: Promise.resolve({ file }),
  });

const latte = {
  id: "mnu-0007",
  name: "Latte",
  description: "Sütlü kahve",
  priceMinor: 21000,
  priceLargeMinor: null,
  image: null,
};
const withItems = (items: unknown[]) => ({
  menu: { categories: [{ key: "espresso", title: "Espresso", items }] },
  validUntil: null,
});

beforeEach(() => {
  menu.read.mockReset();
  menu.read.mockResolvedValue(withItems([latte]));
});

describe("GET /yandex/<şube>.xml", () => {
  it("köşkün menüsünü verir", async () => {
    const res = await get("tuzla.xml");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    const xml = await res.text();
    expect(xml).toContain("<name>L'Affogato</name>");
    expect(xml).toContain("<name>Latte</name>");
    expect(menu.read).toHaveBeenCalledWith("tuzla", expect.any(Date));
  });

  it("Marina'nınkini Marina'nın menüsünden ve adıyla verir", async () => {
    const res = await get("marina.xml");
    expect(await res.text()).toContain("<name>L'Affogato Marina</name>");
    expect(menu.read).toHaveBeenCalledWith("marina", expect.any(Date));
  });

  it("bilinmeyen şube ve uzantısız adres 404, menü okunmaz", async () => {
    for (const file of [
      "kadikoy.xml",
      "tuzla",
      "TUZLA.xml",
      "..%2f.xml",
      ".xml",
    ]) {
      expect((await get(file)).status, file).toBe(404);
    }
    expect(menu.read).not.toHaveBeenCalled();
  });

  it("boş menüde boş besleme değil 503", async () => {
    menu.read.mockResolvedValue(withItems([]));
    const res = await get("tuzla.xml");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toContain("<offers>");
  });

  it("menü okunamazsa 503, ayrıntı sızmaz", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    menu.read.mockRejectedValue(new Error("password=gizli"));
    const res = await get("tuzla.xml");
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("gizli");
    log.mockRestore();
  });
});
