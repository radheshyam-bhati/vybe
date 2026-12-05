-- Vybe Database Schema Baseline
-- Version: 1
-- Description: Creates all 24 base tables for the Private Secure Communication Platform
-- Compatible with PostgreSQL 16+

-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- 1. USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY,
    email           VARCHAR(255) UNIQUE NOT NULL,
    username        VARCHAR(50) UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    display_name    VARCHAR(100),
    is_email_verified BOOLEAN DEFAULT FALSE,
    is_searchable   BOOLEAN DEFAULT TRUE,
    avatar_url      TEXT,
    status_message  VARCHAR(100),
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    last_login      TIMESTAMP WITH TIME ZONE
);

-- ============================================================
-- 2. EMAIL_VERIFICATION_TOKENS
-- ============================================================
CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token       VARCHAR(255) UNIQUE NOT NULL,
    expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    used        BOOLEAN DEFAULT FALSE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. PASSWORD_RESET_TOKENS
-- ============================================================
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token       VARCHAR(255) UNIQUE NOT NULL,
    expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
    used        BOOLEAN DEFAULT FALSE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 4. DEVICES
-- ============================================================
CREATE TABLE IF NOT EXISTS devices (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_uuid     VARCHAR(255) UNIQUE NOT NULL,
    device_name     VARCHAR(100),
    browser_name    VARCHAR(100),
    browser_version VARCHAR(50),
    operating_system VARCHAR(100),
    is_trusted      BOOLEAN DEFAULT FALSE,
    last_seen       TIMESTAMP WITH TIME ZONE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. SESSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS sessions (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id           UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    session_token_hash  VARCHAR(255) NOT NULL,
    ip_address          VARCHAR(45),
    user_agent          TEXT,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    last_activity       TIMESTAMP WITH TIME ZONE,
    revoked             BOOLEAN DEFAULT FALSE
);

-- ============================================================
-- 6. USER_KEYS (E2EE key storage)
-- ============================================================
CREATE TABLE IF NOT EXISTS user_keys (
    id                      UUID PRIMARY KEY,
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id               UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    identity_public_key     TEXT NOT NULL,
    signed_prekey           TEXT NOT NULL,
    signed_prekey_signature TEXT NOT NULL,
    one_time_prekeys        JSONB,
    created_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, device_id)
);

-- ============================================================
-- 7. FRIEND_REQUESTS
-- ============================================================
CREATE TABLE IF NOT EXISTS friend_requests (
    id          UUID PRIMARY KEY,
    sender_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status      VARCHAR(20) DEFAULT 'pending',
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (sender_id, receiver_id)
);

-- ============================================================
-- 8. FRIENDSHIPS
-- ============================================================
CREATE TABLE IF NOT EXISTS friendships (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, friend_id)
);

-- ============================================================
-- 9. BLOCKED_USERS
-- ============================================================
CREATE TABLE IF NOT EXISTS blocked_users (
    id          UUID PRIMARY KEY,
    blocker_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (blocker_id, blocked_id)
);

-- ============================================================
-- 10. CONVERSATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
    id          UUID PRIMARY KEY,
    name        VARCHAR(100),
    is_group    BOOLEAN DEFAULT FALSE,
    is_dm       BOOLEAN DEFAULT TRUE,
    created_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 11. CONVERSATION_MEMBERS
-- ============================================================
CREATE TABLE IF NOT EXISTS conversation_members (
    id              UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            VARCHAR(20) DEFAULT 'member',
    joined_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    is_pinned       BOOLEAN DEFAULT FALSE,
    is_archived     BOOLEAN DEFAULT FALSE,
    UNIQUE (conversation_id, user_id)
);

-- ============================================================
-- 12. GROUP_KEY_BUNDLES
-- ============================================================
CREATE TABLE IF NOT EXISTS group_key_bundles (
    id                  UUID PRIMARY KEY,
    conversation_id     UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_session_key TEXT NOT NULL,
    recipient_device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (conversation_id, sender_id, recipient_device_id)
);

-- ============================================================
-- 13. MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS messages (
    id                    UUID PRIMARY KEY,
    conversation_id       UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reply_to_message_id   UUID REFERENCES messages(id) ON DELETE SET NULL,
    thread_root_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
    encrypted_payload     BYTEA NOT NULL,
    encrypted_key         BYTEA NOT NULL,
    message_type          VARCHAR(30) DEFAULT 'text',
    message_subtype       VARCHAR(30),
    created_at            TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    edited_at             TIMESTAMP WITH TIME ZONE,
    deleted_at            TIMESTAMP WITH TIME ZONE
);

-- ============================================================
-- 14. MESSAGE_READS
-- ============================================================
CREATE TABLE IF NOT EXISTS message_reads (
    id          UUID PRIMARY KEY,
    message_id  UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    read_at     TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (message_id, user_id)
);

-- ============================================================
-- 15. MESSAGE_REACTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS message_reactions (
    id          UUID PRIMARY KEY,
    message_id  UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction    VARCHAR(50) NOT NULL,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    UNIQUE (message_id, user_id, reaction)
);

-- ============================================================
-- 16. MESSAGE_ATTACHMENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS message_attachments (
    id                UUID PRIMARY KEY,
    message_id        UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    owner_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    encrypted_filename TEXT NOT NULL,
    mime_type         VARCHAR(100) NOT NULL,
    file_size         BIGINT NOT NULL,
    checksum          VARCHAR(128) NOT NULL,
    storage_url       TEXT NOT NULL,
    uploaded_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 17. CALL_SESSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS call_sessions (
    id                UUID PRIMARY KEY,
    conversation_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    caller_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    call_type         VARCHAR(10) NOT NULL,
    started_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    ended_at          TIMESTAMP WITH TIME ZONE,
    duration_seconds  INTEGER
);

-- ============================================================
-- 18. CALL_PARTICIPANTS
-- ============================================================
CREATE TABLE IF NOT EXISTS call_participants (
    id              UUID PRIMARY KEY,
    call_session_id UUID NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    left_at         TIMESTAMP WITH TIME ZONE,
    UNIQUE (call_session_id, user_id)
);

-- ============================================================
-- 19. NOTIFICATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(50) NOT NULL,
    title       VARCHAR(200),
    body        TEXT,
    data        JSONB,
    is_read     BOOLEAN DEFAULT FALSE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 20. ADMINS
-- ============================================================
CREATE TABLE IF NOT EXISTS admins (
    id          UUID PRIMARY KEY,
    user_id     UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role        VARCHAR(20) DEFAULT 'admin',
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 21. REPORTS
-- ============================================================
CREATE TABLE IF NOT EXISTS reports (
    id              UUID PRIMARY KEY,
    reporter_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reported_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason_category VARCHAR(50) NOT NULL,
    description     TEXT,
    status          VARCHAR(20) DEFAULT 'open',
    reviewed_by     UUID REFERENCES admins(id) ON DELETE SET NULL,
    reviewed_at     TIMESTAMP WITH TIME ZONE,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 22. ADMIN_SESSIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_sessions (
    id                  UUID PRIMARY KEY,
    admin_id            UUID NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    session_token_hash  VARCHAR(255) NOT NULL,
    ip_address          VARCHAR(45),
    user_agent          TEXT,
    created_at          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMP WITH TIME ZONE NOT NULL,
    last_activity       TIMESTAMP WITH TIME ZONE,
    revoked             BOOLEAN DEFAULT FALSE
);

-- ============================================================
-- 23. AUDIT_LOGS
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id          UUID PRIMARY KEY,
    admin_id    UUID NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    action      VARCHAR(100) NOT NULL,
    entity      VARCHAR(50) NOT NULL,
    entity_id   UUID,
    details     TEXT,
    ip_address  VARCHAR(45),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 24. USER_SETTINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS user_settings (
    id                     UUID PRIMARY KEY,
    user_id                UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    theme                  VARCHAR(20) DEFAULT 'dark',
    language               VARCHAR(10) DEFAULT 'en',
    font_size              VARCHAR(10) DEFAULT 'medium',
    chat_density           VARCHAR(20) DEFAULT 'comfortable',
    notifications_enabled  BOOLEAN DEFAULT TRUE,
    sound_enabled          BOOLEAN DEFAULT TRUE,
    message_preview        BOOLEAN DEFAULT TRUE,
    show_online_status     BOOLEAN DEFAULT TRUE,
    show_last_seen         BOOLEAN DEFAULT TRUE,
    read_receipts          BOOLEAN DEFAULT TRUE,
    typing_indicator       BOOLEAN DEFAULT TRUE,
    created_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_token ON email_verification_tokens(token);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user_id ON email_verification_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_token ON password_reset_tokens(token);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_sessions_session_token_hash ON sessions(session_token_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_device_id ON sessions(device_id);

CREATE INDEX IF NOT EXISTS idx_devices_user_id ON devices(user_id);
CREATE INDEX IF NOT EXISTS idx_devices_device_uuid ON devices(device_uuid);

CREATE INDEX IF NOT EXISTS idx_user_keys_user_id ON user_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_user_keys_device_id ON user_keys(device_id);

CREATE INDEX IF NOT EXISTS idx_friend_requests_sender_id_status ON friend_requests(sender_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver_id_status ON friend_requests(receiver_id, status);

CREATE INDEX IF NOT EXISTS idx_friendships_user_id ON friendships(user_id);
CREATE INDEX IF NOT EXISTS idx_friendships_friend_id ON friendships(friend_id);

CREATE INDEX IF NOT EXISTS idx_blocked_users_blocker_id ON blocked_users(blocker_id);
CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked_id ON blocked_users(blocked_id);

CREATE INDEX IF NOT EXISTS idx_conversations_created_by ON conversations(created_by);

CREATE INDEX IF NOT EXISTS idx_conversation_members_conversation_id ON conversation_members(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_members_user_id ON conversation_members(user_id);

CREATE INDEX IF NOT EXISTS idx_group_key_bundles_conversation_id ON group_key_bundles(conversation_id);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_reply_to ON messages(reply_to_message_id);
CREATE INDEX IF NOT EXISTS idx_messages_thread_root ON messages(thread_root_message_id);

CREATE INDEX IF NOT EXISTS idx_message_reads_message_id ON message_reads(message_id);
CREATE INDEX IF NOT EXISTS idx_message_reads_user_id_message_id ON message_reads(user_id, message_id);

CREATE INDEX IF NOT EXISTS idx_message_reactions_message_id ON message_reactions(message_id);

CREATE INDEX IF NOT EXISTS idx_message_attachments_message_id ON message_attachments(message_id);
CREATE INDEX IF NOT EXISTS idx_message_attachments_owner_id ON message_attachments(owner_id);

CREATE INDEX IF NOT EXISTS idx_call_sessions_conversation_id ON call_sessions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_call_sessions_caller_id ON call_sessions(caller_id);

CREATE INDEX IF NOT EXISTS idx_call_participants_call_session_id ON call_participants(call_session_id);
CREATE INDEX IF NOT EXISTS idx_call_participants_user_id ON call_participants(user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id_is_read ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);

CREATE INDEX IF NOT EXISTS idx_reports_reporter_id ON reports(reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_reported_user_id ON reports(reported_user_id);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_id ON admin_sessions(admin_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_id_created_at ON audit_logs(admin_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity, entity_id);
