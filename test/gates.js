// Единый мир: ворота в «Стране» ведут на свой участок, в живой квартал, на базар «Мена» и в гараж «Формулы UZ»;
// из участка и квартала — обратно в страну к тем же воротам; домашний город можно сменить.
const { HTTP, login, assert } = require('./helpers');

(async () => {
  const cookie = await login(`gates-${Date.now()}@test.local`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const bad = [], tabs = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  ctx.on('page', (p) => tabs.push(p));
  const countryReady = () => page.waitForFunction(() => window.pbGame?.uz && pbGame.state().loaded, null, { timeout: 180000 });
  await page.goto(HTTP + '/#world');
  await page.waitForSelector('[data-wtab="country"]');
  await page.click('[data-wtab="country"]');
  await countryReady();

  const gates = await page.evaluate(() => pbGame.gates());
  const mine = gates.filter((q) => q.home);
  assert(mine.length === 4 && ['plot', 'city', 'bazaar', 'formula'].every((k) => mine.some((q) => q.kind === k)) && mine[0].city === 'Ташкент', 'в домашнем городе — четверо ворот: ' + mine.map((q) => q.kind).join(', '));
  assert(gates.filter((q) => q.kind === 'bazaar').length >= 10 && gates.filter((q) => q.kind === 'plot').length === 1, 'базар — во многих городах, участок — только дома');
  assert(new Set(gates.map((q) => q.x + ':' + q.z)).size === gates.length, 'ворота не стоят друг на друге');
  await page.waitForSelector('[data-uzgate]');
  assert((await page.$$('[data-uzgate]')).length === 4, 'в панели — «Ворота единого мира»');

  // далеко от ворот — подсказки нет; у ворот — есть
  assert(await page.$eval('.uzgate', (b) => b.hidden), 'вдали от ворот кнопки нет');
  const plot = mine.find((q) => q.kind === 'plot');
  await page.click(`[data-uzgate="${plot.id}"]`);
  await page.waitForFunction(() => !document.querySelector('.uzgate').hidden, null, { timeout: 5000 });
  assert((await page.textContent('.uzgate')).includes('Мой участок'), 'у ворот — «E — Мой участок»');
  if (process.env.SHOT_DIR) await (await page.$('#worldView')).screenshot({ path: require('path').join(process.env.SHOT_DIR, 'gate.png') });

  // E — на участок; панель зовёт обратно
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.pbGame && !pbGame.uz, null, { timeout: 60000 });
  assert(await page.evaluate(() => worldTab === 'world' && !worldOwner), 'ворота привели на свой участок');
  await page.waitForSelector('[data-uzback]');
  // обратно — к тем же воротам
  await page.click('[data-uzback]');
  await countryReady();
  let st = await page.evaluate(() => pbGame.state());
  assert(Math.hypot(st.x - plot.x, st.z - plot.z) < 8 && !st.inCar && st.place.city === 'Ташкент', `вернулись к воротам участка: ${Math.round(st.x)},${Math.round(st.z)} vs ${plot.x},${plot.z}`);

  // живой квартал — тоже из ворот, и тоже обратно
  const city = mine.find((q) => q.kind === 'city');
  await page.evaluate((id) => pbGame.goGate(id), city.id);
  await page.click('.uzgate');
  await page.waitForFunction(() => window.pbGame && pbGame.city, null, { timeout: 90000 });
  assert(await page.evaluate(() => worldTab === 'city' && localStorage.getItem('pb_city_country') === '"uz"'), 'ворота привели в живой квартал Узбекистана');
  await page.waitForSelector('[data-uzback]');
  await page.click('[data-uzback]');
  await countryReady();
  st = await page.evaluate(() => pbGame.state());
  assert(Math.hypot(st.x - city.x, st.z - city.z) < 8, 'из квартала — обратно к его воротам');

  // базар «Мена» — внутри мира: биржа поверх кадра, страна на паузе, «На улицу» — обратно к воротам
  const bz = mine.find((q) => q.kind === 'bazaar');
  await page.evaluate((id) => pbGame.goGate(id), bz.id);
  await page.keyboard.press('KeyE');
  await page.waitForSelector('#worldView .inplace iframe');
  const fr = page.frameLocator('#worldView .inplace iframe');
  await fr.locator('#bLocal').waitFor();
  assert((await fr.locator('#bLocal').textContent()).includes('На улицу'), 'внутри мира ссылка «В Local» стала «На улицу»');
  assert(await page.evaluate(() => pbGame.uz && document.querySelector('#worldView .gamebox').offsetParent === null), 'страна на паузе за базаром');
  if (process.env.SHOT_DIR) await (await page.$('#worldView')).screenshot({ path: require('path').join(process.env.SHOT_DIR, 'bazaar-inworld.png') });
  await fr.locator('#bLocal').click();
  await page.waitForFunction(() => !document.querySelector('#worldView .inplace'));
  st = await page.evaluate(() => pbGame.state());
  assert(Math.hypot(st.x - bz.x, st.z - bz.z) < 8 && await page.evaluate(() => document.querySelector('#worldView .gamebox').offsetParent !== null), '«На улицу» — снова у ворот базара, страна идёт');
  // гараж «Формулы» — так же внутри; Esc — на улицу
  const fm = mine.find((q) => q.kind === 'formula');
  await page.evaluate((id) => pbGame.goGate(id), fm.id);
  await page.click('.uzgate');
  await page.waitForSelector('#worldView .inplace[data-place="formula"] iframe');
  await page.frameLocator('#worldView .inplace iframe').locator('#bLocal').waitFor();
  await page.click('#worldView .inplacebar [data-leave]');
  await page.waitForFunction(() => !document.querySelector('#worldView .inplace'));
  assert(!tabs.length, 'ни базар, ни гараж не открыли новых вкладок');

  // домашний город — другой: ворота участка переезжают
  await page.evaluate(() => { localStorage.setItem('pb_uz_home', '"Самарканд"'); localStorage.setItem('pb_uz_city', '"Самарканд"'); closeGame(); openCountry(); });
  await countryReady();
  const g2 = await page.evaluate(() => pbGame.gates());
  assert(g2.find((q) => q.kind === 'plot').city === 'Самарканд' && await page.evaluate(() => pbGame.home()) === 'Самарканд', 'домашний город сменился — участок теперь в Самарканде');
  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join('; '));
  await browser.close();
  console.log('GATES: все проверки пройдены');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
