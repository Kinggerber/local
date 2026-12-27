// Применяет migrations/*.sql по порядку, каждую один раз и в транзакции.
// Запуск: DATABASE_URL=postgres://... node db/migrate.js
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('./pool');

async function migrate({ log = console.log } = {}) {
  const c = await pool.connect();
  try {
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const dir = path.join(__dirname, '..', 'migrations');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await c.query('COMMIT');
        log(`migration applied: ${f}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw new Error(`${f}: ${e.message}`);
      }
    }
  } finally {
    c.release();
  }
}

module.exports = { migrate };
if (require.main === module) migrate().then(() => pool.end()).catch((e) => { console.error(e.message); process.exit(1); });
