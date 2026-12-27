-- Видеолента: ссылки на видео (сами видео не храним — только встраиваемый плеер), реакции и обучение ленты.
CREATE TABLE videos (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider   TEXT NOT NULL CHECK (provider IN ('youtube', 'tiktok', 'instagram', 'vimeo')),
    ext_id     TEXT NOT NULL,
    kind       TEXT,
    url        TEXT NOT NULL,
    title      TEXT NOT NULL,
    channel    TEXT,
    thumb      TEXT,
    category   TEXT NOT NULL DEFAULT 'other',
    topics     TEXT[] NOT NULL DEFAULT '{}',
    source     TEXT NOT NULL DEFAULT 'user',          -- user | youtube (автоподбор по интересам)
    added_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    hidden     BOOLEAN NOT NULL DEFAULT FALSE,        -- скрыто модератором
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, ext_id)
);
CREATE INDEX videos_created_idx ON videos (created_at DESC);
CREATE INDEX videos_category_idx ON videos (category);

CREATE TABLE video_likes (
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);
CREATE TABLE video_reposts (
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);
CREATE TABLE video_comments (
    id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    text     TEXT NOT NULL,
    at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX video_comments_video_idx ON video_comments (video_id, at);
CREATE TABLE video_reports (
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason   TEXT,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);

-- Действия для обучения ленты: досмотр (секунды), пропуск, скрытие, лайк, репост, комментарий
CREATE TABLE video_events (
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    kind     TEXT NOT NULL,
    value    REAL NOT NULL DEFAULT 0,
    at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX video_events_user_idx ON video_events (user_id, at DESC);
-- сколько секунд человек смотрел видео всего и скрыл ли его
CREATE TABLE video_watch (
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    seconds  REAL NOT NULL DEFAULT 0,
    hidden   BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, video_id)
);
-- когда последний раз подбирали видео с YouTube по теме (раз в 6 часов)
CREATE TABLE video_autofill (
    topic TEXT PRIMARY KEY,
    at    TIMESTAMPTZ NOT NULL
);
