# PROJECT_CONTEXT.md — Single Source of Truth

## 1. Project Goal
Build a production-grade **Event Photo Face Matching AI Platform** (University Final Project) where:
- An **Admin/Photographer** logs in, creates an event, uploads an album of event photos (solo & group), and shares a **Guest Link + 4-Digit PIN**.
- An **Event Guest** opens the link, enters the PIN, uploads **1 reference selfie**, and receives all matching solo and group photographs in **under 5 seconds**.

## 2. Verified Hardware & Environment
- **OS:** Windows 11 (64-bit) | Shell: PowerShell
- **CPU:** Intel Core i5-8250U @ 1.60GHz–1.80GHz (No NVIDIA GPU)
- **RAM:** 8.00 GB (7.65 GB usable)
- **Existing Venv:** `C:\Users\Hamza\event-face-matching\backend\.venv`

## 3. Verified AI Model & Benchmark Baseline
- **Model:** InsightFace `buffalo_s` (SCRFD detector + MobileFaceNet 512-dim ArcFace)
- **Runtime:** `onnxruntime` (`CPUExecutionProvider`)
- **Preprocessing:** Resize longest side to `1024px`, `det_size=(640, 640)`
- **Default Threshold:** Cosine Similarity `>= 0.42` (configurable via `.env`)
- **Measured Performance:**
  - Single-face reference selfie: `0.216s`
  - 5-face group photo: `0.751s – 1.001s`

## 4. Target Directory Layout
```text
event-face-matching/
├── GEMINI.md
├── AGENTS.md
├── SKILLS.md
├── PLAN.md
├── PROGRESS.md
├── PROJECT_CONTEXT.md
├── CLAUDE.md
├── docs/
│   ├── SYSTEM_ARCHITECTURE.pdf
│   └── BENCHMARKS.md
├── backend/
│   ├── .venv/                  # Already created & verified
│   ├── app/
│   ├── migrations/
│   └── tests/
└── frontend/                   # Next.js 16 + TypeScript + Tailwind
```