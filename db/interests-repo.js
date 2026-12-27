// Интересы в БД: сбор сигналов, разделы интересов, еженедельное обновление.
const { pool } = require('./pool');
const I = require('../interests');

const q = (text, params) => pool.query(text, params);

// Все сигналы пользователя. Профиль учитывается только при согласии на обработку данных.
async function gather(userId) {
  const now = new Date();
  const signals = [];
  const reasons = {}; // тема -> откуда интерес, для объяснения «почему я это вижу»
  const add = (topic, source, at = now, why) => {
    signals.push({ topic, source, at });
    (reasons[topic] ||= new Set()).add(why || source);
  };
  const p = (await q('SELECT bio, status, work, education, profession, interests, consent_at FROM profiles WHERE user_id = $1', [userId])).rows[0];
  if (p?.consent_at) {
    for (const t of I.matchText([...(p.interests || [])].join(', '))) add(t, 'profile', now, 'интересы в профиле');
    for (const t of I.matchText([p.bio, p.status, p.work, p.education, p.profession].filter(Boolean).join('. '))) add(t, 'profile', now, 'о себе в профиле');
  }
  const clubs = (await q('SELECT c.name, c.description, m.joined_at FROM club_members m JOIN clubs c ON c.id = m.club_id WHERE m.user_id = $1', [userId])).rows;
  for (const c of clubs) for (const t of I.matchText(`${c.name}. ${c.description || ''}`)) add(t, 'club', c.joined_at, `клуб «${c.name}»`);
  const prefs = (await q('SELECT topic, value, updated_at FROM interest_prefs WHERE user_id = $1', [userId])).rows;
  for (const x of prefs) if (x.value === 1) add(x.topic, 'explicit', x.updated_at, 'вы отметили «интересно»');
  const muted = prefs.filter((x) => x.value === -1).map((x) => x.topic);
  const beh = (await q("SELECT topic, source, created_at FROM interest_signals WHERE user_id = $1 AND day > current_date - 90", [userId])).rows;
  for (const s of beh) add(s.topic, s.source, s.created_at, s.source === 'view' ? 'вы открывали раздел' : 'ваша активность');
  return { signals, muted, prefs: Object.fromEntries(prefs.map((x) => [x.topic, x.value])), reasons: Object.fromEntries(Object.entries(reasons).map(([k, v]) => [k, [...v]])) };
}

async function sections(userId) {
  return (await q('SELECT topic, status, pinned, since FROM interest_sections WHERE user_id = $1 ORDER BY status, since', [userId])).rows;
}

async function lastRefresh(userId) {
  return (await q('SELECT refreshed_at FROM interest_state WHERE user_id = $1', [userId])).rows[0]?.refreshed_at || null;
}

// started: когда начался пересчёт. Разделы, изменённые позже (человек как раз нажал «интересно»), не трогаем.
async function saveSections(userId, list, started = new Date()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM interest_sections WHERE user_id = $1 AND NOT (topic = ANY($2::text[])) AND since < $3', [userId, list.map((s) => s.topic), started]);
    for (const s of list) {
      await client.query(
        `INSERT INTO interest_sections (user_id, topic, status, pinned) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, topic) DO UPDATE SET pinned = EXCLUDED.pinned,
           since = CASE WHEN interest_sections.status = EXCLUDED.status THEN interest_sections.since ELSE now() END, status = EXCLUDED.status
         WHERE interest_sections.since < $5`,
        [userId, s.topic, s.status, !!s.pinned, started]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// Полная картина: проценты, разделы; при необходимости — плановое (раз в неделю) или ручное обновление
async function overview(userId, { premium, force = false }) {
  const started = new Date();
  const g = await gather(userId);
  const scores = I.scoreInterests(g.signals, { muted: g.muted });
  let current = await sections(userId);
  const last = await lastRefresh(userId);
  const plan = I.planSections(scores, current, { premium, lastRefresh: last, force });
  let refreshedAt = last;
  if (plan.due) {
    await saveSections(userId, plan.sections, started);
    refreshedAt = (await q(`INSERT INTO interest_state (user_id, refreshed_at) VALUES ($1, now())
      ON CONFLICT (user_id) DO UPDATE SET refreshed_at = now() RETURNING refreshed_at`, [userId])).rows[0].refreshed_at;
    current = await sections(userId);
  }
  return { scores, sections: current, prefs: g.prefs, reasons: g.reasons, refreshedAt, added: plan.added || [], archived: plan.archived || [] };
}

async function setPref(userId, topic, value) {
  if (value === 0) return q('DELETE FROM interest_prefs WHERE user_id = $1 AND topic = $2', [userId, topic]);
  await q(`INSERT INTO interest_prefs (user_id, topic, value) VALUES ($1, $2, $3)
    ON CONFLICT (user_id, topic) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [userId, topic, value]);
  if (value === -1) await q("UPDATE interest_sections SET status = 'archived', pinned = FALSE WHERE user_id = $1 AND topic = $2", [userId, topic]);
}

async function addSignal(userId, topic, source) {
  const r = await q('INSERT INTO interest_signals (user_id, topic, source) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [userId, topic, source]);
  return r.rowCount === 1;
}

// pin | unpin | archive | restore. restore учитывает лимит активных разделов.
async function sectionAction(userId, topic, action, limit) {
  const cur = (await q('SELECT status FROM interest_sections WHERE user_id = $1 AND topic = $2', [userId, topic])).rows[0];
  if (action === 'restore' || (action === 'pin' && cur?.status !== 'active')) {
    const n = (await q("SELECT count(*)::int AS n FROM interest_sections WHERE user_id = $1 AND status = 'active'", [userId])).rows[0].n;
    if (cur?.status !== 'active' && n >= limit) return { error: `Активных разделов интересов не больше ${limit}. Отправьте какой-нибудь в архив или оформите Plus или Pro.` };
    await q(`INSERT INTO interest_sections (user_id, topic, status, pinned) VALUES ($1, $2, 'active', $3)
      ON CONFLICT (user_id, topic) DO UPDATE SET status = 'active', pinned = EXCLUDED.pinned OR interest_sections.pinned, since = now()`, [userId, topic, action === 'pin']);
    await q('DELETE FROM interest_prefs WHERE user_id = $1 AND topic = $2 AND value = -1', [userId, topic]);
    return { ok: true };
  }
  if (!cur) return { error: 'Такого раздела нет' };
  if (action === 'pin') await q('UPDATE interest_sections SET pinned = TRUE WHERE user_id = $1 AND topic = $2', [userId, topic]);
  if (action === 'unpin') await q('UPDATE interest_sections SET pinned = FALSE WHERE user_id = $1 AND topic = $2', [userId, topic]);
  if (action === 'archive') await q("UPDATE interest_sections SET status = 'archived', pinned = FALSE, since = now() WHERE user_id = $1 AND topic = $2", [userId, topic]);
  return { ok: true };
}

// Клубы по теме: по ключевым словам в названии и описании
async function clubsFor(topic) {
  const rows = (await q('SELECT slug, name, emoji, kind, description, (SELECT count(*)::int FROM club_members m WHERE m.club_id = c.id) AS members FROM clubs c ORDER BY members DESC LIMIT 300')).rows;
  return rows.filter((c) => I.matchText(`${c.name}. ${c.description || ''}`).includes(topic)).slice(0, 6);
}

async function wipe(userId) {
  for (const t of ['interest_prefs', 'interest_signals', 'interest_sections', 'interest_state']) await q(`DELETE FROM ${t} WHERE user_id = $1`, [userId]);
}

module.exports = { lastRefresh, gather, overview, setPref, addSignal, sectionAction, clubsFor, wipe, sections };
