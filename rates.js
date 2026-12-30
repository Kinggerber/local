// Курсы валют Центрального банка Узбекистана (cbu.uz, открытые данные, без ключа). Наружу уходит только сам запрос курсов.
// Банк обновляет их раз в рабочий день: держим 3 часа, а если сайт не ответил — отдаём последние известные с их датой.
const WANT = ['USD', 'EUR', 'RUB', 'KZT', 'GBP', 'CNY', 'TRY', 'AED'];
function parse(list) {
  const by = new Map((Array.isArray(list) ? list : []).map((q) => [q.Ccy, q])), rates = []; let date = null;
  for (const c of WANT) { const q = by.get(c), nom = Number(q?.Nominal) || 1, rate = Number(q?.Rate) / nom; if (!(rate > 0) || !Number.isFinite(rate)) continue; const m = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(q.Date || ''); if (m) date = `${m[3]}-${m[2]}-${m[1]}`; rates.push({ c, rate: Math.round(rate * 1e4) / 1e4, diff: Math.round(((Number(q.Diff) || 0) / nom) * 1e4) / 1e4 }); }
  if (!rates.some((r) => r.c === 'USD') || !date) throw new Error('курсы не разобрать'); return { date, rates };
}
function makeClient({ fetchImpl = fetch, url = process.env.RATES_API_URL || 'https://cbu.uz/ru/arkhiv-kursov-valyut/json/', ttlMs = 3 * 3600e3 } = {}) {
  let last = null, until = 0, job = null;
  return { get: () => (last && Date.now() < until ? Promise.resolve(last) : (job ??= (async () => {
    try { const r = await fetchImpl(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } }); if (!r.ok) throw new Error('курсы: ' + r.status); last = parse(await r.json()); until = Date.now() + ttlMs; return last; }
    catch (e) { until = Date.now() + 5 * 60e3; if (last) return last; until = 0; throw e; } finally { job = null; }
  })())) };
}
module.exports = { parse, makeClient, WANT };
