// Сообщество в БД: профили, друзья, клубы, рейтинг клубов.
const { pool } = require('./pool');
const C = require('../community');
const P = require('../progression');

const q = (text, params) => pool.query(text, params);

const EMPTY = { avatar_emoji: '🙂', avatar_color: 'blue', emoji_status: null, bio: null, status: null, work: null, education: null,
  profession: null, city: null, interests: [], visibility: {}, consent_at: null };

async function ownProfile(userId) {
  const r = await q('SELECT * FROM profiles WHERE user_id = $1', [userId]);
  return { ...EMPTY, ...(r.rows[0] || {}) };
}

async function saveProfile(userId, p, consent) {
  await q(
    `INSERT INTO profiles (user_id, avatar_emoji, avatar_color, emoji_status, bio, status, work, education, profession, city, interests, visibility, consent_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CASE WHEN $13 THEN now() END, now())
     ON CONFLICT (user_id) DO UPDATE SET avatar_emoji = EXCLUDED.avatar_emoji, avatar_color = EXCLUDED.avatar_color,
       emoji_status = EXCLUDED.emoji_status, bio = EXCLUDED.bio, status = EXCLUDED.status, work = EXCLUDED.work,
       education = EXCLUDED.education, profession = EXCLUDED.profession, city = EXCLUDED.city, interests = EXCLUDED.interests,
       visibility = EXCLUDED.visibility, consent_at = coalesce(EXCLUDED.consent_at, profiles.consent_at), updated_at = now()`,
    [userId, p.avatar_emoji, p.avatar_color, p.emoji_status, p.bio, p.status, p.work, p.education, p.profession, p.city,
      p.interests, JSON.stringify(p.visibility), !!consent],
  );
}

// Отношение двух людей: self | friend | pending_out | pending_in | other
async function relation(viewerId, userId) {
  if (!viewerId) return 'other';
  if (viewerId === userId) return 'self';
  const r = await q(
    `SELECT requester_id, status FROM friendships
     WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`,
    [viewerId, userId],
  );
  const f = r.rows[0];
  if (!f) return 'other';
  if (f.status === 'accepted') return 'friend';
  return f.requester_id === viewerId ? 'pending_out' : 'pending_in';
}

// Карточки для списков: аватар, значок, уровень
async function cards(userIds) {
  if (!userIds.length) return [];
  const r = await q(
    `SELECT u.id, u.handle, u.tier, u.xp, p.avatar_emoji, p.avatar_color, p.emoji_status,
            (SELECT rating::float FROM user_ratings ur JOIN sections s ON s.id = ur.section_id AND s.slug = 'vibe_coding' WHERE ur.user_id = u.id) AS rating
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ANY($1::uuid[])`,
    [userIds],
  );
  return r.rows.map(card);
}

function card(x) {
  const level = P.levelFor(x.xp || 0);
  return {
    handle: x.handle,
    avatar: { emoji: x.avatar_emoji || '🙂', color: x.avatar_color || 'blue' },
    badge: C.badgeFor(x.tier, x.emoji_status),
    premium: x.tier === 'plus' || x.tier === 'pro',
    level,
    title: P.titleFor(level),
    rating: x.rating ?? null,
  };
}

async function publicProfile(handle, viewerId) {
  const u = (await q('SELECT id, handle, tier, xp, created_at FROM users WHERE handle = $1', [handle])).rows[0];
  if (!u) return null;
  const rel = await relation(viewerId, u.id);
  const prof = await ownProfile(u.id);
  const [c] = await cards([u.id]);
  const visible = C.visibleProfile(prof, rel === 'self' ? 'self' : rel === 'friend' ? 'friend' : 'other');
  const ach = (await q('SELECT code FROM user_achievements WHERE user_id = $1', [u.id])).rows.map((x) => x.code);
  const clubs = (await q(
    `SELECT c.slug, c.name, c.emoji, c.kind FROM club_members m JOIN clubs c ON c.id = m.club_id WHERE m.user_id = $1 ORDER BY m.joined_at`,
    [u.id],
  )).rows;
  const stats = (await q(
    `SELECT u.battles_total, u.games_total, u.best_win_streak, u.fork_points,
       (SELECT count(*)::int FROM featured_entries fe WHERE fe.user_id = u.id) AS published,
       (SELECT count(*)::int FROM friendships f WHERE f.status = 'accepted' AND (f.requester_id = u.id OR f.addressee_id = u.id)) AS friends
     FROM users u WHERE u.id = $1`,
    [u.id],
  )).rows[0];
  return {
    ...c,
    relation: rel,
    since: u.created_at,
    profile: visible,
    achievements: P.ACHIEVEMENTS.filter((a) => ach.includes(a.code)).map(({ test, ...a }) => a),
    clubs,
    stats,
  };
}

async function searchUsers(text, limit = 10) {
  const r = await q(`SELECT id FROM users WHERE handle ILIKE $1 ORDER BY xp DESC LIMIT $2`, ['%' + text.replace(/[%_\\]/g, '\\$&') + '%', limit]);
  return cards(r.rows.map((x) => x.id));
}

// ---------- друзья ----------
async function friendAction(userId, handle, action) {
  const other = (await q('SELECT id FROM users WHERE handle = $1', [handle])).rows[0];
  if (!other) return { error: 'Пользователь не найден' };
  if (other.id === userId) return { error: 'Это вы' };
  const rel = await relation(userId, other.id);
  if (action === 'request') {
    if (rel === 'friend') return { error: 'Вы уже друзья' };
    if (rel === 'pending_out') return { error: 'Заявка уже отправлена' };
    if (rel === 'pending_in') action = 'accept'; // встречная заявка: сразу дружба
    else {
      await q('INSERT INTO friendships (requester_id, addressee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, other.id]);
      return { relation: 'pending_out' };
    }
  }
  if (action === 'accept') {
    const r = await q(`UPDATE friendships SET status = 'accepted' WHERE requester_id = $2 AND addressee_id = $1 AND status = 'pending'`, [userId, other.id]);
    return r.rowCount ? { relation: 'friend' } : { error: 'Заявки нет' };
  }
  if (action === 'decline' || action === 'remove') {
    await q('DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)', [userId, other.id]);
    return { relation: 'other' };
  }
  return { error: 'Неизвестное действие' };
}

async function friends(userId) {
  const r = await q(
    `SELECT requester_id, addressee_id, status FROM friendships WHERE requester_id = $1 OR addressee_id = $1`,
    [userId],
  );
  const ids = { friends: [], incoming: [], outgoing: [] };
  for (const f of r.rows) {
    const other = f.requester_id === userId ? f.addressee_id : f.requester_id;
    if (f.status === 'accepted') ids.friends.push(other);
    else if (f.addressee_id === userId) ids.incoming.push(other);
    else ids.outgoing.push(other);
  }
  return { friends: await cards(ids.friends), incoming: await cards(ids.incoming), outgoing: await cards(ids.outgoing) };
}

const areFriends = async (a, b) => (await relation(a, b)) === 'friend';
// id друзей (для «Страны»: кого видно в режиме «только с друзьями»)
async function friendIds(userId) {
  const r = await q(`SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS id FROM friendships WHERE (requester_id = $1 OR addressee_id = $1) AND status = 'accepted'`, [userId]);
  return r.rows.map((x) => x.id);
}

// ---------- клубы ----------
// Рейтинг клуба: средний рейтинг участников, сыгравших хотя бы один рейтинговый батл
const CLUB_SELECT = `
  SELECT c.id, c.slug, c.name, c.kind, c.description, c.emoji, c.created_at,
         (SELECT count(*)::int FROM club_members m WHERE m.club_id = c.id) AS members,
         (SELECT round(avg(ur.rating))::int FROM club_members m
            JOIN user_ratings ur ON ur.user_id = m.user_id
            JOIN sections s ON s.id = ur.section_id AND s.slug = 'vibe_coding'
          WHERE m.club_id = c.id) AS rating,
         (SELECT coalesce(sum(u.xp), 0)::int FROM club_members m JOIN users u ON u.id = m.user_id WHERE m.club_id = c.id) AS xp,
         EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.user_id = $1) AS joined
  FROM clubs c`;

async function listClubs(viewerId, kind = null) {
  const r = await q(`${CLUB_SELECT} WHERE ($2::text IS NULL OR c.kind = $2) ORDER BY rating DESC NULLS LAST, members DESC, c.name LIMIT 100`, [viewerId, kind]);
  return r.rows.map(({ id, ...x }) => x);
}

async function club(slug, viewerId) {
  const c = (await q(`${CLUB_SELECT} WHERE c.slug = $2`, [viewerId, slug])).rows[0];
  if (!c) return null;
  const ids = (await q('SELECT user_id FROM club_members WHERE club_id = $1 ORDER BY joined_at', [c.id])).rows.map((x) => x.user_id);
  // members — число (из CLUB_SELECT), people — сами участники по рейтингу
  const people = (await cards(ids)).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.level - a.level);
  return { ...c, people };
}

async function createClub(userId, cl) {
  const owned = (await q("SELECT count(*)::int AS n FROM club_members WHERE user_id = $1 AND role = 'owner'", [userId])).rows[0].n;
  if (owned >= 3) return { error: 'Можно создать не больше 3 клубов' };
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    let slug = cl.slugBase;
    for (let i = 2; (await c.query('SELECT 1 FROM clubs WHERE slug = $1', [slug])).rowCount; i++) slug = `${cl.slugBase}-${i}`;
    const r = await c.query(
      'INSERT INTO clubs (slug, name, kind, description, emoji, owner_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, slug',
      [slug, cl.name, cl.kind, cl.description, cl.emoji, userId],
    );
    await c.query("INSERT INTO club_members (club_id, user_id, role) VALUES ($1, $2, 'owner')", [r.rows[0].id, userId]);
    await c.query('COMMIT');
    return { slug: r.rows[0].slug };
  } catch (e) {
    await c.query('ROLLBACK');
    if (e.code === '23505') return { error: 'Такой клуб уже есть: найдите его в списке' };
    throw e;
  } finally {
    c.release();
  }
}

async function joinClub(userId, slug) {
  const c = (await q('SELECT id FROM clubs WHERE slug = $1', [slug])).rows[0];
  if (!c) return { error: 'Клуб не найден' };
  const n = (await q('SELECT count(*)::int AS n FROM club_members WHERE user_id = $1', [userId])).rows[0].n;
  if (n >= 10) return { error: 'Можно состоять не больше чем в 10 клубах' };
  await q('INSERT INTO club_members (club_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [c.id, userId]);
  return { ok: true };
}

async function leaveClub(userId, slug) {
  const r = await q(
    `DELETE FROM club_members m USING clubs c WHERE c.id = m.club_id AND c.slug = $2 AND m.user_id = $1 AND m.role <> 'owner'`,
    [userId, slug],
  );
  return r.rowCount ? { ok: true } : { error: 'Создатель не может выйти из своего клуба' };
}

async function isMember(userId, clubId) {
  return (await q('SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2', [clubId, userId])).rowCount > 0;
}

async function clubIdBySlug(slug) {
  return (await q('SELECT id FROM clubs WHERE slug = $1', [slug])).rows[0]?.id || null;
}

module.exports = {
  ownProfile, saveProfile, publicProfile, relation, cards, searchUsers, friendAction, friends, areFriends, friendIds,
  listClubs, club, createClub, joinClub, leaveClub, isMember, clubIdBySlug,
};

// ---------- оформление ----------
const SET = require('../settings');
async function getSettings(userId) {
  const r = await q('SELECT theme, nav, seasonal, saved_themes, changes_used FROM user_settings WHERE user_id = $1', [userId]);
  const x = r.rows[0];
  return x ? { ...x, nav: SET.normalizeNav(x.nav) } : { ...SET.DEFAULTS, changes_used: 0 };
}
async function saveSettings(userId, s) {
  await q(
    `INSERT INTO user_settings (user_id, theme, nav, seasonal, saved_themes, changes_used, updated_at) VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (user_id) DO UPDATE SET theme = EXCLUDED.theme, nav = EXCLUDED.nav, seasonal = EXCLUDED.seasonal,
       saved_themes = EXCLUDED.saved_themes, changes_used = EXCLUDED.changes_used, updated_at = now()`,
    [userId, s.theme, JSON.stringify(s.nav), s.seasonal, JSON.stringify(s.saved_themes), s.changes_used],
  );
}
module.exports.getSettings = getSettings;
module.exports.saveSettings = saveSettings;
