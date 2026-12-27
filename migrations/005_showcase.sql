-- Витрина лучших ответов и форки промптов

-- Кандидат в витрину: ответ, прошедший все тесты. Публикуется только после согласия автора
-- и проверки надёжности (повторные запуски той же цепочки промптов на той же модели).
CREATE TABLE showcase_candidates (
    response_id  UUID PRIMARY KEY REFERENCES responses(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prompt_id    UUID NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,  -- последний промпт цепочки
    battle_id    UUID REFERENCES battles(id) ON DELETE SET NULL,          -- NULL = тренировка
    challenge_id UUID NOT NULL REFERENCES challenges(id),
    model_id     INT  NOT NULL REFERENCES ai_models(id),
    score        NUMERIC(6,2) NOT NULL,                                     -- балл промпта без голосов зрителей
    status       TEXT NOT NULL DEFAULT 'offered'
                 CHECK (status IN ('offered', 'checking', 'published', 'unreliable', 'error', 'withdrawn', 'hidden')),
    reliability  NUMERIC(4,3),
    reruns_passed INT,
    reruns_total  INT,
    consented_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX showcase_candidates_user_idx ON showcase_candidates (user_id, created_at DESC);

ALTER TABLE featured_entries
    ADD COLUMN user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
    ADD COLUMN challenge_id UUID REFERENCES challenges(id),
    ADD COLUMN model_id     INT REFERENCES ai_models(id),
    ADD CONSTRAINT featured_entries_response_key UNIQUE (response_id);

-- Вклад: сколько раз доработка чужого промпта из витрины дала более высокий балл
ALTER TABLE users ADD COLUMN fork_points INT NOT NULL DEFAULT 0;

CREATE INDEX prompts_forked_from_idx ON prompts (forked_from);

-- Результат доработки (форка) записи из витрины: из них строится дерево улучшений
CREATE TABLE fork_results (
    fork_prompt_id     UUID PRIMARY KEY REFERENCES prompts(id) ON DELETE CASCADE, -- первый промпт доработки
    original_prompt_id UUID NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,    -- что дорабатывали
    user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    response_id        UUID REFERENCES responses(id) ON DELETE SET NULL,          -- лучший ответ доработки
    score              NUMERIC(6,2) NOT NULL,
    original_score     NUMERIC(6,2) NOT NULL,
    improved           BOOLEAN NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX fork_results_original_idx ON fork_results (original_prompt_id);
