// Barista paneli (19 Ara 2026): /barista'nın kuralları, damga action'ı ve
// girişten sonra baristanın panele gitmesi. `npm run test:barista`.
// Veritabanı ve ağ yok (modüller taklit edilir); CI'da koşar.
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/sube-suzgec/vitest.config.mts).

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
