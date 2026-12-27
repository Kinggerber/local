-- Творческие батлы (текст) и галерея работ, которые авторы опубликовали сами.
ALTER TABLE challenges DROP CONSTRAINT IF EXISTS challenges_kind_check;
ALTER TABLE challenges ADD CONSTRAINT challenges_kind_check CHECK (kind IN ('tests', 'free', 'scene', 'text'));
INSERT INTO sections (slug, title, description) VALUES
  ('creative_text', 'Творчество', 'Стихи, песни, рассказы и слоганы: оценка ИИ-судьи и зрителей')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE gallery (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    battle_id    UUID REFERENCES battles(id) ON DELETE SET NULL,
    challenge_id UUID REFERENCES challenges(id) ON DELETE SET NULL,
    kind         TEXT NOT NULL CHECK (kind IN ('text', 'scene')),
    title        TEXT NOT NULL,
    body         TEXT NOT NULL,            -- текст работы или JSON 3D-сцены
    prompt       TEXT,                     -- промпт: только если автор согласился показать
    judge        NUMERIC(5,2),
    hidden       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, battle_id)
);
CREATE INDEX gallery_created_idx ON gallery (created_at DESC);
CREATE TABLE gallery_likes (
    item_id UUID NOT NULL REFERENCES gallery(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, user_id)
);
