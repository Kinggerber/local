// Подбор соперника на настоящем сервере: очередь, пара, комната, статус, выход, защита.
const { HTTP, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
async function player(name) {
  const cookie = await login(`${name}-${sfx}@test.local`);
  const c = await client(cookie);
  c.cookie = cookie;
  return c;
}
const ev = (c, type) => c.events.filter((e) => e.type === type);

(async () => {
  // без входа в очередь не встать
  const anon = await client(null);
  anon.send({ type: 'queue', model: 'mock-coder' });
  await wait(() => ev(anon, 'error').length);
  assert(ev(anon, 'error')[0].source === 'queue' && /Войдите/.test(ev(anon, 'error')[0].message), 'без входа искать батл нельзя');

  // двое новичков встают в очередь и попадают в одну комнату
  const a = await player('mma');
  const b = await player('mmb');
  const models = (await (await fetch(`${HTTP}/api/models`)).json()).map((m) => m.key);
  const aModel = models.includes('test-gpt') ? 'test-gpt' : 'mock-coder'; // разные модели, если подключены поддельные провайдеры
  a.send({ type: 'queue', model: aModel });
  await wait(() => ev(a, 'queue_status').some((s) => s.inQueue));
  assert(ev(a, 'queue_status')[0].queueSize >= 1 && ev(a, 'queue_status')[0].window === 100, 'в очереди: статус с диапазоном ±100');
  b.send({ type: 'queue', model: 'mock-coder' });
  await wait(() => ev(a, 'matched').length && ev(b, 'matched').length, 5000);
  const roomId = ev(a, 'matched')[0].roomId;
  assert(roomId === ev(b, 'matched')[0].roomId && roomId.startsWith('mm-'), 'пара собрана в одну комнату');
  assert(ev(a, 'matched')[0].league === 'novice', 'лига пары: новички');
  await wait(() => a.last?.status === 'live' && b.last?.status === 'live');
  assert(a.last.you.slot !== b.last.you.slot, 'батл стартовал сам, у игроков разные слоты');
  assert(a.last.challenge.difficulty === 1, `новичкам досталась лёгкая задача (${a.last.challenge.slug})`);

  // второй раз в очередь, пока идёт батл, нельзя
  a.send({ type: 'queue', model: 'mock-coder' });
  await wait(() => ev(a, 'error').length);
  const busyErr = ev(a, 'error')[0];
  assert(/уже идёт батл/.test(busyErr.message) && busyErr.busy.roomId === roomId && !busyErr.busy.canAbandon, 'во время батла в очередь не встать; идущий батл бросить нельзя, можно вернуться');

  // идущий батл виден в списке и его можно смотреть
  const live = await (await fetch(`${HTTP}/api/battles/live`)).json();
  const row = live.find((r) => r.roomId === roomId);
  assert(row && row.players.length === 2 && row.status === 'live', 'батл в списке «Идут сейчас»');
  const viewer = await client(null);
  viewer.send({ type: 'join', roomId, role: 'spectator' });
  await wait(() => viewer.last?.roomId === roomId);
  assert(viewer.last.status === 'live' && viewer.last.players.every((p) => /^Модель/.test(p.model)), 'зритель смотрит батл из списка');

  // доигрываем: рейтинговый батл меняет рейтинг, лигу и рейтинг моделей
  const fn = a.last.challenge.title.split('(')[0];
  a.send({ type: 'prompt', text: `Напиши ${fn} строго по условию задачи` });
  b.send({ type: 'prompt', text: 'сделай функцию' });
  await wait(() => a.events.some((x) => x.type === 'response_end') && b.events.some((x) => x.type === 'response_end'));
  a.send({ type: 'submit' });
  b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results, 20000);
  const res = a.last.results;
  const ra = res.players.find((p) => p.slot === a.last.you.slot);
  assert(res.rated && ra.ratingDelta !== 0 && ra.rating === 1200 + ra.ratingDelta && ra.league === 'novice', `батл из подбора рейтинговый (${ra.ratingDelta > 0 ? '+' : ''}${ra.ratingDelta}, лига ${ra.league})`);
  assert(!ra.leagueChange, 'первая лига после первого батла не считается повышением');
  const lg = await (await fetch(`${HTTP}/api/me/league`, { headers: { cookie: a.cookie } })).json();
  assert(lg.battles === 1 && lg.league.slug === 'novice' && lg.next.slug === 'amateur' && lg.next.need === 1300 - lg.rating, `статус лиги: до «Любителя» ${lg.next.need} очков`);
  const mb = await (await fetch(`${HTTP}/api/models/leaderboard`)).json();
  if (aModel === 'test-gpt') {
    const gpt = mb.find((m) => m.model_key === 'test-gpt');
    const mock = mb.find((m) => m.model_key === 'mock-coder');
    assert(gpt && mock && gpt.games === 1 && gpt.rating + mock.rating === 2400 && gpt.rating > 1200, `рейтинг моделей: GPT ${gpt.rating}, Mock ${mock.rating}`);
  } else console.log('   (поддельные провайдеры не подключены, рейтинг моделей не проверен)');
  const novices = await (await fetch(`${HTTP}/api/leaderboard?league=novice`)).json();
  const pros = await (await fetch(`${HTTP}/api/leaderboard?league=pro`)).json();
  assert(novices.some((x) => x.handle.startsWith('mma-')) && !pros.length, 'таблица рейтинга фильтруется по лиге');

  // игрок в одиночку ждёт, видит растущее время, выходит из очереди
  const c = await player('mmc');
  c.send({ type: 'queue', model: 'mock-coder' });
  await wait(() => ev(c, 'queue_status').some((s) => s.waitedSec >= 2), 6000);
  const st = ev(c, 'queue_status').at(-1);
  assert(st.inQueue && st.waitedSec >= 2 && st.window > 100, `статус обновляется каждую секунду (ждёт ${st.waitedSec} с, диапазон ±${st.window})`);
  c.send({ type: 'queue_leave' });
  await wait(() => ev(c, 'queue_status').at(-1).inQueue === false);
  const m1 = await (await fetch(`${HTTP}/metrics`)).json();
  assert(m1.queue === 0, 'после отмены очередь пуста');

  // закрыл вкладку в очереди: его не подберут
  const d = await player('mmd');
  d.send({ type: 'queue', model: 'mock-coder' });
  await wait(() => ev(d, 'queue_status').length);
  d.ws.close();
  await new Promise((r) => setTimeout(r, 300));
  const e = await player('mme');
  e.send({ type: 'queue', model: 'mock-coder' });
  await new Promise((r) => setTimeout(r, 2500));
  assert(!ev(e, 'matched').length && ev(e, 'queue_status').at(-1).queueSize === 1, 'закрытая вкладка выбывает из очереди');

  // ручная комната убирает из очереди
  e.send({ type: 'join', roomId: 'manual-' + sfx, role: 'player', model: 'mock-coder' });
  await wait(() => e.last?.roomId === 'manual-' + sfx);
  const m2 = await (await fetch(`${HTTP}/metrics`)).json();
  assert(m2.queue === 0, 'вход в ручную комнату убирает из очереди');

  [anon, a, b, viewer, c, e].forEach((x) => x.ws.close());
  console.log('MATCHMAKING: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
