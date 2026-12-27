// Сервисы в окнах: каталог (встраивание только с разрешённых адресов), CSP и разрешения камеры для видеовстречи,
// на компьютере — окно внутри Local или своё окно справа с пультом, на телефоне — объяснение и вкладка.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const Services = require('../public/services.js');
const sfx = Date.now().toString(36);

(async () => {
  // ---- каталог ----
  const S = Services.SERVICES, by = Services.byId;
  assert(S.length >= 40 && Object.keys(Services.CATS).length === 11 && S.every((s) => s.url && Services.CATS[s.cat] && ['embed', 'window', 'app', 'local'].includes(s.mode)), `каталог: ${S.length} сервисов в 11 категориях, у всех есть адрес`);
  for (const id of ['whatsapp', 'telegram', 'instagram', 'tiktok', 'youtube', 'threads', 'linkedin', 'chatgpt', 'claude', 'zoom', 'discord', 'reddit', 'github', 'steam', 'spotify', 'shazam', 'napster', 'uzum', 'ebay', 'alibaba', 'aliexpress', 'amazon', 'viber', 'imo', 'gmeet']) assert(by[id], 'есть ' + id);
  assert(['whatsapp', 'instagram', 'chatgpt', 'claude', 'uzum', 'github'].every((id) => by[id].mode === 'window') && by.viber.mode === 'app', 'соцсети, мессенджеры, ИИ и магазины — своим окном; Viber — приложение');
  const ctx = { coords: { lat: 41.31, lon: 69.28 }, room: 'Local-test' };
  const embeds = S.filter((s) => s.mode === 'embed').map((s) => [s.id, s.embed(s.id === 'tgpost' ? 'https://t.me/durov/1' : s.id === 'soundcloud' ? 'https://soundcloud.com/a/b' : '', ctx)]);
  assert(embeds.every(([, u]) => Services.embedOk(u)), 'все встраиваемые адреса — из списка разрешённых: ' + embeds.filter(([, u]) => !Services.embedOk(u)).map((x) => x.join(' ')).join(', '));
  assert(by.spotify.embed('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC', ctx) === 'https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC', 'ссылка Spotify → плеер');
  assert(by.tgpost.embed('https://evil.example/t.me/x/1', ctx) === null && by.soundcloud.embed('javascript:alert(1)', ctx) === null, 'чужие ссылки во встраивание не проходят');
  assert(!Services.embedOk('https://web.whatsapp.com/') && !Services.embedOk('javascript:alert(1)'), 'встраивать можно только разрешённое');
  assert(by.osm.embed('', ctx).includes('marker=41.31,69.28') && by.gmaps.embed('кафе', ctx).includes('q=%D0%BA%D0%B0%D1%84%D0%B5'), 'карты — по вашему городу и запросу');

  // ---- заголовки ----
  const r = await fetch(HTTP + '/');
  const csp = r.headers.get('content-security-policy'), pp = r.headers.get('permissions-policy');
  assert(Services.EMBED_HOSTS.every((h) => csp.includes(h)) && !/frame-src[^;]*whatsapp/.test(csp), 'CSP: встраиваемые сервисы разрешены, остальные — нет');
  assert(/camera=\(self "https:\/\/meet\.jit\.si"\)/.test(pp) && /microphone=\(self "https:\/\/meet\.jit\.si"\)/.test(pp), 'камера и микрофон — только Local и видеовстрече');

  const cookie = await login(`svc-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `svc${sfx}`.slice(0, 20) }) });
  const { chromium, devices } = require('playwright');
  const browser = await chromium.launch();

  // ---- компьютер ----
  const ctxD = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctxD.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  await ctxD.route(/^https:\/\/(?!localhost)/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>сервис</title><h1>Сервис</h1>' })); // без выхода в интернет
  const page = await ctxD.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  await page.goto(HTTP + '/#services');
  await page.waitForSelector('#servicesPage .svc');
  assert(/окном прямо здесь/.test(await page.textContent('#servicesPage')) && (await page.$$('#servicesPage .svc')).length === S.length, 'раздел «Сервисы»: все плитки и объяснение для компьютера');
  await page.fill('#svcSearch', 'муз');
  assert((await page.$$('#servicesPage .svc')).length >= 5 && !(await page.$('[data-svc="whatsapp"]')), 'поиск по названию и категории');
  await page.fill('#svcSearch', '');
  // встраиваемый: Spotify по своей ссылке — окно внутри Local
  await page.click('[data-svc="spotify"]');
  await page.fill('#svcQ', 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy');
  await page.click('#svcForm button:not([type])');
  await page.waitForSelector('.fw iframe[src*="open.spotify.com/embed/album/4aawyAB9vmqN3uQ7FjRGTy"]');
  const fr = await page.$eval('.fw iframe[src*="spotify"]', (f) => ({ sandbox: f.getAttribute('sandbox'), allow: f.allow }));
  assert(/allow-scripts/.test(fr.sandbox) && !/allow-top-navigation/.test(fr.sandbox) && !/camera/.test(fr.allow), 'Spotify — в окне Local, в «песочнице», без камеры');
  await page.click('[data-svc="jitsi"]');
  await page.waitForSelector('.fw iframe[src*="meet.jit.si"]');
  assert(/camera; microphone/.test(await page.$eval('.fw iframe[src*="meet.jit.si"]', (f) => f.allow)), 'видеовстрече — камера и микрофон');
  // не встраиваемый: WhatsApp — своё окно справа и пульт в Local
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('[data-svc="whatsapp"]')]);
  await popup.waitForURL(/web\.whatsapp\.com/);
  assert(await popup.evaluate(() => window.opener === null), 'у окна сервиса нет связи с Local (opener = null)');
  await page.waitForSelector('.fw .fw-side');
  await page.waitForFunction(() => FloatWin.list().some((w) => w.type === 'side' && w.src === 'whatsapp' && w.state === 'live'), null, { timeout: 5000 });
  assert(/Открыт в своём окне справа/.test(await page.textContent('.fw .fw-side')), 'пульт: сервис открыт рядом');
  assert(!/moveTo|Закрыть окно/.test(await page.textContent('.fw .fw-side')), 'чужое окно Local не двигает и не закрывает — это может только человек');
  await page.click('.fw .fw-side button:has-text("Показать")');
  await popup.close(); // человек закрыл окно сервиса
  await page.waitForFunction(() => FloatWin.list().some((w) => w.type === 'side' && w.state === 'external'), null, { timeout: 5000 });
  assert(/Открыть рядом/.test(await page.textContent('.fw .fw-side')), 'Local заметил, что окно закрыто, и предлагает открыть снова');
  const [again] = await Promise.all([page.waitForEvent('popup'), page.click('.fw .fw-side button:has-text("Открыть рядом")')]);
  await again.waitForURL(/web\.whatsapp\.com/);
  await again.close();
  await page.reload();
  await page.waitForSelector('.fw .fw-side');
  assert(/Открыть рядом/.test(await page.textContent('.fw .fw-side')) && (await page.$$('.fw iframe[src*="spotify"]')).length === 1, 'после перезагрузки окна на месте, пульт предлагает открыть снова');
  assert(await page.evaluate(() => FloatWin.list().find((w) => w.type === 'svc' && /jit\.si/.test(w.src))?.src && document.querySelector('.fw iframe[src*="meet.jit.si"]').allow.includes('camera')), 'видеовстреча после перезагрузки — с камерой');
  assert(!bad.length, 'без ошибок: ' + bad.join('; '));
  await ctxD.close();

  // ---- телефон ----
  const ctxM = await browser.newContext({ ...devices['iPhone 13'] });
  await ctxM.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  await ctxM.route(/^https:\/\/(?!localhost)/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Сервис</h1>' }));
  const m = await ctxM.newPage();
  await m.goto(HTTP + '/#services');
  await m.waitForSelector('#servicesPage .svc');
  const txt = await m.textContent('#servicesPage');
  assert(/На телефоне — во вкладках/.test(txt) && /Откройте Local на компьютере/.test(txt) && /запрещают показывать себя внутри других сайтов/.test(txt), 'на телефоне — объяснение, почему окон нет, и приглашение на компьютер');
  const [tab] = await Promise.all([m.waitForEvent('popup'), m.click('[data-svc="instagram"]')]);
  await tab.waitForURL(/instagram\.com/);
  assert(!(await m.$('.fw')), 'на телефоне сервис открывается во вкладке, без плавающих окон');
  await browser.close();
  console.log('SERVICES: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
