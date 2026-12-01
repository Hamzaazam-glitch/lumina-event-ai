"use client";

import { useEffect, useState } from "react";

export function ScrollProgressRail() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let raf = 0;

    function update() {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100));
      setProgress(pct);
    }

    function onScroll() {
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(update);
    }

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed right-3 top-24 bottom-10 z-50 hidden w-px bg-white/10 sm:right-5 sm:block"
    >
      <div
        className="w-full rounded-full bg-[#d4af37] shadow-[0_0_12px_rgba(212,175,55,0.65)] transition-[height] duration-150 ease-out"
        style={{ height: `${progress}%` }}
      />
      <span
        className="absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#d4af37] bg-[#0a0d0c] shadow-[0_0_10px_rgba(212,175,55,0.8)] transition-[top] duration-150 ease-out"
        style={{ top: `${progress}%` }}
      />
    </div>
  );
}
