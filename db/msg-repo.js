// Мессенджер в БД: диалоги и группы, участники, сообщения, реакции, закреплённые, файлы, приватность и блокировки.
// Каждая выборка — только для участника чата (проверка в server.js через membership).
const { pool } = require('./pool');
const M = require('../messenger');

const q = (text, params) => pool.query(text, params);

// ---------- чаты ----------
async function ensureDm(a, b) {
  const key = M.dmKey(a, b);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    let id = (await c.query('SELECT id FROM conversations WHERE dm_key = $1', [key])).rows[0]?.id;
    if (!id) {
      id = (await c.query("INSERT INTO conversations (kind, dm_key, created_by) VALUES ('dm', $1, $2) ON CONFLICT (dm_key) DO NOTHING RETURNING id", [key, a])).rows[0]?.id
        || (await c.query('SELECT id FROM conversations WHERE dm_key = $1', [key])).rows[0].id;
      await c.query("INSERT INTO conv_members (conv_id, user_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING", [id, a, b]);
    }
    await c.query('COMMIT');
    return id;
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
async function dmExists(a, b) { return !!(await q('SELECT 1 FROM conversations WHERE dm_key = $1', [M.dmKey(a, b)])).rows[0]; }
async function createGroup(ownerId, { title, emoji }, memberIds) {
  const id = (await q("INSERT INTO conversations (kind, title, emoji, created_by) VALUES ('group', $1, $2, $3) RETURNING id", [title, emoji, ownerId])).rows[0].id;
  await q("INSERT INTO conv_members (conv_id, user_id, role) VALUES ($1, $2, 'owner')", [id, ownerId]);
  for (const u of memberIds) await q('INSERT INTO conv_members (conv_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, u]);
  return id;
}
async function conversation(id) { return (await q('SELECT id, kind, title, emoji, created_at FROM conversations WHERE id = $1', [id])).rows[0] || null; }
async function membership(convId, userId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(convId))) return null;
  return (await q('SELECT role, muted, pinned, last_read_id FROM conv_members WHERE conv_id = $1 AND user_id = $2', [convId, userId])).rows[0] || null;
}
async function memberIds(convId) { return (await q('SELECT user_id FROM conv_members WHERE conv_id = $1', [convId])).rows.map((r) => r.user_id); }
async function members(convId) {
  return (await q(`SELECT u.id, u.handle, m.role, m.last_read_id, m.joined_at FROM conv_members m JOIN users u ON u.id = m.user_id
    WHERE m.conv_id = $1 ORDER BY m.role = 'owner' DESC, m.role = 'admin' DESC, u.handle`, [convId])).rows;
}
// список чатов: последнее сообщение, непрочитанные, собеседник (в личке), закреплённые сверху
async function chats(userId) {
  const rows = (await q(`SELECT c.id, c.kind, c.title, c.emoji, c.last_msg_at, me.muted, me.pinned, me.last_read_id,
      (SELECT count(*)::int FROM conv_members x WHERE x.conv_id = c.id) AS members,
      (SELECT count(*)::int FROM messages m WHERE m.conv_id = c.id AND m.id > me.last_read_id AND m.sender_id IS DISTINCT FROM $1 AND m.deleted_at IS NULL AND m.kind <> 'system') AS unread,
      lm.id AS last_id, lm.text AS last_text, lm.enc AS last_enc, led.pub AS last_pub, lm.kind AS last_kind, lm.file_id AS last_file, lm.deleted_at AS last_deleted, lm.created_at AS last_at, lu.handle AS last_from, lm.sender_id AS last_sender,
      ou.id AS peer_id, ou.handle AS peer_handle
    FROM conv_members me JOIN conversations c ON c.id = me.conv_id
    LEFT JOIN LATERAL (SELECT * FROM messages m WHERE m.conv_id = c.id ORDER BY m.id DESC LIMIT 1) lm ON true
    LEFT JOIN users lu ON lu.id = lm.sender_id
    LEFT JOIN e2e_devices led ON led.id = (lm.enc->>'dev')::uuid
    LEFT JOIN LATERAL (SELECT u.id, u.handle FROM conv_members o JOIN users u ON u.id = o.user_id WHERE c.kind = 'dm' AND o.conv_id = c.id AND o.user_id <> $1 LIMIT 1) ou ON true
    WHERE me.user_id = $1 AND c.kind <> 'archive' ORDER BY me.pinned DESC, c.last_msg_at DESC LIMIT 300`, [userId])).rows;
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.kind === 'dm' ? r.peer_handle || 'Удалённый аккаунт' : r.title, emoji: r.kind === 'dm' ? null : r.emoji, peer: r.peer_handle || null,
    muted: r.muted, pinned: r.pinned, unread: r.unread, members: r.members, lastAt: r.last_at || r.last_msg_at,
    last: r.last_id ? { text: M.preview({ text: r.last_text, enc: r.last_enc, kind: r.last_kind, file_id: r.last_file, deleted_at: r.last_deleted }), enc: r.last_deleted ? null : r.last_enc || null, encPub: r.last_pub || null, id: Number(r.last_id), from: r.last_from, mine: r.last_sender === userId } : null }));
}
async function unreadTotal(userId) {
  return (await q(`SELECT coalesce(sum((SELECT count(*) FROM messages m WHERE m.conv_id = me.conv_id AND m.id > me.last_read_id AND m.sender_id IS DISTINCT FROM $1 AND m.deleted_at IS NULL AND m.kind <> 'system')), 0)::int AS n
    FROM conv_members me WHERE me.user_id = $1 AND NOT me.muted`, [userId])).rows[0].n;
}

// ---------- сообщения ----------
const MSG_COLS = `m.id, m.conv_id, m.sender_id, u.handle AS sender, m.kind, m.text, m.enc, ed.pub AS enc_pub, m.reply_to, m.file_id, m.forwarded, m.client_id, m.edited_at, m.deleted_at, m.created_at`;
// ключ устройства отправителя — чтобы получатель расшифровал без лишнего запроса
const ED = `LEFT JOIN e2e_devices ed ON ed.id = (m.enc->>'dev')::uuid`;
function shape(rows, reactions, replies, viewerId) {
  return rows.map((m) => ({
    id: Number(m.id), conv: m.conv_id, from: m.sender || null, fromId: m.sender_id, mine: m.sender_id === viewerId, kind: m.kind,
    text: m.deleted_at ? '' : m.text, enc: m.deleted_at ? null : m.enc || null, encPub: m.deleted_at || !m.enc ? null : m.enc_pub || null, file: m.deleted_at ? null : m.file_id, forwarded: m.forwarded, edited: !!m.edited_at, deleted: !!m.deleted_at, at: m.created_at, clientId: m.client_id,
    reply: m.reply_to ? replies.get(Number(m.reply_to)) || { id: Number(m.reply_to), deleted: true } : null,
    reactions: Object.entries((reactions.get(Number(m.id)) || []).reduce((a, r) => { const e = (a[r.emoji] ||= { count: 0, mine: false, users: [] }); e.count++; e.users.push(r.user_id); if (r.user_id === viewerId) e.mine = true; return a; }, {})).map(([emoji, v]) => ({ emoji, ...v })),
  }));
}
async function decorate(rows, viewerId) {
  const ids = rows.map((r) => r.id), rids = rows.map((r) => r.reply_to).filter(Boolean);
  const reactions = new Map();
  if (ids.length) for (const r of (await q('SELECT message_id, user_id, emoji FROM msg_reactions WHERE message_id = ANY($1::bigint[])', [ids])).rows) { const k = Number(r.message_id); if (!reactions.has(k)) reactions.set(k, []); reactions.get(k).push(r); }
  const replies = new Map();
  if (rids.length) for (const r of (await q(`SELECT m.id, m.text, m.enc, m.file_id, m.deleted_at, m.kind, u.handle FROM messages m LEFT JOIN users u ON u.id = m.sender_id ${ED} WHERE m.id = ANY($1::bigint[])`, [rids])).rows)
    replies.set(Number(r.id), { id: Number(r.id), from: r.handle, text: r.enc ? '' : M.preview({ text: r.text, file_id: r.file_id, deleted_at: r.deleted_at, kind: r.kind }), enc: !!r.enc, deleted: !!r.deleted_at });
  return shape(rows, reactions, replies, viewerId);
}
async function messages(convId, viewerId, { before = null, limit = 50 } = {}) {
  const rows = (await q(`SELECT ${MSG_COLS} FROM messages m LEFT JOIN users u ON u.id = m.sender_id ${ED}
    WHERE m.conv_id = $1 ${before ? 'AND m.id < $3' : ''} ORDER BY m.id DESC LIMIT $2`, before ? [convId, limit, before] : [convId, limit])).rows.reverse();
  return decorate(rows, viewerId);
}
async function message(id) {
  if (!/^\d{1,18}$/.test(String(id))) return null;
  return (await q(`SELECT ${MSG_COLS} FROM messages m LEFT JOIN users u ON u.id = m.sender_id ${ED} WHERE m.id = $1`, [id])).rows[0] || null;
}
async function one(id, viewerId) { const m = await message(id); return m ? (await decorate([m], viewerId))[0] : null; }
async function send(convId, userId, { text, enc = null, replyTo = null, fileId = null, forwarded = null, clientId = null, kind = 'text' }) {
  if (clientId) { const dup = (await q('SELECT id FROM messages WHERE sender_id = $1 AND client_id = $2', [userId, clientId])).rows[0]; if (dup) return { id: Number(dup.id), duplicate: true }; }
  if (replyTo && !(await q('SELECT 1 FROM messages WHERE id = $1 AND conv_id = $2', [replyTo, convId])).rows[0]) replyTo = null;
  const id = Number((await q('INSERT INTO messages (conv_id, sender_id, kind, text, enc, reply_to, file_id, forwarded, client_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
    [convId, userId, kind, text, enc, replyTo, fileId, forwarded, clientId])).rows[0].id);
  await q('UPDATE conversations SET last_msg_at = now() WHERE id = $1', [convId]);
  if (kind !== 'system') await q('UPDATE conv_members SET last_read_id = GREATEST(last_read_id, $3) WHERE conv_id = $1 AND user_id = $2', [convId, userId, id]); // своё — прочитано
  return { id };
}
const edit = (id, text, enc = null) => q('UPDATE messages SET text = $2, enc = $3, edited_at = now() WHERE id = $1', [id, text, enc]);
const remove = (id) => q("UPDATE messages SET deleted_at = now(), text = '', enc = NULL, file_id = NULL WHERE id = $1", [id]);
async function react(id, userId, emoji) {
  const cur = (await q('SELECT emoji FROM msg_reactions WHERE message_id = $1 AND user_id = $2', [id, userId])).rows[0]?.emoji;
  if (cur === emoji) await q('DELETE FROM msg_reactions WHERE message_id = $1 AND user_id = $2', [id, userId]);
  else await q('INSERT INTO msg_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji', [id, userId, emoji]);
}
async function markRead(convId, userId, lastId) {
  return (await q('UPDATE conv_members SET last_read_id = $3 WHERE conv_id = $1 AND user_id = $2 AND last_read_id < $3 AND $3 <= (SELECT coalesce(max(id), 0) FROM messages WHERE conv_id = $1) RETURNING last_read_id', [convId, userId, lastId])).rowCount > 0;
}
async function search(userId, text, convId = null) {
  const like = '%' + String(text).replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  const rows = (await q(`SELECT ${MSG_COLS} FROM messages m JOIN conv_members me ON me.conv_id = m.conv_id AND me.user_id = $1 LEFT JOIN users u ON u.id = m.sender_id ${ED}
    WHERE m.deleted_at IS NULL AND m.kind = 'text' AND m.text ILIKE $2 ${convId ? 'AND m.conv_id = $3' : ''} ORDER BY m.id DESC LIMIT 50`, convId ? [userId, like, convId] : [userId, like])).rows;
  return decorate(rows, userId);
}

// ---------- закреплённые, участники, настройки чата ----------
async function pins(convId, viewerId) {
  const rows = (await q(`SELECT ${MSG_COLS} FROM conv_pins p JOIN messages m ON m.id = p.message_id LEFT JOIN users u ON u.id = m.sender_id ${ED} WHERE p.conv_id = $1 AND m.deleted_at IS NULL ORDER BY p.pinned_at DESC`, [convId])).rows;
  return decorate(rows, viewerId);
}
const countPins = async (convId) => (await q('SELECT count(*)::int AS n FROM conv_pins WHERE conv_id = $1', [convId])).rows[0].n;
const pin = (convId, id) => q('INSERT INTO conv_pins (conv_id, message_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [convId, id]);
const unpin = (convId, id) => q('DELETE FROM conv_pins WHERE conv_id = $1 AND message_id = $2', [convId, id]);
const addMember = (convId, userId) => q('INSERT INTO conv_members (conv_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [convId, userId]);
async function removeMember(convId, userId) {
  await q('DELETE FROM conv_members WHERE conv_id = $1 AND user_id = $2', [convId, userId]);
  // владелец ушёл — владельцем становится самый давний участник; никого не осталось — группа удаляется
  const left = (await q('SELECT user_id, role FROM conv_members WHERE conv_id = $1 ORDER BY joined_at', [convId])).rows;
  if (!left.length) return q('DELETE FROM conversations WHERE id = $1', [convId]);
  if (!left.some((x) => x.role === 'owner')) await q("UPDATE conv_members SET role = 'owner' WHERE conv_id = $1 AND user_id = $2", [convId, left[0].user_id]);
}
const setRole = (convId, userId, role) => q('UPDATE conv_members SET role = $3 WHERE conv_id = $1 AND user_id = $2', [convId, userId, role]);
const rename = (convId, title, emoji) => q('UPDATE conversations SET title = $2, emoji = $3 WHERE id = $1', [convId, title, emoji]);
const setFlag = (convId, userId, flag, on) => q(`UPDATE conv_members SET ${flag === 'muted' ? 'muted' : 'pinned'} = $3 WHERE conv_id = $1 AND user_id = $2`, [convId, userId, !!on]);
async function groupsCreatedToday(userId) { return (await q("SELECT count(*)::int AS n FROM conversations WHERE created_by = $1 AND kind = 'group' AND created_at > now() - interval '1 day'", [userId])).rows[0].n; }

// ---------- файлы ----------
async function saveFile(convId, ownerId, mime, data, encrypted = false) { return (await q('INSERT INTO msg_files (conv_id, owner_id, mime, data, encrypted) VALUES ($1, $2, $3, $4, $5) RETURNING id', [convId, ownerId, mime, data, encrypted])).rows[0].id; }
async function file(id, userId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  return (await q('SELECT f.mime, f.data, f.conv_id, f.owner_id, f.encrypted FROM msg_files f JOIN conv_members m ON m.conv_id = f.conv_id AND m.user_id = $2 WHERE f.id = $1', [id, userId])).rows[0] || null;
}

// ---------- приватность и блокировки ----------
async function privacy(userId) { return (await q('SELECT dm_from FROM msg_privacy WHERE user_id = $1', [userId])).rows[0]?.dm_from || 'all'; }
const setPrivacy = (userId, dmFrom) => q('INSERT INTO msg_privacy (user_id, dm_from) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET dm_from = EXCLUDED.dm_from', [userId, dmFrom]);
const block = (userId, blockedId) => q('INSERT INTO user_blocks (user_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, blockedId]);
const unblock = (userId, blockedId) => q('DELETE FROM user_blocks WHERE user_id = $1 AND blocked_id = $2', [userId, blockedId]);
async function blockedEither(a, b) { return !!(await q('SELECT 1 FROM user_blocks WHERE (user_id = $1 AND blocked_id = $2) OR (user_id = $2 AND blocked_id = $1)', [a, b])).rows[0]; }
async function blockedByMe(userId, otherId) { return !!(await q('SELECT 1 FROM user_blocks WHERE user_id = $1 AND blocked_id = $2', [userId, otherId])).rows[0]; }
// кого человек заблокировал — их комментарии в каналах ему не показываются
const blockedIds = async (userId) => (await q('SELECT blocked_id FROM user_blocks WHERE user_id = $1', [userId])).rows.map((r) => r.blocked_id);
async function blocks(userId) { return (await q('SELECT u.handle FROM user_blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = $1 ORDER BY b.created_at DESC', [userId])).rows.map((r) => r.handle); }

// ---------- устройства для сквозного шифрования ----------
async function devices(userIds) {
  return (await q('SELECT id, user_id, pub, label, revoked_at, created_at, last_seen_at FROM e2e_devices WHERE user_id = ANY($1::uuid[]) ORDER BY created_at', [userIds])).rows
    .map((d) => ({ id: d.id, user: d.user_id, pub: d.pub, label: d.label, revoked: !!d.revoked_at, created: d.created_at, seen: d.last_seen_at }));
}
const activeDeviceIds = async (userIds) => new Set((await q('SELECT id FROM e2e_devices WHERE user_id = ANY($1::uuid[]) AND revoked_at IS NULL', [userIds])).rows.map((r) => r.id));
async function addDevice(userId, pub, label) {
  const cur = (await q('SELECT id, revoked_at FROM e2e_devices WHERE user_id = $1 AND pub = $2', [userId, pub])).rows[0];
  if (cur) { if (!cur.revoked_at) await q('UPDATE e2e_devices SET last_seen_at = now() WHERE id = $1', [cur.id]); return { id: cur.id, revoked: !!cur.revoked_at, existed: true }; }
  return { id: (await q('INSERT INTO e2e_devices (user_id, pub, label) VALUES ($1, $2, $3) RETURNING id', [userId, pub, label])).rows[0].id };
}
const countDevices = async (userId) => (await q('SELECT count(*)::int AS n FROM e2e_devices WHERE user_id = $1 AND revoked_at IS NULL', [userId])).rows[0].n;
const revokeDevice = async (userId, id) => (await q('UPDATE e2e_devices SET revoked_at = now() WHERE user_id = $1 AND id = $2 AND revoked_at IS NULL', [userId, id])).rowCount > 0;
// с кем у человека есть личные диалоги — им сообщаем, что его набор устройств изменился
const dmPeers = async (userId) => (await q(`SELECT DISTINCT o.user_id FROM conv_members me JOIN conversations c ON c.id = me.conv_id AND c.kind = 'dm' JOIN conv_members o ON o.conv_id = c.id AND o.user_id <> me.user_id WHERE me.user_id = $1`, [userId])).rows.map((r) => r.user_id);

// ---- перенесённые чаты (архивы): только владелец, всё содержимое зашифровано в браузере ----
async function createArchive(userId, akey, ameta) {
  const id = (await q(`INSERT INTO conversations (kind, created_by, akey, ameta) VALUES ('archive', $1, $2, $3) RETURNING id`, [userId, akey, ameta])).rows[0].id;
  await q(`INSERT INTO conv_members (conv_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, userId]);
  return id;
}
async function archives(userId) {
  return (await q(`SELECT c.id, c.akey, c.ameta, c.created_at,
      (SELECT count(*)::int FROM messages m WHERE m.conv_id = c.id) AS messages,
      (SELECT coalesce(sum(octet_length(f.data)), 0)::bigint FROM msg_files f WHERE f.conv_id = c.id) AS bytes
    FROM conv_members me JOIN conversations c ON c.id = me.conv_id WHERE me.user_id = $1 AND c.kind = 'archive' ORDER BY c.created_at DESC`, [userId])).rows
    .map((r) => ({ id: r.id, akey: r.akey, ameta: r.ameta, at: r.created_at, messages: r.messages, bytes: Number(r.bytes) }));
}
async function archiveTotals(userId) {
  const r = (await q(`SELECT count(DISTINCT c.id)::int AS archives,
      (SELECT count(*)::int FROM messages m JOIN conversations c2 ON c2.id = m.conv_id WHERE c2.created_by = $1 AND c2.kind = 'archive') AS messages,
      (SELECT coalesce(sum(octet_length(f.data)), 0)::bigint FROM msg_files f JOIN conversations c3 ON c3.id = f.conv_id WHERE c3.created_by = $1 AND c3.kind = 'archive') AS bytes
    FROM conversations c WHERE c.created_by = $1 AND c.kind = 'archive'`, [userId])).rows[0];
  return { archives: r.archives, messages: r.messages, bytes: Number(r.bytes) };
}
// пачка сообщений по порядку: items = [{ system, enc, file }]
async function archiveAppend(convId, userId, items) {
  if (!items.length) return 0;
  const r = await q(`INSERT INTO messages (conv_id, sender_id, kind, enc, file_id)
    SELECT $1, $2, x.kind, x.enc, x.file FROM unnest($3::text[], $4::jsonb[], $5::uuid[]) WITH ORDINALITY AS x(kind, enc, file, n) ORDER BY x.n`,
  [convId, userId, items.map((m) => (m.system ? 'system' : 'text')), items.map((m) => JSON.stringify(m.enc)), items.map((m) => m.file || null)]);
  await q('UPDATE conversations SET last_msg_at = now() WHERE id = $1', [convId]);
  return r.rowCount;
}
const setArchiveKey = (convId, akey) => q(`UPDATE conversations SET akey = $2 WHERE id = $1 AND kind = 'archive'`, [convId, akey]);
const setArchiveMeta = (convId, ameta) => q(`UPDATE conversations SET ameta = $2 WHERE id = $1 AND kind = 'archive'`, [convId, ameta]);
const deleteArchive = async (convId) => (await q(`DELETE FROM conversations WHERE id = $1 AND kind = 'archive'`, [convId])).rowCount > 0;
const deleteArchivesOf = (userId) => q(`DELETE FROM conversations WHERE created_by = $1 AND kind = 'archive'`, [userId]);

module.exports = { createArchive, archives, archiveTotals, archiveAppend, setArchiveKey, setArchiveMeta, deleteArchive, deleteArchivesOf, blockedIds, devices, activeDeviceIds, addDevice, countDevices, revokeDevice, dmPeers, ensureDm, dmExists, createGroup, conversation, membership, memberIds, members, chats, unreadTotal, messages, message, one, send, edit, remove, react, markRead, search,
  pins, countPins, pin, unpin, addMember, removeMember, setRole, rename, setFlag, groupsCreatedToday, saveFile, file, privacy, setPrivacy, block, unblock, blockedEither, blockedByMe, blocks };
