// Разбор выгрузок других мессенджеров (public/importers.js) на образцах настоящих форматов.
const zlib = require('node:zlib');
const I = require('../public/importers');
const { assert } = require('./helpers');

// zip из Node: локальные заголовки + оглавление (как делают телефоны)
function makeZip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), comp = zlib.deflateRawSync(data), nb = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nb, comp); central.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const asFiles = (obj) => Object.entries(obj).map(([path, c]) => ({ path, size: Buffer.byteLength(c), read: async () => new Uint8Array(Buffer.from(c)) }));

(async () => {
  // ---- Telegram: вся история ----
  const tg = {
    personal_information: { user_id: 111, first_name: 'Аюб', last_name: '' },
    chats: { list: [
      { name: 'Мама', type: 'personal_chat', id: 5, messages: [
        { id: 1, type: 'message', date: '2023-01-05T10:00:00', date_unixtime: '1672912800', from: 'Мама', from_id: 'user5', text: 'Сынок, ты поел?' },
        { id: 2, type: 'message', date: '2023-01-05T10:01:00', date_unixtime: '1672912860', from: 'Аюб', from_id: 'user111', text: ['Да, ', { type: 'bold', text: 'спасибо' }, '!'], reply_to_message_id: 1, edited: '2023-01-05T10:02:00' },
        { id: 3, type: 'message', date_unixtime: '1672912920', from: 'Мама', from_id: 'user5', photo: 'photos/photo_1@05-01-2023_10-02-00.jpg', text: '' },
        { id: 4, type: 'message', date_unixtime: '1672912980', from: 'Мама', from_id: 'user5', file: '(File not included. Change data exporting settings to download.)', media_type: 'voice_message', text: '' },
        { id: 5, type: 'service', date_unixtime: '1672913000', actor: 'Мама', actor_id: 'user5', action: 'phone_call', duration_seconds: 300, text: '' },
        { id: 6, type: 'message', date_unixtime: '1672913100', from: 'Мама', from_id: 'user5', media_type: 'sticker', sticker_emoji: '😘', file: 'stickers/s.webp', text: '' },
      ] },
      { name: 'Семья', type: 'private_supergroup', id: 7, messages: [
        { id: 10, type: 'service', date_unixtime: '1672000000', actor: 'Аюб', actor_id: 'user111', action: 'create_group', title: 'Семья', members: ['Мама', 'Папа'], text: '' },
        { id: 11, type: 'message', date_unixtime: '1672000100', from: 'Папа', from_id: 'user6', text: 'Всем привет', forwarded_from: 'Новости', reactions: [{ type: 'emoji', count: 2, emoji: '👍' }] },
        { id: 12, type: 'message', date_unixtime: '1672000200', from: 'Аюб', from_id: 'user111', poll: { question: 'Когда собираемся?', answers: [{ text: 'Суббота', voters: 2 }, { text: 'Воскресенье', voters: 1 }] }, text: '' },
      ] },
      { name: null, type: 'saved_messages', id: 111, messages: [{ id: 20, type: 'message', date_unixtime: '1672000300', from: 'Аюб', from_id: 'user111', text: 'пароль от wifi в заметках' }] },
    ] },
  };
  let r = I.telegram(tg);
  assert(r.source === 'telegram' && r.me === 'Аюб' && r.chats.length === 3, 'Telegram: три чата и кто я');
  const mama = r.chats.find((c) => c.title === 'Мама');
  assert(mama.type === 'dm' && mama.count === 6 && mama.members.sort().join() === 'Аюб,Мама', 'личный чат: все сообщения и участники');
  assert(mama.messages[1].text === 'Да, спасибо!' && mama.messages[1].reply === '1' && mama.messages[1].edited, 'текст с оформлением, ответ, правка');
  assert(mama.messages[2].media[0].kind === 'photo' && mama.messages[2].media[0].path === 'photos/photo_1@05-01-2023_10-02-00.jpg', 'фото с путём в выгрузке');
  assert(mama.messages[3].media[0].missing && mama.messages[3].media[0].kind === 'voice' && r.warnings.length === 1, 'голосовое без файла — честное предупреждение');
  assert(mama.messages[4].system && /звонок · 5 мин/.test(mama.messages[4].text), 'звонок — служебная запись');
  assert(mama.messages[5].text === '😘' && mama.messages[5].media[0].kind === 'sticker', 'стикер');
  const fam = r.chats.find((c) => c.title === 'Семья');
  assert(fam.type === 'group' && /создал\(а\) группу «Семья»: Мама, Папа/.test(fam.messages[0].text), 'группа и служебные события');
  assert(fam.messages[1].fwd === 'Новости' && fam.messages[1].reactions[0].emoji === '👍' && fam.messages[1].reactions[0].count === 2, 'пересланное и реакции');
  assert(/📊 Когда собираемся\?\n• Суббота \(2\)/.test(fam.messages[2].text), 'опрос с голосами');
  assert(r.chats.find((c) => c.type === 'saved').title === 'Избранное', 'Избранное');
  // один чат (экспорт из окна чата)
  r = I.telegram(tg.chats.list[0]);
  assert(r.chats.length === 1 && r.me === null && r.chats[0].title === 'Мама', 'Telegram: выгрузка одного чата');
  let bad = null; try { I.telegram({ foo: 1 }); } catch (e) { bad = e.message; }
  assert(/нет чатов/.test(bad), 'не Telegram — понятная ошибка');

  // ---- WhatsApp ----
  const waRu = '31.12.2023, 21:15 - Сообщения и звонки защищены сквозным шифрованием.\n31.12.2023, 21:15 - Али: С Новым годом!\nВсего самого лучшего 🎉\n01.01.2024, 09:05 - Аюб: Спасибо, брат!\n01.01.2024, 09:06 - Аюб: <Без медиафайлов>\n01.01.2024, 09:07 - Али: IMG-20240101-WA0001.jpg (файл добавлен)\nкрасиво\n01.01.2024, 09:08 - Али: Это сообщение удалено\n';
  r = I.whatsapp(waRu, { name: 'Чат WhatsApp с Али.txt' });
  let c = r.chats[0];
  assert(r.source === 'whatsapp' && c.title === 'Али' && c.type === 'dm', 'WhatsApp (Android, рус.): название из имени файла');
  assert(c.messages[0].system && c.messages[1].text === 'С Новым годом!\nВсего самого лучшего 🎉' && c.messages[1].from === 'Али', 'служебная строка и многострочное сообщение');
  assert(new Date(c.messages[1].at).getDate() === 31 && new Date(c.messages[1].at).getMonth() === 11 && new Date(c.messages[1].at).getHours() === 21, 'дата: день.месяц.год');
  assert(c.messages[3].media[0].missing, 'медиа не вошло — отмечено');
  assert(c.messages[4].media[0].name === 'IMG-20240101-WA0001.jpg' && c.messages[4].media[0].kind === 'photo' && c.messages[4].text === 'красиво', 'вложение и подпись');
  assert(c.messages[5].deleted && /удалено/.test(c.messages[5].text), 'удалённое сообщение');
  const waEn = '12/31/23, 9:15 PM - Ali: Happy new year\n1/1/24, 12:05 AM - Ayub: Thanks\n1/13/24, 1:00 PM - Mom: Come home\n';
  c = I.whatsapp(waEn, { name: 'WhatsApp Chat with Family.txt' }).chats[0];
  assert(c.title === 'Family' && c.type === 'group' && new Date(c.messages[0].at).getHours() === 21 && new Date(c.messages[1].at).getHours() === 0 && new Date(c.messages[2].at).getDate() === 13, 'WhatsApp (англ.): месяц/день, 12-часовое время, группа');
  const waIos = '‎[31.12.23, 21:15:03] Али: Привет\n[31.12.23, 21:16:10] Аюб: ‎<attached: 00000012-PHOTO-2023-12-31-21-16-10.jpg>\n[13.01.24, 08:00:00] Али: Доброе утро\n';
  c = I.whatsapp(waIos, { name: '_chat.txt', files: new Set(['00000012-PHOTO-2023-12-31-21-16-10.jpg']) }).chats[0];
  assert(c.messages.length === 3 && c.messages[1].media[0].kind === 'photo' && !c.messages[1].media[0].missing && new Date(c.messages[2].at).getDate() === 13, 'WhatsApp (iPhone): вложение есть в архиве');
  bad = null; try { I.whatsapp('просто текст'); } catch (e) { bad = e.message; }
  assert(/WhatsApp/.test(bad), 'не WhatsApp — понятная ошибка');

  // ---- Instagram / Facebook: «кракозябры» Meta ----
  const moj = (s) => Buffer.from(s, 'utf8').toString('latin1');
  const ig = { participants: [{ name: moj('Дилноза') }, { name: 'ayub' }], title: moj('Дилноза'), thread_path: 'inbox/dilnoza_123', messages: [
    { sender_name: moj('Дилноза'), timestamp_ms: 1700000100000, content: moj('Привет! Как дела? 😊'), reactions: [{ reaction: moj('❤️'), actor: 'ayub' }] },
    { sender_name: 'ayub', timestamp_ms: 1700000000000, content: 'hi', photos: [{ uri: 'your_instagram_activity/messages/inbox/dilnoza_123/photos/1.jpg' }] },
  ] };
  r = I.meta([{ path: 'your_instagram_activity/messages/inbox/dilnoza_123/message_1.json', data: ig }]);
  c = r.chats[0];
  assert(r.source === 'instagram' && c.title === 'Дилноза' && c.messages[0].from === 'ayub' && c.messages[1].text === 'Привет! Как дела? 😊', 'Instagram: кодировка исправлена, порядок по времени');
  assert(c.messages[0].media[0].kind === 'photo' && c.messages[1].reactions[0].emoji === '❤️', 'фото и реакции');
  assert(I.fixMeta('уже нормально') === 'уже нормально' && I.fixMeta('plain') === 'plain', 'нормальный текст не портится');

  // ---- свой формат ----
  r = I.local({ format: 'local-chats', version: 1, me: 'ayub', chats: [{ title: 'Тест', type: 'group', messages: [{ id: 1, at: 1, from: 'a', text: 'x' }, { at: 'плохо' }] }] });
  assert(r.chats[0].count === 1 && r.chats[0].type === 'group', 'выгрузка Local читается обратно');

  // ---- zip и автоопределение ----
  const zip = makeZip({ 'WhatsApp Chat with Али.txt': waRu, 'IMG-20240101-WA0001.jpg': 'JPEGDATA' });
  const entries = await I.unzip(zip);
  assert(entries.size === 2 && new TextDecoder().decode(await entries.get('IMG-20240101-WA0001.jpg').read()) === 'JPEGDATA', 'zip читается без библиотек');
  const files = [...entries.values()].map((e) => ({ path: e.name, size: e.size, read: e.read }));
  r = await I.detect(files);
  assert(r.source === 'whatsapp' && r.chats[0].title === 'Али' && !r.chats[0].messages[4].media[0].missing, 'zip WhatsApp: узнал сам, фото внутри');
  assert(new TextDecoder().decode(await I.mediaFile(r, r.chats[0].messages[4].media[0]).read()) === 'JPEGDATA', 'файл фото находится по сообщению');
  r = await I.detect(asFiles({ 'Telegram Desktop/DataExport_2024/result.json': JSON.stringify(tg), 'Telegram Desktop/DataExport_2024/chats/chat_001/photos/photo_1@05-01-2023_10-02-00.jpg': 'P' }));
  const ph = r.chats.find((x) => x.title === 'Мама').messages[2].media[0];
  assert(r.source === 'telegram' && I.mediaFile(r, ph) && I.label(r.chats[0].messages[3]).includes('не вошло'), 'папка Telegram: узнал сам, нашёл фото в подпапке');
  r = await I.detect(asFiles({ 'messages/inbox/dilnoza_123/message_1.json': JSON.stringify(ig) }));
  assert(r.source === 'instagram' && r.chats[0].count === 2, 'Instagram узнан по файлам');
  bad = null; try { await I.detect(asFiles({ 'notes.pdf': 'x' })); } catch (e) { bad = e.message; }
  assert(/Не узнал формат/.test(bad), 'чужой файл — подсказка, какие форматы подходят');
  // невидимые символы и огромный текст
  r = I.whatsapp('31.12.2023, 21:15 - Али: при‮вет' + 'я'.repeat(5000) + '\n', { name: 'x.txt' });
  assert(!r.chats[0].messages[0].text.includes('‮') && r.chats[0].messages[0].text.length === 4000, 'опасные невидимые символы убраны, длинный текст обрезан');
  console.log('IMPORT UNIT: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
