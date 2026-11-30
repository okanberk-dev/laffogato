import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminOrder } from "@/lib/admin/store";
import {
  MAX_ATTEMPTS,
  retryDelayMs,
  vatOfNet,
  type CarrierEntry,
  type InvoicePayment,
  type InvoiceRow,
} from "@/lib/invoice/invoice-core";
import { invoiceNoteText } from "@/lib/invoice/panel-core";
import { ParasutError } from "@/lib/invoice/parasut-client";
import {
  runInvoiceRowWith,
  runInvoicesWith,
  type InvoiceDeps,
  type InvoiceMail,
} from "@/lib/invoice/run";
import type { InvoicePatch, InvoiceStore } from "@/lib/invoice/store";
import { LEGAL_ENTITY } from "@/lib/legal/entity";
import type { KaraokeReservation } from "@/lib/mobile/karaoke-core";

/**
 * EF1 (30 Nov 2026, docs/EARSIV.md §10): the corporate invoice a customer
 * asks for at checkout, through the invoice run (src/lib/invoice/run.ts)
 * with an in-memory database and a scripted Paraşüt. No request ever
 * leaves for the real Paraşüt. The harness is the one of the e-Arşiv run's
 * tests removed on 16 Nov 2026 (`git show 5d777bb:tests/invoice-run.test.ts`).
 *
 * The branch: a company registered at GİB gets an e-Fatura (no mail of
 * ours); one the lookup says is not, an e-Arşiv with its tax number. A
 * lookup that fails (a refusal, a 5xx, no answer, an answer that is not a
 * list) never becomes an e-Arşiv (VUK 509 GT): the row is tried again and,
 * after MAX_ATTEMPTS, a person cuts it, the reason on the panel; the
 * wizard's company buyer the same, as before EF1. An order without a
 * corporate invoice is exactly what it was (no lookup, final consumer). No
 * tax number or title reaches a log line.
 */

const LIVE_ENV = {
  EARSIV_MODE: "live",
  EARSIV_START_AT: "2026-11-01T00:00:00+03:00",
  PARASUT_CLIENT_ID: "cid",
  PARASUT_CLIENT_SECRET: "cs",
  PARASUT_USERNAME: "site@laffogato.net",
  PARASUT_PASSWORD: "pw",
  PARASUT_COMPANY_ID: "123",
};

let clock = Date.parse("2026-10-22T12:00:00.000Z");
const events: string[] = [];

// ─── An in-memory InvoiceStore, claim included ──────────────────────────────

class MemoryStore implements InvoiceStore {
  orders = new Map<string, AdminOrder>();
  bookings = new Map<string, KaraokeReservation>();
  payments = new Map<string, InvoicePayment[]>();
  rows = new Map<string, InvoiceRow>();
  state = new Map<string, unknown>();
  contacts = new Map<string, { contactId: string; fingerprint: string }>();
  flagged: string[] = [];
  carrierList: CarrierEntry[] = [];
  calls: string[] = [];

  private note(name: string) {
    this.calls.push(name);
  }
  async recentPaidOrders(since: string) {
    this.note("recentPaidOrders");
    return [...this.orders.values()].filter(
      (o) => (o.paidAt ?? "") >= since && o.source !== "manual",
    );
  }
  async ordersByIds(ids: readonly string[]) {
    this.note("ordersByIds");
    return ids
      .map((id) => this.orders.get(id))
      .filter((o): o is AdminOrder => Boolean(o))
      .map((o) => structuredClone(o));
  }
  async recentPaidBookings() {
    this.note("recentPaidBookings");
    return [...this.bookings.values()];
  }
  async bookingsByIds(ids: readonly string[]) {
    this.note("bookingsByIds");
    return ids
      .map((id) => this.bookings.get(id))
      .filter((b): b is KaraokeReservation => Boolean(b));
  }
  async paymentsFor(ids: readonly string[]) {
    this.note("paymentsFor");
    return new Map(ids.map((id) => [id, this.payments.get(id) ?? []]));
  }
  async couponSources() {
    this.note("couponSources");
    return new Map<number, string>();
  }
  async rowsForSources(kind: string, ids: readonly string[]) {
    this.note("rowsForSources");
    return [...this.rows.values()]
      .filter((r) => r.sourceKind === kind && ids.includes(r.sourceId))
      .map((r) => ({ ...r }));
  }
  async openRows() {
    this.note("openRows");
    return [...this.rows.values()]
      .filter((r) => !["issued", "manual_done", "skipped"].includes(r.status))
      .map((r) => ({ ...r }));
  }
  async insertRow(row: InvoiceRow) {
    this.note("insertRow");
    if (
      [...this.rows.values()].some(
        (r) => r.sourceKind === row.sourceKind && r.sourceId === row.sourceId,
      )
    )
      return false;
    this.rows.set(row.id, { ...row });
    events.push(`db:insert:${row.status}`);
    return true;
  }
  async updateRow(
    row: Pick<InvoiceRow, "id" | "updatedAt">,
    patch: InvoicePatch,
  ) {
    this.note("updateRow");
    const cur = this.rows.get(row.id);
    if (!cur || cur.updatedAt !== row.updatedAt) return false;
    this.rows.set(row.id, {
      ...cur,
      ...patch,
      updatedAt: patch.updatedAt ?? new Date(clock).toISOString(),
    } as InvoiceRow);
    return true;
  }
  async claim(now: string, staleBefore: string, live: boolean, limit: number) {
    this.note("claim");
    const picked = [...this.rows.values()]
      .filter(
        (i) =>
          (["waiting", "due", "failed", "formalizing"].includes(i.status) &&
            i.dueAt !== "" &&
            i.dueAt <= now &&
            (i.nextAttemptAt === "" || i.nextAttemptAt <= now)) ||
          (i.status === "draft" &&
            live &&
            (i.nextAttemptAt === "" || i.nextAttemptAt <= now)) ||
          (i.status === "issued" &&
            i.emailedAt === "" &&
            i.nextAttemptAt !== "" &&
            i.nextAttemptAt <= now) ||
          (i.status === "working" &&
            i.claimedAt !== "" &&
            i.claimedAt < staleBefore),
      )
      .sort((a, b) => a.deadlineAt.localeCompare(b.deadlineAt))
      .slice(0, limit);
    for (const r of picked)
      this.rows.set(r.id, {
        ...r,
        status: "working",
        claimedAt: now,
        updatedAt: now,
      });
    return picked.map((r) => ({ ...this.rows.get(r.id)! }));
  }
  async claimRow(
    id: string,
    now: string,
    statuses: readonly InvoiceRow["status"][],
  ) {
    this.note("claimRow");
    const cur = this.rows.get(id);
    if (!cur || !statuses.includes(cur.status)) return null;
    const held = {
      ...cur,
      status: "working" as const,
      claimedAt: now,
      updatedAt: now,
    };
    this.rows.set(id, held);
    return { ...held };
  }
  async updateClaimed(id: string, claimedAt: string, patch: InvoicePatch) {
    this.note("updateClaimed");
    const cur = this.rows.get(id);
    if (!cur || cur.status !== "working" || cur.claimedAt !== claimedAt)
      return false;
    this.rows.set(id, { ...cur, ...patch } as InvoiceRow);
    for (const k of Object.keys(patch)) {
      const v = (patch as Record<string, unknown>)[k];
      if (
        [
          "contactId",
          "salesInvoiceId",
          "jobId",
          "eDocumentId",
          "status",
          "createStartedAt",
          "jobPostedAt",
          "emailedAt",
        ].includes(k)
      ) {
        events.push(`db:${k}=${String(v)}`);
      }
    }
    return true;
  }
  async carriers() {
    return this.carrierList;
  }
  async readState<T>(key: string) {
    return (this.state.get(key) as T) ?? null;
  }
  async writeState(key: string, value: unknown) {
    this.state.set(key, value);
  }
  async contact(companyId: string, email: string) {
    return this.contacts.get(`${companyId}:${email}`) ?? null;
  }
  async saveContact(
    companyId: string,
    email: string,
    contactId: string,
    fingerprint: string,
  ) {
    this.contacts.set(`${companyId}:${email}`, { contactId, fingerprint });
  }
  async flagOrderRefund(orderId: string) {
    this.flagged.push(orderId);
    return true;
  }
  tokens = {
    read: async () => null,
    write: async () => undefined,
    lease: async () => true,
  };

  row(): InvoiceRow {
    const [r] = [...this.rows.values()];
    return r;
  }
}

// ─── A scripted Paraşüt ────────────────────────────────────────────────────

type Doc = {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, unknown>;
};

class FakeParasut {
  companyId = "123";
  seq = 100;
  invoices = new Map<
    string,
    {
      attrs: Record<string, unknown>;
      contactId: string;
      eDoc: { id: string; type: string; number: string; uuid: string } | null;
    }
  >();
  jobs = new Map<
    string,
    { invoiceId: string; type: string; script: string[]; errors: string[] }
  >();
  /** GİB's e-Fatura users: VKN → inbox address. */
  inboxes = new Map<string, string>();
  /** Tax numbers the inbox lookup was asked about, in order. */
  inboxQueries: string[] = [];
  inboxDates: string[] = [];
  /** Paraşüt's own reason on a refused lookup (errors[0].detail). */
  inboxFailDetail = "";
  /** The next N inbox lookups fail with this status (0: no answer). */
  inboxFailures = 0;
  inboxFailStatus = 503;
  /** An answer that is not the usual list, for the next lookup. */
  inboxRaw: unknown = undefined;
  /** Statuses each new job reports, poll after poll. */
  jobScript = ["running", "done"];
  jobErrors: string[] = [];
  /** Added to the computed net_total (TL). */
  netDelta = 0;
  /** Throw an ambiguous error on this POST path, after applying it. */
  loseAnswerOf: string | null = null;
  /** Throw on this POST path without applying it. */
  failPost: string | null = null;
  posts: Array<{ path: string; body: unknown }> = [];
  deletes: string[] = [];
  pdfFails = false;

  setDeadline() {}
  timeLeft() {
    return 120_000;
  }
  private id() {
    return String(++this.seq);
  }
  private doc(id: string): Doc {
    const inv = this.invoices.get(id)!;
    return {
      id,
      type: "sales_invoices",
      attributes: inv.attrs,
      relationships: {
        active_e_document: {
          data: inv.eDoc ? { id: inv.eDoc.id, type: inv.eDoc.type } : null,
        },
      },
    };
  }
  async get<T>(
    path: string,
    query: Record<string, string | number | undefined> = {},
  ): Promise<T | null> {
    events.push(`api:GET ${path.split("/")[0]}`);
    if (path === "products") return { data: [] } as T;
    if (path === "e_invoice_inboxes") throw new Error("deprecated endpoint");
    if (path === "e_invoice_inbox_checks") {
      const vkn = String(query.tax_number ?? "");
      this.inboxQueries.push(vkn);
      this.inboxDates.push(String(query.issue_date ?? ""));
      if (this.inboxFailures > 0) {
        this.inboxFailures -= 1;
        throw new ParasutError(
          this.inboxFailStatus === 0
            ? "Paraşüt'e bağlanılamadı (GET e_invoice_inbox_checks)."
            : `Paraşüt isteği reddetti (HTTP ${this.inboxFailStatus}).`,
          this.inboxFailStatus,
          this.inboxFailDetail ? { details: [this.inboxFailDetail] } : {},
        );
      }
      if (this.inboxRaw !== undefined) {
        const raw = this.inboxRaw;
        this.inboxRaw = undefined;
        return raw as T;
      }
      const address = this.inboxes.get(vkn);
      return {
        data: address
          ? [
              {
                id: "1",
                type: "e_invoice_inboxes",
                attributes: {
                  vkn,
                  e_invoice_address: address,
                  address_registered_at: "2024-05-01T00:00:00Z",
                },
              },
            ]
          : [],
      } as T;
    }
    if (path === "sales_invoices") {
      const data = [...this.invoices.entries()]
        .filter(
          ([, v]) =>
            v.contactId === query["filter[contact_id]"] &&
            v.attrs.issue_date === query["filter[issue_date]"],
        )
        .map(([id]) => this.doc(id));
      return { data } as T;
    }
    const m = /^sales_invoices\/(\d+)$/.exec(path);
    if (m) {
      const inv = this.invoices.get(m[1]);
      if (!inv) return null;
      return {
        data: this.doc(m[1]),
        included: inv.eDoc
          ? [
              {
                id: inv.eDoc.id,
                type: inv.eDoc.type,
                attributes: {
                  invoice_number: inv.eDoc.number,
                  uuid: inv.eDoc.uuid,
                },
              },
            ]
          : [],
      } as T;
    }
    const j = /^trackable_jobs\/(\d+)$/.exec(path);
    if (j) {
      const job = this.jobs.get(j[1]);
      if (!job) return null;
      const status =
        job.script.length > 1 ? job.script.shift()! : job.script[0];
      if (status === "done") this.formalize(job.invoiceId, job.type);
      return {
        data: {
          id: j[1],
          type: "trackable_jobs",
          attributes: { status, errors: status === "error" ? job.errors : [] },
        },
      } as T;
    }
    throw new Error(`fake GET ${path}`);
  }
  private formalize(invoiceId: string, type = "e_archives") {
    const inv = this.invoices.get(invoiceId)!;
    inv.eDoc ??= {
      id: `ea${invoiceId}`,
      type,
      number: `GIB2026${invoiceId.padStart(9, "0")}`,
      uuid: `uuid-${invoiceId}`,
    };
  }
  async post<T>(path: string, body: unknown): Promise<T | null> {
    events.push(`api:POST ${path}`);
    this.posts.push({ path, body });
    if (this.failPost === path) {
      this.failPost = null;
      throw new ParasutError("Paraşüt'e bağlanılamadı.", 0, {
        ambiguous: true,
      });
    }
    const id = this.id();
    let out: Doc;
    const data = (
      body as {
        data: Doc & { relationships?: Record<string, { data: unknown }> };
      }
    ).data;
    if (path === "sales_invoices") {
      const details = (
        data.relationships!.details.data as Array<{
          attributes: Record<string, number>;
        }>
      ).map((d) => d.attributes);
      const kurus = details.reduce((s, d) => {
        const net = Math.round(
          (d.quantity * d.unit_price - (d.discount_value ?? 0)) * 100,
        );
        return s + net + vatOfNet(net, d.vat_rate);
      }, 0);
      const attrs = {
        ...data.attributes,
        net_total: (kurus / 100 + this.netDelta).toFixed(2),
      };
      const contactId = (data.relationships!.contact.data as { id: string }).id;
      this.invoices.set(id, { attrs, contactId, eDoc: null });
      out = this.doc(id);
    } else if (path === "e_archives" || path === "e_invoices") {
      const rel =
        path === "e_archives"
          ? data.relationships!.sales_invoice
          : data.relationships!.invoice;
      const invoiceId = (rel.data as { id: string }).id;
      this.jobs.set(id, {
        invoiceId,
        type: path,
        script: [...this.jobScript],
        errors: [...this.jobErrors],
      });
      out = { id, type: "trackable_jobs", attributes: { status: "pending" } };
    } else {
      out = { id, type: path, attributes: data.attributes };
    }
    if (this.loseAnswerOf === path) {
      this.loseAnswerOf = null;
      throw new ParasutError("Paraşüt 15 saniye içinde yanıt vermedi.", 0, {
        ambiguous: true,
      });
    }
    return { data: out } as T;
  }
  async put<T>(path: string, body: unknown): Promise<T | null> {
    events.push(`api:PUT ${path.split("/")[0]}`);
    return { data: { ...(body as { data: Doc }).data } } as T;
  }
  async del(path: string): Promise<void> {
    events.push(`api:DELETE ${path.split("/")[0]}`);
    this.deletes.push(path);
    this.invoices.delete(path.split("/")[1]);
  }
  async pdfUrl() {
    events.push("api:pdf");
    return this.pdfFails ? null : "https://files.parasut.test/x.pdf";
  }
  async downloadPdf() {
    return Buffer.from("%PDF-1.7");
  }
}

// ─── Fixtures ───────────────────────────────────────────────────────────────

function anOrder(over: Partial<AdminOrder> = {}): AdminOrder {
  return {
    id: "ord-1",
    orderNo: 10234,
    customerName: "Eda Mancuso",
    customerEmail: "eda@example.com",
    customerPhone: "+90 532 123 45 67",
    shippingAddress: "",
    internalNote: "",
    status: "shipped",
    items: [
      {
        productName: "Affogato",
        qty: 3,
        unitPriceMinor: 9_000,
        status: "ready",
        taxRatePct: 10,
      },
    ],
    subtotalMinor: 27_000,
    discountMinor: 0,
    promoCode: "",
    shippingMinor: 0,
    totalMinor: 27_000,
    refunds: [],
    createdAt: "2026-11-30T08:00:00.000Z",
    paidAt: "2026-11-30T08:01:00.000Z",
    shippedAt: "2026-11-30T08:20:00.000Z",
    channel: "app",
    kind: "cafe",
    fulfillment: "pickup",
    source: "",
    ...over,
  } as AdminOrder;
}

let store: MemoryStore;
let parasut: FakeParasut;
let mails: InvoiceMail[];
let mailResult: { ok: true } | { ok: false; error: string };

function deps(env: Record<string, string | undefined> = LIVE_ENV): InvoiceDeps {
  return {
    env,
    production: true,
    now: () => new Date(clock),
    store,
    client: () => parasut,
    mail: async (m) => {
      events.push("mail");
      mails.push(m);
      return mailResult;
    },
    siteUrl: "https://laffogato.net",
    karaokeRate: async () => 20,
    sleep: async () => undefined,
  };
}

const run = (
  env?: Record<string, string | undefined>,
  opts: Partial<Parameters<typeof runInvoicesWith>[1]> = {},
) => runInvoicesWith(deps(env), { budgetMs: 120_000, reason: "cron", ...opts });

beforeEach(() => {
  clock = Date.parse("2026-11-30T12:00:00.000Z");
  events.length = 0;
  store = new MemoryStore();
  parasut = new FakeParasut();
  mails = [];
  mailResult = { ok: true };
  store.orders.set("ord-1", anOrder());
  store.payments.set("ord-1", [{ provider: "paynkolay", status: "succeeded" }]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

// ─── EF1: the corporate invoice asked for at checkout ─────────────────────

const VKN = LEGAL_ENTITY.taxNo; // a valid check digit
const TCKN = "10000000146"; // a valid check digit, no real person's
const TITLE = "Örnek Gıda Ticaret A.Ş.";
const INBOX = "urn:mail:defaultpk@ornek.com.tr";

const corporate = (over: Record<string, string> = {}) => ({
  title: TITLE,
  taxNumber: VKN,
  taxOffice: "Tuzla",
  city: "İstanbul",
  district: "Kadıköy",
  address: "Caferağa Mah. Moda Cad. No: 10",
  ...over,
});

function withCorporate(over: Record<string, string> = {}) {
  store.orders.set(
    "ord-1",
    anOrder({ invoiceBuyer: corporate(over) } as Partial<AdminOrder>),
  );
}

type Body = { data: { attributes: Record<string, unknown> } };
const bodyOf = (path: string): Body =>
  parasut.posts.find((p) => p.path === path)!.body as Body;
const paths = () => parasut.posts.map((p) => p.path);

/** Every log line a run wrote, for the KVKK check. */
function logLines(): string {
  return [console.warn, console.error, console.info, console.log]
    .flatMap((fn) =>
      vi.isMockFunction(fn) ? fn.mock.calls.map((c) => c.join(" ")) : [],
    )
    .join("\n");
}

describe("EF1: a company registered at GİB gets an e-Fatura", () => {
  it("the inbox is asked with the VKN; the contact, the invoice and the row carry the company; GİB delivers it, no mail of ours", async () => {
    parasut.inboxes.set(VKN, INBOX);
    withCorporate();
    vi.spyOn(console, "info").mockImplementation(() => {});
    const r = await run();
    expect(r).toMatchObject({ created: 1, processed: 1, issued: 1 });

    expect(parasut.inboxQueries).toEqual([VKN]);
    // The check is asked for the document's date: today (Istanbul).
    expect(parasut.inboxDates).toEqual(["2026-11-30"]);
    expect(paths()).toContain("e_invoices");
    expect(paths()).not.toContain("e_archives");
    expect(bodyOf("e_invoices").data.attributes).toMatchObject({
      scenario: "basic",
      to: INBOX,
    });

    expect(bodyOf("contacts").data.attributes).toMatchObject({
      name: TITLE,
      contact_type: "company",
      account_type: "customer",
      tax_number: VKN,
      tax_office: "Tuzla",
      city: "İstanbul",
      district: "Kadıköy",
      address: "Caferağa Mah. Moda Cad. No: 10",
    });
    // The person who ordered is not the buyer.
    expect(JSON.stringify(bodyOf("contacts"))).not.toContain("Eda Mancuso");
    expect([...store.contacts.keys()]).toEqual([`123:vkn:${VKN}`]);
    expect(bodyOf("sales_invoices").data.attributes).toMatchObject({
      tax_number: VKN,
      tax_office: "Tuzla",
      city: "İstanbul",
      district: "Kadıköy",
    });

    expect(store.row()).toMatchObject({
      status: "issued",
      eDocumentType: "e_invoices",
      buyerKind: "company",
      buyerTitle: TITLE,
      buyerTaxNumber: VKN,
      buyerTaxOffice: "Tuzla",
      billingCity: "İstanbul",
      billingDistrict: "Kadıköy",
      requestedBy: "",
      emailedAt: "",
    });
    expect(mails).toEqual([]);
    expect(logLines()).not.toContain(VKN);
    expect(logLines()).not.toContain(TITLE);
  });

  it("a sole proprietor's TCKN: the inbox is asked with it, and the e-Fatura goes to its inbox", async () => {
    parasut.inboxes.set(TCKN, "urn:mail:defaultpk@sahis.com.tr");
    withCorporate({ taxNumber: TCKN, title: "Ayşe Yılmaz Kırtasiye" });
    await run();
    expect(parasut.inboxQueries).toEqual([TCKN]);
    expect(paths()).toContain("e_invoices");
    // A TCKN's party is a person, like every final consumer's today.
    expect(bodyOf("contacts").data.attributes).toMatchObject({
      tax_number: TCKN,
      name: "Ayşe Yılmaz Kırtasiye",
      contact_type: "person",
      tax_office: "Tuzla",
    });
    expect(store.row()).toMatchObject({
      eDocumentType: "e_invoices",
      buyerTaxNumber: TCKN,
    });
  });

  it("draft mode: the draft is cut for the company and waits; formalising it asks the inbox then", async () => {
    parasut.inboxes.set(VKN, INBOX);
    withCorporate();
    const DRAFT = { ...LIVE_ENV, EARSIV_MODE: "draft" };
    await run(DRAFT);
    expect(store.row()).toMatchObject({
      status: "draft",
      buyerKind: "company",
    });
    expect(parasut.inboxQueries).toEqual([]);
    const done = await runInvoiceRowWith(deps(DRAFT), {
      id: store.row().id,
      action: "formalize",
      budgetMs: 50_000,
    });
    expect(done).toMatchObject({ taken: true, step: "issued" });
    expect(parasut.inboxQueries).toEqual([VKN]);
    expect(store.row().eDocumentType).toBe("e_invoices");
  });
});

describe("EF1: otherwise an e-Arşiv, as today", () => {
  it("a company that is not an e-Fatura user: e-Arşiv with its VKN and tax office, the PDF to the order's e-mail", async () => {
    withCorporate();
    await run();
    expect(parasut.inboxQueries).toEqual([VKN]);
    expect(paths()).toContain("e_archives");
    expect(paths()).not.toContain("e_invoices");
    expect(bodyOf("sales_invoices").data.attributes).toMatchObject({
      tax_number: VKN,
      tax_office: "Tuzla",
    });
    expect(store.row()).toMatchObject({
      status: "issued",
      eDocumentType: "e_archives",
      buyerKind: "company",
    });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: "eda@example.com",
      customerName: TITLE,
    });
  });
});

/**
 * Runs the cron again at each retry's time until the row settles (the
 * schedule is 5, 15, 60, 180 minutes: the same day, so the draft stays).
 */
async function runUntilSettled(max = MAX_ATTEMPTS + 2): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    const row = store.row();
    if (row && row.status !== "failed" && row.status !== "due") return;
    clock += retryDelayMs(row?.attempts ?? 1) + 60_000;
    await run();
  }
}

describe("EF1: a lookup that fails never becomes an e-Arşiv (VUK 509 GT)", () => {
  it.each([
    [403, "Paraşüt refuses it (e.g. no e-Fatura module)"],
    [422, "Paraşüt rejects the number"],
    [503, "a passing fault that does not pass"],
    [429, "too many requests"],
    [0, "no answer"],
  ])(
    "%i (%s): the row fails with the reason, is tried again, and after MAX_ATTEMPTS a person cuts it; no e-Arşiv, no e-Fatura",
    async (status) => {
      withCorporate();
      parasut.inboxFailures = 99;
      parasut.inboxFailStatus = status;
      await run();
      expect(store.row()).toMatchObject({ status: "failed", attempts: 1 });
      expect(store.row().lastError).toContain(
        `e-Fatura kutusu sorgulanamadı (Paraşüt durum=${status})`,
      );
      expect(invoiceNoteText(store.row())).toContain(
        "e-Fatura kutusu sorgulanamadı",
      );
      await runUntilSettled();
      expect(store.row()).toMatchObject({
        status: "manual",
        manualCode: "attempts",
        attempts: MAX_ATTEMPTS,
        eDocumentId: "",
      });
      expect(store.row().manualReason).toContain(
        "e-Fatura kutusu sorgulanamadı",
      );
      expect(invoiceNoteText(store.row())).toContain(
        "e-Fatura kutusu sorgulanamadı",
      );
      expect(paths()).not.toContain("e_archives");
      expect(paths()).not.toContain("e_invoices");
      expect(parasut.inboxQueries).toHaveLength(MAX_ATTEMPTS);
      // One sales invoice throughout: the retries resumed the same one.
      expect(paths().filter((p) => p === "sales_invoices")).toHaveLength(1);
      expect(mails).toEqual([]);
      expect(logLines()).not.toContain(VKN);
      expect(logLines()).not.toContain(TITLE);
    },
  );

  it("a closed VKN (422): Paraşüt's reason reaches the person with the row, masked", async () => {
    withCorporate();
    parasut.inboxFailures = 99;
    parasut.inboxFailStatus = 422;
    parasut.inboxFailDetail = "Alıcının e-Belge hesabı kapanmış.";
    await runUntilSettled();
    expect(store.row()).toMatchObject({ status: "manual" });
    expect(invoiceNoteText(store.row())).toContain(
      "Paraşüt: Alıcının e-Belge hesabı kapanmış.",
    );
    expect(paths()).not.toContain("e_archives");
  });

  it.each([
    ["not a list", { data: null }],
    ["entries without an address", { data: [{ id: "1", attributes: {} }] }],
  ])(
    "an answer that says neither (%s) fails the row too",
    async (_label, raw) => {
      withCorporate();
      parasut.inboxRaw = raw;
      await run();
      expect(store.row()).toMatchObject({ status: "failed", attempts: 1 });
      expect(store.row().lastError).toContain("e-Fatura kutusu sorgulanamadı");
      expect(paths()).not.toContain("e_archives");
    },
  );

  it("a company cut for after earlier faults elsewhere still waits for a real answer: the lookup has no budget of its own", async () => {
    parasut.inboxes.set(VKN, INBOX);
    withCorporate();
    parasut.inboxFailures = 3;
    parasut.inboxFailStatus = 503;
    await runUntilSettled();
    expect(store.row()).toMatchObject({
      status: "issued",
      eDocumentType: "e_invoices",
      attempts: 3,
    });
    expect(paths()).not.toContain("e_archives");
  });

  it("no answer at all (status 0) is a passing fault too: a registered company still gets its e-Fatura on the retry", async () => {
    parasut.inboxes.set(VKN, INBOX);
    withCorporate();
    parasut.inboxFailures = 1;
    parasut.inboxFailStatus = 0;
    await run();
    expect(store.row()).toMatchObject({ status: "failed", attempts: 1 });
    clock += 60 * 60_000;
    await run();
    expect(store.row()).toMatchObject({
      status: "issued",
      eDocumentType: "e_invoices",
    });
    expect(paths()).not.toContain("e_archives");
  });
});

describe("EF1: an order without a corporate invoice is what it was", () => {
  it("no inbox lookup, a final consumer with the placeholder, the venue's address, e-Arşiv mailed to the person", async () => {
    await run();
    expect(parasut.inboxQueries).toEqual([]);
    expect(paths()).toContain("e_archives");
    expect(bodyOf("contacts").data.attributes).toMatchObject({
      name: "Eda Mancuso",
      contact_type: "person",
      tax_number: "11111111111",
      city: "İstanbul",
      district: "Tuzla",
    });
    expect(bodyOf("contacts").data.attributes.tax_office).toBeUndefined();
    expect(store.row()).toMatchObject({
      buyerKind: "consumer",
      buyerTitle: "",
      buyerTaxNumber: "",
      eDocumentType: "e_archives",
    });
    expect(mails[0]).toMatchObject({
      to: "eda@example.com",
      customerName: "Eda Mancuso",
    });
  });

  it("an order whose stored value no longer checks out (a wrong check digit) is invoiced to the consumer, never half-filled", async () => {
    withCorporate({ taxNumber: "1234567891" });
    await run();
    expect(parasut.inboxQueries).toEqual([]);
    expect(bodyOf("contacts").data.attributes).toMatchObject({
      contact_type: "person",
      tax_number: "11111111111",
    });
    expect(store.row().buyerKind).toBe("consumer");
  });

  it("`{}` (the column's default on every older order) is no corporate invoice", async () => {
    store.orders.set("ord-1", anOrder({ invoiceBuyer: {} }));
    await run();
    expect(parasut.inboxQueries).toEqual([]);
    expect(store.row().buyerKind).toBe("consumer");
  });
});

describe("EF1: the panel's wizard wins over the checkout", () => {
  it("an order without a corporate invoice that the wizard made a company: a failed lookup is tried again and handed to a person, as before EF1", async () => {
    // No corporate invoice at checkout: the row is the consumer's draft.
    const DRAFT = { ...LIVE_ENV, EARSIV_MODE: "draft" };
    await runInvoicesWith(deps(DRAFT), {
      budgetMs: 120_000,
      reason: "cron",
      limit: 0,
    });
    const row = store.row();
    expect(row.buyerKind).toBe("consumer");
    // What requestOrderInvoice writes for a company (§8, 22 Oct).
    store.rows.set(row.id, {
      ...row,
      buyerKind: "company",
      buyerTitle: TITLE,
      buyerTaxNumber: VKN,
      buyerTaxOffice: "Tuzla",
      requestedBy: "owner@laffogato.net",
      status: "due",
      dueAt: new Date(clock).toISOString(),
    });
    parasut.inboxFailures = 99;
    parasut.inboxFailStatus = 403;
    const cut = await runInvoiceRowWith(deps(LIVE_ENV), {
      id: row.id,
      action: "request",
      budgetMs: 50_000,
    });
    expect(cut).toMatchObject({ taken: true, step: "failed" });
    expect(parasut.inboxQueries).toEqual([VKN]);
    expect(store.row().lastError).toContain("e-Fatura kutusu sorgulanamadı");
    await runUntilSettled();
    expect(store.row()).toMatchObject({
      status: "manual",
      manualCode: "attempts",
      buyerKind: "company",
      requestedBy: "owner@laffogato.net",
    });
    expect(invoiceNoteText(store.row())).toContain(
      "e-Fatura kutusu sorgulanamadı",
    );
    expect(paths()).not.toContain("e_archives");
    expect(paths()).not.toContain("e_invoices");
  });

  it("a person who set the buyer back to the consumer is obeyed, and the sweep does not put the company back", async () => {
    parasut.inboxes.set(VKN, INBOX);
    withCorporate();
    const DRAFT = { ...LIVE_ENV, EARSIV_MODE: "draft" };
    await runInvoicesWith(deps(DRAFT), {
      budgetMs: 120_000,
      reason: "cron",
      limit: 0,
    });
    const row = store.row();
    expect(row.buyerKind).toBe("company");
    // What requestOrderInvoice writes for "Bireysel".
    store.rows.set(row.id, {
      ...row,
      buyerKind: "consumer",
      buyerTitle: "",
      buyerTaxNumber: "",
      buyerTaxOffice: "",
      requestedBy: "owner@laffogato.net",
      status: "due",
      dueAt: new Date(clock).toISOString(),
    });
    const cut = await runInvoiceRowWith(deps(LIVE_ENV), {
      id: row.id,
      action: "request",
      budgetMs: 50_000,
    });
    expect(cut).toMatchObject({ taken: true, step: "issued" });
    expect(parasut.inboxQueries).toEqual([]);
    expect(bodyOf("contacts").data.attributes).toMatchObject({
      contact_type: "person",
      tax_number: "11111111111",
    });
    await run();
    expect(store.row()).toMatchObject({
      buyerKind: "consumer",
      eDocumentType: "e_archives",
    });
  });
});
