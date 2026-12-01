-- ============================================================================
-- Phase 1 Migration: 001_init.sql
-- Event Photo Face Matching AI Platform (Supabase PostgreSQL + pgvector)
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Events Table (Admin-owned events protected by 6-char access code hash)
CREATE TABLE IF NOT EXISTS public.events (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title       text NOT NULL CHECK (char_length(trim(title)) > 0),
    pin_hash    text NOT NULL,
    status      text NOT NULL DEFAULT 'active'
                CHECK (status IN ('active', 'archived')),
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_events_owner_created
    ON public.events (owner_id, created_at DESC);

-- 3. Photos Table (One row per uploaded photo in private Supabase Storage)
CREATE TABLE IF NOT EXISTS public.photos (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    storage_path  text NOT NULL,
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_photos_event_storage_path UNIQUE (event_id, storage_path)
);

CREATE INDEX IF NOT EXISTS idx_photos_event_status
    ON public.photos (event_id, status);

-- 4. Faces Table (Detected faces per photo with bounding box & detection score)
CREATE TABLE IF NOT EXISTS public.faces (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    photo_id    uuid NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
    event_id    uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    bbox_json   jsonb NOT NULL,
    det_score   double precision NOT NULL CHECK (det_score >= 0.0 AND det_score <= 1.0),
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_faces_event_photo
    ON public.faces (event_id, photo_id);

-- 5. Face Embeddings Table (512-dim ArcFace L2-normalized vectors + HNSW Cosine Index)
CREATE TABLE IF NOT EXISTS public.face_embeddings (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    face_id     uuid NOT NULL UNIQUE REFERENCES public.faces(id) ON DELETE CASCADE,
    photo_id    uuid NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
    event_id    uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    embedding   vector(512) NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_face_embeddings_event_id
    ON public.face_embeddings (event_id);

CREATE INDEX IF NOT EXISTS idx_face_embeddings_event_photo
    ON public.face_embeddings (event_id, photo_id);

CREATE INDEX IF NOT EXISTS idx_face_embeddings_hnsw_cosine
    ON public.face_embeddings
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- 6. Processing Jobs Table (Lightweight DB-backed queue; replaces Redis/Celery)
CREATE TABLE IF NOT EXISTS public.processing_jobs (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    photo_id       uuid NOT NULL UNIQUE REFERENCES public.photos(id) ON DELETE CASCADE,
    event_id       uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    status         text NOT NULL DEFAULT 'queued'
                   CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
    attempts       integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    error_message  text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_processing_jobs_queue
    ON public.processing_jobs (status, created_at ASC)
    WHERE status IN ('queued', 'processing');

CREATE INDEX IF NOT EXISTS idx_processing_jobs_event_status
    ON public.processing_jobs (event_id, status);

-- 7. Automatic updated_at Trigger for processing_jobs
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_processing_jobs_updated_at ON public.processing_jobs;
CREATE TRIGGER trg_processing_jobs_updated_at
    BEFORE UPDATE ON public.processing_jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- 8. Row-Level Security
--    Strict event-owner isolation for events/photos/jobs.
--    faces & face_embeddings have RLS enabled with NO client policies so raw
--    biometric embeddings are NEVER exposed to anon or authenticated PostgREST calls;
--    only the FastAPI backend (service_role) reads/writes biometric tables.
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.face_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS events_owner_all ON public.events;
CREATE POLICY events_owner_all
    ON public.events
    FOR ALL
    TO authenticated
    USING (auth.uid() = owner_id)
    WITH CHECK (auth.uid() = owner_id);

DROP POLICY IF EXISTS photos_owner_select ON public.photos;
CREATE POLICY photos_owner_select
    ON public.photos
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.id = photos.event_id AND e.owner_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS processing_jobs_owner_select ON public.processing_jobs;
CREATE POLICY processing_jobs_owner_select
    ON public.processing_jobs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.events e
            WHERE e.id = processing_jobs.event_id AND e.owner_id = auth.uid()
        )
    );

-- 9. Event-Scoped Vector Search RPC (Called only by backend service_role)
--    Uses HNSW cosine distance ordering on candidate faces, filters by event_id
--    and threshold, and deduplicates multiple faces within the same photo.
CREATE OR REPLACE FUNCTION public.match_event_faces(
    query_embedding  vector(512),
    target_event_id  uuid,
    match_threshold  double precision DEFAULT 0.42,
    match_count      integer DEFAULT 200
)
RETURNS TABLE (
    photo_id      uuid,
    storage_path  text,
    similarity    double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
    WITH candidate_faces AS (
        SELECT
            fe.photo_id,
            1.0 - (fe.embedding <=> query_embedding) AS similarity
        FROM public.face_embeddings fe
        WHERE fe.event_id = target_event_id
        ORDER BY fe.embedding <=> query_embedding ASC
        LIMIT GREATEST(match_count * 5, 100)
    ),
    best_photo_matches AS (
        SELECT
            cf.photo_id,
            MAX(cf.similarity) AS max_similarity
        FROM candidate_faces cf
        WHERE cf.similarity >= match_threshold
        GROUP BY cf.photo_id
    )
    SELECT
        bpm.photo_id,
        p.storage_path,
        bpm.max_similarity AS similarity
    FROM best_photo_matches bpm
    JOIN public.photos p
      ON p.id = bpm.photo_id
    WHERE p.event_id = target_event_id
      AND p.status = 'completed'
    ORDER BY bpm.max_similarity DESC
    LIMIT GREATEST(match_count, 1);
$$;

REVOKE ALL ON FUNCTION public.match_event_faces(vector(512), uuid, double precision, integer)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_event_faces(vector(512), uuid, double precision, integer)
    TO service_role;

-- 10. Explicit Role Grants for Supabase PostgREST
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL PRIVILEGES ON TABLE
    public.events,
    public.photos,
    public.faces,
    public.face_embeddings,
    public.processing_jobs
TO service_role;

GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.events TO authenticated;
GRANT SELECT ON TABLE public.photos, public.processing_jobs TO authenticated;
