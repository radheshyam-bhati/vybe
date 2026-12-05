CREATE TABLE user_audit_logs (
    id UUID PRIMARY KEY,
    actor_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(100) NOT NULL,
    target_id UUID,
    target_type VARCHAR(50),
    details JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
CREATE INDEX idx_user_audit_actor ON user_audit_logs(actor_id);
CREATE INDEX idx_user_audit_action ON user_audit_logs(action);
CREATE INDEX idx_user_audit_created ON user_audit_logs(created_at DESC);
