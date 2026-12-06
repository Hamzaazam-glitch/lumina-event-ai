"""Admin event & photo management routes (JWT protected)."""

import logging
from collections import Counter
from typing import Any, Dict, List, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.api.deps import (
    assert_event_owner,
    get_current_admin,
    get_db_client,
    get_storage_service,
)
from app.core.security import SecurityValidationError, hash_pin
from app.db.supabase_client import AdminUser
from app.schemas.models import (
    DeleteResponse,
    EventCreateRequest,
    EventPhotoItem,
    EventPhotosResponse,
    EventResponse,
    EventUpdateRequest,
)
from app.services.storage import StorageService, StorageServiceError

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/events", tags=["Events (Admin)"])


def _normalize_status(raw: Any) -> Literal["active", "archived"]:
    return "archived" if str(raw) == "archived" else "active"


def _to_event_response(
    row: dict[str, Any], photo_count: int = 0, face_count: int = 0
) -> EventResponse:
    return EventResponse(
        id=UUID(str(row["id"])),
        owner_id=UUID(str(row["owner_id"])),
        title=str(row["title"]),
        status=_normalize_status(row.get("status", "active")),
        photo_count=photo_count,
        face_count=face_count,
        share_path=f"/event/{row['id']}",
        created_at=row["created_at"],
    )


def _fetch_counts_for_events(
    client: Client, event_ids: List[str]
) -> tuple[Dict[str, int], Dict[str, int]]:
    """Aggregate photo_count and face_count per event in two flat queries."""
    photo_counts: Counter[str] = Counter()
    face_counts: Counter[str] = Counter()
    if not event_ids:
        return {}, {}

    for eid in event_ids:
        photos_resp: Any = (
            client.table("photos").select("id").eq("event_id", eid).execute()
        )
        faces_resp: Any = (
            client.table("faces").select("id").eq("event_id", eid).execute()
        )
        photo_counts[eid] = len(list(getattr(photos_resp, "data", None) or []))
        face_counts[eid] = len(list(getattr(faces_resp, "data", None) or []))

    return dict(photo_counts), dict(face_counts)


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreateRequest,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
) -> EventResponse:
    """Create a new event with a hashed 6-character alphanumeric guest access code."""
    title = payload.title.strip()
    if not title:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Title cannot be empty."
        )
    try:
        pin_hash = hash_pin(payload.pin)
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    try:
        resp: Any = (
            client.table("events")
            .insert({"owner_id": admin.id, "title": title, "pin_hash": pin_hash, "status": "active"})
            .execute()
        )
        rows = list(getattr(resp, "data", None) or [])
        if not rows:
            raise RuntimeError("Supabase returned no row after event insert.")
        return _to_event_response(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed creating event for admin %s", admin.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create event.",
        ) from exc


@router.get("", response_model=List[EventResponse])
def list_events(
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
) -> List[EventResponse]:
    """List all events owned by the authenticated admin with photo & face counts."""
    try:
        resp: Any = (
            client.table("events")
            .select("id, owner_id, title, status, created_at")
            .eq("owner_id", admin.id)
            .order("created_at", desc=True)
            .execute()
        )
        rows = list(getattr(resp, "data", None) or [])
        event_ids = [str(r["id"]) for r in rows]
        photo_counts, face_counts = _fetch_counts_for_events(client, event_ids)
        return [
            _to_event_response(
                row,
                photo_count=photo_counts.get(str(row["id"]), 0),
                face_count=face_counts.get(str(row["id"]), 0),
            )
            for row in rows
        ]
    except Exception as exc:
        logger.exception("Failed listing events for admin %s", admin.id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to list events.",
        ) from exc


@router.get("/{event_id}", response_model=EventResponse)
def get_event(
    event_id: UUID,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
) -> EventResponse:
    """Retrieve metadata and counts for a single admin-owned event."""
    event_id_str = str(event_id)
    row = assert_event_owner(client, event_id_str, admin.id)
    photo_counts, face_counts = _fetch_counts_for_events(client, [event_id_str])
    return _to_event_response(
        row,
        photo_count=photo_counts.get(event_id_str, 0),
        face_count=face_counts.get(event_id_str, 0),
    )


@router.patch("/{event_id}", response_model=EventResponse)
def update_event(
    event_id: UUID,
    payload: EventUpdateRequest,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
) -> EventResponse:
    """Toggle active/archived status, rename event, or rotate the 6-char access code."""
    event_id_str = str(event_id)
    assert_event_owner(client, event_id_str, admin.id)

    updates: Dict[str, Any] = {}
    if payload.title is not None:
        cleaned = payload.title.strip()
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Title cannot be empty."
            )
        updates["title"] = cleaned
    if payload.status is not None:
        updates["status"] = payload.status
    if payload.access_code is not None:
        try:
            updates["pin_hash"] = hash_pin(payload.access_code)
        except SecurityValidationError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
            ) from exc

    if not updates:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide at least one field to update (title, status, or access_code).",
        )

    try:
        resp: Any = (
            client.table("events")
            .update(updates)
            .eq("id", event_id_str)
            .eq("owner_id", admin.id)
            .execute()
        )
        rows = list(getattr(resp, "data", None) or [])
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
        photo_counts, face_counts = _fetch_counts_for_events(client, [event_id_str])
        return _to_event_response(
            rows[0],
            photo_count=photo_counts.get(event_id_str, 0),
            face_count=face_counts.get(event_id_str, 0),
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Failed updating event %s", event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update event.",
        ) from exc


@router.delete("/{event_id}", response_model=DeleteResponse)
def delete_event(
    event_id: UUID,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
    storage: StorageService = Depends(get_storage_service),
) -> DeleteResponse:
    """Delete an event, its DB records (cascade), and all private storage objects."""
    event_id_str = str(event_id)
    assert_event_owner(client, event_id_str, admin.id)

    try:
        photos_resp: Any = (
            client.table("photos")
            .select("storage_path")
            .eq("event_id", event_id_str)
            .execute()
        )
        storage_paths = [
            str(r["storage_path"])
            for r in (getattr(photos_resp, "data", None) or [])
            if r.get("storage_path")
        ]
        if storage_paths:
            storage.delete_photos(storage_paths)

        client.table("events").delete().eq("id", event_id_str).eq("owner_id", admin.id).execute()
        return DeleteResponse(deleted=True, id=event_id)
    except StorageServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Failed deleting event %s", event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete event.",
        ) from exc


@router.get("/{event_id}/photos", response_model=EventPhotosResponse)
def list_event_photos(
    event_id: UUID,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
    storage: StorageService = Depends(get_storage_service),
) -> EventPhotosResponse:
    """List all photos in an event with face counts and short-lived signed URLs."""
    event_id_str = str(event_id)
    assert_event_owner(client, event_id_str, admin.id)

    try:
        photos_resp: Any = (
            client.table("photos")
            .select("id, event_id, storage_path, status, created_at")
            .eq("event_id", event_id_str)
            .order("created_at", desc=True)
            .execute()
        )
        faces_resp: Any = (
            client.table("faces")
            .select("photo_id")
            .eq("event_id", event_id_str)
            .execute()
        )
    except Exception as exc:
        logger.exception("Failed fetching photos for event %s", event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch event photos.",
        ) from exc

    face_counter: Counter[str] = Counter(
        str(f["photo_id"]) for f in (getattr(faces_resp, "data", None) or []) if f.get("photo_id")
    )

    photo_rows = list(getattr(photos_resp, "data", None) or [])
    storage_paths = [str(row["storage_path"]) for row in photo_rows if row.get("storage_path")]
    signed_urls = storage.create_signed_urls(storage_paths)

    items: List[EventPhotoItem] = []
    for row in photo_rows:
        pid = str(row["id"])
        path = str(row.get("storage_path") or "")
        signed_url = signed_urls.get(path)
        if not signed_url:
            logger.warning(
                "Skipping event photo %s because signed URL could not be created for %s",
                pid,
                path,
            )
            continue
        items.append(
            EventPhotoItem(
                id=UUID(pid),
                event_id=UUID(str(row["event_id"])),
                status=str(row["status"]),
                face_count=face_counter.get(pid, 0),
                created_at=row["created_at"],
                signed_url=signed_url,
            )
        )

    return EventPhotosResponse(event_id=event_id, total=len(items), photos=items)


@router.delete("/{event_id}/photos/{photo_id}", response_model=DeleteResponse)
def delete_event_photo(
    event_id: UUID,
    photo_id: UUID,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
    storage: StorageService = Depends(get_storage_service),
) -> DeleteResponse:
    """Delete a single photo record (cascading faces/embeddings) and remove its storage object."""
    event_id_str = str(event_id)
    photo_id_str = str(photo_id)
    assert_event_owner(client, event_id_str, admin.id)

    try:
        photo_resp: Any = (
            client.table("photos")
            .select("id, storage_path")
            .eq("id", photo_id_str)
            .eq("event_id", event_id_str)
            .limit(1)
            .execute()
        )
        rows = list(getattr(photo_resp, "data", None) or [])
        if not rows:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo not found.")

        storage_path = str(rows[0]["storage_path"])
        storage.delete_photos([storage_path])
        client.table("photos").delete().eq("id", photo_id_str).eq("event_id", event_id_str).execute()
        return DeleteResponse(deleted=True, id=photo_id)
    except HTTPException:
        raise
    except StorageServiceError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Failed deleting photo %s in event %s", photo_id_str, event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete photo.",
        ) from exc
