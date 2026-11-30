#!/usr/bin/env node
/**
 * Regenerates db/schema.sql - every migration concatenated in order, ready to
 * paste into a SQL console in one go.
 *
 * `npm run db:migrate` is the normal path. This exists for the case where the
 * machine running the migration cannot reach the database (a locked-down
 * network, a managed console being the only access), so the schema can still be
 * applied by hand.
 *
 * The bundle also records each file in `_migrations`, so a later `db:migrate`
 * against the same database correctly skips everything already applied.
 *
 * It also writes src/lib/db/schema-sql.ts: the same files, one entry each,
 * for the app's own apply (src/lib/db/bootstrap.ts), which runs only the
 * ones `_migrations` has not recorded.
 *
 * Usage:  npm run db:bundle
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = join(ROOT, "db", "migrations");
export const BUNDLE_PATH = join(ROOT, "db", "schema.sql");
export const MODULE_PATH = join(ROOT, "src", "lib", "db", "schema-sql.ts");

export function migrationNames() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

export function buildBundle() {
  const files = migrationNames();

  const parts = [
    "-- GENERATED FILE — do not edit by hand.",
    "-- Regenerate with: npm run db:bundle",
    "--",
    "-- Every migration in db/migrations, concatenated in order. Apply this in a",
    "-- SQL console when the machine running `npm run db:migrate` cannot reach the",
    "-- database. Running it twice is safe: every data step is guarded on its",
    "-- own file's _migrations row, so a replay changes no data (docs/DATABASE.md",
    "-- \"Veri göçü bir kez koşar\"). `db:migrate` will skip anything recorded here.",
    "",
    "create table if not exists public._migrations (",
    "  name       text primary key,",
    "  applied_at timestamptz not null default now()",
    ");",
    "",
  ];

  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").trimEnd();
    parts.push(
      `-- ─────────────────────────────────────────────────────────────────────`,
      `-- ${file}`,
      `-- ─────────────────────────────────────────────────────────────────────`,
      sql,
      "",
      `insert into public._migrations (name) values ('${file}')`,
      "  on conflict (name) do nothing;",
      "",
    );
  }

  return parts.join("\n");
}

/** Every migration file, in order, with its SQL as db:migrate reads it. */
export function migrationFiles() {
  return migrationNames().map((name) => ({
    name,
    sql: readFileSync(join(MIGRATIONS_DIR, name), "utf8"),
  }));
}

/**
 * The migrations as a TypeScript module, so the running app can apply its own
 * schema. A serverless bundle has no reliable access to files outside the
 * compiled output, so the SQL has to ship as source.
 *
 * One entry per file, not the concatenated bundle (30 Nov 2026): the app runs
 * only the files `_migrations` has not recorded, as db:migrate does. Running
 * the whole bundle whenever one file was new replayed every old data step on
 * each such deploy, and put back values the operator had since changed in
 * the panel (src/lib/db/bootstrap.ts).
 */
export function buildModule() {
  return [
    "// GENERATED FILE — do not edit by hand.",
    "// Regenerate with: npm run db:bundle",
    "//",
    "// Every migration in db/migrations, in order, with its SQL. Used by",
    "// src/lib/db/bootstrap.ts, which runs the ones public._migrations has not",
    "// recorded (all of them on an empty database).",
    "",
    "export type Migration = { readonly name: string; readonly sql: string };",
    "",
    `export const MIGRATIONS: readonly Migration[] = ${JSON.stringify(migrationFiles(), null, 2)};`,
    "",
    "// Every migration name, in order. bootstrap.ts compares this against",
    "// public._migrations to tell whether the database is up to date.",
    "",
    `export const MIGRATION_NAMES = ${JSON.stringify(migrationNames(), null, 2)};`,
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const bundle = buildBundle();
  writeFileSync(BUNDLE_PATH, bundle, "utf8");
  writeFileSync(MODULE_PATH, buildModule(), "utf8");
  console.log(
    `db/schema.sql (${bundle.split("\n").length} satır) + src/lib/db/schema-sql.ts yazıldı.`,
  );
}
