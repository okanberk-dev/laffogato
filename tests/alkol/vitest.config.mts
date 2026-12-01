// Alkollü ürün kuralı (src/lib/menu/alcohol-core.ts): `npm run test:alkol`.
// Saf modül doğrudan, yazım yolları (menü formu, mağaza sihirbazı, CSV, imzalı
// uçlar) veri katmanı taklit edilerek koşar; veritabanı, ağ ve tarayıcı yok.
// CI'da değil (tests/alkol/README.md).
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
