// Push-подписки, настройки видов уведомлений и служебные секреты.
const { pool } = require('./pool');
const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

// Подписка браузера: одна точка — один владелец (если в браузере вошёл другой человек — переходит к нему)
async function subscribe(userId, s, ua, max) {
  await q(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, ua) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, p256dh = $3, auth = $4, ua = $5, fails = 0, created_at = now()`, [userId, s.endpoint, s.p256dh, s.auth, ua]);
  await q(`DELETE FROM push_subscriptions WHERE user_id = $1 AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2)`, [userId, max]);
}
const unsubscribe = (userId, endpoint) => q('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [userId, String(endpoint || '')]);
const unsubscribeAll = (userId) => q('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
async function subs(userId) { return (await q('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId])).rows; }
async function count(userId) { return (await q('SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = $1', [userId])).rows[0].n; }
const ok = (id) => q('UPDATE push_subscriptions SET last_ok = now(), fails = 0 WHERE id = $1', [id]);
const drop = (id) => q('DELETE FROM push_subscriptions WHERE id = $1', [id]);
// после 5 ошибок подряд подписка удаляется
const fail = (id) => q('WITH u AS (UPDATE push_subscriptions SET fails = fails + 1 WHERE id = $1 RETURNING id, fails) DELETE FROM push_subscriptions p USING u WHERE p.id = u.id AND u.fails >= 5', [id]);

async function off(userId) { return (await q('SELECT off FROM push_prefs WHERE user_id = $1', [userId])).rows[0]?.off || []; }
const setOff = (userId, kinds) => q('INSERT INTO push_prefs (user_id, off) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET off = $2', [userId, kinds]);

async function secret(key) { return (await q('SELECT value FROM app_secrets WHERE key = $1', [key])).rows[0]?.value || null; }
const setSecret = (key, value) => q('INSERT INTO app_secrets (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [key, value]);

// кому сообщать
async function userIdByHandle(h) { return (await q('SELECT id FROM users WHERE lower(handle) = lower($1)', [String(h || '')])).rows[0]?.id || null; }
async function postAuthor(postId) { return isId(postId) ? (await q('SELECT author_id FROM posts WHERE id = $1', [postId])).rows[0]?.author_id || null : null; }
async function jobOwner(jobId) { return isId(jobId) ? (await q('SELECT owner_id, title FROM jobs WHERE id = $1', [jobId])).rows[0] || null : null; }
async function applicationJob(appId) { return isId(appId) ? (await q('SELECT j.title FROM job_applications a JOIN jobs j ON j.id = a.job_id WHERE a.id = $1', [appId])).rows[0]?.title || null : null; }

module.exports = { subscribe, unsubscribe, unsubscribeAll, subs, count, ok, drop, fail, off, setOff, secret, setSecret, userIdByHandle, postAuthor, jobOwner, applicationJob };
