// Звонки в чатах: кто может звонить, вызов и отказ, запись в чате (длительность или «пропущенный»), чёрный список,
// «встретиться в 3D» (участок открыт собеседнику только по приглашению и пока идёт звонок);
// браузеры с поддельной камерой: видеозвонок, камеру выключают и включают без переподключения, завершение.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const mk = async (n) => {
    const cookie = await login(`k${n}-${sfx}@test.local`), handle = `k${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  const dm = (await A.call('POST', '/api/msg/dm', { handle: B.handle })).body.id;
  await A.call('POST', '/api/msg/chat/' + dm + '/send', { text: 'Созвонимся?' });
  await A.call('POST', '/api/friends', { action: 'request', handle: C.handle });
  await C.call('POST', '/api/friends', { action: 'accept', handle: A.handle });
  const g = (await A.call('POST', '/api/msg/group', { title: 'Звонки', emoji: '📞', members: [B.handle, C.handle] })).body.id;
  assert(dm && g, 'есть личный чат и группа');
  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);

  // ---- доступ ----
  wc.send({ type: 'voice_join', channel: 'call:' + dm });
  await wait(() => ev(wc, 'voice_error').length);
  assert(/свой чат/.test(ev(wc, 'voice_error')[0].message), 'в чужой личный чат не позвонить');
  wb.send({ type: 'voice_call_ring', conv: dm });
  await wait(() => ev(wb, 'voice_error').length);
  assert(/Сначала начните/.test(ev(wb, 'voice_error')[0].message), 'звонок «в никуда» без входа в него не рассылается');
  wa.send({ type: 'voice_join', channel: 'call:' + dm, video: true });
  await wait(() => ev(wa, 'voice_joined').length);
  let j = ev(wa, 'voice_joined')[0];
  assert(j.cap === 2 && j.title === '📞 ' + B.handle && !j.peers.length, 'личный звонок — на двоих');

  // ---- вызов и отказ: пропущенный ----
  wa.send({ type: 'voice_call_ring', conv: dm, video: true });
  await wait(() => ev(wb, 'voice_call_incoming').length && ev(wa, 'voice_call_ringing').length);
  const inc = ev(wb, 'voice_call_incoming')[0];
  assert(inc.from === A.handle && inc.video === true && inc.group === false && inc.conv === dm, 'B видит входящий видеозвонок от A');
  assert(ev(wa, 'voice_call_ringing')[0].online >= 1, 'A знает, что B в сети');
  assert(!ev(wc, 'voice_call_incoming').length, 'посторонний не получает вызов');
  wa.send({ type: 'voice_call_ring', conv: dm, video: true });
  await sleep(400);
  assert(ev(wb, 'voice_call_incoming').length === 1, 'повторный вызов не чаще раза в 10 секунд');
  wb.send({ type: 'voice_call_decline', conv: dm });
  await wait(() => ev(wa, 'voice_call_declined').length);
  assert(ev(wa, 'voice_call_declined')[0].handle === B.handle, 'отказ дошёл до звонящего');
  wa.send({ type: 'voice_leave' });
  await wait(() => ev(wb, 'msg_new').some((e) => e.conv === dm && /Пропущенный звонок от/.test(e.message.text)));
  const miss = ev(wb, 'msg_new').find((e) => e.conv === dm && /Пропущенный/.test(e.message.text)).message;
  assert(miss.kind === 'system' && miss.text === '🎥 Пропущенный звонок от ' + A.handle, 'в чате — «пропущенный видеозвонок»');

  // ---- чёрный список ----
  await B.call('POST', '/api/msg/block', { handle: A.handle });
  wa.send({ type: 'voice_join', channel: 'call:' + dm });
  await wait(() => ev(wa, 'voice_error').length);
  assert(/нельзя позвонить/.test(ev(wa, 'voice_error')[0].message), 'заблокировали — позвонить нельзя');
  await B.call('POST', '/api/msg/block', { handle: A.handle, on: false });

  // ---- разговор, 3D по приглашению, запись о звонке ----
  await A.call('POST', '/api/world/visibility', { visibility: 'me' });
  wa.send({ type: 'voice_join', channel: 'call:' + dm });
  await wait(() => ev(wa, 'voice_joined').length === 2);
  wb.send({ type: 'voice_join', channel: 'call:' + dm, video: true });
  await wait(() => ev(wb, 'voice_joined').length && ev(wa, 'voice_peer').some((e) => e.action === 'join'));
  assert(ev(wb, 'voice_joined')[0].peers[0].handle === A.handle && ev(wa, 'voice_peer').find((e) => e.action === 'join').peer.video === true, 'B принял звонок с видео');
  wb.send({ type: 'voice_state', muted: false, video: false });
  await wait(() => ev(wa, 'voice_peer').some((e) => e.action === 'state'));
  assert(ev(wa, 'voice_peer').find((e) => e.action === 'state').video === false, 'видно, что B выключил камеру');
  wc.send({ type: 'voice_join', channel: 'call:' + dm });
  await wait(() => ev(wc, 'voice_error').length === 2);
  assert(ev(wc, 'voice_error').length === 2, 'третьему в личный звонок нельзя');
  assert((await B.call('GET', '/api/world/plot/' + A.handle)).status === 403, 'участок закрыт — без приглашения не зайти даже во время звонка');
  wa.send({ type: 'voice_call_3d', conv: dm });
  await wait(() => ev(wb, 'voice_call_3d').length);
  assert(ev(wb, 'voice_call_3d')[0].owner === A.handle, 'B получил приглашение «встретиться в 3D»');
  assert((await B.call('GET', '/api/world/plot/' + A.handle)).status === 200, 'по приглашению — B может зайти на участок A');
  assert((await C.call('GET', '/api/world/plot/' + A.handle)).status === 403, 'а посторонний — нет');
  wc.send({ type: 'voice_call_3d', conv: dm });
  await wait(() => ev(wc, 'voice_error').length === 3);
  assert(ev(wc, 'voice_error').length === 3, 'чужой не зовёт в 3D из чужого чата');
  wb.send({ type: 'world_join', owner: A.handle });
  await wait(() => ev(wb, 'world_joined').length);
  wb.send({ type: 'voice_leave' });
  await wait(() => ev(wb, 'world_kicked').length);
  assert(/Звонок закончился/.test(ev(wb, 'world_kicked')[0].message), 'звонок закончился — гость вернулся домой');
  assert((await B.call('GET', '/api/world/plot/' + A.handle)).status === 403, 'после звонка участок снова закрыт');
  wa.send({ type: 'voice_leave' });
  await wait(() => ev(wa, 'msg_new').some((e) => e.conv === dm && /Звонок · \d+ мин/.test(e.message.text)));
  assert(ev(wa, 'msg_new').find((e) => e.conv === dm && /Звонок ·/.test(e.message.text)).message.text === '📞 Звонок · 1 мин', 'в чате — запись о звонке с длительностью');
  await A.call('POST', '/api/world/visibility', { visibility: 'friends' });

  // ---- группа ----
  wc.send({ type: 'voice_join', channel: 'call:' + g });
  await wait(() => ev(wc, 'voice_joined').length);
  j = ev(wc, 'voice_joined')[0];
  assert(j.cap === 8 && j.title.includes('Звонки'), 'звонок в группе — до 8 человек');
  wc.send({ type: 'voice_call_ring', conv: g });
  await wait(() => ev(wa, 'voice_call_incoming').some((e) => e.conv === g) && ev(wb, 'voice_call_incoming').some((e) => e.conv === g));
  assert(ev(wa, 'voice_call_incoming').find((e) => e.conv === g).group === true, 'вызов в группе пришёл всем участникам');
  wc.send({ type: 'voice_leave' });
  for (const x of [wa, wb, wc]) x.ws.close();
  await sleep(10500); // A звонил меньше 10 секунд назад — ограничение частоты вызовов

  // ---- браузеры: видеозвонок ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const bad = [];
  const open = async (who, viewport) => {
    const ctx = await browser.newContext({ viewport, permissions: ['microphone', 'camera'] });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => bad.push('ошибка: ' + e.message));
    page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    await page.goto(HTTP + '/#messages');
    await page.waitForSelector(`[data-mopen="${dm}"]`);
    await page.click(`[data-mopen="${dm}"]`);
    await page.waitForSelector('[data-mcall="video"]');
    return page;
  };
  const pa = await open(A, { width: 1280, height: 800 }), pb = await open(B, { width: 390, height: 780 });
  await pa.click('[data-mcall="video"]');
  await pa.waitForSelector('#callWin .cwait');
  assert(/Звоним/.test(await pa.textContent('#callWin .cwait')), 'A видит «Звоним…»');
  await pb.waitForSelector('.call-ring [data-caccept="video"]');
  assert((await pb.textContent('.call-ring h2')).includes('Видеозвонок от ' + A.handle), 'у B — окно входящего видеозвонка');
  await pb.click('.call-ring [data-caccept="video"]');
  const remoteVideo = (p) => p.waitForFunction(() => {
    const v = [...document.querySelectorAll('#callWin .ctile.vid:not([data-vp="me"]) video')][0];
    return v && v.videoWidth > 0 && [...V.peers.values()].some((x) => x.pc?.connectionState === 'connected');
  }, null, { timeout: 25000 });
  await remoteVideo(pa); await remoteVideo(pb);
  assert(true, 'оба видят видео друг друга (напрямую, WebRTC)');
  assert(await pa.$('#callWin .ctile.vid[data-vp="me"]') && await pb.$('#callWin .ctile.vid[data-vp="me"]'), 'и себя в маленьком окне');
  await pa.waitForFunction(() => /\d+:\d\d/.test(document.querySelector('#callWin [data-ctime]').textContent));
  assert(true, 'идёт счётчик времени разговора');
  const shots = process.env.SHOT_DIR;
  if (shots) { await pa.screenshot({ path: shots + '/call-desktop.png' }); await pb.screenshot({ path: shots + '/call-phone.png' }); }
  // камера выкл/вкл — без нового соединения
  await pb.evaluate(() => { window.__pc = [...V.peers.values()][0].pc; });
  await pb.click('#callWin [data-ccam]');
  await pa.waitForFunction(() => !document.querySelector('#callWin .ctile:not([data-vp="me"])').classList.contains('vid'));
  assert(!(await pb.$('#callWin .ctile.vid[data-vp="me"]')), 'B выключил камеру — A видит аватар вместо видео');
  await pb.click('#callWin [data-ccam]');
  await remoteVideo(pa);
  assert(await pb.evaluate(() => [...V.peers.values()][0].pc === window.__pc), 'камера снова включена без переподключения');
  await pa.click('#callWin [data-cmute]');
  await pb.waitForFunction(() => /🔇/.test(document.querySelector('#callWin .ctile:not([data-vp="me"]) .cname').textContent));
  assert(await pa.evaluate(() => V.stream.getAudioTracks().every((t) => !t.enabled)), 'микрофон выключен по-настоящему');
  await pa.click('#callWin [data-cmute]');
  // встретиться в 3D
  await pa.click('#callWin [data-c3d]');
  await pb.waitForSelector('.app-bar[data-bar="call3d"] [data-bar-go]');
  assert((await pb.textContent('.app-bar[data-bar="call3d"]')).includes(A.handle), 'B видит «зовёт встретиться в 3D»');
  assert(await pa.$('#callWin.min'), 'у A окно звонка свернулось, звонок идёт дальше');
  if (shots) await pa.screenshot({ path: shots + '/call-3d.png' });
  assert(await pb.evaluate(async (h) => (await fetch('/api/world/plot/' + h)).status, A.handle) === 200, 'B может зайти на участок A');
  // завершение
  await pa.click('#callWin [data-chang]');
  await pb.waitForSelector('#callWin', { state: 'detached' });
  assert(!(await pb.$('.app-bar[data-bar="call3d"]')), 'у B звонок закончился сам, приглашение убрано');
  await pb.waitForFunction(() => [...document.querySelectorAll('#msgItems .mgsys')].some((x) => /Видеозвонок · \d+ мин/.test(x.textContent)), null, { timeout: 10000 });
  assert(true, 'в чате — «🎥 Видеозвонок · N мин»');
  // заблокированному — кнопок звонка нет
  await B.call('POST', '/api/msg/block', { handle: A.handle });
  await pb.reload(); await pb.waitForSelector(`[data-mopen="${dm}"]`); await pb.click(`[data-mopen="${dm}"]`);
  await pb.waitForSelector('#msgConv .msgblocked');
  assert(!(await pb.$('[data-mcall]')), 'в чате с заблокированным нет кнопок звонка');
  await B.call('POST', '/api/msg/block', { handle: A.handle, on: false });
  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join(' | '));
  await browser.close();
  console.log('CALLS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
