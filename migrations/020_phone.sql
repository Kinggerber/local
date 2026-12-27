-- Вход по телефону: способ входа «phone» и одноразовые коды из SMS (храним только HMAC кода).
ALTER TABLE auth_identities DROP CONSTRAINT IF EXISTS auth_identities_provider_check;
ALTER TABLE auth_identities ADD CONSTRAINT auth_identities_provider_check CHECK (provider IN ('email', 'google', 'phone'));

CREATE TABLE phone_codes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone      TEXT NOT NULL,
    code_hash  BYTEA NOT NULL,
    purpose    TEXT NOT NULL DEFAULT 'login' CHECK (purpose IN ('login', 'link')),
    user_id    UUID REFERENCES users(id) ON DELETE CASCADE,   -- для привязки номера к уже вошедшему
    ip         TEXT,
    attempts   INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX phone_codes_phone_idx ON phone_codes (phone, created_at DESC);
CREATE INDEX phone_codes_created_idx ON phone_codes (created_at);
