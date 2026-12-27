-- Карьера: профиль для работодателей, вакансии с порогом рейтинга, отклики.
CREATE TABLE career_profiles (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    open       BOOLEAN NOT NULL DEFAULT FALSE,   -- «открыт к предложениям»: виден в поиске кандидатов
    headline   TEXT,
    skills     TEXT[] NOT NULL DEFAULT '{}',
    city       TEXT,
    remote     BOOLEAN NOT NULL DEFAULT TRUE,
    contact    TEXT,                             -- видят только работодатели, которым человек откликнулся
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE jobs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company     TEXT NOT NULL,
    title       TEXT NOT NULL,
    description TEXT NOT NULL,
    skills      TEXT[] NOT NULL DEFAULT '{}',
    section     TEXT,
    min_rating  INT,
    format      TEXT NOT NULL DEFAULT 'remote',
    city        TEXT,
    salary      TEXT,
    contact     TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'hidden')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days'
);
CREATE INDEX jobs_open_idx ON jobs (status, created_at DESC);
CREATE TABLE job_applications (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id     UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message    TEXT NOT NULL,
    status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'viewed', 'invited', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (job_id, user_id)
);
