-- Фото для аватара: маленький снимок лица (384×384, без метаданных). Хранится, только если человек сам включил
-- «фото профиля» и/или «лицо на 3D-аватаре» и подтвердил, что на фото он сам. Удаляется кнопкой и вместе с аккаунтом.
CREATE TABLE avatar_photos (
    user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    mime       TEXT NOT NULL,
    data       BYTEA NOT NULL,
    portrait   BOOLEAN NOT NULL DEFAULT TRUE,  -- вместо эмодзи и 3D-портрета в чате и списках
    face3d     BOOLEAN NOT NULL DEFAULT TRUE,  -- лицо с фото на 3D-аватаре
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
