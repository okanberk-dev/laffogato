import "server-only";

import type { Pool, PoolClient } from "pg";

import { MIGRATIONS, MIGRATION_NAMES, type Migration } from "./schema-sql";

/**
 * Creates the schema when the app finds an empty database.
 *
 * Setting DATABASE_URL before applying the migrations is an easy mistake with a
 * harsh result: the app connects fine, every query fails with `relation ... does
 * not exist`, and because a missing table is a genuine error rather than an
 * outage - it must not be masked, see `health.ts` - the site returns HTTP 500.
 * That is exactly how production broke the first time this variable was set.
 *
 * So the app bootstraps itself instead. It runs the migration files
 * `_migrations` has not recorded - every file on an empty database - in
 * order, and records each one, exactly as `npm run db:migrate` does; so a
 * later CLI migration run is a no-op rather than a conflict.
 *
 * Only the missing files, never the whole bundle again (30 Nov 2026). Until
 * then any unrecorded file made the app run all of db/schema.sql, and every
 * old data step ran again on each deploy that brought a migration: on 30 Nov
 * site #311's deploy put the Turkish names of 20260922120000/130000 back on
 * 24 menu items the owner had renamed in the panel that night, and each such
 * deploy since 22 Nov dropped and re-created `franchise_applications`. The
 * data steps also carry their own `_migrations` guard (docs/DATABASE.md
 * "Veri göçü bir kez koşar"), so a hand apply of db/schema.sql stays safe.
 */

/** Arbitrary but fixed key, so every instance contends on the same lock. */
const LOCK_KEY = 0x1af09a70;

function hasSqlState(err: unknown, state: string): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === state
  );
}

/** SQLSTATE 42P01 - undefined_table. */
export function isMissingRelation(err: unknown): boolean {
  return hasSqlState(err, "42P01");
}

/** SQLSTATE 42703 - undefined_column. */
export function isMissingColumn(err: unknown): boolean {
  return hasSqlState(err, "42703");
}

/**
 * A query that failed because the database is behind the migrations - either a
 * table or a column this build expects does not exist yet.
 */
export function isSchemaGap(err: unknown): boolean {
  return isMissingRelation(err) || isMissingColumn(err);
}

/**
 * Whether the database has recorded every migration this build ships.
 *
 * An empty database has no `_migrations` table at all, which reads as "not up
 * to date" rather than an error. It is asked without an error, too: the
 * re-check runs inside `applySchema`'s transaction, where a failed statement
 * aborts it, and the bundle that followed was refused (25P02). An empty
 * database never bootstrapped (seen on a fresh local database, 23 Eki 2026).
 */
async function isUpToDate(client: PoolClient): Promise<boolean> {
  const table = await client.query(
    "select to_regclass('public._migrations') is not null as present",
  );
  if (!(table.rows[0] as { present?: boolean } | undefined)?.present) {
    return false;
  }
  try {
    const res = await client.query(
      "select name from public._migrations where name = any($1::text[])",
      [MIGRATION_NAMES],
    );
    return (res.rowCount ?? 0) === MIGRATION_NAMES.length;
  } catch (err) {
    if (isMissingRelation(err)) return false;
    throw err;
  }
}

let freshness: Promise<void> | null = null;
/** When the last check failed; 0 while none has. */
let freshnessFailedAt = 0;
/**
 * How long a failed check is remembered before the next query tries again.
 * It used to be remembered for the life of the instance: one connection blip
 * at cold start, and a migration shipped with that deploy was never applied
 * by it. Not zero either - during an outage every query would otherwise pay
 * for a second failing connection attempt.
 */
const FRESHNESS_RETRY_MS = 30_000;

/**
 * Applies any migration the database has not recorded yet, once per instance.
 *
 * The on-error path below only fires when a query actually names something
 * missing, and plenty of migrations are invisible to it - a `select *` never
 * mentions a new column, and a data migration touches no schema at all. Without
 * this check a deploy would keep serving the old data until someone remembered
 * to run `npm run db:migrate` by hand.
 *
 * Failures here are swallowed deliberately: this runs ahead of every query, and
 * an unreachable database has to reach the caller as an ordinary query failure
 * so the degraded-mode fallback can classify it. A genuine gap that slips past
 * is still caught by the retry in `createExecutor`.
 */
export function ensureSchemaFresh(pool: Pool): Promise<void> {
  const retry =
    freshnessFailedAt > 0 &&
    Date.now() - freshnessFailedAt >= FRESHNESS_RETRY_MS;
  if (!freshness || retry) {
    freshnessFailedAt = 0;
    freshness = checkFreshness(pool).catch((err: unknown) => {
      freshnessFailedAt = Date.now();
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[db-bootstrap] şema tazelik kontrolü atlandı: ${message}`);
    });
  }
  return freshness;
}

async function checkFreshness(pool: Pool): Promise<void> {
  const client = await pool.connect();
  let fresh: boolean;
  try {
    fresh = await isUpToDate(client);
  } finally {
    client.release();
  }
  if (!fresh) await ensureSchema(pool);
}

/**
 * Whether the database has recorded every migration this build ships.
 *
 * `ensureSchemaFresh` deliberately SWALLOWS its failures - it runs ahead of
 * every query, and an unreachable database has to reach the caller as an
 * ordinary query failure so the degraded-mode fallback can classify it. The
 * cost of that is silence: a schema apply that fails for a reason of its own
 * (a permission, a lock timeout) leaves nothing but a `console.warn` on an
 * instance nobody is watching.
 *
 * This is the same question asked out loud, for `/api/health` to answer with.
 */
export async function schemaIsFresh(pool: Pool): Promise<boolean> {
  const client = await pool.connect();
  try {
    return await isUpToDate(client);
  } finally {
    client.release();
  }
}

/**
 * The pending files whose name sorts before a file already recorded: they
 * run after newer ones, so live ends up in a different order than an empty
 * database, CI or a hand apply of db/schema.sql (filename order). Seen
 * before: 20261023090000 reached main after 20261023100000. If two such
 * files redefine the same function, live keeps the older file's body.
 * db:migrate does the same; the old whole-bundle replay put live back in
 * filename order. Names only, for the warning; the files still run.
 */
export function outOfOrderMigrations(
  recorded: Iterable<string>,
  pending: readonly string[],
): string[] {
  let newest = "";
  for (const name of recorded) if (name > newest) newest = name;
  return pending.filter((name) => name < newest);
}

/**
 * Runs, in order, every migration `_migrations` has not recorded, and records
 * each one after its body (`on conflict`: a file may record itself, as
 * 20261124150000 does). Returns the names it ran. A file older than one
 * already recorded still runs, last, with a warning (`outOfOrderMigrations`;
 * docs/DATABASE.md "Veri göçü bir kez koşar").
 *
 * The caller owns the transaction and the lock: this issues no `begin` or
 * `commit`, so a failing file leaves nothing behind once the caller rolls
 * back. Each file goes in a single simple-protocol query, as in db:migrate,
 * which keeps PL/pgSQL bodies intact without any statement splitting.
 */
export async function applyMissingMigrations(
  client: PoolClient,
  migrations: readonly Migration[],
): Promise<string[]> {
  await client.query(
    `create table if not exists public._migrations (
       name       text primary key,
       applied_at timestamptz not null default now()
     )`,
  );
  const recorded = await client.query("select name from public._migrations");
  const applied = new Set(
    recorded.rows.map((row) => (row as { name: string }).name),
  );
  const late = outOfOrderMigrations(
    applied,
    migrations.filter((m) => !applied.has(m.name)).map((m) => m.name),
  );
  if (late.length > 0) {
    console.warn(
      `[db-bootstrap] sıra dışı göç: ${late.join(", ")} kayıtlı daha yeni bir göçten sonra koşuyor (canlıdaki sıra dosya adı sırasından ayrılır)`,
    );
  }
  const ran: string[] = [];
  for (const migration of migrations) {
    if (applied.has(migration.name)) continue;
    await client.query(migration.sql);
    await client.query(
      "insert into public._migrations (name) values ($1) on conflict (name) do nothing",
      [migration.name],
    );
    ran.push(migration.name);
  }
  return ran;
}

let inFlight: Promise<void> | null = null;

export function ensureSchema(pool: Pool): Promise<void> {
  // Dedupes concurrent callers only - the memo is dropped once settled, on
  // success as well as failure. A cached rejection would replay forever, and a
  // cached success would declare the schema final for the life of the instance,
  // leaving a later gap unhealable.
  if (!inFlight) {
    inFlight = applySchema(pool).finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

async function applySchema(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    // Everything runs inside ONE transaction, and the lock is the
    // transaction-scoped `pg_advisory_xact_lock` rather than the session-scoped
    // `pg_advisory_lock`.
    //
    // This is not a style preference. Under a transaction-pooling proxy -
    // Supabase's pooler on :6543, PgBouncer in transaction mode, any pooled
    // endpoint - a checked-out client is bound to a server backend only for the
    // duration of a transaction. A session lock taken by one statement can
    // therefore be held on a backend that the NEXT statement does not reach:
    // the mutual exclusion silently stops existing, which is the worst possible
    // failure for the one code path whose entire job is to stop two instances
    // running CREATE TABLE at the same time. A transaction lock is pinned to
    // the transaction, so it is correct on a direct connection and behind any
    // pooler, and it is released by COMMIT/ROLLBACK rather than by a best-effort
    // unlock that may address the wrong backend.
    //
    // Wrapping the files also makes the apply atomic: a crash halfway through
    // leaves no half-built schema. Verified transaction-safe - no migration has
    // CREATE INDEX CONCURRENTLY / VACUUM, and every `begin` in them is a
    // PL/pgSQL body, not transaction control.
    await client.query("begin");
    try {
      await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);

      // Re-check under the lock - another instance may have just finished.
      if (await isUpToDate(client)) {
        await client.query("commit");
        return;
      }

      console.warn(
        "[db-bootstrap] şema güncel değil — eksik göçler uygulanıyor",
      );
      const ran = await applyMissingMigrations(client, MIGRATIONS);
      await client.query("commit");
      console.warn(
        `[db-bootstrap] ${ran.length} göç uygulandı: ${ran.join(", ")}`,
      );
    } catch (err) {
      await client.query("rollback").catch(() => {
        // Already aborted or the connection is gone; the transaction - and
        // with it the lock - is finished either way.
      });
      throw err;
    }
  } finally {
    client.release();
  }
}
