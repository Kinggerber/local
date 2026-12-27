// Прокачка в БД: начисление опыта и достижений одной транзакцией.
const { pool } = require('./pool');
const P = require('../progression');

const today = () => new Date().toISOString().slice(0, 10); // дни считаем по UTC

async function award(userId, game, battleId = null) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const u = (await c.query(
      `SELECT xp, win_streak, best_win_streak, day_streak, to_char(last_played, 'YYYY-MM-DD') AS last_played, games_total, battles_total
       FROM users WHERE id = $1 FOR UPDATE`,
      [userId],
    )).rows[0];
    const have = new Set((await c.query('SELECT code FROM user_achievements WHERE user_id = $1', [userId])).rows.map((r) => r.code));
    const r = P.applyGame(game, {
      xp: u.xp, winStreak: u.win_streak, bestWinStreak: u.best_win_streak, dayStreak: u.day_streak,
      lastPlayed: u.last_played, gamesTotal: u.games_total, battlesTotal: u.battles_total, achievements: have,
    }, today());
    const a = r.after;
    await c.query(
      `UPDATE users SET xp = $2, win_streak = $3, best_win_streak = $4, day_streak = $5, last_played = $6,
         games_total = $7, battles_total = $8 WHERE id = $1`,
      [userId, a.xp, a.winStreak, a.bestWinStreak, a.dayStreak, a.lastPlayed, a.gamesTotal, a.battlesTotal],
    );
    for (const ach of r.newAchievements) {
      await c.query('INSERT INTO user_achievements (user_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, ach.code]);
    }
    await c.query('INSERT INTO xp_events (user_id, amount, reason, battle_id) VALUES ($1, $2, $3, $4)',
      [userId, r.gained, r.breakdown.map((b) => b.label).join(', '), battleId]);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

// Профиль прокачки: уровень, звание, полоска опыта, серии, все достижения (полученные и нет)
async function profile(userId) {
  const u = (await pool.query(
    'SELECT xp, win_streak, best_win_streak, day_streak, games_total, battles_total FROM users WHERE id = $1', [userId],
  )).rows[0];
  if (!u) return null;
  const earned = new Map((await pool.query('SELECT code, earned_at FROM user_achievements WHERE user_id = $1', [userId])).rows.map((r) => [r.code, r.earned_at]));
  const pr = P.levelProgress(u.xp);
  return {
    ...pr,
    title: P.titleFor(pr.level),
    winStreak: u.win_streak,
    bestWinStreak: u.best_win_streak,
    dayStreak: u.day_streak,
    games: u.games_total,
    achievements: P.ACHIEVEMENTS.map(({ test, ...a }) => ({ ...a, earnedAt: earned.get(a.code) || null })),
  };
}

// Уровни нескольких игроков (для арены и таблиц)
async function levels(userIds) {
  const r = await pool.query('SELECT id, xp FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  return Object.fromEntries(r.rows.map((x) => {
    const level = P.levelFor(x.xp);
    return [x.id, { level, title: P.titleFor(level) }];
  }));
}

module.exports = { award, profile, levels, today };
