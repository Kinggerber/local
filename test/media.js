// «Медиа»: каталог инструментов, батлы недели (только открытые), ссылка на батл, кнопки «поделиться».
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const user = async (name) => {
  const cookie = await login(`${name}-${sfx}@test.local`);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `${name}-${sfx}` }) });
  const c = await client(cookie); c.cookie = cookie; return c;
};

(async () => {
  const t = await (await fetch(HTTP + '/api/media/tools')).json();
  assert(t.tools.length >= 20 && Object.keys(t.categories).length === 8 && t.tools.every((x) => /^https:\/\//.test(x.url) && t.categories[x.category]), 'каталог: 20+ инструментов, 8 категорий, только https');
  // открытый батл из подбора
  const a = await user('mda'), b = await user('mdb');
  a.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  b.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  await wait(() => a.last?.status === 'live' && b.last?.status === 'live', 8000);
  a.send({ type: 'prompt', text: 'песня с рифмой и припевом' }); b.send({ type: 'prompt', text: 'что-нибудь' });
  await wait(() => ev(a, 'response_end').length && ev(b, 'response_end').length);
  a.send({ type: 'submit' }); b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results?.saved, 20000);
  const id = a.last.battleId;
  const top = await (await fetch(HTTP + '/api/media/top')).json();
  const found = top.battles.find((x) => x.id === id);
  assert(found && found.players.length === 2 && found.kind === 'text' && !('prompt' in found.players[0]), 'батл в подборке недели: игроки и баллы, без промптов');
  const one = await fetch(`${HTTP}/api/media/battle/${id}`);
  assert(one.ok && (await one.json()).title, 'батл по ссылке');
  assert((await fetch(`${HTTP}/api/media/battle/00000000-0000-0000-0000-000000000000`)).status === 404, 'нет батла — 404');
  // приватная комната в подборку не попадает
  const c = await user('mdc');
  const mod = await login('mediaadmin@test.local');
  await fetch(HTTP + '/api/admin/tier', { method: 'POST', headers: { cookie: mod, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `mdc-${sfx}`, tier: 'plus' }) });
  c.send({ type: 'create_private', model: 'mock-coder', challenge: 'text-poem-autumn' });
  await wait(() => c.last?.roomId);
  assert(c.last.private === true, 'приватная комната помечена');
  for (const x of [a, b, c]) x.ws.close();
  // браузер
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#media');
  await page.waitForSelector('#mdTools .track');
  await page.click('[data-mdcat="video"]');
  assert((await page.$$eval('#mdTools .track', (r) => r.length)) >= 2 && /Runway/.test(await page.textContent('#mdTools')), 'фильтр по категории');
  await page.fill('#mdSearch', 'музык');
  await page.click('[data-mdcat=""]');
  assert(/Suno/.test(await page.textContent('#mdTools')), 'поиск');
  await page.click('#mdTools [data-fav]');
  await page.click('[data-mdcat="fav"]');
  assert((await page.$$eval('#mdTools .track', (r) => r.length)) === 1, 'избранное');
  assert(await page.$(`#mdTop a[href*="t.me/share/url"][href*="${id}"]`), 'поделиться батлом в Telegram');
  await page.goto(`${HTTP}/?battle=${id}`);
  await page.waitForSelector('.modal .job');
  assert(/mda-/.test(await page.textContent('.modal')), 'ссылка ?battle= открывает итоги');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('MEDIA: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
