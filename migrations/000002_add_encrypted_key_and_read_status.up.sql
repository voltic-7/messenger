ALTER TABLE users ADD COLUMN IF NOT EXISTS encrypted_private_key TEXT;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_messages_chat_id_is_read ON messages(chat_id, is_read);
