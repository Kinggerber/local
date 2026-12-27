-- Свободная тема: задачи без автотестов, результат — HTML-страница, оценивают ИИ-судья и зрители.
-- Отдельный раздел: свой рейтинг и лиги, не смешиваются с задачами на тесты.
INSERT INTO sections (slug, title, description) VALUES
  ('free_web', 'Свободная тема', 'Страница по теме, оценка ИИ-судьи и зрителей')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE challenges ADD COLUMN kind TEXT NOT NULL DEFAULT 'tests' CHECK (kind IN ('tests', 'free'));
-- своя тема игрока: отдельная строка задачи с created_by, без slug и вне общего каталога
CREATE INDEX challenges_created_by_idx ON challenges (created_by) WHERE created_by IS NOT NULL;
