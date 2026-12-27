// «Страна»: карта Узбекистана (данные, источники), вкладка, загрузка без внешних запросов, место и область,
// машина едет, переезд в город с панели и с карты, у границы города не переходят на чужую сторону, ночь, без ошибок и нарушений CSP.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const fs = require('fs');
const sfx = Date.now().toString(36);

const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

(async () => {
  // данные
  const J = JSON.parse(fs.readFileSync('public/country/uz.json', 'utf8'));
  const names = J.cities.map((c) => c.name);
  for (const n of ['Ташкент', 'Самарканд', 'Бухара', 'Хива', 'Нукус', 'Фергана', 'Андижан', 'Наманган', 'Карши', 'Термез', 'Ургенч', 'Навои', 'Джизак'])
    assert(names.includes(n), 'город на карте: ' + n);
  assert(J.cities.filter((c) => c.capital).map((c) => c.name).join() === 'Ташкент', 'столица — Ташкент');
  assert(J.cities.every((c) => J.border.some((r) => inRing(c.x, c.z, r))), 'все города внутри границы');
  assert(J.roads.filter((r) => r.kind === 'highway').length >= 20 && J.roads.length >= 200, 'трассы и дороги есть');
  assert(['Амударья', 'Сырдарья', 'Зарафшан'].every((n) => J.rivers.some((r) => r.name === n)), 'главные реки есть');
  assert(J.regions.length >= 13 && J.regions.some((r) => r.name === 'Каракалпакстан'), 'области и Каракалпакстан');
  const png = fs.readFileSync('public/country/uz-height.png');
  assert(png.readUInt32BE(16) === J.grid.w && png.readUInt32BE(20) === J.grid.h, 'карта высот совпадает с сеткой');
  const notice = fs.readFileSync('public/country/NOTICE.md', 'utf8');
  assert(/Natural Earth/.test(notice) && /Terrain Tiles/.test(notice) && /SRTM/.test(notice), 'источники карты и рельефа указаны');
  const h = await fetch(HTTP + '/country/uz-height.png');
  assert(h.ok && h.headers.get('content-type') === 'image/png', 'рельеф отдаётся');

  const cookie = await login(`uz-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `uz${sfx}`.slice(0, 20) }) });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [], outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (x) => { if (x.type() === 'error' || /Content.Security.Policy|Refused to/i.test(x.text())) errors.push(x.text()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(HTTP) && !/^(data|blob):/.test(u)) outside.push(u); });
  await page.goto(HTTP + '/#world');
  await page.waitForSelector('[data-wtab="country"]');
  await page.click('[data-wtab="country"]');
  await page.waitForFunction(() => window.pbGame?.uz && window.pbGame.state().loaded, null, { timeout: 120000 });
  let st = await page.evaluate(() => pbGame.state());
  assert(st.place.city === 'Ташкент' && st.place.region && st.place.inside && st.chunks > 4 && st.cities.includes('Ташкент'), 'начало — Ташкент, рельеф и город загружены: ' + JSON.stringify(st.place));
  assert(await page.isVisible('.uzmini') && (await page.textContent('.uzplace b')) === 'Ташкент', 'мини-карта и название места на экране');

  // машина: сесть, поехать, выйти
  st = await page.evaluate(() => { pbGame.toggleCar(); return pbGame.state(); });
  assert(st.inCar, 'сел в машину рядом');
  const x0 = st.x, z0 = st.z;
  st = await page.evaluate(() => { pbGame.simulate(5, { throttle: 1 }); return pbGame.state(); });
  assert(Math.hypot(st.x - x0, st.z - z0) > 40 && st.speed > 40, 'машина разгоняется и едет: ' + Math.round(st.speed) + ' км/ч');
  st = await page.evaluate(() => { pbGame.simulate(1.8, { throttle: -1 }); return pbGame.state(); });
  assert(st.speed < 25, 'тормозит');
  st = await page.evaluate(() => { pbGame.toggleCar(); pbGame.simulate(1, { throttle: 1 }); return pbGame.state(); });
  assert(!st.inCar, 'вышел и идёт пешком');

  // переезд с панели и с карты
  await page.click('[data-uzgo="Самарканд"]');
  await page.waitForTimeout(500);
  st = await page.evaluate(() => { pbGame.simulate(0.2); return pbGame.state(); });
  assert(st.place.city === 'Самарканд' && st.place.region === 'Самаркандская область' && st.inCar, 'переезд в Самарканд: ' + JSON.stringify(st.place));
  await page.evaluate(() => { scrollTo(0, 0); document.querySelector('#worldView').scrollIntoView({ block: 'start' }); }); // кнопки в панели могли прокрутить страницу
  await page.keyboard.press('KeyM');
  assert(await page.isVisible('.uzmap'), 'M открывает карту страны');
  const box = await page.$eval('.uzmap canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const g = J.grid, bu = J.cities.find((c) => c.name === 'Бухара');
  const bx = box.x + ((bu.x - g.x0) / g.cell / g.w) * box.w, by = box.y + ((bu.z - g.z0) / g.cell / g.h) * box.h;
  await page.mouse.click(bx, by);
  await page.waitForTimeout(300);
  st = await page.evaluate(() => { pbGame.simulate(0.2); return pbGame.state(); });
  assert(!(await page.isVisible('.uzmap')) && st.place.city === 'Бухара', 'клик по городу на карте — переезд: ' + JSON.stringify(st.place));

  // Хива у самой границы: машина и город — по эту сторону
  st = await page.evaluate(() => { pbGame.travel('Хива'); pbGame.simulate(0.2); return pbGame.state(); });
  assert(st.place.city === 'Хива' && st.place.inside, 'Хива: стоим внутри страны');
  // трасса: машины едут навстречу и попутно
  st = await page.evaluate(() => { pbGame.teleportRoad(40.45, 68.2); for (let i = 0; i < 20; i++) pbGame.simulate(0.5); return pbGame.state(); });
  assert(st.traffic > 0 && st.place.inside, 'на трассе есть машины: ' + st.traffic);
  // горы (Чимган) выше Голодной степи
  const P = J.proj, xz = (lat, lon) => [(lon - P.lon0) * P.kx, -(lat - P.lat0) * P.kz];
  const hs = await page.evaluate(([m, p]) => ({ mount: pbGame.height(...m), plain: pbGame.height(...p) }), [xz(41.75, 70.05), xz(40.45, 68.2)]);
  assert(hs.mount > hs.plain + 30, 'горы выше равнины: ' + JSON.stringify(hs));
  // жители и задания (Ташкент)
  await page.evaluate(() => { pbGame.travel('Ташкент'); pbGame.simulate(0.3); });
  await page.waitForFunction(() => pbGame.life().pedsAll >= 4, null, { timeout: 90000 });
  const L = () => page.evaluate(() => pbGame.life());
  let lf = await L();
  assert(lf.city === 'Ташкент' && lf.peds >= 4, 'по Ташкенту ходят прохожие: ' + lf.peds);
  const p0 = lf.pedPos; lf = await page.evaluate(() => { pbGame.simulate(4); return pbGame.life(); }); // 4 с игрового времени — не зависит от частоты кадров
  assert(lf.pedPos.some((p, i) => p0[i] && Math.hypot(p[0] - p0[i][0], p[1] - p0[i][1]) > 0.5), 'прохожие идут по тротуарам');
  await page.click('[data-uz="jobs"]');
  assert(await page.isVisible('.uzjobs'), 'кнопка «Задания» открывает список');
  const kinds = await page.$$eval('.uzjob b', (b) => b.map((x) => x.textContent));
  assert(['Такси', 'Доставка', 'Гонка'].every((k) => kinds.includes(k)), 'в Ташкенте есть такси, доставка и гонка: ' + kinds);
  await page.click('[data-uzjobsclose]');
  const reach = () => page.evaluate(() => { const t = pbGame.life().mission.target; pbGame.teleport(t.x + 3, t.z + 3); pbGame.simulate(2.2); return pbGame.life(); });
  // такси: забрать пассажира, довезти, получить сумы
  await page.evaluate(() => pbGame.startJob('taxi'));
  lf = await L(); assert(lf.mission?.kind === 'taxi' && lf.mission.stage === 'go' && await page.isVisible('.uztask'), 'такси взято, на экране — куда ехать');
  lf = await reach(); assert(lf.mission?.stage === 'ride', 'пассажир сел: ' + JSON.stringify(lf.mission));
  lf = await reach(); assert(!lf.mission && lf.last.kind === 'taxi' && lf.last.stars >= 1 && lf.wallet.sum > 0 && lf.wallet.taxi === 1, 'поездка оплачена: ' + JSON.stringify(lf.last));
  const sum1 = lf.wallet.sum;
  // доставка в другой город
  await page.evaluate(() => pbGame.startJob('delivery'));
  lf = await reach(); assert(lf.mission?.stage === 'carry' && lf.mission.health === 100, 'груз забран');
  lf = await reach(); assert(lf.last.kind === 'delivery' && lf.wallet.sum > sum1 && lf.wallet.delivery === 1, 'доставка оплачена: ' + JSON.stringify(lf.last));
  // гонка: отсчёт, отметки по трассе, место и рекорд
  await page.evaluate(() => { pbGame.travel('Ташкент'); pbGame.simulate(0.2); });
  assert(await page.evaluate(() => pbGame.startJob('race')), 'гонка начинается');
  lf = await page.evaluate(() => { pbGame.simulate(1, { throttle: 1 }); return { l: pbGame.life(), s: pbGame.state() }; });
  assert(lf.l.mission.stage === 'count' && lf.s.speed < 1, 'во время отсчёта машина стоит');
  await page.evaluate(() => pbGame.simulate(2.5));
  for (let i = 0; i < 12 && (await L()).mission; i++) await page.evaluate(() => { const t = pbGame.life().mission.target; pbGame.teleport(t.x, t.z); pbGame.simulate(0.1); });
  lf = await L();
  assert(!lf.mission && lf.last.kind === 'race' && lf.last.place === 1 && lf.last.record && Object.keys(lf.wallet.best).length === 1, 'финиш гонки, рекорд: ' + JSON.stringify(lf.last));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pb_uz_wallet')));
  assert(saved.sum === lf.wallet.sum && saved.race === 1, 'кошелёк игры сохранён только в браузере');
  // отмена задания
  await page.evaluate(() => pbGame.startJob('taxi')); await page.click('[data-uzcancel]');
  assert(!(await L()).mission && !(await page.isVisible('.uztask')), 'задание можно отменить');
  // поздороваться с прохожим
  await page.evaluate(() => { if (pbGame.state().inCar) pbGame.toggleCar(); });
  await page.waitForFunction(() => pbGame.life().pedPos.length > 0);
  assert(await page.evaluate(() => { const p = pbGame.life().pedPos[0]; pbGame.teleport(p[0] + 1.2, p[1]); return pbGame.greet(); }), 'E — поздороваться с прохожим');
  // узнаваемые места: кнопки в панели, место подписано, всё внутри страны
  const sightsList = await page.evaluate(() => pbGame.sights());
  assert(['charvak', 'chimgan', 'aral', 'aydar', 'kala', 'karavan', 'tudakul', 'zaamin'].every((id) => sightsList.some((q) => q.id === id && q.inside)), 'Чарвак, Чимган, Арал, Айдаркуль, крепости, караван-сарай, Тудакуль, Заамин — в стране: ' + JSON.stringify(sightsList.map((q) => q.id)));
  for (const q of sightsList) {
    await page.click(`[data-uzsight="${q.id}"]`);
    st = await page.evaluate(() => { pbGame.simulate(0.2); return pbGame.state(); });
    assert(st.place.sight === q.name && st.inCar && st.place.inside, `${q.name}: приехали, название наверху`);
    assert(await page.evaluate(() => { const s = pbGame.state(); return pbGame.waterAt(s.x, s.z) < 0.3; }), `${q.name}: стоим не в воде`);
  }
  const td = sightsList.find((q) => q.id === 'tudakul');
  assert(await page.evaluate((q) => pbGame.waterAt(q.x, q.z) > 0.9, td), 'у пляжа Тудакуля есть вода');
  const ch = sightsList.find((q) => q.id === 'charvak');
  assert(await page.evaluate((q) => pbGame.waterAt(q.x, q.z) > 0.9, ch), 'у Чарвака есть вода (чаша в рельефе)');
  // настоящие кварталы из OpenStreetMap: здания по контурам и высотам, улицы, без столкновений с домами
  const real = await page.evaluate(() => pbGame.districts());
  assert(real.length >= 12 && real.filter((q) => q.hist).length >= 3 && real.some((q) => q.city === 'Ташкент' && q.real > 300), 'настоящие кварталы в городах: ' + real.map((q) => q.city + ':' + q.real).join(', '));
  for (const city of ['Ташкент', 'Самарканд']) {
    await page.click(`[data-uzreal="${city}"]`);
    st = await page.evaluate(() => { pbGame.simulate(0.3); return pbGame.state(); });
    assert(st.place.osm && st.place.city === city && st.place.sight.startsWith('🏙') && !st.inCar, `${city}: пешком в настоящем квартале — ${st.place.sight}`);
    const q = (await page.evaluate(() => pbGame.districts())).find((x) => x.city === city);
    assert(q.built > q.real * 0.5, `${city}: построено ${q.built} из ${q.real} зданий`);
    if (city === 'Самарканд') assert(q.hist && q.domes >= 3, `Самарканд: исторический центр с куполами — ${JSON.stringify(q)}`);
    const wall = await page.evaluate(() => {
      const q = pbGame.solidNear(), d = q.hw + 7; pbGame.teleport(q.x + q.ca * d, q.z + q.sa * d); pbGame.face(q.x, q.z);
      pbGame.simulate(6, { throttle: 1 }); const s = pbGame.state(); return { inside: pbGame.blocked(s.x, s.z), d: Math.hypot(s.x - q.x, s.z - q.z), hw: q.hw };
    });
    assert(!wall.inside && wall.d > wall.hw - 1, `${city}: в дом настоящего квартала не пройти насквозь: ` + JSON.stringify(wall));
  }
  if (process.env.SHOT_DIR) await (await page.$('#worldView')).screenshot({ path: require('path').join(process.env.SHOT_DIR, 'uz-real.png') });
  // ночь: фонари в городе
  await page.evaluate(() => { pbGame.travel('Ташкент'); pbGame.simulate(0.3); });
  await page.click('[data-uz="night"]');
  await page.waitForTimeout(300);
  st = await page.evaluate(() => pbGame.state());
  assert(st.night && st.lamps > 50, 'ночь: фонари на улицах Ташкента: ' + st.lamps);
  assert(!outside.length, 'никаких внешних запросов: ' + outside.slice(0, 3).join(', '));
  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  // уход на другую вкладку — мир страны закрывается
  await page.click('[data-wtab="avatar"]');
  await page.waitForTimeout(500);
  assert(await page.evaluate(() => !window.pbGame && !document.querySelector('.uzhud')), 'страна закрывается при уходе со вкладки');
  await browser.close();
  console.log('COUNTRY: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
