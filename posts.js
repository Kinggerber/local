// Лента постов: проверка поста и фото, очистка метаданных снимков (в том числе GPS), хэштеги, порядок ленты.
// Чистые функции: проверяются юнит-тестами.
const I = require('./interests');
const { clean: cleanChat, censor } = require('./chat');

const MAX_TEXT = 2000;
const VIS = ['everyone', 'friends', 'club'];
const LIMITS = {
  posts: { free: 3, premium: 30 },     // постов в день
  photos: { free: 4, premium: 10 },    // фото в посте
  stories: { free: 3, premium: 20 },   // историй в день
};
const PHOTO_MAX = 8 * 1024 * 1024;

function cleanText(raw) {
  const t = String(raw ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > MAX_TEXT ? null : censor(t);
}
const hashtags = (text) => [...new Set((String(text).match(/#[\p{L}\p{N}_]{2,30}/gu) || []).map((h) => h.slice(1).toLowerCase()))].slice(0, 10);

function validatePost(b, { premium = false } = {}) {
  const text = cleanText(b.text);
  if (text === null) return { error: `Текст не длиннее ${MAX_TEXT} символов` };
  const photos = Array.isArray(b.photos) ? [...new Set(b.photos.map(String))] : [];
  const maxPhotos = LIMITS.photos[premium ? 'premium' : 'free'];
  if (photos.length > maxPhotos) return { error: `Не больше ${maxPhotos} фото в посте${premium ? '' : '. В Plus и Pro — до 10.'}` };
  if (b.story && photos.length !== 1) return { error: 'История — это одно фото' };
  if (!text && !photos.length) return { error: 'Нужен текст или фото' };
  const visibility = b.story ? 'friends' : VIS.includes(b.visibility) ? b.visibility : 'everyone';
  if (visibility === 'club' && !b.club_slug) return { error: 'Выберите клуб' };
  const place = b.place ? cleanChat(String(b.place).slice(0, 80)).text || null : null;
  return { post: { text, photos, visibility, club_slug: visibility === 'club' ? String(b.club_slug).slice(0, 80) : null, place, story: !!b.story, tags: hashtags(text), topics: I.matchText(text).slice(0, 4) } };
}

// ---------- фото ----------
// Тип по первым байтам: верим содержимому, а не заголовку
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
// JPEG: убрать APP1 (EXIF/XMP: GPS, модель камеры, время), APP13 (IPTC) и комментарии
function stripJpeg(buf) {
  const out = [buf.slice(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xda) { out.push(buf.slice(i)); return Buffer.concat(out); } // начало данных изображения
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(buf.slice(i, i + 2)); i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    const drop = marker === 0xe1 || marker === 0xed || marker === 0xfe || (marker >= 0xe3 && marker <= 0xef && marker !== 0xee);
    if (!drop) out.push(buf.slice(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}
// PNG: убрать eXIf, текстовые и временные блоки
function stripPng(buf) {
  const out = [buf.slice(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8);
    if (i + 12 + len > buf.length) return null;
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(type)) out.push(buf.slice(i, i + 12 + len));
    i += 12 + len;
    if (type === 'IEND') return Buffer.concat(out);
  }
  return null;
}
// WebP: убрать блоки EXIF и XMP и поправить размер файла и флаги
function stripWebp(buf) {
  const chunks = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString('latin1', i, i + 4), len = buf.readUInt32LE(i + 4), total = 8 + len + (len % 2);
    if (i + 8 + len > buf.length) return null;
    if (type !== 'EXIF' && type !== 'XMP ') chunks.push(Buffer.from(buf.slice(i, i + total)));
    i += total;
  }
  const vp8x = chunks.find((c) => c.toString('latin1', 0, 4) === 'VP8X');
  if (vp8x) vp8x[8] &= ~(0x08 | 0x04); // флаги «есть EXIF» и «есть XMP»
  const body = Buffer.concat(chunks), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(4 + body.length, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}
// Проверить и очистить фото. Возвращает { mime, data } или { error }.
function preparePhoto(buf) {
  if (!buf?.length) return { error: 'Пустой файл' };
  if (buf.length > PHOTO_MAX) return { error: 'Фото больше 8 МБ' };
  const mime = sniff(buf);
  if (!mime) return { error: 'Нужно фото JPEG, PNG или WebP' };
  const data = mime === 'image/jpeg' ? stripJpeg(buf) : mime === 'image/png' ? stripPng(buf) : stripWebp(buf);
  if (!data) return { error: 'Файл повреждён' };
  return { mime, data };
}

// ---------- лента ----------
// Порядок «Ленты»: свежесть, друзья, интересы, лайки и комментарии
function rankPosts(posts, { interests = {}, now = new Date() } = {}) {
  return posts.map((p) => {
    const hours = (now - new Date(p.created_at)) / 3600000;
    let s = Math.max(0, 10 - hours / 6); // за двое суток свежесть уходит
    const why = [];
    if (p.is_friend) { s += 4; why.push('от друга'); }
    for (const t of p.topics || []) if ((interests[t] || 0) >= 10) { s += interests[t] / 12; why.push(`ваш интерес: ${I.BY_ID[t]?.title}`); }
    s += Math.log1p(p.likes || 0) + Math.log1p(p.comments || 0) * 0.7;
    if (p.me_seen) s -= 2;
    return { ...p, score: Math.round(s * 100) / 100, why: [...new Set(why)].slice(0, 2) };
  }).sort((a, b) => b.score - a.score);
}

module.exports = { validatePost, cleanText, hashtags, sniff, stripJpeg, stripPng, stripWebp, preparePhoto, rankPosts, LIMITS, PHOTO_MAX, VIS };
