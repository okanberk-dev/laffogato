// Bootstrap'ın "dünün gece yarısını aşan kapanışı" alanı (docs/API-MOBILE.md
// §10): `npm run test:bootstrap`. Veritabanı ve ağ yok. CI'da değil
// (tests/bootstrap/README.md).
//
// A plain object, not defineConfig: this file is loaded as ESM from a folder
// with no package.json of its own (as tests/imha/vitest.config.mts).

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
