# Zero-Cost Cloud Deployment Guide — Lumina Event AI

This architecture deploys on free-tier cloud infrastructure:
- **Database, Vector Search, Auth & Private Storage:** Supabase Cloud
- **Backend API & CV Worker (`backend/`):** Hugging Face Spaces (Docker, 16 GB RAM CPU Basic — free tier)
- **Frontend SaaS UI (`frontend/`):** Vercel (Hobby free tier)

---

## 1. Backend Deployment — Hugging Face Spaces (Docker)

1. Create a new **Space** on Hugging Face:
   - **SDK:** `Docker` (Blank)
   - **Hardware:** `CPU basic · 2 vCPU · 16 GB RAM` (Free)
2. Upload/sync the contents of `backend/` to the Space repository (including `Dockerfile`, `.dockerignore`, `requirements.txt`, and `app/`).
   - `backend/Dockerfile` pre-downloads `buffalo_s` into `/app/.insightface` at build time and serves FastAPI on port `7860`.
3. In your Hugging Face Space **Settings -> Variables and secrets**, configure:

| Kind | Key | Value |
|---|---|---|
| Secret | `SUPABASE_URL` | `https://<your-ref>.supabase.co` |
| Secret | `SUPABASE_ANON_KEY` | Your Supabase `anon` key |
| Secret | `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase `service_role` key |
| Secret | `GUEST_PIN_SECRET` | Random 64-char secret string |
| Variable | `SUPABASE_STORAGE_BUCKET` | `event-photos` |
| Variable | `CORS_ORIGINS` | `https://*.vercel.app,http://localhost:3000` |
| Variable | `FRONTEND_URL` | `https://<your-app>.vercel.app` (after Vercel deploy) |
| Variable | `FACE_MATCH_THRESHOLD` | `0.42` |
| Variable | `CV_MAX_IMAGE_SIDE` | `1024` |

4. Once built, verify your backend URL responds cleanly at:
   - `https://<your-hf-user>-<your-space>.hf.space/health`

---

## 2. Frontend Deployment — Vercel

1. Import `Hamzaazam-glitch/lumina-event-ai` into **Vercel**.
2. Set **Root Directory** to `frontend`.
3. Add these **Environment Variables** in Vercel Project Settings (Production & Preview):

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase `anon` key |
| `NEXT_PUBLIC_API_BASE_URL` | `https://<your-hf-user>-<your-space>.hf.space` (no trailing slash) |

4. Deploy. Once live, copy your production Vercel domain into `FRONTEND_URL` on Hugging Face Spaces (or keep `https://*.vercel.app` in `CORS_ORIGINS`), and add your Vercel URL to **Supabase -> Authentication -> URL Configuration -> Redirect URLs**.
