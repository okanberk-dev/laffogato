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
   * Why there is no `target` (`source: "none"`), for the log: the row was
   * never linked and the request named no identity, the row was not there to
   * read, or reading it failed.
   */
  none: "unlinked" | "missing" | "unreadable" | null;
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
   * "" leaves the column alone. Set only for a row that was read and has no
   * link, with a bearer: the closed row is what makes
   * `ensureCustomerForSupabaseUser` refuse that identity (`identityRevoked`)
   * instead of opening a new membership, welcome coupon included, for whoever
   * still knows the password, whether the identity survives (no service-role
   * key, a failed delete) or not. The id is never taken back off the row, as
   * on a linked row today: a deleted user's id refuses nothing that could
   * sign in, while taking it back would open a window (a second DELETE on
   * the same token, a request still in flight on the 60 s token cache) in
   * which the closed row no longer refuses it.
   */
  recordOnRow: string;
}

/** What reading the member row's identity link found. */
export type RowIdentity =
  | { state: "read"; id: string }
  /** No row answered to the address (a closure already ran, or a race). */
  | { state: "missing" }
  | { state: "unreadable" };

export interface IdentityClosureInput {
  row: RowIdentity;
  /** The signed-in identity of the request; absent on the panel's closure. */
  bearerId?: string | undefined;
}

const NO_TARGET = {
  target: "",
  source: "none",
  differs: false,
  recordOnRow: "",
} as const;

export function planIdentityClosure({
  row,
  bearerId,
}: IdentityClosureInput): IdentityClosurePlan {
  const bearer = (bearerId ?? "").trim();
  // Neither a missing nor an unreadable row is an unlinked one: guessing
  // "never linked" would delete the bearer's identity on the strength of a
  // row nobody saw (a second DELETE after the first anonymised it would then
  // be a delete of the identity the first left on the closed row).
  if (row.state === "unreadable") return { ...NO_TARGET, none: "unreadable" };
  if (row.state === "missing") return { ...NO_TARGET, none: "missing" };
  const linked = row.id.trim();
  if (linked) {
    return {
      ...NO_TARGET,
      target: linked,
      source: "row",
      none: null,
      differs: bearer !== "" && bearer !== linked,
    };
  }
  if (bearer) {
    return {
      ...NO_TARGET,
      target: bearer,
      source: "bearer",
      none: null,
      recordOnRow: bearer,
    };
  }
  return { ...NO_TARGET, none: "unlinked" };
}

/**
 * The sentence for the log when no identity was deleted. PII rule: neither an
 * address nor an id, only the reason.
 */
export function identitySkipReason(plan: IdentityClosurePlan): string {
  if (plan.target) {
    return "neither SUPABASE_SECRET_KEY nor SUPABASE_SERVICE_ROLE_KEY is set, the identity stays in Supabase";
  }
  if (plan.none === "unreadable") {
    return "the row's identity link could not be read, so no identity was named";
  }
  if (plan.none === "missing") {
    return "no member row was found at the closure, so no identity was named";
  }
  return "the row was never linked to a Supabase identity and the request named none";
}
