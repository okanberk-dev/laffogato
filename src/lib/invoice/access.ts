import "server-only";

import {
  branchOf,
  HOME_BRANCH,
  KARAOKE_BRANCH,
  siteBranches,
} from "@/lib/panel/branches";

import { chooseAccess, type AccessChoice } from "./access-core";
import {
  parasutBaseUrl,
  parasutReadConfig,
  type ParasutConfig,
} from "./config";
import type { InvoiceRow } from "./invoice-core";
import {
  connectionStates,
  legacyMissing,
  legacyState,
  OAuthTokenSource,
  type OAuthDeps,
} from "./oauth";
import {
  ParasutClient,
  ParasutNotConnectedError,
  type TokenStore,
} from "./parasut-client";

/**
 * Which Paraşüt account a run uses for each invoice (the rule is
 * access-core.ts): the order's branch's own connection, else the home
 * branch's, else the password login of before. One object per run: the
 * connections are read once, and each account gets one client, so its
 * pacing (10 requests per 10 s at Paraşüt) is kept across the run's rows.
 */

/** The part of an invoice row that says whether it is tied to a company. */
export type AccessRow = Pick<
  InvoiceRow,
  | "salesInvoiceId"
  | "createStartedAt"
  | "jobId"
  | "eDocumentId"
  | "parasutCompanyId"
>;

export interface InvoiceAccessInput {
  /** Paraşüt's data API, no trailing slash. */
  baseUrl: string;
  /** The password login; null when its variables are not all set. */
  legacy: ParasutConfig | null;
  /** The password login's sealed token (invoice_state). */
  tokens: TokenStore;
  oauth: OAuthDeps;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

/** Records in Paraşüt keep a row in the company they were made in. */
function boundOf(row: AccessRow | null): { companyId: string } | null {
  return row &&
    (row.salesInvoiceId || row.createStartedAt || row.jobId || row.eDocumentId)
    ? { companyId: row.parasutCompanyId ?? "" }
    : null;
}

export class InvoiceAccess {
  private deadlineAt = Number.POSITIVE_INFINITY;
  private readonly clients = new Map<string, ParasutClient>();
  private loaded: ReturnType<InvoiceAccess["load"]> | null = null;

  constructor(private readonly input: InvoiceAccessInput) {}

  private async load() {
    const { env, siteUrl, store } = this.input.oauth;
    const login = this.input.legacy;
    return {
      states: connectionStates(await store.connections(), env, siteUrl),
      // The login handed in is the one that would be used.
      legacy: login
        ? { available: true, companyId: login.companyId }
        : { available: false, companyId: legacyState(env).companyId },
      missing: legacyMissing(env),
    };
  }

  private state() {
    this.loaded ??= this.load();
    return this.loaded;
  }

  /** No request of any client starts after this instant (epoch ms). */
  setDeadline(at: number): void {
    this.deadlineAt = at;
    for (const client of this.clients.values()) client.setDeadline(at);
  }

  /** Which account an invoice of `branch` would use; `row` when it has one. */
  async choose(row: AccessRow | null, branch: string): Promise<AccessChoice> {
    const { states, legacy, missing } = await this.state();
    return chooseAccess({
      branch,
      home: HOME_BRANCH,
      connections: states,
      legacy,
      bound: boundOf(row),
      legacyMissing: missing,
    });
  }

  /**
   * How many accounts could be used at all: the connected branches and the
   * password login. Zero: nothing can be cut, and nothing is tried.
   */
  async accounts(): Promise<number> {
    const { states } = await this.state();
    return (
      states.filter((s) => s.connected).length +
      (this.input.legacy !== null ? 1 : 0)
    );
  }

  /** The client for an invoice; ParasutNotConnectedError when there is none. */
  async clientFor(
    row: AccessRow | null,
    branch: string,
  ): Promise<ParasutClient> {
    const choice = await this.choose(row, branch);
    if (!choice.ok) throw new ParasutNotConnectedError(choice.message);
    const key = choice.via === "oauth" ? `oauth:${choice.branch}` : "password";
    let client = this.clients.get(key);
    if (!client) {
      const { fetch, sleep, oauth } = this.input;
      const shared = { fetch: fetch ?? oauth.fetch, sleep, now: oauth.now };
      client =
        choice.via === "oauth"
          ? new ParasutClient(
              { companyId: choice.companyId, baseUrl: this.input.baseUrl },
              {
                ...shared,
                auth: new OAuthTokenSource(choice.branch, oauth),
              },
            )
          : new ParasutClient(this.input.legacy as ParasutConfig, {
              ...shared,
              tokens: this.input.tokens,
            });
      client.setDeadline(this.deadlineAt);
      this.clients.set(key, client);
    }
    return client;
  }
}

/** The production wiring, for a run, a PDF or a check. */
export async function productionInvoiceAccess(): Promise<InvoiceAccess | null> {
  const baseUrl = parasutBaseUrl(process.env);
  if (baseUrl === null) return null;
  const [{ dbInvoiceStore }, { productionOAuthDeps }] = await Promise.all([
    import("./store"),
    import("./oauth"),
  ]);
  return new InvoiceAccess({
    baseUrl,
    legacy: parasutReadConfig(process.env),
    tokens: dbInvoiceStore.tokens,
    oauth: await productionOAuthDeps(),
  });
}

/**
 * Why Paraşüt cannot be reached for some branch's invoices, as Turkish
 * sentences (each once); empty when every branch has a way in. For the
 * panel's warnings: the config alone (config.ts) no longer knows, because a
 * connection is in the database.
 */
export async function earsivAccessProblems(
  oauth: OAuthDeps,
): Promise<string[]> {
  const { env, siteUrl, store } = oauth;
  const states = connectionStates(await store.connections(), env, siteUrl);
  const legacy = legacyState(env);
  const missing = legacyMissing(env);
  const out = new Set<string>();
  for (const branch of siteBranches(env)) {
    const choice = chooseAccess({
      branch,
      home: HOME_BRANCH,
      connections: states,
      legacy,
      legacyMissing: missing,
    });
    if (!choice.ok) out.add(choice.message);
  }
  return [...out];
}

/**
 * The branch an invoice row belongs to: its order's (a table order is the
 * table's branch; gel-al, kurye, kargo and everything from before branches
 * are the home branch's, `branchOf`), and the home branch for karaoke (one
 * room, in Tuzla). An order that cannot be found is the home branch's.
 */
export async function invoiceRowBranch(
  row: Pick<InvoiceRow, "sourceKind" | "sourceId">,
  orderBranch: (orderId: string) => Promise<string | null>,
): Promise<string> {
  if (row.sourceKind !== "order") return KARAOKE_BRANCH;
  return (await orderBranch(row.sourceId)) ?? HOME_BRANCH;
}

/** `invoiceRowBranch` reading the order from the database. */
export async function storedRowBranch(
  row: Pick<InvoiceRow, "sourceKind" | "sourceId">,
): Promise<string> {
  const { dbInvoiceStore } = await import("./store");
  return invoiceRowBranch(row, async (id) => {
    const [order] = await dbInvoiceStore.ordersByIds([id]);
    return order ? branchOf(order) : null;
  });
}
