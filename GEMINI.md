# GEMINI.md — Master Workspace Rules (Google Antigravity IDE)

You are operating inside the **Event Photo Face Matching AI Platform** workspace (`C:\Users\Hamza\event-face-matching`).

## 1. Non-Negotiable Hardware & Stack Rules
- **Host Machine:** Windows 11, Intel Core i5-8250U (CPU-only), 8 GB RAM.
- **Python Environment:** Always use the existing `backend/.venv` (Python 3.12). Do NOT recreate or wipe it.
- **BANNED Dependencies:** NEVER install `tensorflow`, `tf-keras`, `torch`, `deepface`, or require local Docker Desktop / local Redis. They exhaust the 8 GB RAM budget.
- **Verified CV Engine:** `insightface` (`buffalo_s` model) + `onnxruntime` (`CPUExecutionProvider`), `det_size=(640, 640)`, resize input images to max `1024px`.
- **Cloud Infrastructure:** Use **Supabase Cloud** for PostgreSQL, `pgvector` (HNSW index), Object Storage, and Admin Auth.
- **Background Jobs:** Use a lightweight FastAPI async worker backed by a PostgreSQL `processing_jobs` table (1-by-1 streaming, never load full albums into RAM).

## 2. Multi-Agent & Skill Routing (Mandatory)
Always read `AGENTS.md`, `SKILLS.md`, `PROJECT_CONTEXT.md`, `PLAN.md`, and `PROGRESS.md` before writing code.
- **Orchestration:** Follow **gstack** (CTO assigns tasks to specialized roles) and **GSD Core** (phase-by-phase execution with verification gates).
- **MCP Preservation:** Preserve existing `stitch`, `claude-mem`, and `gsd` MCP configurations.
- **Incremental Execution:** Complete ONE phase at a time from `PLAN.md`. After each phase, run tests, update `PROGRESS.md`, and pause for user confirmation.
- **Windows PowerShell:** All CLI commands must be valid Windows PowerShell syntax.

## 3. Communication Style
- Explain architectural decisions and trade-offs clearly in simple Roman Urdu while keeping technical terms in English.
- Never assume a command succeeded without inspecting its output.