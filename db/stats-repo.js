// Статистика игрока, архив промптов, тарифы.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

// Сколько тренировок начато сегодня: тренировка = цепочка промптов без батла
async function practiceSessionsToday(userId) {
  const r = await q(
    `SELECT count(*)::int AS n FROM prompts
     WHERE author_id = $1 AND battle_id IS NULL AND parent_id IS NULL AND created_at >= date_trunc('day', now())`,
    [userId],
  );
  return r.rows[0].n;
}

async function fullStats(userId) {
  const battles = (await q(
    `SELECT b.id, b.finished_at, c.title AS challenge, c.slug, bp.final_score::float AS score, bp.placement,
            bp.rating_delta::float AS rating_delta, m.display_name AS model,
            (SELECT count(*) FROM battle_participants x WHERE x.battle_id = b.id) AS players
     FROM battle_participants bp
     JOIN battles b ON b.id = bp.battle_id AND b.status = 'finished'
     JOIN challenges c ON c.id = b.challenge_id
     JOIN ai_models m ON m.id = bp.model_id
     WHERE bp.user_id = $1 ORDER BY b.finished_at`,
    [userId],
  )).rows;

  const rated = battles.filter((b) => b.rating_delta !== null);
  const wins = battles.filter((b) => b.placement === 1 && Number(b.players) === 2).length;
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  // история рейтинга: восстанавливаем от 1200 по изменениям в рейтинговых батлах
  let rating = 1200;
  const ratingHistory = rated.map((b) => ({ at: b.finished_at, rating: (rating += b.rating_delta) }));

  const byChallenge = {};
  for (const b of battles) {
    const x = (byChallenge[b.slug] ||= { challenge: b.challenge, battles: 0, scores: [] });
    x.battles++;
    if (b.score !== null) x.scores.push(b.score);
  }
  const models = {};
  for (const b of battles) models[b.model] = (models[b.model] || 0) + 1;

  // насколько промпты работают «по условию»: доля пройденных скрытых тестов в лучших ответах
  const hidden = (await q(
    `SELECT avg(tr.hidden_passed::float / nullif(tr.hidden_total, 0)) AS share, avg(cnt.n)::float AS iterations
     FROM (SELECT p.root_id, count(*) AS n FROM prompts p WHERE p.author_id = $1 GROUP BY p.root_id) cnt
     JOIN prompts p ON p.root_id = cnt.root_id
     JOIN responses r ON r.prompt_id = p.id
     JOIN test_runs tr ON tr.response_id = r.id`,
    [userId],
  )).rows[0];

  return {
    battles: battles.length,
    ratedBattles: rated.length,
    wins,
    winRate: battles.length ? wins / battles.length : null,
    avgScore: avg(battles.filter((b) => b.score !== null).map((b) => b.score)),
    hiddenPassShare: hidden.share === null ? null : Number(hidden.share),
    avgIterations: hidden.iterations,
    ratingHistory,
    perChallenge: Object.values(byChallenge).map((x) => ({
      challenge: x.challenge, battles: x.battles, avgScore: avg(x.scores), bestScore: x.scores.length ? Math.max(...x.scores) : null,
    })),
    models,
  };
}

// Архив: все цепочки промптов пользователя с ответами и тестами
async function archive(userId) {
  const rows = (await q(
    `SELECT p.root_id, p.id, p.parent_id, p.body, p.created_at, p.battle_id, p.visibility,
            c.title AS challenge, r.body AS response, m.display_name AS model,
            tr.passed, tr.passed + tr.failed AS total, tr.hidden_passed, tr.hidden_total
     FROM prompts p
     LEFT JOIN battles b ON b.id = p.battle_id
     LEFT JOIN responses r ON r.prompt_id = p.id
     LEFT JOIN ai_models m ON m.id = r.model_id
     LEFT JOIN test_runs tr ON tr.response_id = r.id
     LEFT JOIN challenges c ON c.id = coalesce(p.challenge_id, b.challenge_id)
     WHERE p.author_id = $1 ORDER BY p.created_at`,
    [userId],
  )).rows;
  const chains = new Map();
  for (const x of rows) {
    const ch = chains.get(x.root_id) || { started_at: x.created_at, kind: x.battle_id ? 'battle' : 'practice', battle_id: x.battle_id, challenge: null, prompts: [] };
    ch.challenge = ch.challenge || x.challenge;
    ch.prompts.push({
      prompt: x.body, created_at: x.created_at, visibility: x.visibility, model: x.model, response: x.response,
      tests: x.total === null ? null : { passed: x.passed, total: x.total, hidden_passed: x.hidden_passed, hidden_total: x.hidden_total },
    });
    chains.set(x.root_id, ch);
  }
  return [...chains.values()];
}

async function setTier(handle, tier) {
  const r = await q('UPDATE users SET tier = $2::subscription_tier WHERE handle = $1 RETURNING id', [handle, tier]);
  return r.rowCount > 0;
}

module.exports = { practiceSessionsToday, fullStats, archive, setTier };
