"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, Clock, HeartHandshake, Images, Sparkles } from "lucide-react";

interface MetricConfig {
  id: string;
  label: string;
  target: number;
  decimals: number;
  suffix: string;
  caption: string;
  liveTick?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  accent: "gold" | "emerald";
}

const METRICS: MetricConfig[] = [
  {
    id: "moments",
    label: "Moments Delivered",
    target: 148420,
    decimals: 0,
    suffix: "+",
    caption: "Portraits & candid frames matched",
    liveTick: true,
    icon: Images,
    accent: "gold",
  },
  {
    id: "galleries",
    label: "Private Galleries Hosted",
    target: 1240,
    decimals: 0,
    suffix: "+",
    caption: "Passcode-protected events",
    liveTick: true,
    icon: Sparkles,
    accent: "emerald",
  },
  {
    id: "satisfaction",
    label: "Guest Match Satisfaction",
    target: 99.4,
    decimals: 1,
    suffix: "%",
    caption: "Verified solo & crowd recall",
    icon: HeartHandshake,
    accent: "gold",
  },
  {
    id: "speed",
    label: "Instant Delivery Speed",
    target: 1.7,
    decimals: 1,
    suffix: "s",
    caption: "Average selfie-to-gallery time",
    icon: Clock,
    accent: "emerald",
  },
];

function formatValue(val: number, decimals: number, suffix: string): string {
  const fixed = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString("en-US");
  return `${fixed}${suffix}`;
}

export function LivePulseMetrics() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [counts, setCounts] = useState<number[]>(() => METRICS.map(() => 0));
  const [liveOffsets, setLiveOffsets] = useState<number[]>([0, 0, 0, 0]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const id = window.requestAnimationFrame(() => {
        setCounts(METRICS.map((m) => m.target));
        setHasStarted(true);
      });
      return () => window.cancelAnimationFrame(id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: "0px 0px 40px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasStarted) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const durationMs = 1100;
    const start = performance.now();
    let rafId = 0;

    function animate(now: number) {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setCounts(METRICS.map((m) => m.target * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(animate);
      }
    }

    rafId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasStarted]);

  useEffect(() => {
    if (!hasStarted) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setLiveOffsets((prev) => [
        prev[0] + (Math.random() > 0.35 ? 1 : 0),
        prev[1] + (Math.random() > 0.88 ? 1 : 0),
        0,
        0,
      ]);
    }, 3200);

    return () => window.clearInterval(timer);
  }, [hasStarted]);

  return (
    <div ref={containerRef} className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-xs font-medium text-[#a8a59c]">
          <Activity className="h-3.5 w-3.5 text-[#10b981]" />
          Live Studio Network Pulse
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {METRICS.map((metric, idx) => {
          const Icon = metric.icon;
          const display = counts[idx] + liveOffsets[idx];
          const isGold = metric.accent === "gold";

          return (
            <div
              key={metric.id}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_18px_46px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#d4af37]/40"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#a8a59c]">{metric.label}</span>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
                    isGold
                      ? "border-[#d4af37]/30 bg-[#d4af37]/10 text-[#d4af37]"
                      : "border-[#10b981]/30 bg-[#10b981]/10 text-[#10b981]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>

              <p
                className={`mt-4 font-mono text-2xl font-semibold tracking-tight sm:text-3xl ${
                  isGold ? "text-[#f5f2eb]" : "text-[#10b981]"
                }`}
              >
                {formatValue(display, metric.decimals, metric.suffix)}
              </p>

              <p className="mt-1.5 text-xs text-[#a8a59c]">{metric.caption}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
