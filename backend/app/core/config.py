"""Application settings loaded from environment variables or workspace .env."""

import re
from functools import lru_cache
from pathlib import Path
from typing import List, Optional, Set

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_ENV_FILE = PROJECT_ROOT / ".env"


class Settings(BaseSettings):
    """Typed runtime configuration for FastAPI, CV engine, and Supabase."""

    model_config = SettingsConfigDict(
        env_file=str(DEFAULT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Supabase Cloud
    supabase_url: str = Field(..., min_length=1)
    supabase_anon_key: str = Field(..., min_length=1)
    supabase_service_role_key: str = Field(..., min_length=1)
    supabase_storage_bucket: str = Field(default="event-photos", min_length=1)

    # Security & Auth
    guest_pin_secret: str = Field(..., min_length=16)
    guest_token_ttl_seconds: int = Field(default=3600, ge=60, le=86400)
    signed_url_expires_seconds: int = Field(default=900, ge=60, le=3600)
    cors_origins: str = Field(default="http://localhost:3000,http://127.0.0.1:3000")
    frontend_url: str = Field(default="")
    admin_emails: str = Field(default="")
    allowed_admin_emails: str = Field(default="")

    # Computer Vision Engine (CPU-only, 8 GB RAM budget)
    cv_model_name: str = Field(default="buffalo_s")
    cv_det_size: int = Field(default=640, ge=160, le=1280)
    cv_max_image_side: int = Field(default=1024, ge=320, le=2048)
    face_match_threshold: float = Field(default=0.42, ge=0.1, le=0.95)

    # Worker & Upload Guards
    worker_poll_interval_seconds: float = Field(default=2.0, ge=0.2, le=30.0)
    worker_max_attempts: int = Field(default=3, ge=1, le=10)
    max_upload_file_bytes: int = Field(default=15 * 1024 * 1024, ge=1024)
    disable_background_worker: bool = Field(default=False)
    skip_cv_preload: bool = Field(default=False)

    def _raw_origin_entries(self) -> List[str]:
        entries = [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]
        if self.frontend_url.strip():
            entries.append(self.frontend_url.strip().rstrip("/"))
        return entries

    @property
    def cors_origin_list(self) -> List[str]:
        """Return exact CORS origins (plus localhost/127.0.0.1 dev mirrors)."""
        expanded: List[str] = []
        for origin in self._raw_origin_entries():
            if "*" in origin:
                continue
            if origin not in expanded:
                expanded.append(origin)
            if "://localhost:" in origin:
                mirror = origin.replace("://localhost:", "://127.0.0.1:")
                if mirror not in expanded:
                    expanded.append(mirror)
            elif "://127.0.0.1:" in origin:
                mirror = origin.replace("://127.0.0.1:", "://localhost:")
                if mirror not in expanded:
                    expanded.append(mirror)
        return expanded

    @property
    def admin_email_allowlist(self) -> Set[str]:
        """Return normalized lowercase set of allowed admin emails from env config."""
        raw = f"{self.admin_emails},{self.allowed_admin_emails}"
        return {entry.strip().lower() for entry in raw.split(",") if entry.strip()}

    @property
    def cors_origin_regex(self) -> Optional[str]:
        """Compile wildcard origin entries (e.g. https://*.vercel.app) into a regex."""
        patterns: List[str] = []
        for origin in self._raw_origin_entries():
            if "*" not in origin:
                continue
            escaped = re.escape(origin).replace(r"\*", r"[^/]+")
            patterns.append(escaped)
        if not patterns:
            return None
        return rf"^(?:{'|'.join(patterns)})$"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
