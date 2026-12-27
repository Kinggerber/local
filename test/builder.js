// Конструктор «Мой мир»: проверка деталей на сервере, сохранение, домик, дверь и стены, лестница на второй этаж,
// крыша прячется внутри, отмена и повтор, интерфейс стройки.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const Parts = require('../public/parts.js');
const sfx = Date.now().toString(36);

(async () => {
  // ---- каталог и проверка ----
  assert(Object.keys(Parts.PARTS).length >= 40 && Object.keys(Parts.CATS).length === 6, `деталей: ${Object.keys(Parts.PARTS).length} в 6 категориях`);
  assert(Parts.validate([{ t: 'rocket', x: 0, z: 0 }]).error && Parts.validate([{ t: 'sofa', x: 30, z: 0 }]).error, 'неизвестная деталь и деталь за участком — отказ');
  const v = Parts.validate([{ t: 'wall', x: 1, z: 2, r: 5, l: 3, c: 'red', m: 'gold' }]);
  assert(v.parts[0].r === 1 && v.parts[0].l === 0 && v.parts[0].c === null && v.parts[0].m === null, 'поворот, этаж, цвет и материал приводятся к допустимым');
  const s = Parts.snap('wall', 3.3, 4.6, 0);
  assert(s.x === 3 && s.z === 4, 'стена встаёт по линии сетки 2 м');
  const h = Parts.house();
  assert(!Parts.validate(h).error && h.some((p) => p.t === 'door') && h.filter((p) => p.t === 'roof').length === 9, 'готовый домик проходит проверку');

  const cookie = await login(`bld-${sfx}@test.local`);
  const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
  await call('POST', '/api/me', { handle: `bld${sfx}`.slice(0, 20) });
  let r = await call('GET', '/api/world/plot');
  assert(r.body.updated === null && r.body.limit === 400, 'новый участок: ещё не сохранялся, лимит 400 деталей');
  assert((await call('POST', '/api/world/plot', { parts: [{ t: 'sofa', x: 99, z: 0 }] })).status === 400, 'за пределами участка — 400');
  assert((await call('POST', '/api/world/plot', { parts: Array.from({ length: 401 }, () => ({ t: 'path', x: 0, z: 0 })) })).status === 400, 'больше 400 деталей на обычном тарифе — 400');
  assert((await fetch(HTTP + '/api/world/plot')).status === 401, 'без входа — 401');

  // ---- в браузере ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (x) => { if (/Content.Security.Policy|Refused to/i.test(x.text())) errors.push(x.text()); });
  await page.goto(HTTP + '/#world');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
  let st = await page.evaluate(() => pbGame.state());
  assert(st.parts === 11, 'новый участок — стартовый набор: деревья, костёр, скамейка (их можно убрать)');

  // режим стройки и интерфейс
  await page.click('[data-gmode="build"]');
  await page.waitForSelector('.bparts [data-part="floor"]');
  assert((await page.evaluate(() => pbGame.state())).mode === 'build', 'режим «Строить»');
  await page.click('[data-bcat="garden"]');
  await page.click('[data-part="pool"]');
  assert((await page.evaluate(() => pbGame.state())).tool === 'pool', 'выбрана деталь «Бассейн»');
  await page.keyboard.press('Escape');
  assert((await page.evaluate(() => pbGame.state())).tool === null, 'Esc — снова выбор');

  // готовый домик + сохранение
  await page.click('[data-btool="house"]');
  await page.waitForFunction(() => pbGame.state().parts === 11 + 38);
  await page.waitForFunction(() => /Сохранено/.test(document.querySelector('#bStatus')?.textContent || ''), null, { timeout: 10000 });
  r = await call('GET', '/api/world/plot');
  assert(r.body.parts.length === 49 && r.body.updated, 'постройка сохранилась на сервере');

  // ставим, отменяем, возвращаем
  assert(await page.evaluate(() => pbGame.place('sofa', 8, 0, 1)), 'деталь ставится');
  assert((await page.evaluate(() => pbGame.state())).parts === 50, '50 деталей');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => pbGame.state().parts === 49);
  await page.keyboard.press('Control+y');
  await page.waitForFunction(() => pbGame.state().parts === 50);
  assert(true, 'Ctrl+Z отменяет, Ctrl+Y возвращает');
  assert(!(await page.evaluate(() => pbGame.place('sofa', 40, 0))), 'за участок не ставится');

  // лестница и пол второго этажа
  await page.evaluate(async () => { await pbGame.place('stairs', 8, -8.5, 0, 0); await pbGame.place('floor', 9, -11, 0, 1); await pbGame.place('floor', 7, -11, 0, 1); });

  // гуляем: в дом — через дверь, стены не пропускают, внутри крыша скрыта
  await page.click('[data-gmode="walk"]');
  await page.evaluate(() => { pbGame.teleport(-5, 1); pbGame.joystick(0, 1); pbGame.simulate(3.2); pbGame.joystick(0, 0); pbGame.simulate(0.4); });
  st = await page.evaluate(() => pbGame.state());
  assert(st.pos.z < -3 && st.pos.z > -8 && Math.abs(st.pos.x + 5) < 0.6, `прошёл в дверь и внутри дома (x=${st.pos.x}, z=${st.pos.z})`);
  assert(st.indoors === true, 'внутри дома крыша не закрывает обзор');
  await page.evaluate(() => { pbGame.joystick(-1, 0); pbGame.simulate(4); pbGame.joystick(0, 0); });
  st = await page.evaluate(() => pbGame.state());
  assert(st.pos.x > -7.9, `стена не пропускает (x=${st.pos.x})`);
  await page.evaluate(() => { pbGame.teleport(-5, 4); pbGame.joystick(0, -1); pbGame.simulate(2.5); pbGame.joystick(0, 0); }); // идём назад к двери снаружи
  // по лестнице на второй этаж
  await page.evaluate(() => { pbGame.teleport(8, -6.2); pbGame.joystick(0, 1); pbGame.simulate(2.1); pbGame.joystick(0, 0); pbGame.simulate(0.5); });
  st = await page.evaluate(() => pbGame.state());
  assert(st.pos.y > 2.8 && st.pos.z < -9.8, `поднялся по лестнице на второй этаж (y=${st.pos.y}, z=${st.pos.z})`);
  // свет ламп ночью
  await page.evaluate(() => { pbGame.setTime(23); pbGame.simulate(2.5); });
  assert((await page.evaluate(() => pbGame.state())).lampsOn, 'ночью — свет');

  // после перезагрузки — тот же участок
  await page.reload();
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  assert((await page.evaluate(() => pbGame.state())).parts === 53, 'после перезахода постройка на месте');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join('\n'));
  await browser.close();
  console.log('BUILDER: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
