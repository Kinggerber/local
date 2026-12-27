-- Каналы: один пишет — многие читают; под каждым постом — обсуждение в духе Threads (ветки ответов, лайки).
CREATE TABLE channels (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    handle      TEXT NOT NULL UNIQUE,           -- адрес канала: @handle (строчные латинские, цифры, _)
    title       TEXT NOT NULL,
    about       TEXT NOT NULL DEFAULT '',
    emoji       TEXT NOT NULL DEFAULT '📢',
    owner_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    public      BOOLEAN NOT NULL DEFAULT true,  -- открытый: виден в поиске; закрытый — вход по ссылке-приглашению
    comments_on BOOLEAN NOT NULL DEFAULT true,
    invite_code TEXT NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE channel_members (
    channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       TEXT NOT NULL DEFAULT 'subscriber',   -- owner | admin | subscriber
    muted      BOOLEAN NOT NULL DEFAULT false,
    last_read  BIGINT NOT NULL DEFAULT 0,
    joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX channel_members_user ON channel_members (user_id);
CREATE TABLE channel_bans (                         -- кому админы запретили комментировать
    channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (channel_id, user_id)
);
CREATE TABLE channel_files (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    mime       TEXT NOT NULL,
    data       BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE channel_posts (
    id         BIGSERIAL PRIMARY KEY,
    channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    author_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    text       TEXT NOT NULL DEFAULT '',
    file_id    UUID REFERENCES channel_files(id) ON DELETE SET NULL,
    pinned     BOOLEAN NOT NULL DEFAULT false,
    edited_at  TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX channel_posts_ch ON channel_posts (channel_id, id DESC);
CREATE TABLE channel_views (                        -- просмотры: один человек — один просмотр
    post_id BIGINT NOT NULL REFERENCES channel_posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, user_id)
);
CREATE TABLE channel_reactions (
    post_id BIGINT NOT NULL REFERENCES channel_posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji   TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id)
);
CREATE TABLE channel_comments (
    id         BIGSERIAL PRIMARY KEY,
    post_id    BIGINT NOT NULL REFERENCES channel_posts(id) ON DELETE CASCADE,
    root_id    BIGINT REFERENCES channel_comments(id) ON DELETE CASCADE,  -- ветка (комментарий верхнего уровня)
    reply_to   BIGINT REFERENCES channel_comments(id) ON DELETE SET NULL, -- кому именно ответ внутри ветки
    author_id  UUID REFERENCES users(id) ON DELETE SET NULL,  -- при удалении аккаунта текст стирается (ветки остаются)
    text       TEXT NOT NULL,
    edited_at  TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX channel_comments_post ON channel_comments (post_id, id);
CREATE TABLE channel_comment_likes (
    comment_id BIGINT NOT NULL REFERENCES channel_comments(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (comment_id, user_id)
);
