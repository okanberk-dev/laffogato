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

/** Index just past the `)` that closes the `(` at `open`, skipping quotes and comments. */
function closeParen(sql: string, open: number): number {
  let depth = 0;
  let i = open;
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
    if (c === "'") {
      i++;
      while (i < sql.length && !(sql[i] === "'" && sql[i + 1] !== "'")) {
        i += sql[i] === "'" ? 2 : 1;
      }
      i++;
      continue;
    }
    if (c === '"') {
      i = sql.indexOf('"', i + 1) + 1;
      continue;
    }
    if (c === "(") depth++;
    if (c === ")" && --depth === 0) return i + 1;
    i++;
  }
  return -1;
}

/**
 * A `with` statement split into its CTEs and the final statement, or null
 * when it does not read as one.
 */
function withParts(
  text: string,
): { ctes: { name: string; body: string }[]; main: string } | null {
  let rest = text.trimStart().replace(/^with\s+(recursive\s+)?/i, "");
  const ctes: { name: string; body: string }[] = [];
  for (;;) {
    const head =
      /^("[^"]+"|\w+)\s*(\([^)]*\)\s*)?as\s+((not\s+)?materialized\s+)?\(/i.exec(
        rest,
      );
    if (!head) return null;
    const open = head[0].length - 1;
    const end = closeParen(rest, open);
    if (end < 0) return null;
    ctes.push({
      name: head[1].replace(/"/g, "").toLowerCase(),
      body: rest.slice(open + 1, end - 1),
    });
    rest = rest.slice(end).trimStart();
    if (!rest.startsWith(",")) break;
    rest = rest.slice(1).trimStart();
  }
  return { ctes, main: rest };
}

const STARTS_DML = /^(update|insert|delete|merge|truncate)\b/i;

/**
 * Whether a statement is guarded on `file`'s own `_migrations` row where it
 * matters. A plain statement carries the guard anywhere in it. In a `with`
 * statement each data-writing CTE runs whatever the final statement matches,
 * so every writing part (each CTE and the final statement) must carry the
 * guard itself or read a CTE that does (20261122090000: `codes`,
 * `sold_out`); a guard in the last `where` alone leaves the CTE writes
 * running on a replay.
 */
function guardedFor(file: string, text: string): boolean {
  const carries = (part: string) =>
    /public\._migrations/.test(part) && part.includes(`'${file}'`);
  if (!/^with\b/i.test(text.trimStart())) return carries(text);
  const parts = withParts(text);
  if (!parts) return false;
  const guardedSets = new Set<string>();
  const reads = (part: string) =>
    [...guardedSets].some((name) =>
      new RegExp(`\\b${name}\\b`, "i").test(part),
    );
  let writes = 0;
  for (const { name, body } of parts.ctes) {
    const ok = carries(body) || reads(body);
    if (ok) guardedSets.add(name);
    if (STARTS_DML.test(body.trimStart())) {
      writes++;
      if (!ok) return false;
    }
  }
  if (STARTS_DML.test(parts.main.trimStart())) {
    writes++;
    if (!carries(parts.main) && !reads(parts.main)) return false;
  }
  // A `with` whose only write sits deeper (a function call, a nested `with`)
  // falls back to the plain rule.
  return writes > 0 || carries(text);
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
        if (guardedFor(file, text)) continue;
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

  describe("a data-writing CTE needs the guard where it writes", () => {
    const file = "20991231000000_example.sql";
    const guard = `not exists (select 1 from public._migrations where name = '${file}')`;

    it("a guard in the last where alone leaves the CTE write unguarded", () => {
      const sql = `with moved as (
        update public.cafe_tables set branch = 'marina'
         where branch = 'tuzla' returning id
      )
      update public.orders set branch = 'marina'
       where id in (select id from moved) and ${guard}`;
      expect(guardedFor(file, sql)).toBe(false);
    });

    it("a guarded set every write reads is enough (20261122090000)", () => {
      const sql = `with codes as (
        select code from public.cafe_tables where branch = 'tuzla' and ${guard}
      ),
      moved as (
        update public.cafe_tables set branch = 'marina'
         where code in (select code from codes) returning code
      )
      update public.table_calls set branch = 'marina'
       where "tableCode" in (select code from codes)`;
      expect(guardedFor(file, sql)).toBe(true);
    });

    it("a guard in a set the write does not read does not count", () => {
      const sql = `with gate as (select 1 where ${guard}),
      moved as (update public.cafe_tables set branch = 'marina' returning code)
      select count(*) from moved, gate`;
      expect(guardedFor(file, sql)).toBe(false);
    });

    it("a guarded write the last statement reads passes (20261017200000)", () => {
      const sql = `with fixed as (
        update public.products set stock = 0 where ${guard} returning id
      )
      insert into public.stock_moves (id) select id from fixed`;
      expect(guardedFor(file, sql)).toBe(true);
    });

    it("a plain statement still takes the guard anywhere in it", () => {
      expect(
        guardedFor(
          file,
          `update public.menu_items set name = 'x' where ${guard}`,
        ),
      ).toBe(true);
      expect(guardedFor(file, `update public.menu_items set name = 'x'`)).toBe(
        false,
      );
    });
  });
});

describe("sıra dışı göç", () => {
  it("names the pending files older than the newest recorded one", async () => {
    const { outOfOrderMigrations } = await import("@/lib/db/bootstrap");
    // 20261023090000 reached main after 20261023100000 had shipped.
    expect(
      outOfOrderMigrations(
        ["20261022180000_a.sql", "20261023100000_b.sql"],
        ["20261023090000_c.sql", "20261024000000_d.sql"],
      ),
    ).toEqual(["20261023090000_c.sql"]);
    expect(outOfOrderMigrations([], ["20261023090000_c.sql"])).toEqual([]);
    expect(
      outOfOrderMigrations(["20261023100000_b.sql"], ["20261024000000_d.sql"]),
    ).toEqual([]);
  });
});
