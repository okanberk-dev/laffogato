// Yandex Haritalar'ın menü beslemesi (30 Ara 2026, docs/YANDEX-MENU.md):
// `npm run test:yandex`. Veritabanı ve ağ yok: saf çekirdek doğrudan,
// uç, menü bellekte taklit edilerek koşar. CI'da koşar.
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/bootstrap/vitest.config.mts).

const here = new URL(".", import.meta.url).pathname;
const root = new URL("../../", import.meta.url).pathname;

const config = {
  resolve: {
    alias: {
      "@": `${root}src/`,
      "server-only": `${here}server-only.ts`,
    },
  },
  test: {
    root,
    environment: "node",
    include: [`${here}*.test.ts`],
  },
};

export default config;
