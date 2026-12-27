// Новости в БД: ленты, загрузка свежих заметок, выборка для человека с учётом его источников.
const { pool } = require('./pool');
const N = require('../news');

const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

// Ленты по умолчанию: добавить новые, снять отметку с убранных из списка
async function syncDefaults(list = N.defaultFeeds()) {
  for (const f of list) {
    await q(`INSERT INTO news_feeds (url, title, category, builtin) VALUES ($1, $2, $3, TRUE)
      ON CONFLICT (url) DO UPDATE SET title = EXCLUDED.title, category = EXCLUDED.category, builtin = TRUE`, [f.url, f.title, f.category]);
  }
  await q('UPDATE news_feeds SET builtin = FALSE WHERE builtin AND NOT (url = ANY($1::text[]))', [list.map((f) => f.url)]);
}
// Обновить ленты, которые давно не обновлялись и кому-то нужны
async function refresh({ olderThanMin = 30, log = () => {}, fetchImpl } = {}) {
  const feeds = (await q(`SELECT id, url FROM news_feeds f WHERE (builtin OR EXISTS (SELECT 1 FROM news_subs s WHERE s.feed_id = f.id AND NOT s.hidden))
    AND (fetched_at IS NULL OR fetched_at < now() - make_interval(mins => $1))`, [olderThanMin])).rows;
  let added = 0;
  const work = async (f) => {
    try {
      const feed = await N.fetchFeed(f.url, fetchImpl ? { fetchImpl } : {});
      for (const it of feed.items) {
        const r = await q(`INSERT INTO news_items (feed_id, guid, title, link, summary, image, topics, published_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (feed_id, guid) DO NOTHING`, [f.id, it.guid, it.title, it.link, it.summary, it.image, N.topicsOf(it), it.published]);
        added += r.rowCount;
      }
      await q('UPDATE news_feeds SET fetched_at = now(), error = NULL WHERE id = $1', [f.id]);
    } catch (e) {
      log('news feed failed:', f.url, e.message);
      await q('UPDATE news_feeds SET fetched_at = now(), error = $2 WHERE id = $1', [f.id, String(e.message).slice(0, 200)]);
    }
  };
  for (let i = 0; i < feeds.length; i += 4) await Promise.all(feeds.slice(i, i + 4).map(work)); // по 4 ленты за раз
  await q("DELETE FROM news_items WHERE created_at < now() - interval '30 days'");
  return { feeds: feeds.length, added };
}
const lastFetch = async () => (await q('SELECT max(fetched_at) AS t FROM news_feeds')).rows[0].t;

// Источники человека: ленты по умолчанию (кроме скрытых) и свои
async function feedsFor(userId) {
  return (await q(`SELECT f.id, f.url, f.title, f.category, f.builtin, f.error, f.fetched_at,
      coalesce(s.hidden, FALSE) AS hidden, s.user_id IS NOT NULL AND NOT f.builtin AS mine,
      (SELECT count(*)::int FROM news_items i WHERE i.feed_id = f.id) AS items
    FROM news_feeds f LEFT JOIN news_subs s ON s.feed_id = f.id AND s.user_id = $1
    WHERE f.builtin OR s.user_id IS NOT NULL ORDER BY f.builtin DESC, f.category, f.title`, [userId])).rows;
}
async function items(userId, { category = null, feedId = null, mineOnly = false, limit = 300 } = {}) {
  return (await q(`SELECT i.id, i.title, i.link, i.summary, i.image, i.topics, i.published_at, i.created_at, f.title AS source, f.category, f.id AS feed_id,
      EXISTS (SELECT 1 FROM news_reads r WHERE r.item_id = i.id AND r.user_id = $1) AS read
    FROM news_items i JOIN news_feeds f ON f.id = i.feed_id
    LEFT JOIN news_subs s ON s.feed_id = f.id AND s.user_id = $1
    WHERE (f.builtin OR s.user_id IS NOT NULL) AND NOT coalesce(s.hidden, FALSE)
      AND ($2::text IS NULL OR f.category = $2) AND ($3::uuid IS NULL OR f.id = $3)
      AND (NOT $4 OR (s.user_id IS NOT NULL AND NOT f.builtin))
    ORDER BY coalesce(i.published_at, i.created_at) DESC LIMIT $5`, [userId, category, feedId, mineOnly, limit])).rows;
}
async function countMine(userId) {
  return (await q('SELECT count(*)::int AS n FROM news_subs s JOIN news_feeds f ON f.id = s.feed_id WHERE s.user_id = $1 AND NOT f.builtin', [userId])).rows[0].n;
}
async function addFeed(userId, url, title, category) {
  const id = (await q(`INSERT INTO news_feeds (url, title, category) VALUES ($1, $2, $3)
    ON CONFLICT (url) DO UPDATE SET url = EXCLUDED.url RETURNING id`, [url, title, category])).rows[0].id;
  await q('INSERT INTO news_subs (user_id, feed_id) VALUES ($1, $2) ON CONFLICT (user_id, feed_id) DO UPDATE SET hidden = FALSE', [userId, id]);
  return id;
}
async function saveItems(feedId, list) {
  for (const it of list) await q(`INSERT INTO news_items (feed_id, guid, title, link, summary, image, topics, published_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (feed_id, guid) DO NOTHING`, [feedId, it.guid, it.title, it.link, it.summary, it.image, N.topicsOf(it), it.published]);
  await q('UPDATE news_feeds SET fetched_at = now(), error = NULL WHERE id = $1', [feedId]);
}
// скрыть источник (ленту по умолчанию) или отписаться от своего
async function setHidden(userId, feedId, hidden) {
  if (!isId(feedId)) return false;
  const f = (await q('SELECT builtin FROM news_feeds WHERE id = $1', [feedId])).rows[0];
  if (!f) return false;
  if (!f.builtin && !hidden) return true;
  if (!f.builtin) { await q('DELETE FROM news_subs WHERE user_id = $1 AND feed_id = $2', [userId, feedId]); return true; }
  await q('INSERT INTO news_subs (user_id, feed_id, hidden) VALUES ($1, $2, $3) ON CONFLICT (user_id, feed_id) DO UPDATE SET hidden = EXCLUDED.hidden', [userId, feedId, hidden]);
  return true;
}
async function markRead(userId, itemId) {
  if (!isId(itemId)) return null;
  const it = (await q('SELECT topics FROM news_items WHERE id = $1', [itemId])).rows[0];
  if (!it) return null;
  await q('INSERT INTO news_reads (user_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, itemId]);
  return it;
}

module.exports = { syncDefaults, refresh, lastFetch, feedsFor, items, countMine, addFeed, saveItems, setHidden, markRead };
