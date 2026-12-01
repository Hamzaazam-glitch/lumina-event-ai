"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Camera, Loader2, RotateCcw, Search, Sparkles, Upload, VideoOff } from "lucide-react";

interface SelfieCaptureCardProps {
  searching: boolean;
  onSearch: (selfieFile: File) => Promise<void>;
}

export function SelfieCaptureCard({ searching, onSearch }: SelfieCaptureCardProps) {
  const [mode, setMode] = useState<"camera" | "upload">("camera");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function startCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError("Camera API is not supported in this browser. Use Upload Photo instead.");
      setMode("upload");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCameraError(
        "Camera permission denied or no webcam detected. You can upload a selfie photo instead."
      );
      setCameraActive(false);
    }
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError("Camera stream is still warming up. Please try again.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `selfie-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setSelectedSelfie(captured);
        stopCamera();
      },
      "image/jpeg",
      0.92
    );
  }

  function setSelectedSelfie(file: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelfieFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setCameraError(null);
  }

  function resetSelfie() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelfieFile(null);
    setPreviewUrl(null);
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#f5f2eb]">Take or Upload a Selfie</h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[#a8a59c]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" />
            <span>
              For best match accuracy on candid photos, look straight at the camera in clear light.
            </span>
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-white/10 bg-black/35 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("camera");
              resetSelfie();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              mode === "camera"
                ? "bg-white/12 text-white"
                : "text-[#a1a7b8] hover:text-white"
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Live Camera</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setMode("upload");
              resetSelfie();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              mode === "upload"
                ? "bg-white/12 text-white"
                : "text-[#a1a7b8] hover:text-white"
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Photo</span>
          </button>
        </div>
      </div>

      <div className="mt-5">
        {previewUrl && selfieFile ? (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-white/10 bg-black/30 p-5">
            <Image
              src={previewUrl}
              alt="Selected reference selfie"
              width={224}
              height={224}
              unoptimized
              className="h-56 w-56 rounded-xl border border-white/15 object-cover shadow-lg"
            />
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={searching}
                onClick={() => {
                  resetSelfie();
                  if (mode === "camera") void startCamera();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retake / Choose Another</span>
              </button>
              <button
                type="button"
                disabled={searching}
                onClick={() => void onSearch(selfieFile)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#d4af37] px-5 py-2 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:opacity-60"
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                <span>{searching ? "Finding Your Photos..." : "Find My Photos"}</span>
              </button>
            </div>
          </div>
        ) : mode === "camera" ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-black/50 p-5 text-white">
            {cameraActive ? (
              <>
                <div className="relative w-full max-w-md overflow-hidden rounded-xl border border-white/10 bg-black">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="aspect-video w-full -scale-x-100 object-cover"
                  />
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={captureFrame}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#e2c792] px-5 py-2.5 text-xs font-semibold text-[#090a0f] transition hover:bg-[#ebd4a6] active:scale-[0.98]"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Capture Selfie</span>
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10"
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center py-8 text-center">
                {cameraError ? (
                  <VideoOff className="h-8 w-8 text-amber-400" />
                ) : (
                  <Camera className="h-8 w-8 text-[#e2c792]" />
                )}
                <p className="mt-3 max-w-sm text-xs text-[#a1a7b8]">
                  {cameraError ??
                    "Turn on your front camera to snap a live reference selfie."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#e2c792] px-4 py-2 text-xs font-semibold text-[#090a0f] transition hover:bg-[#ebd4a6]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Enable Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("upload")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload File Instead</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click();
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-black/30 px-6 py-10 text-center transition hover:border-[#e2c792]/50 hover:bg-black/40"
          >
            <Upload className="h-7 w-7 text-[#e2c792]" />
            <p className="mt-2.5 text-sm font-medium text-white">
              Click to select a selfie photo
            </p>
            <p className="mt-1 text-xs text-[#a1a7b8]">JPG, PNG, or WEBP</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                if (chosen) setSelectedSelfie(chosen);
                e.target.value = "";
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
