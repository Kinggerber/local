-- «Мой мир»: постройки на участке (детали конструктора). Каталог и проверка — public/parts.js.
CREATE TABLE plots (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    parts      JSONB NOT NULL DEFAULT '[]',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
