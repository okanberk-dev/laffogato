"use server";

import { safeAudit } from "@/lib/admin/audit";
import {
  checkLoginLimit,
  clientIp,
  recordLoginFailure,
} from "@/lib/admin/rate-limit";
import { isActiveBarista } from "@/lib/admin/staff-members";
import { getActiveCustomer } from "@/lib/customer/auth";
import { isDbUnreachable } from "@/lib/db/health";
import {
  redeemCounterToken,
  type CounterRedeemError,
} from "@/lib/mobile/counter";
import { staffStampSchema } from "@/lib/mobile/staff-schema";

/**
 * The barista panel's one action (/barista, 19 Ara 2026).
 *
 * The barista is the same member account the app knows as a barista
 * (`staff_members`, granted on /admin/kullanicilar; `/me.staff.till`), signed
 * in on the site with the member's own cookie. Every check of the app's
 * `POST /api/mobile/v1/staff/stamp` (docs/API-MOBILE.md §21) runs here in the
 * same order, against the same shared library:
 *
 *   session → e-mail verified → active barista → body → rate limit → scan
 *
 * The page's own checks do NOT protect this: a Server Action is a public POST
 * endpoint (CLAUDE.md rule 27), so it opens the session and the grant again
 * for itself. A member without the grant learns nothing about the code they
 * sent: the body is not read before the grant is.
 *
 * The scan itself is `redeemCounterToken`, the till's own function: a token
 * lives 120 s, burns once, gives 1-5 stamps, and the barista's own code is
 * refused before it is burned (`refuseOwner`). The rate limit is the app's
 * (`staff-stamp`, per IP and barista), so a barista guessing codes on the
 * site and in the app spends one budget.
 */

export type BaristaStampCode =
  | "signed_out"
  | "email_unverified"
  | "not_staff"
  | "invalid_request"
  | "rate_limited"
  | "unavailable"
  | "failed"
  | "partial"
  | CounterRedeemError;

export interface BaristaStampInput {
  kind: string;
  value: string;
  stamps: number;
}

export interface BaristaStampReceipt {
  /** The member's name; empty when the account has none. */
  name: string;
  /** The masked address, as the till prints it. */
  memberLabel: string;
  code: string;
  stampsGiven: number;
  stamps: number;
  stampTarget: number;
  rewardsReady: number;
}

export interface BaristaStampState {
  result?: BaristaStampReceipt;
  error?: string;
  code?: BaristaStampCode;
  /**
   * Something may have been given (the code burned, stamps sent) before the
   * failure: the screen treats the scan as spent and waits for "Sıradaki".
   */
  partial?: boolean;
}

const MSG = {
  signedOut: "Oturumun kapanmış. Barista paneline yeniden giriş yap.",
  unverified:
    "Damga verebilmek için önce e-postanı doğrula. Doğrulama bağlantısı gelen kutunda.",
  notStaff: "Bu hesabın kasa yetkisi yok. Yetkiyi panelden yönetici verir.",
  rateLimited: (s: number) =>
    `Çok fazla bulunamayan kod okuttun. ${s} saniye sonra tekrar dene.`,
  notFound: "Kod bulunamadı. Üyeden kartını yeniden açmasını iste.",
  dbDown: "Veritabanına şu an ulaşılamıyor. Kısa süre içinde tekrar dene.",
  failed: "Damga verilemedi. Bağlantını kontrol edip tekrar dene.",
} as const;

function refuse(code: BaristaStampCode, error: string): BaristaStampState {
  return { code, error };
}

export async function baristaStampAction(
  input: BaristaStampInput,
): Promise<BaristaStampState> {
  try {
    const barista = await getActiveCustomer();
    if (!barista) return refuse("signed_out", MSG.signedOut);
    // A grant is keyed by address; an unconfirmed sign-up must not be able
    // to borrow a barista's address and the till along with it.
    if (!barista.emailVerified) {
      return refuse("email_unverified", MSG.unverified);
    }
    if (!(await isActiveBarista(barista.email))) {
      return refuse("not_staff", MSG.notStaff);
    }

    const body = staffStampSchema.safeParse({
      kind: input?.kind,
      value: typeof input?.value === "string" ? input.value : "",
      stamps: input?.stamps,
    });
    if (!body.success) {
      return refuse(
        "invalid_request",
        body.error.issues[0]?.message ?? "İstek okunamadı.",
      );
    }

    const ip = await clientIp();
    const limit = await checkLoginLimit("staff-stamp", ip, barista.email);
    if (limit.blocked) {
      return refuse("rate_limited", MSG.rateLimited(limit.retryAfterSeconds));
    }

    const { kind, value, stamps } = body.data;
    const result = await redeemCounterToken({
      kind,
      value,
      stamps,
      actor: barista.email,
      note: "Site",
      refuseOwner: barista.email,
    });

    if (!result.ok) {
      if (result.error === "partial") {
        // The code is burned and stamps were sent: "Tekrar dene" would answer
        // "already used" on the QR.
        console.error("[barista] scan stopped after stamping", result.cause);
        await safeAudit({
          action: "update",
          entity: "counter_token",
          entityId: result.code || result.memberLabel,
          payload: {
            kind,
            stamps: result.stampsWritten,
            asked: result.stampsAsked,
            partial: true,
            via: "web",
          },
          actor: barista.email,
        });
        return { code: "partial", error: result.message, partial: true };
      }
      // Only a code that matched nothing is what guessing looks like.
      if (result.error === "not_found") {
        await recordLoginFailure("staff-stamp", ip, barista.email);
      }
      return refuse(
        result.error,
        result.error === "not_found" ? MSG.notFound : result.message,
      );
    }

    const { redemption } = result;
    // The stamps are already written: a failed audit row must not turn them
    // into an error the barista retries into "already used".
    await safeAudit({
      action: "update",
      entity: "counter_token",
      entityId: redemption.code || redemption.memberLabel,
      payload: { kind, stamps: redemption.stampsGiven, via: "web" },
      actor: barista.email,
    });

    return {
      result: {
        name: redemption.name,
        memberLabel: redemption.memberLabel,
        code: redemption.code,
        stampsGiven: redemption.stampsGiven,
        stamps: redemption.loyalty.stamps,
        stampTarget: redemption.loyalty.stampTarget,
        rewardsReady: redemption.loyalty.rewardsReady,
      },
    };
  } catch (err) {
    // `redeemCounterToken` answers a failure after the burn as `partial`
    // rather than throwing it (above), and the audit after the stamps never
    // throws (`safeAudit`): a throw that reaches here left nothing given,
    // as at the panel till.
    if (isDbUnreachable(err)) return refuse("unavailable", MSG.dbDown);
    console.error("[barista] stamp failed", err);
    return refuse("failed", MSG.failed);
  }
}
