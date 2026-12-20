"use client";

import { GhostButton } from "@/components/admin/forms";
import { CAMERA_FAULT_MESSAGE } from "@/components/till/scan-engine";
import {
  useQrCamera,
  type QrScanOutcome,
} from "@/components/till/use-qr-camera";

/** Remembered per till so a shift does not re-pick the camera every morning. */
const CAMERA_KEY = "laffogato.till.cameraId";

/**
 * The camera half of the till desk.
 *
 * Its own file, and its own mount lifecycle: everything the camera holds - a
 * MediaStream, a decode loop, a canvas, a torch - has to be torn down exactly
 * when the cashier leaves the tab, and the surest way to get that right is
 * for the tab switch to unmount the component that owns them.
 *
 * The rules live in `useQrCamera` (`@/components/till/use-qr-camera`, 19 Ara
 * 2026), shared with the barista panel (/barista); this file is the panel's
 * markup around them. What those rules changed, and why:
 *
 * - **It works in Safari now.** `BarcodeDetector` is Chromium-only, so an
 *   iPad - the likeliest till there is - used to be told its browser could
 *   not read QR at all. `createDecoder()` falls back to jsQR.
 * - **It decodes a crop, not the frame.** The reticle is not decoration: the
 *   square it draws lies inside the region handed to the decoder (sized from
 *   the picture on screen, `reticleSize`), downscaled to a fixed 480px. Less
 *   work per attempt, and no locking onto a poster behind the member.
 * - **It reads every frame the camera produces**, via
 *   `requestVideoFrameCallback`, instead of sampling on a 400 ms timer that
 *   could sit between two good frames.
 * - **It says what actually went wrong** - no permission, no camera, camera
 *   busy - instead of one sentence about browser permissions for all three.
 * - **It stops on success.** A scan that landed leaves the stream running in
 *   the old console, pointed at a code it will refuse for the next two
 *   minutes; here the camera stops, the receipt is read, and "Yeni okuma"
 *   starts the next member.
 */
export function CameraScanner({
  onScan,
  paused,
  outcome,
  onResume,
}: {
  /** Hands the decoded value up; the console owns the redeem. */
  onScan: (value: string) => void;
  /** True while a redeem is in flight or its receipt is on screen. */
  paused: boolean;
  /**
   * How the last handed-up value ended. `null` while one is still in flight.
   * A consumed code is never offered again; a failed one becomes scannable
   * the moment the lens sees it, with no tab dance in between.
   */
  outcome: QrScanOutcome | null;
  onResume: () => void;
}) {
  const {
    videoRef,
    canvasRef,
    status,
    fault,
    decoder,
    cameras,
    cameraId,
    pickCamera,
    torch,
    canTorch,
    toggleTorch,
    flash,
    reticle,
    retry,
  } = useQrCamera({ onScan, paused, outcome, storageKey: CAMERA_KEY });

  // The fault answer takes the scanner's place, but the scanner stays
  // mounted (hidden): returned on its own, the answer unmounted the video
  // and the canvas, so "Yeniden dene" re-ran the camera effect with no
  // element to attach to and the till stayed on the fault for good.
  const faulted = status === "fault";

  return (
    <div className="grid gap-3">
      {faulted ? (
        <div className="grid gap-3">
          <p role="alert" className="text-sm text-[var(--admin-danger-ink)]">
            {CAMERA_FAULT_MESSAGE[fault]}
          </p>
          <div>
            <GhostButton type="button" onClick={retry}>
              Yeniden dene
            </GhostButton>
          </div>
        </div>
      ) : null}
      <div className={faulted ? "hidden" : "grid gap-3"}>
        <div className="relative overflow-hidden rounded-lg border border-[var(--admin-border)] bg-black">
          <video
            ref={videoRef}
            muted
            playsInline
            className="block w-full"
            style={{ maxHeight: 340, objectFit: "cover" }}
          />
          {/* The decoded square as it lands on screen (scan-engine.ts:
            `reticleSize`), so whatever is inside the frame is read. Until
            the video has a size, the old 78%-wide guess. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div
              data-reticle
              className="rounded-xl border-4 transition-colors duration-150"
              style={{
                ...(reticle > 0
                  ? { width: reticle, height: reticle }
                  : { width: "78%", aspectRatio: "1 / 1" }),
                borderColor: flash
                  ? "rgb(16 185 129)"
                  : "rgba(255,255,255,0.85)",
                boxShadow: flash
                  ? "0 0 0 9999px rgba(16,185,129,0.18)"
                  : "0 0 0 9999px rgba(0,0,0,0.35)",
              }}
            />
          </div>
          {paused ? (
            <div className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-2 text-center text-xs text-white">
              Okuma duraklatıldı - sonuç ekranda.
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canTorch && (
            <GhostButton
              type="button"
              onClick={toggleTorch}
              aria-pressed={torch}
            >
              {torch ? "Işığı kapat" : "Işığı aç"}
            </GhostButton>
          )}
          {paused && (
            <GhostButton type="button" onClick={onResume}>
              Yeni okuma
            </GhostButton>
          )}
          {cameras.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-[var(--admin-text-soft)]">
              <span>Kamera</span>
              <select
                value={cameraId}
                onChange={(e) => pickCamera(e.target.value)}
                className="min-h-[36px] rounded-lg border border-[var(--admin-border-strong)] bg-[var(--admin-surface)] px-2 py-1 text-xs"
              >
                <option value="">Otomatik (arka)</option>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <p className="text-xs text-[var(--admin-text-mute)]">
          {status === "starting"
            ? "Kamera açılıyor…"
            : "Üyenin telefonundaki QR'ı çerçevenin içine tut; okunduğunda damga kendiliğinden düşer."}
          {decoder === "js" && status === "scanning" ? (
            <>
              {" "}
              Bu tarayıcıda okuma yazılımla yapılıyor; ekran parlaklığını
              açtırmak okumayı hızlandırır.
            </>
          ) : null}
        </p>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
