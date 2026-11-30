// Paraşüt anahtarı Asil yönetim panelinden (PT1, docs/EARSIV.md §1):
// `npm run test:parasut`. Veritabanı ve ağ yok: panel ve Paraşüt sahte
// fetch ile taklit edilir. CI'da da koşar (.github/workflows/ci.yml).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/saved-cards/vitest.config.mts).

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
