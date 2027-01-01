// Arama ve yanıt motorları (1 Oca 2027): llms metinleri, rehber akışı,
// kategori soruları ve kalemden rehbere bağlantılar. `npm run test:seo`.
// Veritabanı ve ağ yok; CI'da koşar.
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
