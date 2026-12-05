CREATE TABLE roles (
    id UUID PRIMARY KEY,
    group_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    permissions BIGINT NOT NULL DEFAULT 1,
    color VARCHAR(7) DEFAULT '#99AAB5',
    position INT DEFAULT 0,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_roles_group ON roles(group_id);

ALTER TABLE conversation_members ADD COLUMN role_id UUID REFERENCES roles(id);
