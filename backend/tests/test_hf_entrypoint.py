"""Verification test for Hugging Face Spaces Gradio + FastAPI mount."""

import importlib.util
from pathlib import Path

import gradio as gr
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def _load_hf_module():
    app_py_path = Path(__file__).resolve().parents[1] / "app.py"
    spec = importlib.util.spec_from_file_location("hf_entrypoint", app_py_path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_top_level_demo_app_serves_gradio_and_fastapi_routes() -> None:
    module = _load_hf_module()
    assert isinstance(module.demo, gr.Blocks)
    assert module.demo.is_running is False

    test_settings = Settings(
        supabase_url="https://example.supabase.co",
        supabase_anon_key="anon-key",
        supabase_service_role_key="service-role-key",
        guest_pin_secret="integration-test-secret-0123456789abcdef",
        cors_origins="https://*.vercel.app,http://localhost:3000",
        admin_emails="studio@lumina.ai",
        disable_background_worker=True,
        skip_cv_preload=True,
    )
    module.attach_backend_to_demo(module.demo, settings_override=test_settings)

    with TestClient(module.demo.app) as client:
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
        assert "/api/v1/admin/check-signup" in paths

        preflight = client.options(
            "/api/v1/admin/check-signup",
            headers={
                "Origin": "https://lumina-event-ai.vercel.app",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )
        assert preflight.status_code == 200
        assert (
            preflight.headers.get("access-control-allow-origin")
            == "https://lumina-event-ai.vercel.app"
        )

        signup_post = client.post(
            "/api/v1/admin/check-signup",
            json={"email": "studio@lumina.ai"},
        )
        assert signup_post.status_code == 200
        assert signup_post.json()["allowed"] is True

        status_text = module.check_runtime_status()
        assert "Lumina Event AI API: online" in status_text


def test_demo_launch_preserves_fastapi_routes_and_avoids_import_port_bind(monkeypatch: object) -> None:
    monkeypatch.setenv("GRADIO_SSR_MODE", "true")  # type: ignore[attr-defined]
    module = _load_hf_module()
    captured_kwargs: dict[str, object] = {}

    def fake_launch(self: gr.Blocks, *_args: object, **kwargs: object) -> tuple[object, str, None]:
        captured_kwargs.update(kwargs)
        host_app = kwargs["_app"]
        app_kwargs = kwargs["app_kwargs"]
        assert isinstance(host_app, module.GradioApp)
        assert callable(app_kwargs["lifespan"])  # type: ignore[index]
        module.GradioApp.create_app(self, app=host_app, app_kwargs=app_kwargs)  # type: ignore[arg-type]
        self.app = self.server_app = host_app
        return (host_app, "http://127.0.0.1:7860/", None)

    monkeypatch.setattr(gr.Blocks, "launch", fake_launch)  # type: ignore[attr-defined]
    launched_demo = module.build_status_interface()
    launched_demo.launch(server_name="0.0.0.0", server_port=7860)

    assert "_app" in captured_kwargs
    assert captured_kwargs["ssr_mode"] is False
    launched_demo.config = launched_demo.get_config_file()
    assert launched_demo._resolve_ssr_mode(captured_kwargs["ssr_mode"]) is False  # type: ignore[arg-type]
    with TestClient(launched_demo.app) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/docs").status_code == 200
        paths = set(client.get("/openapi.json").json()["paths"].keys())
        assert "/api/v1/guest/verify-pin" in paths
        assert "/api/v1/search" in paths
        assert "/api/v1/admin/check-signup" in paths


def test_gradio_root_mount_preserves_fastapi_routes() -> None:
    module = _load_hf_module()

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


def test_non_blocking_cv_warmup_does_not_delay_startup(monkeypatch: object) -> None:
    import threading
    import time

    from app.services.cv_engine import CVEngine

    load_started = threading.Event()
    load_finished = threading.Event()
    allow_finish = threading.Event()

    def slow_load(self: CVEngine) -> None:
        load_started.set()
        allow_finish.wait(timeout=4.0)
        load_finished.set()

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
        assert startup_elapsed < 3.0
        assert client.get("/health").status_code == 200
        assert load_started.wait(timeout=1.0) is True
        assert load_finished.is_set() is False
        allow_finish.set()
