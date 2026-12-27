// Вход по ссылке в настоящем браузере (Chromium через Playwright): форма -> письмо -> кнопка -> профиль -> комната.
// Ловит то, что не видно в fetch-тестах: Origin у форм, cookie, скрипты страницы.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { HTTP, assert } = require('./helpers');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(HTTP + '/');
  await page.waitForSelector('#login:not([hidden])');
  assert(await page.$eval('#role option[value=player]', (o) => o.disabled), 'браузер: без входа роль игрока недоступна');

  const email = `browser-${Date.now()}@test.local`;
  await page.fill('#email', email);
  await page.click('#emailForm button');
  await page.waitForFunction(() => document.querySelector('#emailMsg').textContent.length > 0);
  const link = fs.readFileSync(process.env.DEV_MAIL_OUTBOX, 'utf8').trim().split('\n').map(JSON.parse).filter((m) => m.to === email && m.link).pop().link;

  await page.goto(link);
  await page.click('button');
  await page.waitForSelector('#profile:not([hidden])', { timeout: 5000 });
  assert(true, 'браузер: вход по ссылке из письма');

  await page.selectOption('#role', 'player');
  await page.click('#joinBtn');
  await page.waitForSelector('#arena:not(.hidden)');
  assert((await page.textContent('#players')).includes('browser-'), 'браузер: вошёл в комнату игроком под своим именем');

  await page.goto(HTTP + '/');
  await page.click('#logoutBtn');
  await page.waitForSelector('#login:not([hidden])');
  assert(errors.length === 0, 'браузер: выход, ошибок в скриптах страницы нет');
  await browser.close();
  console.log('BROWSER: все проверки пройдены');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
