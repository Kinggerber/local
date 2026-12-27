-- Оценка «стоит ли смотреть»: статистика с исходной площадки (YouTube Data API, oEmbed) и наши дизлайки.
ALTER TABLE videos
    ADD COLUMN ext_views    BIGINT,       -- просмотры на исходной площадке
    ADD COLUMN ext_likes    BIGINT,       -- лайки там же (YouTube может скрывать — тогда NULL)
    ADD COLUMN ext_comments BIGINT,
    ADD COLUMN duration_sec INTEGER,      -- длительность: для доли досмотра
    ADD COLUMN published_at TIMESTAMPTZ,  -- когда опубликовано на площадке
    ADD COLUMN stats_at     TIMESTAMPTZ;  -- когда статистику обновляли (раз в 12 часов)

CREATE TABLE video_dislikes (
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (video_id, user_id)
);
