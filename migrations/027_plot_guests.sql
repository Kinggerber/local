-- Гости на участке: кто может приходить. parts = NULL — участок ещё не строили (стартовый набор).
ALTER TABLE plots ALTER COLUMN parts DROP NOT NULL, ALTER COLUMN parts DROP DEFAULT;
ALTER TABLE plots ADD COLUMN visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('me', 'family', 'friends'));
