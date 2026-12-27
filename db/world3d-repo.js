// 3D в БД: аватары и комнаты. Чужую комнату можно посмотреть, только если вы друзья и хозяин разрешил гостей.
const { pool } = require('./pool');
const W = require('../world3d');
const P = require('../progression');

const q = (text, params) => pool.query(text, params);

// фото аватара: только признаки и версия (сам снимок — отдельным запросом)
const photoOf = (r) => (r.photo_v ? { v: Math.floor(new Date(r.photo_v).getTime() / 1000).toString(36), portrait: r.portrait, face3d: r.face3d } : null);
const PHOTO_COLS = 'ph.updated_at AS photo_v, ph.portrait, ph.face3d';
async function avatar(userId) {
  const r = (await q(`SELECT a.config, u.handle, u.xp, ${PHOTO_COLS} FROM users u LEFT JOIN avatars3d a ON a.user_id = u.id LEFT JOIN avatar_photos ph ON ph.user_id = u.id WHERE u.id = $1`, [userId])).rows[0];
  if (!r) return null;
  const level = P.levelFor(r.xp || 0);
  return { handle: r.handle, config: { ...W.DEFAULT_AVATAR, ...(r.config || {}) }, saved: !!r.config, level, aura: W.aura(level), photo: photoOf(r) };
}
async function avatarByHandle(handle) {
  const id = (await q('SELECT id FROM users WHERE lower(handle) = lower($1)', [String(handle).slice(0, 40)])).rows[0]?.id;
  return id ? avatar(id) : null;
}
// Сохранённые 3D-аватары нескольких людей сразу (для портретов в чате и списках)
async function avatarsByHandles(handles) {
  const rows = (await q(`SELECT u.handle, u.xp, a.config, ${PHOTO_COLS} FROM users u LEFT JOIN avatars3d a ON a.user_id = u.id LEFT JOIN avatar_photos ph ON ph.user_id = u.id
    WHERE lower(u.handle) = ANY($1::text[]) AND (a.user_id IS NOT NULL OR ph.user_id IS NOT NULL)`,
    [handles.map((h) => String(h).toLowerCase().slice(0, 40))])).rows;
  return Object.fromEntries(rows.map((r) => { const level = P.levelFor(r.xp || 0); return [r.handle, { config: { ...W.DEFAULT_AVATAR, ...(r.config || {}) }, aura: W.aura(level), photo: photoOf(r) }]; }));
}
const saveAvatar = (userId, config) => q(`INSERT INTO avatars3d (user_id, config) VALUES ($1, $2)
  ON CONFLICT (user_id) DO UPDATE SET config = EXCLUDED.config, updated_at = now()`, [userId, JSON.stringify(config)]);

async function room(userId, topic) {
  const r = (await q('SELECT items, visibility FROM rooms3d WHERE user_id = $1 AND topic = $2', [userId, topic])).rows[0];
  return { topic, scene: W.sceneFor(topic), items: r?.items || [], visibility: r?.visibility || 'friends' };
}
const saveRoom = (userId, topic, items, visibility) => q(`INSERT INTO rooms3d (user_id, topic, items, visibility) VALUES ($1, $2, $3, $4)
  ON CONFLICT (user_id, topic) DO UPDATE SET items = EXCLUDED.items, visibility = EXCLUDED.visibility, updated_at = now()`, [userId, topic, JSON.stringify(items), visibility]);
async function myRooms(userId) {
  return (await q("SELECT topic, jsonb_array_length(items) AS items FROM rooms3d WHERE user_id = $1 ORDER BY updated_at DESC", [userId])).rows;
}
// Комната друга: только если дружба принята и хозяин не закрыл комнату
async function friendRoom(viewerId, handle, topic) {
  const owner = (await q(`SELECT u.id FROM users u JOIN friendships f ON f.status = 'accepted'
      AND ((f.requester_id = u.id AND f.addressee_id = $1) OR (f.addressee_id = u.id AND f.requester_id = $1))
    WHERE lower(u.handle) = lower($2)`, [viewerId, String(handle).slice(0, 40)])).rows[0]?.id;
  if (!owner) return null;
  const r = (await q("SELECT items FROM rooms3d WHERE user_id = $1 AND topic = $2 AND visibility = 'friends'", [owner, topic])).rows[0];
  if (!r) return null;
  return { topic, scene: W.sceneFor(topic), items: r.items, owner: await avatar(owner) };
}
// Комнаты друзей, куда можно зайти
async function friendsRooms(viewerId) {
  return (await q(`SELECT u.handle, r.topic, jsonb_array_length(r.items) AS items FROM rooms3d r JOIN users u ON u.id = r.user_id
    WHERE r.visibility = 'friends' AND jsonb_array_length(r.items) > 0 AND r.user_id IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
      FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id)) ORDER BY r.updated_at DESC LIMIT 30`, [viewerId])).rows;
}

const savePhoto = (userId, mime, data, portrait, face3d) => q(`INSERT INTO avatar_photos (user_id, mime, data, portrait, face3d) VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (user_id) DO UPDATE SET mime = $2, data = $3, portrait = $4, face3d = $5, updated_at = now()`, [userId, mime, data, portrait, face3d]);
async function photoSettings(userId, portrait, face3d) {
  return (await q('UPDATE avatar_photos SET portrait = $2, face3d = $3, updated_at = now() WHERE user_id = $1', [userId, portrait, face3d])).rowCount === 1;
}
const deletePhoto = (userId) => q('DELETE FROM avatar_photos WHERE user_id = $1', [userId]);
async function photoByHandle(handle) {
  return (await q('SELECT ph.mime, ph.data FROM avatar_photos ph JOIN users u ON u.id = ph.user_id WHERE lower(u.handle) = lower($1)', [String(handle).slice(0, 40)])).rows[0] || null;
}

// «Мой мир»: постройки на участке
async function plot(userId) {
  const r = (await q('SELECT parts, updated_at, visibility FROM plots WHERE user_id = $1', [userId])).rows[0];
  return r ? { parts: r.parts, updated_at: r.parts ? r.updated_at : null, visibility: r.visibility } : { parts: null, updated_at: null, visibility: 'friends' };
}
const savePlot = (userId, parts) => q(`INSERT INTO plots (user_id, parts) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET parts = EXCLUDED.parts, updated_at = now()`, [userId, JSON.stringify(parts)]);
const setPlotVisibility = (userId, v) => q(`INSERT INTO plots (user_id, parts, visibility) VALUES ($1, NULL, $2) ON CONFLICT (user_id) DO UPDATE SET visibility = EXCLUDED.visibility`, [userId, v]);
// «семья» — те, кого хозяин сам добавил в «Близкие» с ником на платформе
async function isFamily(ownerId, handle) {
  return (await q('SELECT 1 FROM close_people WHERE owner_id = $1 AND lower(handle) = lower($2) LIMIT 1', [ownerId, String(handle || '')])).rowCount > 0;
}
// кого можно позвать к себе: друзья и люди из моих «Близких», у которых есть аккаунт
async function inviteCandidates(userId) {
  return (await q(`SELECT u.id, u.handle FROM users u WHERE u.id <> $1 AND (
      u.id IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id))
      OR lower(u.handle) IN (SELECT lower(handle) FROM close_people WHERE owner_id = $1 AND handle IS NOT NULL))
    ORDER BY u.handle LIMIT 100`, [userId])).rows;
}
// к кому можно в гости: друзья и те, у кого я в «Близких» (доступ потом проверяется по каждому)
async function visitCandidates(userId, handle) {
  return (await q(`SELECT u.id, u.handle FROM users u WHERE u.id <> $1 AND (
      u.id IN (SELECT CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END FROM friendships f WHERE f.status = 'accepted' AND $1 IN (f.requester_id, f.addressee_id))
      OR u.id IN (SELECT owner_id FROM close_people WHERE lower(handle) = lower($2)))
    ORDER BY u.handle LIMIT 100`, [userId, handle])).rows;
}

module.exports = { plot, savePlot, setPlotVisibility, isFamily, visitCandidates, inviteCandidates, savePhoto, photoSettings, deletePhoto, photoByHandle, avatar, avatarByHandle, avatarsByHandles, saveAvatar, room, saveRoom, myRooms, friendRoom, friendsRooms };
