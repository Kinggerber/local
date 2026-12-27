// Доступ к данным. Каждая функция = одна операция над таблицами из migrations/.
const { pool } = require('./pool');
const { WEIGHTS, outcome, eloDelta } = require('../scoring');

const SOURCE = { correctness: 'autotest', efficiency: 'autotest', judge: 'ai_judge', spectators: 'spectators' };

const MODEL_K = 16; // модели играют много батлов, рейтинг меняем медленнее

const q = (text, params) => pool.query(text, params);

// ---------------------------------------------------------------------
// Справочники
// ---------------------------------------------------------------------
// Задача из строки БД (+ поля из файла задачи: для тестовой модели и судьи)
function toChallenge(c, sectionSlug, extra = {}) {
  const spec = c.test_spec || {};
  return {
    id: c.id,
    slug: c.slug,
    kind: c.kind,
    sectionId: c.section_id,
    section: sectionSlug,
    title: c.title,
    statement: c.statement,
    difficulty: c.difficulty,
    custom: !!c.created_by,
    fnName: spec.fnName || null,
    tests: spec.tests || [],
    hidden: spec.hidden || [],
    keywords: spec.keywords || [],
    requirements: extra.requirements || [], // для Mock Coder
    sections: extra.sections || [], // свободная тема: названия разделов для Mock Coder
    reference: extra.reference,
    naive: extra.naive,
  };
}

async function loadCatalog(providerList, challengeFiles) {
  const sections = Object.fromEntries((await q('SELECT id, slug FROM sections')).rows.map((r) => [r.slug, r.id]));
  if (!sections.vibe_coding || !sections.free_web || !sections.scene_3d || !sections.creative_text) throw new Error('Нет разделов: примените миграции');

  // Модели, доступные в этом процессе, гарантированно есть в ai_models
  const models = {};
  for (const p of providerList) {
    const r = await q(
      `INSERT INTO ai_models (provider_id, model_key, display_name)
       SELECT id, $2, $3 FROM ai_providers WHERE slug = $1
       ON CONFLICT (provider_id, model_key) DO UPDATE SET display_name = EXCLUDED.display_name
       RETURNING id`,
      [p.provider, p.key, p.name],
    );
    if (!r.rows[0]) throw new Error(`Провайдер ${p.provider} не найден в ai_providers`);
    models[p.key] = r.rows[0].id;
  }

  // Задачи из challenges/*.js -> таблица challenges (по slug). Скрытые тесты лежат только в БД и на сервере.
  for (const c of challengeFiles) {
    const kind = c.kind || 'tests';
    const spec = kind === 'free' || kind === 'scene' || kind === 'text'
      ? { keywords: c.keywords || [] }
      : { fnName: c.fnName, tests: c.tests, hidden: c.hidden || [] };
    await q(
      `INSERT INTO challenges (section_id, slug, title, statement, difficulty, test_spec, kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, statement = EXCLUDED.statement, section_id = EXCLUDED.section_id,
         difficulty = EXCLUDED.difficulty, test_spec = EXCLUDED.test_spec, kind = EXCLUDED.kind, active = TRUE`,
      [{ free: sections.free_web, scene: sections.scene_3d, text: sections.creative_text }[kind] || sections.vibe_coding, c.slug, c.title, c.statement, c.difficulty, JSON.stringify(spec), kind],
    );
  }
  const extras = Object.fromEntries(challengeFiles.map((c) => [c.slug, c]));
  const bySection = Object.fromEntries(Object.entries(sections).map(([k, v]) => [v, k]));
  const challenges = (
    await q(
      `SELECT id, slug, kind, section_id, created_by, title, statement, difficulty, test_spec FROM challenges
       WHERE active AND slug IS NOT NULL ORDER BY kind DESC, difficulty, slug`,
    )
  ).rows.map((c) => toChallenge(c, bySection[c.section_id], extras[c.slug]));
  if (!challenges.length) throw new Error('Нет задач в challenges');
  const leagues = Object.fromEntries((await q('SELECT id, slug FROM leagues')).rows.map((l) => [l.slug, l.id]));

  return { sectionId: sections.vibe_coding, sections, models, challenges, leagues };
}

// Своя тема игрока (свободный режим): отдельная задача вне общего каталога
async function createCustomChallenge({ userId, sectionId, title, statement }) {
  const r = await q(
    `INSERT INTO challenges (section_id, title, statement, difficulty, test_spec, kind, created_by, active)
     VALUES ($1, $2, $3, 2, '{"keywords": []}', 'free', $4, FALSE)
     RETURNING id, slug, kind, section_id, created_by, title, statement, difficulty, test_spec`,
    [sectionId, title, statement, userId],
  );
  return toChallenge(r.rows[0], 'free_web');
}

// ---------------------------------------------------------------------
// Пользователи и батлы
// ---------------------------------------------------------------------
async function createBattle({ sectionId, challengeId, timeLimitSec, leagueId = null, isPrivate = false, allowSpectators = true }) {
  const r = await q(
    `INSERT INTO battles (section_id, challenge_id, time_limit_sec, league_id, is_private, allow_spectators)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [sectionId, challengeId, timeLimitSec, leagueId, isPrivate, allowSpectators],
  );
  return r.rows[0].id;
}

// Рейтинг и опыт игрока для подбора (1200 и 0 батлов, если ещё не играл)
async function playerProfile(userId, sectionId) {
  const r = await q(
    `SELECT coalesce(ur.rating, 1200)::float AS rating, u.battles_played
     FROM users u LEFT JOIN user_ratings ur ON ur.user_id = u.id AND ur.section_id = $2
     WHERE u.id = $1`,
    [userId, sectionId],
  );
  return r.rows[0] || { rating: 1200, battles_played: 0 };
}

// Задачи, которые кто-то из игроков уже решал в завершённых батлах
async function playedChallenges(userIds) {
  const r = await q(
    `SELECT DISTINCT b.challenge_id FROM battles b
     JOIN battle_participants bp ON bp.battle_id = b.id
     WHERE bp.user_id = ANY($1::uuid[]) AND b.status = 'finished'`,
    [userIds],
  );
  return new Set(r.rows.map((x) => x.challenge_id));
}

async function addParticipant(battleId, userId, modelId) {
  await q(
    'INSERT INTO battle_participants (battle_id, user_id, model_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [battleId, userId, modelId],
  );
}

async function setBattleStatus(battleId, status) {
  await q(
    `UPDATE battles SET status = $2::battle_status,
       started_at  = CASE WHEN $2::battle_status = 'live' THEN now() ELSE started_at END,
       finished_at = CASE WHEN $2::battle_status IN ('finished', 'cancelled') THEN now() ELSE finished_at END
     WHERE id = $1`,
    [battleId, status],
  );
}

// ---------------------------------------------------------------------
// Дерево промптов, ответы, автотесты
// ---------------------------------------------------------------------
// visibility: 'battle' в батле, 'private' в тренировке; 'public' только после публикации в витрине
async function insertPrompt({ id, battleId, authorId, parentId, rootId, body, forkedFrom = null, challengeId }) {
  await q(
    `INSERT INTO prompts (id, battle_id, author_id, parent_id, root_id, body, visibility, forked_from, challenge_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, battleId, authorId, parentId, rootId, body, battleId ? 'battle' : 'private', forkedFrom, challengeId],
  );
}

async function insertResponse({ promptId, modelId, body, tokensIn, tokensOut, latencyMs, totalMs, tests }) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query(
      `INSERT INTO responses (prompt_id, model_id, body, tokens_in, tokens_out, latency_ms, total_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [promptId, modelId, body, tokensIn, tokensOut, latencyMs, totalMs],
    );
    const responseId = r.rows[0].id;
    // в свободной теме автотестов нет
    if (tests) await c.query(
      `INSERT INTO test_runs (response_id, passed, failed, runtime_ms, log, hidden_passed, hidden_total)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [responseId, tests.passed, tests.failed, tests.runtimeMs, tests.log, tests.hiddenPassed ?? null, tests.hiddenTotal ?? null],
    );
    await c.query('COMMIT');
    return responseId;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

// ---------------------------------------------------------------------
// Завершение батла: баллы, голоса, рейтинг, лига. Одна транзакция.
// players: [{ slot, userId, best: { responseId } | null, score: { criteria, total } }]
// votes: [{ voterId, slot }]
// ---------------------------------------------------------------------
// rated: рейтинг игроков и моделей меняется только в батлах из подбора
async function finishBattle({ battleId, sectionId, players, votes, rated = true, weights = null }) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');

    for (const p of players) {
      if (!p.best) continue;
      for (const [criterion, weight] of Object.entries(weights || WEIGHTS)) {
        if (p.score.criteria[criterion] === null || p.score.criteria[criterion] === undefined) continue; // судья недоступен
        const source = SOURCE[criterion] || 'autotest';
        await c.query(
          'INSERT INTO scores (response_id, source, criterion, value, weight) VALUES ($1, $2, $3, $4, $5)',
          [p.best.responseId, source, criterion, p.score.criteria[criterion].toFixed(2), weight],
        );
      }
    }

    // голос засчитывается за финальный ответ игрока
    for (const v of votes) {
      const target = players.find((p) => p.slot === v.slot);
      if (!target?.best) continue;
      await c.query(
        'INSERT INTO votes (battle_id, voter_id, response_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [battleId, v.voterId, target.best.responseId],
      );
    }

    const ranked = [...players].sort((x, y) => y.score.total - x.score.total);
    const result = {};

    // Без рейтинга (ручные и приватные комнаты): только места и баллы
    if (!rated) {
      for (const p of players) {
        const placement = ranked.indexOf(p) + 1;
        await c.query(
          'UPDATE battle_participants SET final_score = $3, placement = $4 WHERE battle_id = $1 AND user_id = $2',
          [battleId, p.userId, p.score.total.toFixed(2), placement],
        );
        result[p.slot] = { placement };
      }
    } else {
      // рейтинги читаем с блокировкой: параллельные батлы одного игрока не потеряют обновление
      const ratings = {};
      const leagueBefore = {};
      for (const p of players) {
        await c.query('INSERT INTO user_ratings (user_id, section_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.userId, sectionId]);
        const r = await c.query(
          `SELECT ur.rating, l.slug FROM user_ratings ur LEFT JOIN leagues l ON l.id = ur.league_id
           WHERE ur.user_id = $1 AND ur.section_id = $2 FOR UPDATE OF ur`,
          [p.userId, sectionId],
        );
        ratings[p.slot] = Number(r.rows[0].rating);
        leagueBefore[p.slot] = r.rows[0].slug;
      }

      const deltas = {};
      if (players.length === 2) {
        const [a, b] = players;
        const d = eloDelta(ratings[a.slot], ratings[b.slot], outcome(a.score.total, b.score.total));
        deltas[a.slot] = d;
        deltas[b.slot] = -d;
      }

      for (const p of players) {
        const placement = ranked.indexOf(p) + 1;
        const delta = deltas[p.slot] ?? 0;
        const rating = ratings[p.slot] + delta;
        const lg = await c.query(
          `UPDATE user_ratings SET rating = $3::numeric, updated_at = now(),
             league_id = (SELECT id FROM leagues WHERE min_rating <= $3::numeric AND (max_rating IS NULL OR $3::numeric < max_rating))
           WHERE user_id = $1 AND section_id = $2
           RETURNING (SELECT slug FROM leagues WHERE id = league_id) AS league`,
          [p.userId, sectionId, rating],
        );
        await c.query(
          `UPDATE battle_participants SET final_score = $3, placement = $4, rating_delta = $5
           WHERE battle_id = $1 AND user_id = $2`,
          [battleId, p.userId, p.score.total.toFixed(2), placement, delta],
        );
        await c.query('UPDATE users SET battles_played = battles_played + 1 WHERE id = $1', [p.userId]);
        const league = lg.rows[0].league;
        // первая лига после первого батла повышением не считается
        const change = leagueBefore[p.slot] && leagueBefore[p.slot] !== league ? { from: leagueBefore[p.slot], to: league } : null;
        result[p.slot] = { placement, ratingDelta: delta, rating, league, leagueChange: change };
      }

      // Рейтинг моделей: только когда встретились разные модели
      if (players.length === 2 && players[0].modelId !== players[1].modelId) {
        const [a, b] = players;
        const mr = {};
        for (const p of [a, b]) {
          await c.query('INSERT INTO model_ratings (model_id, section_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [p.modelId, sectionId]);
          mr[p.slot] = Number((await c.query(
            'SELECT rating FROM model_ratings WHERE model_id = $1 AND section_id = $2 FOR UPDATE', [p.modelId, sectionId],
          )).rows[0].rating);
        }
        const d = eloDelta(mr[a.slot], mr[b.slot], outcome(a.score.total, b.score.total), MODEL_K);
        for (const [p, delta] of [[a, d], [b, -d]]) {
          await c.query(
            `UPDATE model_ratings SET rating = rating + $3, games = games + 1, updated_at = now()
             WHERE model_id = $1 AND section_id = $2`,
            [p.modelId, sectionId, delta],
          );
        }
      }
    }

    await c.query("UPDATE battles SET status = 'finished', finished_at = now() WHERE id = $1", [battleId]);
    await c.query('COMMIT');
    return result;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

// Комнаты живут в памяти процесса: после перезапуска незавершённые батлы продолжить нельзя
async function cancelUnfinished() {
  const r = await q(
    "UPDATE battles SET status = 'cancelled', finished_at = now() WHERE status IN ('waiting', 'live', 'judging')",
  );
  return r.rowCount;
}

// ---------------------------------------------------------------------
// Метрики нагрузки
// ---------------------------------------------------------------------
async function insertRoomMetrics(rows) {
  for (const m of rows) {
    await q(
      `INSERT INTO room_metrics (battle_id, players, spectators, msgs_per_sec, bytes_per_sec)
       VALUES ($1, $2, $3, $4, $5)`,
      [m.battleId, m.players, m.spectators, m.msgsPerSec, m.bytesPerSec],
    );
  }
}

// ---------------------------------------------------------------------
// Чтение: таблица рейтинга и запись батла с деревом промптов
// ---------------------------------------------------------------------
async function leaderboard({ league = null, section = 'vibe_coding', limit = 20 } = {}) {
  const r = await q(
    `SELECT u.handle, ur.rating::float AS rating, u.battles_played, u.xp, u.tier, pr.avatar_emoji, pr.avatar_color, pr.emoji_status,
            l.title AS league, l.slug AS league_slug
     FROM user_ratings ur
     JOIN users u ON u.id = ur.user_id
     JOIN sections s ON s.id = ur.section_id AND s.slug = $3
     LEFT JOIN leagues l ON l.id = ur.league_id
     LEFT JOIN profiles pr ON pr.user_id = u.id
     WHERE $2::text IS NULL OR l.slug = $2
     ORDER BY ur.rating DESC, u.battles_played DESC
     LIMIT $1`,
    [limit, league, section],
  );
  const P = require('../progression');
  const C = require('../community');
  return r.rows.map(({ xp, tier, avatar_emoji, avatar_color, emoji_status, ...x }) => ({
    ...x, level: P.levelFor(xp), title: P.titleFor(P.levelFor(xp)),
    avatar: { emoji: avatar_emoji || '🙂', color: avatar_color || 'blue' }, badge: C.badgeFor(tier, emoji_status),
  }));
}

async function modelLeaderboard(section = 'vibe_coding') {
  const r = await q(
    `SELECT m.display_name AS model, m.model_key, p.name AS provider, mr.rating::float AS rating, mr.games
     FROM model_ratings mr
     JOIN ai_models m ON m.id = mr.model_id
     JOIN ai_providers p ON p.id = m.provider_id
     JOIN sections s ON s.id = mr.section_id AND s.slug = $1
     ORDER BY mr.rating DESC`,
    [section],
  );
  return r.rows;
}

// Лига, место в ней и сколько очков до следующей
async function leagueStatus(userId, sectionId) {
  const r = await q(
    `SELECT coalesce(ur.rating, 1200)::float AS rating, u.battles_played, u.fork_points, u.tier
     FROM users u LEFT JOIN user_ratings ur ON ur.user_id = u.id AND ur.section_id = $2 WHERE u.id = $1`,
    [userId, sectionId],
  );
  const me = r.rows[0];
  const leagues = (await q('SELECT slug, title, min_rating, max_rating FROM leagues ORDER BY min_rating')).rows;
  const cur = leagues.find((l) => me.rating >= l.min_rating && (l.max_rating === null || me.rating < l.max_rating)) || leagues[0];
  const next = leagues.find((l) => l.min_rating > cur.min_rating) || null;
  return {
    rating: me.rating,
    battles: me.battles_played,
    forkPoints: me.fork_points,
    tier: me.tier,
    league: { slug: cur.slug, title: cur.title, min: cur.min_rating, max: cur.max_rating },
    next: next ? { slug: next.slug, title: next.title, at: next.min_rating, need: Math.max(0, Math.ceil(next.min_rating - me.rating)) } : null,
  };
}

// Тексты промптов и ответов видят только участники батла; остальные видят их,
// только если автор опубликовал цепочку в витрине (visibility = 'public').
async function battleDetail(battleId, viewerId = null) {
  const b = (
    await q(
      `SELECT b.id, b.status, b.started_at, b.finished_at, b.is_private, c.title AS challenge
       FROM battles b JOIN challenges c ON c.id = b.challenge_id WHERE b.id = $1`,
      [battleId],
    )
  ).rows[0];
  if (!b) return null;

  const participants = (
    await q(
      `SELECT u.handle, m.display_name AS model, bp.final_score::float AS final_score, bp.placement, bp.rating_delta::float AS rating_delta, bp.user_id
       FROM battle_participants bp
       JOIN users u ON u.id = bp.user_id
       JOIN ai_models m ON m.id = bp.model_id
       WHERE bp.battle_id = $1 ORDER BY bp.placement NULLS LAST`,
      [battleId],
    )
  ).rows;

  // Цепочка каждого игрока: промпт -> ответ -> тесты (рекурсивно по parent_id)
  const chain = (
    await q(
      `WITH RECURSIVE tree AS (
         SELECT p.id, p.parent_id, p.author_id, p.body, p.visibility, p.created_at, 1 AS depth
         FROM prompts p WHERE p.battle_id = $1 AND p.parent_id IS NULL
         UNION ALL
         SELECT p.id, p.parent_id, p.author_id, p.body, p.visibility, p.created_at, t.depth + 1
         FROM prompts p JOIN tree t ON p.parent_id = t.id
       )
       SELECT t.author_id, t.depth, t.visibility, t.body AS prompt, r.body AS response,
              r.tokens_in, r.tokens_out, tr.passed, tr.failed
       FROM tree t
       LEFT JOIN responses r ON r.prompt_id = t.id
       LEFT JOIN test_runs tr ON tr.response_id = r.id
       ORDER BY t.author_id, t.depth`,
      [battleId],
    )
  ).rows;

  const votes = (await q('SELECT count(*)::int AS n FROM votes WHERE battle_id = $1', [battleId])).rows[0].n;

  const isParticipant = participants.some((p) => p.user_id === viewerId);
  return {
    ...b,
    votes,
    participants: participants.map(({ user_id, ...p }) => ({
      ...p,
      chain: chain
        .filter((x) => x.author_id === user_id)
        .map(({ author_id, visibility, ...x }) =>
          isParticipant || visibility === 'public' ? x : { ...x, prompt: null, response: null, hidden: true }),
    })),
  };
}

module.exports = {
  loadCatalog, createCustomChallenge, cancelUnfinished, playerProfile, playedChallenges, createBattle, addParticipant, setBattleStatus,
  insertPrompt, insertResponse, finishBattle, insertRoomMetrics, leaderboard, modelLeaderboard, leagueStatus, battleDetail,
};
