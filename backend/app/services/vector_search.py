"""Event-scoped pgvector cosine similarity search with photo deduplication."""

import logging
import time
from dataclasses import dataclass
from typing import Any, Dict, List

from supabase import Client

from app.services.storage import StorageService

logger = logging.getLogger(__name__)


class VectorSearchError(RuntimeError):
    """Raised when the pgvector search RPC fails."""


@dataclass(frozen=True)
class PhotoMatch:
    """Single matched event photo with similarity score and short-lived signed URL."""

    photo_id: str
    similarity: float
    signed_url: str


@dataclass(frozen=True)
class VectorSearchResult:
    """Search matches paired with measured DB and storage timings."""

    matches: List[PhotoMatch]
    db_ms: float
    storage_ms: float


def format_pgvector(embedding: List[float]) -> str:
    """Format a float vector into PostgREST-compatible pgvector text literal."""
    return "[" + ",".join(f"{float(v):.6f}" for v in embedding) + "]"


class VectorSearchService:
    """Runs event-isolated cosine matching via Supabase RPC and signs URLs."""

    def __init__(self, client: Client, storage: StorageService) -> None:
        self._client = client
        self._storage = storage

    def search_event(
        self,
        event_id: str,
        query_embedding: List[float],
        threshold: float = 0.42,
        limit: int = 200,
    ) -> VectorSearchResult:
        """Find matching photos in target event_id, deduplicated by photo_id."""
        t_db_start = time.perf_counter()
        try:
            response: Any = self._client.rpc(
                "match_event_faces",
                {
                    "query_embedding": format_pgvector(query_embedding),
                    "target_event_id": event_id,
                    "match_threshold": float(threshold),
                    "match_count": int(limit),
                },
            ).execute()
        except Exception as exc:
            logger.exception("pgvector RPC match_event_faces failed for event %s", event_id)
            raise VectorSearchError("Vector search failed.") from exc
        db_ms = (time.perf_counter() - t_db_start) * 1000.0

        rows: List[Dict[str, Any]] = list(getattr(response, "data", None) or [])
        # Safety-belt deduplication by photo_id preserving highest similarity.
        deduped: Dict[str, Dict[str, Any]] = {}
        for row in rows:
            pid = str(row["photo_id"])
            sim = float(row["similarity"])
            if pid not in deduped or sim > float(deduped[pid]["similarity"]):
                deduped[pid] = {"photo_id": pid, "storage_path": row["storage_path"], "similarity": sim}

        ordered = sorted(deduped.values(), key=lambda item: float(item["similarity"]), reverse=True)

        t_storage_start = time.perf_counter()
        storage_paths = [str(item["storage_path"]) for item in ordered if item.get("storage_path")]
        signed_urls = self._storage.create_signed_urls(storage_paths)
        matches: List[PhotoMatch] = []
        for item in ordered:
            path = str(item.get("storage_path") or "")
            signed_url = signed_urls.get(path)
            if not signed_url:
                logger.warning(
                    "Excluding matched photo %s because signed URL could not be created for %s",
                    item.get("photo_id"),
                    path,
                )
                continue
            matches.append(
                PhotoMatch(
                    photo_id=str(item["photo_id"]),
                    similarity=round(float(item["similarity"]), 4),
                    signed_url=signed_url,
                )
            )
        storage_ms = (time.perf_counter() - t_storage_start) * 1000.0

        return VectorSearchResult(
            matches=matches,
            db_ms=round(db_ms, 2),
            storage_ms=round(storage_ms, 2),
        )
