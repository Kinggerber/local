// Строгий вид интерфейса: вместо смайликов в навигации, кнопках и заголовках — линейные иконки (public/uiicons.js),
// смайлик остаётся в тексте скрытым (поиск по странице и копирование не ломаются),
// переписку и выбор аватара не трогаем, у сервисов — буквенные значки вместо смайликов, приветствие без лишних эмодзи;
// аватар по умолчанию — инициалы, праздничные эффекты выключены, Local открывается в последнем разделе.
const { HTTP, login, assert } = require('./helpers');

(async () => {
  const cookie = await login(`icons-${Date.now()}@test.local`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  await page.goto(HTTP + '/?hero=grid');
  await page.waitForSelector('nav [data-section="messages"] svg.uic');
  const nav = await page.$$eval('nav [data-section]', (bs) => bs.map((b) => ({ svg: !!b.querySelector('svg.uic'), text: b.textContent, shown: [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('') })));
  assert(nav.length >= 16 && nav.every((b) => b.svg), 'у каждого раздела строгая иконка');
  assert(nav.every((b) => !/\p{Extended_Pictographic}/u.test(b.shown)) && nav.some((b) => /💬/.test(b.text)), 'смайлика не видно, но в тексте он остался');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'скрытые смайлики не раздвигают страницу вбок');
  assert(await page.$eval('#hero h2', (h) => !/\p{Extended_Pictographic}/u.test(h.textContent) && /!$/.test(h.textContent.trim())), 'приветствие без смайликов');
  assert(!/батл\?/.test(await page.textContent('#hero')), 'без игровых призывов в приветствии');
  // появившиеся позже кнопки тоже получают иконки
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'late'; b.textContent = '🔔 Уведомления'; document.body.append(b); });
  await page.waitForSelector('#late svg.uic');
  assert(await page.$eval('#late', (b) => b.textContent.includes('Уведомления') && b.textContent.includes('🔔')), 'новые кнопки обрабатываются на лету');
  // переписку и выбор аватара не трогаем
  await page.evaluate(() => { const d = document.createElement('div'); d.className = 'pick'; d.innerHTML = '<button id="pk">🦊</button><button id="pk2">🚀</button>'; document.body.append(d); });
  await page.waitForTimeout(100);
  assert(await page.$$eval('.pick button', (bs) => bs.every((b) => !b.querySelector('svg'))), 'выбор аватара остаётся как есть');
  await page.click('nav [data-section="services"]');
  await page.waitForSelector('.svc .si.mono');
  assert(await page.$$eval('.svc .si', (s) => s.every((x) => /^[A-ZА-ЯЁ0-9]{1,2}$/.test(x.textContent.trim()))), 'у сервисов буквенные значки, без чужих логотипов и смайликов');
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/uiicons.png' : '/dev/null' }).catch(() => {});
  // аватар по умолчанию — инициалы, выбранная картинка остаётся
  assert(await page.evaluate(() => avatarHtml({ emoji: '🙂' }, { handle: 'aziz_rahimov' }).includes('>AR<') && avatarHtml({ emoji: '🦊' }, { handle: 'x' }).includes('🦊')), 'аватар без картинки — инициалы');
  // праздничные эффекты выключены, пока человек сам не включит
  assert(await page.evaluate(() => settings.seasonal === false), 'праздничные эффекты по умолчанию выключены');
  // Local открывается там, где человек был в прошлый раз
  await page.click('nav [data-section="messages"]');
  await page.goto(HTTP + '/');
  await page.waitForFunction(() => location.hash === '#messages');
  assert(await page.evaluate(() => section === 'messages'), 'открывается последний раздел');
  const titles = await (await fetch(HTTP + '/api/me/progress', { headers: { cookie } })).json().catch(() => ({}));
  assert(!titles.title || !/Новобранец|Боец|Легенда/.test(titles.title), 'звания без игровых слов');
  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join('; '));
  await browser.close();
  console.log('UIICONS: все проверки пройдены');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
