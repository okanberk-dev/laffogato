import { readFileSync, readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

// Paket ve koruma kuralı, veritabanısız (30 Kas 2026; docs/DATABASE.md "Veri
// göçü bir kez koşar").
//
// 1. `npm run db:bundle` deterministiktir ve depodaki db/schema.sql ile
//    src/lib/db/schema-sql.ts güncel: aynı girdiden aynı bayt, her göç bir
//    kez, sırayla.
// 2. Veri değiştiren her üst düzey ifade (UPDATE, DELETE, INSERT, veri
//    yazan CTE ve DO bloğu, DROP TABLE) kendi dosyasının `_migrations`
//    korumasını taşır. İstisnalar aşağıda gerekçesiyle.

import * as bundler from "../../scripts/db-bundle.mjs";

const { buildBundle, buildModule, migrationNames, BUNDLE_PATH, MODULE_PATH } =
  bundler as {
    buildBundle: () => string;
    buildModule: () => string;
    migrationNames: () => string[];
    BUNDLE_PATH: string;
    MODULE_PATH: string;
  };

const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);

/**
 * Top-level statements of a migration, with the line each starts on.
 * Comments, quoted strings and dollar-quoted bodies are skipped whole, so a
 * `;` or an `update` inside a function body is not a statement here.
 */
function statements(sql: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let i = 0;
  let start = -1;
  const lineAt = (at: number) => sql.slice(0, at).split("\n").length;
  while (i < sql.length) {
    const c = sql[i];
    if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      i = sql.indexOf("*/", i + 2) + 2;
      continue;
    }
    if (start < 0 && !/\s/.test(c)) start = i;
    if (c === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    if (c === '"') {
      i = sql.indexOf('"', i + 1) + 1;
      continue;
    }
    if (c === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
      if (tag) {
        i = sql.indexOf(tag, i + tag.length) + tag.length;
        continue;
      }
    }
    if (c === ";") {
      if (start >= 0) {
        out.push({ text: sql.slice(start, i), line: lineAt(start) });
      }
      start = -1;
    }
    i++;
  }
  if (start >= 0 && sql.slice(start).trim()) {
    out.push({ text: sql.slice(start), line: lineAt(start) });
  }
  return out;
}

const DML = /\b(update|insert\s+into|delete\s+from|merge\s+into|truncate)\b/i;

/** Whether a top-level statement changes rows (or drops a table with them). */
function writesData(text: string): boolean {
  const head = text.trimStart().toLowerCase();
  if (/^(update|delete|insert|merge|truncate)\b/.test(head)) return true;
  if (/^with\b/.test(head)) return DML.test(text);
  if (/^do\b/.test(head)) return DML.test(text);
  if (/^drop\s+table\b/.test(head)) return true;
  // A top-level select that calls a function may write through it.
  if (/^select\b/.test(head)) return /\bpublic\.\w+\s*\(/.test(text);
  return false;
}

/**
 * Data statements a replay of the bundle may run again, and why that leaves
 * live data as it is. Keyed "file:first words".
 */
const UNGUARDED_ON_PURPOSE: Record<string, string> = {
  // A replay creates these three empty again (20260602120000, "create table
  // if not exists") and the drop is what keeps them gone. Nothing writes
  // them; guarding the drop would leave empty tables behind on each replay.
  "20260826120000_drop_franchise_tables.sql:drop table if exists public.franchise_process cascade":
    "re-created empty by 20260602120000 in the same replay",
  "20260826120000_drop_franchise_tables.sql:drop table if exists public.franchise_packages cascade":
    "re-created empty by 20260602120000 in the same replay",
  "20260826180000_drop_reels_table.sql:drop table if exists public.reels cascade":
    "re-created empty by 20260602120000 in the same replay",
  // A single row, written only when missing (`on conflict do nothing`); the
  // IYS functions write the same row the same way.
  '20261022180000_iys_consent_sync.sql:insert into public.iys_state (id, "launchedAt")':
    "singleton seed, never changes an existing row",
};

function keyOf(file: string, text: string): string {
  const firstLine = text.trimStart().split("\n")[0].trim();
  return `${file}:${firstLine}`;
}

describe("db:bundle", () => {
  it("is deterministic and the checked-in files are current", () => {
    const bundle = buildBundle();
    expect(buildBundle()).toBe(bundle);
    const mod = buildModule();
    expect(buildModule()).toBe(mod);
    expect(readFileSync(BUNDLE_PATH, "utf8")).toBe(bundle);
    expect(readFileSync(MODULE_PATH, "utf8")).toBe(mod);
  });

  it("carries every migration once, in filename order", async () => {
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    expect(migrationNames()).toEqual(files);

    const { MIGRATIONS, MIGRATION_NAMES } = await import("@/lib/db/schema-sql");
    expect(MIGRATION_NAMES).toEqual(files);
    expect(MIGRATIONS.map((m) => m.name)).toEqual(files);
    for (const m of MIGRATIONS) {
      expect(m.sql).toBe(readFileSync(new URL(m.name, MIGRATIONS_DIR), "utf8"));
    }

    // The bundle records each file right after its body, in the same order.
    const bundle = buildBundle();
    const recorded = [
      ...bundle.matchAll(
        /^insert into public\._migrations \(name\) values \('([^']+)'\)$/gm,
      ),
    ].map((m) => m[1]);
    expect(recorded.filter((name, i) => recorded.indexOf(name) === i)).toEqual(
      files,
    );
  });
});

describe("veri göçü bir kez koşar", () => {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  it("every data statement is guarded on its own file's _migrations row", () => {
    const unguarded: string[] = [];
    const exempt = new Set<string>();
    for (const file of files) {
      const sql = readFileSync(new URL(file, MIGRATIONS_DIR), "utf8");
      for (const { text, line } of statements(sql)) {
        if (!writesData(text)) continue;
        const guarded =
          /public\._migrations/.test(text) && text.includes(`'${file}'`);
        if (guarded) continue;
        const key = keyOf(file, text);
        if (key in UNGUARDED_ON_PURPOSE) {
          exempt.add(key);
          continue;
        }
        unguarded.push(`${file}:${line}: ${key.slice(file.length + 1)}`);
      }
    }
    expect(unguarded).toEqual([]);
    // Every exemption still names a real statement.
    expect([...exempt].sort()).toEqual(
      Object.keys(UNGUARDED_ON_PURPOSE).sort(),
    );
  });

  it("the guard names the file it sits in, never another one", () => {
    const wrong: string[] = [];
    for (const file of files) {
      const sql = readFileSync(new URL(file, MIGRATIONS_DIR), "utf8");
      for (const { text, line } of statements(sql)) {
        if (!writesData(text)) continue;
        for (const m of text.matchAll(/'(\d{14}_[a-z0-9_]+\.sql)'/g)) {
          if (m[1] !== file) wrong.push(`${file}:${line} names ${m[1]}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it("the 22 Sep name migrations are guarded statement by statement", () => {
    for (const [file, count] of [
      ["20260922120000_turkish_catalogue_names.sql", 22],
      ["20260922130000_turkish_menu_names_pass2.sql", 31],
    ] as const) {
      const sql = readFileSync(new URL(file, MIGRATIONS_DIR), "utf8");
      const updates = statements(sql).filter((s) =>
        /^update\b/i.test(s.text.trimStart()),
      );
      expect(updates).toHaveLength(count);
      for (const s of updates) {
        expect(s.text).toContain(`public._migrations`);
        expect(s.text).toContain(`'${file}'`);
      }
    }
  });
});
