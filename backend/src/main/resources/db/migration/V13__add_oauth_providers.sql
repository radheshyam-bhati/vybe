-- Migration V2: Add OAuth Provider support to users table

-- 1. Make password_hash nullable (Google users won't have a password)
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- 2. Add provider and provider_id columns
ALTER TABLE users ADD COLUMN provider VARCHAR(50) DEFAULT 'local';
ALTER TABLE users ADD COLUMN provider_id VARCHAR(255);

-- 3. Create index for faster lookups by OAuth provider ID
CREATE INDEX idx_users_provider_id ON users(provider, provider_id);
