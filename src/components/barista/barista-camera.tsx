"use client";

import { CAMERA_FAULT_MESSAGE } from "@/components/till/scan-engine";
import {
  useQrCamera,
  type QrScanOutcome,
} from "@/components/till/use-qr-camera";

/**
 * Remembered per device, apart from the panel till's (`laffogato.till.
 * cameraId`): a phone behind the bar and a tablet at the till pick their own.
 */
const CAMERA_KEY = "laffogato.barista.cameraId";

/**
 * The barista panel's camera (/barista): the panel till's rules
 * (`useQrCamera`, shared with /admin/kasa) in the site's own language - a
 * square black window, a white frame that turns green when a code is read,
 * the plain controls under it.
 *
 * Mounted only while "Kamera ile okut" is open: the stream, the decode loop
 * and the torch die with it.
 */
export function BaristaCamera({
  onScan,
  paused,
  outcome,
}: {
  onScan: (value: string) => void;
  /** True while a stamp is in flight or its answer is on screen. */
  paused: boolean;
  outcome: QrScanOutcome | null;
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

  // The fault answer takes the window's place, but the video stays mounted
  // (hidden): "Yeniden dene" re-runs the camera on the same element.
  const faulted = status === "fault";

  return (
    <div className="barista-camera">
      {faulted ? (
        <div className="barista-camera-fault">
          <p role="alert" className="t-body">
            {CAMERA_FAULT_MESSAGE[fault]}
          </p>
          <button type="button" className="btn" onClick={retry}>
            Yeniden dene
          </button>
        </div>
      ) : null}
      <div hidden={faulted} className="barista-camera-live">
        <div className="barista-camera-window" data-flash={flash || undefined}>
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Kamera önizlemesi. Üyenin QR kodunu çerçeveye getir."
          />
          {/* The decoded square as it lands on screen (`reticleSize`), so
              whatever is inside the frame is read; until the video has a
              size, a 78% guess. */}
          <div className="barista-camera-frame" aria-hidden="true">
            <div
              className="barista-camera-reticle"
              style={
                reticle > 0
                  ? { width: reticle, height: reticle }
                  : { width: "78%", aspectRatio: "1 / 1" }
              }
            />
          </div>
          {paused ? (
            <p className="barista-camera-paused">
              Okuma duraklatıldı. Sonuç ekranda.
            </p>
          ) : null}
        </div>

        {canTorch || cameras.length > 1 ? (
          <div className="barista-camera-tools">
            {canTorch ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={toggleTorch}
                aria-pressed={torch}
              >
                {torch ? "Işığı kapat" : "Işığı aç"}
              </button>
            ) : null}
            {cameras.length > 1 ? (
              <label className="barista-camera-pick">
                <span className="t-small">Kamera</span>
                <select
                  className="select"
                  value={cameraId}
                  onChange={(e) => pickCamera(e.target.value)}
                >
                  <option value="">Otomatik (arka)</option>
                  {cameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        ) : null}

        <p className="t-small t-muted" aria-live="polite">
          {status === "starting"
            ? "Kamera açılıyor…"
            : "Üyenin ekranındaki QR'ı çerçeveye getir; okununca damga kendiliğinden verilir."}
          {decoder === "js" && status === "scanning"
            ? " Bu tarayıcıda okuma yazılımla yapılıyor; üyeden ekran parlaklığını açmasını istemek okumayı hızlandırır."
            : null}
        </p>
      </div>
      <canvas ref={canvasRef} hidden />
    </div>
  );
}
