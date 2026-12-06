"""Supabase Cloud client factory and Admin JWT verification."""

import logging
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from supabase import Client, create_client

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AdminUser:
    """Verified Supabase Auth admin user."""

    id: str
    email: str | None = None
    app_metadata: dict[str, Any] = field(default_factory=dict)


class AuthVerificationError(Exception):
    """Raised when an Admin JWT cannot be verified."""


def create_supabase_service_client(settings: Settings | None = None) -> Client:
    """Create a dedicated Supabase service-role client (safe for isolated worker threads)."""
    cfg = settings or get_settings()
    return create_client(cfg.supabase_url, cfg.supabase_service_role_key)


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    """Create a singleton Supabase service-role client for API request handlers."""
    return create_supabase_service_client()


def verify_admin_token(client: Client, jwt_token: str) -> AdminUser:
    """Validate a Supabase Auth access token and return the authenticated user."""
    try:
        response: Any = client.auth.get_user(jwt_token)
    except Exception as exc:
        logger.warning("Admin JWT verification failed: %s", exc)
        raise AuthVerificationError("Invalid or expired authentication token.") from exc

    user = getattr(response, "user", None)
    if user is None or not getattr(user, "id", None):
        raise AuthVerificationError("Authenticated user not found.")

    raw_app_meta = getattr(user, "app_metadata", None)
    app_meta = dict(raw_app_meta) if isinstance(raw_app_meta, dict) else {}
    return AdminUser(
        id=str(user.id),
        email=getattr(user, "email", None),
        app_metadata=app_meta,
    )
