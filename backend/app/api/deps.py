"""FastAPI dependency injection helpers for auth, CV, storage, and search."""

from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

from app.core.config import Settings, get_settings
from app.core.security import PinRateLimiter, SecurityValidationError, verify_guest_token
from app.db.supabase_client import (
    AdminUser,
    AuthVerificationError,
    get_supabase_client,
    verify_admin_token,
)
from app.services.cv_engine import CVEngine
from app.services.storage import StorageService
from app.services.vector_search import VectorSearchService
from app.workers.indexer import AsyncIndexerWorker

bearer_scheme = HTTPBearer(auto_error=False)


def get_db_client() -> Client:
    """Return Supabase service-role client."""
    return get_supabase_client()


def get_cv_engine(request: Request) -> CVEngine:
    """Return pre-loaded CVEngine from app state."""
    return request.app.state.cv_engine


def get_indexer(request: Request) -> AsyncIndexerWorker:
    """Return AsyncIndexerWorker from app state."""
    return request.app.state.indexer


def get_pin_rate_limiter(request: Request) -> PinRateLimiter:
    """Return PinRateLimiter from app state."""
    return request.app.state.pin_rate_limiter


def get_storage_service(
    settings: Settings = Depends(get_settings),
    client: Client = Depends(get_db_client),
) -> StorageService:
    """Build StorageService bound to configured private bucket."""
    return StorageService(
        client=client,
        bucket_name=settings.supabase_storage_bucket,
        signed_url_ttl=settings.signed_url_expires_seconds,
    )


def get_vector_search_service(
    client: Client = Depends(get_db_client),
    storage: StorageService = Depends(get_storage_service),
) -> VectorSearchService:
    """Build VectorSearchService."""
    return VectorSearchService(client=client, storage=storage)


def is_authorized_admin(user: AdminUser, settings: Settings) -> bool:
    """Authorize only allowlisted emails or server-controlled Supabase app_metadata admins."""
    app_meta = user.app_metadata or {}
    meta_role = str(app_meta.get("role") or "").strip().lower()
    raw_roles = app_meta.get("roles")
    meta_roles = (
        [str(r).strip().lower() for r in raw_roles]
        if isinstance(raw_roles, list)
        else []
    )
    if meta_role == "admin" or "admin" in meta_roles or app_meta.get("is_admin") is True:
        return True

    allowlist = settings.admin_email_allowlist
    if allowlist:
        normalized_email = (user.email or "").strip().lower()
        return bool(normalized_email and normalized_email in allowlist)

    return False


def get_current_admin(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    client: Client = Depends(get_db_client),
    settings: Settings = Depends(get_settings),
) -> AdminUser:
    """Verify Supabase Auth JWT and enforce strict administrator authorization."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing admin bearer token.",
        )
    try:
        user = verify_admin_token(client, credentials.credentials)
    except AuthVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    if not is_authorized_admin(user, settings):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access denied. This studio is restricted to approved administrators.",
        )
    return user


def extract_guest_token(
    x_guest_token: Optional[str] = Header(default=None, alias="X-Guest-Token"),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> str:
    """Extract guest token from X-Guest-Token header or Bearer authorization."""
    if x_guest_token:
        return x_guest_token
    if credentials is not None and credentials.scheme.lower() == "bearer":
        return credentials.credentials
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Missing guest session token. Verify event PIN first.",
    )


def assert_guest_event_access(token: str, event_id: str, settings: Settings) -> None:
    """Validate guest JWT signature, expiry, and strict event_id binding."""
    try:
        verify_guest_token(token, expected_event_id=event_id, secret=settings.guest_pin_secret)
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc


def assert_event_owner(client: Client, event_id: str, owner_id: str) -> dict:
    """Verify that the event exists and belongs to the authenticated admin."""
    try:
        resp = (
            client.table("events")
            .select("id, owner_id, title, status, created_at")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database query failed while verifying event.",
        ) from exc

    rows = list(getattr(resp, "data", None) or [])
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
    event = rows[0]
    if str(event["owner_id"]) != owner_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
    return event
