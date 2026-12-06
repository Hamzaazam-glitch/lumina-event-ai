import type {
  AdminSessionResponse,
  AdminSignupCheckResponse,
  AlbumStatusResponse,
  AlbumUploadResponse,
  DeleteResponse,
  EventItem,
  EventPhotosResponse,
  EventUpdatePayload,
  FaceSearchResponse,
  GuestVerifyPinResponse,
} from "./types";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
)
  .trim()
  .replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (res.ok) {
        throw new ApiError(
          "Unexpected non-JSON response from API server. Check NEXT_PUBLIC_API_BASE_URL.",
          res.status
        );
      }
      data = null;
    }
  }
  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed with status ${res.status}`;
    throw new ApiError(detail, res.status);
  }
  if (data === null) {
    throw new ApiError(
      "Received empty response from API server. Check NEXT_PUBLIC_API_BASE_URL.",
      res.status
    );
  }
  return data as T;
}

export async function verifyAdminSession(accessToken: string): Promise<AdminSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/admin/session`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseResponse<AdminSessionResponse>(res);
}

export async function checkAdminSignup(email: string): Promise<AdminSignupCheckResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/admin/check-signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return parseResponse<AdminSignupCheckResponse>(res);
}

export async function listEvents(accessToken: string): Promise<EventItem[]> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const parsed = await parseResponse<EventItem[]>(res);
  return Array.isArray(parsed) ? parsed : [];
}

export async function createEvent(
  accessToken: string,
  title: string,
  pin: string
): Promise<EventItem> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ title, pin }),
  });
  return parseResponse<EventItem>(res);
}

export async function updateEvent(
  accessToken: string,
  eventId: string,
  payload: EventUpdatePayload
): Promise<EventItem> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events/${eventId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<EventItem>(res);
}

export async function deleteEvent(
  accessToken: string,
  eventId: string
): Promise<DeleteResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events/${eventId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseResponse<DeleteResponse>(res);
}

export async function listEventPhotos(
  accessToken: string,
  eventId: string
): Promise<EventPhotosResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events/${eventId}/photos`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const parsed = await parseResponse<EventPhotosResponse>(res);
  return {
    event_id: parsed?.event_id ?? eventId,
    total: typeof parsed?.total === "number" ? parsed.total : 0,
    photos: Array.isArray(parsed?.photos) ? parsed.photos : [],
  };
}

export async function deleteEventPhoto(
  accessToken: string,
  eventId: string,
  photoId: string
): Promise<DeleteResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/events/${eventId}/photos/${photoId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseResponse<DeleteResponse>(res);
}

export async function uploadAlbumPhotos(
  accessToken: string,
  eventId: string,
  files: File[],
  onProgress?: (completedFiles: number, totalFiles: number) => void
): Promise<AlbumUploadResponse> {
  const chunkSize = 2;
  const allUploaded: AlbumUploadResponse["photos"] = [];
  for (let i = 0; i < files.length; i += chunkSize) {
    const chunk = files.slice(i, i + chunkSize);
    const formData = new FormData();
    formData.append("event_id", eventId);
    for (const file of chunk) {
      formData.append("files", file);
    }

    const res = await fetch(`${API_BASE_URL}/api/v1/albums/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    });
    const parsed = await parseResponse<AlbumUploadResponse>(res);
    allUploaded.push(...parsed.photos);
    onProgress?.(Math.min(i + chunk.length, files.length), files.length);
  }

  return {
    event_id: eventId,
    uploaded_count: allUploaded.length,
    photos: allUploaded,
  };
}

export async function getAlbumStatus(
  accessToken: string,
  eventId: string
): Promise<AlbumStatusResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/albums/${eventId}/status`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseResponse<AlbumStatusResponse>(res);
}

export async function verifyGuestPin(
  eventId: string,
  pin: string
): Promise<GuestVerifyPinResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/guest/verify-pin`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event_id: eventId, pin }),
  });
  return parseResponse<GuestVerifyPinResponse>(res);
}

export async function searchEventPhotos(
  eventId: string,
  guestToken: string,
  selfieFile: File
): Promise<FaceSearchResponse> {
  const formData = new FormData();
  formData.append("event_id", eventId);
  formData.append("selfie", selfieFile);

  const res = await fetch(`${API_BASE_URL}/api/v1/search`, {
    method: "POST",
    headers: { "X-Guest-Token": guestToken },
    body: formData,
  });
  return parseResponse<FaceSearchResponse>(res);
}
