"use client";

import { useState } from "react";
import { CheckCircle2, Sparkles, Users, Heart, Music, Briefcase } from "lucide-react";

interface EventPreset {
  id: "wedding" | "gala" | "concert" | "summit";
  label: string;
  headline: string;
  summary: string;
  matchedCount: number;
  deliveryTime: string;
  ambientClass: string;
  accentHex: string;
  cards: Array<{ title: string; tag: string; confidence: string }>;
  icon: React.ComponentType<{ className?: string }>;
}

const PRESETS: EventPreset[] = [
  {
    id: "wedding",
    label: "Wedding",
    headline: "From aisle portraits to crowded dance floors.",
    summary:
      "Every guest receives their candid tears, family portraits, and reception group shots without scrolling through thousands of strangers.",
    matchedCount: 42,
    deliveryTime: "1.6s",
    ambientClass: "from-[#d4af37]/25 via-[#10b981]/10 to-transparent",
    accentHex: "#d4af37",
    cards: [
      { title: "Grand Entrance Portrait", tag: "Solo Frame", confidence: "98% match" },
      { title: "Reception Toast Table", tag: "Group of 6", confidence: "94% match" },
      { title: "Evening Dance Floor", tag: "Candid Motion", confidence: "91% match" },
    ],
    icon: Heart,
  },
  {
    id: "gala",
    label: "Gala Dinner",
    headline: "Black-tie elegance delivered before dessert.",
    summary:
      "VIP attendees unlock their private evening gallery with a single passkey and save press-quality portraits straight to their phones.",
    matchedCount: 27,
    deliveryTime: "1.4s",
    ambientClass: "from-[#d4af37]/30 via-amber-500/10 to-transparent",
    accentHex: "#d4af37",
    cards: [
      { title: "Red Carpet Arrival", tag: "Solo Frame", confidence: "99% match" },
      { title: "Keynote Table Seven", tag: "Group of 8", confidence: "93% match" },
      { title: "Award Stage Applause", tag: "Candid Shot", confidence: "90% match" },
    ],
    icon: Sparkles,
  },
  {
    id: "concert",
    label: "Live Concert",
    headline: "Sharp stage lighting and front-row energy.",
    summary:
      "Fans find every crowd reaction, backstage meet-and-greet, and encore shot from massive festival albums in under two seconds.",
    matchedCount: 19,
    deliveryTime: "1.8s",
    ambientClass: "from-[#10b981]/28 via-[#d4af37]/10 to-transparent",
    accentHex: "#10b981",
    cards: [
      { title: "Front Row Encore", tag: "Stage Glow", confidence: "95% match" },
      { title: "Backstage Pass Lounge", tag: "Group of 4", confidence: "97% match" },
      { title: "Arena Crowd Wide", tag: "Group of 12", confidence: "89% match" },
    ],
    icon: Music,
  },
  {
    id: "summit",
    label: "Corporate Summit",
    headline: "Executive keynotes, panels, and networking.",
    summary:
      "Speakers and delegates leave with instant speaker-stage photography and ready-to-share press headshots.",
    matchedCount: 31,
    deliveryTime: "1.5s",
    ambientClass: "from-[#10b981]/22 via-slate-300/10 to-transparent",
    accentHex: "#10b981",
    cards: [
      { title: "Main Stage Keynote", tag: "Speaker Frame", confidence: "99% match" },
      { title: "Founders Roundtable", tag: "Group of 5", confidence: "94% match" },
      { title: "Evening Mixer", tag: "Candid Portrait", confidence: "92% match" },
    ],
    icon: Briefcase,
  },
];

export function EventShowcaseStage() {
  const [activeId, setActiveId] = useState<EventPreset["id"]>("wedding");
  const active = PRESETS.find((p) => p.id === activeId) ?? PRESETS[0];

  return (
    <div className="space-y-8">
      {/* Category Selector */}
      <div className="flex flex-wrap gap-2.5">
        {PRESETS.map((preset) => {
          const Icon = preset.icon;
          const isSelected = preset.id === active.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setActiveId(preset.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-all duration-300 ${
                isSelected
                  ? "border-[#d4af37]/70 bg-[#d4af37]/15 text-[#f5f2eb] shadow-[0_8px_24px_rgba(212,175,55,0.18)]"
                  : "border-white/12 bg-[#111614]/70 text-[#a8a59c] hover:border-white/25 hover:text-[#f5f2eb]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive 3D Perspective Stage */}
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_32px_90px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:p-7">
        <div
          className={`pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gradient-to-br blur-3xl transition-all duration-700 ${active.ambientClass}`}
        />

        <div className="relative grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <h3 className="text-2xl font-semibold tracking-tight text-[#f5f2eb] sm:text-3xl">
              {active.headline}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#a8a59c] sm:text-base">
              {active.summary}
            </p>

            <div className="mt-6 flex items-center gap-4 border-t border-white/10 pt-5">
              <div>
                <p className="font-mono text-2xl font-semibold text-[#d4af37]">
                  {active.matchedCount}
                </p>
                <p className="text-xs text-[#a8a59c]">Matched moments</p>
              </div>
              <div className="h-9 w-px bg-white/10" />
              <div>
                <p className="font-mono text-2xl font-semibold text-[#10b981]">
                  {active.deliveryTime}
                </p>
                <p className="text-xs text-[#a8a59c]">Delivery speed</p>
              </div>
            </div>
          </div>

          {/* 3D Tilted Floating Card Stack */}
          <div className="lg:col-span-7 [perspective:1200px]">
            <div className="grid gap-4 sm:grid-cols-3 [transform:rotateY(-6deg)_rotateX(3deg)] transition-transform duration-500 hover:[transform:rotateY(-2deg)_rotateX(1deg)]">
              {active.cards.map((card, idx) => (
                <div
                  key={`${active.id}-${card.title}`}
                  style={{ transitionDelay: `${idx * 45}ms` }}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/12 bg-[#0a0d0c]/90 p-4 shadow-[0_20px_44px_rgba(0,0,0,0.55)] transition-all duration-500 hover:-translate-y-1.5 hover:border-[#d4af37]/45"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-[#a8a59c]">
                      <Users className="h-3 w-3 text-[#d4af37]" />
                      {card.tag}
                    </span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981]" />
                  </div>

                  {/* Editorial geometric portrait frame */}
                  <div className="my-3 flex aspect-[4/3] items-center justify-center rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-3">
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-[#d4af37]/35 bg-[#d4af37]/10">
                      <div className="h-6 w-6 rounded-full border border-[#f5f2eb]/45" />
                      <span className="absolute -inset-2 rounded-xl border border-dashed border-[#10b981]/35 transition-transform duration-500 group-hover:scale-105" />
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-[#f5f2eb]">{card.title}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#10b981]">
                      {card.confidence}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
