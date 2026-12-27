// Интересы на сервере и в браузере: проценты, разделы наверху, неделя до обновления, архив, лимиты, удаление данных.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const { pool } = require('../db/pool');

const sfx = Date.now().toString(36);
async function call(cookie, method, url, body) {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, ok: r.ok, data: await r.json().catch(() => null) };
}
const active = (d) => d.sections.filter((s) => s.status === 'active').map((s) => s.topic).sort().join();

(async () => {
  assert((await call(null, 'GET', '/api/me/interests')).status === 401, 'гостю интересы не считаются');
  const a = await login(`int-${sfx}@test.local`);
  let r = await call(a, 'GET', '/api/me/interests');
  assert(r.ok && r.data.scores.length === 0 && r.data.sections.length === 0 && r.data.limit === 3 && r.data.topics.some((t) => t.id === 'f1') && !r.data.topics[0].keywords, 'пусто, лимит 3, каталог тем без внутренних ключей');

  // профиль без согласия не учитывается, с согласием — учитывается
  await call(a, 'POST', '/api/me/profile', { interests: 'бег, плавание', bio: 'смотрю Формулу-1' });
  r = await call(a, 'GET', '/api/me/interests/topic/running');
  assert(r.ok && r.data.score.percent === 0, 'профиль без согласия на обработку не учитывается');
  await call(a, 'POST', '/api/me/profile', { interests: 'бег, плавание', bio: 'смотрю Формулу-1', consent: true });

  r = await call(a, 'POST', '/api/me/interests/refresh');
  assert(r.status === 403 && /раз в неделю/.test(r.data.error), 'обычный аккаунт не обновляет разделы раньше недели');
  await pool.query("UPDATE interest_state SET refreshed_at = now() - interval '8 days' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [`int-${sfx}@test.local`]);
  r = await call(a, 'GET', '/api/me/interests');
  assert(active(r.data) === 'f1,running,swimming' && r.data.added.length === 3, 'через неделю из профиля появились разделы: бег, плавание, Ф1');
  assert(r.data.reasons.running.includes('интересы в профиле') && r.data.reasons.f1.includes('о себе в профиле'), 'объяснение, откуда интерес');

  r = await call(a, 'POST', '/api/me/interests/pref', { topic: 'triathlon', value: 'like' });
  assert(r.ok && r.data.prefs.triathlon === 1 && r.data.scores[0].topic === 'triathlon', '«интересно» — самый сильный сигнал');
  r = await call(a, 'POST', '/api/me/interests/section', { topic: 'triathlon', action: 'restore' });
  assert(r.status === 403 && /не больше 3/.test(r.data.error), 'больше 3 активных разделов у обычного аккаунта нельзя');
  r = await call(a, 'POST', '/api/me/interests/section', { topic: 'swimming', action: 'archive' });
  assert(r.ok && active(r.data) === 'f1,running', 'раздел отправлен в архив');
  r = await call(a, 'POST', '/api/me/interests/section', { topic: 'triathlon', action: 'pin' });
  assert(r.ok && r.data.sections.find((s) => s.topic === 'triathlon').pinned && active(r.data) === 'f1,running,triathlon', 'раздел добавлен и закреплён');
  r = await call(a, 'POST', '/api/me/interests/pref', { topic: 'f1', value: 'mute' });
  assert(r.ok && !active(r.data).includes('f1') && !r.data.scores.some((x) => x.topic === 'f1'), '«не интересно» убирает тему и раздел');

  r = await call(a, 'POST', '/api/me/interests/signal', { topic: 'chess', source: 'view' });
  const again = await call(a, 'POST', '/api/me/interests/signal', { topic: 'chess', source: 'view' });
  assert(r.data.counted === true && again.data.counted === false, 'просмотр считается раз в день');
  assert((await call(a, 'POST', '/api/me/interests/signal', { topic: 'chess', source: 'explicit' })).status === 400, 'подделать явный сигнал нельзя');
  assert((await call(a, 'POST', '/api/me/interests/pref', { topic: 'hack', value: 'like' })).status === 400, 'неизвестная тема отклонена');
  const evil = await fetch(HTTP + '/api/me/interests/pref', { method: 'POST', headers: { cookie: a, origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"topic":"chess","value":"like"}' });
  assert(evil.status === 403, 'чужой сайт не может менять интересы');

  // Plus: больше разделов и обновление в любой момент
  const mod = await login('intadmin@test.local');
  const me = await call(a, 'GET', '/api/me');
  await call(mod, 'POST', '/api/admin/tier', { handle: me.data.user.handle, tier: 'plus' });
  for (const t of ['music', 'games', 'books']) await call(a, 'POST', '/api/me/interests/pref', { topic: t, value: 'like' });
  r = await call(a, 'POST', '/api/me/interests/refresh');
  assert(r.ok && r.data.limit === 8 && r.data.sections.filter((s) => s.status === 'active').length >= 5, 'Plus: обновление сразу и до 8 разделов');

  // браузер: разделы наверху, страница темы, приветствие
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1].split(';')[0], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/?hero=grid');
  await page.waitForSelector('#interestNav [data-section="i:running"]');
  assert(await page.$eval('#hero', (e) => !e.hidden && e.dataset.v === 'grid' && /!/.test(e.querySelector('h2').textContent)), 'приветствие показано');
  assert(/главный интерес/.test(await page.textContent('#hero')), 'в приветствии главный интерес');
  await page.click('#interestNav [data-section="i:running"]');
  await page.waitForSelector('#topicPage #runForm');
  const tp = await page.textContent('#topicPage');
  assert(/Бег/.test(tp) && /Почему вы это видите/.test(tp) && /Мой бег/.test(tp) && /Клубы по теме/.test(tp), 'страница интереса: объяснение, клубы, что будет');
  assert(await page.$eval('#hero', (e) => e.hidden), 'на других разделах приветствия нет');
  await page.click('#sectionsNav [data-section="interests"]');
  await page.waitForSelector('#intScores .ibar');
  await page.click('#intPick [data-topic="pets"]');
  await page.waitForSelector('#intPick [data-topic="pets"].on');
  // каждый вход — другое оформление
  await page.click('nav [data-section="arena"]'); // последний открытый раздел — Арена: Local откроется на ней
  const seen = new Set();
  for (let i = 0; i < 4; i++) { await page.goto(HTTP + '/'); seen.add(await page.$eval('#hero', (e) => e.dataset.v)); }
  const seq = [];
  for (let i = 0; i < 5; i++) { await page.goto(HTTP + '/'); seq.push(await page.$eval('#hero', (e) => e.dataset.v)); }
  assert(seen.size >= 2 && seq.every((v, i) => i === 0 || v !== seq[i - 1]), 'приветствие меняется и не повторяется подряд');
  await page.click('#heroClose');
  await page.reload();
  assert(await page.$eval('#hero', (e) => e.hidden), 'свёрнутое приветствие не мешает до конца сеанса');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();

  r = await call(a, 'POST', '/api/me/interests/wipe');
  r = await call(a, 'GET', '/api/me/interests');
  assert(Object.keys(r.data.prefs).length === 0 && !r.data.scores.some((x) => x.topic === 'chess'), 'данные об интересах удалены (профиль остаётся как есть)');
  await pool.end();
  console.log('INTERESTS: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
