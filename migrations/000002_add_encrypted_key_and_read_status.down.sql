DROP INDEX IF EXISTS idx_messages_chat_id_is_read;

ALTER TABLE messages DROP COLUMN IF EXISTS is_read;

ALTER TABLE users DROP COLUMN IF EXISTS encrypted_private_key;
