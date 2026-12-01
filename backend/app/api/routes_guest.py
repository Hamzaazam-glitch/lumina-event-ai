"""Guest 4-digit PIN verification and selfie-to-album face search routes."""

import asyncio
import logging
import time
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from supabase import Client

from app.api.deps import (
    assert_guest_event_access,
    extract_guest_token,
    get_cv_engine,
    get_db_client,
    get_pin_rate_limiter,
    get_vector_search_service,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.core.security import (
    PinRateLimiter,
    RateLimitExceededError,
    create_guest_token,
    verify_pin,
)
from app.schemas.models import (
    FaceSearchResponse,
    GuestVerifyPinRequest,
    GuestVerifyPinResponse,
    MatchedPhotoItem,
    SearchLatencyBreakdown,
)
from app.services.cv_engine import CVEngine, InvalidImageError, NoFaceDetectedError
from app.services.storage import StorageServiceError
from app.services.vector_search import VectorSearchError, VectorSearchService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["Guest & Search"])


@router.post("/guest/verify-pin", response_model=GuestVerifyPinResponse)
@limiter.limit("10/minute")
def verify_guest_pin(
    payload: GuestVerifyPinRequest,
    request: Request,
    client: Client = Depends(get_db_client),
    rate_limiter: PinRateLimiter = Depends(get_pin_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> GuestVerifyPinResponse:
    """Verify 4-digit event PIN with brute-force rate limiting and issue guest JWT."""
    event_id_str = str(payload.event_id)
    client_ip = request.client.host if request.client else "unknown"

    try:
        rate_limiter.check_allowed(client_ip, event_id_str)
    except RateLimitExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc

    try:
        resp: Any = (
            client.table("events")
            .select("id, title, pin_hash, status")
            .eq("id", event_id_str)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.exception("Failed fetching event %s for PIN verification", event_id_str)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed verifying event PIN.",
        ) from exc

    rows = list(getattr(resp, "data", None) or [])
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")

    event = rows[0]
    if str(event.get("status", "active")) == "archived":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This event gallery has been archived by the photographer.",
        )
    if not verify_pin(payload.pin, str(event["pin_hash"])):
        rate_limiter.record_failure(client_ip, event_id_str)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid event PIN.")

    rate_limiter.reset(client_ip, event_id_str)
    token = create_guest_token(
        event_id=event_id_str,
        secret=settings.guest_pin_secret,
        ttl_seconds=settings.guest_token_ttl_seconds,
    )
    return GuestVerifyPinResponse(
        event_id=payload.event_id,
        event_title=str(event["title"]),
        guest_token=token,
        expires_in=settings.guest_token_ttl_seconds,
    )


@router.post("/search", response_model=FaceSearchResponse)
@limiter.limit("15/minute")
async def search_event_photos(
    request: Request,
    event_id: UUID = Form(...),
    selfie: UploadFile = File(...),
    guest_token: str = Depends(extract_guest_token),
    client: Client = Depends(get_db_client),
    cv_engine: CVEngine = Depends(get_cv_engine),
    vector_search: VectorSearchService = Depends(get_vector_search_service),
    settings: Settings = Depends(get_settings),
) -> FaceSearchResponse:
    """Match a guest reference selfie against indexed event photos in < 5 seconds."""
    t_total_start = time.perf_counter()
    event_id_str = str(event_id)
    assert_guest_event_access(guest_token, event_id_str, settings)

    try:
        ev_resp: Any = (
            client.table("events")
            .select("status")
            .eq("id", event_id_str)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed checking event availability.",
        ) from exc
    ev_rows = list(getattr(ev_resp, "data", None) or [])
    if not ev_rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
    if str(ev_rows[0].get("status", "active")) == "archived":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This event gallery has been archived by the photographer.",
        )

    selfie_bytes = await selfie.read()
    await selfie.close()
    if not selfie_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty selfie file.")
    if len(selfie_bytes) > settings.max_upload_file_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Selfie file exceeds maximum allowed size.",
        )

    t_cv_start = time.perf_counter()
    try:
        query_embedding = await asyncio.to_thread(cv_engine.extract_reference_embedding, selfie_bytes)
    except InvalidImageError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except NoFaceDetectedError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    finally:
        del selfie_bytes
    cv_ms = (time.perf_counter() - t_cv_start) * 1000.0

    try:
        result = await asyncio.to_thread(
            vector_search.search_event,
            event_id_str,
            query_embedding,
            settings.face_match_threshold,
        )
    except (VectorSearchError, StorageServiceError) as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    total_ms = (time.perf_counter() - t_total_start) * 1000.0
    matches = [
        MatchedPhotoItem(
            photo_id=UUID(m.photo_id),
            similarity=m.similarity,
            signed_url=m.signed_url,
        )
        for m in result.matches
    ]
    message = None if matches else "No matching photos found for this selfie."
    return FaceSearchResponse(
        event_id=event_id,
        threshold=settings.face_match_threshold,
        match_count=len(matches),
        matches=matches,
        latency=SearchLatencyBreakdown(
            cv_ms=round(cv_ms, 2),
            db_ms=result.db_ms,
            storage_ms=result.storage_ms,
            total_ms=round(total_ms, 2),
        ),
        message=message,
    )
