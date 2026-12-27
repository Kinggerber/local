// Сквозной тест: 2 игрока + зритель, батл на mock-модели до итогов и записи в БД.
// Запуск: TIME_LIMIT_SEC=30 VOTE_SEC=2 PORT=3999 node server.js & node test/e2e.js
const { HTTP, login, client: wsClient, wait, assert } = require('./helpers');
const room = 'e2e-' + Date.now();
const sfx = Date.now().toString(36);

async function client(name, role) {
  const cookie = await login(`${name}@test.local`);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: HTTP, 'content-type': 'application/json' }, body: JSON.stringify({ handle: name }) });
  const c = await wsClient(cookie);
  c.cookie = cookie;
  c.send({ type: 'join', roomId: room, role, model: 'mock-coder', challenge: 'slugify' });
  return c;
}

(async () => {
  const spec = await client('viewer-' + sfx, 'spectator');
  const alice = await client('alice-' + sfx, 'player');
  const bob = await client('bob-' + sfx, 'player');
  await wait(() => alice.last?.status === 'live');
  assert(true, 'батл стартовал при двух игроках');
  assert(spec.last.players.every((p) => /^Модель [AB]$/.test(p.model)), 'зритель не видит названия моделей');
  const ch = alice.last.challenge;
  assert(ch.slug === 'slugify' && ch.examples.length === 4 && ch.hiddenCount === 6, 'первый игрок выбрал задачу, видны 4 примера и число скрытых');
  assert(!JSON.stringify(alice.last).includes('Café'), 'скрытые тесты не уходят клиенту');

  // alice: подробный промпт сразу; bob: размытый, потом уточнение
  alice.send({ type: 'prompt', text: 'Функция slugify: нижний регистр, всё кроме латинских букв и цифр заменить дефисом, повторные дефисы схлопнуть, убрать дефисы по краям.' });
  bob.send({ type: 'prompt', text: 'Напиши slugify, пробелы заменить на дефис' });
  await wait(() => alice.events.some((e) => e.type === 'response_end') && bob.events.some((e) => e.type === 'response_end'));
  const aT = alice.events.find((e) => e.type === 'response_end').tests;
  const bT = bob.events.find((e) => e.type === 'response_end').tests;
  assert(aT.passed === aT.total, `alice прошла все тесты (${aT.passed}/${aT.total})`);
  assert(bT.passed < bT.total, `bob с размытым промптом прошёл не все (${bT.passed}/${bT.total})`);
  assert(/Скрытые тесты: \d+\/6/.test(bT.log) && !bT.log.includes('Café'), 'в логе bob только счёт скрытых тестов');
  assert(!alice.events.some((e) => e.slot === 'B'), 'игрок не видит стрим соперника');
  assert(spec.events.some((e) => e.slot === 'A' && e.type === 'delta') && spec.events.some((e) => e.slot === 'B' && e.type === 'delta'), 'зритель видит оба стрима');

  bob.send({ type: 'prompt', text: 'Ещё: нижний регистр и все символы кроме букв и цифр тоже в дефис' });
  await wait(() => bob.events.filter((e) => e.type === 'response_end').length === 2);

  spec.send({ type: 'vote', slot: 'A' });
  spec.send({ type: 'vote', slot: 'B' }); // второй голос должен игнорироваться
  await wait(() => spec.last.you.voted === 'A');
  alice.send({ type: 'submit' }); bob.send({ type: 'submit' });
  await wait(() => spec.last.status === 'judging');
  assert(spec.last.votes.A === 1 && spec.last.votes.B === 0, 'один голос на зрителя');
  await wait(() => spec.last.status === 'finished');
  const r = spec.last.results;
  console.log(JSON.stringify(r.players.map((p) => ({ name: p.name, total: +p.total.toFixed(1), it: p.iterations, delta: p.ratingDelta, model: p.model })), null, 0));
  assert(r.players[0].name === 'alice-' + sfx, 'победила alice');
  assert(r.saved, 'результат сохранён в БД');
  assert(r.rated === false && r.players.every((p) => p.ratingDelta === undefined), 'своя комната без рейтинга: защита от накрутки вторым аккаунтом');
  assert(spec.last.players.every((p) => p.model === 'Mock Coder'), 'после батла модели раскрыты');

  // --- что записалось в базу ---
  // промпты видят только участники: запрашиваем от имени alice
  const b = await (await fetch(`${HTTP}/api/battles/${spec.last.battleId}`, { headers: { cookie: alice.cookie } })).json();
  assert(b.status === 'finished', 'батл в БД со статусом finished');
  const pa = b.participants.find((p) => p.handle === 'alice-' + sfx);
  const pb = b.participants.find((p) => p.handle === 'bob-' + sfx);
  assert(pa.placement === 1 && pa.rating_delta === null && pa.final_score > 90, 'в battle_participants место и балл, рейтинг не тронут');
  assert(pb.chain.length === 2 && pb.chain[1].depth === 2, 'у bob цепочка из 2 промптов через parent_id');
  assert(pa.chain[0].passed === aT.total && pa.chain[0].response.includes('slugify'), 'ответ и test_runs сохранены');
  assert(b.votes === 1, 'голос зрителя в votes');
  const board = await (await fetch(`${HTTP}/api/leaderboard`)).json();
  const row = board.find((x) => x.handle === 'alice-' + sfx);
  assert(!row, 'батл без рейтинга не попал в таблицу рейтинга');

  // --- реванш в той же комнате открывает новый батл ---
  const carol = await client('carol-' + sfx, 'player');
  await wait(() => carol.last?.battleId && carol.last.battleId !== spec.last.battleId || carol.last?.status === 'waiting');
  assert(carol.last.status === 'waiting' && carol.last.battleId !== b.id, 'реванш: новый батл в той же комнате');

  [spec, alice, bob, carol].forEach((c) => c.ws.close());
  console.log('E2E: все проверки пройдены');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
