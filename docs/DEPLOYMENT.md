# Zero-Cost Cloud Deployment Guide — Lumina Event AI

This architecture deploys on free-tier cloud infrastructure:
- **Database, Vector Search, Auth & Private Storage:** Supabase Cloud
- **Backend API & CV Worker (`backend/`):** Hugging Face Spaces (Gradio SDK, 16 GB RAM CPU Basic — free tier) -> `https://hamzaaa7-lumina-event-ai-api.hf.space`
- **Frontend SaaS UI (`frontend/`):** Vercel (Hobby free tier)

---

## 1. Backend Deployment — Hugging Face Spaces (Gradio SDK)

1. Create a Space on Hugging Face:
   - **SDK:** `Gradio`
   - **Hardware:** `CPU basic · 2 vCPU · 16 GB RAM` (Free)
   - **App File:** `app.py` (with `packages.txt`, `requirements.txt`, and `app/` inside `backend/`)
   - Note: `backend/app.py` exposes the top-level Gradio `demo` UI at `/`, attaches all FastAPI routers (`/api/v1/...`, `/health`, `/docs`) onto `demo.app`, and sets `ssr_mode=False` (`GRADIO_SSR_MODE=false`) so Gradio's Node SSR proxy cannot intercept FastAPI POST/GET endpoints on port `7860`.
2. In your Hugging Face Space **Settings -> Variables and secrets**, configure:

| Kind | Key | Value |
|---|---|---|
| Secret | `SUPABASE_URL` | `https://<your-ref>.supabase.co` |
| Secret | `SUPABASE_ANON_KEY` | Your Supabase `anon` key |
| Secret | `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase `service_role` key |
| Secret | `GUEST_PIN_SECRET` | Random 64-char secret string |
| Variable | `ADMIN_EMAILS` | Comma-separated approved studio admin emails (e.g. `you@example.com`) |
| Variable | `SUPABASE_STORAGE_BUCKET` | `event-photos` |
| Variable | `CORS_ORIGINS` | `https://*.vercel.app,http://localhost:3000` |
| Variable | `FRONTEND_URL` | `https://<your-app>.vercel.app` (after Vercel deploy) |
| Variable | `FACE_MATCH_THRESHOLD` | `0.42` |
| Variable | `CV_MAX_IMAGE_SIDE` | `1024` |

3. Verify the live Space endpoints once running:
   - Status UI (`/`): `https://hamzaaa7-lumina-event-ai-api.hf.space/`
   - Health JSON: `https://hamzaaa7-lumina-event-ai-api.hf.space/health`
   - Swagger UI: `https://hamzaaa7-lumina-event-ai-api.hf.space/docs`

---

## 2. Frontend Deployment — Vercel

1. Import `Hamzaazam-glitch/lumina-event-ai` into **Vercel**.
2. Set **Root Directory** to `frontend`.
3. Add these **Environment Variables** in Vercel Project Settings (Production & Preview):

| Key | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<your-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase `anon` key |
| `NEXT_PUBLIC_API_BASE_URL` | `https://hamzaaa7-lumina-event-ai-api.hf.space` |

4. Deploy. Once live, add your production Vercel domain to `FRONTEND_URL` (or keep `https://*.vercel.app` in `CORS_ORIGINS`) on Hugging Face Spaces, and add the Vercel URL to **Supabase -> Authentication -> URL Configuration -> Redirect URLs**.
