// Удобство: новое имя Local, стрелки между разделами, шапка прячется при прокрутке, время публикации с точной датой,
// подсказки по времени и разделу (с «почему», не чаще раза в раздел, отключаются).
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const sfx = Date.now().toString(36);

(async () => {
  const html = await (await fetch(HTTP + '/')).text();
  assert(/<title>Local<\/title>/.test(html) && !/Prompt Battle/.test(html), 'платформа называется Local');
  const man = await (await fetch(HTTP + '/manifest.webmanifest')).json();
  assert(man.name === 'Local' && man.short_name === 'Local', 'приложение тоже Local');

  const cookie = await login(`cf-${sfx}@test.local`);
  await fetch(HTTP + '/api/me', { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `cf${sfx}`.slice(0, 20) }) });
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  await page.goto(HTTP + '/#news');
  await page.waitForSelector('#newsPage .nmeta time.ago', { timeout: 20000 }).catch(() => {});
  assert((await page.textContent('h1.brand')).includes('Local'), 'в шапке — Local');

  // стрелки: соседние разделы по кругу, Alt+Shift+стрелки
  const cur = () => page.evaluate(() => document.querySelector('#sectionsNav .on')?.dataset.section);
  assert(await cur() === 'news', 'открыты новости');
  await page.click('#navNext');
  assert(await cur() === 'map', '› — следующий раздел');
  await page.click('#navPrev'); await page.click('#navPrev');
  assert(await cur() === 'close', '‹‹ — на два раздела назад');
  await page.keyboard.press('Alt+Shift+ArrowRight');
  assert(await cur() === 'news', 'Alt+Shift+→');
  await page.hover('#navNext');
  assert(/Дальше: .*Карта/.test(await page.getAttribute('#navNext', 'title')), 'у стрелки подсказка, куда она ведёт');
  await page.evaluate(() => showSection('arena'));
  await page.click('#navPrev');
  assert(await cur() !== 'arena' && (await cur()) !== undefined, 'с первого раздела ‹ ведёт на последний');

  // шапка: уезжает при прокрутке вниз, возвращается при прокрутке вверх; закреплённая — не уезжает
  await page.evaluate(() => showSection('news'));
  await page.evaluate(() => { document.body.style.minHeight = '4000px'; scrollTo(0, 0); });
  await page.mouse.move(600, 500);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(60); }
  await page.waitForTimeout(400);
  assert(await page.evaluate(() => document.body.classList.contains('chrome-up') && document.querySelector('header.top').getBoundingClientRect().bottom <= 1), 'при прокрутке вниз шапка уезжает');
  await page.mouse.wheel(0, -200); await page.waitForTimeout(400);
  assert(await page.evaluate(() => !document.body.classList.contains('chrome-up')), 'при прокрутке вверх — возвращается');
  await page.click('#navPin');
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(60); }
  await page.waitForTimeout(400);
  assert(await page.evaluate(() => !document.body.classList.contains('chrome-up') && JSON.parse(localStorage.getItem('pb_nav_pin')) === true), '📌 — шапка закреплена и запомнена');
  await page.click('#navPin');
  await page.evaluate(() => scrollTo(0, 0));

  // время: относительное, при наведении — точная дата; обновляется само
  const t = await page.evaluate(() => {
    const d = document.createElement('div'); d.innerHTML = when(new Date(Date.now() - 5 * 60000).toISOString()); document.body.append(d);
    const el = d.querySelector('time.ago'); return { text: el.textContent, title: el.title, dt: el.getAttribute('datetime') };
  });
  assert(t.text === '5 мин назад' && /^Опубликовано: \d+ \S+ \d{4}/.test(t.title) && !Number.isNaN(Date.parse(t.dt)), 'время: «5 мин назад» и точная дата при наведении: ' + JSON.stringify(t));
  const src = await page.evaluate(() => srcTag('🛰', 'Open-Meteo', new Date().toISOString(), 'https://open-meteo.com'));
  assert(/Open-Meteo<\/a>/.test(src) && /time class="ago"/.test(src) && /noopener/.test(src), 'значок источника: ссылка и время');
  const news = await page.$$eval('#newsPage .nmeta time.ago', (x) => x.length).catch(() => 0);
  assert(news > 0, `у новостей — время публикации с точной датой (${news})`);

  // подсказки: по разделу, с «почему», не чаще раза в день на раздел, отключаются
  await page.evaluate(() => { localStorage.setItem('pb_tips_force', 'true'); localStorage.removeItem('pb_tips'); });
  await page.evaluate(() => showSection('video'));
  await page.waitForSelector('.tipcard', { timeout: 5000 });
  const tip = await page.textContent('.tipcard');
  assert(/Стоит ли смотреть/.test(tip) && /Почему: /.test(tip), 'подсказка раздела «Видео» с объяснением, почему она показана');
  await page.click('.tipcard [data-tipx]');
  await page.evaluate(() => { showSection('news'); showSection('video'); });
  await page.waitForTimeout(2200);
  assert(!(await page.$('.tipcard')) || !/Стоит ли смотреть/.test(await page.textContent('.tipcard')), 'та же подсказка второй раз за день не показывается');
  await page.evaluate(() => document.querySelector('.tipcard')?.remove());
  await page.evaluate(() => showSection('map'));
  await page.waitForSelector('.tipcard');
  await page.click('.tipcard [data-tipoff]');
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('pb_tips')).off === true), '«Больше не показывать» запомнено');
  await page.evaluate(() => showSection('team'));
  await page.waitForTimeout(2200);
  assert(!(await page.$('.tipcard')), 'выключенные подсказки не появляются');
  await page.click('#settingsBtn');
  await page.check('#setTips');
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('pb_tips')).off === false), 'в «Оформлении» подсказки включаются снова');
  assert(!bad.length, 'без ошибок на странице:\n' + bad.join('\n'));
  await browser.close();
  console.log('COMFORT: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
