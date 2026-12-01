"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { SpatialMeshBackground } from "@/components/SpatialMeshBackground";
import { GuestPortalFlow } from "@/components/guest/GuestPortalFlow";

export default function GuestEventPage() {
  const params = useParams<{ event_id: string }>();
  const eventId = typeof params?.event_id === "string" ? params.event_id : "";

  return (
    <div className="relative min-h-screen bg-[#0a0d0c] text-[#f5f2eb]">
      <SpatialMeshBackground />
      <div className="relative z-10">
        <Navbar
          rightSlot={
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
          }
        />

        <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
          <GuestPortalFlow initialEventId={eventId} />
        </main>
      </div>
    </div>
  );
}
