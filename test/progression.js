// Прокачка и реакции на настоящем сервере.
const { HTTP, ORIGIN, login, client, wait, assert } = require('./helpers');

const sfx = Date.now().toString(36);
const FULL = 'Функция slugify: нижний регистр, всё кроме латинских букв и цифр заменить дефисом, повторные дефисы схлопнуть, убрать дефисы по краям.';
const ev = (c, t) => c.events.filter((e) => e.type === t);

async function user(name) {
  const cookie = await login(`${name}-${sfx}@test.local`);
  await fetch(`${HTTP}/api/me`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ handle: `${name}-${sfx}` }) });
  const c = await client(cookie);
  c.cookie = cookie;
  return c;
}
const progress = async (c) => (await fetch(`${HTTP}/api/me/progress`, { headers: { cookie: c.cookie } })).json();

(async () => {
  // --- тренировка: первая игра дня ---
  const a = await user('pga');
  let pr = await progress(a);
  assert(pr.level === 1 && pr.xp === 0 && pr.title === 'Начинающий' && pr.achievements.length >= 10 && pr.achievements.every((x) => !x.earnedAt), 'новый игрок: 1 уровень, все достижения закрыты');
  a.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => a.last?.practice && a.last.status === 'live');
  a.send({ type: 'prompt', text: FULL });
  await wait(() => ev(a, 'response_end').length);
  a.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results);
  const p1 = a.last.results.players[0].progress;
  assert(p1 && p1.gained > 0 && p1.breakdown.some((b) => /первая игра дня/.test(b.label)), `тренировка: +${p1?.gained} опыта, бонус первой игры дня`);
  assert(p1.newAchievements.map((x) => x.code).sort().join() === 'first_game,first_try,hidden_master', `достижения за тренировку: ${p1.newAchievements.map((x) => x.title).join(', ')}`);
  pr = await progress(a);
  assert(pr.xp === p1.gained && pr.dayStreak === 1 && pr.achievements.filter((x) => x.earnedAt).length === 3, 'опыт и достижения сохранены в профиле');

  // --- батл: победитель, проигравший, игрок без промптов ---
  const b = await user('pgb');
  const room = 'pg-' + sfx;
  a.events.length = 0;
  a.send({ type: 'join', roomId: room, role: 'player', model: 'mock-coder', challenge: 'slugify' });
  b.send({ type: 'join', roomId: room, role: 'player', model: 'mock-coder' });
  await wait(() => a.last?.roomId === room && a.last.status === 'live');
  await wait(() => a.last.players.every((p) => p.level), 5000);
  assert(a.last.players.find((p) => p.slot === 'A').level === pr.level && a.last.players[0].title, 'на арене видны уровень и звание игроков');

  // реакции
  const viewer = await client(null);
  viewer.send({ type: 'join', roomId: room, role: 'spectator' });
  await wait(() => viewer.last?.roomId === room);
  viewer.send({ type: 'react', emoji: '🔥' });
  await wait(() => ev(a, 'reaction').length && ev(b, 'reaction').length);
  assert(ev(a, 'reaction')[0].emoji === '🔥' && ev(a, 'reaction')[0].from === null, 'реакция зрителя видна игрокам');
  a.send({ type: 'react', emoji: '👏' });
  await wait(() => ev(viewer, 'reaction').some((r) => r.from === 'A'));
  assert(true, 'реакция игрока видна зрителю, помечена его слотом');
  viewer.send({ type: 'react', emoji: 'привет всем' });
  viewer.send({ type: 'react', emoji: '<img src=x>' });
  for (let i = 0; i < 10; i++) viewer.send({ type: 'react', emoji: '😂' });
  await new Promise((r) => setTimeout(r, 600));
  const got = ev(a, 'reaction').filter((r) => r.from === null);
  assert(got.every((r) => ['🔥', '😂'].includes(r.emoji)), 'текст и HTML вместо эмодзи не проходят');
  assert(got.filter((r) => r.emoji === '😂').length === 4, `не больше 5 реакций за 3 секунды (прошло ${got.length})`);

  a.send({ type: 'prompt', text: FULL });
  await wait(() => ev(a, 'response_end').length);
  a.send({ type: 'submit' });
  b.send({ type: 'submit' }); // без промптов сдать нельзя: сервер это игнорирует
  b.send({ type: 'prompt', text: 'slugify, пробелы в дефис' });
  await wait(() => ev(b, 'response_end').length);
  b.send({ type: 'submit' });
  await wait(() => a.last.status === 'finished' && a.last.results, 20000);
  const ra = a.last.results.players.find((p) => p.slot === 'A');
  const rb = a.last.results.players.find((p) => p.slot === 'B');
  assert(ra.result === 'win' && rb.result === 'loss', 'итог: победа и поражение');
  assert(ra.progress.breakdown[0].label === 'победа' && ra.progress.newAchievements.some((x) => x.code === 'first_win'), `победителю: +${ra.progress.gained} опыта и «Первая победа»`);
  assert(rb.progress.breakdown[0].label === 'батл' && rb.progress.gained === 40, 'проигравшему тоже опыт: 20 × 2 за первую игру дня');
  assert(!ra.progress.breakdown.some((x) => /первая игра дня/.test(x.label)), 'второй раз за день бонуса нет');

  const board = await (await fetch(`${HTTP}/api/leaderboard`)).json();
  assert(board.every((x) => x.level >= 1 && x.title), 'в таблице рейтинга уровень и звание');

  // игрок без промптов опыта не получает
  const c = await user('pgc');
  c.send({ type: 'practice', model: 'mock-coder', challenge: 'slugify' });
  await wait(() => c.last?.practice && c.last.status === 'live');
  c.send({ type: 'abandon' });
  await wait(() => ev(c, 'abandoned').length);
  assert((await progress(c)).xp === 0, 'пустая тренировка опыта не даёт');

  [a, b, c, viewer].forEach((x) => x.ws.close());
  console.log('PROGRESSION: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
