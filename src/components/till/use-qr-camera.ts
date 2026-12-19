"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  beep,
  cameraFault,
  createDecoder,
  DECODE_SIZE,
  reticleSize,
  ScanGate,
  scanRegion,
  setTorch,
  torchCapable,
  type CameraFault,
  type Decoder,
  type DecoderKind,
} from "./scan-engine";

export type QrCameraStatus = "idle" | "starting" | "scanning" | "fault";

export interface QrCameraOption {
  id: string;
  label: string;
}

/** How the last handed-up value ended; `null` while one is still in flight. */
export interface QrScanOutcome {
  value: string;
  /**
   * True when the value is spent for good (a redeem consumed it, or the
   * caller refused it for what it is): it is never offered again. False lets
   * the lens read it again at once (a dropped connection, a database blip).
   */
  redeemed: boolean;
}

export interface QrCameraOptions {
  /** Hands the decoded value up; the caller owns what happens to it. */
  onScan: (value: string) => void;
  /** True while a redeem is in flight or its answer is on screen. */
  paused: boolean;
  outcome: QrScanOutcome | null;
  /** Where the chosen camera is remembered, per device. */
  storageKey: string;
}

/**
 * The camera half of a till, without its markup: the panel till
 * (/admin/kasa, `camera-scanner.tsx`) and the barista panel (/barista,
 * `components/barista/barista-camera.tsx`) draw it each in their own design
 * language and share every rule underneath.
 *
 * Everything here - a MediaStream, a decode loop, a canvas, a torch - is
 * torn down when the component that calls the hook unmounts; a caller that
 * mounts the scanner only while its tab is open gets the one teardown that
 * cannot be got wrong.
 *
 * - **It works in Safari.** `BarcodeDetector` is Chromium-only;
 *   `createDecoder()` falls back to jsQR.
 * - **It decodes a crop, not the frame.** The reticle the skin draws
 *   (`reticle`, sized from the picture on screen) lies inside the region
 *   handed to the decoder, downscaled to a fixed 480px.
 * - **It reads every frame the camera produces**, via
 *   `requestVideoFrameCallback`, with a 250 ms timer where that is missing.
 * - **It says what actually went wrong** - no permission, no camera, camera
 *   busy (`fault`).
 * - **It stops decoding while `paused`**: the preview stays alive so the
 *   next member can be aimed, but a code is not read twice.
 */
export function useQrCamera({
  onScan,
  paused,
  outcome,
  storageKey,
}: QrCameraOptions) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gateRef = useRef(new ScanGate());
  const trackRef = useRef<MediaStreamTrack | null>(null);
  // The loop closes over these; refs so a change never restarts the stream.
  const pausedRef = useRef(paused);
  const onScanRef = useRef(onScan);

  const [status, setStatus] = useState<QrCameraStatus>("idle");
  const [fault, setFault] = useState<CameraFault>("other");
  const [decoder, setDecoder] = useState<DecoderKind | null>(null);
  const [cameras, setCameras] = useState<QrCameraOption[]>([]);
  /**
   * Read once, lazily, rather than in an effect: a camera picker renders
   * only after `enumerateDevices` has answered on the client, so the
   * server's empty string is never part of the hydrated markup.
   */
  const [cameraId, setCameraId] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem(storageKey) ?? "";
    } catch {
      /* Private mode; the default camera is fine. */
      return "";
    }
  });
  const [torch, setTorchOn] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [flash, setFlash] = useState(false);
  /** Bumped to restart the camera effect; setting state to its own value would not. */
  const [attempt, setAttempt] = useState(0);
  /** The frame's side in CSS px (`reticleSize`); 0 until the video has a size. */
  const [reticle, setReticle] = useState(0);

  useEffect(() => {
    pausedRef.current = paused;
    onScanRef.current = onScan;
  }, [paused, onScan]);

  // The frame follows the box and the picture: a resize, a rotated iPad, a
  // camera switched to one with another shape.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const measure = () => {
      const rect = video.getBoundingClientRect();
      setReticle(
        reticleSize(
          { width: rect.width, height: rect.height },
          { width: video.videoWidth, height: video.videoHeight },
        ),
      );
    };
    video.addEventListener("loadedmetadata", measure);
    video.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(video);
    return () => {
      video.removeEventListener("loadedmetadata", measure);
      video.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!outcome) return;
    if (outcome.redeemed) gateRef.current.burn(outcome.value);
    else gateRef.current.forget(outcome.value);
  }, [outcome]);

  /** Flash the reticle and beep - whoever holds the till is looking at the member. */
  const confirm = useCallback(() => {
    setFlash(true);
    beep(true);
    window.setTimeout(() => setFlash(false), 450);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let frameHandle = 0;
    let decode: Decoder | null = null;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = DECODE_SIZE;
    canvas.height = DECODE_SIZE;

    const readFrame = async () => {
      if (stopped || !ctx || !decode) return;
      // A redeem is in flight or its answer is up: keep the preview alive so
      // the next member can be aimed, but do not decode.
      if (pausedRef.current) return;
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;

      const region = scanRegion(w, h);
      ctx.drawImage(
        video,
        region.sx,
        region.sy,
        region.size,
        region.size,
        0,
        0,
        DECODE_SIZE,
        DECODE_SIZE,
      );
      try {
        const frame = ctx.getImageData(0, 0, DECODE_SIZE, DECODE_SIZE);
        const value = await decode.decode(frame, canvas);
        if (stopped || pausedRef.current) return;
        if (gateRef.current.accept(value, Date.now())) {
          confirm();
          onScanRef.current(value);
        }
      } catch {
        // An undecodable frame is the normal case, not an error.
      }
    };

    /**
     * One pass per frame the camera actually delivers where the browser can
     * say so, and a 250 ms timer where it cannot. `rVFC` is the better half
     * of the deal: it never runs twice on the same picture and never sits
     * idle between two good ones.
     */
    const loop = () => {
      const rvfc = (
        video as HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: () => void) => number;
        }
      ).requestVideoFrameCallback;
      if (rvfc) {
        const step = () => {
          if (stopped) return;
          void readFrame().finally(() => {
            if (!stopped) frameHandle = rvfc.call(video, step);
          });
        };
        frameHandle = rvfc.call(video, step);
      } else {
        timer = setInterval(() => void readFrame(), 250);
      }
    };

    void (async () => {
      setStatus("starting");
      try {
        decode = await createDecoder();
        if (stopped) return;
        setDecoder(decode.kind);

        stream = await navigator.mediaDevices.getUserMedia({
          video: cameraId
            ? { deviceId: { exact: cameraId } }
            : {
                facingMode: "environment",
                // Asked for, not required: a camera that cannot do this hands
                // back what it has rather than failing the whole request.
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();

        const track = stream.getVideoTracks()[0] ?? null;
        trackRef.current = track;
        setCanTorch(torchCapable(track));

        // Labels are only populated after permission is granted, which is why
        // this runs here rather than on mount.
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (!stopped) {
          setCameras(
            devices
              .filter((d) => d.kind === "videoinput")
              .map((d, i) => ({
                id: d.deviceId,
                label: d.label || `Kamera ${i + 1}`,
              })),
          );
        }

        setStatus("scanning");
        loop();
      } catch (err) {
        if (stopped) return;
        setFault(cameraFault(err));
        setStatus("fault");
      }
    })();

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      const cancel = (
        video as HTMLVideoElement & {
          cancelVideoFrameCallback?: (h: number) => void;
        }
      ).cancelVideoFrameCallback;
      if (frameHandle && cancel) cancel.call(video, frameHandle);
      // The torch is a physical LED: leaving it on would keep it lit after
      // the tab is gone, until the track is collected.
      void setTorch(trackRef.current, false).catch(() => {});
      trackRef.current = null;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }, [cameraId, attempt, confirm]);

  const pickCamera = useCallback(
    (id: string) => {
      setCameraId(id);
      gateRef.current.clear();
      try {
        localStorage.setItem(storageKey, id);
      } catch {
        /* Private mode; the choice lasts this session only. */
      }
    },
    [storageKey],
  );

  const toggleTorch = () => {
    const next = !torch;
    setTorchOn(next);
    void setTorch(trackRef.current, next).catch(() => setTorchOn(!next));
  };

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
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
  };
}
