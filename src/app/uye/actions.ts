"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { isDbUnreachable } from "@/lib/db/health";
import { revalidatePath } from "next/cache";

import {
  clearCustomerSession,
  getActiveCustomer,
  setActiveCustomerSession,
} from "@/lib/customer/auth";
import {
  addCustomerAddress,
  changeCustomerPassword,
  createVerificationToken,
  deleteCustomerAddress,
  registerCustomer,
  setCustomerDefaultAddress,
  toggleWishlist,
  updateCustomerAddress,
  updateCustomerProfile,
  updateNotificationPrefs,
  verifyCustomerLogin,
  adoptSupabasePassword,
  checkSitePassword,
  supabaseHoldsLatestPassword,
  type AddressInput,
  type NotificationPrefs,
} from "@/lib/customer/store";
import {
  linkCustomerToSupabase,
  linkIdentityAfterReset,
} from "@/lib/customer/supabase-bridge";
import { safeAudit } from "@/lib/admin/audit";
import {
  DELETION_REQUEST_PATH,
  deletionDayLabel,
  deletionDeadline,
  deletionMailKey,
  normalizeDeletionReason,
} from "@/lib/customer/deletion-request-core";
import {
  openDeletionRequest,
  withdrawDeletionRequest,
} from "@/lib/customer/deletion-request";
import {
  logMemberMail,
  notifyStaffOfDeletionRequest,
} from "@/lib/email/account-deletion-notice";
import { sendDeletionRequestReceivedEmail } from "@/lib/email/send";
import { RESET_PATH, RESET_TOKEN_COOKIE } from "@/lib/customer/reset-link";
import { ensureCustomerForSupabaseUser } from "@/lib/customer/supabase-bridge";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendVerificationEmail } from "@/lib/email/send";
import {
  subscribeNewsletter,
  unsubscribeNewsletterByEmail,
} from "@/lib/newsletter/store";
import { SITE } from "@/lib/seo/site";
import { sameSitePath } from "@/lib/http/same-site-path";
import { isActiveBarista } from "@/lib/admin/staff-members";
import { memberHomePath } from "@/lib/barista/landing";
import {
  clearLoginLimit,
  reserveLoginAttempt,
  clientIp,
} from "@/lib/admin/rate-limit";
import {
  createPasswordResetToken,
  resetPasswordWithToken,
} from "@/lib/customer/store";
import { sendPasswordResetEmail } from "@/lib/email/send";

function verifyUrl(token: string): string {
  return `${SITE.url}/uye/dogrula?token=${encodeURIComponent(token)}`;
}

function resetUrl(token: string): string {
  return `${SITE.url}/uye/sifre-sifirla?token=${encodeURIComponent(token)}`;
}

export type ForgotPasswordState = { error?: string; message?: string };

/**
 * Starts a password reset.
 *
 * Always answers the same way, whether or not the address has an account:
 * anything else turns the form into a membership oracle. Rate-limited on the
 * durable counter so it cannot be used to mail-bomb someone either.
 */
export async function requestPasswordResetAction(
  _prev: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  const SAME_ANSWER =
    "Bu adrese kayıtlı bir hesap varsa, sıfırlama bağlantısını gönderdik. Gelen kutunu ve spam klasörünü kontrol et.";
  if (!email || !email.includes("@")) {
    return { error: "Geçerli bir e-posta adresi gir." };
  }

  // Two budgets, both counted before anything is looked up or sent, and both
  // counted whether or not the address has an account (so the refusal says
  // nothing about membership): one per SENDER, so a script cannot mail a list
  // of strangers, and one per ADDRESS from anywhere, so rotating source
  // addresses cannot flood one inbox. The old check-then-record pair let a
  // parallel burst through before the first failure was written.
  const ip = await clientIp();
  const perSender = await reserveLoginAttempt("password-reset-ip", ip, "*");
  const limit = perSender.blocked
    ? perSender
    : await reserveLoginAttempt("password-reset", "*", email);
  if (limit.blocked) {
    return { error: tooManyRequests(limit.retryAfterSeconds) };
  }

  try {
    const request = await createPasswordResetToken(email);
    if (request) {
      await sendPasswordResetEmail(
        request.email,
        request.name,
        resetUrl(request.token),
      );
    }
  } catch (err) {
    if (isDbUnreachable(err)) return { error: DB_DOWN_MESSAGE };
    // A mail failure must not reveal that the address exists either.
    console.error("[uye] password reset request failed", err);
  }
  return { message: SAME_ANSWER };
}

/** The refusal for a mail-sending form that hit its budget. */
function tooManyRequests(retryAfterSeconds: number): string {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return minutes > 1
    ? `Çok fazla istek. ${minutes} dakika sonra tekrar dene.`
    : `Çok fazla istek. ${retryAfterSeconds} saniye sonra tekrar dene.`;
}

export type ResetPasswordState = { error?: string; message?: string };

export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("passwordConfirm") ?? "");
  if (password !== confirm) return { error: "Şifreler eşleşmiyor." };

  let result;
  try {
    result = await resetPasswordWithToken(token, password);
  } catch (err) {
    if (!isDbUnreachable(err)) throw err;
    return { error: DB_DOWN_MESSAGE };
  }
  if (!result.ok) return { error: result.error };

  // The reset above mirrors the new password only to an identity the row is
  // already linked to. A row the one-time link attempt never managed to link
  // would otherwise keep the OLD password opening the app, so find that
  // identity by the address the member has just proved they read, link it and
  // write the password there as well. Inert without the service-role key, and
  // never allowed to undo a reset that has already happened.
  try {
    await linkIdentityAfterReset(result.email, password);
  } catch (err) {
    console.error("[uye] identity link after reset failed", err);
  }

  // The token is spent; drop the copy the proxy parked for the reset page.
  // Best-effort: it is dead either way and expires within the hour.
  try {
    (await cookies()).delete({ name: RESET_TOKEN_COOKIE, path: RESET_PATH });
  } catch (err) {
    console.error("[uye] reset cookie cleanup failed", err);
  }

  // Signed in straight away: they have just proved control of the address and
  // chosen a new password, so a second login form would be busywork. A
  // barista lands on the barista panel, as after any sign-in.
  await setActiveCustomerSession(result.email);
  redirect(await memberHomePath(result.email));
}

export type RegisterFormState = {
  error?: string;
  values?: {
    email?: string;
    name?: string;
    phone?: string;
    acceptedTerms?: boolean;
    marketing?: boolean;
    newsletter?: boolean;
  };
};

const DB_DOWN_MESSAGE =
  "Hesap servisimize şu an ulaşamıyoruz. Kısa süre içinde tekrar dener misin?";

export async function registerAction(
  _prev: RegisterFormState,
  formData: FormData,
): Promise<RegisterFormState> {
  const email = String(formData.get("email") ?? "");
  const name = String(formData.get("name") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const acceptedTerms = formData.get("acceptedTerms") === "on";
  const marketing = formData.get("marketing") === "on";
  const newsletter = formData.get("newsletter") === "on";
  const values = { email, name, phone, acceptedTerms, marketing, newsletter };

  if (password !== passwordConfirm) {
    return { error: "Şifreler eşleşmiyor.", values };
  }
  if (!acceptedTerms) {
    return {
      error:
        "Devam etmek için kullanım şartları ve gizlilik politikasını kabul etmelisin.",
      values,
    };
  }

  // Every sign-up mails a link to the typed address and opens a Supabase
  // identity, and a refused one tells whether that address has an account:
  // counted per sender before any of it happens.
  const limit = await reserveLoginAttempt("register-ip", await clientIp(), "*");
  if (limit.blocked) {
    return { error: tooManyRequests(limit.retryAfterSeconds), values };
  }

  let result;
  try {
    result = await registerCustomer({
      email,
      name,
      phone,
      password,
      acceptedTerms,
      marketing,
      newsletter,
    });
  } catch (err) {
    if (!isDbUnreachable(err)) throw err;
    return { error: DB_DOWN_MESSAGE, values };
  }
  if (!result.ok) {
    return { error: result.error, values };
  }
  // Newsletter opt-in also lands in the subscriber list (best-effort).
  if (newsletter) {
    try {
      // The signup form's own opt-in checkbox is the consent; the record
      // names the moment and the origin, which is what has to be provable.
      // The address is not proven yet, so the request is stored PENDING
      // (double opt-in) and becomes a subscription when the member verifies
      // it with the link sent below - no second mail.
      await subscribeNewsletter(
        result.customer.email,
        result.customer.name,
        "register",
        { at: new Date().toISOString(), ip: await clientIp() },
        { confirmed: false },
      );
    } catch {
      // non-fatal - the account + notificationPrefs already captured the intent
    }
  }
  // Send the verification e-mail (best-effort; link is logged if no provider).
  await sendVerificationEmail(
    result.customer.email,
    result.customer.name,
    verifyUrl(result.verifyToken),
  );
  // Shared membership: the same e-mail + password also opens the app. A
  // Supabase refusal is logged and never blocks the site sign-up; the site's
  // own verification e-mail above keeps going out regardless.
  try {
    await linkCustomerToSupabase({
      email: result.customer.email,
      password,
      name: result.customer.name,
    });
  } catch (err) {
    console.error("[uye] supabase link after register failed", err);
  }
  await setActiveCustomerSession(result.customer.email);
  redirect("/uye/hesap?verify=sent");
}

export type ResendState = { error?: string; message?: string };

/** Re-sends the verification e-mail to the logged-in (unverified) customer. */
export async function resendVerificationAction(
  _prev: ResendState,
  _formData: FormData,
): Promise<ResendState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Önce giriş yap." };
  if (current.emailVerified) return { message: "E-postan zaten doğrulanmış." };
  // An account can be registered with somebody else's address; without a
  // budget this button re-sent to that inbox for as long as it was pressed.
  const limit = await reserveLoginAttempt("verify-resend", "*", current.email);
  if (limit.blocked) return { error: tooManyRequests(limit.retryAfterSeconds) };
  const result = await createVerificationToken(current.email);
  if (!result.ok) {
    return result.alreadyVerified
      ? { message: "E-postan zaten doğrulanmış." }
      : { error: result.error };
  }
  const sent = await sendVerificationEmail(
    result.email,
    result.name,
    verifyUrl(result.token),
  );
  // Saying "gönderildi" when it was not is how a member ends up refreshing an
  // inbox for an hour. Unlike the sign-up and reset paths there is no reason
  // to be vague here: they are signed in, so the answer reveals nothing.
  return sent
    ? { message: "Doğrulama bağlantısı e-postana gönderildi." }
    : {
        error:
          "E-posta şu an gönderilemiyor. Kısa süre içinde tekrar dener misin?",
      };
}

export type LoginFormState = {
  error?: string;
  values?: { email?: string };
};

/** The refusal text for a failed login whose attempt was already counted. */
function loginFailureMessage(
  limit: { remaining: number },
  base: string,
): string {
  return limit.remaining === 0
    ? `${base} Çok fazla başarısız deneme - bir süre sonra tekrar dene.`
    : base;
}

export async function loginAction(
  _prev: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  // Customer login had no limit at all: an attacker could try passwords
  // against a member's address as fast as the server would answer, and the
  // account holds their order history, addresses and phone number.
  const ip = await clientIp();
  let sessionEmail: string;
  try {
    // Counted BEFORE the password is checked (reserveLoginAttempt), so a
    // burst sent in parallel cannot get more guesses than the cap.
    // The address's budget across every account goes first: per account
    // alone, one address could try a leaked e-mail/password list one
    // account at a time and never meet a limit.
    const perAddress = await reserveLoginAttempt("customer-login-ip", ip, "*");
    const limit = perAddress.blocked
      ? perAddress
      : await reserveLoginAttempt("customer-login", ip, email);
    if (limit.blocked) {
      return {
        error: `Çok fazla başarısız deneme. ${limit.retryAfterSeconds} saniye sonra tekrar dene.`,
        values: { email },
      };
    }

    // Supabase first (docs/AUTH-BRIDGE.md): the same credentials the app uses.
    // On success the server client has already written the session cookies;
    // the site's own signed cookie is set below exactly as before.
    const viaSupabase = await signInWithSupabase(email, password);
    let supabaseSession = "";
    if (viaSupabase.ok) {
      const linked = await ensureCustomerForSupabaseUser(viaSupabase.user);
      if (linked.ok) {
        // Which copy of the password is the newer one?
        //
        // Not answerable from the two values, so the row carries the answer:
        // `passwordMirroredAt` is stamped when a password written HERE was
        // confirmed written to Supabase, and emptied when it was not. Set, it
        // means Supabase cannot be holding anything older than this row - so a
        // disagreement can only be the APP having moved, and taking Supabase's
        // word is right. Unset, this site's copy may be the newer one and
        // adopting would hand the account back to a password the member has
        // already replaced.
        const agree = await checkSitePassword(linked.customer.email, password);
        if (agree === "mismatch") {
          if (await supabaseHoldsLatestPassword(linked.customer.email)) {
            await adoptSupabasePassword(linked.customer.email, password);
          } else {
            await signOutSupabase();
            return {
              error: loginFailureMessage(limit, "E-posta veya şifre hatalı."),
              values: { email },
            };
          }
        }
        supabaseSession = linked.customer.email;
      } else {
        await signOutSupabase();
        if (linked.reason === "account_disabled") {
          return {
            error:
              "Hesabın devre dışı bırakılmış. Lütfen bizimle iletişime geç.",
            values: { email },
          };
        }
        // Unconfirmed at Supabase (or no e-mail there): the bcrypt path below
        // decides, exactly as it did before the bridge existed.
      }
    }
    // A refusal from Supabase is FINAL for a member whose latest password is
    // known to be there. Falling through to bcrypt would otherwise accept a
    // password Supabase has just replaced - which is the whole of what an
    // app-side reset is supposed to have destroyed. An unreachable auth server
    // is not a refusal and still falls through: locking every member out of
    // the site during a Supabase outage is the worse failure.
    if (
      !viaSupabase.ok &&
      viaSupabase.answered &&
      (await supabaseHoldsLatestPassword(email))
    ) {
      return {
        error: loginFailureMessage(limit, "E-posta veya şifre hatalı."),
        values: { email },
      };
    }

    if (supabaseSession) {
      sessionEmail = supabaseSession;
    } else {
      // Not a Supabase member (yet), wrong password there, or the address is
      // unconfirmed there: the bcrypt path is unchanged.
      const result = await verifyCustomerLogin({ email, password });
      if (!result.ok) {
        return {
          error: loginFailureMessage(limit, result.error),
          values: { email },
        };
      }
      sessionEmail = result.customer.email;
      // The password was just proven: give this legacy member a Supabase
      // account with it, once. Never blocks the login.
      try {
        await linkCustomerToSupabase({
          email: sessionEmail,
          password,
          name: result.customer.name,
        });
      } catch (err) {
        if (isDbUnreachable(err)) throw err;
        console.error("[uye] supabase link after login failed", err);
      }
    }
    await clearLoginLimit("customer-login", ip, email);
  } catch (err) {
    // Only the redirect below may throw past this point; a database outage
    // becomes a message on the form rather than an error page.
    if (!isDbUnreachable(err)) throw err;
    return { error: DB_DOWN_MESSAGE, values: { email } };
  }
  await setActiveCustomerSession(sessionEmail);
  // The checkout and the karaoke page send a signed-out visitor here with
  // `?next=`; landing them on the account page instead dropped them out of
  // the purchase they had started. With no `?next=`, a barista (the app's
  // `/me.staff.till`, `staff_members`) lands on the barista panel, everyone
  // else on the account page (`memberHomePath`).
  redirect(
    sameSitePath(formData.get("next")) ?? (await memberHomePath(sessionEmail)),
  );
}

type SupabaseSignIn =
  | {
      ok: true;
      user: {
        id: string;
        email?: string;
        email_confirmed_at?: string;
        user_metadata: Record<string, unknown>;
      };
    }
  /**
   * `answered` distinguishes "Supabase said no" from "Supabase said nothing".
   * They used to collapse into the same `{ok:false}`, which is fine while the
   * bcrypt path is a free second opinion - and wrong once a refusal from
   * Supabase has to be final for members whose identity lives there.
   */
  | { ok: false; answered: boolean };

/**
 * `signInWithPassword` against the shared Supabase project. A refused
 * credential and an unreachable auth server are both failures here, but they
 * are not the same failure: only the first is an answer. Only the second is
 * logged - a wrong password is not an incident.
 */
async function signInWithSupabase(
  email: string,
  password: string,
): Promise<SupabaseSignIn> {
  if (!email.trim() || !password) return { ok: false, answered: false };
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      const status = error?.status;
      if (status === undefined || status === 0 || status >= 500) {
        console.error(
          `[uye] supabase sign-in unavailable: ${error?.message ?? "no user"}`,
        );
      }
      // 4xx is Supabase answering: wrong password, unconfirmed address, no
      // such user. Anything else - no status, 0, 5xx - is it not answering.
      const answered = status !== undefined && status !== 0 && status < 500;
      return { ok: false, answered };
    }
    return { ok: true, user: data.user };
  } catch (err) {
    console.error("[uye] supabase sign-in threw", err);
    return { ok: false, answered: false };
  }
}

/**
 * Best-effort: clears the Supabase cookies THIS browser holds; never throws.
 *
 * `scope: "local"` is the whole of it. supabase-js defaults to `global`, which
 * revokes every refresh token the member has anywhere - so signing out of the
 * website also signed them out of their phone, and the two calls on the failed
 * login path did it to someone who had not signed in at all. A stale password
 * that Supabase still accepts (the app-reset case) reaches that branch, which
 * makes it a way to knock a member off their phone by failing a login.
 *
 * The app has always scoped its own sign-outs (`lafmobil ·
 * src/lib/supabase/session.ts`); this side had not, and the comment above it
 * described local behaviour the code did not have.
 */
async function signOutSupabase(): Promise<void> {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut({ scope: "local" });
  } catch (err) {
    console.error("[uye] supabase sign-out failed", err);
  }
}

/**
 * Who the header's account menu is talking to. Reads only the caller's own
 * session and returns only whether there is one and its first name - the
 * menu needs nothing else, and this is a public POST endpoint (rule 27).
 */
export async function accountMenuStateAction(): Promise<{
  signedIn: boolean;
  firstName: string;
  /** The caller's own account holds the till: the menu shows the panel. */
  barista: boolean;
}> {
  const c = await getActiveCustomer();
  if (!c) return { signedIn: false, firstName: "", barista: false };
  let barista = false;
  try {
    barista = await isActiveBarista(c.email);
  } catch (err) {
    // The menu still opens; the panel is one sign-in away.
    if (!isDbUnreachable(err)) console.error("[uye] staff row unread", err);
  }
  return {
    signedIn: true,
    firstName: (c.name || "").trim().split(/\s+/)[0] ?? "",
    barista,
  };
}

export async function logoutAction(): Promise<void> {
  // Both sessions go: the site's signed cookie and the Supabase one, so the
  // next visit does not silently sign the member back in through the proxy.
  await signOutSupabase();
  await clearCustomerSession();
  redirect("/");
}

// ─── Google sign-in: the new member's consent (docs/AUTH-BRIDGE.md §7) ────

export type GoogleConsentState = {
  error?: string;
  values?: { marketing?: boolean };
};

/**
 * Opens the membership of someone who came in with Google for the first
 * time (`/uye/google/onay`).
 *
 * The return route left them half-way on purpose: a Supabase session in the
 * cookies, no member row and no site cookie, because an account is opened
 * only with the agreement's tick (`registerAction`, the app's sign-up) and
 * Google's consent screen is Google's. This is the tick.
 *
 * The consent instants go into the Supabase user's metadata first, the same
 * keys the app's sign-up writes (`terms_accepted_at`, `marketing_consent_at`),
 * so the bridge copies them onto the new row whichever surface the member
 * uses next, and the app does not ask again. Then the bridge creates the row
 * with this request's IP in the consent history (`site-google`) and the
 * site's cookie is set, exactly as after a password sign-in.
 *
 * The session is re-read here, not trusted from the page: a public POST
 * endpoint (rule 27) must find its own Supabase user or do nothing.
 */
export async function completeGoogleSignUpAction(
  _prev: GoogleConsentState,
  formData: FormData,
): Promise<GoogleConsentState> {
  const acceptedTerms = formData.get("acceptedTerms") === "on";
  const marketing = formData.get("marketing") === "on";
  const next = sameSitePath(formData.get("next"));
  const values = { marketing };
  if (!acceptedTerms) {
    return {
      error: "Üyeliğini açmak için kullanım şartlarını okuyup kabul etmelisin.",
      values,
    };
  }

  let sessionEmail = "";
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.email) {
      return {
        error:
          "Google oturumunun süresi doldu. Giriş sayfasından yeniden dene.",
        values,
      };
    }
    const now = new Date().toISOString();
    const { data: updated, error: updateError } =
      await supabase.auth.updateUser({
        data: {
          terms_accepted_at: now,
          marketing_consent_at: marketing ? now : "",
        },
      });
    if (updateError || !updated.user) {
      console.error(
        `[uye/google] consent write refused: ${updateError?.message ?? "no user"}`,
      );
      return {
        error: "Onayın kaydedilemedi. Biraz sonra yeniden dene.",
        values,
      };
    }
    const linked = await ensureCustomerForSupabaseUser(
      updated.user,
      "site-google",
    );
    if (!linked.ok) {
      await signOutSupabase();
      return {
        error:
          linked.reason === "account_disabled"
            ? "Hesabın devre dışı bırakılmış. Lütfen bizimle iletişime geç."
            : "Üyeliğin açılamadı. Biraz sonra yeniden dene.",
        values,
      };
    }
    sessionEmail = linked.customer.email;
  } catch (err) {
    if (!isDbUnreachable(err)) throw err;
    return { error: DB_DOWN_MESSAGE, values };
  }
  await setActiveCustomerSession(sessionEmail);
  redirect(next ?? (await memberHomePath(sessionEmail)));
}

/**
 * "Vazgeç" on the consent page: the Supabase session the Google return left
 * behind goes (local scope), and nothing was created here. The Supabase user
 * itself stays - it holds no member data, and the next Google sign-in with
 * that account comes back to the consent page.
 */
export async function cancelGoogleSignUpAction(): Promise<void> {
  await signOutSupabase();
  redirect("/uye/giris");
}

export type UpdateProfileState = {
  error?: string;
  message?: string;
};

export async function updateProfileAction(
  _prev: UpdateProfileState,
  formData: FormData,
): Promise<UpdateProfileState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş." };
  const name = String(formData.get("name") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const birthday = String(formData.get("birthday") ?? "");
  const updated = await updateCustomerProfile(current.email, {
    name,
    phone,
    birthday,
  });
  if (!updated) return { error: "Güncellenemedi." };
  revalidatePath("/uye/hesap", "layout");
  return { message: "Bilgilerin güncellendi." };
}

export type PasswordFormState = { error?: string; message?: string };

export async function changePasswordAction(
  _prev: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş." };
  const currentPw = String(formData.get("currentPassword") ?? "");
  const newPw = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("newPasswordConfirm") ?? "");
  if (newPw !== confirm) return { error: "Yeni şifreler eşleşmiyor." };
  // The current password is checked here, so this form is a password oracle
  // for whoever holds the session - a cookie lifted from a shared computer
  // could guess it without limit (and learn a password the member may use
  // elsewhere), each guess also a Supabase sign-in from our servers for an
  // app member. It shares the login form's budget.
  const ip = await clientIp();
  const limit = await reserveLoginAttempt("customer-login", ip, current.email);
  if (limit.blocked) {
    return {
      error: `Çok fazla başarısız deneme. ${limit.retryAfterSeconds} saniye sonra tekrar dene.`,
    };
  }
  const result = await changeCustomerPassword(current.email, currentPw, newPw);
  if (!result.ok) return { error: result.error };
  await clearLoginLimit("customer-login", ip, current.email);
  // The mirror lives in `changeCustomerPassword` now, with the service role
  // and a record of whether it landed. It used to be here, conditional on this
  // browser holding a Supabase session - so the same change mirrored or not
  // depending on how the member happened to have signed in, and nothing wrote
  // down which had happened.
  // The change invalidates every cookie issued against the old password,
  // including this browser's - so re-issue one for the person who just did it.
  await setActiveCustomerSession(current.email);
  return {
    message: "Şifren güncellendi. Diğer cihazlardaki oturumların kapatıldı.",
  };
}

// ─── Address actions ──────────────────────────────────────────────────────

function readAddress(formData: FormData): AddressInput {
  return {
    label: String(formData.get("label") ?? ""),
    recipientName: String(formData.get("recipientName") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    line1: String(formData.get("line1") ?? ""),
    line2: String(formData.get("line2") ?? ""),
    district: String(formData.get("district") ?? ""),
    city: String(formData.get("city") ?? ""),
    zip: String(formData.get("zip") ?? ""),
    isDefault:
      formData.get("isDefault") === "on" ||
      formData.get("isDefault") === "true",
  };
}

export type AddressFormState = { error?: string; message?: string };

export async function createAddressAction(
  _prev: AddressFormState,
  formData: FormData,
): Promise<AddressFormState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş." };
  const result = await addCustomerAddress(current.email, readAddress(formData));
  if (!result.ok) return { error: result.error };
  revalidatePath("/uye/hesap", "layout");
  redirect("/uye/hesap/adreslerim");
}

export async function updateAddressAction(
  addressId: string,
  _prev: AddressFormState,
  formData: FormData,
): Promise<AddressFormState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş." };
  const result = await updateCustomerAddress(
    current.email,
    addressId,
    readAddress(formData),
  );
  if (!result.ok) return { error: result.error };
  revalidatePath("/uye/hesap", "layout");
  redirect("/uye/hesap/adreslerim");
}

export async function deleteAddressAction(formData: FormData): Promise<void> {
  const current = await getActiveCustomer();
  if (!current) return;
  const addressId = String(formData.get("addressId") ?? "");
  if (!addressId) return;
  await deleteCustomerAddress(current.email, addressId);
  revalidatePath("/uye/hesap", "layout");
}

export async function setDefaultAddressAction(
  formData: FormData,
): Promise<void> {
  const current = await getActiveCustomer();
  if (!current) return;
  const addressId = String(formData.get("addressId") ?? "");
  if (!addressId) return;
  await setCustomerDefaultAddress(current.email, addressId);
  revalidatePath("/uye/hesap", "layout");
}

// ─── Wishlist actions ─────────────────────────────────────────────────────

export async function toggleWishlistAction(formData: FormData): Promise<void> {
  const current = await getActiveCustomer();
  if (!current) {
    redirect("/uye/giris");
  }
  const productId = String(formData.get("productId") ?? "");
  if (!productId) return;
  await toggleWishlist(current.email, productId);
  revalidatePath("/uye/hesap", "layout");
  revalidatePath("/", "layout");
  // `back` is a form field - only a path on this site is followed.
  redirect(sameSitePath(formData.get("back")) ?? "/uye/hesap/favorilerim");
}

// ─── Notification preferences ─────────────────────────────────────────────

export type NotificationFormState = { error?: string; message?: string };

export async function updateNotificationsAction(
  _prev: NotificationFormState,
  formData: FormData,
): Promise<NotificationFormState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş." };
  const prefs: NotificationPrefs = {
    orderUpdates: formData.get("orderUpdates") === "on",
    marketing: formData.get("marketing") === "on",
    newsletter: formData.get("newsletter") === "on",
  };
  const updated = await updateNotificationPrefs(current.email, prefs);
  if (!updated) return { error: "Güncellenemedi." };
  // Keep the marketing newsletter list in sync with the member's toggle.
  try {
    if (prefs.newsletter) {
      // A verified member subscribes on the spot; an unverified one is
      // stored pending until they verify (double opt-in).
      await subscribeNewsletter(
        current.email,
        current.name,
        "account",
        { at: new Date().toISOString(), ip: await clientIp() },
        { confirmed: current.emailVerified },
      );
    } else {
      await unsubscribeNewsletterByEmail(current.email);
    }
  } catch {
    // non-fatal
  }
  revalidatePath("/uye/hesap", "layout");
  return { message: "Tercihlerin kaydedildi." };
}

// ─── Account deletion request ─────────────────────────────────────────────

export interface DeletionRequestState {
  error?: string;
  message?: string;
}

/**
 * Asks the team to delete the member's account (`/uye/hesap/sil`).
 *
 * The site no longer deletes on the member's click (operator, 18 Eki 2026:
 * "hesabı silme sadece bize ulaşarak olsun"). This stores the request on
 * the member's row, mails the team and the member, and writes an audit
 * row; an owner or manager then closes the account from the panel with
 * the same `deleteMe` the app's DELETE /me runs, within the thirty days
 * KVKK m.13/2 allows. The app keeps its own immediate deletion (Apple
 * 5.1.1(v)); nothing here touches /api/mobile/v1.
 *
 * Once: a second press while a request is open stores nothing and mails
 * nobody (`openDeletionRequest` is one compare-and-set). The box "Hesabımın
 * silinmesini istiyorum" is required here, not only in the form, because
 * this export is a public POST endpoint (rule 27). Counted per member
 * before anything is written, like the other mail-sending forms.
 */
export async function requestAccountDeletionAction(
  _prev: DeletionRequestState,
  formData: FormData,
): Promise<DeletionRequestState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş. Yeniden giriş yap." };

  if (formData.get("confirm") !== "on") {
    return {
      error:
        'Talebi göndermek için "Hesabımın silinmesini istiyorum" kutusunu işaretle.',
    };
  }
  const reason = normalizeDeletionReason(formData.get("reason"));
  if (!reason.ok) return { error: reason.error };

  const limit = await reserveLoginAttempt(
    "account-deletion",
    "*",
    current.email,
  );
  if (limit.blocked) return { error: tooManyRequests(limit.retryAfterSeconds) };

  let opened: Awaited<ReturnType<typeof openDeletionRequest>>;
  try {
    opened = await openDeletionRequest(current.email, reason.reason);
  } catch (err) {
    if (isDbUnreachable(err)) return { error: DB_DOWN_MESSAGE };
    throw err;
  }
  if (opened.status === "not_found") {
    return { error: "Hesabın bulunamadı. Yeniden giriş yapıp dene." };
  }

  if (opened.status === "created") {
    const { requestedAt } = opened;
    // The record of the application; the reason's words stay on the row
    // (cleared with it), not in the ten-year log.
    await safeAudit({
      action: "update",
      entity: "customer",
      entityId: current.id,
      actor: "customer",
      payload: {
        deletionRequest: "opened",
        requestedAt,
        withReason: reason.reason !== "",
      },
    });
    await notifyStaffOfDeletionRequest({
      kind: "opened",
      customerId: current.id,
      name: current.name,
      email: current.email,
      requestedAt,
      hasReason: reason.reason !== "",
    });
    const mail = await sendDeletionRequestReceivedEmail(current.email, {
      requestedOn: deletionDayLabel(requestedAt),
      deadline: deletionDayLabel(deletionDeadline(requestedAt)),
      requestUrl: `${SITE.url}${DELETION_REQUEST_PATH}`,
      idempotencyKey: deletionMailKey(current.id, requestedAt, "member"),
    });
    logMemberMail("request", current.id, current.email, mail);
  }

  revalidatePath("/uye/hesap", "layout");
  return {
    message:
      opened.status === "created"
        ? "Silme talebin bize ulaştı. Onay e-postası gönderdik."
        : "Silme talebin zaten bizde.",
  };
}

/**
 * Takes the member's open request back: the account stays as it is.
 * Audited, and the team is told, so nobody closes an account its owner
 * decided to keep. Counted with the request on the same budget.
 */
export async function withdrawAccountDeletionAction(
  _prev: DeletionRequestState,
): Promise<DeletionRequestState> {
  const current = await getActiveCustomer();
  if (!current) return { error: "Oturumun süresi dolmuş. Yeniden giriş yap." };

  const limit = await reserveLoginAttempt(
    "account-deletion",
    "*",
    current.email,
  );
  if (limit.blocked) return { error: tooManyRequests(limit.retryAfterSeconds) };

  let result: Awaited<ReturnType<typeof withdrawDeletionRequest>>;
  try {
    result = await withdrawDeletionRequest(current.email);
  } catch (err) {
    if (isDbUnreachable(err)) return { error: DB_DOWN_MESSAGE };
    throw err;
  }
  revalidatePath("/uye/hesap", "layout");
  if (result.status === "none") {
    return { message: "Açık bir silme talebin yok." };
  }
  await safeAudit({
    action: "update",
    entity: "customer",
    entityId: current.id,
    actor: "customer",
    payload: { deletionRequest: "withdrawn", requestedAt: result.requestedAt },
  });
  await notifyStaffOfDeletionRequest({
    kind: "withdrawn",
    customerId: current.id,
    name: current.name,
    email: current.email,
    requestedAt: result.requestedAt,
    hasReason: false,
  });
  return { message: "Silme talebini geri aldın. Hesabın açık kalıyor." };
}
