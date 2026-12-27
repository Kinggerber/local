// Погода: поиск города и прогноз через сервер (кэш, округление), окно погоды и анимации в браузере.
const { HTTP, assert } = require('./helpers');
const FAKE = 'http://localhost:4995';

(async () => {
  let r = await fetch(HTTP + '/api/geo?q=' + encodeURIComponent('Таш'));
  const geo = await r.json();
  assert(r.ok && geo[0].name === 'Ташкент' && geo[0].lat === 41.3 && geo[0].lon === 69.2, 'поиск города, координаты округлены');
  r = await fetch(HTTP + '/api/weather?lat=41.26465&lon=69.21627');
  const w = await r.json();
  assert(r.ok && w.now.kind === 'rain' && w.now.temp === 9 && w.days.length === 3 && w.advice.effect === 'rain' && w.tomorrow, 'прогноз: сейчас дождь, 3 дня, совет на завтра');
  const before = (await (await fetch(FAKE + '/hits')).json())['/meteo/forecast'];
  await fetch(HTTP + '/api/weather?lat=41.31&lon=69.24'); // та же клетка ~10 км
  const after = (await (await fetch(FAKE + '/hits')).json())['/meteo/forecast'];
  assert(before === after, 'повторный запрос рядом берётся из кэша');
  assert((await fetch(HTTP + '/api/weather?lat=abc&lon=1')).status === 400 && (await fetch(HTTP + '/api/weather?lat=95&lon=1')).status === 400, 'неверные координаты отклонены');

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const sent = [];
  page.on('request', (q) => sent.push(q.url() + ' ' + (q.postData() || '')));
  await page.goto(HTTP + '/');
  await page.waitForSelector('#weatherBtn');
  assert((await page.textContent('#weatherBtn')).includes('Город'), 'без города кнопка предлагает выбрать город');
  await page.click('#weatherBtn');
  await page.fill('#geoQ', 'Ташкент');
  await page.click('#geoForm button');
  await page.click('[data-geo="0"]');
  await page.waitForSelector('.wx-now');
  const box = await page.textContent('.profile-modal .box');
  assert(/\+9°/.test(box) && /зонт/.test(box) && /Что надеть/.test(box) && /Завтра/.test(box), 'окно погоды: температура, что надеть, зонт, завтра');
  assert(/\+9°/.test(await page.textContent('#weatherBtn')), 'температура в шапке');
  assert(await page.$$eval('#weatherFx .drop', (x) => x.length) > 20, 'на экране идёт дождь');
  assert(await page.$eval('#cityScene', (e) => e.innerHTML.includes('<svg')), 'силуэт города внизу');
  await page.selectOption('#wxMode', 'off');
  assert(await page.$$eval('#weatherFx .drop', (x) => x.length) === 0, 'анимацию можно выключить');
  await page.uncheck('#citySky');
  assert(await page.$eval('#cityScene', (e) => e.innerHTML === ''), 'силуэт можно убрать');
  await page.click('[data-close]');
  await page.reload();
  await page.waitForFunction(() => /\+9°/.test(document.querySelector('#weatherBtn').textContent));
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('pb_city')).name) === 'Ташкент', 'город хранится в браузере');
  assert(!sent.some((x) => /Ташкент|%D0%A2%D0%B0%D1%88%D0%BA%D0%B5%D0%BD%D1%82/.test(x) && !x.includes('/api/geo')), 'город уходит на сервер только при поиске');
  assert(!sent.some((x) => /lat=41\.26/.test(x)), 'точные координаты не отправляются');
  // предпросмотр анимаций
  for (const [fx, sel] of [['snow', '.flake'], ['wind', '.gust'], ['sun', '.sun'], ['storm', '.flash'], ['fog', '.fogband']]) {
    await page.goto(HTTP + '/?weather=' + fx);
    await page.waitForSelector('#weatherFx ' + sel, { state: 'attached' });
  }
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/?weather=rain');
  await page.waitForTimeout(300);
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('WEATHER: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
