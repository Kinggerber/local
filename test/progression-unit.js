// Прокачка без сервера: опыт, уровни, звания, серии, достижения.
const P = require('../progression');
const { assert } = require('./helpers');

const fresh = () => ({ xp: 0, winStreak: 0, bestWinStreak: 0, dayStreak: 0, lastPlayed: null, gamesTotal: 0, battlesTotal: 0, achievements: new Set() });
const tests = (passed, total, hp = 0, ht = 0) => ({ passed, total, hiddenPassed: hp, hiddenTotal: ht });

assert(P.levelFor(0) === 1 && P.levelFor(99) === 1 && P.levelFor(100) === 2 && P.levelFor(300) === 3 && P.levelFor(299) === 2, 'уровни: 100, 300, 600 опыта');
assert(P.titleFor(1) === 'Начинающий' && P.titleFor(3) === 'Практик' && P.titleFor(10) === 'Эксперт' && P.titleFor(40) === 'Мастер', 'звания по уровню');
const pr = P.levelProgress(200);
assert(pr.level === 2 && pr.from === 100 && pr.to === 300 && pr.share === 0.5, 'прогресс внутри уровня для полоски');

// первая победа в день: удвоение, достижения
let r = P.applyGame({ kind: 'battle', result: 'win', tests: tests(10, 10, 6, 6), iterations: 1 }, fresh(), '2026-11-26');
assert(r.gained === (50 + 10 + 15) * 2, `победа с первого раза в первый раз за день: ${r.gained} опыта`);
assert(r.leveledUp && r.levelAfter === 2, 'новый уровень');
const codes = r.newAchievements.map((a) => a.code).sort().join();
assert(codes === 'first_game,first_try,first_win,hidden_master', `достижения: ${codes}`);
assert(r.newAchievements.every((a) => !('test' in a) && a.title && a.icon), 'достижения без внутренней логики, с названием и значком');

// вторая игра того же дня: без бонуса, достижения не повторяются
const s1 = { ...r.after, achievements: new Set(r.newAchievements.map((a) => a.code)) };
r = P.applyGame({ kind: 'battle', result: 'loss', tests: tests(3, 10), iterations: 2 }, s1, '2026-11-26');
assert(r.gained === 20 && r.newAchievements.length === 0 && r.after.winStreak === 0, 'проигрыш даёт 20 опыта и сбрасывает серию побед');

// серии побед
let st = { ...fresh(), lastPlayed: '2026-11-26', achievements: new Set(['first_game', 'first_win']) };
for (let i = 0; i < 3; i++) {
  r = P.applyGame({ kind: 'battle', result: 'win', tests: null, iterations: 2 }, st, '2026-11-26');
  st = { ...r.after, achievements: new Set([...st.achievements, ...r.newAchievements.map((a) => a.code)]) };
}
assert(st.winStreak === 3 && st.achievements.has('streak3') && !st.achievements.has('streak5'), 'три победы подряд: «Серия»');
r = P.applyGame({ kind: 'practice', result: null, tests: null, iterations: 1, score: 80 }, st, '2026-11-26');
assert(r.after.winStreak === 3 && r.gained === 18, 'тренировка не сбрасывает серию побед и даёт 10 + балл/10');

// дни подряд
assert(P.nextDayStreak('2026-11-25', '2026-11-26', 4) === 5, 'вчера играл: серия дней +1');
assert(P.nextDayStreak('2026-11-26', '2026-11-26', 4) === 4, 'сегодня уже играл: без изменений');
assert(P.nextDayStreak('2026-11-20', '2026-11-26', 4) === 1, 'пропуск: серия с начала');

// свободная тема
r = P.applyGame({ kind: 'practice', result: null, tests: null, iterations: 1, judge: 92, score: 90 }, { ...fresh(), lastPlayed: '2026-11-26' }, '2026-11-26');
assert(r.newAchievements.some((a) => a.code === 'designer'), 'судья 90+: «Дизайнер»');

console.log('PROGRESSION UNIT: все проверки пройдены');
