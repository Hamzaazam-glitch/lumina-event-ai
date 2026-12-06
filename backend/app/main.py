"""FastAPI application entrypoint with pre-loaded CV engine and DB worker."""

import logging
import threading
from contextlib import asynccontextmanager
from typing import AsyncContextManager, AsyncIterator, Callable

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded

from app.api.routes_admin import router as admin_router
from app.api.routes_albums import router as albums_router
from app.api.routes_events import router as events_router
from app.api.routes_guest import router as guest_router
from app.core.config import Settings, get_settings
from app.core.rate_limit import limiter, rate_limit_exceeded_handler
from app.core.security import PinRateLimiter
from app.db.supabase_client import create_supabase_service_client
from app.schemas.models import HealthResponse
from app.services.cv_engine import CVEngine
from app.services.storage import StorageService
from app.workers.indexer import AsyncIndexerWorker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


def build_lifespan(
    settings_override: Settings | None = None,
) -> Callable[[FastAPI], AsyncContextManager[None]]:
    """Build the FastAPI lifespan context manager for non-blocking CV warmup and indexing."""
    settings = settings_override or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        cv_engine = CVEngine(
            model_name=settings.cv_model_name,
            det_size=settings.cv_det_size,
            max_image_side=settings.cv_max_image_side,
        )

        def _warmup_cv() -> None:
            try:
                cv_engine.load()
            except Exception:
                logger.exception("Background CVEngine warmup failed.")

        if not settings.skip_cv_preload:
            threading.Thread(target=_warmup_cv, name="cv-warmup", daemon=True).start()

        worker_client = create_supabase_service_client(settings)
        storage = StorageService(
            client=worker_client,
            bucket_name=settings.supabase_storage_bucket,
            signed_url_ttl=settings.signed_url_expires_seconds,
        )
        indexer = AsyncIndexerWorker(
            client=worker_client,
            cv_engine=cv_engine,
            storage=storage,
            poll_interval_seconds=settings.worker_poll_interval_seconds,
            max_attempts=settings.worker_max_attempts,
        )

        app.state.cv_engine = cv_engine
        app.state.indexer = indexer
        app.state.pin_rate_limiter = PinRateLimiter()

        if not settings.disable_background_worker:
            indexer.start()

        try:
            yield
        finally:
            await indexer.stop()

    return lifespan


def configure_app(
    target_app: FastAPI,
    settings_override: Settings | None = None,
    *,
    compose_lifespan: bool = True,
) -> FastAPI:
    """Attach rate limiting, CORS, API routers, /health, and optional lifespan onto target_app."""
    settings = settings_override or get_settings()

    if compose_lifespan:
        existing_lifespan = target_app.router.lifespan_context
        backend_lifespan = build_lifespan(settings)

        @asynccontextmanager
        async def combined_lifespan(app: FastAPI) -> AsyncIterator[None]:
            async with existing_lifespan(app):
                async with backend_lifespan(app):
                    yield

        target_app.router.lifespan_context = combined_lifespan

    target_app.state.limiter = limiter
    target_app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)

    if not any(mw.cls is CORSMiddleware for mw in target_app.user_middleware):
        target_app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origin_list,
            allow_origin_regex=settings.cors_origin_regex,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    if settings_override is not None:
        target_app.dependency_overrides.setdefault(get_settings, lambda: settings)

    target_app.include_router(admin_router)
    target_app.include_router(events_router)
    target_app.include_router(albums_router)
    target_app.include_router(guest_router)

    if not any(getattr(route, "path", None) == "/health" for route in target_app.routes):

        @target_app.get("/health", response_model=HealthResponse, tags=["System"])
        def health() -> HealthResponse:
            cv_loaded = bool(
                getattr(target_app.state, "cv_engine", None) and target_app.state.cv_engine.is_loaded
            )
            worker_running = bool(
                getattr(target_app.state, "indexer", None) and target_app.state.indexer.is_running
            )
            return HealthResponse(status="ok", cv_loaded=cv_loaded, worker_running=worker_running)

    return target_app


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = settings_override or get_settings()
    app = FastAPI(
        title="Event Photo Face Matching AI API",
        version="1.0.0",
        description="CPU-efficient InsightFace (buffalo_s) + Supabase pgvector event photo search API.",
        lifespan=build_lifespan(settings),
    )
    return configure_app(app, settings_override=settings, compose_lifespan=False)


app = create_app()
