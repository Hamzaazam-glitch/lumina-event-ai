"""Admin album upload and live indexing status routes."""

import logging
from pathlib import Path
from typing import Any, List
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from supabase import Client

from app.api.deps import (
    assert_event_owner,
    get_current_admin,
    get_db_client,
    get_indexer,
    get_storage_service,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.db.supabase_client import AdminUser
from app.schemas.models import AlbumStatusResponse, AlbumUploadResponse, UploadedPhotoItem
from app.services.storage import ALLOWED_EXTENSIONS, StorageService, StorageServiceError
from app.workers.indexer import AsyncIndexerWorker

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/albums", tags=["Albums (Admin)"])

ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


def _validate_upload_metadata(upload: UploadFile) -> str:
    ext = Path(upload.filename or "").suffix.lower()
    content_type = (upload.content_type or "").lower()
    if ext not in ALLOWED_EXTENSIONS and content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file type for '{upload.filename}'. Allowed: jpg, jpeg, png, webp.",
        )
    return content_type if content_type in ALLOWED_MIME_TYPES else "image/jpeg"


@router.post("/upload", response_model=AlbumUploadResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def upload_album_photos(
    request: Request,
    event_id: UUID = Form(...),
    files: List[UploadFile] = File(...),
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
    storage: StorageService = Depends(get_storage_service),
    indexer: AsyncIndexerWorker = Depends(get_indexer),
    settings: Settings = Depends(get_settings),
) -> AlbumUploadResponse:
    """Upload album photos 1-by-1 to private storage and enqueue indexing jobs."""
    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No files provided.")

    event_id_str = str(event_id)
    assert_event_owner(client, event_id_str, admin.id)

    uploaded_items: List[UploadedPhotoItem] = []
    for upload in files:
        content_type = _validate_upload_metadata(upload)
        data = await upload.read()
        await upload.close()

        if not data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Uploaded file '{upload.filename}' is empty.",
            )
        if len(data) > settings.max_upload_file_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File '{upload.filename}' exceeds max size limit.",
            )

        photo_id = str(uuid4())
        storage_path: str | None = None
        try:
            storage_path = storage.upload_photo(
                event_id=event_id_str,
                photo_id=photo_id,
                filename=upload.filename,
                data=data,
                content_type=content_type,
            )
            del data  # Keep peak RAM minimal on 8 GB host.

            client.table("photos").insert(
                {
                    "id": photo_id,
                    "event_id": event_id_str,
                    "storage_path": storage_path,
                    "status": "pending",
                }
            ).execute()

            job_resp: Any = (
                client.table("processing_jobs")
                .insert(
                    {
                        "photo_id": photo_id,
                        "event_id": event_id_str,
                        "status": "queued",
                        "attempts": 0,
                    }
                )
                .execute()
            )
            job_rows = list(getattr(job_resp, "data", None) or [])
            job_id = str(job_rows[0]["id"]) if job_rows else photo_id
        except StorageServiceError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
        except Exception as exc:
            if storage_path:
                storage.delete_photo(storage_path)
            logger.exception("Failed persisting photo/job for event %s", event_id_str)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed saving uploaded photo metadata.",
            ) from exc

        uploaded_items.append(
            UploadedPhotoItem(
                photo_id=UUID(photo_id),
                job_id=UUID(job_id),
                filename=upload.filename or f"{photo_id}.jpg",
                storage_path=storage_path,
                status="queued",
            )
        )

    indexer.notify()
    return AlbumUploadResponse(
        event_id=event_id,
        uploaded_count=len(uploaded_items),
        photos=uploaded_items,
    )


@router.get("/{event_id}/status", response_model=AlbumStatusResponse)
@limiter.limit("120/minute")
def get_album_status(
    request: Request,
    event_id: UUID,
    admin: AdminUser = Depends(get_current_admin),
    client: Client = Depends(get_db_client),
) -> AlbumStatusResponse:
    """Return live indexing counts and progress percentage for an event."""
    event_id_str = str(event_id)
    assert_event_owner(client, event_id_str, admin.id)

    try:
        jobs_resp: Any = (
            client.table("processing_jobs")
            .select("status")
            .eq("event_id", event_id_str)
            .execute()
        )
        faces_resp: Any = (
            client.table("faces")
            .select("id", count="exact")
            .eq("event_id", event_id_str)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.exception("Failed fetching album status for event %s", event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed fetching album status.",
        ) from exc

    jobs = list(getattr(jobs_resp, "data", None) or [])
    counts = {"queued": 0, "processing": 0, "completed": 0, "failed": 0}
    for row in jobs:
        st = str(row.get("status", ""))
        if st in counts:
            counts[st] += 1

    total = len(jobs)
    done = counts["completed"] + counts["failed"]
    progress = round((done / total) * 100.0, 1) if total > 0 else 0.0
    total_faces = int(getattr(faces_resp, "count", None) or 0)

    return AlbumStatusResponse(
        event_id=event_id,
        total_photos=total,
        queued=counts["queued"],
        processing=counts["processing"],
        completed=counts["completed"],
        failed=counts["failed"],
        total_faces=total_faces,
        progress_percent=progress,
    )
