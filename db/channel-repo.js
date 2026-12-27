// Каналы в БД: каналы и подписчики, посты, просмотры, реакции, обсуждения (ветки, лайки), запреты комментировать.
const crypto = require('crypto');
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (x) => /^\d{1,18}$/.test(String(x));

// ---------- каналы ----------
const CH_COLS = `c.id, c.handle, c.title, c.about, c.emoji, c.public, c.comments_on, c.owner_id, c.invite_code, c.created_at,
  (SELECT count(*)::int FROM channel_members x WHERE x.channel_id = c.id) AS subscribers`;
async function create(ownerId, ch) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const id = (await c.query('INSERT INTO channels (handle, title, about, emoji, public, comments_on, owner_id, invite_code) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [ch.handle, ch.title, ch.about || '', ch.emoji || '📢', ch.public !== false, ch.comments_on !== false, ownerId, crypto.randomBytes(9).toString('base64url')])).rows[0].id;
    await c.query("INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1, $2, 'owner')", [id, ownerId]);
    await c.query('COMMIT');
    return id;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
const handleTaken = async (h) => !!(await q('SELECT 1 FROM channels WHERE handle = $1', [h])).rows[0];
const ownedCount = async (userId) => (await q('SELECT count(*)::int AS n FROM channels WHERE owner_id = $1', [userId])).rows[0].n;
async function byHandle(h) { return (await q(`SELECT ${CH_COLS} FROM channels c WHERE c.handle = $1`, [String(h).toLowerCase()])).rows[0] || null; }
async function byId(id) { return UUID.test(String(id)) ? (await q(`SELECT ${CH_COLS} FROM channels c WHERE c.id = $1`, [id])).rows[0] || null : null; }
async function byInvite(code) { return (await q(`SELECT ${CH_COLS} FROM channels c WHERE c.invite_code = $1`, [String(code).slice(0, 40)])).rows[0] || null; }
async function member(channelId, userId) { return UUID.test(String(channelId)) ? (await q('SELECT role, muted, last_read FROM channel_members WHERE channel_id = $1 AND user_id = $2', [channelId, userId])).rows[0] || null : null; }
const join = (channelId, userId) => q('INSERT INTO channel_members (channel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [channelId, userId]);
const leave = (channelId, userId) => q("DELETE FROM channel_members WHERE channel_id = $1 AND user_id = $2 AND role <> 'owner'", [channelId, userId]);
const setRole = (channelId, userId, role) => q("UPDATE channel_members SET role = $3 WHERE channel_id = $1 AND user_id = $2 AND role <> 'owner'", [channelId, userId, role]);
const setMuted = (channelId, userId, on) => q('UPDATE channel_members SET muted = $3 WHERE channel_id = $1 AND user_id = $2', [channelId, userId, !!on]);
async function update(channelId, ch) {
  const keys = Object.keys(ch).filter((k) => ['title', 'about', 'emoji', 'public', 'comments_on'].includes(k));
  if (keys.length) await q(`UPDATE channels SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`, [channelId, ...keys.map((k) => ch[k])]);
}
const newInvite = (channelId) => q('UPDATE channels SET invite_code = $2 WHERE id = $1', [channelId, crypto.randomBytes(9).toString('base64url')]);
const remove = (channelId) => q('DELETE FROM channels WHERE id = $1', [channelId]);
const memberIds = async (channelId, { notMuted = false } = {}) => (await q(`SELECT user_id FROM channel_members WHERE channel_id = $1 ${notMuted ? 'AND NOT muted' : ''}`, [channelId])).rows.map((r) => r.user_id);
const admins = async (channelId) => (await q(`SELECT u.id, u.handle, m.role FROM channel_members m JOIN users u ON u.id = m.user_id WHERE m.channel_id = $1 AND m.role IN ('owner', 'admin') ORDER BY m.role DESC, m.joined_at`, [channelId])).rows;

// мои каналы: непрочитанные посты и последний пост
async function mine(userId) {
  return (await q(`SELECT ${CH_COLS}, m.role, m.muted,
      (SELECT count(*)::int FROM channel_posts p WHERE p.channel_id = c.id AND p.id > m.last_read AND p.deleted_at IS NULL AND p.author_id IS DISTINCT FROM $1) AS unread,
      lp.text AS last_text, lp.file_id AS last_file, lp.created_at AS last_at
    FROM channel_members m JOIN channels c ON c.id = m.channel_id
    LEFT JOIN LATERAL (SELECT * FROM channel_posts p WHERE p.channel_id = c.id AND p.deleted_at IS NULL ORDER BY p.id DESC LIMIT 1) lp ON true
    WHERE m.user_id = $1 ORDER BY coalesce(lp.created_at, c.created_at) DESC LIMIT 200`, [userId])).rows;
}
// открытые каналы: поиск по адресу и названию, сначала большие
async function discover(text, userId) {
  const like = '%' + String(text || '').replace(/[\\%_]/g, (c) => '\\' + c) + '%';
  return (await q(`SELECT ${CH_COLS}, EXISTS (SELECT 1 FROM channel_members m WHERE m.channel_id = c.id AND m.user_id = $2) AS joined
    FROM channels c WHERE c.public AND (c.handle ILIKE $1 OR c.title ILIKE $1 OR c.about ILIKE $1)
    ORDER BY subscribers DESC, c.created_at DESC LIMIT 30`, [like, userId])).rows;
}
const markRead = (channelId, userId, last) => q('UPDATE channel_members SET last_read = GREATEST(last_read, $3) WHERE channel_id = $1 AND user_id = $2', [channelId, userId, last]);

// ---------- посты ----------
const POST_COLS = `p.id, p.channel_id, p.author_id, u.handle AS author, p.text, p.file_id, p.pinned, p.edited_at, p.deleted_at, p.created_at,
  (SELECT count(*)::int FROM channel_views v WHERE v.post_id = p.id) AS views,
  (SELECT count(*)::int FROM channel_comments cm WHERE cm.post_id = p.id AND cm.deleted_at IS NULL) AS comments`;
async function shapePosts(rows, viewerId) {
  const ids = rows.map((r) => r.id);
  const reacts = new Map();
  if (ids.length) for (const r of (await q('SELECT post_id, user_id, emoji FROM channel_reactions WHERE post_id = ANY($1::bigint[])', [ids])).rows) { const k = Number(r.post_id); if (!reacts.has(k)) reacts.set(k, []); reacts.get(k).push(r); }
  return rows.map((p) => ({
    id: Number(p.id), channel: p.channel_id, author: p.author, text: p.deleted_at ? '' : p.text, file: p.deleted_at ? null : p.file_id, pinned: p.pinned,
    edited: !!p.edited_at, deleted: !!p.deleted_at, at: p.created_at, views: p.views, comments: p.comments,
    reactions: Object.entries((reacts.get(Number(p.id)) || []).reduce((a, r) => { const e = (a[r.emoji] ||= { count: 0, mine: false }); e.count++; if (r.user_id === viewerId) e.mine = true; return a; }, {})).map(([emoji, v]) => ({ emoji, ...v })),
  }));
}
async function posts(channelId, viewerId, { before = null, limit = 30 } = {}) {
  const rows = (await q(`SELECT ${POST_COLS} FROM channel_posts p LEFT JOIN users u ON u.id = p.author_id
    WHERE p.channel_id = $1 AND p.deleted_at IS NULL ${before ? 'AND p.id < $3' : ''} ORDER BY p.id DESC LIMIT $2`, before ? [channelId, limit, before] : [channelId, limit])).rows.reverse();
  return shapePosts(rows, viewerId);
}
async function pinned(channelId, viewerId) {
  return shapePosts((await q(`SELECT ${POST_COLS} FROM channel_posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.channel_id = $1 AND p.pinned AND p.deleted_at IS NULL ORDER BY p.id DESC LIMIT 5`, [channelId])).rows, viewerId);
}
async function post(id) { return num(id) ? (await q(`SELECT ${POST_COLS} FROM channel_posts p LEFT JOIN users u ON u.id = p.author_id WHERE p.id = $1`, [id])).rows[0] || null : null; }
async function onePost(id, viewerId) { const p = await post(id); return p ? (await shapePosts([p], viewerId))[0] : null; }
async function addPost(channelId, authorId, text, fileId) {
  return Number((await q('INSERT INTO channel_posts (channel_id, author_id, text, file_id) VALUES ($1, $2, $3, $4) RETURNING id', [channelId, authorId, text, fileId])).rows[0].id);
}
const editPost = (id, text) => q('UPDATE channel_posts SET text = $2, edited_at = now() WHERE id = $1', [id, text]);
const deletePost = (id) => q("UPDATE channel_posts SET deleted_at = now(), text = '', file_id = NULL, pinned = false WHERE id = $1", [id]);
const pinPost = (id, on) => q('UPDATE channel_posts SET pinned = $2 WHERE id = $1', [id, !!on]);
const postsToday = async (channelId) => (await q("SELECT count(*)::int AS n FROM channel_posts WHERE channel_id = $1 AND created_at > now() - interval '1 day'", [channelId])).rows[0].n;
// просмотры: только участники, один раз на человека
const view = (ids, userId) => q('INSERT INTO channel_views (post_id, user_id) SELECT unnest($1::bigint[]), $2 ON CONFLICT DO NOTHING', [ids, userId]);
async function react(postId, userId, emoji) {
  const cur = (await q('SELECT emoji FROM channel_reactions WHERE post_id = $1 AND user_id = $2', [postId, userId])).rows[0]?.emoji;
  if (cur === emoji) await q('DELETE FROM channel_reactions WHERE post_id = $1 AND user_id = $2', [postId, userId]);
  else await q('INSERT INTO channel_reactions (post_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT (post_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji', [postId, userId, emoji]);
}
async function saveFile(channelId, mime, data) { return (await q('INSERT INTO channel_files (channel_id, mime, data) VALUES ($1, $2, $3) RETURNING id', [channelId, mime, data])).rows[0].id; }
async function file(id) { return UUID.test(String(id)) ? (await q('SELECT f.mime, f.data, f.channel_id, c.public FROM channel_files f JOIN channels c ON c.id = f.channel_id WHERE f.id = $1', [id])).rows[0] || null : null; }

// ---------- обсуждения ----------
async function comments(postId, viewerId) {
  const rows = (await q(`SELECT c.id, c.root_id, c.reply_to, c.author_id, u.handle, c.text, c.edited_at, c.deleted_at, c.created_at,
      (SELECT count(*)::int FROM channel_comment_likes l WHERE l.comment_id = c.id) AS likes,
      EXISTS (SELECT 1 FROM channel_comment_likes l WHERE l.comment_id = c.id AND l.user_id = $2) AS liked
    FROM channel_comments c LEFT JOIN users u ON u.id = c.author_id WHERE c.post_id = $1 ORDER BY c.id LIMIT 2000`, [postId, viewerId])).rows;
  return rows.map((r) => ({ id: Number(r.id), rootId: r.root_id ? Number(r.root_id) : null, replyToId: r.reply_to ? Number(r.reply_to) : null, authorId: r.author_id, from: r.handle || null,
    mine: r.author_id === viewerId, text: r.deleted_at ? '' : r.text, deleted: !!r.deleted_at, edited: !!r.edited_at, at: r.created_at, likes: r.likes, liked: r.liked }));
}
async function comment(id) { return num(id) ? (await q('SELECT c.*, p.channel_id FROM channel_comments c JOIN channel_posts p ON p.id = c.post_id WHERE c.id = $1', [id])).rows[0] || null : null; }
async function addComment(postId, authorId, text, parent) {
  const root = parent ? (parent.root_id || parent.id) : null;
  return Number((await q('INSERT INTO channel_comments (post_id, root_id, reply_to, author_id, text) VALUES ($1, $2, $3, $4, $5) RETURNING id', [postId, root, parent ? parent.id : null, authorId, text])).rows[0].id);
}
const editComment = (id, text) => q('UPDATE channel_comments SET text = $2, edited_at = now() WHERE id = $1', [id, text]);
const deleteComment = (id) => q("UPDATE channel_comments SET text = '', deleted_at = now() WHERE id = $1", [id]);
async function like(commentId, userId) {
  const had = (await q('DELETE FROM channel_comment_likes WHERE comment_id = $1 AND user_id = $2', [commentId, userId])).rowCount;
  if (!had) await q('INSERT INTO channel_comment_likes (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [commentId, userId]);
  return { liked: !had, likes: (await q('SELECT count(*)::int AS n FROM channel_comment_likes WHERE comment_id = $1', [commentId])).rows[0].n };
}
const banned = async (channelId, userId) => !!(await q('SELECT 1 FROM channel_bans WHERE channel_id = $1 AND user_id = $2', [channelId, userId])).rows[0];
const ban = (channelId, userId, on) => (on ? q('INSERT INTO channel_bans (channel_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [channelId, userId]) : q('DELETE FROM channel_bans WHERE channel_id = $1 AND user_id = $2', [channelId, userId]));

module.exports = { create, handleTaken, ownedCount, byHandle, byId, byInvite, member, join, leave, setRole, setMuted, update, newInvite, remove, memberIds, admins, mine, discover, markRead,
  posts, pinned, post, onePost, addPost, editPost, deletePost, pinPost, postsToday, view, react, saveFile, file, comments, comment, addComment, editComment, deleteComment, like, banned, ban };
