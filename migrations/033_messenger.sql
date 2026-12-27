-- Мессенджер: личные диалоги и группы. Участники с ролями и отметкой «прочитано до», сообщения с ответами, правкой,
-- удалением, фото и пересылкой, реакции, закреплённые, блокировки и «кто может мне писать».
CREATE TABLE conversations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        TEXT NOT NULL,                 -- 'dm' | 'group'
    title       TEXT,
    emoji       TEXT,
    dm_key      TEXT UNIQUE,                   -- для личного диалога: id двух участников по порядку
    created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_msg_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE conv_members (
    conv_id      UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role         TEXT NOT NULL DEFAULT 'member', -- 'owner' | 'admin' | 'member'
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_read_id BIGINT NOT NULL DEFAULT 0,
    muted        BOOLEAN NOT NULL DEFAULT false,
    pinned       BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (conv_id, user_id)
);
CREATE INDEX conv_members_user ON conv_members (user_id);
CREATE TABLE msg_files (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conv_id    UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    owner_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    mime       TEXT NOT NULL,
    data       BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE messages (
    id         BIGSERIAL PRIMARY KEY,
    conv_id    UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    kind       TEXT NOT NULL DEFAULT 'text',   -- 'text' | 'system'
    text       TEXT NOT NULL DEFAULT '',
    reply_to   BIGINT,
    file_id    UUID REFERENCES msg_files(id) ON DELETE SET NULL,
    forwarded  TEXT,                           -- от кого переслано (ник)
    client_id  TEXT,                           -- для повторной отправки без дублей
    edited_at  TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX messages_conv ON messages (conv_id, id DESC);
CREATE UNIQUE INDEX messages_client ON messages (sender_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX messages_text ON messages USING gin (to_tsvector('simple', text));
CREATE TABLE msg_reactions (
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji      TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id)
);
CREATE TABLE conv_pins (
    conv_id    UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    message_id BIGINT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    pinned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (conv_id, message_id)
);
-- кто может писать мне в личку: all | friends | nobody; чёрный список
CREATE TABLE msg_privacy (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    dm_from TEXT NOT NULL DEFAULT 'all'
);
CREATE TABLE user_blocks (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, blocked_id)
);
