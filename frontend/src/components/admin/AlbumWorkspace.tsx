"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { EventQrModal } from "@/components/admin/EventQrModal";
import {
  deleteEvent,
  deleteEventPhoto,
  getAlbumStatus,
  listEventPhotos,
  updateEvent,
  uploadAlbumPhotos,
} from "@/lib/api";
import type { AlbumStatusResponse, EventItem, EventPhotoItem } from "@/lib/types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateStudioCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

interface AlbumWorkspaceProps {
  event: EventItem;
  accessToken: string;
  knownAccessCode?: string;
  onEventUpdated: (updated: EventItem, newAccessCode?: string) => void;
  onEventDeleted: (eventId: string) => void;
  onCountsChanged: () => void;
}

const ACCEPTED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export function AlbumWorkspace({
  event,
  accessToken,
  knownAccessCode,
  onEventUpdated,
  onEventDeleted,
  onCountsChanged,
}: AlbumWorkspaceProps) {
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [status, setStatus] = useState<AlbumStatusResponse | null>(null);
  const [photos, setPhotos] = useState<EventPhotoItem[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${event.share_path}`
      : event.share_path;

  const fetchStatusAndPhotos = useCallback(async () => {
    try {
      const [nextStatus, nextPhotos] = await Promise.all([
        getAlbumStatus(accessToken, event.id),
        listEventPhotos(accessToken, event.id),
      ]);
      setStatus(nextStatus ?? null);
      setPhotos(Array.isArray(nextPhotos?.photos) ? nextPhotos.photos : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load event details.");
    } finally {
      setLoadingPhotos(false);
    }
  }, [accessToken, event.id]);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      try {
        const [nextStatus, nextPhotos] = await Promise.all([
          getAlbumStatus(accessToken, event.id),
          listEventPhotos(accessToken, event.id),
        ]);
        if (!cancelled) {
          setStatus(nextStatus ?? null);
          setPhotos(Array.isArray(nextPhotos?.photos) ? nextPhotos.photos : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load album status.");
        }
      } finally {
        if (!cancelled) setLoadingPhotos(false);
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [accessToken, event.id]);

  useEffect(() => {
    if (!status) return;
    const activeJobs = status.queued + status.processing;
    if (activeJobs === 0) return;

    const timer = window.setInterval(() => {
      void fetchStatusAndPhotos().then(() => onCountsChanged());
    }, 2000);
    return () => window.clearInterval(timer);
  }, [status, fetchStatusAndPhotos, onCountsChanged]);

  function addFiles(incoming: FileList | File[]) {
    const valid = Array.from(incoming).filter(
      (f) => ACCEPTED_MIME.has(f.type.toLowerCase()) || /\.(jpe?g|png|webp)$/i.test(f.name)
    );
    if (valid.length === 0) {
      setError("Please select JPG, PNG, or WEBP image files.");
      return;
    }
    setError(null);
    setQueuedFiles((prev) => [...prev, ...valid]);
  }

  async function handleUpload() {
    if (queuedFiles.length === 0 || uploading) return;
    setError(null);
    setUploading(true);
    setUploadProgress({ done: 0, total: queuedFiles.length });

    try {
      await uploadAlbumPhotos(accessToken, event.id, queuedFiles, (done, total) => {
        setUploadProgress({ done, total });
      });
      setQueuedFiles([]);
      await fetchStatusAndPhotos();
      onCountsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleToggleStatus() {
    setError(null);
    setBusyAction("status");
    const nextStatus = event.status === "active" ? "archived" : "active";
    try {
      const updated = await updateEvent(accessToken, event.id, { status: nextStatus });
      onEventUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed updating event status.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRotateCode() {
    setError(null);
    setBusyAction("rotate");
    const nextCode = generateStudioCode();
    try {
      const updated = await updateEvent(accessToken, event.id, { access_code: nextCode });
      onEventUpdated(updated, nextCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed rotating access code.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteEvent() {
    setError(null);
    setBusyAction("delete");
    try {
      await deleteEvent(accessToken, event.id);
      setConfirmDeleteEvent(false);
      onEventDeleted(event.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed deleting event.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteSinglePhoto(photoId: string) {
    setError(null);
    setDeletingPhotoId(photoId);
    try {
      await deleteEventPhoto(accessToken, event.id, photoId);
      setPhotos((prev) => prev.filter((p) => p.id !== photoId));
      await fetchStatusAndPhotos();
      onCountsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed deleting photo.");
    } finally {
      setDeletingPhotoId(null);
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setError("Could not copy link automatically.");
    }
  }

  async function copyGuestInvite() {
    const inviteText = knownAccessCode
      ? `${event.title}\nGallery Link: ${shareUrl}\nAccess Code: ${knownAccessCode}`
      : `${event.title}\nGallery Link: ${shareUrl}`;
    try {
      await navigator.clipboard.writeText(inviteText);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setError("Could not copy guest invite.");
    }
  }

  const indexingActive = status ? status.queued + status.processing > 0 : false;
  const isArchived = event.status === "archived";

  return (
    <div className="space-y-6">
      {/* Event Header & Management Controls */}
      <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-semibold tracking-tight text-[#f5f2eb]">
                {event.title}
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                  isArchived
                    ? "border-amber-400/30 bg-amber-500/10 text-amber-300"
                    : "border-[#10b981]/35 bg-[#10b981]/10 text-[#10b981]"
                }`}
              >
                {isArchived ? "Archived" : "Active"}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-[#a8a59c]">ID: {event.id}</p>
            {knownAccessCode && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/30 bg-[#d4af37]/10 px-2.5 py-1 font-mono text-xs text-[#d4af37]">
                <KeyRound className="h-3.5 w-3.5" />
                <span>Passcode: {knownAccessCode}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyGuestInvite}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#d4af37] px-3 py-2 text-xs font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99]"
            >
              {copiedInvite ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Invite Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Guest Invite</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10"
            >
              <QrCode className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>QR Code</span>
            </button>

            <button
              type="button"
              onClick={copyShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#10b981]" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>

            <Link
              href={event.share_path}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10"
            >
              <span>Guest View</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Studio Lifecycle Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleToggleStatus()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/30 px-3 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:border-white/25 disabled:opacity-50"
          >
            {busyAction === "status" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Archive className="h-3.5 w-3.5 text-[#d4af37]" />
            )}
            <span>{isArchived ? "Reactivate Gallery" : "Archive Gallery"}</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleRotateCode()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/30 px-3 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:border-white/25 disabled:opacity-50"
          >
            {busyAction === "rotate" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5 text-[#10b981]" />
            )}
            <span>Rotate Access Code</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setConfirmDeleteEvent(true)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 transition hover:bg-red-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Event</span>
          </button>
        </div>

        {confirmDeleteEvent && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-red-400/35 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-100">
              Permanently delete <strong>{event.title}</strong> and all stored event photos?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEvent(false)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#f5f2eb] hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === "delete"}
                onClick={() => void handleDeleteEvent()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {busyAction === "delete" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Indexing Progress Bar */}
      <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#f5f2eb]">Live Indexing Status</h3>
            <p className="mt-0.5 text-xs text-[#a8a59c]">
              Uploaded photographs are processed one-by-one for instant guest matching.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchStatusAndPhotos()}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/10"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${indexingActive ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-xs font-medium">
            <span className="text-[#f5f2eb]">
              {status
                ? indexingActive
                  ? `Indexing ${status.completed + status.failed} of ${status.total_photos} photos...`
                  : status.total_photos > 0
                  ? `All ${status.total_photos} photos processed`
                  : "No photos uploaded yet"
                : "Loading status..."}
            </span>
            <span className="font-mono text-[#d4af37]">
              {status ? `${status.progress_percent}%` : "—"}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#d4af37] transition-all duration-300"
              style={{ width: `${status?.progress_percent ?? 0}%` }}
            />
          </div>
        </div>

        {status && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatPill label="Total Photos" value={status.total_photos} />
            <StatPill label="Queued" value={status.queued + status.processing} />
            <StatPill label="Completed" value={status.completed} tone="emerald" />
            <StatPill
              label="Failed"
              value={status.failed}
              tone={status.failed > 0 ? "red" : "neutral"}
            />
            <StatPill label="Faces Indexed" value={status.total_faces} tone="gold" />
          </div>
        )}
      </div>

      {/* Drag-and-Drop Bulk Album Uploader */}
      <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <h3 className="text-sm font-semibold text-[#f5f2eb]">Bulk Album Uploader</h3>
        <p className="mt-0.5 text-xs text-[#a8a59c]">
          Drop solo or group photos (JPG, PNG, WEBP) to add them to this gallery.
        </p>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files.length > 0) {
              addFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-9 text-center transition ${
            isDragging
              ? "border-[#d4af37] bg-[#d4af37]/10"
              : "border-white/20 bg-black/30 hover:border-[#d4af37]/50 hover:bg-black/40"
          }`}
        >
          <UploadCloud className="h-8 w-8 text-[#d4af37]" />
          <p className="mt-2.5 text-sm font-medium text-[#f5f2eb]">
            Drag &amp; drop event photos here, or click to browse
          </p>
          <p className="mt-1 text-xs text-[#a8a59c]">Up to 15 MB per image</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {queuedFiles.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-medium text-[#f5f2eb]">
              <span className="inline-flex items-center gap-1.5">
                <ImagePlus className="h-4 w-4 text-[#d4af37]" />
                {queuedFiles.length} photo{queuedFiles.length === 1 ? "" : "s"} ready to upload
              </span>
              <button
                type="button"
                onClick={() => setQueuedFiles([])}
                className="text-[#a8a59c] hover:text-white"
              >
                Clear list
              </button>
            </div>

            <div className="max-h-40 divide-y divide-white/10 overflow-y-auto rounded-xl border border-white/10 bg-black/35">
              {queuedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-[#f5f2eb]">{file.name}</span>
                  <div className="ml-3 flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[#a8a59c]">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() =>
                        setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-0.5 text-[#a8a59c] hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {uploading && uploadProgress && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-[#a8a59c]">
                  <span>Uploading to private storage...</span>
                  <span className="font-mono">
                    {uploadProgress.done}/{uploadProgress.total}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#d4af37] transition-all duration-200"
                    style={{
                      width: `${Math.round((uploadProgress.done / uploadProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {uploading
                  ? "Uploading & Queuing..."
                  : `Upload ${queuedFiles.length} Photo${queuedFiles.length === 1 ? "" : "s"}`}
              </span>
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}
      </div>

      {/* Event Photo Gallery Grid */}
      <div className="rounded-2xl border border-white/10 bg-[#111614]/85 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#f5f2eb]">
              Event Photo Gallery ({photos.length})
            </h3>
            <p className="mt-0.5 text-xs text-[#a8a59c]">
              Inspect indexed portraits or remove individual photos from this event.
            </p>
          </div>
        </div>

        {loadingPhotos ? (
          <div className="flex h-36 items-center justify-center text-xs text-[#a8a59c]">
            Loading gallery thumbnails...
          </div>
        ) : photos.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/25 p-8 text-center text-xs text-[#a8a59c]">
            No photos uploaded to this event yet.
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((photo) => {
              const badge =
                photo.status === "completed"
                  ? { label: "Indexed", cls: "border-[#10b981]/35 bg-[#10b981]/15 text-[#10b981]" }
                  : photo.status === "failed"
                  ? { label: "Failed", cls: "border-red-400/35 bg-red-500/15 text-red-200" }
                  : { label: "Processing", cls: "border-[#d4af37]/35 bg-[#d4af37]/15 text-[#d4af37]" };

              return (
                <div
                  key={photo.id}
                  className="group relative overflow-hidden rounded-xl border border-white/10 bg-[#0a0d0c]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-black/50">
                    <Image
                      src={photo.signed_url}
                      alt={`Event photo ${photo.id.slice(0, 8)}`}
                      fill
                      unoptimized
                      className="object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <span
                      className={`absolute left-2.5 top-2.5 rounded-full border px-2 py-0.5 text-[10px] font-medium backdrop-blur-md ${badge.cls}`}
                    >
                      {badge.label}
                    </span>

                    <button
                      type="button"
                      aria-label={`Delete photo ${photo.id.slice(0, 8)}`}
                      disabled={deletingPhotoId === photo.id}
                      onClick={() => void handleDeleteSinglePhoto(photo.id)}
                      className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg border border-red-400/30 bg-black/75 px-2 py-1 text-[11px] font-medium text-red-200 opacity-0 backdrop-blur-md transition group-hover:opacity-100 hover:bg-red-600 hover:text-white disabled:opacity-60"
                    >
                      {deletingPhotoId === photo.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      <span>Delete</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2 text-[11px] text-[#a8a59c]">
                    <span className="inline-flex items-center gap-1 font-mono text-[#f5f2eb]">
                      <Users className="h-3 w-3 text-[#d4af37]" />
                      {photo.face_count} {photo.face_count === 1 ? "face" : "faces"}
                    </span>
                    <span className="font-mono">{photo.id.slice(0, 8)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showQrModal && (
        <EventQrModal
          eventTitle={event.title}
          shareUrl={shareUrl}
          accessCode={knownAccessCode}
          onClose={() => setShowQrModal(false)}
        />
      )}
    </div>
  );
}

function StatPill({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "emerald" | "red" | "gold";
}) {
  const toneStyles: Record<string, string> = {
    neutral: "border-white/10 bg-black/30 text-[#f5f2eb]",
    emerald: "border-[#10b981]/25 bg-[#10b981]/10 text-[#10b981]",
    red: "border-red-400/25 bg-red-500/10 text-red-200",
    gold: "border-[#d4af37]/25 bg-[#d4af37]/10 text-[#d4af37]",
  };
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${toneStyles[tone]}`}>
      <p className="text-[11px] font-medium opacity-80">{label}</p>
      <p className="mt-0.5 font-mono text-lg font-semibold">{value}</p>
    </div>
  );
}
