// Tuzla'nın zamanlı fiyatı (docs/PANEL-MENU.md "Şube fiyatı"):
// `npm run test:sube-zamanli-fiyat`. Veritabanı ve ağ yok: saf çekirdek
// doğrudan, imzalı uç ve okuyucular veri katmanı bellekte taklit edilerek
// koşar. CI'da koşar (.github/workflows/ci.yml).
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
