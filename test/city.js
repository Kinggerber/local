// Живой город: план (здания не на дорогах, детали известные, двери в стенах), маршруты по тротуарам,
// распорядок жителей (ночью спят, днём работают, в выходные — отдыхают), непрерывное движение, возраст и поколения,
// стройка растёт; свои жители (проверка, лимит, чужих не изменить); общий город по WebSocket; браузер.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const City = require('../public/city.js'), Parts = require('../public/parts.js');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  // ---- план города ----
  const day = (y, m, d, h = 0, min = 0) => new Date(y, m, d, h, min);
  let tue = day(2026, 11, 1); while (tue.getDay() !== 2) tue = new Date(tue.getTime() + 86400000);
  const at = (h) => new Date(tue.getFullYear(), tue.getMonth(), tue.getDate(), Math.floor(h), Math.round((h % 1) * 60));
  const c = City.cityAt(at(10));
  assert(c.parts.length > 400 && c.parts.every((p) => Parts.PARTS[p.t] && [0, 1].includes(p.l) && Number.isFinite(p.x) && Number.isFinite(p.z)), 'все детали известные, этаж 0 или 1, координаты числа');
  const roads = City.STREETS.flatMap((s) => [{ x0: -80, x1: 80, z0: s - 4, z1: s + 4 }, { x0: s - 4, x1: s + 4, z0: -80, z1: 80 }]);
  const cross = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  const bl = [...c.buildings, c.site].filter(Boolean);
  assert(bl.every((b) => !roads.some((r) => cross(b, r))), 'здания не стоят на дорогах');
  assert(bl.every((b, i) => bl.every((o, j) => i === j || !cross(b, o))), 'здания не пересекаются');
  for (const b of c.buildings) {
    const walls = c.parts.filter((p) => p.b === b.id && p.t === 'door' && p.l === 0);
    assert(walls.some((p) => Math.abs(p.x - b.door.x) < 0.01 && Math.abs(p.z - b.door.z) < 0.01), `у «${b.title}» дверь там, где вход`);
    assert(City.LANES.includes(b.out.x) || City.LANES.includes(b.out.z), `вход «${b.title}» выходит на тротуар`);
  }
  ['market', 'cafe', 'office', 'cars', 'boutique', 'park', 'school'].forEach((id) => assert(c.places[id], 'есть место ' + id));
  assert(c.parts.some((p) => p.b === 'market' && p.t === 'store_shelf') && c.parts.some((p) => p.b === 'market' && p.t === 'checkout') && c.parts.some((p) => p.b === 'boutique' && p.t === 'clothes_rack'), 'в магазинах — стеллажи, кассы, одежда');
  assert(c.parts.filter((p) => p.b === 'office' && p.l === 1).length > 10 && c.parts.some((p) => p.b === 'office' && p.t === 'stairs'), 'в бизнес-центре два этажа и лестница');

  // ---- маршруты: только по линиям тротуаров (между зданиями) ----
  const path = City.route(c.places.home0, c.places.home0.spots.home[0], c.places.market, c.places.market.tour[0]);
  const lane = path.slice(4, -4);
  assert(lane.length >= 2 && lane.every((p, i) => i === 0 || p.x === lane[i - 1].x || p.z === lane[i - 1].z), 'по улице — только вдоль тротуаров и по переходам');
  assert(lane.every((p) => City.LANES.includes(p.x) || City.LANES.includes(p.z)), 'точки пути — на тротуарах');

  // ---- жители и распорядок ----
  const rs = City.residents(at(10));
  assert(rs.length === 30 + 3 * c.built && new Set(rs.map((r) => r.id)).size === rs.length, `жителей ${rs.length}: 30 + по 3 в новых домах`);
  const stages = new Set(rs.map((r) => r.stage));
  assert(stages.has('kid') && stages.has('adult') && stages.has('senior'), 'есть дети, взрослые и пожилые');
  assert(rs.filter((r) => r.stage === 'kid').every((r) => !r.body.startsWith('mini_') && r.scale < 0.95) && rs.filter((r) => r.stage === 'senior').every((r) => r.cfg.hairColor === '#d4d4d4'), 'дети — обычные фигуры детского роста, пожилые — седые');
  const acts = (h) => { const o = {}; rs.forEach((r) => { const L = City.lifeAt(r, at(h)); o[L.act] = (o[L.act] || 0) + 1; }); return o; };
  const night = acts(3);
  assert(night.sleep === rs.length, 'в 3 часа ночи все спят: ' + JSON.stringify(night));
  const morning = acts(10.5);
  assert((morning.work || 0) + (morning.build || 0) + (morning.garden || 0) >= 5 && morning.school >= 1, 'во вторник в 10:30 взрослые на работе, дети в школе: ' + JSON.stringify(morning));
  const evening = acts(18.5);
  assert((evening.rest || 0) + (evening.stroll || 0) + (evening.play || 0) + (evening.shop || 0) + (evening.home || 0) + (evening.walk || 0) >= rs.length / 2, 'вечером — отдых, покупки, дом: ' + JSON.stringify(evening));
  let sat = new Date(tue.getTime() + 4 * 86400000); sat = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate(), 10, 30);
  const satActs = {}; City.residents(sat).forEach((r) => { const L = City.lifeAt(r, sat); satActs[L.act] = (satActs[L.act] || 0) + 1; });
  assert(!satActs.school && !(satActs.work > 0), 'в субботу никто не в школе и не в офисе: ' + JSON.stringify(satActs));
  // непрерывное движение: за секунду — не больше ~3 м (бег детей 2,4 м/с)
  let worst = 0, who = '';
  for (const r of rs) {
    let prev = null;
    for (let s = 0; s < 86400; s += 1) {
      const t = new Date(at(0).getTime() + s * 1000), L = City.lifeAt(r, t);
      if (prev) { const d = Math.hypot(L.x - prev.x, L.z - prev.z); if (d > worst) { worst = d; who = `${r.name} ${s}s ${prev.act}→${L.act}`; } }
      prev = L;
    }
  }
  assert(worst < 3.2, `жители не «телепортируются»: максимум ${worst.toFixed(2)} м за секунду (${who})`);
  // детерминированность и возраст
  const again = City.residents(at(10));
  assert(JSON.stringify(again.map((r) => [r.id, r.name, r.age])) === JSON.stringify(rs.map((r) => [r.id, r.name, r.age])), 'у всех один и тот же город');
  const next = City.residents(new Date(at(10).getTime() + 86400000));
  const grown = rs.filter((r) => r.age < City.LIFE - 1).every((r) => next.find((n) => n.slot === r.slot).age === r.age + 1);
  const moved = rs.filter((r) => r.age === City.LIFE - 1).every((r) => { const n = next.find((x) => x.slot === r.slot); return n.age === 0 && n.id !== r.id; });
  assert(grown && moved, 'за день жители взрослеют на год; в 80 лет на их место приходит новый житель');
  // стройка: прогресс растёт в рабочие часы, готовые дома — новые жилые
  const b1 = City.building(at(8)), b2 = City.building(at(17.5));
  assert(b1.built === b2.built ? b2.progress > b1.progress : true, 'за рабочий день стройка продвигается');
  const later = City.cityAt(new Date(at(10).getTime() + City.BUILD_DAYS * 86400000));
  assert(later.built === Math.min(City.LOTS, c.built + 1) && later.homes.length === c.homes.length + 1, 'через 4 дня дом готов и становится жилым');
  City.cityAt(at(10));
  // своё: проверка жителя
  assert(City.validateResident({ name: 'Ли', gender: 'f', body: 'w_suit', home: 'home0' }).resident, 'короткое имя подходит');
  assert(City.validateResident({ name: 'A', gender: 'f', body: 'w_suit', home: 'home0' }).error, 'имя из одной буквы — нет');
  assert(City.validateResident({ name: 'Ана', gender: 'f', body: 'm_beach', home: 'home0' }).error, 'облик не того пола — нет');
  assert(City.validateResident({ name: 'Ана', gender: 'f', body: 'w_suit', home: 'nowhere' }).error, 'несуществующий дом — нет');
  assert(City.validateResident({ name: 'Ана', gender: 'f', body: 'w_suit', home: 'home0', job: 'king' }).error, 'неизвестная работа — нет');
  const ok = City.validateResident({ name: '  Ана  Мария ', gender: 'f', body: 'w_suit', home: 'home1', job: 'barista', cfg: { skin: '#AABBCC', top: 'red', height: 999 } }).resident;
  assert(ok.name === 'Ана Мария' && ok.cfg.skin === '#aabbcc' && ok.cfg.top === '#2563eb' && ok.cfg.height === 200, 'имя и цвета приводятся к норме');

  // ---- API своих жителей ----
  const mk = async (n) => {
    const cookie = await login(`c${n}-${sfx}@test.local`), handle = `c${n}${sfx}`.slice(0, 20);
    const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
    await call('POST', '/api/me', { handle });
    return { cookie, handle, call };
  };
  const A = await mk('a'), B = await mk('b');
  assert((await fetch(HTTP + '/api/city')).status === 401, 'без входа — 401');
  let g = (await A.call('GET', '/api/city')).body;
  assert(g.limit === 3 && g.homes.length >= 6 && g.jobs.some((j) => j.id === 'barista') && Array.isArray(g.residents), 'список домов, работ и жителей');
  const R = (name, extra = {}) => ({ name, gender: 'm', body: 'm_casual', home: 'home2', job: 'office', cfg: { skin: '#c98f6b', hairColor: '#111111', top: '#dc2626' }, ...extra });
  assert((await A.call('POST', '/api/city/resident', R('Б'))).status === 400, 'плохое имя — 400');
  assert((await A.call('POST', '/api/city/resident', R('Сука'))).body.error === 'Выберите другое имя', 'грубое имя не пройдёт');
  for (const n of ['Тимур', 'Азиз', 'Рустам']) assert((await A.call('POST', '/api/city/resident', R(n))).status === 200, 'поселили ' + n);
  const four = await A.call('POST', '/api/city/resident', R('Олег'));
  assert(four.status === 400 && /не больше 3/.test(four.body.error), 'больше трёх своих — нельзя');
  g = (await A.call('GET', '/api/city')).body;
  const mine = g.residents.filter((r) => g.mine.includes(r.id));
  assert(mine.length === 3 && mine.every((r) => r.owner === A.handle && r.born), 'свои жители — с хозяином и датой въезда');
  const timur = mine.find((r) => r.name === 'Тимур');
  assert((await B.call('POST', '/api/city/resident', { ...R('Взлом'), id: timur.id })).status === 404, 'чужого жителя не изменить');
  assert((await B.call('DELETE', `/api/city/resident/${timur.id}`)).status === 404, 'и не выселить');
  assert((await A.call('POST', '/api/city/resident', { ...R('Тимур'), id: timur.id, job: 'barista', home: 'home3' })).status === 200, 'свой — изменить');
  g = (await B.call('GET', '/api/city')).body;
  assert(g.residents.find((r) => r.id === timur.id)?.job === 'barista' && !g.mine.includes(timur.id), 'другие видят изменения, но жители не их');
  const res = City.residents(new Date(), g.residents.filter((r) => r.owner === A.handle));
  const tm = res.find((r) => r.id === 'u' + timur.id);
  assert(tm && tm.user && tm.age === 18 && tm.role === 'Бариста' && tm.home === 'home3', 'свой житель живёт в городе: 18 лет, бариста');
  assert((await A.call('DELETE', `/api/city/resident/${timur.id}`)).status === 200, 'выселили');

  // ---- общий город по WebSocket ----
  const wa = await client(A.cookie), wb = await client(B.cookie);
  wa.send({ type: 'world_join', place: 'city' });
  await wait(() => ev(wa, 'world_joined').length);
  assert(ev(wa, 'world_joined')[0].city === true && ev(wa, 'world_joined')[0].access === 'city', 'вошли в город');
  wb.send({ type: 'world_join', place: 'city' });
  await wait(() => ev(wb, 'world_joined').length && ev(wa, 'world_peer').length);
  assert(ev(wb, 'world_joined')[0].peers.some((p) => p.handle === A.handle) && ev(wa, 'world_peer')[0].peer.handle === B.handle, 'видим друг друга в городе');
  wb.send({ type: 'world_move', x: 3, y: 0, z: -20, yaw: 1, anim: 'walk' });
  await wait(() => ev(wa, 'world_peer_move').length);
  assert(ev(wa, 'world_peer_move')[0].z === -20, 'движение доходит');
  wa.send({ type: 'world_say', text: 'Привет, город!' });
  await wait(() => ev(wb, 'world_say').length);
  assert(ev(wb, 'world_say')[0].text === 'Привет, город!', 'реплики доходят');
  await A.call('POST', '/api/city/resident', R('Азиз', { id: mine.find((r) => r.name === 'Азиз').id, job: 'seller' }));
  await wait(() => ev(wb, 'city_residents').length);
  assert(ev(wb, 'city_residents').length >= 1, 'город узнаёт об изменении жителей сразу');
  wa.send({ type: 'world_leave' });
  await wait(() => ev(wb, 'world_peer').some((e) => e.action === 'left'));
  wa.ws.close(); wb.ws.close();

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: B.cookie.split('=')[1], url: HTTP }]);
  await ctx.addInitScript(() => { localStorage.setItem('pb_world_wx', '"sun"'); localStorage.setItem('pb_world_time', '12.5'); });
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push(m.text()); });
  await page.goto(HTTP + '/#world');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
  await page.click('[data-wtab="city"]');
  await page.waitForFunction(() => window.pbGame?.city && window.pbGame.state().loaded, null, { timeout: 120000 });
  await page.waitForFunction(() => pbGame.residents().length > 30 && pbGame.state().npcs > 0, null, { timeout: 30000 });
  const st = await page.evaluate(() => ({ s: pbGame.state(), cars: pbGame.cars().length, user: pbGame.residents().filter((r) => r.user).map((r) => r.name) }));
  assert(st.s.merged > 20 && st.cars >= 8, `город собран: ${st.s.merged} общих объектов, машин ${st.cars}`);
  assert(st.user.includes('Азиз') && st.user.includes('Рустам'), 'жители игроков — в городе: ' + st.user.join(', '));
  assert(await page.locator('#wGuests').getByText('Живой город').count(), 'панель города');
  // пойти в «Мега Маркет»: кнопка «Куда пойти», войти внутрь
  await page.click('[data-cgo="market"]');
  await page.evaluate(() => { pbGame.joystick(0, 1); pbGame.simulate(5); pbGame.joystick(0, 0); pbGame.simulate(0.5); });
  const inMarket = await page.evaluate(() => pbGame.state());
  assert(inMarket.inside === 'market' && inMarket.indoors, 'зашли в супермаркет: ' + JSON.stringify(inMarket.pos));
  // жители рядом подгружаются и представляются
  await page.waitForFunction(() => pbGame.npcs().length > 0 && pbGame.npcs().some((n) => n.loaded), null, { timeout: 30000 });
  const n0 = await page.evaluate(() => pbGame.npcs()[0]);
  assert(n0.name && n0.age >= 0 && n0.role && n0.what, 'у жителя имя, возраст, роль и занятие: ' + JSON.stringify(n0));
  // машины не наезжают: если встать перед машиной, она останавливается
  const stop = await page.evaluate(() => {
    pbGame.goto('park'); pbGame.teleport(22, -10); pbGame.simulate(0.1);
    const near = () => pbGame.cars().filter((c) => Math.abs(c.x - 22) < 0.6 && c.z > -19 && c.z < -10); // своя полоса, едет к человеку
    for (let i = 0; i < 60 && !near().length; i++) pbGame.simulate(1);
    pbGame.simulate(3);
    return near().map((c) => c.v);
  });
  assert(stop.length && stop.every((v) => v < 0.6), 'машина остановилась перед человеком: ' + JSON.stringify(stop));
  // поселить своего жителя через панель
  await page.click('[data-cnew]');
  await page.fill('#cityName', 'Мадина');
  await page.selectOption('#cityGender', 'f');
  await page.selectOption('#cityBody', 'w_formal');
  await page.selectOption('#cityJob', 'stylist');
  await page.click('#cityForm button:not([type])');
  await page.waitForFunction(() => pbGame.residents().some((r) => r.user && r.name === 'Мадина'), null, { timeout: 15000 });
  const md = await page.evaluate(() => pbGame.residents().find((r) => r.name === 'Мадина' && r.user));
  assert(md.role === 'Стилист в бутике' && md.age === 18, 'своя жительница в городе: ' + JSON.stringify(md));
  await page.screenshot({ path: '/tmp/city-test.png' });
  assert(!bad.length, 'без ошибок и нарушений CSP:\n' + bad.join('\n'));
  await browser.close();
  console.log('CITY: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
