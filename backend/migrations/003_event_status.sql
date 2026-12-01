-- ============================================================================
-- Phase 6 Migration: 003_event_status.sql
-- Adds active/archived event lifecycle status to public.events.
-- ============================================================================

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'archived'));

CREATE INDEX IF NOT EXISTS idx_events_owner_status
    ON public.events (owner_id, status, created_at DESC);
