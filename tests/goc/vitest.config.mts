// Göçlerin yeniden koşusu testleri (docs/DATABASE.md "Veri göçü bir kez
// koşar"): `npm run test:goc`. Paket ve koruma kuralı veritabanısız koşar;
// yeniden koşu ve bootstrap testleri TEST_DATABASE_URL'in yerel sunucusunda
// kendi geçici veritabanlarını açar. CI'da değil (tests/goc/README.md).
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
    // Each database test builds a fresh schema from every migration.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
};

export default config;
