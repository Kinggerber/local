// Новости на сервере и в браузере: загрузка лент, сломанная лента не мешает, свои источники, скрытие, «для вас».
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const F = 'http://localhost:4995/feeds';
const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}

(async () => {
  assert((await call(null, 'GET', '/api/news')).status === 401, 'новости после входа');
  const a = await login(`news-${sfx}@test.local`), b = await login(`news2-${sfx}@test.local`);
  await call(a, 'POST', '/api/me/interests/pref', { topic: 'running', value: 'like' });
  let r = await call(a, 'GET', '/api/news?tab=all');
  assert(r.ok && r.data.total >= 6 && r.data.feeds.length === 4, 'ленты загружены при первом открытии');
  const broken = r.data.feeds.find((f) => f.title === 'Сломанная');
  assert(broken.error && r.data.feeds.filter((f) => !f.error).length === 3, 'сломанная лента помечена ошибкой и не мешает остальным');
  const marathon = r.data.items.find((x) => /марафон/.test(x.title));
  assert(marathon.summary === 'Забег прошёл в центре города' && marathon.image === 'https://img.example/m1.jpg' && marathon.topics.includes('running'), 'текст без HTML и скриптов, картинка, тема');
  assert(!r.data.items.some((x) => x.image?.startsWith('http:')), 'картинки по http не показываются');
  assert(r.data.items.some((x) => x.source === 'Наука тест' && x.title.includes('планету')), 'Atom-лента');
  r = await call(a, 'GET', '/api/news');
  assert(r.data.items[0].id === marathon.id && r.data.items[0].why.some((w) => /Бег/.test(w)), '«для вас»: новость про бег первой, с объяснением');
  r = await call(a, 'GET', '/api/news?tab=cat:tech');
  assert(r.data.items.length === 2 && r.data.items.every((x) => x.category === 'tech'), 'рубрика');

  // прочитать — сигнал интереса, прочитанное ниже
  const f1 = (await call(a, 'GET', '/api/news?tab=cat:tech')).data.items.find((x) => /Формула/.test(x.title));
  assert((await call(a, 'POST', '/api/news/read', { id: f1.id })).ok, 'прочитано');
  assert((await call(a, 'GET', '/api/me/interests')).data.reasons.f1?.includes('ваша активность'), 'прочитанная новость — сигнал интереса');
  assert((await call(a, 'GET', '/api/news?tab=cat:tech')).data.items.find((x) => x.id === f1.id).read, 'отмечено прочитанным');

  // скрыть источник — только для себя
  const tech = (await call(a, 'GET', '/api/news')).data.feeds.find((f) => f.title === 'Техно тест');
  await call(a, 'POST', '/api/news/source', { id: tech.id, hidden: true });
  assert(!(await call(a, 'GET', '/api/news?tab=all')).data.items.some((x) => x.feed_id === tech.id), 'источник скрыт');
  assert((await call(b, 'GET', '/api/news?tab=all')).data.items.some((x) => x.feed_id === tech.id), 'у другого человека источник на месте');
  await call(a, 'POST', '/api/news/source', { id: tech.id, hidden: false });
  assert((await call(a, 'GET', '/api/news?tab=all')).data.items.some((x) => x.feed_id === tech.id), 'источник возвращён');

  // свои источники
  r = await call(a, 'POST', '/api/news/feed', { url: `${F}/redirect`, category: 'culture' });
  assert(r.ok && r.data.title === 'Мой блог о шахматах' && r.data.items === 1, 'свой источник (через перенаправление)');
  r = await call(a, 'GET', '/api/news?tab=mine');
  assert(r.data.items.length === 1 && r.data.items[0].topics.includes('chess') && r.data.feeds.some((f) => f.mine), '«Мои источники»');
  assert(!(await call(b, 'GET', '/api/news?tab=all')).data.items.some((x) => /шахматы/.test(x.title)), 'чужой источник другим не показывается');
  assert(/не RSS/.test((await call(a, 'POST', '/api/news/feed', { url: `${F}/html` })).data.error), 'страница вместо ленты — понятная ошибка');
  assert(/2 МБ/.test((await call(a, 'POST', '/api/news/feed', { url: `${F}/huge` })).data.error), 'огромная лента отклонена');
  assert(/http и https/.test((await call(a, 'POST', '/api/news/feed', { url: 'file:///etc/passwd' })).data.error), 'file:// не читается');
  await call(a, 'POST', '/api/news/feed', { url: `${F}/main?x=1` });
  await call(a, 'POST', '/api/news/feed', { url: `${F}/science?x=1` });
  assert((await call(a, 'POST', '/api/news/feed', { url: `${F}/tech?x=1` })).status === 403, 'обычный аккаунт: 3 своих источника');
  const blog = (await call(a, 'GET', '/api/news')).data.feeds.find((f) => f.mine && /шахмат/.test(f.title));
  await call(a, 'POST', '/api/news/source', { id: blog.id, hidden: true });
  assert(!(await call(a, 'GET', '/api/news')).data.feeds.some((f) => f.id === blog.id), 'от своего источника можно отписаться');
  assert((await call(a, 'POST', '/api/news/refresh')).status === 403, 'принудительное обновление — только модератору');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  await ctx.route(/img\.example|news\.example/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#news');
  await page.waitForSelector('#nList .ncard');
  assert(/марафон/.test(await page.textContent('#nList .ncard')), 'в браузере первой — новость по интересу');
  assert(!(await page.$('#nList script')) && !/alert/.test(await page.innerHTML('#nList')), 'никакого чужого кода на странице');
  const link = await page.$eval('#nList .ncard h3 a', (x) => [x.target, x.rel]);
  assert(link[0] === '_blank' && /noopener/.test(link[1]) && /noreferrer/.test(link[1]), 'ссылки открываются в новой вкладке безопасно');
  const [popup] = await Promise.all([ctx.waitForEvent('page'), page.click('#nList .ncard .nacts a')]);
  await popup.close();
  await page.waitForSelector('#nList .ncard.read');
  await page.click('[data-ntab="cat:science"]');
  await page.waitForFunction(() => /планету/.test(document.querySelector('#nList').textContent));
  assert(/Сломанная/.test(await page.textContent('#nFeeds')) && /не отвечает/.test(await page.textContent('#nFeeds')), 'в списке источников видно, какой не отвечает');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('NEWS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
