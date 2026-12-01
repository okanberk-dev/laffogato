// Hesap silmede Supabase kimliği testleri (LM-S5, 2 Ara 2026):
// `npm run test:hesap-silme`. Veritabanı ve ağ yok: `@/lib/db` bellekte bir
// tabloyla, Supabase silme çağrısı bir taklitle değiştirilir. CI'da değil
// (tests/hesap-silme/README.md).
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
