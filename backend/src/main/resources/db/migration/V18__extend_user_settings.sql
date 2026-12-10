-- Extend users with bio and user_settings with call/email notifications & profile visibility
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS bio VARCHAR(500);

ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS call_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS profile_visibility VARCHAR(20) NOT NULL DEFAULT 'everyone';
