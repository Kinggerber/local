// Тарифы: лимит тренировок, приватные комнаты, статистика, архив, смена тарифа модератором.
// В тестовом прогоне FREE_PRACTICE_PER_DAY=2.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const LIMIT = Number(process.env.FREE_PRACTICE_PER_DAY || 2);
const FULL = 'Функция slugify: нижний регистр, всё кроме латинских букв и цифр заменить дефисом, повторные дефисы схлопнуть, убрать дефисы по краям.';

async function user(name, email = `${name}-${sfx}@test.local`) {
  const cookie = await login(email);
  await post(cookie, '/api/me', { handle: `${name}-${sfx}` });
  const c = await client(cookie);
  c.cookie = cookie;
  c.handle = `${name}-${sfx}`;
  return c;
}
const post = (cookie, url, body = {}) =>
  fetch(HTTP + url, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const get = (cookie, url) => fetch(HTTP + url, { headers: cookie ? { cookie } : {} });
const errors = (c) => c.events.filter((e) => e.type === 'error');

async function practiceOnce(c) {
  c.events.length = 0;
  c.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => errors(c).length || (c.last?.practice && c.last.status === 'live' && !c.last.results));
  if (errors(c).length) return errors(c)[0].message;
  c.send({ type: 'prompt', text: FULL });
  await wait(() => c.events.some((e) => e.type === 'response_end'));
  c.send({ type: 'submit' });
  await wait(() => c.last.status === 'finished' && c.last.results);
  return null;
}

(async () => {
  // --- Free ---
  const free = await user('free');
  const me = (await (await get(free.cookie, '/api/me')).json()).user;
  assert(me.plan.tier === 'free' && me.plan.practicePerDay === LIMIT && !me.plan.privateRooms, `новый пользователь на Free: ${LIMIT} тренировки в день`);
  for (let i = 0; i < LIMIT; i++) assert((await practiceOnce(free)) === null, `Free: тренировка ${i + 1} из ${LIMIT}`);
  const over = await practiceOnce(free);
  assert(/закончились/.test(over || ''), `Free: тренировка сверх лимита отклонена (${over})`);

  free.events.length = 0;
  free.send({ type: 'create_private', model: 'mock-coder' });
  await wait(() => errors(free).length);
  assert(/Plus и Pro/.test(errors(free)[0].message), 'Free: приватную комнату создать нельзя');
  const fs = await (await get(free.cookie, '/api/me/stats')).json();
  assert(fs.full === null && fs.league.league.slug === 'novice', 'Free: в статистике только лига');
  assert((await get(free.cookie, '/api/me/archive')).status === 403, 'Free: архива нет');

  // --- смена тарифа модератором ---
  const plus = await user('plus');
  assert((await post(free.cookie, '/api/admin/tier', { handle: plus.handle, tier: 'pro' })).status === 403, 'сменить тариф может только модератор');
  const mod = await user('mod', 'moderator@test.local');
  assert((await post(mod.cookie, '/api/admin/tier', { handle: plus.handle, tier: 'vip' })).status === 400, 'неизвестный тариф отклонён');
  assert((await post(mod.cookie, '/api/admin/tier', { handle: 'nobody-' + sfx, tier: 'plus' })).status === 404, 'неизвестный пользователь: 404');
  assert((await post(mod.cookie, '/api/admin/tier', { handle: plus.handle, tier: 'plus' })).ok, 'модератор выдал Plus');
  const pm = (await (await get(plus.cookie, '/api/me')).json()).user.plan;
  assert(pm.tier === 'plus' && pm.practicePerDay === null && pm.privateRooms && pm.fullStats && !pm.archive, 'Plus: без лимита тренировок, приватные комнаты, статистика');

  // --- приватная комната без зрителей ---
  plus.send({ type: 'create_private', model: 'mock-coder', challenge: 'slugify', allowSpectators: false });
  await wait(() => plus.events.some((e) => e.type === 'private_created'));
  const roomId = plus.events.find((e) => e.type === 'private_created').roomId;
  assert(/^pv-[\w-]{12}$/.test(roomId) && plus.last.status === 'waiting', `создана приватная комната ${roomId.slice(0, 6)}…`);

  const stranger = await client(null);
  stranger.send({ type: 'join', roomId, role: 'spectator' });
  await wait(() => errors(stranger).length);
  assert(/отключил зрителей/.test(errors(stranger)[0].message), 'зрители отключены: посторонний не войдёт');
  stranger.send({ type: 'join', roomId: 'pv-guessedroom', role: 'spectator' });
  stranger.send({ type: 'join', roomId: 'mm-fake', role: 'player' });
  await wait(() => errors(stranger).length >= 2);
  assert(/не найдена/.test(errors(stranger)[1].message), 'служебную комнату не создать вручную и не угадать');

  free.events.length = 0;
  free.send({ type: 'join', roomId, role: 'player', model: 'mock-coder' });
  await wait(() => plus.last?.status === 'live' && free.last?.status === 'live');
  assert(true, 'гость по ссылке (Free) вошёл игроком, батл начался');
  const live = await (await get(null, '/api/battles/live')).json();
  assert(!live.some((r) => r.roomId === roomId), 'приватного батла нет в списке «Идут сейчас»');

  plus.send({ type: 'prompt', text: FULL });
  free.send({ type: 'prompt', text: 'slugify, пробелы в дефис' });
  await wait(() => plus.events.some((e) => e.type === 'response_end') && free.events.some((e) => e.type === 'response_end'));
  plus.send({ type: 'submit' });
  free.send({ type: 'submit' });
  await wait(() => plus.last.status === 'finished' && plus.last.results, 20000);
  assert(plus.last.results.rated === false, 'приватный батл без рейтинга');
  const detail = await (await get(plus.cookie, `/api/battles/${plus.last.battleId}`)).json();
  assert(detail.is_private === true, 'в БД батл помечен приватным');
  const late = await user('late');
  late.send({ type: 'join', roomId, role: 'player', model: 'mock-coder' });
  await wait(() => errors(late).length);
  assert(/уже идёт или завершён/.test(errors(late)[0].message), 'в завершённую приватную комнату не войти реваншем');

  // --- статистика и тренировки Plus ---
  const st = await (await get(plus.cookie, '/api/me/stats')).json();
  assert(st.full && st.full.battles === 1 && st.full.ratedBattles === 0 && st.full.perChallenge[0].challenge === 'slugify(str)', 'Plus: подробная статистика по батлам и задачам');
  assert(st.full.hiddenPassShare === 1 && st.full.models['Mock Coder'] === 1, 'Plus: доля скрытых тестов и модели в статистике');
  for (let i = 0; i < LIMIT + 1; i++) assert((await practiceOnce(plus)) === null, `Plus: тренировка ${i + 1} (сверх лимита Free)`);

  // --- архив Pro ---
  assert((await get(plus.cookie, '/api/me/archive')).status === 403, 'Plus: архива нет');
  await post(mod.cookie, '/api/admin/tier', { handle: plus.handle, tier: 'pro' });
  const ar = await get(plus.cookie, '/api/me/archive');
  const body = await ar.json();
  assert(ar.ok && /attachment; filename="prompt-battle-archive-/.test(ar.headers.get('content-disposition')), 'Pro: архив скачивается файлом');
  const battleChain = body.chains.find((c) => c.kind === 'battle');
  assert(body.chains.length === LIMIT + 2 && battleChain.prompts[0].prompt === FULL && battleChain.prompts[0].response.includes('slugify') && battleChain.prompts[0].tests.passed === 10,
    `Pro: в архиве все цепочки (${body.chains.length}) с промптами, ответами и тестами`);
  const practices = body.chains.filter((c) => c.kind === 'practice');
  assert(practices.length === LIMIT + 1 && practices.every((c) => c.challenge === 'slugify(str)' && c.prompts[0].tests.passed === 10), 'Pro: тренировки в архиве с задачей и тестами');

  [free, plus, mod, stranger, late].forEach((c) => c.ws.close());
  console.log('SUBSCRIPTION: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
