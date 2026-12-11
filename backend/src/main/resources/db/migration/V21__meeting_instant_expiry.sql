-- Add instant-link flag and 15-minute unused-link expiration timestamp to meetings
ALTER TABLE meetings
    ADD COLUMN IF NOT EXISTS is_instant BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
