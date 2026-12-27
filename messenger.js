// Мессенджер: правила сообщений и групп. Чистые функции.
// Личная переписка не цензурируется (это разговор людей между собой) — только чистка управляющих символов и длина.
const MAX_TEXT = 4000;
const EDIT_HOURS = 48;            // править своё сообщение можно двое суток
const GROUP_MAX = 200;            // участников в группе
const PINS_MAX = 10;              // закреплённых сообщений в чате
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🙏'];
const DM_FROM = { all: 'Все', friends: 'Только друзья', nobody: 'Никто (только те, с кем уже есть диалог)' };

// текст: без управляющих и невидимых символов направления (ими подделывают ссылки), переносы строк — можно, не больше двух подряд
function cleanText(raw, { allowEmpty = false } = {}) {
  const text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text && !allowEmpty) return { error: 'Пустое сообщение' };
  if (text.length > MAX_TEXT) return { error: `Не длиннее ${MAX_TEXT} символов` };
  return { text };
}
function validateGroup(input = {}) {
  const title = String(input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (title.length < 2) return { error: 'Название группы — хотя бы 2 символа' };
  const emoji = /^\p{Extended_Pictographic}/u.test(String(input.emoji || '')) ? [...String(input.emoji)].slice(0, 2).join('') : '👥';
  const members = [...new Set((Array.isArray(input.members) ? input.members : []).map((h) => String(h).trim()).filter(Boolean))].slice(0, GROUP_MAX - 1);
  return { group: { title, emoji, members } };
}
// ключ личного диалога: одна пара людей — один диалог
const dmKey = (a, b) => [String(a), String(b)].sort().join(':');
const canEdit = (msg, userId, now = Date.now()) => msg && msg.sender_id === userId && !msg.deleted_at && msg.kind !== 'system' && now - new Date(msg.created_at).getTime() < EDIT_HOURS * 3600_000;
// удалить у всех: автор — всегда, в группе — ещё владелец и админы
const canDelete = (msg, userId, role) => msg && !msg.deleted_at && (msg.sender_id === userId || ['owner', 'admin'].includes(role));
const canManageGroup = (role) => ['owner', 'admin'].includes(role);
// превью для списка чатов и push: без переносов, коротко
const preview = (m) => (!m ? '' : m.deleted_at ? 'Сообщение удалено' : m.kind === 'system' ? m.text : m.enc ? '🔒 Зашифрованное сообщение' : m.file_id && !m.text ? '📷 Фото' : (m.file_id ? '📷 ' : '') + String(m.text).replace(/\s+/g, ' ').slice(0, 80));

// зашифрованное сообщение: сервер не может прочитать его, но проверяет форму — от какого своего устройства
// и каким устройствам участников оно адресовано, и что размеры разумные
const B64 = /^[A-Za-z0-9+/]+={0,2}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENC_MAX = 120_000, ENC_KEYS_MAX = 40;
function validateEnc(e, { myDevices, allowed }) {
  if (!e || typeof e !== 'object' || Array.isArray(e) || e.v !== 1) return { error: 'Неверный формат шифрования' };
  if (!UUID.test(String(e.dev)) || !myDevices.has(String(e.dev).toLowerCase())) return { error: 'Устройство не зарегистрировано или отключено' };
  if (typeof e.iv !== 'string' || e.iv.length !== 16 || !B64.test(e.iv)) return { error: 'Неверный формат шифрования' };
  if (typeof e.ct !== 'string' || !e.ct.length || e.ct.length > ENC_MAX || !B64.test(e.ct)) return { error: 'Сообщение слишком большое' };
  if (!e.keys || typeof e.keys !== 'object' || Array.isArray(e.keys)) return { error: 'Неверный формат шифрования' };
  const ids = Object.keys(e.keys);
  if (!ids.length || ids.length > ENC_KEYS_MAX) return { error: 'Неверный список устройств' };
  const keys = {};
  for (const id of ids) {
    const k = e.keys[id];
    if (!allowed.has(id.toLowerCase())) return { error: 'Сообщение адресовано чужому устройству' };
    if (!k || typeof k.iv !== 'string' || k.iv.length !== 16 || !B64.test(k.iv) || typeof k.wk !== 'string' || k.wk.length > 80 || !B64.test(k.wk)) return { error: 'Неверный формат шифрования' };
    keys[id.toLowerCase()] = { iv: k.iv, wk: k.wk };
  }
  return { enc: { v: 1, dev: String(e.dev).toLowerCase(), iv: e.iv, ct: e.ct, keys } };
}
// открытый ключ P-256 в несжатом виде: 65 байт, первый — 0x04
function validPub(pub) {
  if (typeof pub !== 'string' || pub.length !== 88 || !B64.test(pub)) return false;
  const b = Buffer.from(pub, 'base64');
  return b.length === 65 && b[0] === 4;
}

// архив перенесённых чатов: всё зашифровано ключом архива — сервер проверяет только форму
const ARCHIVE = { batch: 500, archives: 300, messages: 500_000, bytes: Number(process.env.ARCHIVE_MB || 1024) * 1024 * 1024, meta: 20_000, file: 20 * 1024 * 1024 };
function validateSealed(e, max = ENC_MAX) {
  if (!e || typeof e !== 'object' || Array.isArray(e) || e.v !== 2) return { error: 'Неверная форма шифротекста' };
  if (typeof e.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(e.iv)) return { error: 'Неверная форма шифротекста' };
  if (typeof e.ct !== 'string' || !e.ct.length || e.ct.length > max || !B64.test(e.ct)) return { error: 'Слишком большое сообщение' };
  return { enc: { v: 2, iv: e.iv, ct: e.ct } };
}
module.exports = { ARCHIVE, validateSealed, validateEnc, validPub, ENC_MAX, EDIT_HOURS, GROUP_MAX, PINS_MAX, REACTIONS, DM_FROM, cleanText, validateGroup, dmKey, canEdit, canDelete, canManageGroup, preview };
