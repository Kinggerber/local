// Языки интерфейса: русский по умолчанию, узбекский и английский по выбору (public/i18n.js, public/i18n/*.json).
// Перевод на лету по словарю: разделы, кнопки, подсказки (placeholder, title); появившееся позже тоже переводится;
// переписка людей не трогается; выбор хранится только в браузере; обратно на русский — без перезагрузки.
const { HTTP, login, assert } = require('./helpers');

(async () => {
  const cookie = await login(`lang-${Date.now()}@test.local`);
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: 'pb_sid', value: cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const bad = [], outside = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(HTTP) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
  await page.goto(HTTP + '/?hero=grid');
  await page.waitForSelector('nav [data-section="messages"] svg.uic');
  const navText = () => page.$$eval('nav [data-section]', (bs) => bs.map((b) => [...b.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim()));
  assert((await navText()).includes('Сообщения') && await page.evaluate(() => I18N.lang === 'ru' && document.documentElement.lang !== 'uz'), 'по умолчанию — русский');
  assert(await page.textContent('#langBtn') === 'RU', 'в шапке — кнопка языка');

  // английский через кнопку в шапке
  await page.click('#langBtn');
  await page.click('.modal [data-lang="en"]');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  let nav = await navText();
  assert(nav.includes('Messages') && nav.includes('Community') && nav.includes('Arena') && !nav.some((t) => /[А-Яа-яЁё]/.test(t)), 'разделы по-английски: ' + nav.join(', '));
  assert(await page.textContent('#langBtn') === 'EN', 'кнопка показывает EN');
  assert(await page.$eval('nav [data-section="messages"]', (b) => b.textContent.includes('💬')), 'смайлик раздела остался (иконка не сломалась)');
  assert(await page.getAttribute('#soundBtn', 'title') === 'Sound and music', 'подсказка title переведена');
  // появившееся позже переводится на лету; переписка людей — нет
  await page.evaluate(() => {
    const b = document.createElement('button'); b.id = 'late'; b.textContent = '🔔 Уведомления'; document.body.append(b);
    const m = document.createElement('div'); m.id = 'usr'; m.innerHTML = '<span data-noi18n>Сохранить</span>'; document.body.append(m);
  });
  await page.waitForFunction(() => document.getElementById('late').textContent.includes('Notifications'));
  assert(await page.textContent('#usr') === 'Сохранить', 'текст людей (data-noi18n) не переводится');
  // смена текста кнопки кодом — снова перевод, а неизвестная строка остаётся как есть
  await page.evaluate(() => { document.getElementById('late').lastChild.data = 'Сохранено'; });
  await page.waitForFunction(() => document.getElementById('late').textContent.includes('Saved'));
  await page.evaluate(() => { document.getElementById('late').lastChild.data = 'Совсем новая надпись'; });
  await page.waitForTimeout(100);
  assert((await page.textContent('#late')).includes('Совсем новая надпись'), 'чего нет в словаре — остаётся по-русски');
  assert(await page.evaluate(() => I18N.t('5 мин назад') === '5 min ago' && I18N.t('12 марта') === 'March 12'), 'шаблоны с числами и месяцами');
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/lang-en.png' : '/dev/null' }).catch(() => {});

  // узбекский через «Оформление», запоминается после перезагрузки
  await page.click('#settingsBtn');
  await page.click('.modal [data-lang="uz"]');
  await page.waitForFunction(() => document.documentElement.lang === 'uz');
  assert(await page.$eval('.modal h2', (h) => h.textContent.includes('Bezak')), 'окно «Оформление» по-узбекски');
  await page.click('.modal [data-close]');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === 'uz');
  await page.waitForFunction(() => [...document.querySelectorAll('nav [data-section]')].some((b) => b.textContent.includes('Xabarlar')));
  nav = await navText();
  assert(nav.includes('Xabarlar') && nav.includes('Hamjamiyat'), 'после перезагрузки — по-узбекски: ' + nav.join(', '));
  assert(await page.evaluate(() => localStorage.getItem('pb_lang') === 'uz'), 'выбор — только в браузере');
  await page.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/lang-uz.png' : '/dev/null' }).catch(() => {});

  // обратно на русский — без перезагрузки, исходные надписи на месте
  await page.click('#langBtn');
  await page.click('.modal [data-lang="ru"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ru');
  nav = await navText();
  assert(nav.includes('Сообщения') && nav.includes('Сообщество'), 'русский вернулся без перезагрузки');
  assert(await page.getAttribute('#soundBtn', 'title') === 'Звук и музыка', 'и подсказки тоже');
  assert(await page.evaluate(() => localStorage.getItem('pb_lang') === null), 'русский — без записи в хранилище');

  // «Страна» и 3D — тоже на выбранном языке: панель, подсказки на экране, задания, подписи с подстановками
  await page.evaluate(() => I18N.set('en'));
  await page.goto(HTTP + '/#world');
  await page.waitForSelector('[data-wtab="country"]');
  await page.waitForFunction(() => document.querySelector('#worldPanel')?.textContent.includes('Height'), null, { timeout: 30000 }).catch(() => {});
  const avatar = await page.textContent('#worldPanel');
  assert(avatar.includes('Business suit') && avatar.includes('No pet') && !avatar.includes('Деловой костюм'), '«Мой мир»: одежда и питомцы по-английски');
  await page.click('[data-wtab="country"]');
  await page.waitForFunction(() => window.pbGame?.uz && pbGame.state().loaded, null, { timeout: 180000 });
  await page.waitForFunction(() => document.querySelector('#worldPanel').textContent.includes('Go to the city') && document.querySelector('#worldPanel').textContent.includes('Charvak'), null, { timeout: 15000 }).catch(() => {});
  const panel = await page.textContent('#worldPanel');
  assert(['Scenic spots', 'Charvak Reservoir', 'Go to the city', 'Tashkent', 'Samarkand', 'Gates of the united world'].every((x) => panel.includes(x)), 'панель «Страны» — по-английски');
  assert(!/Чарвак|Самарканд|Узбекистан целиком/.test(panel), 'в панели не осталось русских названий');
  await page.waitForFunction(() => /The car is nearby/.test(document.querySelector('.uzmsg')?.textContent || ''), null, { timeout: 10000 });
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => /Taxi/.test(document.querySelector('#worldView')?.textContent || '') && /reward [\d\s]+ sum/.test(document.querySelector('#worldView').textContent), null, { timeout: 10000 });
  assert(await page.evaluate(() => /Passenger waiting: \S.* St → /.test(document.querySelector('#worldView').textContent)), 'задания: адреса и суммы по шаблонам');
  assert(await page.evaluate(() => I18N.t('🏆 Ташкент-Сити: 2-е место из 3 · 81.2 с · +25 000 сум') === '🏆 Tashkent City: place 2 of 3 · 81.2 s · +25 000 sum'), 'итог гонки — по шаблону');
  assert(await page.evaluate(() => pbGame.gates().length > 0 && I18N.t('Мини-карта') === 'Minimap'), 'подписи на холсте берут перевод');
  await page.keyboard.press('KeyJ');

  // словари: без кириллицы в переводах, одинаковый набор ключей
  const [uz, en] = await page.evaluate(async () => Promise.all(['uz', 'en'].map((l) => fetch('/i18n/' + l + '.json').then((r) => r.json()))));
  const vals = (d) => Object.entries(d).filter(([k]) => k !== 'months').map(([, v]) => v);
  assert(Object.keys(uz).length > 1000 && Object.keys(uz).length === Object.keys(en).length, 'словари полные: ' + Object.keys(uz).length);
  assert(![...vals(uz), ...vals(en)].some((v) => /[А-Яа-яЁё]/.test(v)), 'в переводах нет кириллицы');
  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join('; '));
  assert(!outside.length, 'никаких внешних запросов: ' + outside.slice(0, 3).join(', '));
  await browser.close();
  console.log('I18N: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
