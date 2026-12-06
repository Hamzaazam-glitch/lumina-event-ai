"""Pydantic v2 request and response schemas."""

from datetime import datetime
from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    cv_loaded: bool
    worker_running: bool


class AdminSignupCheckRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)


class AdminSignupCheckResponse(BaseModel):
    allowed: bool
    detail: str


class AdminSessionResponse(BaseModel):
    id: str
    email: Optional[str] = None
    authorized: bool = True


class EventCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    pin: str = Field(
        ...,
        min_length=6,
        max_length=6,
        pattern=r"^[A-Za-z0-9]{6}$",
        description="6-character alphanumeric guest access code",
    )


class EventUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)
    status: Optional[Literal["active", "archived"]] = None
    access_code: Optional[str] = Field(
        default=None,
        min_length=6,
        max_length=6,
        pattern=r"^[A-Za-z0-9]{6}$",
        description="New 6-character alphanumeric guest access code",
    )


class EventResponse(BaseModel):
    id: UUID
    owner_id: UUID
    title: str
    status: Literal["active", "archived"] = "active"
    photo_count: int = 0
    face_count: int = 0
    share_path: str
    created_at: datetime


class EventPhotoItem(BaseModel):
    id: UUID
    event_id: UUID
    status: str
    face_count: int
    created_at: datetime
    signed_url: str


class EventPhotosResponse(BaseModel):
    event_id: UUID
    total: int
    photos: List[EventPhotoItem]


class DeleteResponse(BaseModel):
    deleted: bool
    id: UUID


class UploadedPhotoItem(BaseModel):
    photo_id: UUID
    job_id: UUID
    filename: str
    storage_path: str
    status: str


class AlbumUploadResponse(BaseModel):
    event_id: UUID
    uploaded_count: int
    photos: List[UploadedPhotoItem]


class AlbumStatusResponse(BaseModel):
    event_id: UUID
    total_photos: int
    queued: int
    processing: int
    completed: int
    failed: int
    total_faces: int
    progress_percent: float


class GuestVerifyPinRequest(BaseModel):
    event_id: UUID
    pin: str = Field(..., min_length=6, max_length=6, pattern=r"^[A-Za-z0-9]{6}$")


class GuestVerifyPinResponse(BaseModel):
    event_id: UUID
    event_title: str
    guest_token: str
    expires_in: int


class MatchedPhotoItem(BaseModel):
    photo_id: UUID
    similarity: float
    signed_url: str


class SearchLatencyBreakdown(BaseModel):
    cv_ms: float
    db_ms: float
    storage_ms: float
    total_ms: float


class FaceSearchResponse(BaseModel):
    event_id: UUID
    threshold: float
    match_count: int
    matches: List[MatchedPhotoItem]
    latency: SearchLatencyBreakdown
    message: Optional[str] = None
