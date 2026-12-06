"""Unit tests for batch signed URL generation and missing-object resilience."""

import logging
from types import SimpleNamespace
from typing import Any, Dict, List

import pytest

from app.services.storage import StorageService, StorageServiceError
from app.services.vector_search import VectorSearchService


class _MockBucketApi:
    def __init__(
        self,
        batch_handler: Any = None,
        single_handler: Any = None,
    ) -> None:
        self._batch_handler = batch_handler
        self._single_handler = single_handler
        self.batch_calls: List[List[str]] = []
        self.single_calls: List[str] = []

    def create_signed_urls(self, paths: List[str], expires_in: int) -> Any:
        self.batch_calls.append(list(paths))
        if self._batch_handler is None:
            return [
                {"error": None, "path": p, "signedURL": f"https://cdn.local/{p}?exp={expires_in}"}
                for p in paths
            ]
        return self._batch_handler(paths, expires_in)

    def create_signed_url(self, path: str, expires_in: int) -> Any:
        self.single_calls.append(path)
        if self._single_handler is None:
            return {"signedURL": f"https://cdn.local/{path}?exp={expires_in}"}
        return self._single_handler(path, expires_in)


class _MockStorageClient:
    def __init__(self, bucket_api: _MockBucketApi, rpc_rows: List[Dict[str, Any]] | None = None) -> None:
        self._bucket_api = bucket_api
        self._rpc_rows = rpc_rows or []
        self.storage = SimpleNamespace(from_=lambda _name: self._bucket_api)

    def rpc(self, _fn_name: str, _params: Dict[str, Any]) -> Any:
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=self._rpc_rows))


def test_batch_create_signed_urls_succeeds_in_single_call() -> None:
    bucket = _MockBucketApi()
    svc = StorageService(client=_MockStorageClient(bucket), bucket_name="event-photos")  # type: ignore[arg-type]

    urls = svc.create_signed_urls(["events/e1/a.jpg", "events/e1/b.jpg", "events/e1/a.jpg"])
    assert urls == {
        "events/e1/a.jpg": "https://cdn.local/events/e1/a.jpg?exp=900",
        "events/e1/b.jpg": "https://cdn.local/events/e1/b.jpg?exp=900",
    }
    assert bucket.batch_calls == [["events/e1/a.jpg", "events/e1/b.jpg"]]
    assert bucket.single_calls == []


def test_batch_create_signed_urls_skips_missing_objects_with_warning(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def batch_with_missing(_paths: List[str], expires_in: int) -> List[Dict[str, Any]]:
        return [
            {"error": None, "path": "events/e1/ok.jpg", "signedURL": f"https://cdn.local/ok?e={expires_in}"},
            {"error": "Object not found", "path": "events/e1/missing.jpg", "signedURL": ""},
        ]

    bucket = _MockBucketApi(batch_handler=batch_with_missing)
    svc = StorageService(client=_MockStorageClient(bucket), bucket_name="event-photos")  # type: ignore[arg-type]

    with caplog.at_level(logging.WARNING):
        urls = svc.create_signed_urls(["events/e1/ok.jpg", "events/e1/missing.jpg"])

    assert urls == {"events/e1/ok.jpg": "https://cdn.local/ok?e=900"}
    assert "events/e1/missing.jpg" in caplog.text


def test_batch_failure_falls_back_per_item_and_skips_broken(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def failing_batch(_paths: List[str], _expires_in: int) -> Any:
        raise RuntimeError("HTTP/2 stream reset")

    def per_item(path: str, expires_in: int) -> Dict[str, Any]:
        if "broken" in path:
            raise StorageServiceError("Object not found")
        return {"signedURL": f"https://cdn.local/{path}?exp={expires_in}"}

    bucket = _MockBucketApi(batch_handler=failing_batch, single_handler=per_item)
    svc = StorageService(client=_MockStorageClient(bucket), bucket_name="event-photos")  # type: ignore[arg-type]

    with caplog.at_level(logging.WARNING):
        urls = svc.create_signed_urls(["events/e1/good.jpg", "events/e1/broken.jpg"])

    assert urls == {"events/e1/good.jpg": "https://cdn.local/events/e1/good.jpg?exp=900"}
    assert bucket.single_calls == ["events/e1/good.jpg", "events/e1/broken.jpg"]
    assert "falling back per-item" in caplog.text
    assert "events/e1/broken.jpg" in caplog.text


def test_vector_search_skips_matched_photo_with_missing_storage_object() -> None:
    def batch_with_missing(_paths: List[str], expires_in: int) -> List[Dict[str, Any]]:
        return [
            {"error": None, "path": "events/e1/p1.jpg", "signedURL": f"https://cdn.local/p1?e={expires_in}"},
            {"error": "Object not found", "path": "events/e1/p2.jpg", "signedURL": ""},
        ]

    rpc_rows = [
        {"photo_id": "p1", "storage_path": "events/e1/p1.jpg", "similarity": 0.91},
        {"photo_id": "p2", "storage_path": "events/e1/p2.jpg", "similarity": 0.85},
    ]
    client = _MockStorageClient(_MockBucketApi(batch_handler=batch_with_missing), rpc_rows=rpc_rows)
    storage = StorageService(client=client, bucket_name="event-photos")  # type: ignore[arg-type]
    search_svc = VectorSearchService(client=client, storage=storage)  # type: ignore[arg-type]

    result = search_svc.search_event(event_id="e1", query_embedding=[0.1] * 512)
    assert len(result.matches) == 1
    assert result.matches[0].photo_id == "p1"
    assert result.matches[0].signed_url == "https://cdn.local/p1?e=900"
