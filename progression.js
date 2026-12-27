// Прокачка игрока: опыт, уровни, звания, серии, достижения.
// Только статус и украшения: на результат батла это не влияет, иначе новички проигрывали бы
// не потому, что хуже промптят. Чистые функции: всё проверяется в test/progression-unit.js.

// Опыт за игру. Проигрыш тоже даёт опыт: играть должно быть выгодно всегда.
const XP = {
  win: 50,
  draw: 30,
  loss: 20,
  practiceBase: 10,
  allTests: 10, // все тесты, включая скрытые
  firstTry: 15, // всё решено с первого промпта
  dailyBonusMultiplier: 2, // первая игра за день
};

// Уровень L требует 50 * L * (L + 1) опыта: 100, 300, 600, 1000, 1500 ...
const xpForLevel = (level) => 50 * level * (level + 1);

function levelFor(xp) {
  let level = 0;
  while (xp >= xpForLevel(level + 1)) level++;
  return level + 1; // уровни с 1
}

function levelProgress(xp) {
  const level = levelFor(xp);
  const from = level === 1 ? 0 : xpForLevel(level - 1);
  const to = xpForLevel(level);
  return { level, xp, from, to, share: (xp - from) / (to - from) };
}

const TITLES = [
  [1, 'Начинающий'],
  [3, 'Практик'],
  [6, 'Специалист'],
  [10, 'Эксперт'],
  [15, 'Ведущий эксперт'],
  [25, 'Мастер'],
];
const titleFor = (level) => TITLES.filter(([l]) => level >= l).pop()[1];

// Достижения: код, название, условие. ctx — что произошло в этой игре и итоги игрока после неё.
const ACHIEVEMENTS = [
  { code: 'first_game', title: 'Первый батл', icon: '👣', desc: 'Сыграть первую игру', test: (c) => c.gamesTotal >= 1 },
  { code: 'first_win', title: 'Первая победа', icon: '🥇', desc: 'Выиграть батл', test: (c) => c.result === 'win' },
  { code: 'first_try', title: 'С первого раза', icon: '🎯', desc: 'Пройти все тесты с первого промпта', test: (c) => c.allTests && c.iterations === 1 },
  { code: 'hidden_master', title: 'Скрытые тесты', icon: '🕵️', desc: 'Пройти все скрытые тесты', test: (c) => c.hiddenAll },
  { code: 'designer', title: 'Дизайнер', icon: '🎨', desc: 'Получить от судьи 90+ в свободной теме', test: (c) => c.judge !== null && c.judge >= 90 },
  { code: 'streak3', title: '3 победы подряд', icon: '🔥', desc: '3 победы подряд', test: (c) => c.winStreak >= 3 },
  { code: 'streak5', title: '5 побед подряд', icon: '⚡', desc: '5 побед подряд', test: (c) => c.winStreak >= 5 },
  { code: 'veteran', title: '10 батлов', icon: '🛡️', desc: 'Сыграть 10 батлов', test: (c) => c.battlesTotal >= 10 },
  { code: 'week', title: '7 дней подряд', icon: '📅', desc: 'Играть 7 дней подряд', test: (c) => c.dayStreak >= 7 },
  { code: 'level5', title: 'Уровень 5', icon: '⭐', desc: 'Достичь 5 уровня', test: (c) => c.level >= 5 },
  { code: 'level10', title: 'Уровень 10', icon: '👑', desc: 'Достичь 10 уровня', test: (c) => c.level >= 10 },
];

// Дни подряд: вчера играл — серия +1, сегодня уже играл — без изменений, иначе с начала
function nextDayStreak(lastPlayed, today, current) {
  if (!lastPlayed) return 1;
  const days = Math.round((Date.parse(today) - Date.parse(lastPlayed)) / 86400000);
  if (days <= 0) return current || 1;
  if (days === 1) return (current || 0) + 1;
  return 1;
}

// Итог одной игры для игрока.
// game: { kind: 'battle'|'practice', result: 'win'|'draw'|'loss'|null, tests, iterations, judge, score }
// before: { xp, winStreak, bestWinStreak, dayStreak, lastPlayed, gamesTotal, battlesTotal, achievements: Set }
function applyGame(game, before, today) {
  const firstToday = before.lastPlayed !== today;
  const allTests = !!game.tests && game.tests.passed === game.tests.total;
  const hiddenAll = !!game.tests && game.tests.hiddenTotal > 0 && game.tests.hiddenPassed === game.tests.hiddenTotal;

  const parts = [];
  if (game.kind === 'battle') parts.push([XP[game.result] ?? XP.loss, game.result === 'win' ? 'победа' : game.result === 'draw' ? 'ничья' : 'батл']);
  else parts.push([XP.practiceBase + Math.round((game.score || 0) / 10), 'тренировка']);
  if (allTests) parts.push([XP.allTests, 'все тесты']);
  if (allTests && game.iterations === 1) parts.push([XP.firstTry, 'с первого раза']);
  let gained = parts.reduce((a, [n]) => a + n, 0);
  if (firstToday) {
    gained *= XP.dailyBonusMultiplier;
    parts.push([null, 'первая игра дня ×2']);
  }

  const winStreak = game.kind !== 'battle' ? before.winStreak : game.result === 'win' ? before.winStreak + 1 : 0;
  const after = {
    xp: before.xp + gained,
    winStreak,
    bestWinStreak: Math.max(before.bestWinStreak, winStreak),
    dayStreak: nextDayStreak(before.lastPlayed, today, before.dayStreak),
    lastPlayed: today,
    gamesTotal: before.gamesTotal + 1,
    battlesTotal: before.battlesTotal + (game.kind === 'battle' ? 1 : 0),
  };
  const levelBefore = levelFor(before.xp);
  const levelAfter = levelFor(after.xp);
  const ctx = { ...game, ...after, allTests, hiddenAll, level: levelAfter, judge: game.judge ?? null, result: game.result };
  const newAchievements = ACHIEVEMENTS.filter((a) => !before.achievements.has(a.code) && a.test(ctx)).map(({ test, ...a }) => a);

  return {
    gained,
    breakdown: parts.map(([n, label]) => ({ xp: n, label })),
    after,
    levelBefore,
    levelAfter,
    leveledUp: levelAfter > levelBefore,
    title: titleFor(levelAfter),
    progress: levelProgress(after.xp),
    newAchievements,
  };
}

module.exports = { XP, xpForLevel, levelFor, levelProgress, titleFor, TITLES, ACHIEVEMENTS, nextDayStreak, applyGame };
