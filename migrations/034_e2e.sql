-- Сквозное шифрование личных чатов: открытые ключи устройств (закрытые остаются в браузере),
-- шифротекст сообщения вместо текста, зашифрованные файлы.
CREATE TABLE e2e_devices (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pub          TEXT NOT NULL,                -- открытый ключ ECDH P-256 (raw, base64)
    label        TEXT NOT NULL DEFAULT '',     -- «Chrome на Windows»
    revoked_at   TIMESTAMPTZ,                  -- отключённое устройство больше не получает новые сообщения
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, pub)
);
CREATE INDEX e2e_devices_user ON e2e_devices (user_id) WHERE revoked_at IS NULL;
ALTER TABLE messages ADD COLUMN enc JSONB;
ALTER TABLE msg_files ADD COLUMN encrypted BOOLEAN NOT NULL DEFAULT false;
