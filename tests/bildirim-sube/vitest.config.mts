// Yeni sipariş e-postasının şubeye göre alıcıları (2 Aralık 2026):
// `npm run test:bildirim-sube`. Veritabanı ve ağ yok: çekirdek saf, gönderici
// için `@/lib/admin/*` ve `./send` taklit edilir. CI'da değil
// (tests/bildirim-sube/README.md).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/oturum/vitest.config.mts).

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
