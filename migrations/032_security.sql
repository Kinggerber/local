-- Защита аккаунта: устройства (сеансы с публичным номером, способом входа и неполным IP), журнал входов,
-- двухфакторная защита (ключ TOTP зашифрован, коды восстановления — только хэши) и вход, ждущий второй ступени.
ALTER TABLE sessions ADD COLUMN public_id TEXT;
ALTER TABLE sessions ADD COLUMN method TEXT;
ALTER TABLE sessions ADD COLUMN ip_hint TEXT;
ALTER TABLE sessions ADD COLUMN second_factor BOOLEAN NOT NULL DEFAULT false;
UPDATE sessions SET public_id = substr(md5(random()::text || encode(id_hash, 'hex')), 1, 16) WHERE public_id IS NULL;
CREATE UNIQUE INDEX sessions_public_id ON sessions (public_id);

CREATE TABLE login_events (
    id       BIGSERIAL PRIMARY KEY,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    kind     TEXT NOT NULL,
    method   TEXT,
    device   TEXT,
    ip_hint  TEXT
);
CREATE INDEX login_events_user ON login_events (user_id, id DESC);

CREATE TABLE user_2fa (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret_enc TEXT NOT NULL,
    enabled    BOOLEAN NOT NULL DEFAULT false,
    last_step  BIGINT NOT NULL DEFAULT 0,
    recovery   JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    enabled_at TIMESTAMPTZ
);

CREATE TABLE pending_2fa (
    token_hash BYTEA PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    method     TEXT,
    user_agent TEXT,
    ip_hint    TEXT,
    attempts   INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL
);
