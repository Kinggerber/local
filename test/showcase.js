// Витрина и форки на настоящем сервере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const FULL = 'Функция slugify: нижний регистр, всё кроме латинских букв и цифр заменить дефисом, повторные дефисы схлопнуть, убрать дефисы по краям.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function user(name, email = `${name}-${sfx}@test.local`) {
  const cookie = await login(email);
  await post(cookie, '/api/me', { handle: `${name}-${sfx}` });
  const c = await client(cookie);
  c.cookie = cookie;
  return c;
}
function post(cookie, url, body = {}, origin = ORIGIN) {
  return fetch(HTTP + url, { method: 'POST', headers: { cookie, ...(origin ? { origin } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body) });
}
const get = async (url, cookie) => (await fetch(HTTP + url, { headers: cookie ? { cookie } : {} })).json();
const responses = (c) => c.events.filter((e) => e.type === 'response_end').length;

async function waitStatus(cookie, id, status) {
  for (let i = 0; i < 120; i++) {
    const row = (await get('/api/me/showcase', cookie)).find((x) => x.id === id);
    if (row?.status === status) return row;
    await sleep(250);
  }
  throw new Error(`статус ${status} не дождались для ${id}`);
}

// Тренировка: промпты по очереди, затем «Сдать»
async function practice(c, prompts, extra = {}) {
  c.events.length = 0;
  c.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify', ...extra });
  await wait(() => c.last?.practice && c.last.status === 'live');
  for (let i = 0; i < prompts.length; i++) {
    c.send({ type: 'prompt', text: prompts[i] });
    await wait(() => responses(c) === i + 1);
  }
  c.send({ type: 'submit' });
  await wait(() => c.last.status === 'finished' && c.last.results);
  return c.last;
}

(async () => {
  // --- батл: alice с полным промптом, bob с размытым ---
  const room = 'sc-' + sfx;
  const alice = await user('alice');
  const bob = await user('bob');
  for (const c of [alice, bob]) c.send({ type: 'join', roomId: room, role: 'player', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => alice.last?.status === 'live');
  alice.send({ type: 'prompt', text: FULL });
  bob.send({ type: 'prompt', text: 'slugify, пробелы в дефис' });
  await wait(() => responses(alice) && responses(bob));
  alice.send({ type: 'submit' });
  bob.send({ type: 'submit' });
  await wait(() => alice.last.status === 'finished' && bob.last.status === 'finished', 20000);
  const offer = alice.last.you.showcaseOffer;
  assert(offer && !bob.last.you.showcaseOffer, 'после батла публикацию предложили только тому, кто прошёл все тесты');
  const battleId = alice.last.battleId;

  // --- приватность записи батла ---
  const stranger = await get(`/api/battles/${battleId}`);
  const own = await get(`/api/battles/${battleId}`, alice.cookie);
  assert(stranger.participants.every((p) => p.chain.every((x) => x.prompt === null && x.hidden)), 'посторонний не видит промпты батла');
  assert(own.participants.some((p) => p.chain.some((x) => x.prompt === FULL)), 'участник видит промпты своего батла');

  // --- согласие: только автор и только со своего сайта ---
  assert((await post(bob.cookie, `/api/showcase/${offer}/consent`)).status === 403, 'чужой ответ опубликовать нельзя');
  assert((await post(alice.cookie, `/api/showcase/${offer}/consent`, {}, null)).status === 403, 'согласие без Origin отклонено');
  assert((await get('/api/showcase')).length === 0, 'без согласия витрина пуста');
  assert((await post(alice.cookie, `/api/showcase/${offer}/consent`)).status === 202, 'автор дал согласие, началась проверка');
  const pub = await waitStatus(alice.cookie, offer, 'published');
  assert(pub.reruns_passed === 3 && pub.reruns_total === 3 && pub.reliability === 1, 'повторные запуски 3/3, опубликовано');

  let list = await get('/api/showcase');
  const entry = list.find((e) => e.id === offer);
  assert(entry && entry.prompts.join() === FULL && entry.response.includes('function slugify') && entry.passed === entry.total, 'в витрине промпт, ответ и тесты');
  const afterPub = await get(`/api/battles/${battleId}`);
  const visible = afterPub.participants.map((p) => p.chain[0].prompt);
  assert(visible.includes(FULL) && visible.includes(null), 'после публикации видна цепочка alice, но не bob');

  // --- тренировка dave: 2 итерации, публикация ---
  const dave = await user('dave');
  const st = await practice(dave, ['slugify, пробелы в дефис', FULL]);
  const daveOffer = st.you.showcaseOffer;
  assert(st.results.practice && st.results.players[0].iterations === 2 && daveOffer, 'тренировка: 2 итерации, ответ стал кандидатом');
  const daveScore = st.results.players[0].total;
  await post(dave.cookie, `/api/showcase/${daveOffer}/consent`);
  await waitStatus(dave.cookie, daveOffer, 'published');

  // --- в тренировку нельзя зайти чужому ---
  const peek = await user('peek');
  dave.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => dave.last?.status === 'live' && dave.last.practice);
  peek.send({ type: 'join', roomId: dave.last.roomId, role: 'spectator' });
  await wait(() => peek.events.some((e) => e.type === 'error'));
  assert(/тренировка/.test(peek.events.find((e) => e.type === 'error').message), 'чужая тренировка закрыта для зрителей');
  dave.send({ type: 'submit' });

  // --- erin дорабатывает запись dave одним промптом ---
  const erin = await user('erin');
  erin.send({ type: 'practice', model: 'mock-coder', fork: daveOffer });
  await wait(() => erin.last?.practice && erin.last.status === 'live');
  assert(erin.last.fork.prefill === FULL && erin.last.challenge.slug === 'slugify', 'форк: задача и последний промпт оригинала подставлены');
  erin.send({ type: 'prompt', text: erin.last.fork.prefill });
  await wait(() => responses(erin) === 1);
  erin.send({ type: 'submit' });
  await wait(() => erin.last.status === 'finished' && erin.last.results);
  const fr = erin.last.results.fork;
  assert(fr && fr.improved && erin.last.results.players[0].total > daveScore, `доработка лучше оригинала (${erin.last.results.players[0].total.toFixed(1)} > ${daveScore.toFixed(1)})`);

  let tree = (await get(`/api/showcase/${daveOffer}`)).tree;
  assert(tree.length === 1 && tree[0].improved && tree[0].handle === `erin-${sfx}` && !tree[0].prompts, 'в дереве доработка erin, её текст скрыт, пока она не опубликует');
  const erinOffer = erin.last.you.showcaseOffer;
  await post(erin.cookie, `/api/showcase/${erinOffer}/consent`);
  await waitStatus(erin.cookie, erinOffer, 'published');
  tree = (await get(`/api/showcase/${daveOffer}`)).tree;
  assert(tree[0].prompts?.join() === FULL && tree[0].publishedId === erinOffer, 'после публикации доработки её промпт виден в дереве');
  const daveEntry = (await get('/api/showcase')).find((e) => e.id === daveOffer);
  assert(daveEntry.forks === 1 && daveEntry.improvements === 1, 'у записи счётчики доработок и улучшений');

  // --- снятие автором ---
  assert((await post(bob.cookie, `/api/showcase/${daveOffer}/withdraw`)).status === 403, 'чужую запись снять нельзя');
  assert((await post(dave.cookie, `/api/showcase/${daveOffer}/withdraw`)).ok, 'автор снял запись');
  list = await get('/api/showcase');
  assert(!list.some((e) => e.id === daveOffer), 'снятой записи нет в витрине');

  // --- модерация ---
  assert((await post(alice.cookie, `/api/showcase/${offer}/hide`)).status === 403, 'скрывать может только модератор');
  const mod = await user('mod', process.env.TEST_ADMIN_EMAIL || 'moderator@test.local');
  assert((await post(mod.cookie, `/api/showcase/${offer}/hide`)).ok, 'модератор скрыл запись');
  assert(!(await get('/api/showcase')).some((e) => e.id === offer), 'скрытой записи нет в витрине');
  assert((await post(alice.cookie, `/api/showcase/${offer}/consent`)).status === 403, 'скрытое модератором автор заново не опубликует');
  const hiddenBattle = await get(`/api/battles/${battleId}`);
  assert(hiddenBattle.participants.every((p) => p.chain[0].prompt === null), 'после скрытия промпты снова не видны посторонним');

  [alice, bob, dave, peek, erin, mod].forEach((c) => c.ws.close());
  console.log('SHOWCASE: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
