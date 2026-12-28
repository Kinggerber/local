// «Страна» вместе: общие комнаты, «со всеми / только с друзьями / одному», движение с машиной,
// реплики слышны только рядом, сигнал, приглашение друга, два браузера видят друг друга.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const mk = async (n) => {
    const cookie = await login(`u${n}-${sfx}@test.local`), handle = `u${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  await B.call('POST', '/api/friends', { action: 'request', handle: A.handle });
  await A.call('POST', '/api/friends', { action: 'accept', handle: B.handle });

  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);
  const mine = (list) => list.filter((p) => [A.handle, B.handle, C.handle].includes(p.handle));
  wa.send({ type: 'world_join', place: 'uz', mode: 'all', x: 100, y: 5, z: 100 });
  await wait(() => ev(wa, 'world_joined').length);
  assert(ev(wa, 'world_joined')[0].uz && mine(ev(wa, 'world_joined')[0].peers).length === 0, 'A в стране, своих пока нет');
  wc.send({ type: 'world_join', place: 'uz', mode: 'all', x: 110, y: 5, z: 100 });
  await wait(() => ev(wc, 'world_joined').length && ev(wa, 'world_peer').some((e) => e.peer?.handle === C.handle));
  assert(ev(wc, 'world_joined')[0].peers.some((p) => p.handle === A.handle), '«со всеми»: посторонний C видит A');
  const pj = ev(wa, 'world_peer').find((e) => e.peer?.handle === C.handle);
  assert(pj.peer.body && pj.peer.cfg && !('email' in pj.peer) && pj.peer.x === 110, 'A видит C: облик и место, без лишних данных');

  // B — «только с друзьями»: видит A (друг), но не C; C не видит B
  wb.send({ type: 'world_join', place: 'uz', mode: 'friends', x: 120, y: 5, z: 100 });
  await wait(() => ev(wb, 'world_joined').length && ev(wa, 'world_peer').some((e) => e.peer?.handle === B.handle));
  const bj = mine(ev(wb, 'world_joined')[0].peers).map((p) => p.handle);
  assert(bj.includes(A.handle) && !bj.includes(C.handle), '«только с друзьями»: B видит друга A, но не постороннего C: ' + bj);
  await sleep(200);
  assert(!ev(wc, 'world_peer').some((e) => e.peer?.handle === B.handle), 'посторонний не узнаёт о B');

  // движение: машина, скорость, цвет; мусор отсекается
  wb.send({ type: 'world_move', x: 130, y: 6, z: 100, yaw: 1.2, anim: 'idle', car: 1, v: 30, cc: '#dc2626', ck: 'burgut' });
  await wait(() => ev(wa, 'world_peer_move').some((m) => m.car === 1));
  const mv = ev(wa, 'world_peer_move').find((m) => m.car === 1);
  assert(mv.x === 130 && mv.v === 30 && mv.cc === '#dc2626' && mv.ck === 'burgut', 'A видит, что B едет на красной машине');
  await sleep(100);
  wb.send({ type: 'world_move', x: 140, y: 1e9, z: 100, yaw: 1e9, anim: 'fly', car: 1, v: 999, cc: 'red;', ck: 'tank' });
  await wait(() => ev(wa, 'world_peer_move').length >= 2);
  const bad = ev(wa, 'world_peer_move').pop();
  assert(bad.y === 400 && bad.yaw === 10 && bad.anim === 'idle' && bad.v === 80 && bad.cc === '' && bad.ck === '', 'координаты, скорость, анимация и цвет проверяются');
  assert(!ev(wc, 'world_peer_move').some((m) => m.v === 30), 'посторонний не видит движения B');

  // реплики — только рядом
  await sleep(100); wb.send({ type: 'world_move', x: 120, y: 5, z: 100, yaw: 0, anim: 'idle', car: 0 });
  await sleep(100); wc.send({ type: 'world_move', x: 3000, y: 5, z: 100, yaw: 0, anim: 'walk' });
  await sleep(150);
  wa.send({ type: 'world_say', text: 'Салам, поехали в Самарканд!' });
  await wait(() => ev(wb, 'world_say').length && ev(wa, 'world_say').length);
  await sleep(200);
  assert(ev(wb, 'world_say')[0].text === 'Салам, поехали в Самарканд!' && ev(wb, 'world_say')[0].handle === A.handle, 'друг рядом слышит реплику');
  assert(!ev(wc, 'world_say').length, 'далеко (3 км) — не слышно');
  // дальний игрок получает редкие обновления для карты, ближний — каждое
  const before = ev(wc, 'world_peer_move').filter((m) => m.id === ev(wa, 'world_joined')[0].me).length;
  for (let i = 0; i < 5; i++) { wa.send({ type: 'world_move', x: 100 + i, y: 5, z: 100, yaw: 0, anim: 'walk' }); await sleep(80); }
  await sleep(200);
  assert(ev(wc, 'world_peer_move').filter((m) => m.id === ev(wa, 'world_joined')[0].me).length - before <= 1, 'дальним — не чаще раза в 2 секунды');
  wa.send({ type: 'world_emote', k: 'horn' });
  await wait(() => ev(wb, 'world_emote').some((e) => e.k === 'horn'));
  assert(true, 'сигнал слышен рядом');
  // поздороваться с игроком: адресат и все рядом видят, кто и кому; часто — нельзя
  const idB = ev(wb, 'world_joined')[0].me;
  wa.send({ type: 'world_emote', k: 'greet', to: idB });
  await wait(() => ev(wb, 'world_emote').some((e) => e.k === 'greet'));
  const gr = ev(wb, 'world_emote').find((e) => e.k === 'greet');
  assert(gr.to === idB && gr.handle === A.handle, 'B получил приветствие от A с адресатом');
  wa.send({ type: 'world_emote', k: 'greet', to: idB });
  await sleep(300);
  assert(ev(wb, 'world_emote').filter((e) => e.k === 'greet').length === 1, 'приветствия не чаще раза в 1,5 с');
  assert(!ev(wc, 'world_emote').some((e) => e.k === 'greet'), 'дальний (3 км) приветствия не видит');

  // приглашение: другу — да, постороннему — нет
  wa.send({ type: 'world_invite', place: 'uz', handle: B.handle });
  await wait(() => ev(wb, 'world_invite_in').length && ev(wa, 'world_invited').length);
  assert(ev(wb, 'world_invite_in')[0].place === 'uz' && ev(wb, 'world_invite_in')[0].from === A.handle, 'друг получил приглашение в страну');
  wa.send({ type: 'world_invite', place: 'uz', handle: C.handle });
  await wait(() => ev(wa, 'world_error').length);
  assert(/только друга/.test(ev(wa, 'world_error')[0].message), 'постороннего позвать нельзя');

  // уход
  wc.send({ type: 'world_leave' });
  await wait(() => ev(wa, 'world_peer').some((e) => e.action === 'left'));
  assert(true, 'C ушёл — A видит это');
  wa.ws.close(); wb.ws.close(); wc.ws.close();
  await sleep(300);

  // ---- два браузера ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 820 } });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(who.handle + ': ' + e.message));
    pg.on('console', (x) => { if (x.type() === 'error' || /Content.Security.Policy/i.test(x.text())) errors.push(who.handle + ': ' + x.text()); });
    await pg.goto(HTTP + '/#world');
    await pg.click('[data-wtab="country"]');
    await pg.waitForFunction(() => window.pbGame?.uz && pbGame.state().loaded, null, { timeout: 180000 });
    return pg;
  };
  const pa = await open(A), pb = await open(B);
  const peerOf = (pg, h) => pg.evaluate((h) => pbGame.peers().find((p) => p.handle === h), h);
  await pa.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h && p.loaded), B.handle, { timeout: 60000 });
  await pb.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h), A.handle, { timeout: 30000 });
  assert(await pa.isVisible(`[data-uzmeet]`), 'в панели — кнопка игрока рядом');
  // B садится в машину и едет — A видит машину
  await pb.bringToFront();
  await pb.evaluate(() => { pbGame.toggleCar(); pbGame.simulate(3, { throttle: 1 }); });
  await pa.waitForFunction((h) => { const p = pbGame.peers().find((x) => x.handle === h); return p && p.car; }, B.handle, { timeout: 15000 });
  await pb.evaluate(() => pbGame.simulate(5)); // отпустили газ — машина докатилась
  await sleep(2600); // остановились — последнее положение приходит не позже чем через 2 с
  let pB, sB;
  for (let i = 0; i < 8; i++) { pB = await peerOf(pa, B.handle); sB = await pb.evaluate(() => pbGame.state()); if (pB.car && Math.hypot(pB.x - sB.x, pB.z - sB.z) < 10) break; await sleep(1000); } // под нагрузкой кадры редкие
  assert(pB.car && Math.hypot(pB.x - sB.x, pB.z - sB.z) < 10, 'A видит машину B там, где она есть: ' + JSON.stringify([pB, sB.x, sB.z, sB.inCar]));
  // реплика из панели
  await pa.fill('#wSayText', 'Догоняй!'); await pa.press('#wSayText', 'Enter');
  await pb.waitForFunction((h) => pbGame.peers().find((p) => p.handle === h)?.bubble, A.handle, { timeout: 10000 });
  assert(await pb.evaluate(() => document.querySelector('#wLog').textContent.includes('Догоняй!')), 'B видит облачко и строку в журнале');
  // E рядом с игроком — здороваемся с ним; он видит «здоровается с вами» и может ответить тем же E
  await pa.evaluate(() => { if (pbGame.state().inCar) pbGame.toggleCar(); });
  await pa.evaluate((h) => { const p = pbGame.peers().find((x) => x.handle === h); pbGame.teleport(p.x + 3, p.z); pbGame.simulate(0.1); }, B.handle);
  await sleep(2200);
  assert(await pa.evaluate(() => pbGame.greet()), 'A поздоровался с B');
  await pb.waitForFunction(() => document.querySelector('#wLog').textContent.includes('здоровается с вами'), null, { timeout: 10000 });
  assert(true, 'B видит «здоровается с вами» в журнале');
  assert(await pb.evaluate(() => pbGame.greet()), 'B отвечает на приветствие (E)');
  await pa.waitForFunction(() => document.querySelector('#wLog').textContent.includes('здоровается с вами'), null, { timeout: 10000 });
  assert(true, 'ответ дошёл до A');
  // быстрая фраза и жест из панели
  await pa.click('[data-uzphrase="Поехали!"]');
  await pb.waitForFunction(() => document.querySelector('#wLog').textContent.includes('Поехали!'), null, { timeout: 10000 });
  assert(true, 'быстрая фраза дошла');
  assert(await pa.evaluate(() => pbGame.emote('jump') && !pbGame.emote('dance')), 'жест «прыжок» есть, чужих жестов нет');
  // снимок — картинка в памяти браузера
  assert(await pa.evaluate(() => pbGame.photo().startsWith('data:image/jpeg')), 'снимок экрана — JPEG на устройстве');
  // A уезжает в Самарканд и подъезжает к B кнопкой
  await pa.evaluate(() => { pbGame.travel('Самарканд'); pbGame.simulate(0.2); });
  await sleep(2600);
  const far = await peerOf(pa, B.handle);
  assert(far.dist > 1500, 'B далеко: ' + far.dist);
  await pa.evaluate((id) => pbGame.meet(id), far.id);
  const near = await peerOf(pa, B.handle);
  assert(near.dist < 20, '«подъехать» — A рядом с B: ' + near.dist);
  if (process.env.SHOT_DIR) { await pa.evaluate(() => pbGame.sayMe('Салам! Едем?')); await sleep(1500); await (await pa.$('#worldView')).screenshot({ path: process.env.SHOT_DIR + '/uz-together.png' }); }
  // «одному» — пропадаем у другого
  await pa.selectOption('#uzMode', 'solo');
  await pb.waitForFunction((h) => !pbGame.peers().some((p) => p.handle === h), A.handle, { timeout: 10000 });
  assert(await pa.evaluate(() => pbGame.peers().length === 0), 'режим «одному»: никого не видно, и нас тоже');
  await pa.selectOption('#uzMode', 'all');
  await pb.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h), A.handle, { timeout: 10000 });
  assert(true, 'снова со всеми — B видит A');
  // уход со вкладки — исчезает у другого
  await pa.click('[data-wtab="avatar"]');
  await pb.waitForFunction((h) => !pbGame.peers().some((p) => p.handle === h), A.handle, { timeout: 10000 });
  assert(true, 'A закрыл страну — у B он пропал');
  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('UZMULTI: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
