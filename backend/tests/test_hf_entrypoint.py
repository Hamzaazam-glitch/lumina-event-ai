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
