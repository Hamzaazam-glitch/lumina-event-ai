"use client";

import { useState, useSyncExternalStore } from "react";
import { Lock } from "lucide-react";
import { MatchedGallery } from "@/components/guest/MatchedGallery";
import { PinGateCard } from "@/components/guest/PinGateCard";
import { SelfieCaptureCard } from "@/components/guest/SelfieCaptureCard";
import { ApiError, searchEventPhotos } from "@/lib/api";
import type { FaceSearchResponse, GuestVerifyPinResponse } from "@/lib/types";

interface StoredGuestSession {
  eventId: string;
  guestToken: string;
  eventTitle: string;
}

interface GuestPortalFlowProps {
  initialEventId?: string;
  allowEventLookup?: boolean;
}

const SESSION_EVENT = "framematch-guest-session";
const noopSubscribe = () => () => {};

function subscribeGuestSession(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(SESSION_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SESSION_EVENT, callback);
  };
}

export function GuestPortalFlow({
  initialEventId = "",
  allowEventLookup = false,
}: GuestPortalFlowProps) {
  const [activeEventId, setActiveEventId] = useState(initialEventId);
  const effectiveEventId = initialEventId || activeEventId;
  const storageKey = effectiveEventId ? `framematch_guest_${effectiveEventId}` : "";

  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const rawSession = useSyncExternalStore(
    subscribeGuestSession,
    () => (storageKey ? window.sessionStorage.getItem(storageKey) : null),
    () => null
  );

  let session: StoredGuestSession | null = null;
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession) as StoredGuestSession;
      if (parsed.guestToken) session = parsed;
    } catch {
      session = null;
    }
  }

  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<FaceSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  function handleUnlocked(auth: GuestVerifyPinResponse) {
    const key = `framematch_guest_${auth.event_id}`;
    const next: StoredGuestSession = {
      eventId: auth.event_id,
      guestToken: auth.guest_token,
      eventTitle: auth.event_title,
    };
    setActiveEventId(auth.event_id);
    setSessionNotice(null);
    setError(null);
    window.sessionStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(SESSION_EVENT));
  }

  function handleLockSession(notice?: string) {
    setSearchResult(null);
    setSessionNotice(notice ?? null);
    if (storageKey) {
      window.sessionStorage.removeItem(storageKey);
      window.dispatchEvent(new Event(SESSION_EVENT));
    }
    if (allowEventLookup) {
      setActiveEventId("");
    }
  }

  async function handleSearch(selfieFile: File) {
    if (!session) return;
    const targetId = session.eventId || effectiveEventId;
    if (!targetId) return;

    setSearching(true);
    setError(null);
    try {
      const result = await searchEventPhotos(targetId, session.guestToken, selfieFile);
      setSearchResult(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleLockSession(
          "Your guest session expired. Please re-enter the 6-character access code."
        );
        return;
      }
      setError(err instanceof Error ? err.message : "Face search failed.");
    } finally {
      setSearching(false);
    }
  }

  if (!isClient) {
    return (
      <div className="flex h-52 items-center justify-center text-sm text-[#a1a7b8]">
        Loading event portal...
      </div>
    );
  }

  if (!session) {
    return (
      <PinGateCard
        initialEventId={effectiveEventId}
        showEventInput={allowEventLookup}
        onUnlocked={handleUnlocked}
        sessionNotice={sessionNotice}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#111614]/85 p-5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-xs text-[#d4af37]">Unlocked Event Gallery</p>
          <h3 className="mt-0.5 text-xl font-semibold tracking-tight text-[#f5f2eb]">
            {session.eventTitle}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => handleLockSession()}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 sm:self-auto"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Lock Gallery</span>
        </button>
      </div>

      <SelfieCaptureCard searching={searching} onSearch={handleSearch} />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {searchResult && <MatchedGallery result={searchResult} />}
    </div>
  );
}
