"use client";

import { useId } from "react";

interface BrandLogoProps {
  size?: "sm" | "md";
  showBadge?: boolean;
}

export function BrandLogo({ size = "md", showBadge = true }: BrandLogoProps) {
  const gradId = useId();
  const boxSize = size === "sm" ? "h-8 w-8 rounded-lg" : "h-9 w-9 rounded-xl";
  const svgSize = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  const textSize = size === "sm" ? "text-sm" : "text-[15px]";

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={`relative flex shrink-0 items-center justify-center border border-[#d4af37]/35 bg-[#0a0d0c] shadow-[0_0_20px_rgba(212,175,55,0.16)] ${boxSize}`}
      >
        <svg viewBox="0 0 40 40" fill="none" className={svgSize} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#D4AF37" />
              <stop offset="55%" stopColor="#EBD27E" />
              <stop offset="100%" stopColor="#10B981" />
            </linearGradient>
          </defs>
          {/* Optical viewfinder corner frame */}
          <path
            d="M8 14V10.5C8 9.12 9.12 8 10.5 8H14M26 8H29.5C30.88 8 32 9.12 32 10.5V14M32 26V29.5C32 30.88 30.88 32 29.5 32H26M14 32H10.5C9.12 32 8 30.88 8 29.5V26"
            stroke={`url(#${gradId})`}
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          {/* Luminous prism diamond aperture */}
          <polygon
            points="20,10.5 29.5,20 20,29.5 10.5,20"
            stroke={`url(#${gradId})`}
            strokeWidth="1.6"
            strokeLinejoin="round"
            fill="rgba(212,175,55,0.08)"
          />
          {/* Focal prism core */}
          <circle cx="20" cy="20" r="3.4" fill="#F5F2EB" />
          <circle cx="20" cy="20" r="1.4" fill="#D4AF37" />
        </svg>
      </span>

      <span className="inline-flex items-center gap-2">
        <span className={`font-semibold tracking-tight text-[#f5f2eb] ${textSize}`}>
          Lumina
        </span>
        {showBadge && (
          <span className="rounded-md border border-[#d4af37]/30 bg-[#d4af37]/10 px-1.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.16em] text-[#d4af37] uppercase">
            Event AI
          </span>
        )}
      </span>
    </span>
  );
}
