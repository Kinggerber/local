// Гости на участке: кто может прийти (друзья, семья из «Близких», только я), живое присутствие, движение,
// реплики, приглашения, закрытие участка, живая стройка у гостя, интерфейс в браузере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  const mk = async (n) => {
    const cookie = await login(`g${n}-${sfx}@test.local`), handle = `g${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c'), D = await mk('d');
  // B — друг A; D — в «Близких» у A (семья); C — посторонний
  await B.call('POST', '/api/friends', { action: 'request', handle: A.handle });
  await A.call('POST', '/api/friends', { action: 'accept', handle: B.handle });
  assert((await A.call('POST', '/api/close/person', { name: 'Брат', relation: 'brother', handle: D.handle })).status === 200, 'D — в «Близких» у A');
  await A.call('POST', '/api/world/plot', { parts: [{ t: 'sofa', x: 0, z: 0 }] });

  // ---- доступ ----
  assert((await B.call('GET', `/api/world/plot/${A.handle}`)).body.access === 'friend', 'друг может зайти');
  assert((await D.call('GET', `/api/world/plot/${A.handle}`)).body.access === 'family', 'семья может зайти');
  assert((await C.call('GET', `/api/world/plot/${A.handle}`)).status === 403, 'посторонний — нет');
  let v = (await B.call('GET', '/api/world/visits')).body;
  assert(v.visits.some((x) => x.handle === A.handle) && !v.visits.some((x) => x.handle === C.handle), 'B видит участок A в «В гости»');
  v = (await A.call('GET', '/api/world/visits')).body;
  assert(v.invite.map((x) => x.handle).sort().join() === [B.handle, D.handle].sort().join() && v.visibility === 'friends', 'A может позвать друга и брата');
  assert((await A.call('POST', '/api/world/visibility', { visibility: 'family' })).status === 200, 'только семья');
  assert((await B.call('GET', `/api/world/plot/${A.handle}`)).status === 403 && (await D.call('GET', `/api/world/plot/${A.handle}`)).status === 200, '«только семья»: друг — нет, брат — да');
  await A.call('POST', '/api/world/visibility', { visibility: 'friends' });
  assert((await A.call('POST', '/api/world/visibility', { visibility: 'all' })).status === 400, 'неизвестная настройка — 400');

  // ---- живое присутствие ----
  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);
  wa.send({ type: 'world_join', owner: A.handle });
  await wait(() => ev(wa, 'world_joined').length);
  assert(ev(wa, 'world_joined')[0].access === 'owner' && ev(wa, 'world_joined')[0].peers.length === 0, 'хозяин дома, гостей нет');
  wc.send({ type: 'world_join', owner: A.handle });
  await wait(() => ev(wc, 'world_error').length);
  assert(/не пускает/.test(ev(wc, 'world_error')[0].message), 'посторонний не входит и по WebSocket');
  wb.send({ type: 'world_join', owner: A.handle });
  await wait(() => ev(wb, 'world_joined').length && ev(wa, 'world_peer').length);
  const pj = ev(wa, 'world_peer')[0];
  assert(pj.action === 'join' && pj.peer.handle === B.handle && pj.peer.body && pj.peer.cfg && !('email' in pj.peer), 'хозяин видит гостя: облик без лишних данных');
  assert(ev(wb, 'world_joined')[0].peers.some((p) => p.handle === A.handle), 'гость видит хозяина');
  wb.send({ type: 'world_move', x: 3, y: 0, z: 5, yaw: 1, anim: 'walk' });
  await wait(() => ev(wa, 'world_peer_move').length);
  assert(ev(wa, 'world_peer_move')[0].x === 3 && ev(wa, 'world_peer_move')[0].anim === 'walk', 'движение гостя доходит до хозяина');
  for (let i = 0; i < 10; i++) wb.send({ type: 'world_move', x: 4 + i, y: 0, z: 5, yaw: 1, anim: 'hack' });
  await new Promise((r) => setTimeout(r, 300));
  const moves = ev(wa, 'world_peer_move');
  assert(moves.length < 5 && moves.every((m) => m.anim !== 'hack'), 'частота движения ограничена, анимации — только из списка');
  wb.send({ type: 'world_move', x: 9999, y: 0, z: 0, yaw: 0, anim: 'run' }); await new Promise((r) => setTimeout(r, 100));
  wb.send({ type: 'world_say', text: 'Привет, классный дом!' });
  await wait(() => ev(wa, 'world_say').length && ev(wb, 'world_say').length);
  assert(ev(wa, 'world_say')[0].text === 'Привет, классный дом!' && ev(wa, 'world_say')[0].handle === B.handle, 'реплика доходит до всех на участке');
  wb.send({ type: 'world_say', text: 'ещё' });
  await wait(() => ev(wb, 'world_error').length);
  assert(/быстро/.test(ev(wb, 'world_error')[0].message), 'реплики не чаще раза в 1,5 с');
  v = (await A.call('GET', '/api/world/visits')).body;
  assert(v.here.join() === B.handle, '«сейчас на участке»: B');
  assert((await B.call('GET', '/api/world/visits')).body.visits.find((x) => x.handle === A.handle).home === true, 'для B: хозяин дома 🟢');

  // ---- приглашение ----
  const wd = await client(D.cookie);
  wa.send({ type: 'world_invite', handle: D.handle });
  await wait(() => ev(wd, 'world_invite_in').length && ev(wa, 'world_invited').length);
  assert(ev(wd, 'world_invite_in')[0].from === A.handle && ev(wa, 'world_invited')[0].online === true, 'приглашение дошло до брата');
  wa.send({ type: 'world_invite', handle: D.handle });
  await wait(() => ev(wa, 'world_error').length);
  assert(/Подождите/.test(ev(wa, 'world_error').at(-1).message), 'повторное приглашение — не сразу');
  wa.send({ type: 'world_invite', handle: C.handle });
  await wait(() => ev(wa, 'world_error').length >= 2);
  assert(/Позвать можно/.test(ev(wa, 'world_error').at(-1).message), 'постороннего не позвать');

  // ---- живая стройка у гостя ----
  await A.call('POST', '/api/world/plot', { parts: [{ t: 'sofa', x: 0, z: 0 }, { t: 'table', x: 2, z: 0 }] });
  await wait(() => ev(wb, 'world_plot').length);
  assert(ev(wb, 'world_plot')[0].parts.length === 2 && !ev(wa, 'world_plot').length, 'гость сразу видит новую деталь');

  // ---- голос на участке: брат (не друг) может, когда стоит на участке ----
  wd.send({ type: 'world_join', owner: A.handle });
  await wait(() => ev(wd, 'world_joined').length);
  wd.send({ type: 'voice_join', channel: `room:${A.handle}` });
  await wait(() => ev(wd, 'voice_joined').length || ev(wd, 'voice_error').length);
  assert(ev(wd, 'voice_joined').length === 1, 'семья на участке может говорить голосом');
  wd.send({ type: 'voice_leave' });

  // ---- хозяин закрыл участок: гости уходят ----
  await A.call('POST', '/api/world/visibility', { visibility: 'me' });
  await wait(() => ev(wb, 'world_kicked').length && ev(wd, 'world_kicked').length);
  assert(ev(wb, 'world_kicked').length && ev(wa, 'world_peer').filter((p) => p.action === 'left').length >= 2, 'закрыл участок — гости ушли, хозяин это видит');
  await A.call('POST', '/api/world/visibility', { visibility: 'friends' });
  wb.ws.close(); wc.ws.close(); wd.ws.close(); wa.ws.close();

  // ---- в браузере: хозяин и гость ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 860 } });
    await ctx.addCookies([{ name: 'pb_sid', value: who.cookie.split('=')[1], url: HTTP }]);
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(who.handle + ': ' + e.message));
    pg.on('console', (x) => { if (/Content.Security.Policy|Refused to/i.test(x.text())) errors.push(x.text()); });
    await pg.goto(HTTP + '/#world');
    await pg.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
    return pg;
  };
  const pa = await open(A), pb = await open(B);
  await pb.waitForSelector(`[data-wvisit="${B.handle}"], [data-wvisit="${A.handle}"]`);
  await pb.click(`[data-wvisit="${A.handle}"]`);
  await pb.waitForFunction((h) => window.pbGame?.state().loaded && document.querySelector('#worldTitle').textContent.includes(h), A.handle, { timeout: 90000 });
  assert(!(await pb.$('[data-gmode="build"]')) && /В гостях у/.test(await pb.textContent('#wGuests')), 'в гостях: без режима стройки, «В гостях у …»');
  await pb.evaluate(() => pbGame.setMode('build'));
  assert((await pb.evaluate(() => pbGame.state().mode)) === 'walk', 'в гостях строить нельзя даже через консоль');
  // хозяин видит гостя, гость видит хозяина; движение
  await pa.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h && p.loaded), B.handle, { timeout: 30000 });
  await pb.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h), A.handle, { timeout: 30000 });
  await pb.evaluate(() => { pbGame.joystick(0, 1); pbGame.simulate(1.5); pbGame.joystick(0, 0); pbGame.simulate(0.2); });
  await pa.waitForFunction((h) => { const p = pbGame.peers().find((x) => x.handle === h); return p && p.z < 13; }, B.handle, { timeout: 15000 });
  assert(true, 'хозяин видит, как гость идёт');
  assert(/🟢/.test(await pa.textContent('#wGuests')) && (await pa.textContent('#wGuests')).includes(B.handle), 'у хозяина в «Гостях» — B');
  // реплика: облачко у всех
  await pb.fill('#wSayText', 'Привет из гостей!');
  await pb.press('#wSayText', 'Enter');
  await pa.waitForFunction(() => pbGame.peers().some((p) => p.bubble), null, { timeout: 15000 });
  assert(/Привет из гостей!/.test(await pa.textContent('#wLog')), 'хозяин видит облачко и реплику в ленте');
  // хозяин строит — у гостя появляется
  const before = await pb.evaluate(() => pbGame.state().parts);
  await pa.click('[data-gmode="build"]');
  await pa.evaluate(() => pbGame.place('bed', 6, 6));
  await pb.waitForFunction((n) => pbGame.state().parts === n + 1, before, { timeout: 15000 });
  assert(true, 'гость сразу видит новую кровать');
  // домой
  await pb.click('[data-whome]');
  await pb.waitForFunction((h) => window.pbGame?.state().loaded && document.querySelector('#worldTitle').textContent.includes(h), B.handle, { timeout: 90000 });
  await pa.waitForFunction(() => pbGame.peers().length === 0, null, { timeout: 15000 });
  assert(true, 'гость ушёл домой — у хозяина он исчез');
  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('GUESTS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
