-- Задачи синхронизируются из папки challenges/ по slug.
-- test_spec: { "fnName": "...", "tests": [...открытые], "hidden": [...скрытые] }
ALTER TABLE challenges
    ADD COLUMN slug       TEXT UNIQUE,
    ADD COLUMN difficulty SMALLINT NOT NULL DEFAULT 1 CHECK (difficulty BETWEEN 1 AND 3),
    ADD COLUMN active     BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE challenges SET slug = 'slugify' WHERE title = 'slugify(str)' AND created_by IS NULL;

-- в test_runs раздельно храним скрытые тесты: по ним виден разрыв между «под примеры» и «по условию»
ALTER TABLE test_runs
    ADD COLUMN hidden_passed INT,
    ADD COLUMN hidden_total  INT;
