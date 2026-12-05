-- =============================================================================
-- Vybe Database Schema Migration
-- Version: 15
-- Description: Align JSONB columns to TEXT per entity mappings, create missing
--   security_audit_logs table.
-- =============================================================================
-- Background
-- ----------
-- The JPA entities consistently map these columns as String/TEXT
-- (columnDefinition = "TEXT"), but the original migrations created them as
-- JSONB. Prod runs with ddl-auto: validate, so every boot would fail with
-- "found [jsonb] but expecting [text]".
--
-- The entity is the single source of truth; the DB schema is adjusted to match.
-- Both columns store application-serialized JSON as opaque strings — no
-- jsonb operators are ever used, so TEXT is the correct type.
-- =============================================================================

ALTER TABLE notifications
    ALTER COLUMN data TYPE TEXT USING data::text;

ALTER TABLE user_keys
    ALTER COLUMN one_time_prekeys TYPE TEXT USING one_time_prekeys::text;

-- The SecurityAuditLog entity (@Table(name = "security_audit_logs")) was added
-- in a commit that shipped the entity but forgot the Flyway migration. Without
-- a matching table, Hibernate's ddl-auto: validate would refuse to boot.
CREATE TABLE IF NOT EXISTS security_audit_logs (
    id          UUID PRIMARY KEY,
    user_id     UUID,
    event_type  VARCHAR(50)  NOT NULL,
    ip_address  VARCHAR(45),
    user_agent  VARCHAR(500),
    email       VARCHAR(255),
    created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_user_id ON security_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_event_type ON security_audit_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_security_audit_created_at ON security_audit_logs(created_at DESC);