// Живой город: жители, которых создали игроки. Возраст считается от created_at (въехали в город взрослыми, в 18 лет).
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const row = (r) => ({ id: r.id, name: r.name, gender: r.gender, body: r.body, cfg: r.cfg || {}, job: r.job, home: r.home, country: r.country, faith: r.faith, born: r.created_at, owner: r.handle });
const COLS = 'c.id, c.name, c.gender, c.body, c.cfg, c.job, c.home, c.country, c.faith, c.created_at, u.handle';

async function list(country = 'mix', limit = 300) {
  return (await q(`SELECT ${COLS} FROM city_residents c JOIN users u ON u.id = c.owner_id WHERE c.country = $1 ORDER BY c.created_at DESC LIMIT $2`, [country, limit])).rows.map(row);
}
async function mine(ownerId) {
  return (await q(`SELECT ${COLS} FROM city_residents c JOIN users u ON u.id = c.owner_id WHERE c.owner_id = $1 ORDER BY c.created_at`, [ownerId])).rows.map(row);
}
async function count(ownerId) { return (await q('SELECT count(*)::int AS n FROM city_residents WHERE owner_id = $1', [ownerId])).rows[0].n; }
async function create(ownerId, r) {
  const { id } = (await q('INSERT INTO city_residents (owner_id, name, gender, body, cfg, job, home, country, faith) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
    [ownerId, r.name, r.gender, r.body, JSON.stringify(r.cfg), r.job, r.home, r.country, r.faith])).rows[0];
  return id;
}
async function update(ownerId, id, r) {
  const res = await q('UPDATE city_residents SET name = $3, gender = $4, body = $5, cfg = $6, job = $7, home = $8, country = $9, faith = $10, updated_at = now() WHERE id = $1 AND owner_id = $2',
    [id, ownerId, r.name, r.gender, r.body, JSON.stringify(r.cfg), r.job, r.home, r.country, r.faith]);
  return res.rowCount > 0;
}
async function remove(ownerId, id) { return (await q('DELETE FROM city_residents WHERE id = $1 AND owner_id = $2', [id, ownerId])).rowCount > 0; }

module.exports = { list, mine, count, create, update, remove };
