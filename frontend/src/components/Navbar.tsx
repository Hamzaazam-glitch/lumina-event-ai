"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

interface NavbarProps {
  showLandingLinks?: boolean;
  rightSlot?: React.ReactNode;
}

export function Navbar({ showLandingLinks = false, rightSlot }: NavbarProps) {
  return (
    <header className="sticky top-0 z-50 px-4 pt-3 sm:px-6">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between rounded-2xl border border-white/10 bg-[#111614]/80 px-4 shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:px-5">
        <Link href="/" className="transition-opacity hover:opacity-90">
          <BrandLogo size="sm" />
        </Link>

        {showLandingLinks && (
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-xs font-medium text-[#a8a59c] md:flex"
          >
            <a href="#showcase" className="transition-colors hover:text-[#f5f2eb]">
              Collections
            </a>
            <a href="#experience" className="transition-colors hover:text-[#f5f2eb]">
              Experience
            </a>
            <a href="#guest-access" className="transition-colors hover:text-[#f5f2eb]">
              Guest Access
            </a>
            <a href="#privacy" className="transition-colors hover:text-[#f5f2eb]">
              Privacy
            </a>
          </nav>
        )}

        <div className="flex items-center gap-2.5">{rightSlot}</div>
      </div>
    </header>
  );
}
