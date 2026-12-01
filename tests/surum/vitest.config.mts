// Sürüm numarası ve sürüm notu (SÜR1): `npm run test:surum`. Veritabanı ve
// ağ yok. CI'da da koşar (.github/workflows/ci.yml).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/parasut/vitest.config.mts).

const here = new URL(".", import.meta.url).pathname;
const root = new URL("../../", import.meta.url).pathname;

const config = {
  resolve: {
    alias: { "@": `${root}src/` },
  },
  test: {
    root,
    environment: "node",
    include: [`${here}*.test.ts`],
  },
};

export default config;
