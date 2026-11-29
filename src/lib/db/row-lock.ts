import "server-only";

import { Client } from "pg";

import { databaseUrlFrom } from "./database-url.mjs";
import { connectRefusal, poolConfig } from "./index";
import { compile, type Row } from "./sql";

/**
 * One row, held with `SELECT … FOR UPDATE` for as long as `fn` runs.
 *
 * The rest of the data layer sends one statement at a time and leaves every
 * multi-step write to a SQL function (index.ts). This is the one place that
 * needs a lock held across something Postgres cannot do itself: a request
 * to another server whose answer has to be written to the same row before
 * anyone else reads it (the Paraşüt refresh token is single-use; two
 * refreshes at once would spend the same one, src/lib/invoice/oauth.ts).
 *
 * - On a connection of its own, opened here and closed here, never the
 *   pool's: the pool has one connection per instance (index.ts), and a
 *   transaction waiting on another server would hold up every other query
 *   of that instance for as long as it waits.
 * - Whoever asks second waits for the first to commit, then reads the row
 *   as the first left it. A plain write to the row from anywhere else waits
 *   the same way. Other rows of the table are not touched.
 * - `fn` reads and writes the row only through what it is handed. A query
 *   through `getDb()` on the same row from inside `fn` would wait for this
 *   very lock, forever.
 * - `fn` returning commits; `fn` throwing rolls back and the error goes on.
 *   To keep a write and still fail, return a value that says so and throw
 *   after (the caller's "outcome").
 * - Bounded: waiting for the lock gives up after `lockTimeoutMs`, and a
 *   transaction left open by a process that died is ended by Postgres after
 *   `idleTimeoutMs` (set it above the longest wait inside `fn`).
 *
 * The table's schema is whatever the caller's earlier `getDb()` read left
 * it (index.ts applies pending migrations there); this never runs first.
 * Identifiers go through the same compiler as every other query (sql.ts).
 */
export interface LockedRow {
  /** The row as it is now, under the lock; null when there is none. */
  row: Row | null;
  /** Writes columns of the locked row, in the same transaction. */
  update(patch: Row): Promise<void>;
}

export interface RowLockOptions {
  lockTimeoutMs?: number;
  idleTimeoutMs?: number;
}

function wholeMs(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : fallback;
}

export async function withLockedRow<T>(
  table: string,
  key: { column: string; value: string },
  fn: (locked: LockedRow) => Promise<T>,
  { lockTimeoutMs = 20_000, idleTimeoutMs = 30_000 }: RowLockOptions = {},
): Promise<T> {
  const filters = [{ op: "eq" as const, column: key.column, value: key.value }];
  // Compiled before anything is opened: a bad identifier fails here.
  const select = compile({
    kind: "select",
    table,
    columns: "*",
    filters,
    orders: [],
    limit: null,
    count: null,
    head: false,
  });
  const client = new Client(poolConfig(databaseUrlFrom(process.env)));
  // A socket dropped while idle is reported on the next query, not here.
  client.on("error", () => undefined);
  try {
    await client.connect();
  } catch (err) {
    await client.end().catch(() => undefined);
    throw connectRefusal(err);
  }
  try {
    await client.query("BEGIN");
    // Each in a savepoint: a server that refuses a setting leaves the
    // transaction usable, only without that bound.
    for (const setting of [
      `SET LOCAL lock_timeout = ${wholeMs(lockTimeoutMs, 20_000)}`,
      `SET LOCAL idle_in_transaction_session_timeout = ${wholeMs(idleTimeoutMs, 30_000)}`,
    ]) {
      await client.query("SAVEPOINT row_lock_setting");
      try {
        await client.query(setting);
        await client.query("RELEASE SAVEPOINT row_lock_setting");
      } catch {
        await client.query("ROLLBACK TO SAVEPOINT row_lock_setting");
      }
    }
    const found = await client.query(
      `${select.text} FOR UPDATE`,
      select.params as unknown[],
    );
    const out = await fn({
      row: (found.rows[0] as Row | undefined) ?? null,
      update: async (patch) => {
        const update = compile({
          kind: "update",
          table,
          patch,
          filters,
          returning: null,
        });
        await client.query(update.text, update.params as unknown[]);
      },
    });
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    await client.end().catch(() => undefined);
  }
}
