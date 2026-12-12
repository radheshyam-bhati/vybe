-- Append-only, SHA-256 hash-chained audit trail for remote screen-control sessions
CREATE TABLE IF NOT EXISTS remote_control_audit_logs (
    id UUID PRIMARY KEY,
    seq BIGINT NOT NULL UNIQUE,
    timestamp TIMESTAMPTZ NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    call_id VARCHAR(128),
    share_id VARCHAR(128),
    session_id VARCHAR(128),
    actor_id VARCHAR(128),
    device_or_ip VARCHAR(128),
    outcome VARCHAR(32) NOT NULL,
    detail TEXT,
    prev_hash VARCHAR(64) NOT NULL,
    hash VARCHAR(64) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rc_audit_session ON remote_control_audit_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_rc_audit_call ON remote_control_audit_logs(call_id);
CREATE INDEX IF NOT EXISTS idx_rc_audit_seq ON remote_control_audit_logs(seq);
