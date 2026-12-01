"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Download, Expand, Loader2, X } from "lucide-react";
import type { FaceSearchResponse, MatchedPhotoItem } from "@/lib/types";

interface MatchedGalleryProps {
  result: FaceSearchResponse;
}

async function downloadSignedPhoto(item: MatchedPhotoItem): Promise<void> {
  try {
    const res = await fetch(item.signed_url);
    if (!res.ok) throw new Error("Download failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `event-photo-${item.photo_id.slice(0, 8)}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch {
    window.open(item.signed_url, "_blank", "noopener,noreferrer");
  }
}

export function MatchedGallery({ result }: MatchedGalleryProps) {
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [bulkDownloading, setBulkDownloading] = useState(false);

  const activePreview =
    previewIdx !== null ? result.matches[previewIdx] ?? null : null;

  useEffect(() => {
    if (previewIdx === null) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewIdx(null);
      if (e.key === "ArrowRight") {
        setPreviewIdx((idx) =>
          idx === null ? null : Math.min(result.matches.length - 1, idx + 1)
        );
      }
      if (e.key === "ArrowLeft") {
        setPreviewIdx((idx) => (idx === null ? null : Math.max(0, idx - 1)));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewIdx, result.matches.length]);

  async function handleDownloadAll() {
    if (bulkDownloading || result.matches.length === 0) return;
    setBulkDownloading(true);
    try {
      for (const item of result.matches) {
        await downloadSignedPhoto(item);
      }
    } finally {
      setBulkDownloading(false);
    }
  }

  return (
    <div className="animate-enter space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_16px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#f5f2eb]">
            {result.match_count > 0
              ? `Found ${result.match_count} Matching Photo${
                  result.match_count === 1 ? "" : "s"
                }`
              : "No Matching Photos Found"}
          </h3>
          <p className="mt-0.5 font-mono text-xs text-[#a8a59c]">
            Matched in {(result.latency.total_ms / 1000).toFixed(2)}s · Private Gallery
          </p>
        </div>

        {result.match_count > 0 && (
          <button
            type="button"
            disabled={bulkDownloading}
            onClick={() => void handleDownloadAll()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 py-2 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:opacity-60"
          >
            {bulkDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>
              {bulkDownloading ? "Downloading..." : `Download All (${result.match_count})`}
            </span>
          </button>
        )}
      </div>

      {result.match_count === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#111614]/65 p-10 text-center backdrop-blur-lg">
          <p className="text-sm font-medium text-[#f5f2eb]">
            {result.message ?? "No photos matched this selfie."}
          </p>
          <p className="mt-1 text-xs text-[#a8a59c]">
            Try another clear, front-facing selfie with good lighting.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.matches.map((item, idx) => (
            <div
              key={item.photo_id}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-[#111614]/90 shadow-[0_14px_34px_rgba(0,0,0,0.45)] transition hover:-translate-y-0.5 hover:border-[#d4af37]/35"
            >
              <div
                onClick={() => setPreviewIdx(idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setPreviewIdx(idx);
                }}
                className="relative aspect-[4/3] cursor-pointer overflow-hidden bg-black/50"
              >
                <Image
                  src={item.signed_url}
                  alt={`Matched event photograph ${idx + 1}`}
                  fill
                  unoptimized
                  className="object-cover transition duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-[#0a0d0c]/85 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#d4af37] backdrop-blur-md">
                  {Math.round(item.similarity * 100)}% match
                </span>
                <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[#0a0d0c]/85 text-[#f5f2eb] opacity-0 transition group-hover:opacity-100">
                  <Expand className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="font-mono text-[11px] text-[#a8a59c]">
                  #{idx + 1} · {item.photo_id.slice(0, 8)}
                </span>
                <button
                  type="button"
                  onClick={() => void downloadSignedPhoto(item)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10 active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Fullscreen Preview Modal */}
      {activePreview && previewIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          onClick={() => setPreviewIdx(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111614] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-[#f5f2eb]">
              <span className="font-mono text-xs text-[#a8a59c]">
                Photo {previewIdx + 1} of {result.matches.length} ·{" "}
                {Math.round(activePreview.similarity * 100)}% match
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadSignedPhoto(activePreview)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-3 py-1.5 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setPreviewIdx(null)}
                  className="rounded-lg p-1.5 text-[#a8a59c] transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black p-4">
              <Image
                src={activePreview.signed_url}
                alt="Full resolution matched event photo"
                width={1200}
                height={900}
                unoptimized
                className="max-h-[74vh] w-auto rounded-lg object-contain"
              />
              {previewIdx > 0 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => setPreviewIdx((i) => (i === null ? null : i - 1))}
                  className="absolute left-3 rounded-full border border-white/15 bg-black/70 p-2 text-white transition hover:bg-black"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}
              {previewIdx < result.matches.length - 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => setPreviewIdx((i) => (i === null ? null : i + 1))}
                  className="absolute right-3 rounded-full border border-white/15 bg-black/70 p-2 text-white transition hover:bg-black"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
