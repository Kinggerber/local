// «Команда» в БД: команды, участники, приглашения, рабочие статусы.
const { pool } = require('./pool');
const T = require('../teams');
const q = (text, params) => pool.query(text, params);
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));

async function create(userId, t) {
  for (let i = 0; i < 5; i++) {
    try {
      const id = (await q('INSERT INTO teams (name, emoji, owner_id, join_code) VALUES ($1, $2, $3, $4) RETURNING id', [t.name, t.emoji, userId, T.code()])).rows[0].id;
      await q("INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'owner')", [id, userId]);
      return id;
    } catch (e) { if (e.code !== '23505') throw e; } // совпал код — ещё раз
  }
  throw new Error('не удалось создать код команды');
}
async function count(userId) { return (await q('SELECT count(*)::int AS n FROM team_members WHERE user_id = $1', [userId])).rows[0].n; }
async function mine(userId) {
  return (await q(`SELECT t.id, t.name, t.emoji, m.role, (SELECT count(*)::int FROM team_members x WHERE x.team_id = t.id) AS members
    FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = $1 ORDER BY t.created_at`, [userId])).rows;
}
async function role(teamId, userId) { return isId(teamId) ? (await q('SELECT role FROM team_members WHERE team_id = $1 AND user_id = $2', [teamId, userId])).rows[0]?.role || null : null; }
async function team(teamId) { return isId(teamId) ? (await q('SELECT t.*, u.tier AS owner_tier FROM teams t JOIN users u ON u.id = t.owner_id WHERE t.id = $1', [teamId])).rows[0] || null : null; }
async function members(teamId) {
  return (await q(`SELECT u.id, u.handle, m.role, p.avatar_emoji, p.avatar_color FROM team_members m JOIN users u ON u.id = m.user_id
    LEFT JOIN profiles p ON p.user_id = u.id WHERE m.team_id = $1 ORDER BY (m.role = 'owner') DESC, (m.role = 'admin') DESC, u.handle`, [teamId])).rows;
}
async function memberIds(teamId) { return (await q('SELECT user_id FROM team_members WHERE team_id = $1', [teamId])).rows.map((r) => r.user_id); }
// все, с кем человек в одной команде (кому сообщать о его статусе)
async function teammates(userId) {
  return (await q('SELECT DISTINCT b.user_id FROM team_members a JOIN team_members b ON b.team_id = a.team_id WHERE a.user_id = $1 AND b.user_id <> $1', [userId])).rows.map((r) => r.user_id);
}
async function invite(teamId, userId, by) {
  if (await role(teamId, userId)) return { error: 'Уже в команде' };
  await q('INSERT INTO team_invites (team_id, user_id, invited_by) VALUES ($1, $2, $3) ON CONFLICT (team_id, user_id) DO UPDATE SET created_at = now(), invited_by = $3', [teamId, userId, by]);
  return { ok: true };
}
async function invites(userId) {
  return (await q(`SELECT t.id, t.name, t.emoji, u.handle AS by FROM team_invites i JOIN teams t ON t.id = i.team_id LEFT JOIN users u ON u.id = i.invited_by
    WHERE i.user_id = $1 ORDER BY i.created_at DESC`, [userId])).rows;
}
async function dropInvite(teamId, userId) { return (await q('DELETE FROM team_invites WHERE team_id = $1 AND user_id = $2', [teamId, userId])).rowCount === 1; }
async function size(teamId) { return (await q('SELECT count(*)::int AS n FROM team_members WHERE team_id = $1', [teamId])).rows[0].n; }
const add = (teamId, userId) => q("INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING", [teamId, userId]);
async function byCode(code) { return (await q('SELECT id FROM teams WHERE join_code = $1', [String(code || '').trim().toUpperCase().slice(0, 12)])).rows[0]?.id || null; }
const remove = (teamId, userId) => q("DELETE FROM team_members WHERE team_id = $1 AND user_id = $2 AND role <> 'owner'", [teamId, userId]);
const setRole = (teamId, userId, r) => q("UPDATE team_members SET role = $3 WHERE team_id = $1 AND user_id = $2 AND role <> 'owner'", [teamId, userId, r]);
const newCode = (teamId) => q('UPDATE teams SET join_code = $2 WHERE id = $1', [teamId, T.code()]);
const destroy = (teamId) => q('DELETE FROM teams WHERE id = $1', [teamId]);

async function status(userId) { return (await q('SELECT status, text, until, tz FROM work_status WHERE user_id = $1', [userId])).rows[0] || null; }
async function statuses(ids) {
  if (!ids.length) return {};
  return Object.fromEntries((await q('SELECT user_id, status, text, until, tz FROM work_status WHERE user_id = ANY($1::uuid[])', [ids])).rows.map((r) => [r.user_id, r]));
}
const setStatus = (userId, s) => q(`INSERT INTO work_status (user_id, status, text, until, tz) VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (user_id) DO UPDATE SET status = $2, text = $3, until = $4, tz = COALESCE($5, work_status.tz), updated_at = now()`, [userId, s.status, s.text, s.until, s.tz]);

module.exports = { create, count, mine, role, team, members, memberIds, teammates, invite, invites, dropInvite, size, add, byCode, remove, setRole, newCode, destroy, status, statuses, setStatus, isId };
