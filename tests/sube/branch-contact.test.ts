import { createElement, type ComponentType } from "react";
import { renderToReadableStream } from "react-dom/server.edge";
import { describe, expect, test, vi } from "vitest";

import type { MenuCategory } from "@/components/laffogato/data";
import { SITE } from "@/lib/seo/site";
import { CALL_US_NOTE, MARINA_BRANCH, branchTel } from "@/lib/seo/branches";

/**
 * /ziyaret prints both branches' phones with the "call us" line, and the
 * home page's AI pictures follow the live menu and say what they are
 * (operator, 29 Ara 2026).
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/dynamic", async () => {
  const { lazy } = await import("react");
  return {
    default: (load: () => Promise<ComponentType>) =>
      lazy(async () => ({ default: await load() })),
  };
});

async function shellHtml(props: Record<string, unknown>): Promise<string> {
  const { LaffogatoApp } = await import("@/components/laffogato/app");
  const stream = await renderToReadableStream(
    createElement(LaffogatoApp, props),
  );
  await stream.allReady;
  return new Response(stream).text();
}

const category = (label: string, names: string[]) =>
  ({
    label,
    items: names.map((name) => ({ name, desc: "", price: "250₺" })),
  }) as unknown as MenuCategory;

describe("/ziyaret", () => {
  test("each card carries its own phone and the call line", async () => {
    const html = await shellHtml({ initialRoute: "visit" });
    const [tuzla, marina] = html
      .split('class="place-card"')
      .slice(1, 3)
      .map((c) => c.split("</li>")[0]);
    expect(tuzla).toContain(`tel:${SITE.phoneE164}`);
    expect(marina).toContain(`tel:${branchTel(MARINA_BRANCH)}`);
    expect(tuzla).toContain(CALL_US_NOTE);
    expect(marina).toContain(CALL_US_NOTE);
    expect(marina).not.toContain(SITE.phoneE164);
  });
});

describe("the home page's AI pictures", () => {
  const NOTE = "Bu görseller yapay zekâ ile üretilmiştir.";

  test("show the items the live menu has, with the AI line", async () => {
    const html = await shellHtml({
      initialRoute: "home",
      menu: {
        hot: category("Sıcak İçecekler", ["Hot Chocolate"]),
        dessert: category("Tatlılar", ["Tiramisu"]),
      },
    });
    expect(html).toContain("bar-hot-chocolate");
    expect(html).toContain("bar-tiramisu");
    expect(html).not.toContain("bar-strawberry-matcha");
    expect(html).not.toContain("bar-mango");
    expect(html).toContain(NOTE);
  });

  test("the section goes when none of them is on the menu", async () => {
    const html = await shellHtml({
      initialRoute: "home",
      menu: { hot: category("Sıcak İçecekler", ["Salep"]) },
    });
    expect(html).not.toContain("Canın ne çekiyor?");
    expect(html).not.toContain(NOTE);
  });
});
