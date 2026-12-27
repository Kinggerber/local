-- «Персонаж = я»: профиль жизни (согласия, работа, график, зарплата, дом), события (покупки, рассрочки, еда) и пары.
-- Всё — по желанию и с отдельным согласием на каждый вид данных; удаляется кнопкой «Стереть всё» или вместе с аккаунтом.
CREATE TABLE life_profiles (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data       JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE life_events (
    id         SERIAL PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    data       JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX life_events_user ON life_events (user_id, id);
-- пара: a предложил, b подтвердил (status = 'accepted'); дом пары — дом того, кто предложил
CREATE TABLE life_partners (
    a          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    b          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status     TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (a, b)
);
CREATE INDEX life_partners_b ON life_partners (b);
