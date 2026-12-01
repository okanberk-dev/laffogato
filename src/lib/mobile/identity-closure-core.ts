import type { IdentityDeletion } from "@/lib/supabase/admin";

/**
 * Which Supabase identity an account closure deletes, and what the closed row
 * records about it. Pure rules, no database: `deleteMe` (`./me`) applies them.
 *
 * The identity still holds the member's e-mail and name, so KVKK wants it gone
 * with the account. Two ids can name it:
 *
 * - the one on the member row (`customers."supabaseUserId"`), written by the
 *   bridge (`ensureCustomerForSupabaseUser`) or the one-time link attempt;
 * - the bearer's, which only the app's `DELETE /me` has: the request carries a
 *   token Supabase has just verified, so its user IS the member's identity
 *   whether or not the row remembers it.
 *
 * Rule: the row's id wins when there is one (what deleteMe always did); the
 * bearer's is the fallback for a row with no link. The two are never both
 * deleted (see `differs`). The panel's "Hesabı sil" has no bearer and keeps
 * its old behaviour.
 */
export interface IdentityClosurePlan {
  /** The Supabase user to delete; "" when there is none to name. */
  target: string;
  /** Where `target` came from. */
  source: "row" | "bearer" | "none";
  /**
   * The row is linked to one identity and the request came from another. Only
   * the row's is deleted: it is the one the account is recorded against, the
   * bridge re-links a row to the bearer on every request (so a difference is a
   * race or a legacy row, not a normal state), and deleting a second,
   * unrecorded identity cannot be undone and leaves no closed-row record to
   * refuse it should that delete fail. Reported without any id.
   */
  differs: boolean;
  /**
   * The id to write on the closed row in the same statement that closes it;
   * "" leaves the column alone. Set only for a row with no link and a bearer:
   * if the identity then survives (no service-role key, a failed delete) the
   * closed row is what makes `ensureCustomerForSupabaseUser` refuse that
   * identity (`identityRevoked`) instead of opening a new membership, welcome
   * coupon included, for whoever still knows the password.
   */
  recordOnRow: string;
}

export interface IdentityClosureInput {
  /** The row's `supabaseUserId`; null when it could not be read. */
  rowId: string | null;
  /** The signed-in identity of the request; absent on the panel's closure. */
  bearerId?: string | undefined;
}

export function planIdentityClosure({
  rowId,
  bearerId,
}: IdentityClosureInput): IdentityClosurePlan {
  const bearer = (bearerId ?? "").trim();
  // An unreadable row is not an unlinked one: guessing "never linked" would
  // delete the bearer's identity and overwrite a link we could not see.
  if (rowId === null) {
    return { target: "", source: "none", differs: false, recordOnRow: "" };
  }
  const row = rowId.trim();
  if (row) {
    return {
      target: row,
      source: "row",
      differs: bearer !== "" && bearer !== row,
      recordOnRow: "",
    };
  }
  if (bearer) {
    return {
      target: bearer,
      source: "bearer",
      differs: false,
      recordOnRow: bearer,
    };
  }
  return { target: "", source: "none", differs: false, recordOnRow: "" };
}

/**
 * Whether the id written on the closed row up front goes back to "" because
 * the identity it names is gone. A row that was never linked stays as it was
 * when its identity is deleted, as before; the id stays only while the
 * identity does.
 */
export function shouldClearRecordedId(
  plan: IdentityClosurePlan,
  outcome: IdentityDeletion,
): boolean {
  return plan.recordOnRow !== "" && outcome === "deleted";
}

/**
 * The sentence for the log when no identity was deleted. PII rule: neither an
 * address nor an id, only the reason.
 */
export function identitySkipReason(plan: IdentityClosurePlan): string {
  return plan.target
    ? "neither SUPABASE_SECRET_KEY nor SUPABASE_SERVICE_ROLE_KEY is set, the identity stays in Supabase"
    : "the row was never linked to a Supabase identity and the request named none";
}
