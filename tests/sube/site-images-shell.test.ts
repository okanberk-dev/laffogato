import { createElement, type ComponentType } from "react";
import { renderToReadableStream } from "react-dom/server.edge";
import { expect, test, vi } from "vitest";

/**
 * Görseller (/admin/gorseller) saves a photograph and `loadAppProps` hands
 * the map to the shell; the shell has to pass it on. It did not until 0.9.3:
 * every page fell back to its bundled photograph and nothing failed, so this
 * renders the real shell and looks for the upload.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/ziyaret",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/dynamic", async () => {
  const { lazy } = await import("react");
  return {
    default: (load: () => Promise<ComponentType>) =>
      lazy(async () => ({ default: await load() })),
  };
});

async function shellHtml(
  route: "visit" | "story" | "menu",
  key: string,
): Promise<string> {
  const { LaffogatoApp } = await import("@/components/laffogato/app");
  const stream = await renderToReadableStream(
    createElement(LaffogatoApp, {
      initialRoute: route,
      images: { [key]: { src: `/gorsel/site/${key}?v=test`, alt: "Yüklenen" } },
    }),
  );
  await stream.allReady;
  return new Response(stream).text();
}

test.each([
  ["visit", "visit.marina"],
  ["visit", "hero.visit"],
  ["story", "story.kosk"],
  ["menu", "hero.menu"],
] as const)("the %s page draws the panel's %s", async (route, key) => {
  expect(await shellHtml(route, key)).toContain(`/gorsel/site/${key}`);
});

test("the Marina card stays empty with no upload", async () => {
  const html = await shellHtml("visit", "visit.tuzla");
  const card = html.slice(html.indexOf('id="marina"')).split("</li>")[0];
  expect(card).toContain("media-empty");
  expect(card).not.toContain("<img");
});
