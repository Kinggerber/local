// Витрина: кандидаты, публикация, снятие, список, дерево доработок.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);

async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function offer({ responseId, userId, promptId, battleId, challengeId, modelId, score }) {
  await q(
    `INSERT INTO showcase_candidates (response_id, user_id, prompt_id, battle_id, challenge_id, model_id, score)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [responseId, userId, promptId, battleId, challengeId, modelId, score.toFixed(2)],
  );
}

// Согласие автора. Скрытое модератором заново не публикуется.
async function consent(responseId, userId) {
  const r = await q(
    `UPDATE showcase_candidates SET status = 'checking', consented_at = now(), updated_at = now()
     WHERE response_id = $1 AND user_id = $2 AND status IN ('offered', 'withdrawn', 'error')
     RETURNING *`,
    [responseId, userId],
  );
  return r.rows[0] || null;
}

async function candidate(responseId) {
  const r = await q(
    `SELECT sc.*, m.model_key FROM showcase_candidates sc JOIN ai_models m ON m.id = sc.model_id WHERE sc.response_id = $1`,
    [responseId],
  );
  return r.rows[0] || null;
}

// Цепочка до промпта включительно: [{ id, body, response }], от корня к последнему
async function chain(promptId) {
  const r = await q(
    `WITH RECURSIVE up AS (
       SELECT id, parent_id, body, 0 AS d FROM prompts WHERE id = $1
       UNION ALL
       SELECT p.id, p.parent_id, p.body, up.d + 1 FROM prompts p JOIN up ON p.id = up.parent_id
     )
     SELECT up.id, up.body,
            (SELECT r.body FROM responses r WHERE r.prompt_id = up.id ORDER BY r.created_at DESC LIMIT 1) AS response
     FROM up ORDER BY up.d DESC`,
    [promptId],
  );
  return r.rows;
}

async function setStatus(responseId, status, extra = {}) {
  await q(
    `UPDATE showcase_candidates SET status = $2, reliability = coalesce($3, reliability),
       reruns_passed = coalesce($4, reruns_passed), reruns_total = coalesce($5, reruns_total), updated_at = now()
     WHERE response_id = $1`,
    [responseId, status, extra.reliability ?? null, extra.passed ?? null, extra.total ?? null],
  );
}

async function publish(responseId, { reliability, passed, total }) {
  return tx(async (c) => {
    const cand = (await c.query("SELECT * FROM showcase_candidates WHERE response_id = $1 AND status = 'checking' FOR UPDATE", [responseId])).rows[0];
    if (!cand) return false; // автор успел отозвать согласие
    const section = (await c.query('SELECT section_id FROM challenges WHERE id = $1', [cand.challenge_id])).rows[0].section_id;
    await c.query(
      `INSERT INTO featured_entries (prompt_id, response_id, section_id, total_score, reliability, author_consent, user_id, challenge_id, model_id)
       VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8)
       ON CONFLICT (response_id) DO UPDATE SET reliability = EXCLUDED.reliability, featured_at = now()`,
      [cand.prompt_id, responseId, section, cand.score, reliability.toFixed(3), cand.user_id, cand.challenge_id, cand.model_id],
    );
    await setVisibility(c, cand.prompt_id, 'public');
    await c.query(
      `UPDATE showcase_candidates SET status = 'published', reliability = $2, reruns_passed = $3, reruns_total = $4, updated_at = now()
       WHERE response_id = $1`,
      [responseId, reliability.toFixed(3), passed, total],
    );
    return true;
  });
}

// Видимость всей цепочки: при снятии с витрины возвращаем батловую или личную
async function setVisibility(c, promptId, visibility) {
  await c.query(
    `WITH RECURSIVE up AS (
       SELECT id, parent_id FROM prompts WHERE id = $1
       UNION ALL SELECT p.id, p.parent_id FROM prompts p JOIN up ON p.id = up.parent_id
     )
     UPDATE prompts SET visibility = CASE WHEN $2 = 'public' THEN 'public'
                                          WHEN battle_id IS NULL THEN 'private' ELSE 'battle' END
     WHERE id IN (SELECT id FROM up)`,
    [promptId, visibility],
  );
}

// Снять с витрины: автор (status withdrawn) или модератор (status hidden)
async function unpublish(responseId, status, userId = null) {
  return tx(async (c) => {
    const cand = (await c.query(
      `SELECT * FROM showcase_candidates WHERE response_id = $1 AND ($2::uuid IS NULL OR user_id = $2) FOR UPDATE`,
      [responseId, userId],
    )).rows[0];
    if (!cand || !['published', 'checking', 'unreliable', 'offered'].includes(cand.status)) return false;
    await c.query('DELETE FROM featured_entries WHERE response_id = $1', [responseId]);
    await setVisibility(c, cand.prompt_id, 'restore');
    await c.query('UPDATE showcase_candidates SET status = $2, updated_at = now() WHERE response_id = $1', [responseId, status]);
    return true;
  });
}

const ENTRY_SELECT = `
  SELECT fe.response_id AS id, fe.prompt_id, fe.total_score::float AS score, fe.reliability::float AS reliability,
         fe.featured_at, u.handle, c.slug AS challenge_slug, c.title AS challenge, c.difficulty,
         m.display_name AS model, r.body AS response, tr.passed, tr.passed + tr.failed AS total,
         tr.hidden_passed, tr.hidden_total, sc.reruns_passed, sc.reruns_total,
         (SELECT count(*)::int FROM fork_results f WHERE f.original_prompt_id = fe.prompt_id) AS forks,
         (SELECT count(*)::int FROM fork_results f WHERE f.original_prompt_id = fe.prompt_id AND f.improved) AS improvements
  FROM featured_entries fe
  JOIN users u ON u.id = fe.user_id
  JOIN challenges c ON c.id = fe.challenge_id
  JOIN ai_models m ON m.id = fe.model_id
  JOIN responses r ON r.id = fe.response_id
  LEFT JOIN test_runs tr ON tr.response_id = fe.response_id
  LEFT JOIN showcase_candidates sc ON sc.response_id = fe.response_id`;

async function list({ challenge = null, limit = 20 } = {}) {
  const r = await q(
    `${ENTRY_SELECT} WHERE ($1::text IS NULL OR c.slug = $1) ORDER BY fe.total_score DESC, fe.featured_at LIMIT $2`,
    [challenge, limit],
  );
  for (const e of r.rows) e.prompts = (await chain(e.prompt_id)).map((x) => x.body);
  return r.rows;
}

async function entry(responseId) {
  const e = (await q(`${ENTRY_SELECT} WHERE fe.response_id = $1`, [responseId])).rows[0];
  if (!e) return null;
  e.prompts = (await chain(e.prompt_id)).map((x) => x.body);
  e.tree = await forkTree(e.prompt_id);
  return e;
}

// Дерево доработок: форки записи, а у опубликованных форков их собственные форки
async function forkTree(promptId, depth = 0) {
  if (depth > 5) return [];
  const rows = (await q(
    `SELECT f.fork_prompt_id, f.score::float AS score, f.original_score::float AS original_score, f.improved, f.created_at,
            u.handle, fe.response_id AS published_id, fe.prompt_id AS published_prompt_id
     FROM fork_results f
     JOIN users u ON u.id = f.user_id
     LEFT JOIN featured_entries fe ON fe.response_id = f.response_id
     WHERE f.original_prompt_id = $1 ORDER BY f.score DESC, f.created_at`,
    [promptId],
  )).rows;
  const out = [];
  for (const f of rows) {
    const node = { handle: f.handle, score: f.score, originalScore: f.original_score, improved: f.improved, createdAt: f.created_at, publishedId: f.published_id };
    // текст доработки виден, только если её автор сам опубликовал результат
    if (f.published_id) {
      node.prompts = (await chain(f.published_prompt_id)).map((x) => x.body);
      node.children = await forkTree(f.published_prompt_id, depth + 1);
    }
    out.push(node);
  }
  return out;
}

async function recordFork({ forkPromptId, originalPromptId, userId, responseId, score, originalScore }) {
  const improved = score > originalScore;
  await tx(async (c) => {
    await c.query(
      `INSERT INTO fork_results (fork_prompt_id, original_prompt_id, user_id, response_id, score, original_score, improved)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
      [forkPromptId, originalPromptId, userId, responseId, score.toFixed(2), originalScore, improved],
    );
    if (improved) await c.query('UPDATE users SET fork_points = fork_points + 1 WHERE id = $1', [userId]);
  });
  return improved;
}

async function featuredForFork(responseId) {
  const r = await q(
    `SELECT fe.response_id, fe.prompt_id, fe.total_score::float AS score, fe.challenge_id, p.body AS prompt
     FROM featured_entries fe JOIN prompts p ON p.id = fe.prompt_id WHERE fe.response_id = $1`,
    [responseId],
  );
  return r.rows[0] || null;
}

async function mine(userId) {
  const r = await q(
    `SELECT sc.response_id AS id, sc.status, sc.score::float AS score, sc.reliability::float AS reliability,
            sc.reruns_passed, sc.reruns_total, sc.created_at, c.title AS challenge
     FROM showcase_candidates sc JOIN challenges c ON c.id = sc.challenge_id
     WHERE sc.user_id = $1 ORDER BY sc.created_at DESC LIMIT 20`,
    [userId],
  );
  return r.rows;
}

// Проверки, прерванные перезапуском сервера, запускаем заново
async function pendingChecks() {
  return (await q("SELECT response_id FROM showcase_candidates WHERE status = 'checking'")).rows.map((r) => r.response_id);
}

module.exports = {
  offer, consent, candidate, chain, setStatus, publish, unpublish, list, entry, recordFork, featuredForFork, mine, pendingChecks,
};
