// Panel çıkışının sunucu tarafı oturum iptali testleri (SHE-27, 2 Ara 2026):
// `npm run test:oturum`. Veritabanı ve ağ yok: `@/lib/db` bellekte bir
// tabloyla, `next/headers` bir çerez kavanozuyla taklit edilir. CI'da değil
// (tests/oturum/README.md).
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
