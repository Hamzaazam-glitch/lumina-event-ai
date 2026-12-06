"""Private Supabase Storage wrapper for event photos and signed URLs."""

import logging
from pathlib import Path
from typing import Any

from supabase import Client

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


class StorageServiceError(RuntimeError):
    """Raised when a Supabase Storage operation fails."""


def sanitize_image_extension(filename: str | None, content_type: str | None) -> str:
    """Resolve a safe lowercase image extension."""
    if filename:
        ext = Path(filename).suffix.lower()
        if ext in ALLOWED_EXTENSIONS:
            return ext
    mime_map = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
    }
    if content_type and content_type.lower() in mime_map:
        return mime_map[content_type.lower()]
    return ".jpg"


class StorageService:
    """Handles uploads, single-photo worker downloads, and signed URLs."""

    def __init__(self, client: Client, bucket_name: str, signed_url_ttl: int = 900) -> None:
        self._client = client
        self._bucket = bucket_name
        self._signed_url_ttl = signed_url_ttl

    def upload_photo(
        self,
        event_id: str,
        photo_id: str,
        filename: str | None,
        data: bytes,
        content_type: str = "image/jpeg",
    ) -> str:
        """Upload one photo to private Supabase Storage and return its storage_path."""
        ext = sanitize_image_extension(filename, content_type)
        storage_path = f"events/{event_id}/{photo_id}{ext}"
        try:
            self._client.storage.from_(self._bucket).upload(
                path=storage_path,
                file=data,
                file_options={"content-type": content_type, "upsert": "false"},
            )
            return storage_path
        except Exception as exc:
            logger.exception("Failed uploading photo %s to bucket %s", storage_path, self._bucket)
            raise StorageServiceError(f"Storage upload failed for {storage_path}") from exc

    def download_photo(self, storage_path: str) -> bytes:
        """Download a single photo from private Supabase Storage."""
        try:
            data = self._client.storage.from_(self._bucket).download(storage_path)
            if not isinstance(data, (bytes, bytearray)):
                raise StorageServiceError("Unexpected storage download payload type.")
            return bytes(data)
        except StorageServiceError:
            raise
        except Exception as exc:
            logger.exception("Failed downloading photo %s", storage_path)
            raise StorageServiceError(f"Storage download failed for {storage_path}") from exc

    def create_signed_url(self, storage_path: str, expires_in: int | None = None) -> str:
        """Generate a short-lived signed URL for a private event photo."""
        ttl = expires_in or self._signed_url_ttl
        try:
            res: Any = self._client.storage.from_(self._bucket).create_signed_url(storage_path, ttl)
            url = res.get("signedURL") or res.get("signedUrl") if isinstance(res, dict) else None
            if not url:
                raise StorageServiceError("Supabase did not return a signed URL.")
            return str(url)
        except StorageServiceError:
            raise
        except Exception as exc:
            logger.exception("Failed signing URL for %s", storage_path)
            raise StorageServiceError(f"Failed creating signed URL for {storage_path}") from exc

    def create_signed_urls(
        self,
        storage_paths: list[str],
        expires_in: int | None = None,
    ) -> dict[str, str]:
        """Batch-sign storage paths with per-item fallback; skip missing objects cleanly."""
        cleaned = list(dict.fromkeys(p for p in storage_paths if p))
        if not cleaned:
            return {}

        ttl = expires_in or self._signed_url_ttl
        signed_map: dict[str, str] = {}
        bucket_api = self._client.storage.from_(self._bucket)

        for idx in range(0, len(cleaned), 100):
            batch = cleaned[idx : idx + 100]
            try:
                results: Any = bucket_api.create_signed_urls(batch, ttl)
                if not isinstance(results, list):
                    raise StorageServiceError("Unexpected batch signed URL response type.")
                for entry in results:
                    if not isinstance(entry, dict):
                        continue
                    path = str(entry.get("path") or "")
                    err = entry.get("error")
                    url = entry.get("signedURL") or entry.get("signedUrl")
                    if err or not url or not path:
                        logger.warning(
                            "Skipping missing or unsignable storage object %s: %s",
                            path or "<unknown>",
                            err or "empty signed URL",
                        )
                        continue
                    signed_map[path] = str(url)
            except Exception as exc:
                logger.warning(
                    "Batch create_signed_urls failed for %d paths (%s); falling back per-item.",
                    len(batch),
                    exc,
                )
                for path in batch:
                    try:
                        signed_map[path] = self.create_signed_url(path, ttl)
                    except Exception as item_exc:
                        logger.warning(
                            "Skipping storage object %s after signing failure: %s",
                            path,
                            item_exc,
                        )

        return signed_map

    def delete_photos(self, storage_paths: list[str]) -> int:
        """Delete one or more objects from private Supabase Storage in batches."""
        cleaned = [p for p in storage_paths if p]
        if not cleaned:
            return 0
        deleted_count = 0
        try:
            for idx in range(0, len(cleaned), 100):
                batch = cleaned[idx : idx + 100]
                self._client.storage.from_(self._bucket).remove(batch)
                deleted_count += len(batch)
            return deleted_count
        except Exception as exc:
            logger.exception("Failed deleting %d objects from bucket %s", len(cleaned), self._bucket)
            raise StorageServiceError("Storage deletion failed.") from exc

    def delete_photo(self, storage_path: str) -> None:
        """Best-effort removal of a single storage object on rollback."""
        try:
            self.delete_photos([storage_path])
        except Exception:
            logger.warning("Best-effort storage cleanup failed for %s", storage_path)
