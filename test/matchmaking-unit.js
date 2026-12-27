// Логика подбора на поддельных часах: без сервера и БД.
const { Matchmaker, pickChallenge, leagueFor, CFG } = require('../matchmaking');
const { assert } = require('./helpers');

let t = 0;
const clock = () => t;
const sec = (s) => (t += s * 1000);
const mm = () => new Matchmaker({ now: clock });
const player = (userId, rating, battlesPlayed = 10) => ({ userId, handle: userId, rating, battlesPlayed });
const ids = (pairs) => pairs.map((p) => p.map((e) => e.userId).sort().join('+')).sort();

// близкие по рейтингу сходятся сразу
let m = mm();
m.enqueue(player('a', 1500));
m.enqueue(player('b', 1550));
assert(ids(m.tick()).join() === 'a+b', 'разница 50 при диапазоне ±100: пара сразу');

// далёкие сходятся только когда расширится диапазон
m = mm();
m.enqueue(player('a', 1500));
m.enqueue(player('b', 1700));
assert(m.tick().length === 0, 'разница 200: сразу не сводим');
sec(5);
assert(m.tick().length === 0, 'через 5 с диапазон ±150: ещё нет');
assert(m.status('a').window === 150, 'статус показывает текущий диапазон ±150');
sec(5);
assert(ids(m.tick()).join() === 'a+b', 'через 10 с диапазон ±200: пара');

// через 30 секунд подходит любой
m = mm();
m.enqueue(player('a', 1000));
m.enqueue(player('b', 2000));
sec(CFG.anyoneAfterSec - 1);
assert(m.tick().length === 0, 'разница 1000: до 30 с не сводим');
sec(1);
assert(m.status('a').window === null && ids(m.tick()).join() === 'a+b', 'после 30 с подходит любой соперник');

// диапазон считается по тому, кто ждёт меньше
m = mm();
m.enqueue(player('a', 1500));
sec(20);
m.enqueue(player('b', 1750));
assert(m.tick().length === 0, 'a ждёт 20 с (±300), b только пришёл (±100): разница 250 не проходит');

// из нескольких кандидатов берётся ближайший, дольше ждущий выбирает первым
m = mm();
m.enqueue(player('old', 1500));
sec(1);
m.enqueue(player('far', 1580));
m.enqueue(player('near', 1510));
m.enqueue(player('x', 1590));
assert(ids(m.tick()).join() === 'far+x,near+old', 'ближайший по рейтингу, остальные тоже разобраны');

// новички
m = mm();
m.enqueue(player('newbie', 1200, 0));
m.enqueue(player('vet', 1210, 40));
assert(m.tick().length === 0, 'новичок не попадает на опытного сразу, даже при близком рейтинге');
m.enqueue(player('newbie2', 1250, 2));
assert(ids(m.tick()).join() === 'newbie+newbie2', 'новичок играет с новичком');
m.enqueue(player('newbie3', 1200, 1));
sec(CFG.newbieOnlySec);
assert(ids(m.tick()).join() === 'newbie3+vet', 'после 30 с новичка пускают к опытному');

// повторный матч с тем же соперником
m = mm();
m.enqueue(player('a', 1500));
m.enqueue(player('b', 1500));
m.tick();
m.enqueue(player('a', 1500));
m.enqueue(player('b', 1500));
assert(m.tick().length === 0, 'тех же двоих подряд не сводим');
m.enqueue(player('c', 1520));
assert(ids(m.tick()).join() === 'a+c', 'при другом сопернике пара собирается с ним');
m.enqueue(player('a', 1500));
sec(CFG.rematchAfterSec);
assert(ids(m.tick()).join() === 'a+b', `реванш разрешён, если оба ждут ${CFG.rematchAfterSec} с`);

// один и тот же игрок не играет сам с собой, повторная постановка не сбрасывает время ожидания
m = mm();
m.enqueue(player('a', 1500));
sec(10);
m.enqueue(player('a', 1500));
assert(m.tick().length === 0 && m.status('a').waitedSec === 10 && m.status('a').queueSize === 1, 'вторая вкладка не дублирует игрока и не сбрасывает ожидание');
assert(m.remove('a') && !m.has('a'), 'выход из очереди');

// лиги и задачи
assert(leagueFor(1200).slug === 'novice' && leagueFor(1300).slug === 'amateur' && leagueFor(1650).slug === 'pro' && leagueFor(2100).slug === 'master', 'границы лиг как в таблице leagues');
const ch = [
  { id: 'e1', difficulty: 1 }, { id: 'e2', difficulty: 1 },
  { id: 'm1', difficulty: 2 }, { id: 'h1', difficulty: 3 }, { id: 'h2', difficulty: 3 },
];
const picks = (rating, played = new Set()) => new Set(Array.from({ length: 200 }, (_, i) => pickChallenge(ch, rating, played, () => (i % 10) / 10).id));
assert([...picks(1200)].sort().join() === 'e1,e2', 'новичкам только лёгкие');
assert([...picks(1400)].sort().join() === 'e1,e2,m1', 'любителям лёгкие и средние');
assert([...picks(1600)].sort().join() === 'h1,h2,m1', 'про средние и сложные');
assert([...picks(1800)].sort().join() === 'h1,h2', 'мастерам сложные');
assert([...picks(1200, new Set(['e1']))].join() === 'e2', 'сначала задачи, которые пара ещё не решала');
assert([...picks(1200, new Set(['e1', 'e2']))].sort().join() === 'e1,e2', 'если всё решено, повторяем из своей сложности');

console.log('MATCHMAKING UNIT: все проверки пройдены');
