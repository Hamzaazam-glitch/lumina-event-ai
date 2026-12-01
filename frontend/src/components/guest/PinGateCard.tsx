"use client";

import { useState } from "react";
import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { verifyGuestPin } from "@/lib/api";
import type { GuestVerifyPinResponse } from "@/lib/types";

interface PinGateCardProps {
  initialEventId?: string;
  showEventInput?: boolean;
  onUnlocked: (auth: GuestVerifyPinResponse) => void;
  sessionNotice?: string | null;
}

export function extractEventId(rawInput: string): string {
  const cleaned = rawInput.trim();
  const match = cleaned.match(/\/event\/([a-zA-Z0-9-]+)/);
  return match ? match[1] : cleaned;
}

export function normalizeAccessCode(value: string): string {
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6);
}

export function PinGateCard({
  initialEventId = "",
  showEventInput = false,
  onUnlocked,
  sessionNotice,
}: PinGateCardProps) {
  const [eventInput, setEventInput] = useState(initialEventId);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetEventId = showEventInput ? extractEventId(eventInput) : initialEventId;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!targetEventId) {
      setError("Please paste an Event ID or share link from your photographer.");
      return;
    }
    const normalized = normalizeAccessCode(code);
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      setError("Access code must be exactly 6 letters or numbers (A-Z, 0-9).");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const result = await verifyGuestPin(targetEventId, normalized);
      onUnlocked(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to verify access code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-enter mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-[#111614]/85 p-7 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl sm:p-8">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 text-[#d4af37]">
        <KeyRound className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-xl font-semibold tracking-tight text-[#f5f2eb]">
        {showEventInput ? "Enter Event Gallery" : "Enter Event Access Code"}
      </h3>
      <p className="mt-1.5 text-sm text-[#a8a59c]">
        {showEventInput
          ? "Paste your event link or ID and enter the 6-character code shared by your photographer."
          : "This private gallery is protected. Enter the 6-character access code shared by your photographer."}
      </p>

      {sessionNotice && (
        <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          {sessionNotice}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {showEventInput && (
          <div>
            <label
              htmlFor="guest-event-input"
              className="mb-1.5 block text-xs font-medium text-[#f5f2eb]"
            >
              Event Link or Event ID
            </label>
            <input
              id="guest-event-input"
              type="text"
              required
              value={eventInput}
              onChange={(e) => setEventInput(e.target.value)}
              placeholder="Paste /event/... link or UUID"
              className="w-full rounded-xl border border-white/12 bg-black/35 px-3.5 py-2.5 font-mono text-xs text-[#f5f2eb] placeholder:text-zinc-500 outline-none transition focus:border-[#d4af37]/60 focus:ring-2 focus:ring-[#d4af37]/20"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="guest-pin-input"
            className="mb-1.5 block text-xs font-medium text-[#f5f2eb]"
          >
            6-Character Access Code
          </label>
          <input
            id="guest-pin-input"
            type="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(normalizeAccessCode(e.target.value))}
            placeholder="A7X9K2"
            className="w-full rounded-xl border border-white/12 bg-black/35 py-3 text-center font-mono text-xl font-semibold tracking-[0.38em] text-[#f5f2eb] placeholder:tracking-[0.25em] placeholder:text-zinc-600 outline-none transition focus:border-[#d4af37]/60 focus:ring-2 focus:ring-[#d4af37]/20"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading || code.length !== 6}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{loading ? "Verifying Code..." : "Unlock Event Search"}</span>
        </button>
      </form>

      <p className="mt-5 flex items-center gap-2 text-xs text-[#a8a59c]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#10b981]" />
        <span>Your selfie is used only for this search and never stored in the album.</span>
      </p>
    </div>
  );
}
