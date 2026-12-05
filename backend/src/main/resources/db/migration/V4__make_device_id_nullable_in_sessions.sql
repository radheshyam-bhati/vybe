-- =============================================================================
-- Vybe Database Schema Migration V4
-- =============================================================================
-- Makes device_id nullable in the sessions table so that authentication flows
-- that lack device context (e.g., legacy UserAuthService.login paths) can
-- create sessions without requiring a pre-registered device.
--
-- In production, device registration still happens via the /api/devices/register
-- endpoint on first login, but the session creation is decoupled from requiring
-- a device record at insert time.
--
-- Safe to run on existing data: already-populated device_id values are preserved.
-- =============================================================================

ALTER TABLE sessions ALTER COLUMN device_id DROP NOT NULL;
