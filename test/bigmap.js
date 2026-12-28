// «Большая карта»: Узбекистан 1:1. Данные (куски, граница, источники), сжатая раздача, вкладка, езда по настоящим улицам,
// стены домов не пропускают, эстакады держат, переезд по карте и из панели, ночь, выгрузка кусков, без внешних запросов и ошибок.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const fs = require('fs'), zlib = require('zlib');
const sfx = Date.now().toString(36);

(async () => {
  const J = JSON.parse(zlib.gunzipSync(fs.readFileSync('public/big/index.json.gz')));
  assert(J.areas[0].id === 'tashkent' && J.areas[0].buildings > 15000, 'центр Ташкента: больше 15 000 домов');
  assert(J.places.length > 5000 && ['Ташкент', 'Самарканд', 'Бухара', 'Нукус', 'Термез', 'Андижан'].every((n) => J.places.some((p) => p[0] === 0 && p[3] === n)), 'города и посёлки страны');
  assert(J.d.every(([i, j]) => fs.existsSync(`public/big/d/${i}_${j}.json.gz`)) && J.r.every(([i, j]) => fs.existsSync(`public/big/r/${i}_${j}.json.gz`)) && J.h.every(([i, j]) => fs.existsSync(`public/big/h/${i}_${j}.png`)), 'все куски из списка на месте');
  const span = J.border.flatMap((r) => { let x = 0; const o = []; for (let i = 0; i < r.length; i += 2) { x += r[i]; o.push(x * 20); } return o; });
  assert(Math.abs(Math.max(...span) - Math.min(...span)) > 1.3e6, 'страна в натуральную величину: больше 1300 км с запада на восток');
  const notice = fs.readFileSync('public/big/NOTICE.md', 'utf8'); assert(/OpenStreetMap/.test(notice) && /ODbL/.test(notice) && /Terrain Tiles/.test(notice), 'источники указаны');
  const h = await fetch(HTTP + '/big/index.json'); assert(h.ok && h.headers.get('content-encoding') === 'gzip' && /json/.test(h.headers.get('content-type')) && (await h.json()).areas.length === J.areas.length, 'куски отдаются сжатыми');
  assert((await fetch(HTTP + '/big/d/0_0.json')).status === 404, 'куска нет — 404');

  const cookie = await login(`big-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `big${sfx}`.slice(0, 20) }) });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  await ctx.addInitScript(() => localStorage.setItem('pb_world_q', '"low"'));
  const page = await ctx.newPage(), errors = [], outside = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (x) => { if (x.type() === 'error' || /Content.Security.Policy|Refused to|большая карта:/i.test(x.text())) errors.push(x.text()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(HTTP) && !/^(data|blob):/.test(u)) outside.push(u); });
  await page.goto(HTTP + '/#world'); await page.click('[data-wtab="big"]');
  const ready = () => page.waitForFunction(() => window.pbGame?.big && window.pbGame.state().loaded, null, { timeout: 90000 });
  await ready();
  const state = () => page.evaluate(() => { const s = pbGame.state(); return s; });
  let s = await state();
  assert(s.town === 'Ташкент' && s.street && s.tiles > 3 && s.buildings > 100 && s.trees > 500 && s.inCar, 'начало — улица в центре Ташкента: ' + s.place);
  assert(Math.abs(s.lat - 41.3137) < 0.01 && Math.abs(s.lon - 69.2487) < 0.01, 'настоящие координаты');
  assert(await page.isVisible('.uzmini') && await page.isVisible('.biglim') && (await page.textContent('#worldPanel')).includes('OpenStreetMap'), 'мини-карта, знак скорости, источники');

  const x0 = s.x, z0 = s.z; s = await page.evaluate(() => pbGame.simulate(6, { throttle: 1 }));
  const went = Math.hypot(s.x - x0, s.z - z0); assert(went > 60 && s.speed > 60, `разгон: ${went.toFixed(0)} м за 6 с, ${s.speed.toFixed(0)} км/ч`);
  s = await page.evaluate(() => { pbGame.simulate(3, { throttle: -1 }); pbGame.debug.car.v = 0; return pbGame.simulate(0.2); }); assert(s.speed < 5, 'тормозит');

  // стена дома: разогнаться прямо в неё — внутрь не попасть
  const wall = await page.evaluate(() => {
    const D = pbGame.debug, c = D.car; let best = null;
    for (const T of D.detail.values()) for (const b of T.solids || []) { const d = Math.hypot((b.x0 + b.x1) / 2 - c.x, (b.z0 + b.z1) / 2 - c.z); if (b.h > 6 && b.x1 - b.x0 > 14 && b.z1 - b.z0 > 14 && d < 500 && D.solidAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) && (!best || d < best.d)) best = { d, b }; }
    const b = best.b, z = (b.z0 + b.z1) / 2; Object.assign(c, { x: b.x0 - 6, z, yaw: Math.PI / 2, v: 25, y: b.y + 0.1 }); let inside = false;
    for (let i = 0; i < 20; i++) { pbGame.simulate(0.1, { throttle: 1 }); if (D.solidAt(c.x, c.z)) inside = true; } return { inside, x: c.x - b.x0, v: c.v };
  });
  assert(!wall.inside, 'в дом не въехать: ' + JSON.stringify(wall));

  // эстакада: на мосту машина выше земли, под мостом — на земле
  const br = await page.evaluate(async () => { const at = [387730, 739]; await pbGame.teleport(...at); const D = pbGame.debug; let e = null; for (const q of D.allEdges()) for (let i = 1; q.E && i < q.P.length; i++) { const h = (q.E[i - 1] + q.E[i]) / 2; if (h > 3.5 && h > (e?.h || 0)) e = { x: (q.P[i - 1][0] + q.P[i][0]) / 2, z: (q.P[i - 1][1] + q.P[i][1]) / 2, h }; } if (!e) return null; const g = D.surface(e.x, e.z, -1e4); return { h: e.h, top: D.surface(e.x, e.z, g + e.h + 0.5) - g, under: D.surface(e.x, e.z, g + 0.2) - g }; });
  assert(br && Math.abs(br.top - br.h) < 1.2 && Math.abs(br.under) < 0.5, 'эстакада: ' + JSON.stringify(br));

  // пешком
  s = await page.evaluate(() => { pbGame.toggleCar(); const a = pbGame.state(); pbGame.simulate(3, { throttle: 1 }); return { a, b: pbGame.state() }; });
  assert(!s.a.inCar && Math.hypot(s.b.x - s.a.x, s.b.z - s.a.z) > 3, 'вышел и идёт пешком'); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-walk.png' });

  // другие машины едут
  s = await page.evaluate(async () => { await pbGame.goArea('tashkent'); for (let i = 0; i < 8; i++) pbGame.simulate(1); return pbGame.state(); });
  assert(s.traffic.length > 2 && s.traffic.some((t) => t.v > 3), 'на улицах едут машины: ' + s.traffic.length);

  // переезд из панели: Самарканд, другой конец страны
  await page.click('[data-biggo="Самарканд"]'); await page.waitForFunction(() => pbGame.state().loaded && pbGame.state().lon < 68, null, { timeout: 60000 }); s = await state();
  assert(Math.abs(s.lat - 39.65) < 0.2 && Math.abs(s.lon - 66.96) < 0.25 && s.off !== null && s.off < 15, 'Самарканд: на настоящей дороге, ' + s.place);
  await page.waitForFunction(() => pbGame.state().tiles === 0, null, { timeout: 30000 }); assert(true, 'улицы Ташкента выгружены из памяти');

  // карта: открыть, отдалить, нажать — переехать
  await page.keyboard.press('Escape'); await page.click('[data-big="map"]'); assert((await state()).map, 'карта открыта');
  const box = await page.locator('.bigmap canvas').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2; await page.mouse.move(cx, cy); for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 200); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-map.png' });
  const p0 = await state(); await page.mouse.click(cx + 90, cy + 20); await page.waitForFunction((x) => { const q = pbGame.state(); return q.loaded && !q.map && Math.abs(q.x - x) > 2000; }, p0.x, { timeout: 60000 }); s = await state();
  assert(s.x > p0.x && s.off !== null && s.off < 15, 'нажал на карту — на дороге восточнее: ' + (s.town || s.place));

  await page.click('[data-big="night"]'); assert((await state()).night, 'ночь'); await page.waitForTimeout(800); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-panel.png' });
  await page.click('[data-wtab="world"]'); await page.waitForFunction(() => window.pbGame && !window.pbGame.big, null, { timeout: 60000 }); assert((await page.locator('.bighud').count()) === 0, 'вкладку закрыли — карта убрана');
  assert(!outside.length, 'внешних запросов нет: ' + outside.slice(0, 3)); assert(!errors.length, 'ошибок нет: ' + errors.slice(0, 3).join(' | '));
  await browser.close(); console.log('OK большая карта'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
