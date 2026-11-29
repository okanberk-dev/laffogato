// Pure (no I/O, no "server-only"): which Paraşüt account an invoice is cut
// from (docs/EARSIV.md §1 "Şube başına").
//
// Each branch may connect its own Paraşüt account (the owner's condition, 28
// Nov 2026: "maksat her şube kendi ekleyebilsin ve sorun olmasın"). An
// invoice is cut with, in order:
//
//   1. the connection of the order's own branch,
//   2. the home branch's connection (Tuzla),
//   3. the user-name-and-password login of before (until 10 Dec 2026).
//
// So a deployment where nobody has connected anything behaves exactly as it
// did: every invoice from the one account in the environment.
//
// Two things keep an invoice out of the wrong company:
//
// - A branch that typed its own settings but has no session (not connected
//   yet, or its permission was stopped) does not quietly fall through to
//   another COMPANY: an official invoice in another firm's name is far
//   harder to undo than a day's wait. It falls through only when the next
//   account is the same company (then nothing changes for the invoice); the
//   home branch falling back to the password login while its connection is
//   being made is that case.
// - An invoice that already has records in Paraşüt (a draft, a posted job,
//   an e-document) stays in the company they were made in
//   (invoices."parasutCompanyId"), whichever branch connects later.

import { branchLabel } from "@/lib/panel/branches";

/** A branch's row in parasut_connections, as far as the choice needs it. */
export interface ConnectionState {
  branch: string;
  /** Its own Client ID and company number are on file. */
  configured: boolean;
  companyId: string;
  /** A session that can be opened and belongs to the client on file. */
  connected: boolean;
}

/** The password login from the environment. */
export interface LegacyState {
  available: boolean;
  companyId: string;
}

export type AccessChoice =
  | { ok: true; via: "oauth"; branch: string; companyId: string }
  | { ok: true; via: "password"; companyId: string }
  | {
      ok: false;
      reason: "not_connected" | "branch_disconnected" | "company_gone";
      message: string;
    };

export interface AccessInput {
  /** The branch the invoice belongs to. */
  branch: string;
  home: string;
  connections: readonly ConnectionState[];
  legacy: LegacyState;
  /**
   * The row already has records in Paraşüt: it stays in their company.
   * `companyId` '' is a row from before the column existed, made with the
   * one account of the day.
   */
  bound?: { companyId: string } | null;
  /** The password login's missing variables, for the message. */
  legacyMissing?: readonly string[];
}

type Candidate =
  | { via: "oauth"; state: ConnectionState }
  | { via: "password"; state: LegacyState };

const RECONNECT = "Faturalar › Paraşüt bağlantısı'ndan hesabı bağla.";

function usable(c: Candidate): boolean {
  return c.via === "oauth" ? c.state.connected : c.state.available;
}

function chosen(c: Candidate): AccessChoice {
  return c.via === "oauth"
    ? {
        ok: true,
        via: "oauth",
        branch: c.state.branch,
        companyId: c.state.companyId,
      }
    : { ok: true, via: "password", companyId: c.state.companyId };
}

function noWayIn(input: AccessInput): AccessChoice {
  const missing = input.legacyMissing ?? [];
  return {
    ok: false,
    reason: "not_connected",
    message: `Paraşüt hesabı bağlı değil. ${RECONNECT}${
      missing.length > 0 && missing.length < 5
        ? ` (Eski şifreli giriş için eksik değişken: ${missing.join(", ")}.)`
        : ""
    }`,
  };
}

export function chooseAccess(input: AccessInput): AccessChoice {
  const find = (branch: string) =>
    input.connections.find((c) => c.branch === branch) ?? null;
  const own = input.branch !== input.home ? find(input.branch) : null;
  const home = find(input.home);
  const candidates: Candidate[] = [];
  if (own) candidates.push({ via: "oauth", state: own });
  if (home) candidates.push({ via: "oauth", state: home });
  candidates.push({ via: "password", state: input.legacy });

  if (input.bound) {
    // Rows from before the column were all made with the account of the
    // day: the password login's company, which the home branch connects.
    const company = input.bound.companyId || input.legacy.companyId;
    const pool = input.bound.companyId
      ? candidates
      : candidates.filter(
          (c) => !(c.via === "oauth" && c.state.branch !== input.home),
        );
    if (!company) {
      const first = pool.find(usable);
      return first ? chosen(first) : noWayIn(input);
    }
    const match = pool.find((c) => usable(c) && c.state.companyId === company);
    if (match) return chosen(match);
    return {
      ok: false,
      reason: "company_gone",
      message: `Bu faturanın kaydı Paraşüt'te ${company} numaralı firmada; o firmanın bağlantısı yok. ${RECONNECT}`,
    };
  }

  // The nearest account that typed its own settings but has no session
  // says which company the invoice is meant for: past it, only an account
  // of that same company will do.
  let meant: ConnectionState | null = null;
  for (const c of candidates) {
    if (usable(c)) {
      if (!meant || c.state.companyId === meant.companyId) return chosen(c);
    } else if (c.via === "oauth" && c.state.configured && !meant) {
      meant = c.state;
    }
  }
  if (!meant) return noWayIn(input);
  return {
    ok: false,
    reason: "branch_disconnected",
    message: `${branchLabel(meant.branch)} şubesinin Paraşüt hesabı bağlı değil. ${RECONNECT}`,
  };
}

/** How a choice reads on the panel, per branch. */
export function accessLabel(choice: AccessChoice, branch: string): string {
  if (!choice.ok) return choice.message;
  if (choice.via === "password") {
    return "Eski kullanıcı adı ve şifreyle giriş kullanılıyor.";
  }
  return choice.branch === branch
    ? "Kendi bağlantısı kullanılıyor."
    : `${branchLabel(choice.branch)} şubesinin bağlantısı kullanılıyor.`;
}
