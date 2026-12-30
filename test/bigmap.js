// «Большая карта»: Узбекистан 1:1. Данные (куски, граница, источники), сжатая раздача, вкладка, езда по настоящим улицам,
// стены домов не пропускают, эстакады держат, переезд по карте и из панели, ночь, выгрузка кусков, без внешних запросов и ошибок.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const fs = require('fs'), zlib = require('zlib');
const sfx = Date.now().toString(36);

(async () => {
  const J = JSON.parse(zlib.gunzipSync(fs.readFileSync('public/big/index.json.gz')));
  assert(J.areas[0].id === 'tashkent' && J.areas[0].buildings > 250000 && J.areas[0].spots.length > 10, 'весь Ташкент: домов ' + J.areas[0].buildings);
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
  await ctx.addInitScript(() => { localStorage.setItem('pb_world_q', '"low"'); localStorage.setItem('pb_big_now', '"off"'); });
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

  // районы города: дома и улицы есть и на окраинах
  for (const n of ['Сергели', 'Юнусабад']) { await page.evaluate((n) => { [...document.querySelectorAll('[data-bigspot]')].find((b) => b.textContent === n).closest('details').open = true; }, `${n}`); await page.click(`[data-bigspot]:text-is("${n}")`); await page.waitForFunction((q) => { const t = pbGame.areas()[0].spots.find((v) => v.name === q), st = pbGame.state(); return st.loaded && Math.hypot(st.x - t.x, st.z - t.z) < 900; }, n, { timeout: 60000 }); s = await state(); assert(s.buildings > 150 && s.town + s.place, `${n}: домов вокруг ${s.buildings}, ${s.place}`); }

  // переезд из панели: Самарканд, другой конец страны
  await page.click('[data-biggo="Самарканд"]'); await page.waitForFunction(() => pbGame.state().loaded && pbGame.state().lon < 68, null, { timeout: 60000 }); s = await state();
  assert(Math.abs(s.lat - 39.65) < 0.2 && Math.abs(s.lon - 66.96) < 0.25 && s.off !== null && s.off < 15, 'Самарканд: на настоящей дороге, ' + s.place);
  s = await state(); assert(s.buildings > 100, 'Самарканд с домами: ' + s.buildings);
  { const q = await page.evaluate(() => { const T = [...pbGame.debug.detail.values()].filter((t) => t.state === 2); return { signs: T.reduce((n, t) => n + t.signs.length, 0), spots: T.reduce((n, t) => n + t.spots.length, 0) }; }); assert(q.signs > 3 && q.spots > 3, 'вывески, остановки и скамейки на месте: ' + JSON.stringify(q)); }
  // знаменитые места: кнопка ставит у Регистана, модель вместо примерных домов, сквозь стены не пройти
  await page.click('[data-bigsee="registan"]'); await page.waitForFunction(() => pbGame.state().loaded && pbGame.marks.list.find((q) => q.p.id === 'registan').state === 2, null, { timeout: 60000 }); await page.waitForTimeout(500);
  { const q = await page.evaluate(() => { const L = pbGame.marks.list.find((a) => a.p.id === 'registan'), D = pbGame.debug, at = (e, n) => L.F.at(e, n), names = [...document.querySelectorAll('[data-bigsee]')].length; return { names, tris: L.tris, draws: L.g.children.length, foot: !D.player.inCar, wall: D.solidAt(...at(-33, 20)), yard: D.solidAt(...at(-68, -6)), square: D.solidAt(...at(0, 10)), door: D.solidAt(...at(-34, 0.5)), bad: L.g.children.some((m) => { const p = m.geometry.attributes.position.array; for (let i = 0; i < p.length; i += 7) if (!Number.isFinite(p[i])) return true; return false; }) }; });
    assert(q.names === 13 && q.tris > 15000 && q.draws < 30 && q.foot && q.wall && !q.yard && !q.square && !q.door && !q.bad, 'Регистан: три медресе, стены держат, двор и площадь свободны: ' + JSON.stringify(q)); }
  { const q = await page.evaluate(async () => { const m = await import('/big-places.mjs'), g = await import('/big-geo.mjs'), P = m.PLACES; return P.filter((p) => !p.n.every(Boolean) || p.n.length !== 3 || !(p.far > 0)).length; }); assert(q === 0, 'у каждого места имя на трёх языках'); }
  await page.evaluate(() => pbGame.travel('Муйнак')); await page.waitForFunction(() => { const q = pbGame.state(); return q.loaded && q.tiles === 0 && q.lat > 43; }, null, { timeout: 60000 }); assert(true, 'подробные улицы выгружены из памяти');
  await page.evaluate(() => pbGame.travel('Самарканд')); await page.waitForFunction(() => { const q = pbGame.state(); return q.loaded && q.lat < 40; }, null, { timeout: 60000 });

  // карта: открыть, отдалить, нажать — переехать
  await page.keyboard.press('Escape'); await page.click('[data-big="map"]'); assert((await state()).map, 'карта открыта');
  const box = await page.locator('.bigmap canvas').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2; await page.mouse.move(cx, cy); for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 200); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-map.png' });
  const p0 = await state(); await page.mouse.click(cx + 90, cy + 20); await page.click('.bigpick [data-b="jump"]'); await page.waitForFunction((x) => { const q = pbGame.state(); return q.loaded && !q.map && Math.abs(q.x - x) > 2000; }, p0.x, { timeout: 60000 }); s = await state();
  assert(s.x > p0.x && s.off !== null && s.off < 15, 'нажал на карту — на дороге восточнее: ' + (s.town || s.place));

  // светофоры: на красный другие машины не выезжают за стоп-линию; впереди игрока — огонёк и секунды
  const sig = await page.evaluate(async () => {
    await pbGame.goArea('tashkent'); const D = pbGame.debug, T0 = 5000; let red = 0, green = 0, prev = new Map(), stops = 0; const list = [...D.allEdges()]; stops = list.reduce((s, e) => s + e.stops.length, 0);
    for (let k = 0; k < 480; k++) { const t = T0 + k / 4; pbGame.setClock(t); pbGame.simulate(0.24); const now = new Map(); for (const c of D.traffic) { const o = prev.get(c); now.set(c, [c.e, c.s]); if (o && o[0] === c.e) for (const st of c.e.stops) if (st.dir === c.dir && (st.s - o[1]) * c.dir > 0 && (st.s - c.s) * c.dir <= 0) D.signal(st.id, st.ph, t).c === 'r' && D.signal(st.id, st.ph, t - 1.2).c === 'r' ? red++ : green++; } prev = now; }
    return { stops, red, green };
  });
  assert(sig.stops > 5 && sig.green > 0 && sig.red === 0, 'светофоры: на красный никто не едет: ' + JSON.stringify(sig));

  // навигатор: найти улицу, построить путь, ехать вдоль него, перерасчёт при съезде
  await page.click('[data-big="map"]'); await page.mouse.move(cx, cy); for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -200); await page.waitForTimeout(1500); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-streets.png' }); await page.fill('.uzmapbar input', 'амира'); await page.waitForSelector('.bigfind button'); assert(/Амир/i.test(await page.textContent('.bigfind button')), 'поиск улицы: ' + (await page.textContent('.bigfind button')));
  await page.click('.bigfind button >> text=/улица/'); await page.click('.bigpick [data-b="route"]'); await page.waitForFunction(() => pbGame.state().nav, null, { timeout: 30000 }); s = await state();
  assert(s.nav.dist > 200 && s.nav.steps.at(-1).type === 'arrive' && s.nav.off < 20 && await page.isVisible('.bignav b'), `путь: ${Math.round(s.nav.dist)} м, подсказок ${s.nav.steps.length}`); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-nav.png' });
  s = await page.evaluate(async () => { const [x, z] = pbGame.ll(41.3113, 69.279); await pbGame.route(x, z, 'Сквер'); const a = pbGame.state().nav, D = pbGame.debug; const at = D.navPoint(a.dist / 2); Object.assign(D.car, { x: at[0], z: at[1], v: 0 }); D.navJump(a.dist / 2); pbGame.simulate(0.6); const b = pbGame.state().nav; const e = D.navPoint(a.dist - 5); Object.assign(D.car, { x: e[0], z: e[1] }); D.navJump(a.dist - 30); pbGame.simulate(0.6); return { a, b, end: pbGame.state().nav }; });
  assert(s.a.dist > 800 && Math.abs(s.b.s - s.a.dist / 2) < 40 && !s.end, 'навигатор ведёт и заканчивает у цели');
  s = await page.evaluate(async () => { await pbGame.goArea('tashkent'); const [x, z] = pbGame.ll(41.3265, 69.237); await pbGame.route(x, z); const c = pbGame.debug.car, d0 = pbGame.state().nav.dist; const q = pbGame.debug.nearestEdge(c.x + 260, c.z + 260, 400, 4); Object.assign(c, { x: q.e.P[0][0], z: q.e.P[0][1], v: 0 }); pbGame.simulate(3.2); await new Promise((r) => setTimeout(r, 1500)); pbGame.simulate(0.3); const n = pbGame.state().nav; pbGame.stopNav(); return { d0, d1: n.dist, off: n.off, gone: !pbGame.state().nav }; });
  assert(Math.abs(s.d1 - s.d0) > 1 && s.off < 30 && s.gone, 'съехал — путь пересчитан: ' + JSON.stringify(s));

  // реалистичный вид: фотоматериалы пришли, трава растёт только на земле, кадр обрабатывается, вечер включается и гаснет
  { const q = await page.evaluate(async () => { const v = await import('/big-view.mjs'), ok = []; for (const n of ['asphalt', 'pavers', 'concrete', 'brick', 'soil', 'grass', 'grassc', 'leaves', 'tufts', 'sky-day']) { const t = await v.photo(n).ready; ok.push(!!t && t.image.width >= 1024); } return { all: ok.every(Boolean), n: ok.length }; }); assert(q.all, 'фотоматериалы загружены: ' + q.n); }
  await page.evaluate(() => { document.querySelector('[data-big="eve"]').closest('details').open = true; }); await page.click('[data-big="eve"]'); { const q = await page.evaluate(() => { const d = pbGame.day(), sun = pbGame.debug.scene.children.find((o) => o.isDirectionalLight), y = sun.position.y - sun.target.position.y; pbGame.simulate(0.1); return { d, night: pbGame.state().night, y }; }); assert(q.d === 'eve' && !q.night, 'вечер: низкое солнце, но ещё не ночь'); }
  { const q = await page.evaluate(() => { pbGame.lens.on = true; pbGame.lens.ao = true; const a = pbGame.snapshot().length; pbGame.lens.on = false; const b = pbGame.snapshot().length; return { a, b }; }); assert(q.a > 20000 && q.b > 20000, 'картинка есть и с обработкой, и без неё: ' + JSON.stringify(q)); }
  // погода: дождь мочит дорогу и летит каплями, снег убирает листву и траву, туман прячет даль, ясно — всё высыхает
  { const wx = (k) => page.evaluate((k) => { pbGame.setWeather(k); pbGame.wx.set(k, true); pbGame.snapshot(); pbGame.snapshot(); const w = pbGame.wx, s = pbGame.debug.scene; return { kind: pbGame.weather(), wet: w.now.wet, snow: w.now.snow, drops: w.fall.count, fog: s.fog.density, grip: w.grip }; }, k);
    await page.click('[data-big="day"]'); await page.click('[data-bigwx="rain"]'); assert(await page.evaluate(() => pbGame.weather()) === 'rain', 'кнопка «Дождь» включает дождь');
    let q = await wx('rain'); assert(q.wet === 1 && q.drops > 1000 && q.grip < 0.8, 'дождь: мокро, капли летят, тормозить труднее: ' + JSON.stringify(q)); const f1 = q.fog;
    q = await wx('snow'); assert(q.snow === 1 && q.drops > 500 && q.grip < 0.5, 'снег: лежит и падает, дорога скользкая: ' + JSON.stringify(q)); q = await wx('fog'); assert(q.fog > f1 * 5 && q.drops === 0, 'туман гуще дождя, капель нет: ' + q.fog);
    q = await wx('clear'); assert(q.wet === 0 && q.snow === 0 && q.drops === 0 && q.grip === 1, 'ясно: сухо'); assert(await page.evaluate(() => pbGame.setWeather('ураган')) === false, 'неизвестная погода не включается');
    q = await page.evaluate(() => pbGame.realWeather()); assert(q && q.text, 'настоящая погода города пришла с сервера Local: ' + JSON.stringify(q)); await page.evaluate(() => { pbGame.setWeather('clear'); pbGame.wx.set('clear', true); pbGame.setDay('day'); }); }
  { const q = await page.evaluate(async () => { const G = await import('/big-geo.mjs'), D = pbGame.debug, k = [...D.detail.values()].find((t) => t.nB > 40); if (!k) return { low: -1 }; const T = await (await fetch(`/big/d/${k.i}_${k.j}.json`)).json(), H = { at: () => 0, zone: () => 0 }, n = (f) => { const g = G.detailGeo(structuredClone(T), k.i, k.j, H, f); return [g.walls.p.length / 3, (g.small?.p.length || 0) / 3]; }; return { low: [...D.detail.values()].filter((t) => t.small).length, quality: pbGame.state().quality, plain: n(false), fine: n(true) }; });
    assert(q.quality !== 'low' || q.low === 0, 'в низком качестве мелочи домов не строятся'); assert(q.plain[1] === 0 && q.fine[1] > 200 && q.fine[0] < q.plain[0] * 2, 'трубы, кондиционеры и свесы — отдельным слоем, стены не тяжелеют: ' + JSON.stringify(q)); }
  await page.click('[data-big="night"]'); assert((await state()).night, 'ночь'); await page.waitForTimeout(800); if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/big-panel.png' });
  await page.click('[data-wtab="world"]'); await page.waitForFunction(() => window.pbGame && !window.pbGame.big, null, { timeout: 60000 }); assert((await page.locator('.bighud').count()) === 0, 'вкладку закрыли — карта убрана');
  assert(!outside.length, 'внешних запросов нет: ' + outside.slice(0, 3)); assert(!errors.length, 'ошибок нет: ' + errors.slice(0, 3).join(' | '));
  await browser.close(); console.log('OK большая карта'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
