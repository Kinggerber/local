-- Вход: ссылка на email и Google. Секреты (токены, id сессий) храним только как SHA-256.

-- Способы входа пользователя: один пользователь может иметь и email, и Google
CREATE TABLE auth_identities (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider   TEXT NOT NULL CHECK (provider IN ('email', 'google')),
    subject    TEXT NOT NULL,              -- email (нижний регистр) или Google sub
    email      TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, subject)
);
CREATE INDEX auth_identities_user_idx ON auth_identities (user_id);

-- Одноразовые ссылки для входа по email
CREATE TABLE login_tokens (
    token_hash BYTEA PRIMARY KEY,
    email      TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Состояние OAuth между редиректом в Google и возвратом (state, PKCE, nonce)
CREATE TABLE oauth_states (
    state_hash    BYTEA PRIMARY KEY,
    code_verifier TEXT NOT NULL,
    nonce         TEXT NOT NULL,
    expires_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE sessions (
    id_hash      BYTEA PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_agent   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- email уникален без учёта регистра
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));
