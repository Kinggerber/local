// Своя лента в БД. Главное правило: пост и его фото видит только тот, кому позволяет видимость поста.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

const FRIENDS = `SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
  FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id)`;
// Видит ли $1 пост p: автор, или «все», или друг при «друзьях», или участник клуба
const CAN_SEE = `(p.author_id = $1 OR (NOT p.hidden AND (
    (p.visibility = 'everyone' AND NOT p.story)
    OR (p.visibility = 'friends' AND p.author_id IN (${FRIENDS}))
    OR (p.visibility = 'club' AND EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = p.club_id AND m.user_id = $1)))))
  AND (NOT p.story OR p.created_at > now() - interval '24 hours')`;

const SELECT = `SELECT p.id, p.text, p.visibility, p.place, p.tags, p.topics, p.story, p.created_at,
    u.handle AS author, pr.avatar_emoji, pr.avatar_color, c.slug AS club_slug, c.name AS club_name,
    p.author_id = $1 AS mine, p.author_id IN (${FRIENDS}) AS is_friend,
    (SELECT coalesce(json_agg(ph.id ORDER BY ph.position), '[]') FROM photos ph WHERE ph.post_id = p.id) AS photos,
    (SELECT count(*)::int FROM post_likes l WHERE l.post_id = p.id) AS likes,
    (SELECT count(*)::int FROM post_comments cm WHERE cm.post_id = p.id) AS comments,
    EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = $1) AS me_liked,
    EXISTS (SELECT 1 FROM post_saves s WHERE s.post_id = p.id AND s.user_id = $1) AS me_saved,
    EXISTS (SELECT 1 FROM post_views v WHERE v.post_id = p.id AND v.user_id = $1) AS me_seen,
    CASE WHEN p.author_id = $1 THEN (SELECT count(*)::int FROM post_views v WHERE v.post_id = p.id AND v.user_id <> $1) END AS views
  FROM posts p JOIN users u ON u.id = p.author_id LEFT JOIN profiles pr ON pr.user_id = p.author_id LEFT JOIN clubs c ON c.id = p.club_id`;

async function feed(viewerId, { tab = 'feed', tag = null, author = null, limit = 200 } = {}) {
  const where = [CAN_SEE, 'NOT p.story'];
  const params = [viewerId];
  if (tab === 'friends') where.push(`p.author_id IN (${FRIENDS})`);
  if (tab === 'mine') where.push('p.author_id = $1');
  if (tab === 'saved') where.push('EXISTS (SELECT 1 FROM post_saves s WHERE s.post_id = p.id AND s.user_id = $1)');
  if (tag) { params.push(tag); where.push(`$${params.length} = ANY(p.tags)`); }
  if (author) { params.push(author); where.push(`lower(u.handle) = lower($${params.length})`); }
  params.push(limit);
  return (await q(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC LIMIT $${params.length}`, params)).rows;
}
// Истории за сутки: свои и друзей, по авторам
async function stories(viewerId) {
  return (await q(`${SELECT} WHERE p.story AND ${CAN_SEE} ORDER BY p.author_id = $1 DESC, p.created_at`, [viewerId])).rows;
}
async function one(viewerId, id) { return isId(id) ? (await q(`${SELECT} WHERE p.id = $2 AND ${CAN_SEE}`, [viewerId, id])).rows[0] || null : null; }

async function countToday(userId, story) {
  return (await q("SELECT count(*)::int AS n FROM posts WHERE author_id = $1 AND story = $2 AND created_at > now() - interval '1 day'", [userId, story])).rows[0].n;
}
async function savePhoto(userId, mime, data) {
  return (await q('INSERT INTO photos (owner_id, mime, data) VALUES ($1, $2, $3) RETURNING id', [userId, mime, data])).rows[0].id;
}
async function create(userId, p) {
  let clubId = null;
  if (p.visibility === 'club') {
    clubId = (await q('SELECT c.id FROM clubs c JOIN club_members m ON m.club_id = c.id AND m.user_id = $2 WHERE c.slug = $1', [p.club_slug, userId])).rows[0]?.id;
    if (!clubId) return { error: 'Пост для клуба может опубликовать только его участник' };
  }
  if (p.photos.some((x) => !isId(x))) return { error: 'Неизвестное фото' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const own = (await client.query('SELECT id FROM photos WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND post_id IS NULL', [p.photos, userId])).rows.length;
    if (own !== p.photos.length) { await client.query('ROLLBACK'); return { error: 'Фото не найдено или уже опубликовано' }; }
    const id = (await client.query(`INSERT INTO posts (author_id, text, visibility, club_id, place, tags, topics, story) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [userId, p.text, p.visibility, clubId, p.place, p.tags, p.topics, p.story])).rows[0].id;
    for (const [i, ph] of p.photos.entries()) await client.query('UPDATE photos SET post_id = $1, position = $2 WHERE id = $3', [id, i, ph]);
    await client.query('COMMIT');
    return { id };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
// Фото отдаётся, только если видно пост (или это своё неопубликованное фото)
async function photo(viewerId, photoId) {
  if (!isId(photoId)) return null;
  return (await q(`SELECT ph.mime, ph.data FROM photos ph LEFT JOIN posts p ON p.id = ph.post_id
    WHERE ph.id = $2 AND ((ph.post_id IS NULL AND ph.owner_id = $1) OR (ph.post_id IS NOT NULL AND ${CAN_SEE}))`, [viewerId, photoId])).rows[0] || null;
}
async function toggle(table, userId, postId) {
  if (!(await one(userId, postId))) return null;
  if ((await q(`DELETE FROM ${table} WHERE post_id = $1 AND user_id = $2`, [postId, userId])).rowCount) return false;
  await q(`INSERT INTO ${table} (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
  return true;
}
const like = (u, p) => toggle('post_likes', u, p);
const save = (u, p) => toggle('post_saves', u, p);
async function view(userId, postId) {
  if (!(await one(userId, postId))) return false;
  await q('INSERT INTO post_views (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [postId, userId]);
  return true;
}
async function comments(viewerId, postId) {
  if (!(await one(viewerId, postId))) return null;
  return (await q('SELECT c.id, c.text, c.at, u.handle, c.user_id = $2 AS mine FROM post_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.post_id = $1 ORDER BY c.at LIMIT 300', [postId, viewerId])).rows;
}
async function comment(userId, postId, text) {
  if (!(await one(userId, postId))) return false;
  await q('INSERT INTO post_comments (post_id, user_id, text) VALUES ($1, $2, $3)', [postId, userId, text]);
  return true;
}
// Удалить комментарий: свой или любой под своим постом
async function deleteComment(userId, commentId) {
  if (!isId(commentId)) return false;
  return (await q(`DELETE FROM post_comments c USING posts p WHERE c.id = $1 AND p.id = c.post_id AND (c.user_id = $2 OR p.author_id = $2)`, [commentId, userId])).rowCount === 1;
}
async function report(userId, postId, reason) {
  if (!(await one(userId, postId))) return false;
  await q('INSERT INTO post_reports (post_id, user_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [postId, userId, reason]);
  await q('UPDATE posts SET hidden = TRUE WHERE id = $1 AND (SELECT count(*) FROM post_reports WHERE post_id = $1) >= 3', [postId]);
  return true;
}
const remove = async (userId, postId) => isId(postId) && (await q('DELETE FROM posts WHERE id = $1 AND author_id = $2', [postId, userId])).rowCount === 1;
const moderate = (postId, hidden) => isId(postId) && q('UPDATE posts SET hidden = $2 WHERE id = $1', [postId, hidden]);
// Уборка: неопубликованные фото старше суток и истории старше 2 суток
async function cleanup() {
  await q("DELETE FROM photos WHERE post_id IS NULL AND created_at < now() - interval '1 day'");
  await q("DELETE FROM posts WHERE story AND created_at < now() - interval '2 days'");
}
async function trendingTags(viewerId) {
  return (await q(`SELECT t AS tag, count(*)::int AS n FROM posts p, unnest(p.tags) t WHERE p.created_at > now() - interval '14 days' AND ${CAN_SEE}
    GROUP BY t ORDER BY n DESC, t LIMIT 12`, [viewerId])).rows;
}

module.exports = { feed, stories, one, countToday, savePhoto, create, photo, like, save, view, comments, comment, deleteComment, report, remove, moderate, cleanup, trendingTags, isId };
