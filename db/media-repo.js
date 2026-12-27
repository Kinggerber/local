// «Медиа»: батлы недели и один батл для ссылки. Только открытые батлы; промпты и ответы не раскрываются.
const { pool } = require('./pool');

const q = (text, params) => pool.query(text, params);
const SELECT = `SELECT b.id, b.finished_at, c.title, c.kind, c.statement, s.title AS section,
    (SELECT count(*)::int FROM votes v WHERE v.battle_id = b.id) AS votes,
    (SELECT json_agg(json_build_object('handle', u.handle, 'model', m.display_name, 'score', bp.final_score, 'placement', bp.placement, 'delta', bp.rating_delta) ORDER BY bp.placement NULLS LAST)
       FROM battle_participants bp JOIN users u ON u.id = bp.user_id JOIN ai_models m ON m.id = bp.model_id WHERE bp.battle_id = b.id) AS players
  FROM battles b JOIN challenges c ON c.id = b.challenge_id JOIN sections s ON s.id = b.section_id
  WHERE b.status = 'finished' AND NOT b.is_private`;
async function topBattles(days = 7) {
  return (await q(`${SELECT} AND b.finished_at > now() - make_interval(days => $1)
    AND (SELECT count(*) FROM battle_participants bp WHERE bp.battle_id = b.id) >= 2
    ORDER BY votes DESC, (SELECT max(final_score) FROM battle_participants bp WHERE bp.battle_id = b.id) DESC NULLS LAST, b.finished_at DESC LIMIT 12`, [days])).rows;
}
async function battle(id) {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) return null;
  return (await q(`${SELECT} AND b.id = $1`, [id])).rows[0] || null;
}
module.exports = { topBattles, battle };
