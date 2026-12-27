-- Провайдеры: OpenAI-совместимые API и Google Gemini
INSERT INTO ai_providers (slug, name) VALUES ('openai', 'OpenAI-совместимый'), ('google', 'Google')
ON CONFLICT (slug) DO NOTHING;

-- Задача промпта: у тренировок нет батла, а знать задачу нужно для архива, статистики и кластеров
ALTER TABLE prompts ADD COLUMN challenge_id UUID REFERENCES challenges(id);
UPDATE prompts p SET challenge_id = b.challenge_id FROM battles b WHERE b.id = p.battle_id AND p.challenge_id IS NULL;
UPDATE prompts p SET challenge_id = sc.challenge_id FROM showcase_candidates sc WHERE sc.prompt_id = p.id AND p.challenge_id IS NULL;
