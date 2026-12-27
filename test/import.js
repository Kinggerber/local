// Перенос чатов из других мессенджеров: архивы только для владельца и только шифротекстом,
// ключ — своим устройствам (не чужим), только чтение, лимиты, удаление;
// браузер: выбрать выгрузки WhatsApp (zip с фото) и Telegram сразу, перенести, открыть, новое устройство получает ключ,
// выгрузка своей переписки в файл, удаление архива.
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const E2E = require('../public/e2e');
const I = require('../public/importers');
const sfx = Date.now().toString(36);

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
// настоящая картинка PNG 96×64 (градиент) — чтобы браузер мог её пересжать
function png(w = 96, h = 64) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 40 + x * 2; raw[o + 1] = 120 + y; raw[o + 2] = 200; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// настоящий звук WAV: 0,6 с тона 440 Гц
function wav(sec = 0.6, rate = 8000) {
  const n = Math.round(sec * rate), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 440) * 12000), 44 + i * 2);
  return b;
}
const PDF = Buffer.from('%PDF-1.4\n% отчёт для проверки переноса\n%%EOF\n');

(async () => {
  const mk = async (n) => {
    const cookie = await login(`im${n}-${sfx}@test.local`), handle = `im${n}${sfx}`.slice(0, 20);
    const call = (method, url, body, raw) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': raw ? 'application/octet-stream' : 'application/json' }, body: raw || (body ? JSON.stringify(body) : undefined) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    const d = await E2E.newDevice(), j = (await call('POST', '/api/msg/device', { pub: d.pub })).body;
    return { cookie, handle, call, dev: { id: j.id, priv: d.priv, pub: d.pub } };
  };
  const A = await mk('a'), B = await mk('b');

  // ---- API: создать архив ----
  const ak = E2E.archiveKey(), meta = { title: 'Мама', source: 'telegram', type: 'dm', members: ['Мама', 'Я'], me: 'Я', count: 3, key: 'tg:5' };
  const sealFor = (k, who, to) => E2E.seal({ ak: k }, who.dev, to);
  let r = await A.call('POST', '/api/msg/archive', { akey: await sealFor(ak, A, [A.dev]), ameta: { v: 1, iv: 'x', ct: 'y' } });
  assert(r.status === 400, 'описание архива — только шифротекстом');
  r = await A.call('POST', '/api/msg/archive', { akey: await sealFor(ak, A, [A.dev, B.dev]), ameta: await E2E.aseal(ak, meta, 'ameta') });
  assert(r.status === 400 && /чуж/.test(r.body.error), 'ключ архива нельзя отдать чужому устройству');
  r = await A.call('POST', '/api/msg/archive', { akey: await sealFor(ak, A, [A.dev]), ameta: await E2E.aseal(ak, meta, 'ameta') });
  assert(r.status === 200 && r.body.id, 'архив создан');
  const id = r.body.id;
  const photo = await E2E.sealFile(new Uint8Array(png()));
  r = await A.call('POST', `/api/msg/archive/${id}/file`, null, photo.data);
  assert(r.status === 200 && r.body.id, 'зашифрованное фото загружено');
  const fileId = r.body.id;
  const msg = (p) => E2E.aseal(ak, p, 'amsg|' + id);
  r = await A.call('POST', `/api/msg/archive/${id}/batch`, { items: [
    { enc: await msg({ t: 'Сынок, ты поел?', a: 'Мама', at: Date.UTC(2023, 0, 5, 10) }) },
    { enc: await msg({ t: 'Да, спасибо!', a: 'Я', at: Date.UTC(2023, 0, 5, 10, 1), q: 'Сынок, ты поел?', qa: 'Мама' }) },
    { enc: await msg({ t: '', a: 'Мама', at: Date.UTC(2023, 0, 5, 10, 2), md: ['photo'], p: { k: photo.k, iv: photo.iv } }), file: fileId },
    { enc: await msg({ t: 'Мама звонок · 5 мин', a: 'Мама', at: Date.UTC(2023, 0, 5, 10, 3), s: 1 }), system: true },
  ] });
  assert(r.status === 200 && r.body.added === 4, 'пачка сообщений добавлена');
  r = await A.call('POST', `/api/msg/archive/${id}/batch`, { items: [{ enc: { v: 2, iv: 'AAAAAAAAAAAAAAAA', ct: 'aGVsbG8=' }, text: 'открытый текст' }, { text: 'привет' }] });
  assert(r.status === 400, 'сообщение без шифротекста не принимается');
  r = await A.call('POST', `/api/msg/archive/${id}/batch`, { items: Array.from({ length: 501 }, () => ({ enc: { v: 2, iv: 'AAAAAAAAAAAAAAAA', ct: 'aGVsbG8=' } })) });
  assert(r.status === 400, 'не больше 500 сообщений за раз');
  r = await B.call('POST', `/api/msg/archive/${id}/batch`, { items: [{ enc: { v: 2, iv: 'AAAAAAAAAAAAAAAA', ct: 'aGVsbG8=' } }] });
  assert(r.status === 404, 'в чужой архив не дописать');
  const dmB = (await B.call('POST', '/api/msg/dm', { handle: A.handle })).body.id;
  const fB = (await B.call('POST', `/api/msg/chat/${dmB}/photo?enc=1`, null, photo.data)).body.id;
  r = await A.call('POST', `/api/msg/archive/${id}/batch`, { items: [{ enc: { v: 2, iv: 'AAAAAAAAAAAAAAAA', ct: 'aGVsbG8=' }, file: fB }] });
  assert(r.status === 400, 'к архиву можно прикрепить только его собственные файлы');

  // ---- чтение: только владелец, на сервере — шифротекст ----
  r = await A.call('GET', '/api/msg/archives');
  const arch = r.body.archives.find((x) => x.id === id);
  assert(arch && arch.messages === 4 && arch.bytes > 0 && r.body.totals.archives === 1 && r.body.limits.batch === 500, 'список архивов: число сообщений и размер');
  const opened = await E2E.aopen((await E2E.open(arch.akey, A.dev, A.dev.pub)).ak, arch.ameta, 'ameta');
  assert(opened.title === 'Мама', 'ключ и описание расшифровываются своим устройством');
  r = await A.call('GET', '/api/msg/chats');
  assert(!r.body.chats.some((c) => c.id === id), 'архив не смешивается с обычными чатами');
  r = await A.call('GET', '/api/msg/chat/' + id);
  assert(r.status === 200 && r.body.chat.kind === 'archive' && r.body.messages.length === 4 && r.body.messages.every((m) => m.text === '' && m.enc?.v === 2), 'сообщения архива на сервере — только шифротекст');
  const m3 = r.body.messages[2];
  assert(m3.file === fileId && (await E2E.aopen(ak, m3.enc, 'amsg|' + id)).p.k === photo.k, 'фото привязано к сообщению');
  r = await A.call('GET', '/api/msg/search?q=' + encodeURIComponent('поел'));
  assert(!r.body.results?.length, 'поиск на сервере архив не видит');
  assert((await B.call('GET', '/api/msg/chat/' + id)).status === 404, 'чужой архив не открыть');
  assert((await B.call('GET', '/api/msg/file/' + fileId)).status === 404, 'и его фото тоже');
  // ---- только чтение ----
  assert((await A.call('POST', `/api/msg/chat/${id}/send`, { text: 'новое' })).status === 403, 'в архив не написать');
  assert((await A.call('POST', `/api/msg/chat/${id}/photo`, null, Buffer.from('x'))).status === 403, 'и фото не отправить');
  const mid = (await A.call('GET', '/api/msg/chat/' + id)).body.messages[0].id;
  assert((await A.call('POST', `/api/msg/message/${mid}/react`, { emoji: '👍' })).status === 403, 'реакции в архиве не ставятся');
  assert((await A.call('POST', `/api/msg/message/${mid}/delete`)).status === 403, 'сообщения архива не удаляются по одному');
  assert((await A.call('POST', `/api/msg/chat/${id}/members`, { add: [B.handle] })).status === 403, 'в архив никого не добавить');
  // ---- ключ — новым своим устройствам ----
  const d2 = await E2E.newDevice(), j2 = (await A.call('POST', '/api/msg/device', { pub: d2.pub })).body, A2 = { id: j2.id, priv: d2.priv, pub: d2.pub };
  r = await A.call('POST', `/api/msg/archive/${id}/key`, { akey: await sealFor(ak, A, [A.dev, A2, B.dev]) });
  assert(r.status === 400, 'передать ключ можно только своим устройствам');
  r = await A.call('POST', `/api/msg/archive/${id}/key`, { akey: await sealFor(ak, A, [A.dev, A2]) });
  assert(r.status === 200, 'ключ передан новому устройству');
  const a2 = (await A.call('GET', '/api/msg/archives')).body.archives.find((x) => x.id === id);
  assert((await E2E.open(a2.akey, A2, A.dev.pub)).ak === ak, 'новое устройство открывает архив');
  r = await A.call('POST', `/api/msg/archive/${id}/meta`, { ameta: await E2E.aseal(ak, { ...meta, title: 'Мамочка' }, 'ameta') });
  assert(r.status === 200, 'переименование — тоже шифротекстом');
  // ---- размер файлов: голосовые и видео — до 20 МБ ----
  assert((await A.call('POST', `/api/msg/archive/${id}/file`, null, Buffer.alloc(9 * 1048576, 1))).status === 200, 'файл архива больше 8 МБ (видео) принимается');
  assert((await A.call('POST', `/api/msg/archive/${id}/file`, null, Buffer.alloc(21 * 1048576, 1))).status === 413, 'больше 20 МБ — нет');
  // ---- удаление ----
  assert((await B.call('POST', `/api/msg/archive/${id}/delete`)).status === 404, 'чужой архив не удалить');
  assert((await A.call('POST', `/api/msg/archive/${id}/delete`)).status === 200 && !(await A.call('GET', '/api/msg/archives')).body.archives.length, 'архив удалён');
  assert((await A.call('GET', '/api/msg/file/' + fileId)).status === 404, 'вместе с фото');
  await A.call('POST', '/api/msg/device/revoke', { id: A2.id });
  await A.call('POST', '/api/msg/device/revoke', { id: A.dev.id }); // в браузере у A будет своё устройство
  await A.call('POST', `/api/msg/chat/${dmB}/send`, { text: 'Привет из Local' });

  // ---- браузер ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-'));
  const waText = '31.12.2023, 21:15 - Сообщения и звонки защищены сквозным шифрованием.\n31.12.2023, 21:15 - Али: С Новым годом!\nВсего самого лучшего 🎉\n01.01.2024, 09:05 - Аюб: Спасибо, брат!\n01.01.2024, 09:07 - Али: IMG-20240101-WA0001.png (файл добавлен)\nкрасиво\n01.01.2024, 09:08 - Али: Это сообщение удалено\n01.01.2024, 09:09 - Али: AUD-20240101-WA0002.wav (файл добавлен)\n01.01.2024, 09:10 - Аюб: Отчёт.pdf (файл добавлен)\n';
  fs.writeFileSync(path.join(dir, 'WhatsApp Chat with Али.zip'), makeZip({ 'WhatsApp Chat with Али.txt': waText, 'IMG-20240101-WA0001.png': png(), 'AUD-20240101-WA0002.wav': wav(), 'Отчёт.pdf': PDF }));
  const tg = { personal_information: { user_id: 111, first_name: 'Аюб' }, chats: { list: [{ name: 'Семья', type: 'private_group', id: 7, messages: [
    { id: 1, type: 'service', date_unixtime: '1672912700', actor: 'Аюб', actor_id: 'user111', action: 'create_group', title: 'Семья', text: '' },
    { id: 2, type: 'message', date_unixtime: '1672912800', from: 'Папа', from_id: 'user9', text: 'Кто приедет в субботу?', reactions: [{ emoji: '👍', count: 2 }] },
    { id: 3, type: 'message', date_unixtime: '1672912860', from: 'Аюб', from_id: 'user111', text: 'Я приеду', reply_to_message_id: 2 },
    { id: 4, type: 'message', date_unixtime: '1672912920', from: 'Папа', from_id: 'user9', photo: '(File not included. Change data exporting settings to download.)', text: 'фото с дачи' },
  ] }] } };
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(tg));

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [];
  const open = async (who, viewport = { width: 1280, height: 860 }) => {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    page.on('dialog', (d) => d.accept());
    return page;
  };
  const shot = (p, n) => p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/' + n : '/dev/null' }).catch(() => {});
  const pa = await open(A);
  await pa.goto(HTTP + '/#messages');
  await pa.waitForSelector(`[data-mopen="${dmB}"]`);
  await pa.click('[data-mimport]');
  await pa.waitForSelector('.imp-howto');
  assert((await pa.textContent('.imp-howto')).includes('Экспорт данных'), 'инструкция: как выгрузить из Telegram');
  await pa.click('[data-isrc="whatsapp"]');
  assert((await pa.textContent('.imp-howto')).includes('Экспорт чата'), 'и из WhatsApp');
  await shot(pa, 'import-pick.png');
  // содержимым, а не путём: Playwright не передаёт файлы с кириллицей в имени по пути
  await pa.setInputFiles('#impFiles', [{ name: 'WhatsApp Chat with Али.zip', mimeType: 'application/zip', buffer: fs.readFileSync(path.join(dir, 'WhatsApp Chat with Али.zip')) }, { name: 'result.json', mimeType: 'application/json', buffer: fs.readFileSync(path.join(dir, 'result.json')) }]);
  await pa.waitForSelector('.imp-chat');
  const rows = await pa.locator('.imp-chat').allTextContents();
  assert(rows.length === 2 && rows.some((t) => t.includes('Али')) && rows.some((t) => t.includes('Семья')), 'сразу две выгрузки: WhatsApp (zip) и Telegram: ' + (await pa.textContent('#mgModal')));
  assert(await pa.isVisible('#impMe') && await pa.isVisible('#impPhotos'), 'спрашивает, кто вы в WhatsApp, и про фото');
  await pa.selectOption('#impMe', 'Аюб');
  await shot(pa, 'import-preview.png');
  await pa.click('[data-igo]');
  await pa.waitForSelector('text=Готово', { timeout: 30000 });
  const doneTxt = await pa.textContent('#mgModal');
  assert(/Перенесено чатов: 2/.test(doneTxt) && /фото: 1/.test(doneTxt) && /голосовых и файлов: 2/.test(doneTxt), 'перенесено 2 чата и фото: ' + doneTxt.replace(/\s+/g, ' ').slice(0, 200));
  await pa.click('#mgModal [data-close]');
  await pa.waitForSelector('.mgarch');
  assert((await pa.locator('.mgarch').count()) === 2, 'папка «📦 Перенесённые чаты» с двумя архивами');
  const archs = (await A.call('GET', '/api/msg/archives')).body.archives;
  const wa = archs.find((x) => x.messages === 7), tga = archs.find((x) => x.messages === 4);
  assert(wa && tga, 'на сервере — два архива: ' + archs.map((x) => x.messages));
  const raw = (await A.call('GET', '/api/msg/chat/' + wa.id)).body.messages;
  assert(raw.every((m) => m.text === '' && m.enc.v === 2) && !JSON.stringify(raw).includes('Новым'), 'сервер не видит текста перенесённых сообщений');
  // WhatsApp-архив: мои справа, фото расшифровано
  await pa.click(`[data-mopen="${wa.id}"]`);
  await pa.waitForSelector('#msgItems .mgmsg');
  assert(!(await pa.$('#msgText')) && !(await pa.$('[data-mcall]')), 'архив только для чтения: нет поля ввода и звонков');
  assert((await pa.textContent('#msgSub')).includes('WhatsApp'), 'подпись: откуда перенесено');
  const mineTxt = await pa.locator('#msgItems .mgmsg.mine .mgtxt').allTextContents();
  assert(mineTxt.includes('Спасибо, брат!'), 'мои сообщения — справа');
  assert((await pa.locator('#msgItems .mgmsg:not(.mine) .mgtxt').allTextContents()).some((t) => t.includes('Всего самого лучшего')), 'многострочное сообщение собеседника');
  await pa.waitForFunction(() => [...document.querySelectorAll('#msgItems img.mgimg')].some((i) => i.src.startsWith('blob:') && i.naturalWidth > 0), null, { timeout: 10000 });
  assert(true, 'фото из zip пересжато, зашифровано и показывается');
  assert((await pa.textContent('#msgItems')).includes('Сообщение удалено') && (await pa.textContent('#msgItems')).includes('31 декабря 2023'), 'удалённое и исходные даты');
  // аудио и файл: расшифровываются только по нажатию
  assert((await pa.locator('#msgItems .mgmedia').count()) === 2, 'аудио и файл — кнопками в сообщениях');
  await pa.click('#msgItems [data-emload]:has-text("Аудио")');
  await pa.waitForFunction(() => { const a = document.querySelector('#msgItems .mgmedia audio'); return a && a.src.startsWith('blob:') && a.duration > 0.5; }, null, { timeout: 10000 });
  assert(true, 'аудио из выгрузки расшифровано и проигрывается');
  // имя проверяем по ссылке: Playwright без экрана подменяет кириллические имена скачанных файлов на «download»
  await pa.evaluate(() => { const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.__dl = this.download; return o.call(this); }; });
  const [fd] = await Promise.all([pa.waitForEvent('download', { timeout: 10000 }), pa.click('#msgItems [data-emload]:has-text("Отчёт.pdf")')]);
  assert(await pa.evaluate(() => window.__dl) === 'Отчёт.pdf' && fs.readFileSync(await fd.path()).equals(PDF), 'файл скачивается с исходным именем и содержимым');
  assert((await pa.locator('#msgItems .mgmsg.mine .mgmedia').count()) === 1, 'файл, отправленный мной, — справа');
  await shot(pa, 'import-whatsapp.png');
  // Telegram-группа: имена, ответ, реакции, служебное
  await pa.click(`[data-mopen="${tga.id}"]`);
  await pa.waitForFunction(() => document.getElementById('msgItems')?.textContent.includes('Кто приедет'));
  const t = await pa.textContent('#msgItems');
  assert(t.includes('Папа') && t.includes('Аюб создал(а) группу') && t.includes('👍 2') && t.includes('не вошло в выгрузку'), 'Telegram: имена, служебное, реакции, отметка о фото');
  assert((await pa.textContent('#msgItems .mgmsg.mine')).includes('Кто приедет в субботу?'), 'ответ с цитатой');
  await shot(pa, 'import-telegram.png');
  // новое устройство: сначала без ключа, после захода со старого — открывает
  const pn = await open(A, { width: 390, height: 800 });
  await pn.goto(HTTP + '/#messages');
  await pn.waitForSelector('[data-marchives]');
  await pn.click('[data-marchives]');
  await pn.waitForSelector('.mgarch');
  assert((await pn.textContent('.msgchats')).includes('ключ есть только на устройстве'), 'новое устройство пока не может прочитать архив');
  await pa.reload(); await pa.waitForSelector('[data-marchives]');
  await pa.waitForFunction(async () => { const j = await (await fetch('/api/msg/archives')).json(); return j.archives.every((a) => Object.keys(a.akey.keys).length >= 2); }, null, { timeout: 30000 });
  await pn.reload(); await pn.waitForSelector('[data-marchives]');
  // ключ доходит до нового устройства не сразу: при полном прогоне машина загружена, поэтому ждём до минуты
  // папка архивов может открыться сама чуть позже: открываем, только пока она закрыта (иначе клик закрыл бы её)
  await pn.waitForFunction(() => { if (document.querySelector('.msgchats')?.textContent.includes('Семья')) return true; if (!document.querySelector('.mgarch')) document.querySelector('[data-marchives]')?.click(); return false; }, null, { timeout: 60000, polling: 1000 });
  await pn.click(`[data-mopen="${tga.id}"]`);
  await pn.waitForFunction(() => document.getElementById('msgItems')?.textContent.includes('Кто приедет'));
  assert(true, 'старое устройство передало ключ — архив открывается на телефоне');
  assert(await pn.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'телефон: без горизонтальной прокрутки');
  await shot(pn, 'import-phone.png');
  // выгрузка своей переписки
  await pa.click('[data-mimport]');
  await pa.waitForSelector('[data-iexport]');
  const [dl] = await Promise.all([pa.waitForEvent('download', { timeout: 20000 }), pa.click('[data-iexport]')]);
  const out = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  assert(out.format === 'local-chats' && out.me === A.handle && out.chats.length === 3, 'выгрузка: свой формат, 3 чата');
  const dmOut = out.chats.find((c) => c.type === 'dm' && c.title === B.handle);
  assert(dmOut && dmOut.messages.some((m) => m.text === 'Привет из Local'), 'личный чат выгружен');
  const back = I.local(out);
  assert(back.chats.length === 3 && back.chats.some((c) => c.title === 'Семья' && c.messages.some((m) => m.from === A.handle && m.text === 'Я приеду')), 'файл читается обратно — переносится на другой сервер Local');
  await pa.click('#mgModal [data-close]');
  // поиск по перенесённым чатам — на устройстве
  const raw2 = await (await fetch(HTTP + '/api/msg/chat/' + tga.id + '?limit=500', { headers: { cookie: A.cookie } })).json();
  assert(raw2.messages.length === 4, 'архив отдаётся пачкой до 500 сообщений (для поиска на устройстве)');
  await pa.fill('#msgSearch', 'суббот');
  await pa.waitForSelector('#msgChats [data-mjump]', { timeout: 15000 });
  const hits = await pa.locator('#msgChats [data-mjump]').allTextContents();
  assert(hits.length === 1 && hits[0].includes('Семья') && hits[0].includes('Кто приедет в субботу?'), 'поиск находит сообщение в перенесённом чате: ' + hits.join(' | '));
  await pa.click('#msgChats [data-mjump]');
  await pa.waitForSelector('#msgItems .mgmsg.flash', { timeout: 8000 });
  assert((await pa.textContent('#msgSub')).includes('Telegram'), 'переход к найденному сообщению в архиве');
  await pa.fill('#msgSearch', 'брат');
  await pa.waitForFunction(() => [...document.querySelectorAll('#msgChats [data-mjump]')].some((b) => b.textContent.includes('Спасибо, брат!') && b.textContent.includes('Вы:')), null, { timeout: 8000 });
  assert(true, 'находит и в WhatsApp-архиве; свои сообщения — «Вы»');
  await pa.fill('#msgSearch', '');
  // удаление
  if (!(await pa.$(`[data-mopen="${wa.id}"]`))) await pa.click('[data-marchives]');
  await pa.click(`[data-mopen="${wa.id}"]`); await pa.waitForSelector('#msgItems .mgmsg');
  await pa.click('.msgtop [data-minfo]');
  await pa.waitForSelector('[data-adelete]');
  await pa.click('[data-adelete]');
  await pa.waitForFunction(() => document.querySelectorAll('.mgarch').length === 1, null, { timeout: 8000 });
  assert((await A.call('GET', '/api/msg/archives')).body.archives.length === 1, 'архив удалён из меню');
  assert(!bad.length, 'без ошибок и нарушений CSP:\n' + [...new Set(bad)].join('\n'));
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('IMPORT: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
