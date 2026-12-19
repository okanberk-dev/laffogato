"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";

import {
  baristaStampAction,
  type BaristaStampCode,
  type BaristaStampReceipt,
  type BaristaStampState,
} from "@/app/barista/actions";
import Link from "@/components/link";
import { BusyDots } from "@/components/laffogato/busy-dots";
import { beep } from "@/components/till/beep";
import type { QrScanOutcome } from "@/components/till/use-qr-camera";
import {
  BARISTA_CODE_LENGTH,
  BARISTA_SCAN_REFUSAL,
  BARISTA_STAMPS,
  baristaScanOf,
  clampBaristaStamps,
  normalizeBaristaCode,
} from "@/lib/barista/scan-core";
import { COUNTER_MAYBE_STAMPED } from "@/lib/mobile/counter-core";

import { BaristaCamera } from "./barista-camera";

type Tab = "camera" | "code";

/** One stamp given in this sitting; kept in memory only, never stored. */
interface GivenRow {
  id: number;
  at: number;
  who: string;
  stamps: number;
}

/**
 * Answers that say nothing about the code itself: the same QR may be read
 * again as soon as the answer is cleared.
 */
const RETRYABLE: ReadonlySet<BaristaStampCode> = new Set<BaristaStampCode>([
  "failed",
  "unavailable",
  "rate_limited",
]);

/** How many of this sitting's stamps the list keeps on screen. */
const HISTORY_LIMIT = 20;

const clock = new Intl.DateTimeFormat("tr-TR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

/**
 * The barista panel's desk (/barista): the app's "Kasa · damga" screen
 * (lafmobil `src/app/kasa-okut.tsx`) on the site.
 *
 * Two ways in, both the member's own single-use code: the camera reads the
 * QR on the member's phone, and "Kodu yaz" takes the eight characters under
 * it. Both end in the same server action (`baristaStampAction`), which runs
 * the app's checks and the till's own `redeemCounterToken`.
 *
 * The screen keeps a request it knows will be refused from leaving: the
 * stepper stops at the till's range, "Damga ver" waits for eight
 * characters, and a QR that cannot be a member's (a table's link, a Wi-Fi
 * sign) is answered here without being sent. Every other answer is the
 * server's sentence, as it came.
 */
export function BaristaConsole() {
  const [tab, setTab] = useState<Tab>("camera");
  const [stamps, setStamps] = useState<number>(BARISTA_STAMPS.min);
  const [code, setCode] = useState("");
  const [state, setState] = useState<BaristaStampState>({});
  const [pending, startTransition] = useTransition();
  const [history, setHistory] = useState<GivenRow[]>([]);
  /** The last scanned value and how it ended, for the camera's gate. */
  const [outcome, setOutcome] = useState<QrScanOutcome | null>(null);
  const answerRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  // A receipt, or an answer that says something may have been given: the
  // same submit must not go again until "Sıradaki".
  const settled = Boolean(state.result) || Boolean(state.partial);
  const answered = settled || Boolean(state.error);

  // The camera's loop holds `onScan` across renders; the stamp count is read
  // through a ref so changing it does not tear the camera down.
  const stampsRef = useRef(stamps);
  useEffect(() => {
    stampsRef.current = stamps;
  }, [stamps]);

  // The answer is what the barista looks at next: on a phone it sits over
  // the camera, so it is brought into view as it lands.
  useEffect(() => {
    if (!answered) return;
    answerRef.current?.scrollIntoView({ block: "nearest" });
  }, [answered]);

  const record = useCallback((receipt: BaristaStampReceipt) => {
    const row: GivenRow = {
      id: nextId.current++,
      at: Date.now(),
      who: receipt.name || receipt.memberLabel,
      stamps: receipt.stampsGiven,
    };
    setHistory((rows) => [row, ...rows].slice(0, HISTORY_LIMIT));
  }, []);

  const send = useCallback(
    async (kind: "token" | "code", value: string, count: number) => {
      let next: BaristaStampState;
      try {
        next = await baristaStampAction({ kind, value, stamps: count });
      } catch {
        // Unanswered: the code may already be burned and the stamps in.
        next = { code: "partial", error: COUNTER_MAYBE_STAMPED, partial: true };
      }
      setState(next);
      if (next.result) record(next.result);
      else beep(false);
      return next;
    },
    [record],
  );

  const onScan = useCallback(
    (raw: string) => {
      const scan = baristaScanOf(raw);
      if (!scan.ok) {
        // Never sent. Retired for this sitting so the same sign in front of
        // the lens does not answer again every two and a half seconds.
        setState({ error: BARISTA_SCAN_REFUSAL[scan.reason] });
        setOutcome({ value: raw, redeemed: true });
        beep(false);
        return;
      }
      setOutcome(null);
      startTransition(async () => {
        const next = await send("token", scan.value, stampsRef.current);
        // A code the server consumed (or may have), or refused for what it
        // is (expired, used, the barista's own, unknown), is never sent
        // again from this screen: the member's app shows a new QR. Only a
        // refusal that says nothing about the code (no connection, the
        // database, the rate limit) leaves it readable at once.
        setOutcome({
          value: raw,
          redeemed: !next.code || !RETRYABLE.has(next.code),
        });
      });
    },
    [send],
  );

  // Set at the click, before `pending` renders: a double Enter is one post.
  const busy = useRef(false);
  const typed = normalizeBaristaCode(code);
  const codeReady = typed.length === BARISTA_CODE_LENGTH;

  function submitCode() {
    if (busy.current || pending || settled || !codeReady) return;
    busy.current = true;
    startTransition(async () => {
      try {
        const next = await send("code", typed, stamps);
        // Given, or maybe given: the field empties so Enter cannot send it
        // again. A plain refusal keeps it for the correction.
        if (next.result || next.partial) setCode("");
      } finally {
        busy.current = false;
      }
    });
  }

  /** Clears the answer and keeps the count: the same member tries again. */
  const clearAnswer = useCallback(() => {
    setState({});
    setOutcome(null);
  }, []);

  /** After a receipt: the next member starts from one stamp. */
  const nextMember = useCallback(() => {
    clearAnswer();
    setStamps(BARISTA_STAMPS.min);
  }, [clearAnswer]);

  const total = history.reduce((sum, row) => sum + row.stamps, 0);

  return (
    <div className="barista-desk">
      <section
        className="barista-panel barista-count"
        aria-labelledby="barista-count-title"
      >
        <h2 id="barista-count-title" className="t-label">
          Damga sayısı
        </h2>
        <div className="barista-stepper">
          <button
            type="button"
            className="btn barista-stepper-btn"
            aria-label="Bir damga azalt"
            disabled={stamps <= BARISTA_STAMPS.min || settled}
            onClick={() => setStamps((n) => clampBaristaStamps(n - 1))}
          >
            −
          </button>
          <output
            className="barista-stepper-value"
            aria-live="polite"
            aria-label={`${stamps} damga`}
          >
            {stamps}
          </output>
          <button
            type="button"
            className="btn barista-stepper-btn"
            aria-label="Bir damga artır"
            disabled={stamps >= BARISTA_STAMPS.max || settled}
            onClick={() => setStamps((n) => clampBaristaStamps(n + 1))}
          >
            +
          </button>
        </div>
        <p className="t-small t-muted">
          Bu alışveriş için {BARISTA_STAMPS.min} ile {BARISTA_STAMPS.max}{" "}
          arası.
        </p>
      </section>

      <div className="barista-answer" ref={answerRef} aria-live="polite">
        {state.result ? (
          <Receipt result={state.result} onNext={nextMember} />
        ) : state.error ? (
          <Refusal
            state={state}
            onNext={state.partial ? nextMember : clearAnswer}
          />
        ) : pending ? (
          <p className="barista-panel t-body">
            Damga veriliyor <BusyDots />
          </p>
        ) : null}
      </div>

      <section className="barista-scan" aria-label="Kasa kodunu okut">
        <div className="barista-tabs" role="group" aria-label="Okutma yolu">
          <button
            type="button"
            className={tab === "camera" ? "btn btn-dark" : "btn"}
            aria-pressed={tab === "camera"}
            onClick={() => {
              // The tab in use does nothing: a receipt stays until "Sıradaki".
              if (tab === "camera") return;
              if (settled) nextMember();
              else clearAnswer();
              setTab("camera");
            }}
          >
            Kamera ile okut
          </button>
          <button
            type="button"
            className={tab === "code" ? "btn btn-dark" : "btn"}
            aria-pressed={tab === "code"}
            onClick={() => {
              // The tab in use does nothing: a receipt stays until "Sıradaki".
              if (tab === "code") return;
              if (settled) nextMember();
              else clearAnswer();
              setTab("code");
            }}
          >
            Kodu yaz
          </button>
        </div>

        {tab === "camera" ? (
          <BaristaCamera
            onScan={onScan}
            paused={pending || answered}
            outcome={outcome}
          />
        ) : (
          <form
            className="barista-code"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submitCode();
            }}
          >
            <div className="field">
              <label className="field-label" htmlFor="barista-code">
                Kodu elle yaz
              </label>
              <input
                id="barista-code"
                className="input barista-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                maxLength={BARISTA_CODE_LENGTH + 4}
                placeholder="Örn. K7P42M9X"
                aria-describedby="barista-code-hint"
              />
              <p id="barista-code-hint" className="field-hint">
                QR&apos;ın altındaki {BARISTA_CODE_LENGTH} karakter. QR
                okunmuyorsa üyeden bu kodu söylemesini iste.
              </p>
            </div>
            <button
              type="submit"
              className="btn btn-dark btn-block"
              disabled={!codeReady || settled}
              aria-busy={pending || undefined}
            >
              {pending ? (
                <>
                  Damga veriliyor <BusyDots />
                </>
              ) : (
                "Damga ver"
              )}
            </button>
          </form>
        )}
      </section>

      <section
        className="barista-panel barista-history"
        aria-labelledby="barista-history-title"
      >
        <h2 id="barista-history-title" className="t-label">
          Bu oturumda
        </h2>
        {history.length === 0 ? (
          <p className="t-small t-muted">
            Henüz damga vermedin. Verdiğin her damga burada görünür; sayfa
            kapanınca liste silinir.
          </p>
        ) : (
          <>
            <p className="t-small">
              {history.length} okutma, toplam {total} damga.
            </p>
            <ol className="barista-history-list" role="list">
              {history.map((row) => (
                <li key={row.id}>
                  <span className="tabular t-small t-muted">
                    {clock.format(row.at)}
                  </span>
                  <span className="barista-history-who t-small">
                    {row.who}
                  </span>
                  <span className="tabular t-small">+{row.stamps}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section className="barista-rules" aria-label="Kurallar">
        <p className="t-small t-muted">
          Her QR 2 dakika geçerlidir ve yalnız bir kez damga verir; ikinci
          okutma damga düşürmez. Uygulamadan verilen kafe siparişleri damgayı
          kendisi kazanır, onlara burada tekrar verme. Kendi koduna damga
          veremezsin. Yanlış damga verdiysen bir yöneticiye söyle: düzeltme
          yetkisi panelde.
        </p>
      </section>
    </div>
  );
}

function Receipt({
  result,
  onNext,
}: {
  result: BaristaStampReceipt;
  onNext: () => void;
}) {
  return (
    <div className="barista-panel barista-receipt" role="status">
      <div className="barista-receipt-head">
        <span className="barista-receipt-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <div>
          <p className="t-label">Damga verildi</p>
          <p className="t-display">+{result.stampsGiven} damga</p>
        </div>
      </div>
      <dl className="barista-receipt-facts">
        <div>
          <dt className="t-small t-muted">Üye</dt>
          <dd className="t-body">
            {result.name ? <span>{result.name} </span> : null}
            <span className="barista-mono t-small t-muted">
              {result.memberLabel}
            </span>
          </dd>
        </div>
        <div>
          <dt className="t-small t-muted">Kartı</dt>
          <dd className="t-body tabular">
            {result.stamps} / {result.stampTarget} damga
          </dd>
        </div>
        {result.code ? (
          <div>
            <dt className="t-small t-muted">Kod</dt>
            <dd className="barista-mono t-body">{result.code}</dd>
          </div>
        ) : null}
      </dl>
      {result.rewardsReady > 0 ? (
        <p className="barista-receipt-reward t-small">
          {result.rewardsReady === 1
            ? "Ücretsiz içecek hakkı hazır."
            : `${result.rewardsReady} ücretsiz içecek hakkı hazır.`}{" "}
          Üye kuponunu uygulamadaki Ödüller sekmesinden alır.
        </p>
      ) : null}
      <button type="button" className="btn btn-dark btn-block" onClick={onNext}>
        Sıradaki
      </button>
    </div>
  );
}

function Refusal({
  state,
  onNext,
}: {
  state: BaristaStampState;
  onNext: () => void;
}) {
  const title = state.partial
    ? "Damga verilmiş olabilir"
    : state.code === "email_unverified"
      ? "Önce kendi e-postanı doğrula"
      : "Damga verilmedi";
  return (
    <div className="barista-panel barista-refusal" role="alert">
      <p className="t-label">{title}</p>
      <p className="t-body">{state.error}</p>
      {state.code === "signed_out" ? (
        <Link href="/uye/giris?next=/barista" className="btn btn-dark btn-block">
          Giriş yap
        </Link>
      ) : state.code === "not_staff" || state.code === "email_unverified" ? (
        <Link href="/uye/hesap" className="btn btn-block">
          Hesabıma dön
        </Link>
      ) : (
        <button type="button" className="btn btn-block" onClick={onNext}>
          {state.partial ? "Sıradaki" : "Tamam"}
        </button>
      )}
    </div>
  );
}
