-- Интересы: что пользователь сам отметил, что смотрел, какие разделы интересов у него сейчас есть.
-- Сигналы из профиля и клубов не копируются сюда: они считаются на лету из profiles и club_members.
CREATE TABLE interest_prefs (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic      TEXT NOT NULL,
    value      SMALLINT NOT NULL CHECK (value IN (1, -1)),   -- 1 интересно, -1 скрыть
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, topic)
);

-- Поведение: открыл раздел, сыграл батл по теме и т. п. Один сигнал вида в день на тему.
CREATE TABLE interest_signals (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic      TEXT NOT NULL,
    source     TEXT NOT NULL,
    day        DATE NOT NULL DEFAULT current_date,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, topic, source, day)
);

CREATE TABLE interest_sections (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic   TEXT NOT NULL,
    status  TEXT NOT NULL CHECK (status IN ('active', 'archived')),
    pinned  BOOLEAN NOT NULL DEFAULT FALSE,
    since   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, topic)
);

CREATE TABLE interest_state (
    user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    refreshed_at TIMESTAMPTZ NOT NULL
);
