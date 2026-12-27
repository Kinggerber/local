-- Батлы в 3D: третий вид задач (модель строит сцену из фигур) и свой раздел рейтинга.
ALTER TABLE challenges DROP CONSTRAINT IF EXISTS challenges_kind_check;
ALTER TABLE challenges ADD CONSTRAINT challenges_kind_check CHECK (kind IN ('tests', 'free', 'scene'));
INSERT INTO sections (slug, title, description) VALUES
  ('scene_3d', '3D-сцена', 'Сцена по теме из 3D-фигур, оценка ИИ-судьи и зрителей')
ON CONFLICT (slug) DO NOTHING;
