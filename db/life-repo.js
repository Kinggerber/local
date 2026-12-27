// «Персонаж = я» в БД: профиль жизни, события, пары. Чужие данные отсюда не отдаются — только свои (и публичная часть в город).
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

async function profile(userId) { return (await q('SELECT data FROM life_profiles WHERE user_id = $1', [userId])).rows[0]?.data || null; }
const saveProfile = (userId, data) => q(`INSERT INTO life_profiles (user_id, data) VALUES ($1, $2)
  ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [userId, JSON.stringify(data)]);
async function events(userId) { return (await q('SELECT id, data FROM life_events WHERE user_id = $1 ORDER BY id', [userId])).rows.map((r) => ({ id: r.id, ...r.data })); }
async function countEvents(userId) { return (await q('SELECT count(*)::int AS n FROM life_events WHERE user_id = $1', [userId])).rows[0].n; }
async function addEvent(userId, data) { return (await q('INSERT INTO life_events (user_id, data) VALUES ($1, $2) RETURNING id', [userId, JSON.stringify(data)])).rows[0].id; }
async function removeEvent(userId, id) { return (await q('DELETE FROM life_events WHERE user_id = $1 AND id = $2', [userId, id])).rowCount > 0; }
// пара пользователя: с кем, подтверждена ли, кто предложил
async function partner(userId) {
  const r = (await q(`SELECT p.a, p.b, p.status, ua.handle AS a_handle, ub.handle AS b_handle FROM life_partners p
    JOIN users ua ON ua.id = p.a JOIN users ub ON ub.id = p.b WHERE p.a = $1 OR p.b = $1 ORDER BY p.status = 'accepted' DESC, p.created_at DESC LIMIT 1`, [userId])).rows[0];
  if (!r) return null;
  const mine = r.a === userId;
  return { id: mine ? r.b : r.a, handle: mine ? r.b_handle : r.a_handle, status: r.status, incoming: !mine && r.status === 'pending', proposer: r.a };
}
async function propose(a, b) {
  await q("DELETE FROM life_partners WHERE (a = $1 OR b = $1) AND status = 'pending'", [a]);
  await q("INSERT INTO life_partners (a, b) VALUES ($1, $2) ON CONFLICT DO NOTHING", [a, b]);
}
const accept = async (b, a) => (await q("UPDATE life_partners SET status = 'accepted' WHERE a = $1 AND b = $2 AND status = 'pending'", [a, b])).rowCount > 0;
const endPartner = (userId) => q('DELETE FROM life_partners WHERE a = $1 OR b = $1', [userId]);
// публичные персонажи города этой страны (только те, кто разрешил «другие видят мою жизнь»)
async function publicInCountry(country, limit = 100) {
  return (await q(`SELECT u.id, u.handle, p.data FROM life_profiles p JOIN users u ON u.id = p.user_id
    WHERE (p.data->'consent'->>'public')::boolean = true AND p.data->>'country' = $1 ORDER BY p.updated_at DESC LIMIT $2`, [country, limit])).rows;
}
async function wipe(userId) {
  await q('DELETE FROM life_events WHERE user_id = $1', [userId]);
  await q('DELETE FROM life_partners WHERE a = $1 OR b = $1', [userId]);
  await q('DELETE FROM life_profiles WHERE user_id = $1', [userId]);
}

module.exports = { profile, saveProfile, events, countEvents, addEvent, removeEvent, partner, propose, accept, endPartner, publicInCountry, wipe };
