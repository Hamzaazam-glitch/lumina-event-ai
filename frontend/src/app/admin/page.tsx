"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  FolderKanban,
  Images,
  LogOut,
  Plus,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { SpatialMeshBackground } from "@/components/SpatialMeshBackground";
import { AdminAuthCard } from "@/components/admin/AdminAuthCard";
import { AlbumWorkspace } from "@/components/admin/AlbumWorkspace";
import { normalizeAccessCode } from "@/components/guest/PinGateCard";
import { createEvent, listEvents } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type { EventItem } from "@/lib/types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateAccessCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export default function AdminDashboardPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [knownCodes, setKnownCodes] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [pin, setPin] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshEvents = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride ?? accessToken;
    if (!token) return;
    try {
      const fetched = await listEvents(token);
      setEvents(fetched);
      setSelectedEventId((prev) =>
        prev && fetched.some((ev) => ev.id === prev) ? prev : fetched[0]?.id ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed refreshing events.");
    }
  }, [accessToken]);

  const fetchSessionAndEvents = useCallback(async () => {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session) {
        setAccessToken(null);
        setUserEmail(null);
        setEvents([]);
        return;
      }
      setAccessToken(session.access_token);
      setUserEmail(session.user.email ?? null);

      const fetched = await listEvents(session.access_token);
      setEvents(fetched);
      setSelectedEventId((prev) =>
        prev && fetched.some((ev) => ev.id === prev) ? prev : fetched[0]?.id ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading dashboard.");
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        const session = data.session;
        if (!session) {
          setAccessToken(null);
          setUserEmail(null);
          setEvents([]);
          return;
        }
        setAccessToken(session.access_token);
        setUserEmail(session.user.email ?? null);

        const fetched = await listEvents(session.access_token);
        if (!active) return;
        setEvents(fetched);
        setSelectedEventId((prev) =>
          prev && fetched.some((ev) => ev.id === prev) ? prev : fetched[0]?.id ?? null
        );
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed loading dashboard.");
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;
    const normalized = normalizeAccessCode(pin);
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      setError("Access code must be 6 uppercase letters or digits (A-Z, 0-9).");
      return;
    }

    setError(null);
    setCreating(true);
    try {
      const created = await createEvent(accessToken, title.trim(), normalized);
      setEvents((prev) => [created, ...prev]);
      setKnownCodes((prev) => ({ ...prev, [created.id]: normalized }));
      setSelectedEventId(created.id);
      setTitle("");
      setPin("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create event.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSignOut() {
    try {
      const supabase = getSupabaseBrowserClient();
      await supabase.auth.signOut();
      setAccessToken(null);
      setUserEmail(null);
      setEvents([]);
      setSelectedEventId(null);
      setKnownCodes({});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign out failed.");
    }
  }

  const selectedEvent = events.find((ev) => ev.id === selectedEventId) ?? null;
  const totalPhotos = events.reduce((acc, ev) => acc + (ev.photo_count || 0), 0);
  const totalFaces = events.reduce((acc, ev) => acc + (ev.face_count || 0), 0);
  const activeGalleries = events.filter((ev) => ev.status === "active").length;

  return (
    <div className="relative min-h-screen bg-[#0a0d0c] text-[#f5f2eb]">
      <SpatialMeshBackground />
      <div className="relative z-10">
        <Navbar
          rightSlot={
            accessToken ? (
              <div className="flex items-center gap-3">
                {userEmail && (
                  <span className="hidden text-xs text-[#a8a59c] sm:inline">{userEmail}</span>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : null
          }
        />

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          {checkingSession ? (
            <div className="flex h-64 items-center justify-center text-sm text-[#a8a59c]">
              Checking session...
            </div>
          ) : !accessToken ? (
            <div className="py-10">
              <AdminAuthCard
                onAuthenticated={() => {
                  setCheckingSession(true);
                  void fetchSessionAndEvents();
                }}
              />
            </div>
          ) : (
            <div className="space-y-8">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-[#f5f2eb]">
                    Lumina Event AI Studio
                  </h1>
                  <p className="text-xs text-[#a8a59c]">
                    Manage private event galleries, access passcodes, and guest invites.
                  </p>
                </div>
              </div>

              {/* Top KPI Overview Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard
                  label="Total Events"
                  value={events.length}
                  icon={<FolderKanban className="h-4 w-4 text-[#d4af37]" />}
                />
                <KpiCard
                  label="Total Photos"
                  value={totalPhotos}
                  icon={<Images className="h-4 w-4 text-[#f5f2eb]" />}
                />
                <KpiCard
                  label="Indexed Faces"
                  value={totalFaces}
                  icon={<Users className="h-4 w-4 text-[#d4af37]" />}
                />
                <KpiCard
                  label="Active Galleries"
                  value={activeGalleries}
                  icon={<Activity className="h-4 w-4 text-[#10b981]" />}
                />
              </div>

              <div className="grid gap-8 lg:grid-cols-12">
                {/* Left Sidebar: Create Event + Event List */}
                <aside className="space-y-6 lg:col-span-4">
                  <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
                      <Sparkles className="h-4 w-4 text-[#d4af37]" />
                      Create New Event
                    </h2>
                    <form onSubmit={handleCreateEvent} className="mt-4 space-y-3">
                      <div>
                        <label
                          htmlFor="event-title"
                          className="mb-1 block text-xs font-medium text-[#a8a59c]"
                        >
                          Event Title
                        </label>
                        <input
                          id="event-title"
                          type="text"
                          required
                          maxLength={120}
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="e.g. Convocation 2026"
                          className="w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 text-sm text-[#f5f2eb] placeholder:text-zinc-500 outline-none transition focus:border-[#d4af37]/60 focus:ring-2 focus:ring-[#d4af37]/20"
                        />
                      </div>
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label
                            htmlFor="event-pin"
                            className="text-xs font-medium text-[#a8a59c]"
                          >
                            6-Character Access Code
                          </label>
                          <button
                            type="button"
                            onClick={() => setPin(generateAccessCode())}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#d4af37] transition hover:text-[#e1c158]"
                          >
                            <Wand2 className="h-3 w-3" />
                            <span>Generate Code</span>
                          </button>
                        </div>
                        <input
                          id="event-pin"
                          type="text"
                          autoCapitalize="characters"
                          autoComplete="off"
                          spellCheck={false}
                          pattern="[A-Za-z0-9]{6}"
                          maxLength={6}
                          required
                          value={pin}
                          onChange={(e) => setPin(normalizeAccessCode(e.target.value))}
                          placeholder="A7X9K2"
                          className="w-full rounded-xl border border-white/12 bg-black/35 px-3 py-2 font-mono text-sm tracking-[0.25em] text-[#f5f2eb] placeholder:text-zinc-600 outline-none transition focus:border-[#d4af37]/60 focus:ring-2 focus:ring-[#d4af37]/20"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={creating}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#d4af37] px-4 py-2 text-sm font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:opacity-60"
                      >
                        <Plus className="h-4 w-4" />
                        <span>{creating ? "Creating..." : "Create Event"}</span>
                      </button>
                    </form>

                    {error && (
                      <div
                        role="alert"
                        className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                      >
                        {error}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                    <h2 className="text-sm font-semibold text-[#f5f2eb]">
                      Your Events ({events.length})
                    </h2>
                    {events.length === 0 ? (
                      <p className="mt-3 text-xs text-[#a8a59c]">
                        Create your first event above to begin uploading photos.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {events.map((ev) => {
                          const active = ev.id === selectedEventId;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => setSelectedEventId(ev.id)}
                              className={`w-full rounded-xl border p-3 text-left transition hover:-translate-y-px ${
                                active
                                  ? "border-[#d4af37]/55 bg-[#d4af37]/15 text-[#f5f2eb]"
                                  : "border-white/10 bg-black/25 text-[#f5f2eb] hover:border-white/20 hover:bg-white/5"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-sm font-medium">{ev.title}</p>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                                    ev.status === "archived"
                                      ? "bg-amber-500/15 text-amber-300"
                                      : "bg-[#10b981]/15 text-[#10b981]"
                                  }`}
                                >
                                  {ev.status}
                                </span>
                              </div>
                              <p className="mt-1 flex items-center justify-between text-[11px] text-[#a8a59c]">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3 w-3" />
                                  {new Date(ev.created_at).toLocaleDateString()}
                                </span>
                                <span className="font-mono">{ev.photo_count} photos</span>
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </aside>

                {/* Right Main Workspace */}
                <section className="lg:col-span-8">
                  {selectedEvent ? (
                    <AlbumWorkspace
                      key={selectedEvent.id}
                      event={selectedEvent}
                      accessToken={accessToken}
                      knownAccessCode={knownCodes[selectedEvent.id]}
                      onEventUpdated={(updated, newCode) => {
                        setEvents((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                        if (newCode) {
                          setKnownCodes((prev) => ({ ...prev, [updated.id]: newCode }));
                        }
                      }}
                      onEventDeleted={(deletedId) => {
                        setEvents((prev) => {
                          const next = prev.filter((item) => item.id !== deletedId);
                          setSelectedEventId(next[0]?.id ?? null);
                          return next;
                        });
                      }}
                      onCountsChanged={() => void refreshEvents()}
                    />
                  ) : (
                    <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#111614]/65 p-8 text-center backdrop-blur-xl">
                      <p className="text-sm font-medium text-[#f5f2eb]">No event selected</p>
                      <p className="mt-1 text-xs text-[#a8a59c]">
                        Create an event on the left to upload photos and share your QR invite.
                      </p>
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-5 shadow-[0_14px_38px_rgba(0,0,0,0.4)] backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-[#a8a59c]">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/35">
          {icon}
        </span>
      </div>
      <p className="mt-3 font-mono text-2xl font-semibold text-[#f5f2eb]">{value}</p>
    </div>
  );
}
