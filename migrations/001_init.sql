-- =====================================================================
-- Prompt Battle Platform: PostgreSQL schema (MVP, vibe coding first)
-- Requires: PostgreSQL 15+, extension pgvector
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- Справочники
-- ---------------------------------------------------------------------

-- Разделы платформы (vibe_coding, writing, data_analysis ...)
CREATE TABLE sections (
    id          SERIAL PRIMARY KEY,
    slug        TEXT UNIQUE NOT NULL,
    title       TEXT NOT NULL,
    description TEXT
);

-- Провайдеры ИИ (anthropic, openai, google, meta ...)
CREATE TABLE ai_providers (
    id      SERIAL PRIMARY KEY,
    slug    TEXT UNIQUE NOT NULL,
    name    TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE
);

-- Конкретные модели провайдеров
CREATE TABLE ai_models (
    id          SERIAL PRIMARY KEY,
    provider_id INT NOT NULL REFERENCES ai_providers(id),
    model_key   TEXT NOT NULL,          -- строка модели для API
    display_name TEXT NOT NULL,
    enabled     BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE (provider_id, model_key)
);

-- Лиги по опыту: Новичок, Любитель, Про, Мастер
CREATE TABLE leagues (
    id         SERIAL PRIMARY KEY,
    slug       TEXT UNIQUE NOT NULL,
    title      TEXT NOT NULL,
    min_rating INT NOT NULL,
    max_rating INT                      -- NULL = без верхней границы
);

-- ---------------------------------------------------------------------
-- Пользователи
-- ---------------------------------------------------------------------

CREATE TYPE subscription_tier AS ENUM ('free', 'plus', 'pro');

CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    handle        TEXT UNIQUE NOT NULL,
    email         TEXT UNIQUE NOT NULL,
    tier          subscription_tier NOT NULL DEFAULT 'free',
    battles_played INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- API-ключи пользователя к провайдерам (BYOK). Хранить ТОЛЬКО в зашифрованном виде.
CREATE TABLE user_provider_keys (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider_id   INT  NOT NULL REFERENCES ai_providers(id),
    encrypted_key BYTEA NOT NULL,       -- шифрование на уровне приложения / KMS
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, provider_id)
);

-- Рейтинг игрока отдельно по каждому разделу (Elo/Glicko)
CREATE TABLE user_ratings (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    section_id INT  NOT NULL REFERENCES sections(id),
    rating     NUMERIC(8,2) NOT NULL DEFAULT 1200,
    deviation  NUMERIC(8,2) NOT NULL DEFAULT 350,   -- для Glicko
    league_id  INT REFERENCES leagues(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, section_id)
);

-- Рейтинг моделей (то, что ценно для провайдеров)
CREATE TABLE model_ratings (
    model_id   INT NOT NULL REFERENCES ai_models(id),
    section_id INT NOT NULL REFERENCES sections(id),
    rating     NUMERIC(8,2) NOT NULL DEFAULT 1200,
    games      INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (model_id, section_id)
);

-- ---------------------------------------------------------------------
-- Кластеры тем (автоматическая группировка похожих промптов)
-- ---------------------------------------------------------------------

CREATE TABLE clusters (
    id          SERIAL PRIMARY KEY,
    section_id  INT NOT NULL REFERENCES sections(id),
    label       TEXT,                    -- авто-название: "React-компонент", "SQL-баг"
    centroid    vector(1536),            -- размерность зависит от модели embeddings
    prompt_count INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX clusters_centroid_idx
    ON clusters USING hnsw (centroid vector_cosine_ops);

-- ---------------------------------------------------------------------
-- Задачи и батлы
-- ---------------------------------------------------------------------

-- Задача батла: условие + автотесты (для vibe coding)
CREATE TABLE challenges (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id  INT NOT NULL REFERENCES sections(id),
    cluster_id  INT REFERENCES clusters(id),
    title       TEXT NOT NULL,
    statement   TEXT NOT NULL,
    test_spec   JSONB,                   -- тесты/критерии автопроверки
    created_by  UUID REFERENCES users(id),   -- NULL = системная задача
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TYPE battle_status AS ENUM ('waiting', 'live', 'judging', 'finished', 'cancelled');

CREATE TABLE battles (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id    INT  NOT NULL REFERENCES sections(id),
    challenge_id  UUID NOT NULL REFERENCES challenges(id),
    league_id     INT  REFERENCES leagues(id),
    status        battle_status NOT NULL DEFAULT 'waiting',
    time_limit_sec INT NOT NULL DEFAULT 600,
    is_private    BOOLEAN NOT NULL DEFAULT FALSE,   -- приватные комнаты (платная фича)
    allow_spectators BOOLEAN NOT NULL DEFAULT TRUE,
    started_at    TIMESTAMPTZ,
    finished_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX battles_status_idx ON battles (status, section_id, league_id);

CREATE TABLE battle_participants (
    battle_id   UUID NOT NULL REFERENCES battles(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id),
    model_id    INT  NOT NULL REFERENCES ai_models(id),
    final_score NUMERIC(6,2),
    placement   INT,
    rating_delta NUMERIC(6,2),
    PRIMARY KEY (battle_id, user_id)
);

-- ---------------------------------------------------------------------
-- Дерево промптов и ответов (ветки как в Threads)
-- ---------------------------------------------------------------------

CREATE TABLE prompts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    battle_id   UUID REFERENCES battles(id) ON DELETE SET NULL,
    author_id   UUID NOT NULL REFERENCES users(id),
    parent_id   UUID REFERENCES prompts(id),   -- предыдущий промпт в цепочке
    root_id     UUID REFERENCES prompts(id),   -- корень ветки (для быстрой выборки дерева)
    forked_from UUID REFERENCES prompts(id),   -- чей промпт доработали (fork)
    cluster_id  INT  REFERENCES clusters(id),
    body        TEXT NOT NULL,
    embedding   vector(1536),
    visibility  TEXT NOT NULL DEFAULT 'private'
                CHECK (visibility IN ('private', 'battle', 'public')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX prompts_root_idx    ON prompts (root_id);
CREATE INDEX prompts_parent_idx  ON prompts (parent_id);
CREATE INDEX prompts_cluster_idx ON prompts (cluster_id);
CREATE INDEX prompts_embedding_idx
    ON prompts USING hnsw (embedding vector_cosine_ops);

CREATE TABLE responses (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt_id    UUID NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    model_id     INT  NOT NULL REFERENCES ai_models(id),
    body         TEXT NOT NULL,
    tokens_in    INT,
    tokens_out   INT,
    latency_ms   INT,                    -- время до первого токена
    total_ms     INT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX responses_prompt_idx ON responses (prompt_id);

-- ---------------------------------------------------------------------
-- Оценка: автотесты, ИИ-судья, зрители
-- ---------------------------------------------------------------------

-- Результат автопроверки (запуск кода и тестов в песочнице)
CREATE TABLE test_runs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    response_id  UUID NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
    passed       INT NOT NULL DEFAULT 0,
    failed       INT NOT NULL DEFAULT 0,
    lint_errors  INT NOT NULL DEFAULT 0,
    runtime_ms   INT,
    log          TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Баллы по критериям: итог = взвешенная сумма
CREATE TYPE score_source AS ENUM ('autotest', 'ai_judge', 'spectators');

CREATE TABLE scores (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    response_id  UUID NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
    source       score_source NOT NULL,
    criterion    TEXT NOT NULL,          -- correctness, efficiency, prompt_clarity, ...
    value        NUMERIC(6,2) NOT NULL,
    weight       NUMERIC(4,2) NOT NULL DEFAULT 1,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX scores_response_idx ON scores (response_id);

-- Голоса зрителей (один голос на зрителя за батл)
CREATE TABLE votes (
    battle_id    UUID NOT NULL REFERENCES battles(id) ON DELETE CASCADE,
    voter_id     UUID NOT NULL REFERENCES users(id),
    response_id  UUID NOT NULL REFERENCES responses(id),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (battle_id, voter_id)    -- защита от накрутки: 1 голос на батл
);

-- ---------------------------------------------------------------------
-- Витрина лучших ответов
-- ---------------------------------------------------------------------

CREATE TABLE featured_entries (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prompt_id     UUID NOT NULL REFERENCES prompts(id),
    response_id   UUID NOT NULL REFERENCES responses(id),
    section_id    INT  NOT NULL REFERENCES sections(id),
    cluster_id    INT  REFERENCES clusters(id),
    total_score   NUMERIC(6,2) NOT NULL,
    reliability   NUMERIC(4,3),          -- доля успешных повторных запусков
    author_consent BOOLEAN NOT NULL DEFAULT FALSE,  -- публикуем только с согласия автора
    featured_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (author_consent)
);

CREATE INDEX featured_section_idx ON featured_entries (section_id, total_score DESC);

-- ---------------------------------------------------------------------
-- Нагрузка и трафик (для дашборда загруженности)
-- ---------------------------------------------------------------------

-- Срез по комнате раз в N секунд
CREATE TABLE room_metrics (
    id            BIGSERIAL PRIMARY KEY,
    battle_id     UUID NOT NULL REFERENCES battles(id) ON DELETE CASCADE,
    ts            TIMESTAMPTZ NOT NULL DEFAULT now(),
    players       INT NOT NULL,
    spectators    INT NOT NULL,
    msgs_per_sec  NUMERIC(10,2) NOT NULL,
    bytes_per_sec NUMERIC(14,2) NOT NULL,
    tokens_per_sec NUMERIC(10,2)
);

CREATE INDEX room_metrics_ts_idx ON room_metrics (battle_id, ts DESC);

-- Срез по узлам (для автоскейлинга)
CREATE TABLE node_metrics (
    id            BIGSERIAL PRIMARY KEY,
    node_id       TEXT NOT NULL,
    ts            TIMESTAMPTZ NOT NULL DEFAULT now(),
    connections   INT NOT NULL,
    cpu_pct       NUMERIC(5,2),
    mem_pct       NUMERIC(5,2),
    msgs_per_sec  NUMERIC(12,2)
);

CREATE INDEX node_metrics_ts_idx ON node_metrics (node_id, ts DESC);

-- Общая загрузка платформы по минутам (агрегат для дашборда)
CREATE VIEW platform_load_per_minute AS
SELECT date_trunc('minute', ts)      AS minute,
       SUM(players + spectators)     AS total_connections,
       SUM(msgs_per_sec)             AS msgs_per_sec,
       SUM(bytes_per_sec)            AS bytes_per_sec
FROM room_metrics
GROUP BY 1;

-- ---------------------------------------------------------------------
-- Пример: все ветки (дерево) промпта с ответами
-- ---------------------------------------------------------------------
-- WITH RECURSIVE tree AS (
--     SELECT id, parent_id, body, 0 AS depth FROM prompts WHERE id = :root_id
--     UNION ALL
--     SELECT p.id, p.parent_id, p.body, t.depth + 1
--     FROM prompts p JOIN tree t ON p.parent_id = t.id
-- )
-- SELECT * FROM tree ORDER BY depth;
