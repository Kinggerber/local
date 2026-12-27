// «Мои близкие» в БД: список видит и меняет только владелец. Открытки — только тем, кто есть на платформе.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

async function list(ownerId) {
  return (await q('SELECT id, name, relation, bday, dates, holidays, notes, handle FROM close_people WHERE owner_id = $1 ORDER BY name', [ownerId])).rows;
}
const count = async (ownerId) => (await q('SELECT count(*)::int AS n FROM close_people WHERE owner_id = $1', [ownerId])).rows[0].n;
async function save(ownerId, p, id = null) {
  const args = [p.name, p.relation, p.bday ? JSON.stringify(p.bday) : null, JSON.stringify(p.dates), p.holidays, p.notes, p.handle];
  if (id) {
    if (!isId(id)) return null;
    return (await q(`UPDATE close_people SET name = $3, relation = $4, bday = $5, dates = $6, holidays = $7, notes = $8, handle = $9
      WHERE id = $1 AND owner_id = $2 RETURNING id`, [id, ownerId, ...args])).rows[0]?.id || null;
  }
  return (await q(`INSERT INTO close_people (owner_id, name, relation, bday, dates, holidays, notes, handle) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [ownerId, ...args])).rows[0].id;
}
const remove = async (ownerId, id) => isId(id) && (await q('DELETE FROM close_people WHERE id = $1 AND owner_id = $2', [id, ownerId])).rowCount === 1;
const wipe = (ownerId) => q('DELETE FROM close_people WHERE owner_id = $1', [ownerId]);
async function userIdByHandle(handle) {
  return (await q('SELECT id, handle FROM users WHERE lower(handle) = lower($1)', [String(handle || '').slice(0, 40)])).rows[0] || null;
}
async function sendCard(fromId, toId, c) {
  return (await q('INSERT INTO cards (from_id, to_id, occasion, template, text) VALUES ($1, $2, $3, $4, $5) RETURNING id', [fromId, toId, c.occasion, c.template, c.text])).rows[0].id;
}
// не больше 30 открыток одному человеку в сутки — защита от спама
const sentToday = async (fromId, toId) => (await q("SELECT count(*)::int AS n FROM cards WHERE from_id = $1 AND to_id = $2 AND created_at > now() - interval '1 day'", [fromId, toId])).rows[0].n;
async function inbox(userId) {
  return (await q(`SELECT c.id, c.occasion, c.template, c.text, c.created_at, c.seen_at, u.handle AS from_handle, p.avatar_emoji
    FROM cards c JOIN users u ON u.id = c.from_id LEFT JOIN profiles p ON p.user_id = c.from_id WHERE c.to_id = $1 ORDER BY c.created_at DESC LIMIT 100`, [userId])).rows;
}
const markSeen = (userId) => q('UPDATE cards SET seen_at = now() WHERE to_id = $1 AND seen_at IS NULL', [userId]);

module.exports = { list, count, save, remove, wipe, userIdByHandle, sendCard, sentToday, inbox, markSeen, isId };
