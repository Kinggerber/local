-- Прокачка: опыт, уровни (считаются из опыта), серии, достижения. Только статус, без преимуществ в батле.
ALTER TABLE users
    ADD COLUMN xp              INT  NOT NULL DEFAULT 0,
    ADD COLUMN win_streak      INT  NOT NULL DEFAULT 0,
    ADD COLUMN best_win_streak INT  NOT NULL DEFAULT 0,
    ADD COLUMN day_streak      INT  NOT NULL DEFAULT 0,
    ADD COLUMN last_played     DATE,
    ADD COLUMN games_total     INT  NOT NULL DEFAULT 0,
    ADD COLUMN battles_total   INT  NOT NULL DEFAULT 0;

CREATE TABLE user_achievements (
    user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code      TEXT NOT NULL,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, code)
);

-- История начислений опыта (для ленты и разбора спорных случаев)
CREATE TABLE xp_events (
    id         BIGSERIAL PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount     INT  NOT NULL,
    reason     TEXT NOT NULL,
    battle_id  UUID REFERENCES battles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX xp_events_user_idx ON xp_events (user_id, created_at DESC);
