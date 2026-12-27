-- 3D: внешний вид аватара (виден всем, как обычный аватар) и обстановка комнат интересов.
CREATE TABLE avatars3d (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    config     JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Комната: свои предметы; visibility — кто может зайти в гости (me | friends)
CREATE TABLE rooms3d (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    topic      TEXT NOT NULL,
    items      JSONB NOT NULL DEFAULT '[]',
    visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('me', 'friends')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, topic)
);
