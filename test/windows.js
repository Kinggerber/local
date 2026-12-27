// Плавающие окна: раздел в окне, перетаскивание, размер, подпись, цвет и подсветка, док, восстановление после перезахода,
// видео из ленты в окне, ссылки (видео — плеер, сайты — закладка), точка состояния, без сети, лимит окон.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);

(async () => {
  const cookie = await login(`win-${sfx}@test.local`);
  const call = (url, body) => fetch(HTTP + url, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
  await call('/api/me', { handle: `win${sfx}`.slice(0, 20) });
  await call('/api/videos', { url: `https://youtu.be/${(sfx + 'Wwwwwwwwwww').slice(-11)}` });

  const r = await fetch(HTTP + '/');
  assert(/frame-ancestors 'self'/.test(r.headers.get('content-security-policy')) && r.headers.get('x-frame-options') === 'SAMEORIGIN', 'свои окна могут встраивать страницу, чужие сайты — нет');

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  await ctx.route(/youtube-nocookie|ytimg|vimeo|instagram|tiktok/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) errors.push('CSP: ' + m.text()); });
  await page.goto(HTTP + '/');
  await page.waitForSelector('#fwAdd');

  // ---- раздел в окне ----
  await page.click('#fwAdd');
  await page.click('[data-fwsec="news"]');
  const win = page.locator('.fw').first();
  await win.waitFor();
  const frame = page.frameLocator('.fw iframe').first();
  await frame.locator('#newsPage').waitFor({ state: 'visible' });
  const inner = page.frames().find((f) => /\?w=1/.test(f.url()));
  assert(await inner.evaluate(() => document.documentElement.classList.contains('embed') && getComputedStyle(document.querySelector('header.top')).display === 'none'), 'в окне раздел без шапки и меню');
  assert(await inner.evaluate(() => !document.querySelector('#fwDock')), 'внутри окна нет своих окон');
  await page.waitForFunction(() => document.querySelector('.fw').dataset.state === 'live', null, { timeout: 10000 });
  assert(await page.$eval('.fw .fw-dot', (d) => d.classList.contains('pulse') && /на связи/.test(d.title)), 'зелёная пульсирующая точка: раздел на связи');

  // ---- перетаскивание и размер ----
  const b0 = await win.boundingBox();
  const bar = await page.$('.fw .fw-titles');
  const bb = await bar.boundingBox();
  await page.mouse.move(bb.x + 20, bb.y + 8); await page.mouse.down(); await page.mouse.move(bb.x - 300, bb.y + 60, { steps: 6 }); await page.mouse.up();
  const b1 = await win.boundingBox();
  assert(Math.abs(b1.x - (b0.x - 320)) < 4 && Math.abs(b1.y - (b0.y + 52)) < 4, 'окно перетаскивается за заголовок');
  const rs = await (await page.$('.fw .fw-resize')).boundingBox();
  await page.mouse.move(rs.x + 9, rs.y + 9); await page.mouse.down(); await page.mouse.move(rs.x + 109, rs.y - 91, { steps: 6 }); await page.mouse.up();
  const b2 = await win.boundingBox();
  assert(Math.abs(b2.width - b1.width - 100) < 4 && Math.abs(b2.height - b1.height + 100) < 4, 'размер меняется за угол');

  // ---- подпись, цвет, подсветка ----
  await page.dblclick('.fw .fw-note');
  await page.keyboard.type('Читаю утром, до работы');
  await page.keyboard.press('Enter');
  assert((await page.textContent('.fw .fw-note')) === 'Читаю утром, до работы', 'подпись-заметка под названием');
  await page.click('.fw [aria-label="Цвет и подсветка"]');
  await page.click('.fw-menu [aria-label="Цвет green"]');
  assert(await page.$eval('.fw', (n) => n.style.getPropertyValue('--fwc') === '#12a150' && n.classList.contains('glow')), 'цвет рамки и подсветка по краям');
  await page.click('.fw-menu input[type=checkbox]');
  assert(!(await page.$eval('.fw', (n) => n.classList.contains('glow'))), 'подсветку можно выключить');
  await page.click('.fw [aria-label="Цвет и подсветка"]');

  // ---- свернуть в док и развернуть ----
  await page.click('.fw [aria-label="Свернуть"]');
  await page.waitForSelector('.fw-chip');
  assert(await page.$eval('.fw', (n) => n.hidden) && /Новости/.test(await page.textContent('.fw-chip')), 'свёрнуто в док с названием');
  await page.waitForFunction(() => document.querySelector('.fw').dataset.state === 'min');
  assert(/свёрнуто, работает/.test(await page.$eval('.fw-chip .fw-dot', (d) => d.title)), 'в доке видно, что окно работает');
  await page.click('.fw-chip');
  assert(!(await page.$eval('.fw', (n) => n.hidden)) && !(await page.$('.fw-chip')), 'развернулось');
  await page.click('.fw [aria-label="На весь экран"]');
  assert(await page.$eval('.fw', (n) => n.classList.contains('max')), 'на весь экран');
  await page.click('.fw [aria-label="На весь экран"]');

  // ---- заметка ----
  await page.click('#fwAdd');
  await page.click('.fw-pick button:has-text("Заметка")');
  await page.fill('.fw textarea', 'Купить кроссовки к марафону');

  // ---- видео из ленты в окне ----
  await page.click('[data-section="video"]');
  await page.waitForSelector('#vList [data-vwin]');
  await page.click('#vList [data-vwin]');
  await page.waitForSelector('.fw iframe[src^="https://www.youtube-nocookie.com/embed/"]');
  assert((await page.$$('.fw')).length === 3, 'видео открылось в своём окне');
  await page.click('#vList [data-vwin]');
  assert((await page.$$('.fw')).length === 3, 'то же видео — то же окно, без дублей');
  await page.click('[data-section="map"]'); // ушли из ленты — окно с плеером осталось
  assert(await page.$('.fw iframe[src*="youtube-nocookie"]'), 'плеер в окне живёт при переходе между разделами');

  // ---- ссылки ----
  await page.click('#fwAdd');
  await page.fill('.fw-pick input', 'https://www.instagram.com/someone/');
  await page.press('.fw-pick input', 'Enter');
  await page.waitForFunction(() => [...document.querySelectorAll('.fw')].some((n) => n.dataset.state === 'external'));
  const ext = await page.$$eval('.fw[data-state="external"] .fw-ext a', (a) => a.map((x) => [x.href, x.target, x.rel]));
  assert(ext[0][0] === 'https://www.instagram.com/someone/' && ext[0][1] === '_blank' && /noopener/.test(ext[0][2]), 'сайт, который запрещает встраивание, — закладка с кнопкой «в новой вкладке», серая точка');
  await page.click('#fwAdd');
  await page.fill('.fw-pick input', 'javascript:alert(1)');
  await page.press('.fw-pick input', 'Enter');
  assert((await page.$$('.fw')).length === 4, 'javascript:-ссылки не открываются');
  await page.fill('.fw-pick input', 'https://vimeo.com/76979871');
  await page.press('.fw-pick input', 'Enter');
  await page.waitForSelector('.fw iframe[src="https://player.vimeo.com/video/76979871"]');

  // ---- без сети ----
  await ctx.setOffline(true);
  await page.waitForFunction(() => [...document.querySelectorAll('.fw')].filter((n) => n.dataset.state === 'offline').length >= 3);
  assert(await page.$eval('.fw[data-state="offline"] .fw-dot', (d) => /нет сети/.test(d.title)), 'без сети — красная точка');
  await ctx.setOffline(false);

  // ---- лимит ----
  await page.click('#fwAdd');
  await page.click('[data-fwsec="map"]');
  await page.click('#fwAdd');
  await page.click('[data-fwsec="career"]');
  assert((await page.$$('.fw')).length === 6, 'шесть окон');
  await page.click('#fwAdd');
  await page.click('[data-fwsec="media"]');
  assert((await page.$$('.fw')).length === 6, 'больше шести окон не открыть');

  // ---- восстановление после перезахода ----
  await page.$$eval('.fw', (ns) => ns.length);
  const before = await page.evaluate(() => FloatWin.list());
  await page.reload();
  await page.waitForSelector('.fw');
  const after = await page.evaluate(() => FloatWin.list());
  assert(after.length === 6 && after[0].note === 'Читаю утром, до работы' && after[0].color === 'green', 'окна, подписи и цвета восстановлены');
  const box = await page.locator('.fw').first().boundingBox();
  assert(Math.abs(box.x - b2.x) < 4 && Math.abs(box.width - b2.width) < 4, 'положение и размер восстановлены');
  assert((await page.$eval('.fw textarea', (t) => t.value)) === 'Купить кроссовки к марафону', 'текст заметки сохранён');
  assert(await page.$('.fw iframe[src*="youtube-nocookie"]') && !(await page.$('.fw iframe[src*="autoplay=1"]')), 'после перезахода видео не играет само');
  assert(before.length === after.length, 'все окна на месте');

  // ---- закрыть ----
  await page.locator('.fw').last().locator('[aria-label="Закрыть"]').click();
  assert((await page.evaluate(() => FloatWin.list())).length === 5 && JSON.parse(await page.evaluate(() => localStorage.getItem('pb_windows'))).length === 5, 'закрытое окно не возвращается');

  // ---- телефон ----
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await phone.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const pp = await phone.newPage();
  await pp.goto(HTTP + '/');
  await pp.click('#fwAdd');
  await pp.click('[data-fwsec="news"]');
  const pb = await pp.locator('.fw').boundingBox();
  assert(pb.x >= 0 && pb.x + pb.width <= 390 + 1, 'на телефоне окно помещается в ширину экрана');
  await phone.close();

  assert(!errors.length, 'без ошибок и нарушений CSP: ' + errors.join('\n'));
  await browser.close();
  console.log('WINDOWS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
