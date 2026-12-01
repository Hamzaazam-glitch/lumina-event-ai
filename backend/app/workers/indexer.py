"""RAM-safe DB-backed background worker processing photos 1-by-1."""

import asyncio
import logging
from typing import Any, Dict, List, Optional

from supabase import Client

from app.services.cv_engine import CVEngine, DetectedFace
from app.services.storage import StorageService
from app.services.vector_search import format_pgvector

logger = logging.getLogger(__name__)


class AsyncIndexerWorker:
    """Polls processing_jobs and indexes 1 photo at a time to fit 8 GB RAM."""

    def __init__(
        self,
        client: Client,
        cv_engine: CVEngine,
        storage: StorageService,
        poll_interval_seconds: float = 2.0,
        max_attempts: int = 3,
    ) -> None:
        self._client = client
        self._cv_engine = cv_engine
        self._storage = storage
        self._poll_interval = poll_interval_seconds
        self._max_attempts = max_attempts
        self._stop_event = asyncio.Event()
        self._wake_event = asyncio.Event()
        self._task: Optional[asyncio.Task[None]] = None

    @property
    def is_running(self) -> bool:
        """Return True if the background worker loop is active."""
        return self._task is not None and not self._task.done()

    def start(self) -> None:
        """Start the background asyncio loop."""
        if self.is_running:
            return
        self._stop_event.clear()
        self._task = asyncio.create_task(self._run_loop(), name="photo-indexer-worker")
        logger.info("AsyncIndexerWorker started.")

    async def stop(self) -> None:
        """Gracefully stop the background worker loop."""
        self._stop_event.set()
        self._wake_event.set()
        if self._task is not None:
            try:
                await asyncio.wait_for(self._task, timeout=10.0)
            except asyncio.TimeoutError:
                self._task.cancel()
            self._task = None
        logger.info("AsyncIndexerWorker stopped.")

    def notify(self) -> None:
        """Wake the worker immediately when new photos are uploaded."""
        self._wake_event.set()

    async def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            processed_one = False
            try:
                processed_one = await self.process_next_job()
            except Exception:
                logger.exception("Unhandled error inside AsyncIndexerWorker loop.")

            if processed_one:
                # Immediately check for the next queued photo without sleeping.
                continue

            self._wake_event.clear()
            try:
                await asyncio.wait_for(self._wake_event.wait(), timeout=self._poll_interval)
            except asyncio.TimeoutError:
                pass

    def _claim_next_job(self) -> Optional[Dict[str, Any]]:
        """Fetch oldest queued job and atomically transition it to processing."""
        resp: Any = (
            self._client.table("processing_jobs")
            .select("id, photo_id, event_id, attempts")
            .eq("status", "queued")
            .order("created_at", desc=False)
            .limit(1)
            .execute()
        )
        rows: List[Dict[str, Any]] = list(getattr(resp, "data", None) or [])
        if not rows:
            return None
        job = rows[0]
        next_attempts = int(job["attempts"]) + 1

        claimed: Any = (
            self._client.table("processing_jobs")
            .update({"status": "processing", "attempts": next_attempts, "error_message": None})
            .eq("id", job["id"])
            .eq("status", "queued")
            .execute()
        )
        claimed_rows = list(getattr(claimed, "data", None) or [])
        if not claimed_rows:
            return None

        return claimed_rows[0]

    def _process_job_sync(self, job: Dict[str, Any]) -> None:
        """Download 1 photo, extract faces, persist embeddings, and free memory."""
        photo_id = str(job["photo_id"])
        event_id = str(job["event_id"])

        self._client.table("photos").update({"status": "processing"}).eq("id", photo_id).execute()

        photo_resp: Any = (
            self._client.table("photos")
            .select("id, storage_path")
            .eq("id", photo_id)
            .limit(1)
            .execute()
        )
        photo_rows = list(getattr(photo_resp, "data", None) or [])
        if not photo_rows:
            raise RuntimeError(f"Photo row {photo_id} not found.")

        storage_path = str(photo_rows[0]["storage_path"])
        photo_bytes = self._storage.download_photo(storage_path)
        faces: List[DetectedFace] = self._cv_engine.extract_faces(photo_bytes)
        del photo_bytes  # Release raw image buffer before DB round-trips.

        # Clean up any partial faces from an interrupted previous attempt.
        self._client.table("faces").delete().eq("photo_id", photo_id).execute()

        if faces:
            face_payloads = [
                {
                    "photo_id": photo_id,
                    "event_id": event_id,
                    "bbox_json": face.bbox,
                    "det_score": face.det_score,
                }
                for face in faces
            ]
            inserted_faces_resp: Any = self._client.table("faces").insert(face_payloads).execute()
            inserted_faces = list(getattr(inserted_faces_resp, "data", None) or [])
            if len(inserted_faces) != len(faces):
                raise RuntimeError("Mismatch between inserted face rows and extracted faces.")

            emb_payloads = [
                {
                    "face_id": str(face_row["id"]),
                    "photo_id": photo_id,
                    "event_id": event_id,
                    "embedding": format_pgvector(face.embedding),
                }
                for face_row, face in zip(inserted_faces, faces)
            ]
            self._client.table("face_embeddings").insert(emb_payloads).execute()

        self._client.table("photos").update({"status": "completed"}).eq("id", photo_id).execute()
        self._client.table("processing_jobs").update({"status": "completed", "error_message": None}).eq(
            "id", job["id"]
        ).execute()
        logger.info("Indexed photo %s (event=%s, faces=%d)", photo_id, event_id, len(faces))

    def _mark_job_error(self, job: Dict[str, Any], exc: Exception) -> None:
        attempts = int(job.get("attempts", 1))
        retryable = attempts < self._max_attempts
        next_status = "queued" if retryable else "failed"
        photo_status = "pending" if retryable else "failed"
        err_msg = str(exc)[:500]
        try:
            self._client.table("processing_jobs").update(
                {"status": next_status, "error_message": err_msg}
            ).eq("id", job["id"]).execute()
            self._client.table("photos").update({"status": photo_status}).eq("id", job["photo_id"]).execute()
        except Exception:
            logger.exception("Failed updating error state for job %s", job.get("id"))

    async def process_next_job(self) -> bool:
        """Process at most one queued job; returns True if a job was attempted."""
        job = await asyncio.to_thread(self._claim_next_job)
        if job is None:
            return False

        try:
            await asyncio.to_thread(self._process_job_sync, job)
        except Exception as exc:
            logger.exception("Error indexing photo %s (attempt %s)", job.get("photo_id"), job.get("attempts"))
            await asyncio.to_thread(self._mark_job_error, job, exc)
        return True
