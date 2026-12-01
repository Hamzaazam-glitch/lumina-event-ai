# Lumina Event AI — Private Event Photo Concierge

**Lumina Event AI** is a production-grade event photography SaaS platform built for weddings, galas, concerts, and summits. Photographers upload event albums once into a private vault, share a QR invite + 6-character access code, and guests retrieve every matching solo portrait and candid group frame from one selfie in under two seconds.

## Architecture Highlights

- **CPU-Optimized Computer Vision (`backend/app/services/cv_engine.py`):** InsightFace `buffalo_s` (SCRFD face detection + 512-dim normalized ArcFace embeddings) on `onnxruntime` (`CPUExecutionProvider`), with EXIF auto-orientation and `1024px` max-side resizing tailored for 8 GB RAM hosts.
- **Cloud Vector Search & Private Storage (`backend/migrations/001_init.sql`):** Supabase PostgreSQL + `pgvector` HNSW cosine index (`match_event_faces` RPC) with Row-Level Security, strict `event_id` isolation, photo deduplication, and short-lived signed URLs (`event-photos` private bucket).
- **RAM-Safe Async Indexer (`backend/app/workers/indexer.py`):** Database-backed FastAPI `asyncio` background worker streaming 1 photo at a time with an isolated service client and automatic retry handling.
- **Hardened Security (`backend/app/core/security.py`, `rate_limit.py`):** Salted `scrypt` 6-character uppercase alphanumeric event passcodes (`[A-Z0-9]{6}`), event-scoped HS256 guest session tokens, 5-attempt sliding-window brute-force protection, and in-memory `slowapi` per-IP rate limiting.
- **Luxury Cinematic SaaS UI (`frontend/`):** Next.js 16 + TypeScript + Tailwind CSS featuring the bespoke **Lumina Event AI** optical aperture logo, GPU-lightweight `<canvas>` 3D constellation backdrop (`SpatialMeshBackground`), sticky overlapping curtain sections, live pulse telemetry, interactive event showcase, embedded Guest Portal (`/` & `/event/[event_id]`), and full Photographer Studio (`/admin`).

## Verified Performance (`Intel i5-8250U, 8 GB RAM, CPU-only`)

| Metric | Measured Result |
|---|---:|
| Server `/api/v1/search` (`total_ms`) | **1.36 s – 1.75 s** |
| End-to-End Browser Selfie Search | **1.66 s – 2.08 s** (`< 5.0 s` target) |
| CV Inference (`1024px` solo selfie) | **258.9 ms – 274.2 ms** |
| `pgvector` HNSW Event Search (`db_ms`) | **217.6 ms – 235.4 ms** |

See [docs/BENCHMARKS.md](docs/BENCHMARKS.md) for the full stage-by-stage breakdown.

## Local Setup (Windows PowerShell)

### 1. Environment & Supabase Setup
1. Copy `.env.example` to `.env` and fill in your Supabase URL, `anon` key, `service_role` key, and a random `GUEST_PIN_SECRET`.
2. In Supabase **SQL Editor**, run [001_init.sql](backend/migrations/001_init.sql), [002_grants.sql](backend/migrations/002_grants.sql), and [003_event_status.sql](backend/migrations/003_event_status.sql).
3. In Supabase **Storage**, create a **private** bucket named `event-photos`.

### 2. Start Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

### 3. Start Frontend (Next.js 16)
```powershell
cd frontend
npm install
npm run build
npm run start -- -H 127.0.0.1 -p 3000
```

### 4. Run Automated Tests
```powershell
# Backend unit & integration tests
cd backend; .\.venv\Scripts\python.exe -m pytest -v

# Frontend lint & production build
cd frontend; npm run lint; npm run build
```
