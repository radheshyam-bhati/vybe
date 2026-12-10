-- Align call_participants, call_sessions, and friend_requests columns with JPA entities
ALTER TABLE call_participants
    ADD COLUMN IF NOT EXISTS muted BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS video_enabled BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE call_sessions
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'INITIATED',
    ALTER COLUMN call_type TYPE VARCHAR(20);

ALTER TABLE friend_requests
    ADD COLUMN IF NOT EXISTS responded_at TIMESTAMP WITH TIME ZONE;
