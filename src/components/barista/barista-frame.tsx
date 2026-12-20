import type { ReactNode } from "react";

import { logoutAction } from "@/app/uye/actions";
import { LafMark } from "@/components/laffogato/brand-mark";
import Link from "@/components/link";

/**
 * The barista panel's own frame (/barista): the mark, the panel's name, who
 * is signed in, the way to the member's own account and out. No main nav, no
 * footer: behind the bar the page has one job, like the app's "Kasa · damga"
 * screen it mirrors.
 */
export function BaristaFrame({
  firstName,
  children,
}: {
  /** Empty for a guest or an account with no name. */
  firstName?: string;
  children: ReactNode;
}) {
  return (
    <>
      <a href="#main" className="skip-link">
        İçeriğe geç
      </a>
      <header className="barista-bar">
        <div className="barista-bar-inner">
          <Link
            href="/"
            className="barista-bar-brand"
            aria-label="L'Affogato ana sayfa"
          >
            <LafMark tone="duo" />
          </Link>
          <span className="barista-bar-name t-label">Barista paneli</span>
          <nav className="barista-bar-links" aria-label="Hesap">
            {firstName ? (
              <span className="barista-bar-hello t-small t-muted">
                Merhaba {firstName}
              </span>
            ) : null}
            <Link href="/uye/hesap" className="link-u">
              Hesabım
            </Link>
            <form action={logoutAction}>
              <button type="submit" className="link-u">
                Çıkış yap
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main id="main" className="barista-page">
        {children}
      </main>
    </>
  );
}
