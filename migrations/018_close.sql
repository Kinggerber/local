-- «Мои близкие»: люди, которых человек вносит сам (видит только он), их даты и праздники; открытки внутри платформы.
CREATE TABLE close_people (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    relation   TEXT NOT NULL DEFAULT 'other',
    bday       JSONB,                         -- { day, month, year|null }
    dates      JSONB NOT NULL DEFAULT '[]',   -- [{ label, day, month, year|null }]
    holidays   TEXT[] NOT NULL DEFAULT '{}',
    notes      TEXT,
    handle     TEXT,                          -- если человек есть на платформе: открытка придёт ему сюда
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX close_people_owner_idx ON close_people (owner_id);
CREATE TABLE cards (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    to_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    occasion   TEXT NOT NULL,
    template   TEXT NOT NULL,
    text       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at    TIMESTAMPTZ
);
CREATE INDEX cards_to_idx ON cards (to_id, created_at DESC);
