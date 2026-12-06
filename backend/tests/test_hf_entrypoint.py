"""Verification test for Hugging Face Spaces Gradio + FastAPI mount."""

import importlib.util
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def test_gradio_root_mount_preserves_fastapi_routes() -> None:
    app_py_path = Path(__file__).resolve().parents[1] / "app.py"
    spec = importlib.util.spec_from_file_location("hf_entrypoint", app_py_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    test_settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key="service-role-key",
        guest_pin_secret="integration-test-secret-0123456789abcdef",
        disable_background_worker=True,
        skip_cv_preload=True,
    )
    isolated_api = create_app(settings_override=test_settings)
    mounted = module.mount_app(isolated_api)

    with TestClient(mounted) as client:
        root_res = client.get("/")
        assert root_res.status_code == 200
        assert "Lumina Event AI API" in root_res.text

        health_res = client.get("/health")
        assert health_res.status_code == 200
        assert health_res.json()["status"] == "ok"

        docs_res = client.get("/docs")
        assert docs_res.status_code == 200

        paths = set(client.get("/openapi.json").json()["paths"].keys())
        assert "/api/v1/guest/verify-pin" in paths
        assert "/api/v1/search" in paths

    # Verify ZeroGPU fallback action executes cleanly on local CPU environments
    status_text = module.check_runtime_status()
    assert "Lumina Event AI API: online" in status_text


def test_non_blocking_cv_warmup_does_not_delay_startup(monkeypatch: object) -> None:
    import threading
    import time

    from app.services.cv_engine import CVEngine

    load_started = threading.Event()
    allow_finish = threading.Event()

    def slow_load(self: CVEngine) -> None:
        load_started.set()
        allow_finish.wait(timeout=2.0)

    monkeypatch.setattr(CVEngine, "load", slow_load)  # type: ignore[attr-defined]
    test_settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key="service-role-key",
        guest_pin_secret="integration-test-secret-0123456789abcdef",
        disable_background_worker=True,
        skip_cv_preload=False,
    )
    app = create_app(settings_override=test_settings)
    t0 = time.perf_counter()
    with TestClient(app) as client:
        startup_elapsed = time.perf_counter() - t0
        assert startup_elapsed < 1.0
        assert client.get("/health").status_code == 200
        assert load_started.wait(timeout=1.0) is True
        allow_finish.set()
