// Ürün adının dili (src/components/laffogato/name-lang.ts): `npm run
// test:ad-dili`. Saf modül; veritabanı, ağ ve tarayıcı yok. CI'da değil
// (tests/ad-dili/README.md).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/saved-cards/vitest.config.mts).

const here = new URL(".", import.meta.url).pathname;
const root = new URL("../../", import.meta.url).pathname;

const config = {
  resolve: {
    alias: {
      "@": `${root}src/`,
    },
  },
  test: {
    root,
    environment: "node",
    include: [`${here}*.test.ts`],
  },
};

export default config;
