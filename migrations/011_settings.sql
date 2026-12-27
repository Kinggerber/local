-- Оформление под себя: тема, порядок и видимость разделов, праздничные эффекты.
-- Обычный аккаунт меняет тему и разделы один раз (changes_used), Plus и Pro — без ограничений и с сохранёнными темами.
-- Духовная традиция здесь НЕ хранится: она остаётся только в браузере пользователя.
CREATE TABLE user_settings (
    user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme        TEXT NOT NULL DEFAULT 'auto',
    nav          JSONB NOT NULL DEFAULT '{}',
    seasonal     BOOLEAN NOT NULL DEFAULT TRUE,
    saved_themes JSONB NOT NULL DEFAULT '[]',
    changes_used INT NOT NULL DEFAULT 0,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
