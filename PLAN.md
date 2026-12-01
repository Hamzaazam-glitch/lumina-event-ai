# PLAN.md — 4-Phase Incremental Execution Roadmap

Execute strictly in order. Do NOT skip verification gates.

## Phase 1: Architecture, Docs & Supabase Schema
- **Lead Agents:** CTO (`gstack`) + Backend/DB Architect
- **Deliverables:**
  1. Verify `docs/SYSTEM_ARCHITECTURE.pdf` and `.env.example`.
  2. Create `backend/migrations/001_init.sql` with:
     - `events` (id, owner_id, title, pin_hash, created_at)
     - `photos` (id, event_id, storage_path, status, created_at)
     - `faces` (id, photo_id, event_id, bbox_json, det_score)
     - `face_embeddings` (id, face_id, photo_id, event_id, embedding `vector(512)` + **HNSW cosine index**)
     - `processing_jobs` (id, photo_id, event_id, status, attempts, error_message)
  3. Provide exact Supabase setup instructions (SQL Editor + Private Storage Bucket + `.env` keys).
- **Verification Gate:** SQL migration runs cleanly on Supabase with zero errors.

## Phase 2: Backend API, CV Engine & Async Indexer
- **Lead Agents:** CV Engineer + Backend Architect + QA (`Ponytail 5`)
- **Deliverables:**
  1. `backend/app/services/cv_engine.py` (pre-loaded `buffalo_s` ONNX, 1024px resize, 512-dim embeddings).
  2. `backend/app/services/storage.py` (Supabase Storage upload + signed URLs).
  3. `backend/app/services/vector_search.py` (pgvector cosine search filtered by `event_id`, threshold `0.42`, photo deduplication).
  4. `backend/app/workers/indexer.py` (DB-backed background worker processing photos 1-by-1).
  5. FastAPI routes (`events`, `albums/upload`, `albums/{id}/status`, `guest/verify-pin`, `search`).
- **Verification Gate:** `pytest` passes unit & integration tests; Swagger UI (`/docs`) responds cleanly.

## Phase 3: Frontend SaaS UI (Admin + Guest PIN Flow)
- **Lead Agents:** Frontend Agent (`Taste Skill` + `Awesome DESIGN.md`)
- **Deliverables:**
  1. Next.js 16 + TypeScript + Tailwind setup in `frontend/`.
  2. Admin Login / Sign Up (Supabase Auth).
  3. Admin Dashboard: Create Event, view Shareable Link + 4-Digit PIN, Drag-and-Drop Album Uploader, Live Indexing Progress Bar.
  4. Guest Page (`/event/[id]`): 4-Digit PIN gate, Selfie Upload box, Matched Solo & Group Photo Gallery, Preview & Bulk Download.
- **Verification Gate:** `npm run build` succeeds with zero TypeScript errors.

## Phase 4: End-to-End Testing, Latency Benchmark & Demo
- **Lead Agents:** QA/Security (`Playwright CLI` + `Claude-BugHunter`) + Docs (`OpenScreen`)
- **Deliverables:**
  1. Automated E2E test (Admin uploads album -> Indexing finishes -> Guest enters PIN -> Selfie search returns solo & group photos).
  2. Measure exact latency breakdown (Upload, Detection, Embedding, pgvector Search, Total < 5s) and save to `docs/BENCHMARKS.md`.
  3. Security audit (private bucket, signed URLs, PIN protection, no exposed raw embeddings).
- **Verification Gate:** Measured search latency < 5.0 seconds and all E2E tests green.