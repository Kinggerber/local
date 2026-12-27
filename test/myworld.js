// «Мой мир»: модели отдаются, персонаж и питомец сохраняются, мир загружается, персонаж ходит и бегает,
// время суток и погода меняют сцену, переключение вкладок, джойстик на телефоне, без ошибок и нарушений CSP.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const W = require('../world3d');
const sfx = Date.now().toString(36);
const fs = require('fs');

(async () => {
  // модели и лицензии на месте
  for (const b of W.BODIES) assert(fs.existsSync(`public/models/${b}.glb`), 'модель персонажа есть: ' + b);
  for (const p of W.PETS.filter((x) => x !== 'none')) assert(fs.existsSync(`public/models/${p}.glb`), 'модель питомца есть: ' + p);
  assert(fs.existsSync('public/models/CC0-1.0.txt') && /Quaternius/.test(fs.readFileSync('public/models/NOTICE.md', 'utf8')), 'лицензия CC0 и авторы моделей');
  const m = await fetch(HTTP + '/models/worker.glb');
  assert(m.ok && m.headers.get('content-type') === 'model/gltf-binary' && /max-age=604800/.test(m.headers.get('cache-control')), 'модели отдаются и кешируются');
  assert(/'wasm-unsafe-eval'/.test((await fetch(HTTP + '/')).headers.get('content-security-policy')), 'CSP разрешает только компиляцию WebAssembly (распаковка моделей), не eval');

  const cookie = await login(`mw-${sfx}@test.local`);
  const call = (method, url, body) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json());
  await call('POST', '/api/me', { handle: `mw${sfx}`.slice(0, 20) });
  const a0 = await call('GET', '/api/3d/avatar');
  assert(a0.config.body === undefined || a0.config.body === 'worker', 'по умолчанию — «Мой стиль»');

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const modelReqs = []; page.on('request', (r) => { const m = /\/models\/([\w-]+)\.glb|\/(facade|flora|autos|people)\.mjs/.exec(r.url()); if (m) modelReqs.push(m[1] || m[2]); });
  page.on('console', (x) => { if (/Content.Security.Policy|Refused to|Couldn't load/i.test(x.text())) errors.push(x.text()); });
  await page.goto(HTTP + '/#world');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 60000 });
  assert(!modelReqs.some((n) => /^(tree_|bush)/.test(n)) && modelReqs.includes('fence') && modelReqs.includes('facade') && modelReqs.includes('flora') && modelReqs.includes('autos') && modelReqs.includes('people'), 'деревья и кусты строятся кодом, без «гранёных» моделей: ' + modelReqs.join());
  assert(await page.evaluate(() => !!document.querySelector('#worldView canvas')), 'мир нарисован');
  let st = await page.evaluate(() => pbGame.state());
  assert(st.body === 'worker' && st.pet === 'cat' && st.objects > 100, `мир загружен: персонаж, питомец, ${st.objects} объектов`);
  assert(await page.isVisible('[data-wtab="world"].on') && /Участок/.test(await page.textContent('#worldTitle')), 'вкладка «Мой мир» открыта первой');

  // ходьба и бег
  await page.click('#worldView canvas');
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1500);
  st = await page.evaluate(() => pbGame.state());
  assert(st.moving && st.anim === 'walk' && st.pos.z < 14, `идёт вперёд (анимация ${st.anim}, z=${st.pos.z})`);
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1200);
  assert((await page.evaluate(() => pbGame.state())).anim === 'run', 'с Shift — бежит');
  await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW'); await page.waitForTimeout(800);
  st = await page.evaluate(() => pbGame.state());
  assert(!st.moving && st.anim === 'idle', 'остановился — стоит');
  // упирается в забор, а не проходит сквозь
  await page.evaluate(() => { pbGame.joystick(1, 0); pbGame.simulate(12); });
  st = await page.evaluate(() => pbGame.state());
  await page.evaluate(() => pbGame.joystick(0, 0));
  assert(st.pos.x < 16 && st.pos.x > 5, `забор не пропускает (x=${st.pos.x})`);

  // смена персонажа и питомца сохраняется
  await page.click('[data-body="mini_female_c"]');
  await page.waitForFunction(() => pbGame.state().body === 'mini_female_c');
  await page.click('[data-gpet="fox"]');
  await page.waitForFunction(() => pbGame.state().pet === 'fox');
  const a1 = await call('GET', '/api/3d/avatar');
  assert(a1.config.body === 'mini_female_c' && a1.config.pet === 'fox', 'персонаж и питомец сохранены в профиле');

  // время суток: ночью горят фонари, днём нет
  await page.uncheck('#gTimeNow');
  await page.$eval('#gTime', (el) => { el.value = '23'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(2500);
  const night = await page.evaluate(() => pbGame.state());
  await page.$eval('#gTime', (el) => { el.value = '12'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(2500);
  const noon = await page.evaluate(() => pbGame.state());
  assert(night.lampsOn && night.sun < 0 && !noon.lampsOn && noon.sun > night.sun, `время суток: ночью солнце ${night.sun}° и фонари, днём ${noon.sun}°`);
  // погода
  await page.selectOption('#gWx', 'rain');
  await page.waitForFunction(() => pbGame.state().weather === 'rain');
  await page.selectOption('#gQ', 'low');
  assert((await page.evaluate(() => pbGame.state())).quality === 'low', 'качество графики меняется');

  // вкладки: «Аватар» убирает мир, возврат — снова мир
  await page.click('[data-wtab="avatar"]');
  await page.waitForSelector('[data-avphoto]');
  assert(await page.evaluate(() => window.pbGame === null && document.querySelectorAll('#worldView canvas').length === 1), 'на вкладке «Аватар» мир выгружен');
  await page.click('[data-wtab="world"]');
  await page.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 60000 });
  assert((await page.evaluate(() => pbGame.state())).body === 'mini_female_c', 'вернулись в мир — тот же персонаж');
  await page.click('[data-section="arena"]');
  await page.waitForFunction(() => window.pbGame === null);

  // телефон: джойстик
  const phone = await browser.newContext({ viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const pp = await phone.newPage();
  pp.on('pageerror', (e) => errors.push('phone: ' + e.message));
  await pp.goto(HTTP + '/#world');
  await pp.waitForFunction(() => window.pbGame?.state().loaded, null, { timeout: 60000 });
  assert(await pp.isVisible('.gctl .joy') && await pp.isVisible('.gctl [data-g="jump"]'), 'на телефоне — джойстик и кнопки');
  const jb = await pp.$('.gctl .joy').then((e) => e.boundingBox());
  const z0 = (await pp.evaluate(() => pbGame.state())).pos.z;
  await pp.dispatchEvent('.gctl .joy', 'pointerdown', { pointerId: 7, clientX: jb.x + jb.width / 2, clientY: jb.y + 4, isPrimary: true });
  const sp = await pp.evaluate(() => { pbGame.simulate(1); return pbGame.state(); });
  await pp.dispatchEvent('.gctl .joy', 'pointerup', { pointerId: 7 });
  assert(sp.moving && sp.pos.z < z0, 'джойстик вверх — персонаж идёт вперёд');
  await phone.close();

  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('MY WORLD: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
