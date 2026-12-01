-- ============================================================================
-- Phase 4 Fix Migration: 002_grants.sql
-- Explicit schema/table/sequence grants required by Supabase PostgREST roles.
-- ============================================================================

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

GRANT EXECUTE ON FUNCTION public.match_event_faces(vector(512), uuid, double precision, integer)
    TO service_role;
