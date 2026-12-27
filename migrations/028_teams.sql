-- «Команда»: рабочие команды (закрытые, вход по приглашению или коду), участники с ролями, приглашения, рабочий статус.
CREATE TABLE teams (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT NOT NULL,
    emoji      TEXT NOT NULL DEFAULT '💼',
    owner_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    join_code  TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE team_members (
    team_id   UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role      TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_members_user_idx ON team_members (user_id);
CREATE TABLE team_invites (
    team_id    UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, user_id)
);
-- рабочий статус человека (один на все команды): что делает, подпись, до какого времени, часовой пояс (для местного времени)
CREATE TABLE work_status (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    status     TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'focus', 'meeting', 'break', 'dnd', 'away')),
    text       TEXT,
    until      TIMESTAMPTZ,
    tz         TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
