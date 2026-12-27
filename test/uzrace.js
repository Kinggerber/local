// «Страна»: гонки с друзьями на трассах «Формулы UZ» — открыть заезд, кто его видит, вступить, позвать,
// общий старт, отметки (только вперёд и не быстрее 50 м/с), места и время от сервера, выход и закрытие;
// в браузере — трассы у городов, заезд на время, общий заезд двух игроков до финиша.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const races = (c) => c.events.filter((e) => e.type === 'world_race' && e.op === 'state').map((e) => e.race);
const lastRace = (c) => races(c).pop();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const mk = async (n) => {
    const cookie = await login(`r${n}-${sfx}@test.local`), handle = `r${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b'), C = await mk('c');
  await B.call('POST', '/api/friends', { action: 'request', handle: A.handle });
  await A.call('POST', '/api/friends', { action: 'accept', handle: B.handle });

  const wa = await client(A.cookie), wb = await client(B.cookie), wc = await client(C.cookie);
  wa.send({ type: 'world_join', place: 'uz', mode: 'all', x: 900, y: 5, z: 2000 });
  wb.send({ type: 'world_join', place: 'uz', mode: 'friends', x: 910, y: 5, z: 2000 });
  wc.send({ type: 'world_join', place: 'uz', mode: 'friends', x: 920, y: 5, z: 2000 });
  await wait(() => ev(wa, 'world_joined').length && ev(wb, 'world_joined').length && ev(wc, 'world_joined').length);
  const idA = ev(wa, 'world_joined')[0].me, idB = ev(wb, 'world_joined')[0].me;

  // открыть: только настоящая трасса
  wa.send({ type: 'world_race', op: 'open', track: '../x', laps: 1, cps: 3, len: 100 });
  await wait(() => ev(wa, 'world_error').length);
  assert(/Нет такой трассы/.test(ev(wa, 'world_error')[0].message), 'мусор вместо трассы — отказ');
  wa.send({ type: 'world_race', op: 'open', track: 'sam', laps: 9, cps: 3, len: 100 });
  await wait(() => races(wa).length && races(wb).length);
  const r0 = lastRace(wa);
  assert(r0.track === 'sam' && r0.laps === 3 && r0.state === 'lobby' && r0.host === A.handle && r0.players.length === 1 && r0.players[0].slot === 0, 'заезд открыт, кругов не больше трёх: ' + JSON.stringify(r0));
  assert(lastRace(wb).id === r0.id, 'друг видит открытый заезд');
  await sleep(200);
  assert(!races(wc).length, 'посторонний «только с друзьями» заезда не видит');
  wc.send({ type: 'world_race', op: 'list' });
  await wait(() => ev(wc, 'world_race').some((e) => e.op === 'list'));
  assert(ev(wc, 'world_race').find((e) => e.op === 'list').races.length === 0, 'и в списке его нет');
  wc.send({ type: 'world_race', op: 'join', id: r0.id });
  await wait(() => ev(wc, 'world_error').length);
  assert(/не виден/.test(ev(wc, 'world_error')[0].message), 'вступить в невидимый заезд нельзя');
  wb.send({ type: 'world_race', op: 'list' });
  await wait(() => ev(wb, 'world_race').some((e) => e.op === 'list'));
  assert(ev(wb, 'world_race').find((e) => e.op === 'list').races.some((r) => r.id === r0.id), 'друг видит заезд в списке');

  // вступить, позвать, начать может только хозяин
  wb.send({ type: 'world_race', op: 'join', id: r0.id });
  await wait(() => lastRace(wa).players.length === 2);
  assert(lastRace(wa).players.find((p) => p.id === idB).slot === 1, 'B на втором месте старта');
  wb.send({ type: 'world_race', op: 'start' });
  await wait(() => ev(wb, 'world_error').length);
  assert(/только тот/.test(ev(wb, 'world_error')[0].message), 'B не может дать старт');
  wa.send({ type: 'world_invite', place: 'uz', handle: B.handle, race: 'Парк им. Алишера Навои' });
  await wait(() => ev(wb, 'world_invite_in').length);
  const inv = ev(wb, 'world_invite_in')[0];
  assert(inv.race === r0.id && inv.raceName === 'Парк им. Алишера Навои', 'приглашение на гонку несёт заезд');

  // старт: отсчёт 5 с, потом «едут»
  wa.send({ type: 'world_race', op: 'start' });
  await wait(() => lastRace(wb).state === 'count');
  assert(lastRace(wb).in > 4000 && lastRace(wb).in <= 5000, 'отсчёт ~5 секунд: ' + lastRace(wb).in);
  wa.send({ type: 'world_race', op: 'cp', n: 1 }); // до старта — не считается
  await wait(() => lastRace(wa).state === 'run', 8000);
  assert(lastRace(wa).players.every((p) => p.cp === 0), 'отметка до старта не засчитана');
  wa.send({ type: 'world_race', op: 'cp', n: 3 }); // сразу финиш — слишком быстро (100 м·3 круга за 0 с)
  await sleep(300);
  assert(lastRace(wa).players.find((p) => p.id === idA).cp === 0, 'слишком быстро — не засчитано');
  // 3 круга по 100 м, 3 отметки: каждая не раньше (n·300/3)/50 = 2n с
  await sleep(1900); wa.send({ type: 'world_race', op: 'cp', n: 1 });
  await wait(() => lastRace(wa).players.find((p) => p.id === idA).cp === 1);
  wa.send({ type: 'world_race', op: 'cp', n: 1 });
  await sleep(200);
  assert(lastRace(wb).players.find((p) => p.id === idA).cp === 1, 'отметка засчитана один раз и видна другу');
  await sleep(4200); wa.send({ type: 'world_race', op: 'cp', n: 2 }); wa.send({ type: 'world_race', op: 'cp', n: 3 });
  await wait(() => lastRace(wa).players.find((p) => p.id === idA).fin > 0);
  const fa = lastRace(wa).players.find((p) => p.id === idA);
  assert(fa.place === 1 && fa.fin >= 6 && fa.fin < 9, 'A финишировал первым, время от сервера: ' + JSON.stringify(fa));
  wb.send({ type: 'world_race', op: 'leave' });
  await wait(() => lastRace(wa).state === 'done');
  const done = lastRace(wa);
  assert(done.players.find((p) => p.id === idB).out && done.players.find((p) => p.id === idA).place === 1, 'B сошёл — заезд закончен, итог у всех');

  // хозяин ушёл до старта — заезд закрыт; ушёл из страны — тоже
  wa.send({ type: 'world_race', op: 'open', track: 'buh', laps: 1, cps: 7, len: 781 });
  await wait(() => races(wb).some((r) => r.track === 'buh'));
  const r1 = races(wb).find((r) => r.track === 'buh');
  wb.send({ type: 'world_race', op: 'join', id: r1.id });
  await wait(() => lastRace(wb).players.length === 2);
  wa.send({ type: 'world_race', op: 'leave' });
  await wait(() => wb.events.some((e) => e.type === 'world_race' && e.closed));
  assert(true, 'хозяин вышел до старта — друзьям пришло «заезд закрыт»');
  wb.send({ type: 'world_race', op: 'open', track: 'nuk', laps: 2, cps: 20, len: 1038 });
  await wait(() => races(wa).some((r) => r.track === 'nuk'));
  wb.send({ type: 'world_leave' });
  await wait(() => wa.events.some((e) => e.type === 'world_race' && e.closed && e.race.track === 'nuk'));
  wa.send({ type: 'world_race', op: 'list' });
  await sleep(300);
  assert(!ev(wa, 'world_race').filter((e) => e.op === 'list').pop().races.length, 'ушёл из страны — его заезд закрыт');
  wa.ws.close(); wb.ws.close(); wc.ws.close();
  await sleep(300);

  // ---- браузеры ----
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
  const pa = await open(A);
  // трассы стоят у своих городов, место подписано, на карте страны — внутри границы
  const list = await pa.evaluate(() => pbGame.circuits());
  assert(list.length === 15, 'все 15 трасс «Формулы UZ» нашли место: ' + list.map((c) => c.id));
  const near = await pa.evaluate(() => { const cs = pbGame.circuits(); return cs.map((c) => { const p = pbGame.plan(c.id, 1); return { id: c.id, per: p.per, len: p.len }; }); });
  assert(near.every((c) => c.per >= 3 && c.len > 300), 'у каждой трассы есть отметки и длина круга');
  assert(await pa.evaluate(() => { pbGame.goCircuit('sam'); pbGame.simulate(0.3); const s = pbGame.state(); return s.place.track === 'sam' && s.place.sight.includes('Алишера Навои') && s.inCar; }), '«Поехать» — на трассе Самарканда, место подписано');
  // заезд на время из панели: отсчёт, отметки, рекорд в кошельке
  await pa.selectOption('#uzTrackSel', 'buh');
  await pa.selectOption('#uzLaps', '1');
  await pa.click('[data-uzrace="trial"]');
  const m0 = await pa.evaluate(() => pbGame.life().mission);
  assert(m0.kind === 'circuit' && m0.stage === 'count' && !m0.online && m0.id === 'buh', 'заезд на время — отсчёт: ' + JSON.stringify(m0));
  assert(await pa.evaluate(() => { pbGame.simulate(1, { throttle: 1 }); return pbGame.state().speed < 1; }), 'во время отсчёта машина стоит');
  const trial = await pa.evaluate(() => { for (let i = 0; i < 400; i++) { const m = pbGame.life().mission; if (!m) break; if (m.stage === 'run') pbGame.teleport(m.target.x, m.target.z); pbGame.simulate(0.4); } return pbGame.life(); });
  assert(trial.last.kind === 'circuit' && trial.last.record && trial.wallet.best['circ:buh:1'] > 0 && trial.wallet.sum >= 15000, 'финиш, рекорд круга и игровые сумы: ' + JSON.stringify(trial.last));

  // общий заезд: A открывает из панели, B видит и вступает, старт, оба финишируют
  const pb = await open(B);
  await pa.waitForFunction((h) => pbGame.peers().some((p) => p.handle === h), B.handle, { timeout: 30000 });
  await pa.selectOption('#uzTrackSel', 'nuk');
  await pa.click('[data-uzrace="open"]');
  await pa.waitForFunction(() => pbGame.life().mission?.online && pbGame.life().mission.stage === 'lobby', null, { timeout: 10000 });
  await pb.waitForSelector('[data-uzracejoin]', { timeout: 10000 });
  await pb.click('[data-uzracejoin]');
  await pb.waitForFunction(() => pbGame.life().mission?.online && pbGame.life().mission.stage === 'lobby', null, { timeout: 10000 });
  const [sa, sb] = [await pa.evaluate(() => pbGame.state()), await pb.evaluate(() => pbGame.state())];
  assert(sa.place.track === 'nuk' && sb.place.track === 'nuk' && Math.hypot(sa.x - sb.x, sa.z - sb.z) > 3 && Math.hypot(sa.x - sb.x, sa.z - sb.z) < 30, 'оба на старте трассы Нукуса, на разных местах');
  await pa.waitForSelector('.uzracecard li:nth-child(2)');
  assert((await pa.textContent('.uzracecard')).includes(B.handle), 'в карточке заезда — оба участника');
  await pa.click('[data-uzrace="start"]');
  await pb.waitForFunction(() => pbGame.life().mission?.stage === 'count', null, { timeout: 10000 });
  if (process.env.SHOT_DIR) { await pb.bringToFront(); await sleep(2200); await (await pb.$('#worldView')).screenshot({ path: process.env.SHOT_DIR + '/uz-race-start.png' }); }
  // едут: по отметкам, не быстрее, чем позволяет сервер (≈ 1038 м / 50 м/с ≈ 21 с)
  const drive = (pg, pause) => pg.evaluate(async (pause) => { for (let i = 0; i < 300; i++) { const m = pbGame.life().mission; if (!m) return pbGame.life().last?.place ? 'wait' : 'gone'; if (m.stage === 'wait') return m.stage; if (m.stage === 'run') pbGame.teleport(m.target.x, m.target.z); pbGame.simulate(0.2); await new Promise((r) => setTimeout(r, pause)); } return 'timeout'; }, pause);
  const [ea, eb] = await Promise.all([drive(pa, 2600), drive(pb, 3000)]);
  assert(ea === 'wait' && eb === 'wait', 'оба доехали до финиша: ' + ea + ' ' + eb);
  await pa.waitForFunction(() => pbGame.life().last?.place, null, { timeout: 20000 });
  await pb.waitForFunction(() => pbGame.life().last?.place, null, { timeout: 20000 });
  const [la, lb] = [await pa.evaluate(() => pbGame.life().last), await pb.evaluate(() => pbGame.life().last)];
  assert(la.place === 1 && lb.place === 2 && la.of === 2 && la.sum === 40000 && lb.sum === 25000, 'места и награды от общего итога: ' + JSON.stringify([la, lb]));
  if (process.env.SHOT_DIR) {
    await pa.evaluate(() => { pbGame.goCircuit('nuk'); pbGame.simulate(0.2); });
    await sleep(2500); await (await pa.$('#worldView')).screenshot({ path: process.env.SHOT_DIR + '/uz-circuit.png' });
  }
  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('UZRACE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
