"use client";

import { useEffect, useRef, useState } from "react";

import { useClientValue } from "./use-client-value";

/**
 * The "Kopyala" button under a friend's invite code on /uygulama.
 *
 * The code itself is plain text in the server-rendered page (selectable
 * with a tap or a drag, no script needed); this is only the shortcut, so it
 * stays hidden until hydration has finished: a button that does nothing
 * before then is worse than no button. The code goes to the clipboard and
 * nowhere else: not to a URL, an event or a log.
 *
 * `navigator.clipboard` needs a secure context and a user gesture, and a
 * browser can still refuse; a refusal says so instead of pretending, and
 * the code stays selectable in the page.
 */
export function InviteCodeCopy({ code }: { code: string }) {
  const ready = useClientValue(() => true, false);
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const settle = (next: "copied" | "failed") => {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 3000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      settle("copied");
    } catch {
      settle("failed");
    }
  };

  return (
    <div className="invite-copy" hidden={!ready}>
      <button
        type="button"
        className="btn btn-dark btn-wide"
        onClick={() => void copy()}
        aria-describedby="invite-copy-status"
      >
        Kodu kopyala
      </button>
      <p
        id="invite-copy-status"
        className="t-small invite-copy-status"
        role="status"
        aria-live="polite"
      >
        {state === "copied"
          ? "Kod kopyalandı."
          : state === "failed"
            ? "Kopyalanamadı. Kodu seçip kopyalayabilirsin."
            : ""}
      </p>
    </div>
  );
}
