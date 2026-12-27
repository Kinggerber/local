// Перенос переписки из других мессенджеров. Разбирает ОФИЦИАЛЬНЫЕ выгрузки, которые человек сам сделал
// в своём приложении (Telegram «Экспорт данных», WhatsApp «Экспорт чата», Instagram/Facebook «Скачать информацию»),
// и свой формат Local. Работает целиком на устройстве: файл никуда не отправляется, пока человек не выберет чаты.
// Итог — один общий вид: { source, me, chats: [{ key, title, type, members, messages: [...] }], media, warnings }.
(function (root) {
  const LIMIT_TEXT = 4000;
  const clean = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿]/g, '').replace(/\r\n?/g, '\n');
  const cut = (s) => { const t = clean(s); return t.length > LIMIT_TEXT ? t.slice(0, LIMIT_TEXT - 1) + '…' : t; };
  const base = (p) => String(p || '').split(/[\\/]/).pop();
  const kindOf = (name, hint = '') => {
    const n = String(name).toLowerCase(), h = String(hint).toLowerCase();
    if (/sticker/.test(h) || /\.(webp|tgs)$/.test(n) && /sticker/.test(n)) return 'sticker';
    if (/voice|ptt/.test(h) || /\.(ogg|opus)$/.test(n) || /ptt-|audio_message|voice/.test(n)) return 'voice';
    if (/video_message|round/.test(h)) return 'video';
    if (/\.(jpe?g|png|gif|webp|heic)$/.test(n) || /photo|image/.test(h)) return 'photo';
    if (/\.(mp4|mov|3gp|webm|mkv)$/.test(n) || /video|animation/.test(h)) return 'video';
    if (/\.(mp3|m4a|aac|wav|flac)$/.test(n) || /audio/.test(h)) return 'audio';
    return 'file';
  };
  const MEDIA_ICON = { photo: '📷 Фото', video: '🎬 Видео', voice: '🎤 Голосовое', audio: '🎵 Аудио', sticker: '💟 Стикер', file: '📎 Файл' };
  const finish = (r) => {
    for (const c of r.chats) {
      c.messages.sort((a, b) => a.at - b.at || (a.n || 0) - (b.n || 0));
      for (const m of c.messages) delete m.n;
      c.count = c.messages.length;
      c.from = c.messages[0]?.at || null; c.to = c.messages[c.messages.length - 1]?.at || null;
      if (!c.members?.length) c.members = [...new Set(c.messages.filter((m) => !m.system && m.from).map((m) => m.from))];
    }
    r.chats = r.chats.filter((c) => c.messages.length);
    r.authors = [...new Set(r.chats.flatMap((c) => c.members))];
    return r;
  };

  // ---------- Telegram: «Экспорт данных» в формате JSON (result.json) — вся история или один чат ----------
  const TG_TYPE = { personal_chat: 'dm', bot_chat: 'dm', saved_messages: 'saved', private_group: 'group', private_supergroup: 'group', public_supergroup: 'group', private_channel: 'channel', public_channel: 'channel' };
  const tgText = (t) => (Array.isArray(t) ? t.map((x) => (typeof x === 'string' ? x : x?.text ?? '')).join('') : String(t ?? ''));
  const TG_ACTION = { create_group: 'создал(а) группу', invite_members: 'добавил(а) участников', remove_members: 'удалил(а) участников', join_group_by_link: 'вошёл(ла) по ссылке', pin_message: 'закрепил(а) сообщение', edit_group_title: 'изменил(а) название', edit_group_photo: 'изменил(а) фото группы', migrate_from_group: 'группа стала супергруппой', create_channel: 'создал(а) канал', phone_call: 'звонок', group_call: 'групповой звонок' };
  function telegram(data) {
    const r = { source: 'telegram', me: null, chats: [], media: true, warnings: [] };
    const myId = data.personal_information?.user_id;
    if (data.personal_information) r.me = [data.personal_information.first_name, data.personal_information.last_name].filter(Boolean).join(' ') || null;
    const list = data.chats?.list ? [...data.chats.list, ...(data.left_chats?.list || [])] : data.messages ? [data] : [];
    if (!list.length) throw new Error('В файле нет чатов Telegram');
    let missing = 0;
    for (const ch of list) {
      const type = TG_TYPE[ch.type] || 'group';
      const c = { key: 'tg:' + (ch.id ?? ch.name), title: clean(ch.name || (type === 'saved' ? 'Избранное' : 'Без названия')), type, members: [], messages: [] };
      for (const m of ch.messages || []) {
        const at = m.date_unixtime ? Number(m.date_unixtime) * 1000 : Date.parse(m.date);
        if (!Number.isFinite(at)) continue;
        const from = clean(m.from || m.actor || (type === 'channel' ? c.title : '') || 'Неизвестный');
        if (myId && (m.from_id === 'user' + myId || m.actor_id === 'user' + myId) && !r.me) r.me = from;
        const msg = { id: String(m.id), at, from, text: cut(tgText(m.text)), n: m.id };
        if (m.type === 'service') {
          msg.system = true;
          const what = TG_ACTION[m.action] || m.action || 'событие';
          msg.text = cut(`${from} ${what}${m.title ? ` «${m.title}»` : ''}${m.members?.length ? ': ' + m.members.join(', ') : ''}${m.duration_seconds ? ` · ${Math.round(m.duration_seconds / 60)} мин` : ''}`);
        }
        if (m.reply_to_message_id) msg.reply = String(m.reply_to_message_id);
        if (m.forwarded_from) msg.fwd = clean(m.forwarded_from);
        if (m.edited) msg.edited = true;
        const media = [];
        const add = (path, hint, mime) => {
          if (!path) return;
          if (/^\(File not included|^\(Файл не включён/.test(path)) { missing++; media.push({ kind: kindOf('', hint), name: '', missing: true }); return; }
          media.push({ kind: kindOf(path, hint), name: base(path), path: String(path).replace(/\\/g, '/'), mime: mime || null });
        };
        add(m.photo, 'photo'); add(m.file, m.media_type || '', m.mime_type);
        if (m.media_type === 'sticker' && m.sticker_emoji && !msg.text) msg.text = m.sticker_emoji;
        if (m.location_information) msg.text = (msg.text ? msg.text + '\n' : '') + `📍 ${m.location_information.latitude}, ${m.location_information.longitude}`;
        if (m.contact_information) msg.text = (msg.text ? msg.text + '\n' : '') + `👤 ${[m.contact_information.first_name, m.contact_information.last_name].filter(Boolean).join(' ')}`;
        if (m.poll) msg.text = (msg.text ? msg.text + '\n' : '') + `📊 ${m.poll.question}\n` + (m.poll.answers || []).map((a) => `• ${a.text}${a.voters ? ` (${a.voters})` : ''}`).join('\n');
        if (m.reactions?.length) msg.reactions = m.reactions.map((x) => ({ emoji: x.emoji, count: x.count || 1 })).filter((x) => x.emoji);
        if (media.length) msg.media = media;
        if (!msg.text && !media.length && !msg.system) continue;
        c.messages.push(msg);
      }
      r.chats.push(c);
    }
    if (missing) r.warnings.push(`Файлы не вошли в выгрузку (${missing}): при экспорте отметьте фото и файлы, если хотите их перенести.`);
    return finish(r);
  }

  // ---------- WhatsApp: «Экспорт чата» (txt или zip с медиа), Android и iPhone, разные языки ----------
  const WA_HEAD = [
    /^\[(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]\s(.*)$/, // iPhone: [31.12.23, 21:15:03] Имя: текст
    /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\s[-–]\s(.*)$/, // Android: 31.12.2023, 21:15 - Имя: текст
  ];
  const WA_MEDIA_OMIT = /^<(Media omitted|Без медиафайлов|Медиафайл отсутствует|Media fayl qoldirildi|Медиа пропущено)>$/i;
  const WA_ATTACH = [/^<(?:attached|прикреплено|вложение):\s*(.+?)>$/i, /^(.+?\.\w{2,5})\s\((?:file attached|файл добавлен|файл прикреплен|fayl biriktirildi)\)$/i];
  const WA_SYSTEM = /end-to-end|сквозным шифрованием|шифрованием защищены|oxirigacha shifrlangan|created group|создал(а)? группу|added|добавил|left$|вышел|покинул|changed the subject|изменил(а)? тему|changed this group|security code|код безопасности/i;
  function waDateOrder(heads) {
    let dayFirst = null, yearFirst = false;
    for (const h of heads) {
      const a = Number(h[1]), b = Number(h[2]);
      if (h[1].length === 4) { yearFirst = true; break; }
      if (a > 12) { dayFirst = true; break; }
      if (b > 12) { dayFirst = false; break; }
    }
    return { yearFirst, dayFirst: dayFirst ?? !heads.some((h) => /\//.test(h.input.slice(0, 12))) };
  }
  function whatsapp(text, { name = '', files = null } = {}) {
    const lines = clean(text).split('\n');
    const heads = [], rows = [];
    for (const raw of lines) {
      const line = raw.replace(/^\s+/, '');
      let h = null;
      for (const re of WA_HEAD) { h = line.match(re); if (h) break; }
      if (h) { heads.push(h); rows.push({ h, body: h[8] }); } else if (rows.length) rows[rows.length - 1].body += '\n' + raw;
    }
    if (!rows.length) throw new Error('Не похоже на выгрузку чата WhatsApp');
    const ord = waDateOrder(heads);
    const title = clean(String(name).replace(/\.(txt|zip)$/i, '').replace(/^(WhatsApp Chat with|WhatsApp Chat -|Чат WhatsApp с|WhatsApp чат с|WhatsApp chat bilan)\s*/i, '').replace(/^_chat$/, '')) || 'Чат WhatsApp';
    const c = { key: 'wa:' + title, title, type: 'dm', members: [], messages: [] };
    let n = 0;
    for (const { h, body } of rows) {
      let [d, mo, y] = ord.yearFirst ? [h[3], h[2], h[1]] : ord.dayFirst ? [h[1], h[2], h[3]] : [h[2], h[1], h[3]];
      y = Number(y); if (y < 100) y += 2000;
      let hr = Number(h[4]);
      const ap = (h[7] || '').toLowerCase().replace(/[^ap]/g, '');
      if (ap === 'p' && hr < 12) hr += 12; if (ap === 'a' && hr === 12) hr = 0;
      const at = new Date(y, Number(mo) - 1, Number(d), hr, Number(h[5]), Number(h[6] || 0)).getTime();
      if (!Number.isFinite(at)) continue;
      const sep = body.indexOf(': ');
      const msg = { id: 'w' + ++n, at, n };
      if (sep > 0 && sep < 80 && !/\n/.test(body.slice(0, sep))) { msg.from = clean(body.slice(0, sep)).trim(); msg.text = body.slice(sep + 2); }
      else { msg.system = true; msg.from = ''; msg.text = body; }
      let t = clean(msg.text).trim();
      const media = [];
      if (WA_MEDIA_OMIT.test(t)) { media.push({ kind: 'file', name: '', missing: true }); t = ''; }
      for (const re of WA_ATTACH) {
        const a = t.split('\n')[0].match(re);
        if (a) { const fn = a[1].trim(); media.push({ kind: kindOf(fn), name: fn, path: fn, ...(files && !files.has(fn) ? { missing: true } : {}) }); t = t.split('\n').slice(1).join('\n').trim(); }
      }
      if (/^(This message was deleted|Это сообщение удалено|Данное сообщение удалено|Siz bu xabarni o'chirdingiz|You deleted this message|Вы удалили это сообщение)$/i.test(t)) { t = '🗑 Сообщение удалено'; msg.deleted = true; }
      const edited = / ?<(This message was edited|Сообщение изменено|Изменено)>$/i;
      if (edited.test(t)) { msg.edited = true; t = t.replace(edited, ''); }
      msg.text = cut(t);
      if (media.length) msg.media = media;
      if (!msg.text && !media.length) continue;
      c.messages.push(msg);
    }
    const people = [...new Set(c.messages.filter((m) => !m.system).map((m) => m.from))];
    if (people.length > 2) c.type = 'group';
    const r = { source: 'whatsapp', me: null, chats: [c], media: !!files, warnings: [] };
    if (c.messages.some((m) => m.media?.some((x) => x.missing))) r.warnings.push('Часть фото и файлов не вошла в выгрузку WhatsApp: экспортируйте чат с медиафайлами («Прикрепить медиа»), если они нужны.');
    return finish(r);
  }

  // ---------- Instagram и Facebook Messenger: «Скачать информацию» → JSON (messages/inbox/*/message_N.json) ----------
  const fixMeta = (s) => { // Meta пишет UTF-8 байтами в \u00XX: «Ð¿Ñ€Ð¸Ð²ÐµÑ‚» → «привет»
    const t = String(s ?? '');
    if (!/[\u0080-ÿ]/.test(t) || /[^\u0000-ÿ]/.test(t)) return t;
    try { const b = Uint8Array.from(t, (ch) => ch.charCodeAt(0)); return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return t; }
  };
  function meta(parts, { source = 'instagram' } = {}) { // parts: [{ path, data }] — файлы одной или многих переписок
    const r = { source, me: null, chats: [], media: true, warnings: [] };
    const threads = new Map();
    for (const { path, data } of parts) {
      if (!data || !Array.isArray(data.messages) || !Array.isArray(data.participants)) continue;
      const key = data.thread_path || String(path || '').split('/').slice(-2, -1)[0] || data.title || 'thread';
      let c = threads.get(key);
      if (!c) { c = { key: 'meta:' + key, title: clean(fixMeta(data.title || data.participants.map((p) => p.name).join(', '))), type: data.participants.length > 2 ? 'group' : 'dm', members: data.participants.map((p) => clean(fixMeta(p.name))), messages: [] }; threads.set(key, c); }
      for (const m of data.messages) {
        const at = Number(m.timestamp_ms); if (!Number.isFinite(at)) continue;
        const msg = { id: 'm' + at + ':' + c.messages.length, at, from: clean(fixMeta(m.sender_name || '')), text: cut(fixMeta(m.content || '')) };
        const media = [];
        for (const [list, kind] of [[m.photos, 'photo'], [m.videos, 'video'], [m.audio_files, 'audio'], [m.files, 'file'], [m.gifs, 'photo']]) for (const x of list || []) if (x?.uri) media.push({ kind, name: base(x.uri), path: String(x.uri) });
        if (m.sticker?.uri) media.push({ kind: 'sticker', name: base(m.sticker.uri), path: m.sticker.uri });
        if (m.share?.link) msg.text = (msg.text ? msg.text + '\n' : '') + m.share.link;
        if (m.reactions?.length) msg.reactions = m.reactions.map((x) => ({ emoji: fixMeta(x.reaction), from: fixMeta(x.actor), count: 1 }));
        if (media.length) msg.media = media;
        if (!msg.text && !media.length) continue;
        c.messages.push(msg);
      }
    }
    r.chats = [...threads.values()];
    if (!r.chats.length) throw new Error('Не нашёл переписок Instagram/Facebook: нужна выгрузка в формате JSON');
    if (source === 'instagram' && r.chats.some((c) => c.messages.some((m) => m.media))) r.source = parts.some((p) => /facebook|messenger/i.test(p.path || '')) ? 'messenger' : 'instagram';
    return finish(r);
  }

  // ---------- свой формат Local (выгрузка из Local) ----------
  function local(data) {
    if (data?.format !== 'local-chats' || !Array.isArray(data.chats)) throw new Error('Это не выгрузка Local');
    const r = { source: 'local', me: clean(data.me || '') || null, chats: [], media: false, warnings: [] };
    for (const c of data.chats) r.chats.push({ key: 'local:' + (c.key || c.title), title: clean(c.title || 'Чат'), type: ['dm', 'group', 'channel', 'saved'].includes(c.type) ? c.type : 'dm', members: (c.members || []).map(clean), messages: (c.messages || []).filter((m) => Number.isFinite(m.at)).map((m, i) => ({ id: String(m.id ?? i), at: m.at, from: clean(m.from || ''), text: cut(m.text || ''), ...(m.system ? { system: true } : {}), ...(m.reply ? { reply: String(m.reply) } : {}), ...(m.edited ? { edited: true } : {}) })) });
    return finish(r);
  }

  // ---------- zip без библиотек: оглавление + распаковка встроенным DecompressionStream ----------
  async function unzip(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Файл не похож на zip-архив');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const entries = new Map(), dec = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + elen + clen;
      if (name.endsWith('/')) continue;
      entries.set(name, { name, size, method, read: async () => {
        const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(start, start + csize);
        if (method === 0) return raw;
        if (method !== 8) throw new Error('Неизвестное сжатие в архиве');
        const out = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
        return new Uint8Array(await out.arrayBuffer());
      } });
    }
    return entries;
  }

  // ---------- что за файл и чем его читать ----------
  // files: [{ path, size, read: async () => Uint8Array }] — выбранные файлы, папка или содержимое zip
  async function detect(files) {
    const txt = async (f) => new TextDecoder().decode(await f.read());
    const byPath = new Map(files.map((f) => [f.path.replace(/\\/g, '/'), f]));
    const names = new Set([...byPath.keys()].map(base));
    const res = [...byPath.keys()].find((p) => /(^|\/)result\.json$/i.test(p));
    if (res) { const r = telegram(JSON.parse(await txt(byPath.get(res)))); r.root = res.replace(/result\.json$/i, ''); r.files = byPath; return r; }
    const metaFiles = [...byPath.keys()].filter((p) => /message_\d+\.json$/i.test(p));
    if (metaFiles.length) { const parts = []; for (const p of metaFiles) parts.push({ path: p, data: JSON.parse(await txt(byPath.get(p))) }); const r = meta(parts, { source: metaFiles.some((p) => /facebook|messenger/i.test(p)) ? 'messenger' : 'instagram' }); r.root = ''; r.files = byPath; r.metaRoot = true; return r; }
    const wa = [...byPath.keys()].find((p) => /\.txt$/i.test(p));
    if (wa) { const r = whatsapp(await txt(byPath.get(wa)), { name: base(wa) === '_chat.txt' ? (files.zipName || '') : base(wa), files: names }); r.root = wa.replace(/[^/]*$/, ''); r.files = byPath; return r; }
    const js = [...byPath.keys()].find((p) => /\.json$/i.test(p));
    if (js) {
      const data = JSON.parse(await txt(byPath.get(js)));
      if (data.format === 'local-chats') return local(data);
      if (data.messages && data.type) { const r = telegram(data); r.root = js.replace(/[^/]*$/, ''); r.files = byPath; return r; }
    }
    throw new Error('Не узнал формат. Подходят: выгрузка Telegram (JSON), WhatsApp (txt или zip), Instagram/Facebook (JSON), Local.');
  }
  // путь к файлу медиа внутри выгрузки
  function mediaFile(r, m) {
    if (!r.files || !m.path) return null;
    const p = m.path.replace(/^\.?\//, '');
    return r.files.get((r.root || '') + p) || r.files.get(p) || [...r.files.values()].find((f) => f.path.endsWith('/' + p) || base(f.path) === base(p)) || null;
  }
  const label = (m) => [m.media?.map((x) => MEDIA_ICON[x.kind] + (x.missing ? ' (не вошло в выгрузку)' : '')).join(', '), m.text].filter(Boolean).join('\n');
  const SOURCES = { telegram: 'Telegram', whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Facebook Messenger', local: 'Local' };

  const Importers = { telegram, whatsapp, meta, local, unzip, detect, mediaFile, label, fixMeta, SOURCES, MEDIA_ICON };
  if (typeof module !== 'undefined' && module.exports) module.exports = Importers; else root.Importers = Importers;
})(typeof window !== 'undefined' ? window : globalThis);
