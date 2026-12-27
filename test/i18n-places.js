// «Формула UZ» и базар «Мена» — на языке Local: тот же выбор (pb_lang), тот же словарь, без внешних запросов.
// По-русски обе страницы не меняются; подписи на схеме (SVG) и описания трасс переводятся; имена людей не трогаем.
const { HTTP, login, assert } = require('./helpers');

(async () => {
  const cookie = await login(`lp-${Date.now()}@test.local`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const bad = [], outside = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(HTTP) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  const body = () => page.evaluate(() => document.body.innerText);

  // по-русски — как было
  await page.goto(HTTP + '/formula/');
  await page.waitForSelector('#bGar');
  assert((await page.textContent('#bRace3')).includes('Гонка · 3 круга'), 'Формула по-русски по умолчанию');

  // английский: меню, гараж, чемпионат, схема перекрытий
  await page.evaluate(() => localStorage.setItem('pb_lang', 'en'));
  await page.goto(HTTP + '/formula/');
  await page.waitForFunction(() => document.querySelector('#bRace3')?.textContent.includes('Race · 3 laps'), null, { timeout: 30000 });
  await page.waitForFunction(() => document.body.innerText.includes('Garage · setup'), null, { timeout: 180000 }); /* сначала строится город */
  if (process.env.SHOT_DIR) await page.screenshot({ path: require('path').join(process.env.SHOT_DIR, 'formula-en.png') });
  let t = await body();
  assert(['Garage · setup', 'Free drive', 'Qualifying', 'Road closure plan', 'Formula UZ · championship', 'lap length'].every((x) => t.includes(x)), 'меню Формулы — по-английски');
  assert(t.includes('Existing streets only') && t.includes('Controls: ← → steer'), 'описание трассы и управление — по-английски');
  await page.click('#bGar');
  await page.waitForFunction(() => document.body.innerText.includes('Tyre pressure'), null, { timeout: 15000 });
  t = await body();
  assert(['Wings', 'Brake balance', 'Starting fuel', 'Engine mode'].every((x) => t.includes(x)), 'гараж — по-английски');
  await page.click('#garGo');
  await page.click('#bChamp');
  await page.waitForFunction(() => !document.querySelector('#chp').hidden && document.querySelector('#chp').textContent.includes('Constructors\' cup'), null, { timeout: 15000 });
  t = await page.textContent('#chp');
  assert(t.includes('Drivers: ') && t.includes('Aziz Rakhimov') && t.includes('Calendar'), 'чемпионат: пилоты и календарь');
  await page.click('#chpClose');
  await page.click('#bPlan');
  await page.waitForFunction(() => document.body.innerText.includes('Detour routes'), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const svg = await page.evaluate(() => [...document.querySelectorAll('svg text')].map((x) => x.textContent).join(' | '));
  assert(/Pit entry|P1|Mahatma Gandhi Street/.test(svg) && !/Въезд в пит|Улица Махатмы Ганди/.test(svg), 'подписи на схеме перекрытий (SVG) — по-английски');
  assert(await page.evaluate(() => I18N.t('Круг 1,60 км по парку «Центральный парк им. Алишера Навои» (Самарканд). Ориентиры на круге: Кукольный театр и Алишер Навои.')) === 'A 1,60 km lap of Alisher Navoi Central Park (Samarkand). Landmarks on the lap: Puppet theatre and Alisher Navoi.', 'описание парковой трассы — по шаблону');

  // биржа Rocket («Мена») по-узбекски: язык — тот же выбор Local, перевод — словарь самой биржи
  await page.evaluate(() => { localStorage.setItem('pb_lang', 'uz'); localStorage.setItem('mena', JSON.stringify({ iq: 'skip', view: 'term' })); });
  await page.goto(HTTP + '/tools/mena/');
  await page.waitForFunction(() => document.body.innerText.includes('Sotib olish'), null, { timeout: 30000 });
  if (process.env.SHOT_DIR) await page.screenshot({ path: require('path').join(process.env.SHOT_DIR, 'mena-uz.png') });
  t = await body();
  assert(['Buyurtmalar kitobi', 'Bitimlar lentasi', 'Hamyon', 'Sotish', 'Vitrina', 'Terminal'].every((x) => t.includes(x)), 'Rocket — по-узбекски');
  assert(!/Стакан|Купить|Кошелёк|Витрина/.test(t), 'в Rocket не осталось русских кнопок');
  assert((await page.inputValue('#lang')) === 'uz', 'язык биржи — тот же, что в Local');
  assert((await page.textContent('#bLocal')).includes("Local'ga"), 'ссылка обратно в Local');
  await page.selectOption('#lang', 'en');
  assert((await page.evaluate(() => localStorage.getItem('pb_lang'))) === 'en', 'язык, выбранный на бирже, становится языком Local');
  await page.waitForFunction(() => document.body.innerText.includes('Order book'), null, { timeout: 10000 });

  // в Local обратно на русский — и Формула снова по-русски
  await page.evaluate(() => localStorage.removeItem('pb_lang'));
  await page.goto(HTTP + '/formula/');
  await page.waitForSelector('#bGar');
  assert((await page.textContent('#bGar')).includes('Гараж'), 'русский вернулся');

  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join('; '));
  assert(!outside.length, 'никаких внешних запросов: ' + outside.slice(0, 3).join(', '));
  await browser.close();
  console.log('I18N-PLACES: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
