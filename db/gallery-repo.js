// Галерея: тексты и 3D-сцены, которые авторы сами опубликовали после батла.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

async function publish(userId, o) {
  await q(`INSERT INTO gallery (user_id, battle_id, challenge_id, kind, title, body, prompt, judge) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (user_id, battle_id) DO NOTHING`, [userId, o.battleId || null, o.challengeId || null, o.kind, o.title, o.body, o.prompt, o.judge]);
}
async function list(viewerId, { kind = null, sort = 'new', author = null, offset = 0 } = {}) {
  return (await q(`SELECT g.id, g.kind, g.title, g.body, g.prompt, g.judge, g.created_at, u.handle AS author, p.avatar_emoji, p.avatar_color,
      (SELECT count(*)::int FROM gallery_likes l WHERE l.item_id = g.id) AS likes,
      EXISTS (SELECT 1 FROM gallery_likes l WHERE l.item_id = g.id AND l.user_id = $1) AS me_liked, g.user_id = $1 AS mine
    FROM gallery g JOIN users u ON u.id = g.user_id LEFT JOIN profiles p ON p.user_id = g.user_id
    WHERE NOT g.hidden AND ($2::text IS NULL OR g.kind = $2) AND ($3::text IS NULL OR lower(u.handle) = lower($3))
    ORDER BY ${sort === 'top' ? 'likes DESC, g.judge DESC NULLS LAST,' : ''} g.created_at DESC LIMIT 20 OFFSET $4`, [viewerId, kind, author, offset])).rows;
}
async function like(userId, id) {
  if (!isId(id)) return null;
  if ((await q('DELETE FROM gallery_likes WHERE item_id = $1 AND user_id = $2', [id, userId])).rowCount) return false;
  return (await q('INSERT INTO gallery_likes (item_id, user_id) SELECT id, $2 FROM gallery WHERE id = $1 AND NOT hidden ON CONFLICT DO NOTHING', [id, userId])).rowCount ? true : null;
}
const remove = async (userId, id) => isId(id) && (await q('DELETE FROM gallery WHERE id = $1 AND user_id = $2', [id, userId])).rowCount === 1;
const moderate = (id, hidden) => isId(id) && q('UPDATE gallery SET hidden = $2 WHERE id = $1', [id, hidden]);

module.exports = { publish, list, like, remove, moderate };
