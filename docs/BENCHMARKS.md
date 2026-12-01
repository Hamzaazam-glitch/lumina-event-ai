# Benchmarks — Event Photo Face Matching AI Platform

All numbers below are directly measured on the target hardware against live local FastAPI + Next.js 16 servers and Supabase Cloud (`pgvector` HNSW + private `event-photos` Storage).

## 1. Test Hardware & Software Baseline
- **CPU:** Intel Core i5-8250U (CPU-only, no NVIDIA GPU)
- **RAM:** 8.00 GB (7.65 GB usable)
- **OS:** Windows 11 (64-bit)
- **CV Engine:** InsightFace `buffalo_s` (SCRFD + MobileFaceNet 512-dim ArcFace) via `onnxruntime` (`CPUExecutionProvider`)
- **Preprocessing:** EXIF auto-orient (`Pillow`) + max-side resize to `1024px`, `det_size=(640, 640)`
- **Cosine Similarity Threshold:** `0.42`

## 2. Live End-to-End Guest Search Latency (`< 5.0s` SLA)

### Phase 5 Live Run (1-Page Embedded Portal + 6-Char Access Code + `slowapi`)
Measured via Playwright (`frontend/e2e/e2e_flow.js`) searching a 5-photo event (`19` indexed faces across solo & group photos) using `backend/test_photos/Image(4).jpeg` as the reference selfie:

| Stage | Measured Time | Notes |
|---|---:|---|
| Selfie Upload + HTTP Overhead | **305.61 ms** | Derived from `browserSearchMs (1664 ms) - server total_ms (1358.39 ms)` |
| CV Inference (`cv_ms`, Server) | **258.90 ms** | EXIF decode + `1024px` resize + SCRFD detection + 512-dim embedding |
| `pgvector` HNSW Search (`db_ms`, Supabase Cloud) | **230.48 ms** | `match_event_faces` RPC filtered by `event_id` with photo deduplication |
| Private Storage Signed URLs (`storage_ms`, 4 photos) | **868.04 ms** | Generating 4 short-lived (`900s`) signed URLs via Supabase Storage API |
| **FastAPI `/api/v1/search` Total (`total_ms`)** | **1358.39 ms (1.36 s)** | Well under the `5.00 s` target |
| **End-to-End Browser Total (`browserSearchMs`)** | **1664.00 ms (1.66 s)** | Click `"Find My Photos"` -> matched gallery rendered in UI |

### Phase 4 Baseline Run
- **FastAPI `/api/v1/search` Total:** `1711.17 ms (1.71 s)` (`cv_ms=270.94`, `db_ms=235.38`, `storage_ms=1203.00`)
- **End-to-End Browser Total:** `2078.00 ms (2.08 s)`

## 3. CV Stage Breakdown (Detection vs. Embedding)

Measured directly on `buffalo_s` (`CPUExecutionProvider`, pre-loaded):

| Sample Photo | Detected Faces | Decode + Resize (`1024px`) | SCRFD Detection | ArcFace Embedding | Total CV |
|---|---:|---:|---:|---:|---:|
| `Image(4).jpeg` (Solo Selfie) | 1 | `104.67 ms` | `140.64 ms` | `28.92 ms` | **`274.22 ms`** |
| `Image(1).jpeg` (Group Photo) | 6 | `56.82 ms` | `48.07 ms` | `114.48 ms` | **`219.37 ms`** |

## 4. Album Upload, Indexing & Match Accuracy (5-Photo E2E Run)
- **Album Upload (5 photos, chunk size 2):** `187 ms` (UI queue dispatch across 3 chunks)
- **Async Background Indexing (`1-by-1` worker):** `33.90 s` (`33896 ms`) wall time to download, detect `19` faces, and persist embeddings to Supabase Cloud
- **Matched Results for `Image(4).jpeg`:** `4` photos returned (`similarities`: `1.0000`, `0.7562`, `0.6832`, `0.6211`); non-matching group photo `Image(2).jpeg` cleanly excluded below threshold `0.42`
