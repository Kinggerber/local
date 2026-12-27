// Оформление: тема и разделы один раз для обычных, без ограничений для Plus/Pro; праздники в браузере.
const { HTTP, ORIGIN, login, assert } = require('./helpers');

const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}

(async () => {
  assert((await call(null, 'GET', '/api/me/settings')).status === 401, 'гостю настройки на сервере не хранятся');
  const a = await login(`set-${sfx}@test.local`);
  let r = await call(a, 'GET', '/api/me/settings');
  assert(r.data.theme === 'auto' && r.data.nav.order[0] === 'arena' && r.data.seasonal === false && !r.data.premium, 'настройки по умолчанию');
  r = await call(a, 'POST', '/api/me/settings', { theme: 'neon', nav: { order: ['community', 'arena', 'media', 'creative', 'career'], hidden: ['career', 'arena'] } });
  assert(r.ok && r.data.theme === 'neon' && r.data.nav.order[0] === 'community' && r.data.nav.hidden.join() === 'career', 'первая настройка: тема и разделы сохранены, арену не спрятать');
  r = await call(a, 'POST', '/api/me/settings', { theme: 'ocean' });
  assert(r.status === 403 && /один раз/.test(r.data.error), 'вторая смена темы у обычного аккаунта отклонена');
  r = await call(a, 'POST', '/api/me/settings', { theme: 'neon', seasonal: false });
  assert(r.ok && r.data.seasonal === false, 'праздничные эффекты выключаются всегда');
  r = await call(a, 'POST', '/api/me/settings', { saved_themes: [{ name: 'Ночь', theme: 'neon' }] });
  assert(r.status === 403 && /Plus и Pro/.test(r.data.error), 'сохранённые темы только с подпиской');

  const mod = await login('moderator@test.local').catch(() => null) || await login('chatmod@test.local');
  const me = await call(a, 'GET', '/api/me');
  await call(mod, 'POST', '/api/admin/tier', { handle: me.data.user.handle, tier: 'plus' });
  r = await call(a, 'POST', '/api/me/settings', { theme: 'ocean' });
  assert(r.ok && r.data.theme === 'ocean' && r.data.premium, 'Plus: тему можно менять снова');
  r = await call(a, 'POST', '/api/me/settings', { theme: 'sunset', saved_themes: [{ name: 'Ночь', theme: 'neon' }, { name: 'Утро', theme: 'ocean' }, { name: 'x', theme: 'hack' }] });
  assert(r.ok && r.data.saved_themes.length === 2 && r.data.saved_themes[0].name === 'Ночь', 'Plus: свои темы сохранены, неизвестная тема отброшена');

  // --- в браузере ---
  const { chromium } = require('playwright');
  const fs = require('node:fs');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(HTTP + '/?season=newyear');
  await page.waitForSelector('#seasonBanner:not([hidden])');
  const snow = await page.$$eval('#seasonFx span', (x) => x.length);
  const greeting = await page.textContent('#seasonBanner');
  assert(snow > 10 && /Новым годом/.test(greeting), `праздник: снег (${snow} снежинок) и поздравление`);
  await page.goto(HTTP + '/?season=ramadan');
  await page.waitForSelector('#seasonScene svg');
  assert(/Рамадан мубарак/.test(await page.textContent('#seasonBanner')), 'Рамадан: поздравление и силуэт мечети');

  // вход и тема из аккаунта
  const email = `set2-${sfx}@test.local`;
  await page.goto(HTTP + '/');
  await page.waitForSelector('#login:not([hidden])');
  await page.fill('#email', email);
  await page.click('#emailForm button');
  await page.waitForFunction(() => document.querySelector('#emailMsg').textContent.length > 0);
  const link = fs.readFileSync(process.env.DEV_MAIL_OUTBOX, 'utf8').trim().split('\n').map(JSON.parse).filter((x) => x.to === email && x.link).pop().link;
  await page.goto(link);
  await page.click('button');
  await page.waitForSelector('#quick:not([hidden])');
  // все запросы браузера, пока выбрана традиция: её не должно быть ни в адресах, ни в телах
  const sent = [];
  page.on('request', (rq) => sent.push(rq.url() + ' ' + (rq.postData() || '')));
  await page.click('#settingsBtn');
  await page.selectOption('#setTradition', 'islam');
  await page.click('[data-skin-pick="forest"]');
  await page.click('[data-apply]');
  await page.waitForFunction(() => document.documentElement.dataset.skin === 'forest');
  await page.reload();
  await page.waitForSelector('#quick:not([hidden])');
  await page.waitForFunction(() => document.documentElement.dataset.skin === 'forest', null, { timeout: 5000 });
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert(sent.length > 3 && !sent.some((x) => /islam/i.test(x)) && (await page.evaluate(() => localStorage.getItem('pb_tradition'))) === '"islam"',
    `традиция сохранена только в браузере: в ${sent.length} запросах к серверу её нет`);
  assert(bg === 'rgb(11, 20, 16)', `тема «Лес» сохранилась после перезагрузки (фон ${bg})`);
  await browser.close();

  console.log('SETTINGS: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
