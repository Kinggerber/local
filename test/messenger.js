// Мессенджер: личные диалоги и группы. Кто может писать (настройка, чёрный список), сообщения в реальном времени,
// ответы, правка, удаление, реакции, «прочитано», «печатает…», фото (только участникам), пересылка, закреплённые,
// поиск, группы (кого можно добавить, роли, выход), push; браузер — раздел «💬 Сообщения».
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const M = require('../messenger');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
// маленькая картинка PNG 1×1
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

(async () => {
  // ---- правила ----
  assert(M.cleanText('  привет\r\n\n\n\nмир ').text === 'привет\n\nмир' && M.cleanText('a‮b').text === 'ab' && M.cleanText('   ').error && M.cleanText('x'.repeat(4001)).error, 'текст: переносы можно, невидимые символы и пустое — нет');
  assert(M.cleanText('сука блин').text === 'сука блин', 'личная переписка не цензурируется');
  assert(M.dmKey('b', 'a') === M.dmKey('a', 'b') && M.validateGroup({ title: 'x' }).error && M.validateGroup({ title: 'Семья', emoji: 'abc' }).group.emoji === '👥', 'диалог один на пару; группа — с названием');

  const mk = async (n) => {
    const cookie = await login(`m${n}-${sfx}@test.local`), handle = `m${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c'), D = await mk('d');
  assert((await fetch(HTTP + '/api/msg/chats')).status === 401, 'без входа — 401');
  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);

  // ---- личный диалог ----
  const dm = (await A.call('POST', '/api/msg/dm', { handle: B.handle })).body.id;
  assert(dm && (await B.call('POST', '/api/msg/dm', { handle: A.handle })).body.id === dm, 'у пары людей — один диалог');
  assert((await A.call('POST', '/api/msg/dm', { handle: A.handle })).status === 403, 'себе — нельзя');
  let r = await A.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Привет!\nКак дела?', client: 'c1' });
  const m1 = r.body.message;
  assert(m1.text === 'Привет!\nКак дела?' && m1.mine && m1.from === A.handle, 'сообщение отправлено');
  assert((await A.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Привет!\nКак дела?', client: 'c1' })).body.message.id === m1.id, 'повторная отправка (обрыв связи) не создаёт дубль');
  await wait(() => ev(wb, 'msg_new').length);
  assert(ev(wb, 'msg_new')[0].message.text === 'Привет!\nКак дела?' && ev(wb, 'msg_new')[0].conv === dm, 'B получил сообщение сразу');
  let ch = (await B.call('GET', '/api/msg/chats')).body;
  assert(ch.chats[0].id === dm && ch.chats[0].title === A.handle && ch.chats[0].unread === 1 && ch.unread === 1 && ch.chats[0].last.text.startsWith('Привет'), 'в списке у B: диалог с A, 1 непрочитанное');
  assert((await C.call('GET', `/api/msg/chat/${dm}`)).status === 404 && (await C.call('POST', `/api/msg/chat/${dm}/send`, { text: 'влез' })).status === 404, 'посторонний не читает и не пишет в чужой диалог');
  // печатает, ответ, прочитано
  wb.send({ type: 'msg_typing', conv: dm });
  await wait(() => ev(wa, 'msg_typing').length);
  assert(ev(wa, 'msg_typing')[0].from === B.handle, '«печатает…» доходит');
  wc.send({ type: 'msg_typing', conv: dm });
  assert((await B.call('POST', `/api/msg/chat/${dm}/read`, { last: m1.id })).body.unread === 0, 'B прочитал — непрочитанных нет');
  await wait(() => ev(wa, 'msg_read').length);
  assert(ev(wa, 'msg_read')[0].last === m1.id && ev(wa, 'msg_read')[0].userId, 'A видит: прочитано (✓✓)');
  r = await B.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Отлично!', reply: m1.id });
  const m2 = r.body.message;
  assert(m2.reply.id === m1.id && m2.reply.from === A.handle && m2.reply.text.startsWith('Привет'), 'ответ на сообщение — с цитатой');
  assert(!ev(wa, 'msg_typing').some((e) => e.from === C.handle), '«печатает» постороннего не доходит');
  // правка, реакции, удаление
  r = await A.call('POST', `/api/msg/message/${m1.id}/edit`, { text: 'Привет! Как ты?' });
  assert(r.body.message.edited && r.body.message.text === 'Привет! Как ты?', 'правка своего');
  await wait(() => ev(wb, 'msg_edit').length);
  assert((await B.call('POST', `/api/msg/message/${m1.id}/edit`, { text: 'взлом' })).status === 403, 'чужое не править');
  r = await B.call('POST', `/api/msg/message/${m1.id}/react`, { emoji: '❤️' });
  assert(r.body.reactions[0].emoji === '❤️' && r.body.reactions[0].count === 1, 'реакция');
  await wait(() => ev(wa, 'msg_react').length);
  assert((await B.call('POST', `/api/msg/message/${m1.id}/react`, { emoji: '💩' })).status === 400, 'только реакции из набора');
  assert((await B.call('POST', `/api/msg/message/${m1.id}/react`, { emoji: '❤️' })).body.reactions.length === 0, 'повторное нажатие снимает реакцию');
  assert((await B.call('POST', `/api/msg/message/${m1.id}/delete`)).status === 403, 'чужое в личке не удалить');
  r = await B.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Ошибся чатом' });
  assert((await B.call('POST', `/api/msg/message/${r.body.message.id}/delete`)).status === 200, 'своё — удалить у всех');
  await wait(() => ev(wa, 'msg_delete').length);
  const hist = (await A.call('GET', `/api/msg/chat/${dm}`)).body;
  assert(hist.messages.find((x) => x.id === r.body.message.id).deleted && hist.messages.find((x) => x.id === r.body.message.id).text === '', 'удалённое — без текста у всех');
  // закреплённое
  await A.call('POST', `/api/msg/message/${m2.id}/pin`, {});
  assert((await B.call('GET', `/api/msg/chat/${dm}`)).body.pins[0].id === m2.id, 'закреплённое видно обоим');
  // фото
  const up = await fetch(`${HTTP}/api/msg/chat/${dm}/photo`, { method: 'POST', headers: { cookie: A.cookie, origin: ORIGIN, 'content-type': 'image/png' }, body: PNG });
  const fid = (await up.json()).id;
  r = await A.call('POST', `/api/msg/chat/${dm}/send`, { file: fid, text: '' });
  assert(r.body.message.file === fid, 'фото отправлено');
  assert((await fetch(`${HTTP}/api/msg/file/${fid}`, { headers: { cookie: B.cookie } })).status === 200 && (await fetch(`${HTTP}/api/msg/file/${fid}`, { headers: { cookie: C.cookie } })).status === 404, 'фото открывается только участникам');
  const upC = await fetch(`${HTTP}/api/msg/chat/${dm}/photo`, { method: 'POST', headers: { cookie: C.cookie, origin: ORIGIN, 'content-type': 'image/png' }, body: PNG });
  assert(upC.status === 404, 'посторонний не загрузит фото в чужой чат');
  // поиск
  const found = (await B.call('GET', '/api/msg/search?q=как ты')).body.results;
  assert(found.length === 1 && found[0].id === m1.id && (await C.call('GET', '/api/msg/search?q=как ты')).body.results.length === 0, 'поиск по своим чатам; чужое не находится');

  // ---- кто может писать: настройка и чёрный список ----
  await C.call('POST', '/api/msg/privacy', { dm_from: 'friends' });
  assert((await A.call('POST', '/api/msg/dm', { handle: C.handle })).status === 403, 'C принимает только от друзей — A (не друг) написать не может');
  await A.call('POST', '/api/friends', { action: 'request', handle: C.handle });
  await C.call('POST', '/api/friends', { action: 'accept', handle: A.handle });
  const dmAC = (await A.call('POST', '/api/msg/dm', { handle: C.handle })).body.id;
  assert(dmAC, 'друг — может');
  await C.call('POST', '/api/msg/block', { handle: A.handle });
  assert((await A.call('POST', `/api/msg/chat/${dmAC}/send`, { text: 'ау' })).status === 403 && (await A.call('POST', '/api/msg/dm', { handle: C.handle })).status === 403, 'заблокировал — сообщения не проходят');
  assert((await C.call('POST', '/api/msg/block', { handle: A.handle, on: false })).body.blocks.length === 0, 'разблокировал');

  // ---- группа ----
  r = await A.call('POST', '/api/msg/group', { title: 'Семья', emoji: '🏠', members: [B.handle, C.handle, D.handle] });
  const g = r.body.id;
  assert(r.body.added.sort().join() === [B.handle, C.handle].sort().join() && r.body.skipped.includes(D.handle), 'в группу добавлены B (есть диалог) и C (друг), D (чужой) — нет');
  await wait(() => ev(wb, 'msg_chat').some((e) => e.conv === g));
  r = await C.call('POST', `/api/msg/chat/${g}/send`, { text: 'Всем привет 👋' });
  await wait(() => ev(wb, 'msg_new').some((e) => e.conv === g && e.message.text === 'Всем привет 👋') && ev(wa, 'msg_new').some((e) => e.conv === g && e.message.text === 'Всем привет 👋'));
  assert(true, 'сообщение в группе — всем участникам');
  assert((await B.call('POST', `/api/msg/message/${r.body.message.id}/delete`)).status === 403 && (await A.call('POST', `/api/msg/message/${r.body.message.id}/delete`)).status === 200, 'в группе чужое удаляют только владелец и админы');
  assert((await B.call('POST', `/api/msg/chat/${g}/settings`, { title: 'Взлом' })).status === 403 && (await B.call('POST', `/api/msg/chat/${g}/members`, { remove: C.handle })).status === 403, 'обычный участник не переименует и не удалит других');
  await A.call('POST', `/api/msg/chat/${g}/members`, { role: { handle: B.handle, role: 'admin' } });
  assert((await B.call('POST', `/api/msg/chat/${g}/settings`, { title: 'Наша семья', emoji: '❤️' })).status === 200, 'админ переименовал');
  assert((await B.call('POST', `/api/msg/chat/${g}/members`, { remove: A.handle })).status === 403, 'владельца не удалить');
  assert((await A.call('POST', `/api/msg/chat/${g}/members`, { remove: C.handle })).status === 200 && (await C.call('GET', `/api/msg/chat/${g}`)).status === 404, 'удалённый участник больше не видит группу');
  await A.call('POST', `/api/msg/chat/${g}/members`, { leave: true });
  const gb = (await B.call('GET', `/api/msg/chat/${g}`)).body;
  assert(gb.chat.title === 'Наша семья' && gb.chat.members.find((x) => x.handle === B.handle).role === 'owner' && gb.messages.some((x) => x.kind === 'system' && /вышел/.test(x.text)), 'владелец вышел — владельцем стал B; системные сообщения');
  // пересылка
  r = await B.call('POST', `/api/msg/message/${m1.id}/forward`, { to: g });
  assert(r.body.message.forwarded === A.handle && r.body.message.text === 'Привет! Как ты?', 'пересылка с подписью автора');
  assert((await C.call('POST', `/api/msg/message/${m1.id}/forward`, { to: dmAC })).status === 404, 'чужое не переслать');
  // заглушить чат
  await B.call('POST', `/api/msg/chat/${dm}/settings`, { muted: true, pinned: true });
  ch = (await B.call('GET', '/api/msg/chats')).body;
  assert(ch.chats[0].id === dm && ch.chats[0].muted && ch.chats[0].pinned, 'закреплённый чат — сверху, звук выключен');
  // удалил аккаунт — его сообщения стёрты и в чужих чатах
  const E = await mk('e');
  await A.call('POST', '/api/friends', { action: 'request', handle: E.handle });
  const dmAE = (await E.call('POST', '/api/msg/dm', { handle: A.handle })).body.id;
  await E.call('POST', `/api/msg/chat/${dmAE}/send`, { text: 'мой секрет' });
  assert((await E.call('POST', '/api/me/delete', { confirm: E.handle })).status === 200, 'E удалил аккаунт');
  const ae = (await A.call('GET', `/api/msg/chat/${dmAE}`)).body;
  assert(ae.messages.length === 1 && ae.messages[0].deleted && ae.messages[0].text === '' && ae.chat.title === 'Удалённый аккаунт', 'сообщения удалённого аккаунта стёрты и у собеседника');
  // ---- сквозное шифрование (ключи устройств создаются здесь, как в браузере) ----
  const E2E = require('../public/e2e.js');
  const dev = async (who) => { const d = await E2E.newDevice(); const r = await who.call('POST', '/api/msg/device', { pub: d.pub }); return { ...d, id: r.body.id, r }; };
  assert((await A.call('POST', '/api/msg/device', { pub: 'abc' })).status === 400, 'неверный ключ устройства — отказ');
  const dA = await dev(A);
  const dB = await dev(B), dC = await dev(C);
  assert(dA.id && dB.id && (await A.call('POST', '/api/msg/device', { pub: dA.pub })).body.id === dA.id, 'устройства зарегистрированы; повторная регистрация того же ключа — то же устройство');
  await wait(() => ev(wa, 'msg_keys').length);
  assert(ev(wa, 'msg_keys').length >= 1, 'собеседник узнаёт о новом устройстве (меняется код безопасности)');
  const devs = (await A.call('GET', `/api/msg/chat/${dm}`)).body.chat.devices;
  assert(devs.length === 2 && devs.every((d) => d.pub && !d.revoked), 'в личном чате видны открытые ключи обоих (закрытых у сервера нет)');
  const box = await E2E.seal({ t: 'Пароль от сейфа 4815' }, dA, [dA, dB]);
  r = await A.call('POST', `/api/msg/chat/${dm}/send`, { enc: box });
  const em = r.body.message;
  assert(r.status === 200 && em.text === '' && em.enc && em.encPub === dA.pub, 'зашифрованное принято: текста у сервера нет');
  assert((await E2E.open(em.enc, dB, em.encPub)).t === 'Пароль от сейфа 4815' && (await E2E.open(em.enc, dA, em.encPub)).t === 'Пароль от сейфа 4815', 'B (и другое устройство A) расшифровывают');
  let failC = false; try { await E2E.open(em.enc, { ...dC }, em.encPub); } catch { failC = true; }
  assert(failC, 'чужое устройство расшифровать не может');
  assert(!JSON.stringify((await B.call('GET', `/api/msg/chat/${dm}`)).body).includes('4815') && (await B.call('GET', '/api/msg/search?q=сейф')).body.results.length === 0, 'на сервере нет открытого текста: ни в чате, ни в поиске');
  const chB = (await B.call('GET', '/api/msg/chats')).body.chats.find((x) => x.id === dm);
  assert(chB.last.enc && chB.last.text.includes('🔒'), 'в списке чатов — «🔒 Зашифрованное сообщение», браузер расшифрует сам');
  assert((await B.call('POST', `/api/msg/chat/${g}/send`, { enc: await E2E.seal({ t: 'x' }, dB, [dB]) })).status === 400, 'в группе шифрование не принимается (пока только личные)');
  assert((await A.call('POST', `/api/msg/chat/${dm}/send`, { enc: await E2E.seal({ t: 'x' }, dA, [dA, dC]) })).status === 400, 'адресовать чужому устройству (не участнику) нельзя');
  assert((await A.call('POST', `/api/msg/chat/${dm}/send`, { enc: await E2E.seal({ t: 'x' }, { ...dA, id: dB.id }, [dB]) })).status === 400, 'выдать себя за чужое устройство нельзя');
  assert([400, 413].includes((await A.call('POST', `/api/msg/chat/${dm}/send`, { enc: { ...box, ct: 'A'.repeat(125000) } })).status), 'слишком большое — отказ');
  assert((await B.call('POST', `/api/msg/message/${em.id}/forward`, { to: g })).status === 400, 'сервер не пересылает зашифрованное (он его не видит)');
  assert((await A.call('POST', `/api/msg/message/${em.id}/edit`, { text: 'открытым текстом' })).status === 400, 'зашифрованное правится только зашифрованным');
  r = await A.call('POST', `/api/msg/message/${em.id}/edit`, { enc: await E2E.seal({ t: 'Код сменил' }, dA, [dA, dB]) });
  assert(r.body.message.edited && (await E2E.open(r.body.message.enc, dB, dA.pub)).t === 'Код сменил', 'правка зашифрованного');
  // зашифрованное фото
  const sf = await E2E.sealFile(PNG);
  const upE = await fetch(`${HTTP}/api/msg/chat/${dm}/photo?enc=1`, { method: 'POST', headers: { cookie: A.cookie, origin: ORIGIN, 'content-type': 'application/octet-stream' }, body: sf.data });
  const efid = (await upE.json()).id;
  assert((await A.call('POST', `/api/msg/chat/${dm}/send`, { file: efid, text: '' })).status === 400, 'зашифрованное фото без шифрования не отправить');
  r = await A.call('POST', `/api/msg/chat/${dm}/send`, { file: efid, enc: await E2E.seal({ t: '', f: { id: efid, k: sf.k, iv: sf.iv, mime: 'image/png' } }, dA, [dA, dB]) });
  const fbytes = new Uint8Array(await (await fetch(`${HTTP}/api/msg/file/${efid}`, { headers: { cookie: B.cookie } })).arrayBuffer());
  const pf = await E2E.open(r.body.message.enc, dB, dA.pub);
  assert(fbytes[1] !== 0x50 && Buffer.from(await E2E.openFile(fbytes, pf.f.k, pf.f.iv)).equals(PNG), 'фото на сервере — шифротекст; B расшифровал исходное');
  // отключённое устройство
  const dB2 = await dev(B);
  assert((await B.call('POST', '/api/msg/device/revoke', { id: dB2.id })).body.devices.find((d) => d.id === dB2.id).revoked, 'устройство отключено');
  assert((await A.call('POST', `/api/msg/chat/${dm}/send`, { enc: await E2E.seal({ t: 'x' }, dA, [dA, dB, dB2]) })).status === 400, 'отключённому устройству сообщения не адресуются');
  assert((await B.call('POST', '/api/msg/device', { pub: dB2.pub })).body.revoked, 'отключённый ключ заново не включить — только новый');
  assert(await E2E.safetyCode([dA.pub], [dB.pub]) === await E2E.safetyCode([dB.pub], [dA.pub]) && await E2E.safetyCode([dA.pub], [dB.pub]) !== await E2E.safetyCode([dA.pub], [dB.pub, dB2.pub]), 'код безопасности одинаков у обоих и меняется с новым устройством');
  for (const w of [wa, wb, wc]) w.ws.close();
  if (process.env.MSG_API_ONLY) return console.log('MESSENGER: API пройдено');

  // ---- браузер: два человека переписываются вживую ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [];
  const open = async (who, viewport) => {
    const ctx = await browser.newContext({ viewport });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    page.on('dialog', (d) => d.accept());
    return page;
  };
  await B.call('POST', `/api/msg/chat/${dm}/settings`, { muted: false });
  await A.call('POST', `/api/msg/chat/${dm}/send`, { text: 'Ты где?' });
  const pa = await open(A, { width: 1280, height: 860 }), pb = await open(B, { width: 1280, height: 860 });
  await pb.goto(HTTP + '/');
  await pb.waitForFunction(() => !document.getElementById('msgBadge').hidden, null, { timeout: 15000 });
  assert(Number(await pb.textContent('#msgBadge')) >= 1, 'на кнопке «Сообщения» — число непрочитанных');
  await pa.goto(HTTP + '/#messages'); await pb.click('[data-section="messages"]');
  await pa.waitForSelector(`[data-mopen="${dm}"]`); await pb.waitForSelector(`[data-mopen="${dm}"]`);
  assert((await pb.textContent(`[data-mopen="${dm}"]`)).includes('Ты где?'), 'в списке — последнее сообщение');
  await pa.click(`[data-mopen="${dm}"]`); await pb.click(`[data-mopen="${dm}"]`);
  await pb.waitForSelector('#msgItems .mgmsg');
  await pb.waitForFunction(() => document.getElementById('msgBadge').hidden, null, { timeout: 8000 });
  assert(true, 'открыл чат — непрочитанные сброшены');
  assert(await pb.isVisible('#msgPins') && (await pb.textContent('#msgPins')).includes('Отлично'), 'закреплённое сверху');
  // A печатает — B видит «печатает…»; Enter отправляет
  await pa.type('#msgText', 'Уже еду', { delay: 20 });
  await pb.waitForFunction(() => /печатает/.test(document.getElementById('msgSub').textContent), null, { timeout: 8000 });
  assert(true, 'B видит «печатает…»');
  await pa.press('#msgText', 'Enter');
  await pb.waitForFunction(() => [...document.querySelectorAll('#msgItems .mgtxt')].some((x) => x.textContent === 'Уже еду'), null, { timeout: 8000 });
  await pa.waitForFunction(() => document.getElementById('msgText').value === '', null, { timeout: 5000 });
  assert(true, 'сообщение пришло к B сразу, поле очищено');
  await pa.waitForFunction(() => document.querySelector('#msgItems .mgmsg.mine:last-child .mgtick.read'), null, { timeout: 8000 });
  assert(true, 'у A — ✓✓ прочитано');
  // B отвечает через меню и ставит реакцию
  const last = pb.locator('#msgItems .mgmsg:not(.mine)').filter({ hasText: 'Уже еду' }).last().locator('.mgbub');
  await last.click();
  await pb.click('#mgMenu [data-mact="reply"]');
  assert((await pb.textContent('#msgBar')).includes('Уже еду'), 'ответ: цитата над полем');
  await pb.fill('#msgText', 'Жду у входа');
  await pb.click('.mgsend');
  await pa.waitForFunction(() => [...document.querySelectorAll('#msgItems .mgmsg')].some((x) => x.querySelector('.mgquote') && x.textContent.includes('Жду у входа')), null, { timeout: 8000 });
  assert(true, 'A получил ответ с цитатой');
  await last.click();
  await pb.click('#mgMenu [data-mreact="🔥"]');
  await pa.waitForFunction(() => [...document.querySelectorAll('.mgreacts button')].some((x) => x.textContent.includes('🔥')), null, { timeout: 8000 });
  assert(true, 'реакция видна у A');
  // правка последнего своего (стрелка вверх) — у собеседника «изм.»
  await pa.click('#msgText'); await pa.press('#msgText', 'ArrowUp');
  assert((await pa.textContent('#msgBar')).includes('Правка'), 'стрелка ↑ — правка своего последнего');
  await pa.fill('#msgText', 'Уже еду, буду через 5 минут'); await pa.press('#msgText', 'Enter');
  await pb.waitForFunction(() => [...document.querySelectorAll('#msgItems .mgmsg')].some((x) => x.textContent.includes('через 5 минут') && x.textContent.includes('изм.')), null, { timeout: 8000 });
  assert(true, 'правка видна у B с пометкой «изм.»');
  // фото
  await pa.setInputFiles('#msgFile', { name: 'p.png', mimeType: 'image/png', buffer: PNG });
  await pb.waitForFunction(() => [...document.querySelectorAll('#msgItems img.mgimg')].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 });
  assert(true, 'фото пришло и открывается');
  // группа из браузера
  await pa.click('[data-mnewgroup]');
  await pa.fill('#mgModal [name=title]', 'Поездка');
  await pa.check(`#mgModal [name=m][value="${B.handle}"]`);
  await pa.click('#mgModal form button:not([type])');
  await pa.waitForFunction(() => document.querySelector('.mgtitle b')?.textContent === 'Поездка', null, { timeout: 8000 });
  await pb.waitForFunction(() => [...document.querySelectorAll('.mgchat b')].some((b) => b.textContent.includes('Поездка')), null, { timeout: 8000 });
  assert(true, 'группа создана, у B появилась в списке');
  // ---- шифрование в браузере ----
  await pa.click(`[data-mopen="${dm}"]`); await pa.waitForFunction(() => document.querySelector('.mgtitle b')?.textContent !== 'Поездка');
  const stored = (await A.call('GET', `/api/msg/chat/${dm}`)).body.messages;
  const typed = stored.find((x) => x.reply && x.enc && x.from === B.handle);
  assert(typed && typed.text === '' && !JSON.stringify(stored).includes('Жду у входа'), 'набранное в браузере ушло зашифрованным: сервер хранит только шифротекст');
  assert((await pb.textContent('#msgSub')).includes('сквозное шифрование') && await pb.locator('#msgItems .mgmsg').filter({ hasText: 'Жду у входа' }).locator('.mgmeta').textContent().then((t) => t.includes('🔒')), 'в чате — «🔒 сквозное шифрование» и замок у сообщений');
  await pa.click('.msgtop [data-minfo]'); await pb.click('.msgtop [data-minfo]');
  await pa.waitForSelector('#mgSafety .mgcode'); await pb.waitForSelector('#mgSafety .mgcode');
  const codeA = await pa.textContent('#mgSafety .mgcode'), codeB = await pb.textContent('#mgSafety .mgcode');
  assert(codeA.length >= 60 && codeA === codeB, 'код безопасности у A и B совпадает');
  await pb.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/msg-safety.png' : '/dev/null' }).catch(() => {});
  await pa.click('[data-mverify]');
  await pa.waitForSelector('#mgSafety .mgok');
  await pa.click('#mgModal [data-close]'); await pb.click('#mgModal [data-close]');
  // телефон: один экран — список, затем чат и «‹» назад
  const pm = await open(B, { width: 390, height: 800 });
  await pm.goto(HTTP + '/#messages');
  await pm.waitForSelector(`[data-mopen="${dm}"]`);
  assert(!(await pm.isVisible('#msgConv')), 'телефон: сначала только список');
  await pm.click(`[data-mopen="${dm}"]`);
  await pm.waitForSelector('#msgText');
  assert(!(await pm.isVisible('.msglist')) && await pm.isVisible('[data-mback]'), 'телефон: открыт только чат');
  assert(await pm.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'телефон: без горизонтальной прокрутки');
  await pm.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/msg-phone.png' : '/dev/null' }).catch(() => {});
  await pb.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/msg-desk.png' : '/dev/null' }).catch(() => {});
  // телефон B — новое устройство: старое не прочитать, новое — да; у A — предупреждение о смене кода
  assert(await pm.locator('#msgItems .mgdel').filter({ hasText: 'Пришло до входа' }).count() >= 1, 'новое устройство не читает сообщения, пришедшие до него');
  await pa.waitForSelector('#msgWarn:not([hidden])', { timeout: 10000 });
  assert((await pa.textContent('#msgWarn')).includes('изменился'), 'A предупреждён: у B новое устройство, код безопасности изменился');
  await pa.fill('#msgText', 'Это видно и на телефоне'); await pa.press('#msgText', 'Enter');
  await pm.waitForFunction(() => [...document.querySelectorAll('#msgItems .mgtxt')].some((x) => x.textContent === 'Это видно и на телефоне'), null, { timeout: 8000 });
  assert(true, 'новое сообщение шифруется и для нового устройства');
  await pm.click('[data-mback]');
  assert(await pm.isVisible('.msglist'), 'телефон: «‹» — назад к списку');
  assert(!bad.length, 'без ошибок и нарушений CSP:\n' + [...new Set(bad)].join('\n'));
  await browser.close();
  console.log('MESSENGER: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
