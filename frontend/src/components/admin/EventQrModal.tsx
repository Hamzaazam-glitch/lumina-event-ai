"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Download, X } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

interface EventQrModalProps {
  eventTitle: string;
  shareUrl: string;
  accessCode?: string;
  onClose: () => void;
}

export function EventQrModal({
  eventTitle,
  shareUrl,
  accessCode,
  onClose,
}: EventQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#0a0d0c", light: "#f5f2eb" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function handleDownloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${eventTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "event"}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#111614] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <BrandLogo size="sm" />
            <h3 className="mt-3 text-base font-semibold text-[#f5f2eb]">Event QR Invite</h3>
            <p className="mt-0.5 text-xs text-[#a8a59c]">{eventTitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close QR dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#a8a59c] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center rounded-2xl border border-white/10 bg-[#0a0d0c] p-5">
          {qrDataUrl ? (
            <Image
              src={qrDataUrl}
              alt={`QR code for ${eventTitle}`}
              width={220}
              height={220}
              unoptimized
              className="rounded-xl"
            />
          ) : (
            <div className="flex h-[220px] w-[220px] items-center justify-center text-xs text-[#a8a59c]">
              Generating QR...
            </div>
          )}

          {accessCode && (
            <div className="mt-4 rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 px-4 py-1.5 font-mono text-xs text-[#d4af37]">
              Passcode: {accessCode}
            </div>
          )}
          <p className="mt-3 max-w-full truncate font-mono text-[11px] text-[#a8a59c]">
            {shareUrl}
          </p>
        </div>

        <button
          type="button"
          disabled={!qrDataUrl}
          onClick={handleDownloadQr}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 py-2.5 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          <span>Download QR PNG</span>
        </button>
      </div>
    </div>
  );
}
