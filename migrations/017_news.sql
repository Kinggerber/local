-- Новости: ленты RSS/Atom, свежие заметки из них, подписки на свои источники, прочитанное.
CREATE TABLE news_feeds (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url          TEXT UNIQUE NOT NULL,
    title        TEXT NOT NULL,
    category     TEXT NOT NULL DEFAULT 'other',
    builtin      BOOLEAN NOT NULL DEFAULT FALSE,   -- лента по умолчанию (для всех)
    fetched_at   TIMESTAMPTZ,
    error        TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE news_items (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    feed_id      UUID NOT NULL REFERENCES news_feeds(id) ON DELETE CASCADE,
    guid         TEXT NOT NULL,
    title        TEXT NOT NULL,
    link         TEXT NOT NULL,
    summary      TEXT,
    image        TEXT,
    topics       TEXT[] NOT NULL DEFAULT '{}',
    published_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (feed_id, guid)
);
CREATE INDEX news_items_time_idx ON news_items (coalesce(published_at, created_at) DESC);
-- свои источники пользователя и скрытые ленты по умолчанию
CREATE TABLE news_subs (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feed_id UUID NOT NULL REFERENCES news_feeds(id) ON DELETE CASCADE,
    hidden  BOOLEAN NOT NULL DEFAULT FALSE,           -- TRUE: «не показывать этот источник»
    PRIMARY KEY (user_id, feed_id)
);
CREATE TABLE news_reads (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES news_items(id) ON DELETE CASCADE,
    at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id)
);
