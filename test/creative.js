// Творчество: батл «Текст» (модель пишет стихи/песни), судья по 4 критериям, свой рейтинг, галерея работ.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');
const C = require('../creative');
const challenges = require('../challenges');
const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);
const user = async (name) => {
  const cookie = await login(`${name}-${sfx}@test.local`);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `${name}-${sfx}` }) });
  const c = await client(cookie);
  c.cookie = cookie;
  return c;
};
const call = async (cookie, method, url, body) => { const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) }; };

(async () => {
  // модуль
  assert(C.extractWork('Вот стихотворение:\nОсень\nЛисты летят.') === 'Осень\nЛисты летят.' && C.extractWork('```\nТекст песни тут\n```') === 'Текст песни тут' && C.extractWork('ok') === null, 'текст из ответа: без вступлений и разметки');
  const song = challenges.find((c) => c.slug === 'text-song-city');
  const full = C.mockText(['Песня о городе: два куплета и припев, улицы, огни, чувство дома, с рифмой'], song), weak = C.mockText(['напиши что-нибудь'], song);
  const sf = C.mockScore(full, song), sw = C.mockScore(weak, song);
  assert(sf.scores.brief_fit > sw.scores.brief_fit && /Припев/.test(full), 'подробный промпт — текст по теме, с припевом');
  assert(Object.keys(sf.scores).join() === 'brief_fit,style,imagery,emotion', 'критерии: тема, стиль, образность, эмоция');
  assert(challenges.filter((c) => c.kind === 'text').length === 4, '4 творческие темы');

  // батл из подбора
  const a = await user('cra'), b = await user('crb');
  a.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  b.send({ type: 'queue', model: 'mock-coder', mode: 'text' });
  await wait(() => ev(a, 'matched').length && ev(b, 'matched').length, 6000);
  await wait(() => a.last?.status === 'live');
  const ch = a.last.challenge, kw = challenges.find((c) => c.slug === ch.slug).sections;
  assert(ch.kind === 'text', `творческий батл: «${ch.title}»`);
  a.send({ type: 'prompt', text: `${ch.title}: ${kw.join(', ')}, с рифмой и припевом, тепло и с душой!` });
  b.send({ type: 'prompt', text: 'что-нибудь' });
  await wait(() => ev(a, 'response_end').length && ev(b, 'response_end').length);
  assert(ev(a, 'response_end')[0].work && !ev(a, 'response_end')[0].html && !ev(a, 'response_end')[0].tests, 'ответ — текст произведения');
  a.send({ type: 'submit' }); b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results, 20000);
  const r = a.last.results;
  assert(r.kind === 'text' && Object.keys(r.judge.criteria).join() === 'brief_fit,style,imagery,emotion' && r.rated, 'итог: судья по критериям творчества, рейтинговый');
  const board = await (await fetch(`${HTTP}/api/leaderboard?section=creative_text`)).json();
  assert(board.some((x) => x.handle === `cra-${sfx}`), 'свой рейтинг творчества');
  // галерея
  await wait(() => a.last.you.galleryOffer);
  assert(a.last.you.galleryOffer && !a.last.you.showcaseOffer, 'после батла — предложение опубликовать в галерее');
  a.send({ type: 'gallery_publish', showPrompt: true });
  await wait(() => ev(a, 'gallery_published').length);
  b.send({ type: 'gallery_publish', showPrompt: false });
  await wait(() => ev(b, 'gallery_published').length);
  let g = (await call(null, 'GET', '/api/gallery')).data.items;
  const ga = g.find((x) => x.author === `cra-${sfx}`), gb = g.find((x) => x.author === `crb-${sfx}`);
  assert(ga && ga.kind === 'text' && ga.prompt && ga.judge > 0 && gb && gb.prompt === null, 'опубликовано; промпт — только если автор разрешил');
  a.send({ type: 'gallery_publish' });
  await wait(() => ev(a, 'error').length);
  assert(/нечего/.test(ev(a, 'error')[0].message), 'второй раз не опубликовать');
  assert((await call(null, 'POST', '/api/gallery/like', { id: gb.id })).status === 401, 'лайк — после входа');
  assert((await call(a.cookie, 'POST', '/api/gallery/like', { id: gb.id })).data.liked === true, 'лайк');
  g = (await call(null, 'GET', '/api/gallery?sort=top&kind=text')).data.items;
  assert(g[0].id === gb.id && g[0].likes === 1, 'сортировка «Лучшее»');
  assert((await call(a.cookie, 'POST', '/api/gallery/delete', { id: gb.id })).status === 403, 'чужую работу не удалить');
  // браузер
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: a.cookie.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/#creative');
  await page.waitForSelector('#galList .gal .work');
  assert(/Тренироваться/.test(await page.textContent('#crTopics')), 'раздел «Творчество»: галерея и темы');
  await page.click('#crTopics [data-cpractice="text-poem-autumn"]');
  await page.waitForFunction(() => /Творчество: Стихотворение об осени/.test(document.querySelector('#chTitle')?.textContent || ''));
  await page.fill('#promptInput', 'Стихотворение об осени: листопад, дождь, тёплый чай, надежда на весну, с рифмой');
  await page.click('#sendBtn');
  await page.waitForSelector('#myFeed .work');
  await page.click('#submitBtn');
  await page.waitForSelector('#galYes');
  await page.click('#galYes');
  await page.waitForFunction(() => /Опубликовано в галерее/.test(document.querySelector('.toasts')?.textContent || ''));
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  for (const c of [a, b]) c.ws.close();
  console.log('CREATIVE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
