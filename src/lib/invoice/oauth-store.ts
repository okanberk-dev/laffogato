import "server-only";

import { getDb, TABLES, type DbError } from "@/lib/db";
import { raiseDbError } from "@/lib/db/health";
import { withLockedRow } from "@/lib/db/row-lock";

/**
 * The Paraşüt connections' tables (20261129132500_parasut_oauth_connections.sql):
 * one row per branch, and the connections being made. Nothing here opens a
 * sealed value: the rows are handed on as stored (oauth.ts opens them).
 */

/** A branch's row in parasut_connections. */
export interface ConnectionRow {
  branch: string;
  clientId: string;
  /** Sealed (oauth-box.ts, "client-secret"); '' for none. */
  clientSecret: string;
  companyId: string;
  /** Sealed (oauth-box.ts, "session"); '' when not connected. */
  session: string;
  connectedAt: string;
  connectedBy: string;
  refreshedAt: string;
  /** Why the session was dropped, or the last refresh failed. Never a token. */
  lastError: string;
  lastErrorAt: string;
  updatedAt: string;
  updatedBy: string;
}

export type ConnectionPatch = Partial<Omit<ConnectionRow, "branch">>;

/** A connection being made, in parasut_connect_requests. */
export interface ConnectRequestRow {
  /** SHA-256 of the `state` (hex): the state itself is not stored in the clear. */
  stateHash: string;
  branch: string;
  /** Sealed (oauth-box.ts, "connect-request", bound to `stateHash`). */
  sealed: string;
  createdAt: string;
  expiresAt: string;
}

/** What the connection needs from the database (faked in tests). */
export interface OAuthStore {
  connections(): Promise<ConnectionRow[]>;
  connection(branch: string): Promise<ConnectionRow | null>;
  /** Writes the branch's row, creating it when there is none. */
  saveConnection(branch: string, patch: ConnectionPatch): Promise<void>;
  /** Writes the branch's row only when it exists (never creates one). */
  patchConnection(branch: string, patch: ConnectionPatch): Promise<void>;
  deleteConnection(branch: string): Promise<void>;
  /**
   * Runs `fn` holding the branch's row (SELECT … FOR UPDATE): whoever asks
   * second waits, then reads the row as the first left it. Another branch's
   * row is another lock. `fn` returning commits what `update` wrote; `fn`
   * throwing takes it back. `fn` must not write the row any other way.
   */
  withLockedConnection<T>(
    branch: string,
    fn: (
      row: ConnectionRow | null,
      update: (patch: ConnectionPatch) => Promise<void>,
    ) => Promise<T>,
  ): Promise<T>;
  putRequest(row: ConnectRequestRow): Promise<void>;
  /** Reads and deletes in one statement: a request is used once. */
  takeRequest(stateHash: string): Promise<ConnectRequestRow | null>;
  dropRequests(branch: string): Promise<void>;
  dropExpiredRequests(nowIso: string): Promise<void>;
}

type Res<T> = { data: T | null; error: DbError | null; status: number };

function rowsOf<T>(res: Res<T[]>, ctx: string): T[] {
  if (res.error) raiseDbError(ctx, res.error, res.status);
  return res.data ?? [];
}

function checked(
  res: { error: DbError | null; status: number },
  ctx: string,
): void {
  if (res.error) raiseDbError(ctx, res.error, res.status);
}

const TEXT_FIELDS = [
  "clientId",
  "clientSecret",
  "companyId",
  "session",
  "connectedAt",
  "connectedBy",
  "refreshedAt",
  "lastError",
  "lastErrorAt",
  "updatedAt",
  "updatedBy",
] as const;

/** A row as Postgres hands it, every column a string. */
export function connectionFromDb(raw: Record<string, unknown>): ConnectionRow {
  const row = { branch: String(raw.branch ?? "") } as ConnectionRow;
  for (const f of TEXT_FIELDS) row[f] = String(raw[f] ?? "");
  return row;
}

export const dbOAuthStore: OAuthStore = {
  async connections() {
    return rowsOf<Record<string, unknown>>(
      await getDb()
        .from(TABLES.parasutConnections)
        .select("*")
        .order("branch", { ascending: true })
        .limit(100),
      "parasut.connections",
    ).map(connectionFromDb);
  },
  async connection(branch) {
    const res = await getDb()
      .from(TABLES.parasutConnections)
      .select("*")
      .eq("branch", branch)
      .maybeSingle();
    if (res.error) raiseDbError("parasut.connection", res.error, res.status);
    return res.data
      ? connectionFromDb(res.data as Record<string, unknown>)
      : null;
  },
  async saveConnection(branch, patch) {
    // A write to a row someone holds for a refresh waits for that refresh
    // (the row lock), then lands on top of it.
    checked(
      await getDb()
        .from(TABLES.parasutConnections)
        .upsert(
          {
            branch,
            ...patch,
            updatedAt: patch.updatedAt ?? new Date().toISOString(),
          },
          { onConflict: "branch" },
        ),
      "parasut.saveConnection",
    );
  },
  async patchConnection(branch, patch) {
    checked(
      await getDb()
        .from(TABLES.parasutConnections)
        .update({
          ...patch,
          updatedAt: patch.updatedAt ?? new Date().toISOString(),
        })
        .eq("branch", branch),
      "parasut.patchConnection",
    );
  },
  async deleteConnection(branch) {
    checked(
      await getDb()
        .from(TABLES.parasutConnections)
        .delete()
        .eq("branch", branch),
      "parasut.deleteConnection",
    );
  },
  async withLockedConnection(branch, fn) {
    return withLockedRow(
      TABLES.parasutConnections,
      { column: "branch", value: branch },
      ({ row, update }) =>
        fn(row ? connectionFromDb(row) : null, (patch) =>
          update({
            ...patch,
            updatedAt: patch.updatedAt ?? new Date().toISOString(),
          }),
        ),
    );
  },
  async putRequest(row) {
    checked(
      await getDb().from(TABLES.parasutConnectRequests).insert(row),
      "parasut.putRequest",
    );
  },
  async takeRequest(stateHash) {
    const [row] = rowsOf<ConnectRequestRow>(
      await getDb()
        .from(TABLES.parasutConnectRequests)
        .delete()
        .eq("stateHash", stateHash)
        .select("*"),
      "parasut.takeRequest",
    );
    return row ?? null;
  },
  async dropRequests(branch) {
    checked(
      await getDb()
        .from(TABLES.parasutConnectRequests)
        .delete()
        .eq("branch", branch),
      "parasut.dropRequests",
    );
  },
  async dropExpiredRequests(nowIso) {
    checked(
      await getDb()
        .from(TABLES.parasutConnectRequests)
        .delete()
        .lt("expiresAt", nowIso),
      "parasut.dropExpiredRequests",
    );
  },
};
