-- Живой город: жители, которых создали игроки (имя, облик, работа, дом). Видны всем в городе.
CREATE TABLE city_residents (
    id         SERIAL PRIMARY KEY,
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    gender     TEXT NOT NULL,
    body       TEXT NOT NULL,
    cfg        JSONB NOT NULL DEFAULT '{}'::jsonb,
    job        TEXT,
    home       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX city_residents_owner ON city_residents (owner_id);
