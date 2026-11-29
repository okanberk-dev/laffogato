"use client";

import { useState } from "react";

import { cx } from "@/components/laffogato/cx";
import { PARASUT_CONNECT_PATH } from "@/lib/invoice/oauth-paths";

import { BUTTON, useToast, type ButtonVariant } from "./ui";

// Faturalar › Paraşüt bağlantısı: the two controls that need the browser.
// Everything else on the card is a server component with plain forms.

const FAILED = "Bağlantı başlatılamadı. Birazdan yeniden dene.";

/**
 * "Paraşüt hesabını bağla": asks this site for Paraşüt's consent address
 * (a same-origin POST, parasut/baglan) and opens it. A fetch and not a form
 * that redirects: the panel's Content-Security-Policy keeps form posts on
 * this site.
 */
export function ParasutConnectButton({
  branch,
  children,
  variant = "primary",
  disabledReason,
}: {
  branch: string;
  children: React.ReactNode;
  variant?: ButtonVariant;
  /** Why it cannot be pressed yet ("Önce kaydet"); shown as its title. */
  disabledReason?: string;
}) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className={cx(BUTTON[variant])}
      disabled={pending || Boolean(disabledReason)}
      aria-busy={pending || undefined}
      title={disabledReason}
      onClick={async () => {
        setPending(true);
        try {
          const body = new FormData();
          body.set("branch", branch);
          const res = await fetch(PARASUT_CONNECT_PATH, {
            method: "POST",
            body,
            credentials: "same-origin",
            headers: { Accept: "application/json" },
          });
          const json = (await res.json().catch(() => null)) as {
            url?: unknown;
            message?: unknown;
          } | null;
          if (
            res.ok &&
            typeof json?.url === "string" &&
            /^https:\/\//i.test(json.url)
          ) {
            // Left pending: the page is on its way to Paraşüt.
            window.location.assign(json.url);
            return;
          }
          toast.show({
            message: typeof json?.message === "string" ? json.message : FAILED,
            tone: "danger",
          });
        } catch {
          toast.show({ message: FAILED, tone: "danger" });
        }
        setPending(false);
      }}
    >
      {pending ? "Paraşüt açılıyor…" : children}
    </button>
  );
}

/** Copies a value the operator pastes elsewhere (DevHub's Redirect URL). */
export function CopyValueButton({
  value,
  label = "Kopyala",
  copiedLabel = "Kopyalandı",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={cx(BUTTON.ghost)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          toast.show({
            message: "Kopyalanamadı; adresi elle seçip kopyala.",
            tone: "warning",
          });
        }
      }}
    >
      {copied ? copiedLabel : label}
    </button>
  );
}
