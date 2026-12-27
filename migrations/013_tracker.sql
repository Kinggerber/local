-- Бег, авто, события. Маршруты пробежек не храним — только итоги (дистанция, время, дата).
CREATE TABLE shoes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    limit_km   INT NOT NULL DEFAULT 700,
    retired    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE runs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date         DATE NOT NULL,
    distance_km  NUMERIC(6,2) NOT NULL,
    duration_sec INT NOT NULL,
    shoe_id      UUID REFERENCES shoes(id) ON DELETE SET NULL,
    note         TEXT,
    source       TEXT NOT NULL DEFAULT 'manual',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX runs_user_date_idx ON runs (user_id, date DESC);
CREATE TABLE steps (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day     DATE NOT NULL,
    steps   INT NOT NULL CHECK (steps BETWEEN 0 AND 200000),
    PRIMARY KEY (user_id, day)
);
CREATE TABLE run_goals (
    user_id   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    weekly_km NUMERIC(5,1)
);

CREATE TABLE cars (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    fuel       TEXT NOT NULL,
    year       INT,
    odometer   INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE car_fills (
    id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    car_id   UUID NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    date     DATE NOT NULL,
    odometer INT NOT NULL,
    amount   NUMERIC(8,2) NOT NULL,     -- литры или кВт·ч
    cost     NUMERIC(12,2) NOT NULL DEFAULT 0,
    full_tank BOOLEAN NOT NULL DEFAULT TRUE,
    station  TEXT
);
CREATE INDEX car_fills_car_idx ON car_fills (car_id, odometer);
CREATE TABLE car_services (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    car_id       UUID NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    every_km     INT,
    every_months INT,
    last_km      INT,
    last_date    DATE
);

CREATE TABLE events (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    club_id     UUID REFERENCES clubs(id) ON DELETE CASCADE,   -- если задан — видят только участники клуба
    title       TEXT NOT NULL,
    topic       TEXT NOT NULL,
    starts_at   TIMESTAMPTZ NOT NULL,
    place       TEXT,
    city        TEXT,
    description TEXT,
    link        TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX events_starts_idx ON events (starts_at);
CREATE TABLE event_rsvps (
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, user_id)
);
