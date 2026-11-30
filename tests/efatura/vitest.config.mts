// Kurumsal fatura ve e-Fatura (EF1, docs/EARSIV.md §10):
// `npm run test:efatura`. Veritabanı ve ağ yok: veritabanı bellekte,
// Paraşüt sahte istemciyle taklit edilir; canlı Paraşüt'e istek gitmez.
// CI'da da koşar (.github/workflows/ci.yml, tests/efatura/README.md).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/parasut/vitest.config.mts).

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
