// Итоговый балл и Elo. Чистые функции без БД, чтобы их было легко тестировать.

// Веса итогового балла (в БД пишутся в scores.weight)
const WEIGHTS = { correctness: 0.5, efficiency: 0.2, spectators: 0.3 }; // задачи с автотестами
const FREE_WEIGHTS = { judge: 0.5, efficiency: 0.2, spectators: 0.3 }; // свободная тема: вместо тестов ИИ-судья
const ELO_K = 32;

// свободная тема и 3D-сцена оценивает ИИ-судья, задачи с тестами — автотесты
const judged = (kind) => kind === 'free' || kind === 'scene' || kind === 'text';
const weightsFor = (kind) => (judged(kind) ? FREE_WEIGHTS : WEIGHTS);

// Взвешенная сумма по критериям, которые есть. Критерий null (например, судья недоступен)
// не считается нулём: его вес делится между остальными.
function weighted(criteria, weights) {
  let sum = 0;
  let w = 0;
  for (const [k, weight] of Object.entries(weights)) {
    if (criteria[k] === null || criteria[k] === undefined) continue;
    sum += criteria[k] * weight;
    w += weight;
  }
  return w ? sum / w : 0;
}

// players: [{ slot, iterations, tokens, best: { tests } | null, judge: 0..100 | null }], tally: { A, B }
function computeScores(players, tally, kind = 'tests') {
  const totalVotes = (tally.A || 0) + (tally.B || 0);
  const weights = weightsFor(kind);
  return players.map((p) => {
    const t = p.best?.tests;
    const criteria = {
      // меньше итераций и токенов = лучше промпт
      efficiency: p.iterations ? Math.max(0, 100 - (p.iterations - 1) * 15 - p.tokens / 50) : 0,
      spectators: totalVotes ? ((tally[p.slot] || 0) / totalVotes) * 100 : 50,
    };
    if (judged(kind)) criteria.judge = p.best ? (p.judge ?? null) : 0;
    else criteria.correctness = t ? (t.passed / t.total) * 100 : 0;
    return { slot: p.slot, criteria, total: weighted(criteria, weights) };
  });
}

// Результат A против B: 1 победа, 0.5 ничья (разница меньше 0.5 балла), 0 поражение
function outcome(totalA, totalB) {
  if (Math.abs(totalA - totalB) < 0.5) return 0.5;
  return totalA > totalB ? 1 : 0;
}

function eloDelta(ratingA, ratingB, scoreA, k = ELO_K) {
  const expected = 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
  return Math.round(k * (scoreA - expected));
}

// Балл промпта для витрины и тренировок: без голосов зрителей, чтобы сравнивать
// промпты, а не популярность. Веса результата (тесты или судья) и эффективности, приведённые к 100.
function promptScore(criteria) {
  const { spectators, ...rest } = criteria;
  return weighted(rest, 'judge' in criteria ? FREE_WEIGHTS : WEIGHTS);
}

// Кандидат в витрину: все тесты, включая скрытые, и балл промпта не ниже порога
const SHOWCASE_MIN_SCORE = 70;
const showcaseEligible = (tests, score) => !!tests && tests.passed === tests.total && score >= SHOWCASE_MIN_SCORE;

module.exports = { judged, WEIGHTS, FREE_WEIGHTS, weightsFor, computeScores, outcome, eloDelta, promptScore, showcaseEligible, SHOWCASE_MIN_SCORE };
