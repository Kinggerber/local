-- Push-уведомления: подписки браузеров (конечная точка и ключи шифрования), какие виды выключены, ключи VAPID сервера.
CREATE TABLE push_subscriptions (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    ua         TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_ok    TIMESTAMPTZ,
    fails      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id);
CREATE TABLE push_prefs (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    off     TEXT[] NOT NULL DEFAULT '{}'
);
-- служебные секреты, которые сервер создаёт сам (ключи VAPID, если не заданы в .env)
CREATE TABLE app_secrets (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
