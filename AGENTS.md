# AGENTS.md — Multi-Agent Engineering Team (gstack + GSD Core)

This project operates as a structured engineering team orchestrated by a **CTO / Tech Lead Agent** (following `gstack` patterns). Every task is delegated to the appropriate specialist role below.

## 1. CTO / Orchestrator Agent (`gstack` + `GSD Core`)
- **Responsibility:** Owns `PLAN.md`, `PROGRESS.md`, and `docs/SYSTEM_ARCHITECTURE.pdf`.
- **Rules:**
  - Breaks each phase into atomic tasks and assigns them to specialist agents.
  - Enforces the 8 GB RAM constraint and `< 5 seconds` search SLA.
  - Blocks merging/advancing to the next phase until QA & Review pass.
  - Runs `scope-creep-detector` to prevent unnecessary features.

## 2. Computer Vision Engineer Agent
- **Scope:** `backend/app/services/cv_engine.py`, `backend/tests/benchmark_cv.py`
- **Responsibility:**
  - Maintain `InsightFace (buffalo_s)` + `ONNX Runtime` CPU pipeline.
  - Implement smart resizing (`max 1024px`), SCRFD face detection, alignment, and 512-dim normalized embeddings.
  - Calibrate Cosine Similarity threshold (default `0.42`, configurable via `.env`).
  - Pre-load model once during FastAPI lifespan startup.

## 3. Backend & Database Architect Agent
- **Scope:** `backend/app/api/`, `backend/app/db/`, `backend/app/workers/`, `backend/migrations/`
- **Responsibility:**
  - Design normalized PostgreSQL + `pgvector` schema (`events`, `photos`, `faces`, `face_embeddings`, `processing_jobs`).
  - Configure HNSW cosine index with strict `event_id` isolation.
  - Build FastAPI endpoints for Admin (JWT protected) and Guest (4-digit PIN protected).
  - Build RAM-safe DB-backed background indexer.

## 4. Frontend & UX Engineer Agent (`Taste Skill` + `Awesome DESIGN.md` + `Impeccable`)
- **Scope:** `frontend/`
- **Responsibility:**
  - Build a clean, accessible Next.js 16 + TypeScript + Tailwind CSS SaaS interface.
  - Implement Admin Auth (Login/Sign Up), Event Dashboard, Drag-and-Drop Album Uploader with live progress, and Guest PIN + Selfie Search Gallery with bulk download.
  - Apply `Taste Skill` (`design-taste-frontend`) for polished UI without unnecessary heavy animations.

## 5. QA, Code Review & Security Agent (`Ponytail 5` + `Playwright CLI` + `Claude-BugHunter`)
- **Scope:** `backend/tests/`, `frontend/e2e/`, security audits.
- **Responsibility:**
  - Review code quality and modularity using `Ponytail 5`.
  - Run `pytest` unit/integration tests and `Playwright CLI` end-to-end flows.
  - Audit biometric privacy, signed URLs, PIN brute-force protection, and event isolation using `Claude-BugHunter`.

## 6. Documentation & Demo Agent (`Archify` + `Humanizer` + `OpenScreen`)
- **Scope:** `docs/`, `README.md`, demo recordings.
- **Responsibility:**
  - Keep `PROGRESS.md` and `docs/BENCHMARKS.md` updated with measured numbers only.
  - Generate clean architecture docs (`Archify`) and final university demo walkthroughs (`OpenScreen`).