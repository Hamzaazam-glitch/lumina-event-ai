"use client";

import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Check,
  Clock,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { EventShowcaseStage } from "@/components/EventShowcaseStage";
import { LivePulseMetrics } from "@/components/LivePulseMetrics";
import { Navbar } from "@/components/Navbar";
import { Reveal } from "@/components/Reveal";
import { ScrollProgressRail } from "@/components/ScrollProgressRail";
import { SpatialMeshBackground } from "@/components/SpatialMeshBackground";
import { GuestPortalFlow } from "@/components/guest/GuestPortalFlow";

export default function HomePage() {
  return (
    <div className="relative min-h-screen bg-[#0a0d0c] text-[#f5f2eb]">
      {/* Prominent 3D spatial prism & constellation canvas */}
      <SpatialMeshBackground />
      <ScrollProgressRail />

      <div className="relative z-10">
        <Navbar
          showLandingLinks
          rightSlot={
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#d4af37] px-3.5 py-2 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99]"
            >
              <span>Photographer Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />

        <main>
          {/* Stack Card 1: Hero (transparent over 3D canvas) */}
          <section className="sticky top-0 z-10 flex min-h-screen flex-col justify-center px-4 py-16 sm:px-6">
            <div className="mx-auto w-full max-w-6xl animate-enter">
              <div className="max-w-3xl rounded-3xl border border-white/10 bg-[#0a0d0c]/45 p-7 shadow-[0_28px_80px_rgba(0,0,0,0.55)] backdrop-blur-md sm:p-10">
                <h1 className="text-4xl font-semibold tracking-[-0.03em] text-[#f5f2eb] sm:text-6xl sm:leading-[1.05]">
                  Every event photo of you, delivered in one selfie.
                </h1>
                <p className="mt-5 max-w-[65ch] text-base leading-relaxed text-[#a8a59c] sm:text-lg">
                  Lumina Event AI empowers luxury weddings, black-tie galas, and live stages
                  with instant private galleries. Photographers upload once, and guests find
                  every portrait and candid group frame in under two seconds.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#111614]/85 px-3.5 py-1.5 font-mono text-xs text-[#d4af37]">
                    <Clock className="h-3.5 w-3.5" />
                    Under 2s Match
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#111614]/85 px-3.5 py-1.5 font-mono text-xs text-[#10b981]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Private Passcode Vault
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#111614]/85 px-3.5 py-1.5 font-mono text-xs text-[#f5f2eb]">
                    <Sparkles className="h-3.5 w-3.5 text-[#d4af37]" />
                    Solo &amp; Crowd Frames
                  </span>
                </div>

                <div className="mt-9 flex flex-wrap items-center gap-3.5">
                  <a
                    href="#guest-access"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#d4af37] px-6 py-3 text-sm font-semibold text-[#0a0d0c] shadow-[0_14px_34px_rgba(212,175,55,0.25)] transition hover:-translate-y-0.5 hover:bg-[#e1c158] active:scale-[0.99]"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Find My Event Photos</span>
                  </a>
                  <Link
                    href="/admin"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#111614]/85 px-6 py-3 text-sm font-medium text-[#f5f2eb] transition hover:border-[#d4af37]/45 hover:bg-[#111614] active:scale-[0.99]"
                  >
                    <span>Open Photographer Studio</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* Stack Card 2: Interactive In-Place Event Showcase + Live Pulse */}
          <section
            id="showcase"
            className="sticky top-0 z-20 flex min-h-screen scroll-mt-14 flex-col justify-center rounded-t-[2rem] border-t border-[#d4af37]/20 bg-[#0d110f]/92 px-4 pt-16 pb-10 shadow-[0_-28px_90px_rgba(0,0,0,0.82)] backdrop-blur-2xl sm:px-6"
          >
            <div className="mx-auto w-full max-w-6xl space-y-6">
              <Reveal>
                <div className="max-w-2xl">
                  <h2 className="text-3xl font-semibold tracking-[-0.025em] text-[#f5f2eb] sm:text-4xl">
                    Tailored to every celebration and stage.
                  </h2>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#a8a59c] sm:text-base">
                    Switch between event styles to preview how guests instantly surface their
                    moments from sprawling galleries.
                  </p>
                </div>
              </Reveal>

              <Reveal delayMs={70}>
                <EventShowcaseStage />
              </Reveal>

              <Reveal delayMs={140}>
                <LivePulseMetrics />
              </Reveal>
            </div>
          </section>

          {/* Stack Card 3: 3-Step Experience */}
          <section
            id="experience"
            className="sticky top-0 z-30 flex min-h-screen scroll-mt-14 flex-col justify-center rounded-t-[2rem] border-t border-[#10b981]/20 bg-[#111614]/92 px-4 py-16 shadow-[0_-28px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:px-6"
          >
            <div className="mx-auto w-full max-w-6xl">
              <Reveal>
                <div className="max-w-2xl">
                  <h2 className="text-3xl font-semibold tracking-[-0.025em] text-[#f5f2eb] sm:text-4xl">
                    Zero app installs. Zero endless scrolling.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#a8a59c] sm:text-base">
                    Designed around effortless handoff between studio photographers and every
                    guest in the room.
                  </p>
                </div>
              </Reveal>

              <div className="mt-10 grid gap-5 md:grid-cols-3">
                <Reveal delayMs={50}>
                  <div className="h-full rounded-2xl border border-white/10 bg-[#0a0d0c]/85 p-6 transition hover:-translate-y-0.5 hover:border-[#d4af37]/35">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 text-[#d4af37]">
                      <UploadCloud className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-lg font-semibold text-[#f5f2eb]">
                      Publish the Album
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#a8a59c]">
                      Upload high-resolution event collections into your private studio vault
                      and generate a QR invite with a 6-character passcode.
                    </p>
                  </div>
                </Reveal>

                <Reveal delayMs={120}>
                  <div className="h-full rounded-2xl border border-white/10 bg-[#0a0d0c]/85 p-6 transition hover:-translate-y-0.5 hover:border-[#10b981]/35">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#10b981]/30 bg-[#10b981]/10 text-[#10b981]">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-lg font-semibold text-[#f5f2eb]">
                      Automatic Indexing
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#a8a59c]">
                      Every portrait and candid crowd frame is prepared quietly in the
                      background so guests never wait when they arrive.
                    </p>
                  </div>
                </Reveal>

                <Reveal delayMs={190}>
                  <div className="h-full rounded-2xl border border-white/10 bg-[#0a0d0c]/85 p-6 transition hover:-translate-y-0.5 hover:border-[#d4af37]/35">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 text-[#d4af37]">
                      <Camera className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-lg font-semibold text-[#f5f2eb]">
                      Selfie &amp; Download
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#a8a59c]">
                      Guests snap a quick selfie on their phone or laptop and download every
                      matching photo in full clarity in under two seconds.
                    </p>
                  </div>
                </Reveal>
              </div>
            </div>
          </section>

          {/* Stack Card 4: Embedded Guest Access Portal (expands naturally for results) */}
          <section
            id="guest-access"
            className="relative z-40 min-h-screen scroll-mt-14 rounded-t-[2rem] border-t border-[#d4af37]/20 bg-[#0a0d0c]/95 px-4 py-20 shadow-[0_-28px_90px_rgba(0,0,0,0.88)] backdrop-blur-2xl sm:px-6"
          >
            <div className="mx-auto w-full max-w-5xl">
              <Reveal>
                <div className="mx-auto max-w-2xl text-center">
                  <h2 className="text-3xl font-semibold tracking-[-0.025em] text-[#f5f2eb] sm:text-4xl">
                    Enter your event gallery
                  </h2>
                  <p className="mt-3 text-sm text-[#a8a59c] sm:text-base">
                    Paste the link or Event ID from your host and enter your 6-character
                    passcode to unlock private selfie discovery.
                  </p>
                </div>
              </Reveal>

              <div className="mt-10">
                <GuestPortalFlow allowEventLookup />
              </div>
            </div>
          </section>

          {/* Stack Card 5: Privacy Promise & Branded Footer */}
          <section
            id="privacy"
            className="relative z-50 rounded-t-[2rem] border-t border-white/10 bg-[#111614]/96 px-4 py-16 shadow-[0_-28px_90px_rgba(0,0,0,0.9)] backdrop-blur-2xl sm:px-6"
          >
            <div className="mx-auto max-w-6xl">
              <div className="grid gap-8 rounded-3xl border border-white/10 bg-[#0a0d0c]/85 p-7 sm:p-10 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6">
                  <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#f5f2eb] sm:text-3xl">
                    Private by design for every guest.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#a8a59c]">
                    Galleries stay closed behind unique 6-character event codes, guest selfies
                    are never added to public albums, and studios can archive any event in one
                    click.
                  </p>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-6">
                  {[
                    "6-character alphanumeric event passcodes",
                    "Automatic protection against brute-force guessing",
                    "Expiring private download links for every match",
                    "Instant studio archive lock after the event",
                  ].map((item) => (
                    <div
                      key={item}
                      className="flex items-start gap-2.5 rounded-2xl border border-white/10 bg-[#111614]/80 p-4 text-xs text-[#f5f2eb]"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#10b981]" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <footer className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 text-xs text-[#a8a59c] sm:flex-row">
                <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
                  <BrandLogo size="sm" />
                  <span className="text-[#a8a59c]">— Private Event Photo Concierge</span>
                </div>
                <Link href="/admin" className="text-[#f5f2eb] transition hover:text-[#d4af37]">
                  Photographer Studio
                </Link>
              </footer>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
