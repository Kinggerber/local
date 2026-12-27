-- Текстовый чат: общий канал и чаты комнат. Пишут только вошедшие, модератор может удалить сообщение и заглушить автора.
CREATE TABLE chat_messages (
    id         BIGSERIAL PRIMARY KEY,
    channel    TEXT NOT NULL,            -- 'global' или 'room:<id комнаты>'
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    handle     TEXT NOT NULL,            -- имя на момент сообщения
    role       TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('player', 'viewer')),
    body       TEXT NOT NULL,
    deleted    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_channel_idx ON chat_messages (channel, id DESC);

CREATE TABLE chat_mutes (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    until      TIMESTAMPTZ NOT NULL,
    by_user    UUID REFERENCES users(id) ON DELETE SET NULL
);
