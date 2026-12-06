"""Hugging Face Spaces (Gradio / ZeroGPU SDK) entrypoint over FastAPI."""

import os
from typing import Any, Callable, TypeVar

import gradio as gr
import uvicorn
from fastapi import FastAPI

from app.main import app as fastapi_app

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


@spaces.GPU
def check_runtime_status() -> str:
    """Lightweight ZeroGPU-compatible runtime check inside the Gradio dashboard."""
    cv_engine = getattr(fastapi_app.state, "cv_engine", None)
    indexer = getattr(fastapi_app.state, "indexer", None)
    cv_state = "ready" if (cv_engine and cv_engine.is_loaded) else "warming up"
    worker_state = "active" if (indexer and indexer.is_running) else "idle"
    return f"Lumina Event AI API: online | CV engine: {cv_state} | Indexer: {worker_state}"


def build_status_interface() -> gr.Blocks:
    """Create a minimal dark-themed Gradio status card for HF Spaces health checks."""
    with gr.Blocks(title="Lumina Event AI API") as demo:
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
    return demo


def mount_app(base_app: FastAPI) -> FastAPI:
    """Mount the Gradio status interface at / while keeping all /api/v1 routes active."""
    demo = build_status_interface()
    return gr.mount_gradio_app(
        base_app,
        demo,
        path="/",
        theme=gr.themes.Base(primary_hue="amber", neutral_hue="slate"),
        css=DARK_CSS,
    )


app = mount_app(fastapi_app)

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "7860")))
