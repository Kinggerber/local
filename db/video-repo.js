// Видеолента в БД: добавление, реакции, действия для обучения, выборка для ленты.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

// Зритель — кто смотрел хотя бы 10 секунд. Досмотр — доля длительности (если она известна), не больше 100%.
const SELECT = `SELECT v.id, v.provider, v.ext_id, v.kind, v.url, v.title, v.channel, v.thumb, v.category, v.topics, v.source, v.created_at,
    u.handle AS added_by,
    v.ext_views, v.ext_likes, v.ext_comments, v.duration_sec, v.published_at, v.stats_at,
    (SELECT count(*)::int FROM video_dislikes d WHERE d.video_id = v.id) AS dislikes,
    EXISTS (SELECT 1 FROM video_dislikes d WHERE d.video_id = v.id AND d.user_id = $1) AS me_disliked,
    (SELECT count(*)::int FROM video_watch w WHERE w.video_id = v.id AND w.seconds >= 10) AS viewers,
    (SELECT avg(LEAST(1, w.seconds / v.duration_sec))::float FROM video_watch w WHERE w.video_id = v.id AND w.seconds >= 10 AND v.duration_sec > 0) AS completion,
    (SELECT avg(LEAST(w.seconds, 1800))::float FROM video_watch w WHERE w.video_id = v.id AND w.seconds >= 10) AS avg_watch,
    (SELECT count(*)::int FROM video_likes l WHERE l.video_id = v.id) AS likes,
    (SELECT count(*)::int FROM video_reposts r WHERE r.video_id = v.id) AS reposts,
    (SELECT count(*)::int FROM video_comments c WHERE c.video_id = v.id) AS comments,
    EXISTS (SELECT 1 FROM video_likes l WHERE l.video_id = v.id AND l.user_id = $1) AS me_liked,
    EXISTS (SELECT 1 FROM video_reposts r WHERE r.video_id = v.id AND r.user_id = $1) AS me_reposted,
    (SELECT string_agg(fu.handle, ', ') FROM video_reposts r JOIN users fu ON fu.id = r.user_id
       WHERE r.video_id = v.id AND r.user_id IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
         FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id))) AS friend_reposts
  FROM videos v LEFT JOIN users u ON u.id = v.added_by`;

async function candidates(userId, { category = null, limit = 300 } = {}) {
  return (await q(`${SELECT} WHERE NOT v.hidden AND ($2::text IS NULL OR v.category = $2) ORDER BY v.created_at DESC LIMIT $3`, [userId, category, limit])).rows;
}
async function byFriends(userId, limit = 60) {
  return (await q(`${SELECT} WHERE NOT v.hidden AND (v.added_by IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
      FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id))
    OR v.id IN (SELECT r.video_id FROM video_reposts r WHERE r.user_id IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
      FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id))))
    ORDER BY v.created_at DESC LIMIT $2`, [userId, limit])).rows;
}
async function mine(userId) {
  return (await q(`${SELECT} WHERE (v.added_by = $1 OR v.id IN (SELECT video_id FROM video_reposts WHERE user_id = $1) OR v.id IN (SELECT video_id FROM video_likes WHERE user_id = $1))
    AND NOT v.hidden ORDER BY v.created_at DESC LIMIT 100`, [userId])).rows;
}
async function one(userId, id) { return isId(id) ? (await q(`${SELECT} WHERE v.id = $2`, [userId, id])).rows[0] || null : null; }

async function findExt(provider, extId) {
  return (await q('SELECT id FROM videos WHERE provider = $1 AND ext_id = $2', [provider, extId])).rows[0]?.id || null;
}
async function addedToday(userId) {
  return (await q("SELECT count(*)::int AS n FROM videos WHERE added_by = $1 AND created_at > now() - interval '1 day'", [userId])).rows[0].n;
}
// Добавить или вернуть существующее (одно видео — одна запись)
async function upsert(v, userId = null) {
  const r = await q(`INSERT INTO videos (provider, ext_id, kind, url, title, channel, thumb, category, topics, source, added_by, duration_sec)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT (provider, ext_id) DO NOTHING RETURNING id`,
    [v.provider, v.id, v.kind || null, v.url, v.title, v.channel || null, v.thumb || null, v.category, v.topics || [], v.source || 'user', userId, v.duration || null]);
  if (r.rows[0]) return { id: r.rows[0].id, created: true };
  return { id: (await q('SELECT id FROM videos WHERE provider = $1 AND ext_id = $2', [v.provider, v.id])).rows[0].id, created: false };
}

// История действий за 60 дней — для обучения
async function events(userId) {
  return (await q(`SELECT e.kind, e.value, e.at, v.category, v.topics FROM video_events e JOIN videos v ON v.id = e.video_id
    WHERE e.user_id = $1 AND e.at > now() - interval '60 days' ORDER BY e.at DESC LIMIT 3000`, [userId])).rows;
}
async function watchState(userId) {
  const rows = (await q('SELECT video_id, seconds, hidden FROM video_watch WHERE user_id = $1', [userId])).rows;
  return { seen: Object.fromEntries(rows.map((r) => [r.video_id, r.seconds])), hidden: new Set(rows.filter((r) => r.hidden).map((r) => r.video_id)) };
}
async function event(userId, videoId, kind, value = 0) {
  if (!isId(videoId)) return false;
  const exists = (await q('SELECT 1 FROM videos WHERE id = $1', [videoId])).rowCount;
  if (!exists) return false;
  await q('INSERT INTO video_events (user_id, video_id, kind, value) VALUES ($1, $2, $3, $4)', [userId, videoId, kind, value]);
  if (kind === 'dwell') await q(`INSERT INTO video_watch (user_id, video_id, seconds) VALUES ($1, $2, $3)
    ON CONFLICT (user_id, video_id) DO UPDATE SET seconds = video_watch.seconds + EXCLUDED.seconds`, [userId, videoId, value]);
  if (kind === 'hide') await q(`INSERT INTO video_watch (user_id, video_id, hidden) VALUES ($1, $2, TRUE)
    ON CONFLICT (user_id, video_id) DO UPDATE SET hidden = TRUE`, [userId, videoId]);
  return true;
}
// Переключатели: лайк и репост. Возвращают новое состояние.
async function toggle(table, userId, videoId) {
  if (!isId(videoId)) return null;
  const del = await q(`DELETE FROM ${table} WHERE video_id = $1 AND user_id = $2`, [videoId, userId]);
  if (del.rowCount) return false;
  const r = await q(`INSERT INTO ${table} (video_id, user_id) SELECT id, $2 FROM videos WHERE id = $1 ON CONFLICT DO NOTHING`, [videoId, userId]);
  return r.rowCount ? true : null;
}
// Лайк и дизлайк взаимоисключающие: поставить одно — снять другое
async function like(u, v) { const on = await toggle('video_likes', u, v); if (on) await q('DELETE FROM video_dislikes WHERE video_id = $1 AND user_id = $2', [v, u]); return on; }
async function dislike(u, v) { const on = await toggle('video_dislikes', u, v); if (on) await q('DELETE FROM video_likes WHERE video_id = $1 AND user_id = $2', [v, u]); return on; }
// Статистика с площадки: какие YouTube-видео обновить (нет данных или старше 12 часов) и запись
async function staleStats(ids) {
  if (!ids.length) return [];
  return (await q(`SELECT id, ext_id, stats_at FROM videos WHERE id = ANY($1::uuid[]) AND provider = 'youtube'
    AND (stats_at IS NULL OR stats_at < now() - interval '12 hours')`, [ids])).rows;
}
async function saveStats(id, st) {
  await q(`UPDATE videos SET ext_views = $2, ext_likes = $3, ext_comments = $4, duration_sec = COALESCE($5, duration_sec),
    published_at = COALESCE($6, published_at), stats_at = now() WHERE id = $1`, [id, st.views, st.likes, st.comments, st.duration, st.published]);
}
async function markStats(ids) { if (ids.length) await q('UPDATE videos SET stats_at = now() WHERE id = ANY($1::uuid[])', [ids]); }
const repost = (u, v) => toggle('video_reposts', u, v);
async function comments(videoId) {
  if (!isId(videoId)) return [];
  return (await q(`SELECT c.id, c.text, c.at, u.handle FROM video_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.video_id = $1 ORDER BY c.at LIMIT 200`, [videoId])).rows;
}
async function comment(userId, videoId, text) {
  if (!isId(videoId) || !(await q('SELECT 1 FROM videos WHERE id = $1', [videoId])).rowCount) return false;
  await q('INSERT INTO video_comments (video_id, user_id, text) VALUES ($1, $2, $3)', [videoId, userId, text]);
  return true;
}
// Жалобы: после 3 разных жалоб видео скрывается до решения модератора
async function report(userId, videoId, reason) {
  if (!isId(videoId)) return false;
  if (!(await q('SELECT 1 FROM videos WHERE id = $1', [videoId])).rowCount) return false;
  await q('INSERT INTO video_reports (video_id, user_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [videoId, userId, reason]);
  await q('UPDATE videos SET hidden = TRUE WHERE id = $1 AND (SELECT count(*) FROM video_reports WHERE video_id = $1) >= 3', [videoId]);
  return true;
}
const moderate = (videoId, hidden) => isId(videoId) && q('UPDATE videos SET hidden = $2 WHERE id = $1', [videoId, hidden]);
async function removeOwn(userId, videoId) {
  if (!isId(videoId)) return false;
  return (await q("DELETE FROM videos WHERE id = $1 AND added_by = $2 AND source = 'user'", [videoId, userId])).rowCount === 1;
}
// Автоподбор: можно ли снова искать по теме (раз в 6 часов)
async function autofillDue(topic) {
  const r = await q(`INSERT INTO video_autofill (topic, at) VALUES ($1, now())
    ON CONFLICT (topic) DO UPDATE SET at = now() WHERE video_autofill.at < now() - interval '6 hours' RETURNING topic`, [topic]);
  return r.rowCount === 1;
}
async function wipe(userId) {
  for (const t of ['video_events', 'video_watch']) await q(`DELETE FROM ${t} WHERE user_id = $1`, [userId]);
}

module.exports = { dislike, staleStats, saveStats, markStats, findExt, candidates, byFriends, mine, one, addedToday, upsert, events, watchState, event, like, repost, comments, comment, report, moderate, removeOwn, autofillDue, wipe, isId };
