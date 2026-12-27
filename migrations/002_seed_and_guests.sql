-- Гостевые игроки: email появится после входа (шаг 2: авторизация)
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

-- Имя функции для автотестов vibe coding хранится рядом с тестами
-- test_spec: { "fnName": "...", "tests": [{ "args": [...], "expected": ... }] }

INSERT INTO sections (slug, title, description) VALUES
  ('vibe_coding', 'Vibe coding', 'Код по промпту, проверка автотестами');

INSERT INTO ai_providers (slug, name) VALUES
  ('mock', 'Mock'),
  ('anthropic', 'Anthropic');

INSERT INTO ai_models (provider_id, model_key, display_name)
SELECT id, 'mock-coder', 'Mock Coder' FROM ai_providers WHERE slug = 'mock';
INSERT INTO ai_models (provider_id, model_key, display_name)
SELECT id, 'claude-opus-5-5', 'Claude' FROM ai_providers WHERE slug = 'anthropic';

INSERT INTO leagues (slug, title, min_rating, max_rating) VALUES
  ('novice',  'Новичок',  0,    1300),
  ('amateur', 'Любитель', 1300, 1500),
  ('pro',     'Про',      1500, 1700),
  ('master',  'Мастер',   1700, NULL);

INSERT INTO challenges (section_id, title, statement, test_spec)
SELECT id, 'slugify(str)',
  'Напишите на JavaScript функцию slugify(str), которая превращает строку в URL-slug: нижний регистр, всё кроме латинских букв и цифр заменяется дефисом, повторные дефисы схлопываются, дефисы по краям убираются.',
  '{"fnName": "slugify", "tests": [
     {"args": ["Hello World"], "expected": "hello-world"},
     {"args": ["  Hello   World  "], "expected": "hello-world"},
     {"args": ["Hello, World!"], "expected": "hello-world"},
     {"args": ["a--b"], "expected": "a-b"},
     {"args": ["Already-slug"], "expected": "already-slug"},
     {"args": ["Top 10 Tips (2026)"], "expected": "top-10-tips-2026"},
     {"args": [""], "expected": ""}
   ]}'::jsonb
FROM sections WHERE slug = 'vibe_coding';
