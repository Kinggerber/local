// Каналы и обсуждения: проверка полей, права, сборка веток комментариев. Чистые функции.
const Msg = require('./messenger');
const chat = require('./chat');

const HANDLE = /^[a-z][a-z0-9_]{3,31}$/;
const RESERVED = new Set(['admin', 'local', 'support', 'help', 'official', 'moderator', 'security', 'system', 'news', 'api']);
const POST_MAX = 4000, COMMENT_MAX = 1000, ABOUT_MAX = 300, TITLE_MAX = 60;
const REACTIONS = Msg.REACTIONS;

function validateChannel(raw, { partial = false } = {}) {
  const out = {};
  if (!partial || 'handle' in raw) {
    const h = String(raw.handle || '').trim().replace(/^@/, '').toLowerCase();
    if (!HANDLE.test(h)) return { error: 'Адрес канала: 4–32 латинские буквы, цифры или _, начинается с буквы' };
    // «поддержка», «официальный» и похожие адреса заняты — ими выдают себя за Local, чтобы выманить коды
    if (RESERVED.has(h) || /(^|_)(local|support|official|admin|security)(_|$)/.test(h)) return { error: 'Такой адрес занят — его можно спутать с официальным' };
    out.handle = h;
  }
  if (!partial || 'title' in raw) {
    const t = Msg.cleanText(raw.title);
    if (t.error) return { error: 'Нужно название канала' };
    const title = t.text.replace(/\s+/g, ' ');
    if (title.length > TITLE_MAX) return { error: `Название — до ${TITLE_MAX} символов` };
    out.title = title;
  }
  if ('about' in raw) {
    const a = Msg.cleanText(raw.about, { allowEmpty: true });
    if (a.error) return { error: a.error };
    if (a.text.length > ABOUT_MAX) return { error: `Описание — до ${ABOUT_MAX} символов` };
    out.about = a.text;
  }
  if ('emoji' in raw) out.emoji = [...String(raw.emoji || '').trim()].slice(0, 2).join('') && String(raw.emoji).trim().length <= 8 ? String(raw.emoji).trim() : '📢';
  if ('public' in raw) out.public = raw.public !== false;
  if ('comments' in raw) out.comments_on = raw.comments !== false;
  return { channel: out };
}

// пост — без цензуры (его автор отвечает за канал), комментарии — публичные, как в ленте: с фильтром мата
function cleanPost(raw, { allowEmpty = false } = {}) {
  const c = Msg.cleanText(raw, { allowEmpty });
  if (c.error) return c;
  if (c.text.length > POST_MAX) return { error: `Пост — до ${POST_MAX} символов` };
  return c;
}
function cleanComment(raw) {
  const c = Msg.cleanText(raw);
  if (c.error) return c;
  if (c.text.length > COMMENT_MAX) return { error: `Комментарий — до ${COMMENT_MAX} символов` };
  return { text: chat.censor(c.text) };
}

const canPost = (role) => role === 'owner' || role === 'admin';
const canModerate = canPost;

// Ветки в духе Threads: комментарии верхнего уровня, под каждым — ответы по порядку (ответ на ответ остаётся
// в той же ветке и показывает, кому он). Популярные — по лайкам и числу ответов, новые — по времени.
function buildThreads(rows, { sort = 'top', hide = new Set() } = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const roots = [], replies = new Map();
  for (const r of rows) {
    if (r.authorId && hide.has(r.authorId)) continue; // заблокированные вами — не видны
    if (!r.rootId) roots.push(r);
    else { if (!replies.has(r.rootId)) replies.set(r.rootId, []); replies.get(r.rootId).push(r); }
  }
  const threads = roots
    .map((r) => {
      const list = (replies.get(r.id) || []).sort((a, b) => a.id - b.id).map((x) => ({ ...x, replyTo: x.replyToId && x.replyToId !== r.id ? byId.get(x.replyToId)?.from || null : null }));
      return { ...r, replies: list, score: r.likes * 2 + list.length + list.reduce((s, x) => s + x.likes, 0) };
    })
    // ветку, где всё удалено, не показываем
    .filter((t) => !t.deleted || t.replies.some((x) => !x.deleted));
  threads.sort(sort === 'new' ? (a, b) => b.id - a.id : (a, b) => b.score - a.score || b.id - a.id);
  return threads;
}

module.exports = { HANDLE, POST_MAX, COMMENT_MAX, REACTIONS, validateChannel, cleanPost, cleanComment, canPost, canModerate, buildThreads };
