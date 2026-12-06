"""Integration tests for FastAPI routes, Swagger /docs, worker, and security."""

import asyncio
import io
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any, Dict, List
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.api.deps import (
    get_current_admin,
    get_db_client,
    get_storage_service,
    get_vector_search_service,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter
from app.db.supabase_client import AdminUser
from app.main import create_app
from app.services.cv_engine import DetectedFace, NoFaceDetectedError
from app.services.storage import StorageService, StorageServiceError
from app.services.vector_search import PhotoMatch, VectorSearchResult, VectorSearchService
from app.workers.indexer import AsyncIndexerWorker


def _jpeg_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(10, 20, 30)).save(buf, format="JPEG")
    return buf.getvalue()


class FakeQueryBuilder:
    def __init__(self, tables: Dict[str, List[Dict[str, Any]]], table_name: str) -> None:
        self._tables = tables
        self._table_name = table_name
        self._op = "select"
        self._filters: List[tuple[str, Any]] = []
        self._payload: Any = None
        self._limit: int | None = None
        self._order_col: str | None = None
        self._order_desc = False
        self._want_count = False

    def select(self, _cols: str, count: str | None = None) -> "FakeQueryBuilder":
        self._op = "select"
        self._want_count = count == "exact"
        return self

    def insert(self, payload: Any) -> "FakeQueryBuilder":
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload: Dict[str, Any]) -> "FakeQueryBuilder":
        self._op = "update"
        self._payload = payload
        return self

    def delete(self) -> "FakeQueryBuilder":
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any) -> "FakeQueryBuilder":
        self._filters.append((col, val))
        return self

    def order(self, col: str, desc: bool = False) -> "FakeQueryBuilder":
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, n: int) -> "FakeQueryBuilder":
        self._limit = n
        return self

    def _matches(self, row: Dict[str, Any]) -> bool:
        return all(str(row.get(k)) == str(v) for k, v in self._filters)

    def execute(self) -> SimpleNamespace:
        rows = self._tables[self._table_name]
        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid4()))
                record.setdefault("created_at", datetime.now(timezone.utc).isoformat())
                rows.append(record)
                inserted.append(record)
            return SimpleNamespace(data=inserted, count=len(inserted))

        if self._op == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(dict(row))
            return SimpleNamespace(data=updated, count=len(updated))

        if self._op == "delete":
            removed_rows = [r for r in rows if self._matches(r)]
            kept = [r for r in rows if not self._matches(r)]
            self._tables[self._table_name] = kept
            # Mirror PostgreSQL ON DELETE CASCADE in FakeSupabaseClient
            if self._table_name == "events":
                removed_ids = {str(r["id"]) for r in removed_rows}
                for child in ("photos", "faces", "face_embeddings", "processing_jobs"):
                    self._tables[child] = [
                        c for c in self._tables[child] if str(c.get("event_id")) not in removed_ids
                    ]
            elif self._table_name == "photos":
                removed_ids = {str(r["id"]) for r in removed_rows}
                for child in ("faces", "face_embeddings", "processing_jobs"):
                    self._tables[child] = [
                        c for c in self._tables[child] if str(c.get("photo_id")) not in removed_ids
                    ]
            return SimpleNamespace(data=[], count=len(removed_rows))

        matched = [dict(r) for r in rows if self._matches(r)]
        if self._order_col:
            matched.sort(key=lambda r: r.get(self._order_col, ""), reverse=self._order_desc)
        total_count = len(matched)
        if self._limit is not None:
            matched = matched[: self._limit]
        return SimpleNamespace(data=matched, count=total_count if self._want_count else None)


class FakeSupabaseClient:
    def __init__(self) -> None:
        self.tables: Dict[str, List[Dict[str, Any]]] = {
            "events": [],
            "photos": [],
            "faces": [],
            "face_embeddings": [],
            "processing_jobs": [],
        }
        self.blobs: Dict[str, bytes] = {}

    def table(self, name: str) -> FakeQueryBuilder:
        return FakeQueryBuilder(self.tables, name)


class FakeStorageService(StorageService):
    def __init__(self, db: FakeSupabaseClient) -> None:
        self._db = db
        self._bucket = "event-photos"
        self._signed_url_ttl = 900

    def upload_photo(
        self,
        event_id: str,
        photo_id: str,
        filename: str | None,
        data: bytes,
        content_type: str = "image/jpeg",
    ) -> str:
        path = f"events/{event_id}/{photo_id}.jpg"
        self._db.blobs[path] = data
        return path

    def download_photo(self, storage_path: str) -> bytes:
        return self._db.blobs[storage_path]

    def create_signed_url(self, storage_path: str, expires_in: int | None = None) -> str:
        if storage_path not in self._db.blobs:
            raise StorageServiceError(f"Object not found: {storage_path}")
        return f"https://signed.example.local/{storage_path}?token=shortlived"

    def create_signed_urls(
        self,
        storage_paths: List[str],
        expires_in: int | None = None,
    ) -> Dict[str, str]:
        signed: Dict[str, str] = {}
        for path in dict.fromkeys(p for p in storage_paths if p):
            if path in self._db.blobs:
                signed[path] = f"https://signed.example.local/{path}?token=shortlived"
        return signed

    def delete_photos(self, storage_paths: List[str]) -> int:
        removed = 0
        for path in storage_paths:
            if path in self._db.blobs:
                del self._db.blobs[path]
                removed += 1
        return removed


class FakeCVEngine:
    is_loaded = True

    def load(self) -> None:
        self.is_loaded = True

    def extract_faces(self, _image_bytes: bytes) -> List[DetectedFace]:
        emb = [0.0] * 512
        emb[0] = 1.0
        return [DetectedFace(bbox=[10.0, 10.0, 50.0, 50.0], det_score=0.98, embedding=emb)]

    def extract_reference_embedding(self, selfie_bytes: bytes) -> List[float]:
        if selfie_bytes == b"no-face":
            raise NoFaceDetectedError("No face detected.")
        emb = [0.0] * 512
        emb[0] = 1.0
        return emb


class FakeVectorSearchService(VectorSearchService):
    def __init__(self, db: FakeSupabaseClient, storage: FakeStorageService) -> None:
        self._db = db
        self._storage = storage

    def search_event(
        self,
        event_id: str,
        query_embedding: List[float],
        threshold: float = 0.42,
        limit: int = 200,
    ) -> VectorSearchResult:
        matches: List[PhotoMatch] = []
        seen_photos: set[str] = set()
        t_storage_start = self._storage
        signed_urls = t_storage_start.create_signed_urls(
            [
                str(
                    next(
                        p["storage_path"]
                        for p in self._db.tables["photos"]
                        if str(p["id"]) == str(row["photo_id"])
                    )
                )
                for row in self._db.tables["face_embeddings"]
                if str(row["event_id"]) == event_id
            ]
        )
        for row in self._db.tables["face_embeddings"]:
            if str(row["event_id"]) != event_id:
                continue
            pid = str(row["photo_id"])
            if pid in seen_photos:
                continue
            photo = next((p for p in self._db.tables["photos"] if str(p["id"]) == pid), None)
            if not photo or photo["status"] != "completed":
                continue
            signed_url = signed_urls.get(str(photo["storage_path"]))
            if not signed_url:
                continue
            seen_photos.add(pid)
            matches.append(
                PhotoMatch(
                    photo_id=pid,
                    similarity=0.8765,
                    signed_url=signed_url,
                )
            )
        return VectorSearchResult(matches=matches[:limit], db_ms=4.2, storage_ms=1.8)


@pytest.fixture()
def test_context() -> tuple[TestClient, FakeSupabaseClient, FakeStorageService, FakeCVEngine, dict[str, str]]:
    settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key="service-role-key",
        guest_pin_secret="integration-test-secret-0123456789abcdef",
        disable_background_worker=True,
        skip_cv_preload=True,
    )
    fake_db = FakeSupabaseClient()
    fake_storage = FakeStorageService(fake_db)
    fake_cv = FakeCVEngine()
    fake_search = FakeVectorSearchService(fake_db, fake_storage)
    active_admin = {"id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "email": "admin@example.com"}

    app = create_app(settings_override=settings)
    limiter.reset()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_db_client] = lambda: fake_db
    app.dependency_overrides[get_storage_service] = lambda: fake_storage
    app.dependency_overrides[get_vector_search_service] = lambda: fake_search
    app.dependency_overrides[get_current_admin] = lambda: AdminUser(
        id=active_admin["id"], email=active_admin["email"]
    )

    with TestClient(app) as client:
        app.state.cv_engine = fake_cv
        app.state.indexer = AsyncIndexerWorker(
            client=fake_db,  # type: ignore[arg-type]
            cv_engine=fake_cv,  # type: ignore[arg-type]
            storage=fake_storage,
        )
        yield client, fake_db, fake_storage, fake_cv, active_admin


def test_swagger_docs_and_health(test_context: Any) -> None:
    client, *_ = test_context
    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json()["status"] == "ok"

    docs_res = client.get("/docs")
    assert docs_res.status_code == 200

    schema = client.get("/openapi.json").json()
    paths = set(schema["paths"].keys())
    assert {
        "/api/v1/events",
        "/api/v1/albums/upload",
        "/api/v1/albums/{event_id}/status",
        "/api/v1/guest/verify-pin",
        "/api/v1/search",
    }.issubset(paths)


def test_full_admin_upload_worker_and_guest_search_flow(test_context: Any) -> None:
    client, fake_db, _, _, active_admin = test_context

    # 1. Admin creates an event with 6-character alphanumeric access code
    create_res = client.post("/api/v1/events", json={"title": "Convocation 2026", "pin": "ev43x9"})
    assert create_res.status_code == 201
    event_id = create_res.json()["id"]
    assert "pin_hash" not in create_res.json()
    assert fake_db.tables["events"][0]["pin_hash"] != "EV43X9"

    # 2. Another admin cannot access this event
    original_admin = active_admin["id"]
    active_admin["id"] = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
    forbidden_res = client.get(f"/api/v1/events/{event_id}")
    assert forbidden_res.status_code == 403
    active_admin["id"] = original_admin

    # 3. Admin uploads album photos
    upload_res = client.post(
        "/api/v1/albums/upload",
        data={"event_id": event_id},
        files=[("files", ("group.jpg", _jpeg_bytes(), "image/jpeg"))],
    )
    assert upload_res.status_code == 201
    assert upload_res.json()["uploaded_count"] == 1

    # 4. Background worker processes 1 photo
    processed = asyncio.run(client.app.state.indexer.process_next_job())
    assert processed is True
    assert asyncio.run(client.app.state.indexer.process_next_job()) is False

    status_res = client.get(f"/api/v1/albums/{event_id}/status")
    assert status_res.status_code == 200
    status_body = status_res.json()
    assert status_body["completed"] == 1
    assert status_body["total_faces"] == 1
    assert status_body["progress_percent"] == 100.0

    # 5. Guest access code brute-force rate limit -> 429 on 6th attempt
    for _ in range(5):
        bad_pin = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "000000"})
        assert bad_pin.status_code == 401
    blocked = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "000000"})
    assert blocked.status_code == 429

    # Reset rate limiter for valid access code test (accepts case-insensitive input)
    client.app.state.pin_rate_limiter.reset("testclient", event_id)
    pin_res = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "EV43X9"})
    assert pin_res.status_code == 200
    guest_token = pin_res.json()["guest_token"]

    # 6. Search without guest token -> 401
    unauth_search = client.post(
        "/api/v1/search",
        data={"event_id": event_id},
        files={"selfie": ("selfie.jpg", _jpeg_bytes(), "image/jpeg")},
    )
    assert unauth_search.status_code == 401

    # 7. Search with valid guest token -> returns matched signed URL + latency breakdown
    search_res = client.post(
        "/api/v1/search",
        data={"event_id": event_id},
        files={"selfie": ("selfie.jpg", _jpeg_bytes(), "image/jpeg")},
        headers={"X-Guest-Token": guest_token},
    )
    assert search_res.status_code == 200
    body = search_res.json()
    assert body["match_count"] == 1
    assert body["matches"][0]["signed_url"].startswith("https://signed.example.local/")
    assert body["latency"]["total_ms"] >= 0


def test_slowapi_ip_rate_limit_returns_429_json(test_context: Any) -> None:
    client, *_ = test_context
    event_id = str(uuid4())
    # /api/v1/guest/verify-pin allows 10/minute per IP via slowapi
    for _ in range(10):
        res = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "AB12CD"})
        assert res.status_code == 404

    throttled = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "AB12CD"})
    assert throttled.status_code == 429
    assert "Rate limit exceeded" in throttled.json()["detail"]


def test_admin_studio_controls_archive_rotate_and_deletes(test_context: Any) -> None:
    client, fake_db, *_ = test_context

    # 1. Create event and upload 2 photos
    ev = client.post("/api/v1/events", json={"title": "Royal Gala", "pin": "AB12CD"})
    assert ev.status_code == 201
    event_id = ev.json()["id"]
    assert ev.json()["status"] == "active"

    up = client.post(
        "/api/v1/albums/upload",
        data={"event_id": event_id},
        files=[
            ("files", ("one.jpg", _jpeg_bytes(), "image/jpeg")),
            ("files", ("two.jpg", _jpeg_bytes(), "image/jpeg")),
        ],
    )
    assert up.status_code == 201
    assert asyncio.run(client.app.state.indexer.process_next_job()) is True
    assert asyncio.run(client.app.state.indexer.process_next_job()) is True

    # 2. List event photos returns 2 photos with face_count=1 and signed_url
    photos_res = client.get(f"/api/v1/events/{event_id}/photos")
    assert photos_res.status_code == 200
    assert photos_res.json()["total"] == 2
    first_photo_id = photos_res.json()["photos"][0]["id"]
    assert photos_res.json()["photos"][0]["face_count"] == 1
    assert photos_res.json()["photos"][0]["signed_url"].startswith("https://signed.example.local/")

    # 3. Rotate access code -> old code fails, new code works
    rot = client.patch(f"/api/v1/events/{event_id}", json={"access_code": "ZX98QP"})
    assert rot.status_code == 200
    assert client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "AB12CD"}).status_code == 401
    ok_pin = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "ZX98QP"})
    assert ok_pin.status_code == 200
    guest_token = ok_pin.json()["guest_token"]

    # 4. Archive event -> blocks BOTH verify-pin and search with 403
    arch = client.patch(f"/api/v1/events/{event_id}", json={"status": "archived"})
    assert arch.status_code == 200
    assert arch.json()["status"] == "archived"

    blocked_pin = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "ZX98QP"})
    assert blocked_pin.status_code == 403

    blocked_search = client.post(
        "/api/v1/search",
        data={"event_id": event_id},
        files={"selfie": ("selfie.jpg", _jpeg_bytes(), "image/jpeg")},
        headers={"X-Guest-Token": guest_token},
    )
    assert blocked_search.status_code == 403

    # Reactivate -> single photo delete removes DB + Storage
    assert client.patch(f"/api/v1/events/{event_id}", json={"status": "active"}).status_code == 200
    del_photo = client.delete(f"/api/v1/events/{event_id}/photos/{first_photo_id}")
    assert del_photo.status_code == 200
    assert len(fake_db.tables["photos"]) == 1
    assert len(fake_db.blobs) == 1

    # 5. Delete event cascades remaining photo/faces/embeddings and storage objects
    del_ev = client.delete(f"/api/v1/events/{event_id}")
    assert del_ev.status_code == 200
    assert len(fake_db.tables["events"]) == 0
    assert len(fake_db.tables["photos"]) == 0
    assert len(fake_db.tables["face_embeddings"]) == 0
    assert len(fake_db.blobs) == 0


def test_endpoints_skip_photos_with_missing_storage_blobs(test_context: Any) -> None:
    client, fake_db, *_ = test_context

    ev = client.post("/api/v1/events", json={"title": "Missing Blob Resilience", "pin": "MK92PL"})
    assert ev.status_code == 201
    event_id = ev.json()["id"]

    up = client.post(
        "/api/v1/albums/upload",
        data={"event_id": event_id},
        files=[
            ("files", ("keep.jpg", _jpeg_bytes(), "image/jpeg")),
            ("files", ("orphan.jpg", _jpeg_bytes(), "image/jpeg")),
        ],
    )
    assert up.status_code == 201
    assert asyncio.run(client.app.state.indexer.process_next_job()) is True
    assert asyncio.run(client.app.state.indexer.process_next_job()) is True

    # Simulate an orphaned DB row whose Storage object was removed out-of-band
    orphan_path = fake_db.tables["photos"][1]["storage_path"]
    del fake_db.blobs[orphan_path]

    photos_res = client.get(f"/api/v1/events/{event_id}/photos")
    assert photos_res.status_code == 200
    assert photos_res.json()["total"] == 1

    pin_res = client.post("/api/v1/guest/verify-pin", json={"event_id": event_id, "pin": "MK92PL"})
    assert pin_res.status_code == 200
    guest_token = pin_res.json()["guest_token"]

    search_res = client.post(
        "/api/v1/search",
        data={"event_id": event_id},
        files={"selfie": ("selfie.jpg", _jpeg_bytes(), "image/jpeg")},
        headers={"X-Guest-Token": guest_token},
    )
    assert search_res.status_code == 200
    assert search_res.json()["match_count"] == 1


def test_dynamic_production_cors_wildcard_and_frontend_url() -> None:
    prod_settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key="service-role-key",
        guest_pin_secret="integration-test-secret-0123456789abcdef",
        cors_origins="https://*.vercel.app, http://localhost:3000/",
        frontend_url="https://lumina-prod.example.com/",
        disable_background_worker=True,
        skip_cv_preload=True,
    )
    assert "https://lumina-prod.example.com" in prod_settings.cors_origin_list
    assert "http://localhost:3000" in prod_settings.cors_origin_list
    assert "http://127.0.0.1:3000" in prod_settings.cors_origin_list

    app = create_app(settings_override=prod_settings)
    with TestClient(app) as client:
        wildcard_res = client.options(
            "/health",
            headers={
                "Origin": "https://lumina-preview-123.vercel.app",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert wildcard_res.headers.get("access-control-allow-origin") == "https://lumina-preview-123.vercel.app"

        explicit_res = client.options(
            "/health",
            headers={
                "Origin": "https://lumina-prod.example.com",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert explicit_res.headers.get("access-control-allow-origin") == "https://lumina-prod.example.com"
