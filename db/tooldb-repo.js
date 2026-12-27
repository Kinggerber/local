// Общие данные встроенных инструментов (tool_docs). Правила записи — в tooldb.js.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

async function changes(tool, since, limit = 5000) {
  const r = await q('SELECT coll, id, data, seq FROM tool_docs WHERE tool = $1 AND seq > $2 ORDER BY seq LIMIT $3', [tool, since, limit]);
  return r.rows.map((x) => ({ coll: x.coll, id: x.id, data: x.data, seq: Number(x.seq) }));
}
// удалённый документ остаётся меткой { _del: true }, чтобы его убрали и у других открытых страниц
async function get(tool, coll, id) {
  const d = (await q('SELECT data FROM tool_docs WHERE tool = $1 AND coll = $2 AND id = $3', [tool, coll, id])).rows[0]?.data || null;
  return d && !d._del ? d : null;
}
async function del(tool, coll, id, author) {
  await put(tool, coll, id, { _del: true }, author);
}
// все живые документы нескольких коллекций: { coll: [data, …] }
async function all(tool, colls) {
  const r = await q("SELECT coll, data FROM tool_docs WHERE tool = $1 AND coll = ANY($2::text[]) AND NOT (data ? '_del')", [tool, colls]);
  const out = Object.fromEntries(colls.map((c) => [c, []]));
  for (const x of r.rows) out[x.coll].push(x.data);
  return out;
}
async function lastPrice(tool, sym) {
  const r = await q("SELECT (data->>'price')::numeric AS p FROM tool_docs WHERE tool = $1 AND coll = 'trades' AND data->>'sym' = $2 ORDER BY (data->>'ts')::numeric DESC LIMIT 1", [tool, sym]);
  return r.rows[0] ? Number(r.rows[0].p) : null;
}
async function put(tool, coll, id, data, author) {
  await q(`INSERT INTO tool_docs (tool, coll, id, data, author) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (tool, coll, id) DO UPDATE SET data = EXCLUDED.data, seq = nextval('tool_docs_seq'), updated_at = now()`, [tool, coll, id, data, author]);
}
async function count(tool, coll) {
  return Number((await q('SELECT count(*) FROM tool_docs WHERE tool = $1 AND coll = $2', [tool, coll])).rows[0].count);
}
async function names(ids) {
  const r = await q('SELECT id, handle FROM users WHERE id = ANY($1::uuid[])', [ids]);
  return Object.fromEntries(r.rows.map((x) => [String(x.id), { name: x.handle }]));
}

module.exports = { changes, get, put, del, all, lastPrice, count, names };
