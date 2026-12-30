// «Большая карта»: такси и доставка — права, заказ, пассажир, поездка, оценка и чаевые, штраф портит оценку, отмена, улучшения машины.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);
(async () => {
  const W = await import('../public/big-work.mjs');
  assert(W.stars({ fines: 0, crash: 0, harsh: 0 }) === 5 && W.stars({ fines: 1, crash: 1, harsh: 2, late: true }) === 1.5 && W.stars({ fines: 9, crash: 9, harsh: 99, late: true }) === 1, 'оценка: от 5 до 1');
  const a = W.fare('taxi', 2000, 5), b = W.fare('taxi', 2000, 4), c = W.fare('taxi', 2000, 2); assert(a.tip > 0 && !b.tip && a.pay === b.pay && c.pay < b.pay, 'чаевые за хорошую оценку, за плохую — меньше');
  const cookie = await login(`bigw-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `bigw${sfx}`.slice(0, 20) }) });
  const { chromium } = require('playwright'), browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 } }); await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]); await ctx.addInitScript(() => { localStorage.setItem('pb_world_q', '"low"'); localStorage.setItem('pb_big_now', '"off"'); });
  const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (x) => { if (x.type() === 'error') errors.push(x.text()); });
  const shot = (n) => process.env.SHOT_DIR && page.screenshot({ path: `${process.env.SHOT_DIR}/${n}.png` });
  await page.goto(HTTP + '/#world'); await page.click('[data-wtab="big"]'); await page.waitForFunction(() => window.pbGame?.big && window.pbGame.state().loaded, null, { timeout: 90000 });

  assert(await page.locator('[data-work="taxi"]').isDisabled() && !(await page.evaluate(() => pbGame.work.start('taxi'))), 'без прав на линию нельзя');
  await page.evaluate(() => { pbGame.rules.data.practice = pbGame.rules.data.theory = true; pbGame.rules.save(); }); await page.click('[data-work="taxi"]');
  const order = (stage) => page.waitForFunction((stage) => { pbGame.simulate(0.2); return pbGame.work.job?.stage === stage; }, stage, { timeout: 25000, polling: 250 }).catch(async () => { assert(false, 'нет стадии ' + stage + ' ' + JSON.stringify(await page.evaluate(() => { const g = pbGame, c = g.debug.car, j = g.work.job; return { j, x: c.x, z: c.z, v: c.v, inCar: g.state().inCar, loaded: g.state().loaded, msg: document.querySelector('.uzmsg').textContent }; }))); });
  // проехать вдоль пути кусками по 40 м и встать у точки
  const drive = (stopBefore = 0) => page.evaluate((stopBefore) => { const g = pbGame, D = g.debug, C = D.car, n0 = g.state().nav, d = n0 ? n0.dist : 0, J = g.work.job; D.traffic.length = 0; const way = []; for (let s = n0 ? n0.s : 1; s < d - stopBefore - 5; s += 40) way.push(D.navPoint(Math.max(1, s))); let near = 0; way.forEach((p, i) => { if (Math.hypot(p[0] - C.x, p[1] - C.z) < Math.hypot(way[near][0] - C.x, way[near][1] - C.z)) near = i; }); for (const p of way.slice(near)) { C.x = p[0]; C.z = p[1]; C.v = 0; C.y = D.surface(C.x, C.z, 1e4); g.simulate(1 / 60); D.traffic.length = 0; } if (!stopBefore) { C.x = J.x; C.z = J.z; C.v = 0; g.simulate(0.2); } return J; }, stopBefore);
  await order('go'); let j = await page.evaluate(() => pbGame.work.job); assert(j.from.title && j.to.title && j.from.title !== j.to.title, `заказ: ${j.from.title} → ${j.to.title}`);
  assert(/К пассажиру/.test(await page.locator('.bigjob').textContent()) && (await page.locator('[data-work="skip"]').count()) === 1, 'заказ виден в навигаторе и в панели');
  await drive(14); await page.evaluate(() => { const g = pbGame, c = g.debug.car; c.yaw = Math.atan2(g.work.job.x - c.x, g.work.job.z - c.z); c.v = 5; }); await page.waitForTimeout(1500); await page.evaluate(() => { pbGame.debug.car.v = 0; }); await shot('work-guest');
  await drive(); await order('ride'); assert(true, 'остановился — пассажир сел');
  const coins = await page.evaluate(() => pbGame.rules.data.coins); await drive(); await page.waitForFunction(() => { pbGame.debug.car.v = 0; pbGame.simulate(0.3); return pbGame.work.last; }, null, { timeout: 30000, polling: 200 });
  let r = await page.evaluate(() => ({ last: pbGame.work.last, c: pbGame.rules.data.coins, w: pbGame.rules.data.work })); assert(r.last.sum > 40 && r.c - coins >= r.last.sum && r.w.trips === 1 && r.last.st >= 4, 'довёз — монеты и оценка ' + JSON.stringify(r)); await shot('work-panel');
  // вторая поездка: штраф снижает оценку
  await order('go'); await drive(); await order('ride'); await page.evaluate(() => { const g = pbGame, D = g.debug, c = D.car; c.bumps++; g.simulate(1 / 60); }); await drive(); await page.waitForFunction(() => { pbGame.debug.car.v = 0; pbGame.simulate(0.3); return pbGame.rules.data.work.trips === 2; }, null, { timeout: 30000, polling: 200 });
  r = await page.evaluate(() => pbGame.work.last); assert(r.st <= 4 && !r.tip, 'удар снизил оценку, чаевых нет ' + JSON.stringify(r));
  // переезд по карте отменяет заказ; смена заканчивается
  await order('go'); await page.evaluate((n) => { [...document.querySelectorAll('[data-bigspot]')].find((b) => b.textContent === n).closest('details').open = true; }, 'Чиланзар'); await page.click('[data-bigspot]:text-is("Чиланзар")'); await page.waitForFunction(() => { pbGame.simulate(0.05); return !pbGame.work.job; }, null, { timeout: 60000, polling: 100 }); assert(true, 'перенёсся — заказ отменён'); await page.click('[data-work="stop"]'); assert((await page.locator('[data-work="cargo"]').count()) === 1 && !(await page.evaluate(() => pbGame.work.kind)), 'смена закончена');
  // улучшения
  await page.evaluate(() => pbGame.rules.earn(5000)); const run = () => page.evaluate(() => { const g = pbGame, c = g.debug.car; g.debug.traffic.length = 0; c.v = 0; let v = 0; for (let k = 0; k < 60; k++) { g.simulate(1 / 60, { throttle: 1 }); v = Math.max(v, c.v); } c.v = 0; return v; }); const v0 = await run(); for (let k = 0; k < 3; k++) await page.click('[data-up="engine"]'); assert(await page.locator('[data-up="engine"]').isDisabled(), 'мотор улучшен до предела'); const v1 = await run(); assert(v1 > v0 * 1.15, `разгон лучше: ${v0.toFixed(1)} → ${v1.toFixed(1)}`);
  // доставка
  await page.click('[data-work="cargo"]'); await order('go'); assert(/За посылкой/.test(await page.evaluate(() => pbGame.work.line())), 'доставка: заказ есть'); assert((await page.evaluate(() => pbGame.work.kind)) === 'cargo', 'развозим посылки');
  assert(!errors.length, 'ошибок нет: ' + errors.slice(0, 3).join(' | ')); await browser.close(); console.log('OK работа'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
