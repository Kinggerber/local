// GPS-пробежка в реальном времени: расчёт в браузере (дистанция, темп, отрезки, скачки GPS), «Мой бег» на платформе,
// персонаж в стране повторяет настоящие шаги. Координаты не уходят ни на сервер, ни в WebSocket.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const path = require('path');
const sfx = Date.now().toString(36);

(async () => {
  // модуль без браузера
  const { createGpsRun, metersBetween } = await import(path.resolve('public/gps-run.mjs'));
  let t = 0, cb = null; const geo = { watchPosition: (f) => { cb = f; return 1; }, clearWatch: () => {} }, steps = [];
  const r = createGpsRun({ geo, now: () => t, onStep: (d) => steps.push(d) });
  r.start(); const P = (lat, lon, acc = 5) => cb({ coords: { latitude: lat, longitude: lon, accuracy: acc } });
  for (let i = 0; i <= 300; i++) { t = i * 1000; P(41.3 + i * 0.00003, 69.24); }
  t += 1000; P(41.5, 69.24); t += 1000; P(41.31, 69.24, 100);
  const s = r.stats();
  assert(Math.abs(s.dist - 1000.8) < 2 && s.splits.length === 1 && s.splits[0].sec === 300, 'дистанция и отрезок по километру: ' + JSON.stringify(s.splits));
  assert(s.skipped === 2, 'скачок и слабый сигнал не считаются');
  assert(Math.abs(s.pace - 302) < 3 && Math.abs(steps[1].north - 3.34) < 0.01 && Math.abs(steps[1].east) < 0.01, 'темп и смещение персонажа (север)');
  assert(Math.abs(metersBetween({ lat: 41.3, lon: 69.24 }, { lat: 41.3, lon: 69.252 }) - 1003) < 5, 'расстояние по долготе');
  const fin = r.finish();
  assert(fin.distance_km === 1 && fin.duration_sec === 302 && /^\d{4}-\d\d-\d\d$/.test(fin.date), 'итог для журнала: только дистанция, время и дата');
  assert(/<trkpt lat="41\.3000000" lon="69\.2400000">/.test(r.gpx()), 'маршрут — GPX-файлом');

  const cookie = await login(`gps-${sfx}@test.local`);
  const H = { cookie, origin: ORIGIN, 'content-type': 'application/json' };
  await fetch(HTTP + '/api/me', { method: 'POST', headers: H, body: JSON.stringify({ handle: `gps${sfx}`.slice(0, 20) }) });
  await fetch(HTTP + '/api/me/interests/pref', { method: 'POST', headers: H, body: JSON.stringify({ topic: 'running', value: 'like' }) });

  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const LAT = 41.311, LON = 69.279;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['geolocation'], geolocation: { latitude: LAT, longitude: LON, accuracy: 5 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [], leaks = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (x) => { if (x.type() === 'error' || /Content.Security.Policy|Refused to/i.test(x.text())) errors.push(x.text()); });
  const leak = (s) => { if (s && /41\.31\d|69\.27\d/.test(s)) leaks.push(s.slice(0, 200)); }; // координаты не должны никуда уходить
  page.on('request', (q) => { leak(q.url()); leak(q.postData()); });
  page.on('websocket', (w) => w.on('framesent', (f) => leak(typeof f.payload === 'string' ? f.payload : '')));
  // шаги по улице: ~4,4 м каждые 0,45 с на северо-восток
  let k = 0;
  const walk = async (n) => { for (let i = 0; i < n; i++) { k++; await ctx.setGeolocation({ latitude: LAT + k * 0.00003, longitude: LON + k * 0.00002, accuracy: 5 }); await page.waitForTimeout(450); } };

  // платформа: «Мой бег»
  await page.goto(HTTP + '/');
  await page.waitForSelector('#interestNav [data-section="i:running"]');
  await page.click('#interestNav [data-section="i:running"]');
  await page.waitForSelector('#gpsRunBox [data-gps="start"]');
  assert(/никто/.test(await page.textContent('#gpsRunBox')), 'объяснение: где вы — не видит никто');
  await page.click('#gpsRunBox [data-gps="start"]');
  await walk(14);
  let txt = await page.textContent('#gpsRunBox');
  assert(/Идёт пробежка/.test(txt) && /0,0[5-9]|0,1\d/.test(txt), 'дистанция растёт вживую: ' + txt.replace(/\s+/g, ' ').slice(0, 120));
  await page.click('#gpsRunBox [data-gps="pause"]');
  await ctx.setGeolocation({ latitude: LAT + 0.01, longitude: LON, accuracy: 5 }); await page.waitForTimeout(500);
  const paused = await page.textContent('#gpsRunBox');
  assert(/Пауза/.test(paused), 'пауза');
  await ctx.setGeolocation({ latitude: LAT + k * 0.00003, longitude: LON + k * 0.00002, accuracy: 5 });
  await page.click('#gpsRunBox [data-gps="start"]');
  await walk(10);
  txt = await page.textContent('#gpsRunBox');
  const km = Number(/([\d,]+) км/.exec(txt)[1].replace(',', '.'));
  assert(km > 0.06 && km < 0.14, 'после паузы — без скачка на километр: ' + km);
  await page.click('#gpsRunBox [data-gps="finish"]');
  await page.waitForSelector('#gpsRunBox [data-gps="save"]');
  await page.click('#gpsRunBox [data-gps="save"]');
  await page.waitForSelector('#gpsMsg');
  assert(/коротко/.test(await page.textContent('#gpsMsg')), 'короткая пробежка в журнал не идёт (нужна 1 минута)');
  const dl = page.waitForEvent('download');
  await page.click('#gpsRunBox [data-gps="gpx"]');
  const d = await dl;
  assert(/^probezhka-\d{4}-\d\d-\d\d\.gpx$/.test(d.suggestedFilename()), 'маршрут скачивается файлом: ' + d.suggestedFilename());
  // журнал: подменим время, чтобы пробежка прошла проверку «от минуты» (часы браузера)
  await page.click('#gpsRunBox [data-gps="reset"]');
  await page.evaluate(() => { const real = Date.now; let shift = 0; Date.now = () => real() + shift; window.__gpsShift = (s) => { shift += s; }; });
  await page.click('#gpsRunBox [data-gps="start"]');
  for (let i = 0; i < 30; i++) { k++; await page.evaluate(() => window.__gpsShift(2500)); await ctx.setGeolocation({ latitude: LAT + k * 0.00003, longitude: LON + k * 0.00002, accuracy: 5 }); await page.waitForTimeout(250); }
  await page.click('#gpsRunBox [data-gps="finish"]');
  await page.click('#gpsRunBox [data-gps="save"]');
  await page.waitForFunction(() => /Сохранено/.test(document.querySelector('#gpsMsg')?.textContent || ''));
  const runs = await (await fetch(HTTP + '/api/me/running', { headers: { cookie } })).json();
  const g = runs.runs.find((x) => x.source === 'gps');
  assert(g && g.distance_km >= 0.1 && g.duration_sec >= 60 && g.note === 'Пробежка с GPS', 'в «Мой бег» — дистанция, время, дата: ' + JSON.stringify(g));
  await page.waitForSelector('#topicPage .track >> text=📡 GPS');
  await page.click('#gpsRunBox [data-gps="reset"]');

  // страна: персонаж бежит так же, как вы
  await page.goto(HTTP + '/#world');
  await page.click('[data-wtab="country"]');
  await page.waitForFunction(() => window.pbGame?.uz && window.pbGame.state().loaded, null, { timeout: 180000 });
  await page.evaluate(() => pbGame.visit('aydar')); /* открытое место: дома не мешают бежать */
  await page.waitForSelector('#uzGpsBox [data-gps="start"]');
  assert(/повторяет ваши шаги/.test(await page.textContent('#uzGpsBox')), 'в стране: персонаж повторяет шаги');
  const a = await page.evaluate(() => pbGame.state());
  await page.click('#uzGpsBox [data-gps="start"]');
  assert(await page.evaluate(() => pbGame.gpsState().on && !pbGame.state().inCar), 'режим GPS: персонаж пешком');
  await walk(12);
  await page.waitForFunction(() => pbGame.gpsState().pending < 0.5, null, { timeout: 30000 });
  const b = await page.evaluate(() => pbGame.state()), mv = await page.evaluate(() => pbGame.gpsState());
  const dx = b.x - a.x, dz = b.z - a.z;
  assert(mv.moved > 40 && mv.moved < 70 && dx > 15 && dz < -30, `персонаж пробежал на северо-восток ≈ как вы: ${mv.moved.toFixed(1)} м (${dx.toFixed(1)}, ${dz.toFixed(1)})`);
  assert(await page.isVisible('#worldView .uzgps'), 'на экране игры — дистанция и темп');
  if (process.env.SHOT_DIR) await (await page.$('#worldView')).screenshot({ path: path.join(process.env.SHOT_DIR, 'uz-gps-run.png') });
  await page.click('#uzGpsBox [data-gps="finish"]');
  assert(await page.evaluate(() => !pbGame.gpsState().on), 'финиш — персонаж снова управляется сам');
  assert(!leaks.length, 'координаты не уходят на сервер и в WebSocket: ' + leaks.slice(0, 2).join(' | '));
  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('GPSRUN: все проверки пройдены');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
