// Чат в БД: сообщения, история канала, удаление модератором, заглушка автора.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

async function insert({ channel, userId, handle, role, body }) {
  const r = await q(
    `INSERT INTO chat_messages (channel, user_id, handle, role, body) VALUES ($1, $2, $3, $4, $5)
     RETURNING id, channel, handle, role, body, created_at`,
    [channel, userId, handle, role, body],
  );
  return r.rows[0];
}

// Последние сообщения канала по возрастанию. withViewers=false: без сообщений зрителей (игрокам во время батла).
async function history(channel, { withViewers = true, limit = 50 } = {}) {
  const r = await q(
    `SELECT id, channel, handle, role, body, created_at FROM chat_messages
     WHERE channel = $1 AND NOT deleted AND ($2 OR role = 'player')
     ORDER BY id DESC LIMIT $3`,
    [channel, withViewers, limit],
  );
  return r.rows.reverse();
}

async function remove(id) {
  const r = await q('UPDATE chat_messages SET deleted = TRUE WHERE id = $1 RETURNING channel', [id]);
  return r.rows[0]?.channel || null;
}

async function mute(handle, minutes, byUserId) {
  const r = await q(
    `INSERT INTO chat_mutes (user_id, until, by_user)
     SELECT id, now() + make_interval(mins => $2), $3 FROM users WHERE handle = $1
     ON CONFLICT (user_id) DO UPDATE SET until = EXCLUDED.until, by_user = EXCLUDED.by_user
     RETURNING until`,
    [handle, minutes, byUserId],
  );
  return r.rows[0]?.until || null;
}

async function mutedUntil(userId) {
  const r = await q('SELECT until FROM chat_mutes WHERE user_id = $1 AND until > now()', [userId]);
  return r.rows[0]?.until || null;
}

module.exports = { insert, history, remove, mute, mutedUntil };
