-- Meeting participants (authenticated users and unauthenticated guests),
-- persistent in-meeting chat messages, and meeting-to-conversation links.

ALTER TABLE meetings
    ADD COLUMN IF NOT EXISTS max_participants INT NOT NULL DEFAULT 50,
    ADD COLUMN IF NOT EXISTS admission_required BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS meeting_id UUID;

CREATE INDEX IF NOT EXISTS idx_conversations_meeting_id ON conversations(meeting_id);

CREATE TABLE IF NOT EXISTS meeting_participants (
    id           UUID PRIMARY KEY,
    meeting_id   UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
    guest_id     VARCHAR(64),
    display_name VARCHAR(120) NOT NULL,
    email        VARCHAR(255),
    role         VARCHAR(20) NOT NULL DEFAULT 'PARTICIPANT',
    is_guest     BOOLEAN NOT NULL DEFAULT FALSE,
    joined_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    left_at      TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting ON meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_user ON meeting_participants(meeting_id, user_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_guest ON meeting_participants(meeting_id, guest_id);

CREATE TABLE IF NOT EXISTS meeting_messages (
    id              UUID PRIMARY KEY,
    meeting_id      UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    sender_user_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    sender_guest_id VARCHAR(64),
    sender_name     VARCHAR(120) NOT NULL,
    is_guest        BOOLEAN NOT NULL DEFAULT FALSE,
    content         TEXT NOT NULL,
    created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_messages_meeting_created ON meeting_messages(meeting_id, created_at);
