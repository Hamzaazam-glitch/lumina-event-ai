export type EventStatus = "active" | "archived";

export interface EventItem {
  id: string;
  owner_id: string;
  title: string;
  status: EventStatus;
  photo_count: number;
  face_count: number;
  share_path: string;
  created_at: string;
}

export interface EventUpdatePayload {
  title?: string;
  status?: EventStatus;
  access_code?: string;
}

export interface AdminSessionResponse {
  id: string;
  email: string | null;
  authorized: boolean;
}

export interface AdminSignupCheckResponse {
  allowed: boolean;
  detail: string;
}

export interface EventPhotoItem {
  id: string;
  event_id: string;
  status: string;
  face_count: number;
  created_at: string;
  signed_url: string;
}

export interface EventPhotosResponse {
  event_id: string;
  total: number;
  photos: EventPhotoItem[];
}

export interface DeleteResponse {
  deleted: boolean;
  id: string;
}

export interface UploadedPhotoItem {
  photo_id: string;
  job_id: string;
  filename: string;
  storage_path: string;
  status: string;
}

export interface AlbumUploadResponse {
  event_id: string;
  uploaded_count: number;
  photos: UploadedPhotoItem[];
}

export interface AlbumStatusResponse {
  event_id: string;
  total_photos: number;
  queued: number;
  processing: number;
  completed: number;
  failed: number;
  total_faces: number;
  progress_percent: number;
}

export interface GuestVerifyPinResponse {
  event_id: string;
  event_title: string;
  guest_token: string;
  expires_in: number;
}

export interface MatchedPhotoItem {
  photo_id: string;
  similarity: number;
  signed_url: string;
}

export interface SearchLatencyBreakdown {
  cv_ms: number;
  db_ms: number;
  storage_ms: number;
  total_ms: number;
}

export interface FaceSearchResponse {
  event_id: string;
  threshold: number;
  match_count: number;
  matches: MatchedPhotoItem[];
  latency: SearchLatencyBreakdown;
  message?: string | null;
}
