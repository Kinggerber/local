// Забытая вкладка: незавершённая тренировка или ожидание в комнате не блокируют игрока намертво.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const ev = (c, t) => c.events.filter((e) => e.type === t);

(async () => {
  const cookie = await login(`tabs-${sfx}@test.local`);
  const oldTab = await client(cookie);
  oldTab.send({ type: 'practice', model: 'mock-coder', challenge: 'free-coffee-shop' });
  await wait(() => oldTab.last?.practice && oldTab.last.status === 'live');
  const practiceRoom = oldTab.last.roomId;

  // новая вкладка того же игрока
  const tab = await client(cookie);
  tab.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => ev(tab, 'error').length);
  const e = ev(tab, 'error')[0];
  assert(/уже идёт тренировка, возможно в другой вкладке/.test(e.message) && e.busy.roomId === practiceRoom && e.busy.canAbandon,
    'вторая вкладка: понятно, что идёт тренировка, можно вернуться или завершить');

  // «Вернуться»: новая вкладка подхватывает ту же тренировку
  tab.send({ type: 'join', roomId: practiceRoom, role: 'player', model: 'mock-coder' });
  await wait(() => tab.last?.roomId === practiceRoom && tab.last.you.role === 'player');
  assert(tab.last.challenge.slug === 'free-coffee-shop', '«Вернуться»: та же тренировка открылась в новой вкладке');

  // «Завершить»: тренировка закрывается, можно начать новую
  tab.send({ type: 'abandon' });
  await wait(() => ev(tab, 'abandoned').length);
  tab.events.length = 0;
  tab.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => tab.last?.practice && tab.last.status === 'live' && tab.last.roomId !== practiceRoom);
  assert(tab.last.challenge.slug === 'slugify', '«Завершить»: старая тренировка закрыта, новая началась');
  tab.send({ type: 'abandon' });
  await wait(() => ev(tab, 'abandoned').length);

  // ожидание соперника в комнате тоже можно бросить
  tab.events.length = 0;
  tab.send({ type: 'join', roomId: 'tabs-room-' + sfx, role: 'player', model: 'mock-coder' });
  await wait(() => tab.last?.status === 'waiting');
  const other = await client(cookie);
  other.send({ type: 'queue', model: 'mock-coder', mode: 'tests' });
  await wait(() => ev(other, 'error').length);
  assert(/ждёте соперника/.test(ev(other, 'error')[0].message) && ev(other, 'error')[0].busy.canAbandon, 'ожидание в комнате: можно завершить');
  other.send({ type: 'abandon' });
  await wait(() => ev(other, 'abandoned').length);
  const live = await (await fetch(`${HTTP}/metrics`)).json();
  assert(!live.rooms.some((r) => r.id === 'tabs-room-' + sfx), 'пустая комната удалена');

  [oldTab, tab, other].forEach((c) => c.ws.close());
  console.log('TABS: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
