"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type ScanHit = { text: string; format: string };

type ScannerProps = {
  onDetected: (hit: ScanHit) => void;
  onClose: () => void;
  continuous?: boolean;
  paused?: boolean;
  title?: string;
  toolbar?: ReactNode;
  children?: ReactNode;
};

const FORMATS = ["QRCode", "EAN13", "EAN8", "UPCA", "UPCE", "Code128"] as const;

async function loadReader() {
  const reader = await import("zxing-wasm/reader");
  reader.prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? new URL("./zxing/zxing_reader.wasm", window.location.href).href : prefix + path,
    },
  });
  return reader;
}

async function decodeImageData(image: ImageData): Promise<ScanHit | null> {
  const reader = await loadReader();
  const results = await reader.readBarcodes(image, {
    formats: [...FORMATS],
    tryHarder: true,
    maxNumberOfSymbols: 1,
  });
  const hit = results.find((result) => result.text);
  return hit ? { text: hit.text, format: hit.format } : null;
}

async function decodeFile(file: File): Promise<ScanHit | null> {
  const reader = await loadReader();
  const results = await reader.readBarcodes(file, {
    formats: [...FORMATS],
    tryHarder: true,
    maxNumberOfSymbols: 1,
  });
  const hit = results.find((result) => result.text);
  return hit ? { text: hit.text, format: hit.format } : null;
}

export function Scanner({
  onDetected,
  onClose,
  continuous = false,
  paused = false,
  title = "Scan",
  toolbar,
  children,
}: ScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const closedRef = useRef(false);
  const pausedRef = useRef(paused);
  const continuousRef = useRef(continuous);
  const onDetectedRef = useRef(onDetected);
  pausedRef.current = paused;
  continuousRef.current = continuous;
  onDetectedRef.current = onDetected;
  const [status, setStatus] = useState("Point the camera at a box barcode or booklet QR code");
  const [error, setError] = useState("");
  const [detected, setDetected] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  function stopCamera() {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  useEffect(() => {
    closedRef.current = false;
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Live camera is not available in this browser. Scan from a photo instead.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        await video.play();
        setStatus("Hold steady inside the frame");
        scheduleScan();
      } catch {
        setError("Camera access was blocked. Use Scan from Photo, or allow the camera and try again.");
      }
    }

    function scheduleScan() {
      timerRef.current = window.setTimeout(() => {
        void scanFrame();
      }, 180);
    }

    async function scanFrame() {
      if (cancelled || closedRef.current) return;
      if (pausedRef.current) {
        scheduleScan();
        return;
      }
      const video = videoRef.current;
      if (!video || video.readyState < 2) {
        scheduleScan();
        return;
      }
      try {
        const canvas = document.createElement("canvas");
        const width = video.videoWidth || 640;
        const height = video.videoHeight || 480;
        const scale = Math.min(1, 960 / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (context) {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const hit = await decodeImageData(context.getImageData(0, 0, canvas.width, canvas.height));
          if (hit && !cancelled && !closedRef.current && !pausedRef.current) {
            setDetected(true);
            setStatus(`Detected ${hit.format}`);
            if (navigator.vibrate) navigator.vibrate(40);
            if (continuousRef.current) {
              onDetectedRef.current(hit);
              window.setTimeout(() => setDetected(false), 700);
              scheduleScan();
              return;
            }
            stopCamera();
            onDetectedRef.current(hit);
            return;
          }
        }
      } catch {
        // Keep scanning; a single bad frame should not stop the camera.
      }
      if (!cancelled && !closedRef.current) scheduleScan();
    }

    void start();
    return () => {
      cancelled = true;
      closedRef.current = true;
      stopCamera();
    };
  }, []);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setStatus("Reading photo…");
    setError("");
    try {
      const hit = await decodeFile(file);
      if (!hit) {
        setError("No barcode or QR code found in that photo. Try a closer, sharper shot.");
        setStatus("Point the camera at a box barcode or booklet QR code");
        return;
      }
      setDetected(true);
      if (!continuousRef.current) stopCamera();
      onDetectedRef.current(hit);
      if (continuousRef.current) {
        setStatus("Hold steady inside the frame");
        window.setTimeout(() => setDetected(false), 700);
      }
    } catch {
      setError("Could not read that photo.");
    }
  }

  function close() {
    closedRef.current = true;
    stopCamera();
    onClose();
  }

  return (
    <div className={`scanner ${continuous ? "shopping-scanner" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="scanner-top">
        <button type="button" className="icon-btn light" onClick={close} aria-label="Close scanner">
          Close
        </button>
        <strong>{title}</strong>
        <span className="scanner-spacer" />
      </div>
      <div className={`scanner-stage ${detected ? "hit" : ""}`}>
        <video ref={videoRef} className="scanner-video" muted playsInline autoPlay />
        <div className="scanner-frame" aria-hidden="true">
          <span />
        </div>
      </div>
      <p className="scanner-status">{error || status}</p>
      {toolbar}
      <div className="scanner-actions">
        <button type="button" className="btn secondary" onClick={() => photoRef.current?.click()}>
          Scan from Photo
        </button>
        <button type="button" className="btn ghost" onClick={() => libraryRef.current?.click()}>
          Choose Photo
        </button>
      </div>
      {children}
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void onPhoto(file);
        }}
      />
      <input
        ref={libraryRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void onPhoto(file);
        }}
      />
    </div>
  );
}
