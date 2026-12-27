-- Сообщество: профиль, друзья, клубы.
-- Все личные поля необязательны, у каждого своя видимость: everyone / friends / me (персональные данные — только с согласия).

CREATE TABLE profiles (
    user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    avatar_emoji TEXT NOT NULL DEFAULT '🙂',
    avatar_color TEXT NOT NULL DEFAULT 'blue',     -- одна из заданных палитр
    emoji_status TEXT,                              -- значок у имени, только Plus и Pro
    bio          TEXT,
    status       TEXT,                              -- «ищу работу», «студент 3 курса» и т. п.
    work         TEXT,                              -- место работы и должность
    education    TEXT,                              -- учебное заведение
    profession   TEXT,
    city         TEXT,
    interests    TEXT[] NOT NULL DEFAULT '{}',
    visibility   JSONB NOT NULL DEFAULT '{}',       -- поле -> everyone | friends | me
    consent_at   TIMESTAMPTZ,                       -- согласие на обработку указанных данных
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Дружба: заявка от requester к addressee; accepted = дружба в обе стороны
CREATE TABLE friendships (
    requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
);
CREATE INDEX friendships_addressee_idx ON friendships (addressee_id);

CREATE TABLE clubs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        TEXT UNIQUE NOT NULL,
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('university', 'profession', 'interest')),
    description TEXT,
    emoji       TEXT NOT NULL DEFAULT '🏛️',
    owner_id    UUID REFERENCES users(id) ON DELETE SET NULL,   -- NULL = системный клуб
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX clubs_name_kind_idx ON clubs (kind, lower(name));

CREATE TABLE club_members (
    club_id   UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role      TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (club_id, user_id)
);
CREATE INDEX club_members_user_idx ON club_members (user_id);

-- Стартовые клубы по профессиям и интересам; клубы вузов создают сами участники
INSERT INTO clubs (slug, name, kind, emoji, description) VALUES
  ('developers', 'Разработчики', 'profession', '💻', 'Кто пишет код и хочет, чтобы ИИ писал его лучше'),
  ('designers', 'Дизайнеры', 'profession', '🎨', 'Интерфейсы, лендинги и всё, что красиво'),
  ('marketers', 'Маркетологи', 'profession', '📈', 'Тексты, кампании, конверсия'),
  ('analysts', 'Аналитики', 'profession', '📊', 'Данные, SQL и отчёты'),
  ('students', 'Студенты', 'interest', '🎓', 'Учимся промптить, пока учимся'),
  ('creators', 'Творцы', 'interest', '✍️', 'Тексты, песни, истории'),
  ('gamers', 'Геймеры', 'interest', '🎮', 'Игры, турниры и азарт');
