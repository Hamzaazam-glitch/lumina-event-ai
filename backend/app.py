"""Hugging Face Spaces (Gradio / ZeroGPU SDK) entrypoint over FastAPI."""

import os
from collections.abc import Callable
from typing import Any, TypeVar

# Disable Gradio 6 Node SSR proxy on Hugging Face Spaces so FastAPI routes
# (/health, /docs, /api/v1/*) reach Python directly instead of SvelteKit (405/HTML).
os.environ["GRADIO_SSR_MODE"] = "false"

import gradio as gr
from fastapi import FastAPI
from gradio import utils as gradio_utils
from gradio.route_utils import CustomCORSMiddleware
from gradio.routes import App as GradioApp

from app.core.config import Settings
from app.main import build_lifespan, configure_app

F = TypeVar("F", bound=Callable[..., Any])

try:
    import spaces  # type: ignore[import-not-found]
except ImportError:

    class _SpacesFallback:
        """No-op decorator fallback for CPU-only / local environments."""

        @staticmethod
        def GPU(fn: F | None = None, *_args: Any, **_kwargs: Any) -> Any:
            if callable(fn):
                return fn

            def _decorator(func: F) -> F:
                return func

            return _decorator

    spaces = _SpacesFallback()

LUMINA_THEME = gr.themes.Base(primary_hue="amber", neutral_hue="slate")

DARK_CSS = """
body, .gradio-container {
    background-color: #0a0d0c !important;
    color: #f5f2eb !important;
}
.lumina-card {
    background: #111614;
    border: 1px solid rgba(212, 175, 55, 0.28);
    border-radius: 16px;
    padding: 28px;
    max-width: 720px;
    margin: 36px auto 16px;
}
.lumina-badge {
    display: inline-block;
    padding: 4px 12px;
    border-radius: 9999px;
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(16, 185, 129, 0.4);
    color: #10b981;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.05em;
}
"""


class _LuminaGradioApp(GradioApp):
    """Gradio FastAPI app subclass that preserves our FastAPI CORSMiddleware rules."""

    def add_middleware(self, middleware_class: type[Any], *args: Any, **kwargs: Any) -> None:
        if middleware_class is CustomCORSMiddleware:
            return
        super().add_middleware(middleware_class, *args, **kwargs)


def _create_host_app(settings_override: Settings | None = None) -> _LuminaGradioApp:
    """Create a Gradio App with Swagger /docs, CORS, rate limiting, and /api/v1 routers."""
    host_app = _LuminaGradioApp(
        title="Event Photo Face Matching AI API",
        version="1.0.0",
        description="CPU-efficient InsightFace (buffalo_s) + Supabase pgvector event photo search API.",
        docs_url="/docs",
        redoc_url="/redoc",
    )
    configure_app(host_app, settings_override=settings_override, compose_lifespan=False)
    return host_app


def attach_backend_to_demo(
    blocks: gr.Blocks,
    settings_override: Settings | None = None,
) -> GradioApp:
    """Attach FastAPI routes, middleware, and lifespan directly onto blocks.app."""
    blocks.theme = gradio_utils.get_theme(LUMINA_THEME)
    blocks.css = DARK_CSS
    blocks.js = getattr(blocks, "js", "") or ""
    blocks.head = getattr(blocks, "head", "") or ""
    blocks.head_paths = getattr(blocks, "head_paths", []) or []
    blocks.css_paths = getattr(blocks, "css_paths", []) or []
    blocks.footer_links = getattr(blocks, "footer_links", ["api", "gradio", "settings"])
    blocks._set_html_css_theme_variables()
    blocks.config = blocks.get_config_file()

    host_app = _create_host_app(settings_override=settings_override)
    GradioApp.create_app(
        blocks,
        app=host_app,
        app_kwargs={"lifespan": build_lifespan(settings_override)},
    )
    blocks.app = blocks.server_app = host_app
    return host_app


@spaces.GPU
def check_runtime_status() -> str:
    """Lightweight ZeroGPU-compatible runtime check inside the Gradio dashboard."""
    state = getattr(demo.app, "state", None)
    cv_engine = getattr(state, "cv_engine", None)
    indexer = getattr(state, "indexer", None)
    cv_state = "ready" if (cv_engine and cv_engine.is_loaded) else "warming up"
    worker_state = "active" if (indexer and indexer.is_running) else "idle"
    return f"Lumina Event AI API: online | CV engine: {cv_state} | Indexer: {worker_state}"


def build_status_interface() -> gr.Blocks:
    """Create the top-level Gradio status interface with wrapped FastAPI launch hooks."""
    with gr.Blocks(title="Lumina Event AI API") as blocks:
        gr.HTML(
            """
            <div class="lumina-card">
              <span class="lumina-badge">ONLINE</span>
              <h1 style="margin:14px 0 8px;font-size:26px;color:#f5f2eb;">
                Lumina Event AI API is Running
              </h1>
              <p style="margin:0 0 18px;color:#a8a59c;font-size:14px;line-height:1.6;">
                FastAPI inference &amp; indexing backend is active. Connect your Vercel
                frontend to this Space URL and inspect interactive endpoints below.
              </p>
              <div style="display:flex;gap:12px;flex-wrap:wrap;font-family:monospace;font-size:13px;">
                <a href="/docs" style="color:#d4af37;text-decoration:none;border:1px solid rgba(212,175,55,0.4);padding:8px 14px;border-radius:10px;">
                  Swagger UI (/docs)
                </a>
                <a href="/health" style="color:#10b981;text-decoration:none;border:1px solid rgba(16,185,129,0.4);padding:8px 14px;border-radius:10px;">
                  Health Check (/health)
                </a>
              </div>
            </div>
            """
        )
        with gr.Row():
            check_btn = gr.Button("Check Runtime Status", variant="secondary")
            status_box = gr.Textbox(
                label="Runtime Status",
                value="API listening on port 7860",
                interactive=False,
            )
        check_btn.click(fn=check_runtime_status, inputs=None, outputs=status_box)

    original_launch = blocks.launch

    def _launch_with_backend(*args: Any, **kwargs: Any) -> Any:
        kwargs.setdefault("theme", LUMINA_THEME)
        kwargs.setdefault("css", DARK_CSS)
        kwargs["ssr_mode"] = False
        if kwargs.get("_app") is None:
            kwargs["_app"] = _create_host_app()
            app_kwargs = dict(kwargs.get("app_kwargs") or {})
            app_kwargs.setdefault("lifespan", build_lifespan())
            kwargs["app_kwargs"] = app_kwargs
        return original_launch(*args, **kwargs)

    blocks.launch = _launch_with_backend  # type: ignore[method-assign]
    return blocks


def mount_app(base_app: FastAPI) -> FastAPI:
    """Mount the Gradio status interface at / on top of an existing FastAPI instance."""
    return gr.mount_gradio_app(
        base_app,
        build_status_interface(),
        path="/",
        theme=LUMINA_THEME,
        css=DARK_CSS,
        ssr_mode=False,
    )


demo = build_status_interface()
app = attach_backend_to_demo(demo)

if __name__ == "__main__":
    demo.launch(
        server_name="0.0.0.0",
        server_port=int(os.getenv("PORT", "7860")),
        theme=LUMINA_THEME,
        css=DARK_CSS,
        ssr_mode=False,
    )
