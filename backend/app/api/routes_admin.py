"""Admin session verification and guarded signup eligibility routes."""

from fastapi import APIRouter, Depends, HTTPException, Request, status

from app.api.deps import get_current_admin
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.db.supabase_client import AdminUser
from app.schemas.models import (
    AdminSessionResponse,
    AdminSignupCheckRequest,
    AdminSignupCheckResponse,
)

router = APIRouter(prefix="/api/v1/admin", tags=["Admin Auth"])


@router.get("/session", response_model=AdminSessionResponse)
def verify_admin_session(
    admin: AdminUser = Depends(get_current_admin),
) -> AdminSessionResponse:
    """Confirm that the bearer token belongs to an authorized studio administrator."""
    return AdminSessionResponse(id=admin.id, email=admin.email, authorized=True)


@router.post("/check-signup", response_model=AdminSignupCheckResponse)
@limiter.limit("10/minute")
def check_admin_signup(
    request: Request,
    payload: AdminSignupCheckRequest,
    settings: Settings = Depends(get_settings),
) -> AdminSignupCheckResponse:
    """Gate admin signup so only allowlisted emails can register studio accounts."""
    normalized_email = payload.email.strip().lower()
    if "@" not in normalized_email or normalized_email not in settings.admin_email_allowlist:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Signup is restricted to approved studio administrators.",
        )
    return AdminSignupCheckResponse(
        allowed=True,
        detail="Email is approved for studio administrator registration.",
    )
