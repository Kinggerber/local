-- Общие данные встроенных инструментов Local (например, биржа «Мена»): документы по коллекциям.
-- Кто и что может писать, проверяет tooldb.js на сервере; seq растёт при каждой записи — по нему клиенты забирают изменения.
CREATE SEQUENCE tool_docs_seq;
CREATE TABLE tool_docs (
  tool TEXT NOT NULL,
  coll TEXT NOT NULL,
  id TEXT NOT NULL,
  data JSONB NOT NULL,
  author UUID REFERENCES users(id) ON DELETE SET NULL,
  seq BIGINT NOT NULL DEFAULT nextval('tool_docs_seq'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tool, coll, id)
);
CREATE INDEX tool_docs_seq_idx ON tool_docs (tool, seq);
