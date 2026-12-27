// Карта на сервере и в браузере: места по интересам, маршрут с рекомендациями, частые места только на устройстве.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const FAKE = 'http://localhost:4995';
const sfx = Date.now().toString(36);
async function call(cookie, url, body, origin = ORIGIN) {
  const r = await fetch(HTTP + url, { method: body ? 'POST' : 'GET', headers: { ...(cookie ? { cookie } : {}), origin, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const P = { lat: 41.3, lon: 69.24 };

(async () => {
  let r = await call(null, '/api/map/config');
  assert(r.ok && r.data.tiles.length === 4 && r.data.tiles[0].url.includes('4995') && r.data.poi.running.icon, 'стили карты и значки тем');
  r = await call(null, '/api/map/places', { ...P });
  assert(r.ok && r.data.topics.join() === 'food,travel,running' && r.data.places.some((p) => p.name === 'Парк Навруз'), 'гостю — общие темы');
  assert(!r.data.places.some((p) => p.name === 'Лавочка'), 'лишние объекты отфильтрованы');

  const a = await login(`map-${sfx}@test.local`);
  for (const t of ['cars', 'cinema']) await call(a, '/api/me/interests/pref', { topic: t, value: 'like' });
  r = await call(a, '/api/map/places', { ...P, radius: 1000 });
  assert(r.ok && r.data.topics.sort().join() === 'cars,cinema' && r.data.places.map((p) => p.name).sort().join() === 'АЗС №1,Кинотеатр «Звезда»', 'места по моим интересам');
  assert(r.data.places.every((p) => p.distance > 0 && p.distance < 1500), 'расстояние до мест');
  assert((await call(a, '/api/map/places', { lat: 100, lon: 0 })).status === 400, 'неверные координаты');
  assert((await call(a, '/api/map/places', { ...P }, 'https://evil.example')).status === 403, 'чужой сайт не может спрашивать карту');

  r = await call(a, '/api/map/route', { from: P, to: { lat: 41.315, lon: 69.25 }, profile: 'car', topics: ['cars'] });
  assert(r.ok && r.data.distance === 1800 && r.data.duration === 240 && r.data.line.length === 3 && !r.data.straight, 'маршрут на машине');
  assert(r.data.along.length && r.data.along[0].name === 'АЗС №1' && r.data.along[0].along >= 0, 'по пути: заправка');
  const last = await (await fetch(FAKE + '/last')).json();
  assert(last.route === 'routed-car' && /around:250,41\.3,69\.24,/.test(last.overpass), 'места ищутся вдоль линии маршрута');
  assert((await call(a, '/api/map/route', { from: P, to: { lat: 45, lon: 75 } })).status === 400, 'слишком длинный маршрут отклонён');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ geolocation: { latitude: 41.3001, longitude: 69.2401 }, permissions: ['geolocation'] });
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [], sent = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (q) => { if (q.url().startsWith(HTTP)) sent.push(q.url() + ' ' + (q.postData() || '')); });
  page.on('dialog', (d) => d.accept());
  await page.goto(HTTP + '/#map');
  await page.waitForSelector('#map .leaflet-tile-loaded');
  assert(/OpenStreetMap/.test(await page.textContent('.leaflet-control-attribution')), 'карта загрузилась, указано авторство OpenStreetMap');
  await page.click('#mapNear');
  await page.waitForSelector('#mapPanel .poi');
  assert(/Кинотеатр/.test(await page.textContent('#mapPanel')), 'рядом по интересам: список мест');
  await page.waitForSelector('.pin');
  await page.waitForSelector('.me-pin');
  // маршрут: клик по карте
  await page.click('#mapRouteBtn');
  await page.waitForFunction(() => /куда/.test(document.querySelector('#mapHint').textContent));
  const box = await (await page.$('#map')).boundingBox();
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.4);
  await page.waitForSelector('#mapPanel [data-along]');
  assert(/По пути/.test(await page.textContent('#mapPanel')) && !!(await page.$('.route-line')), 'маршрут нарисован, по пути — рекомендации');
  // частые места: включить запоминание, отметки только в браузере
  await page.click('[data-mtab="cfg"]');
  await page.check('#mapTrack');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('pb_geo_samples')) || []).length >= 1);
  await page.evaluate(() => { // как будто неделю ночевали дома
    const s = [], base = Date.now() - 6 * 86400000;
    for (let d = 0; d < 5; d++) for (const h of [1, 3, 23]) s.push({ lat: 41.3001, lon: 69.2401, t: new Date(base + d * 86400000).setHours(h, 0, 0, 0) });
    localStorage.setItem('pb_geo_samples', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('#map .leaflet-tile-loaded');
  await page.click('[data-mtab="mine"]');
  assert(/Похоже на дом/.test(await page.textContent('#mapPanel')), 'частое место угадано');
  assert(!sent.some((x) => x.includes('/api/') && !x.includes('/api/map/') && /41\.300|69\.240/.test(x)), 'координаты уходят только в запросы карты');
  assert(!sent.some((x) => /pb_geo_samples|"t":\d{13}/.test(x)), 'история мест на сервер не отправляется');
  await page.click('[data-mtab="cfg"]');
  await page.click('#mapForget');
  assert(await page.evaluate(() => !JSON.parse(localStorage.getItem('pb_geo_samples'))), '«Забыть все мои места» стирает отметки');
  // ссылка из раздела интереса открывает карту с темой
  await page.goto(HTTP + '/#i:cars');
  await page.waitForSelector('[data-map-topic="cars"]');
  await page.click('[data-map-topic="cars"]');
  await page.waitForFunction(() => /АЗС/.test(document.querySelector('#mapPanel').textContent));
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('MAP: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
