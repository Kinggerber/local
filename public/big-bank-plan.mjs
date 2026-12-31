// Банк «Большой карты»: расчёты. Ставки — средние по Узбекистану за 2026 год (Центробанк cbu.uz, обзоры spot.uz и uzdaily.uz), деньги игровые.
// Цены машин и жилья в игре примерно в 50 раз ниже настоящих, а «банковский месяц» длится один настоящий день: иначе платёж не застать.
export const DAY = 864e5, SOURCE = { rate: 14, at: '16.12.2026' }; // основная ставка Центробанка
export const MONTH = DAY, LOAD = 0.5, BASE = 500, MISS = 5, LATE = 0.05; // платежи — не больше половины дохода; пеня; после скольких пропусков забирают залог
// вид → ставка в год %, взнос (доля), сроки в месяцах, залог
export const LOANS = {
  micro: { n: 'Микрозаём', icon: '💵', rate: 28.2, down: 0, terms: [6, 12, 24, 36] }, auto: { n: 'Автокредит', icon: '🚗', rate: 24, down: 0.25, terms: [12, 24, 36, 60] },
  lease: { n: 'Лизинг', icon: '📑', rate: 26, down: 0.2, terms: [12, 24, 36], rest: 0.1 }, home: { n: 'Ипотека', icon: '🏠', rate: 22.2, down: 0.25, terms: [60, 120, 180, 240] },
};
export const DEPOS = [[3, 15.2], [12, 17.7], [24, 18.4]], CARD = 0.003; // срок в месяцах и ставка; счёт до востребования — 0,3 % в день, как раньше
export const PRICES = { lochin: 3400, uchqun: 2600, nafis: 1400, moychechak: 1100, arava: 1900, yukcha: 2000, tulpor: 4600, yulduz: 9000, bobo: 500, turna: 1800, laylak: 1900, chaqqon: 2200, chumchuq: 900, burgut: 12000, yolbars: 9500, karvon: 7000, shunqor: 8000, qarchigay: 40000, qoplon: 7500 };
export const RESALE = 0.65, PARK = 0.2, SUMS = [500, 1000, 3000, 5000], INS = { price: 60, days: 7 }; // своя машина: продажа; чужая: доля таксопарка
export const r3 = (n) => Math.round(n * 1000) / 1000;
/** равный ежемесячный платёж; rest — выкуп в конце (лизинг) */
export function annuity(sum, year, n, rest = 0) { const r = year / 1200, q = (1 + r) ** n; return r ? r3(((sum * q - rest) * r) / (q - 1)) : r3((sum - rest) / n); }
// хорошая история — ставка ниже, плохая — выше
export const rateFor = (kind, score) => Math.round((LOANS[kind].rate + Math.max(-2, Math.min(6, (650 - score) / 50))) * 10) / 10;
export const mark = (score) => (score >= 750 ? 'отличная' : score >= 620 ? 'хорошая' : score >= 500 ? 'средняя' : 'плохая');
/** решение банка: { ok, why, pay, rate, down, sum } */
export function decide(kind, price, n, F) {
  const L = LOANS[kind], rate = rateFor(kind, F.score), down = r3(price * L.down), sum = r3(price - down), rest = L.rest ? r3(price * L.rest) : 0, pay = annuity(sum, rate, n, rest), o = { rate, down, sum, rest, pay, n, ok: false };
  if (F.loans.some((l) => l.miss)) return { ...o, why: 'Сначала погасите просрочку' }; if (F.score < 400) return { ...o, why: 'Отказ: плохая кредитная история' };
  if (F.loans.length >= 4) return { ...o, why: 'У вас уже четыре договора' }; if (F.load + pay > F.income * LOAD) return { ...o, why: 'Отказ: платежи больше половины дохода' }; return { ...o, ok: true };
}
/** график: [№, платёж, проценты, долг, остаток] */
export function schedule(l) { const out = []; let left = l.left; for (let k = l.k + 1; k <= l.n && out.length < 400; k++) { const i = left * l.rate / 1200, last = k === l.n, a = last ? left + i : Math.min(l.pay, left + i); left = Math.max(0, left + i - a); out.push([k, r3(a), r3(i), r3(a - i), r3(left)]); if (left < 0.001) break; } return out; }
/** наступил платёжный день: долг переходит в «к оплате» */
export function due(l, now) { const i = l.left * l.rate / 1200, a = r3(l.k + 1 >= l.n ? l.left + i : Math.min(l.pay, l.left + i)); l.left = Math.max(0, r3(l.left + i - a)); l.owe = r3(l.owe + a); l.k++; l.next = now - l.next > MONTH ? now + MONTH : l.next + MONTH; return a; } // за время, пока вы не играли, платежи не копятся
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
export function cleanFin(s, car) {
  const F = { score: 650, loans: [], depos: [], cars: {}, inc: [], seen: 0, ins: 0, id: 1, ...(s || {}) }; F.score = Math.max(300, Math.min(850, num(F.score, 650))); F.id = Math.max(1, num(F.id, 1));
  F.loans = (Array.isArray(F.loans) ? F.loans : []).filter((l) => l && LOANS[l.kind] && [l.left, l.pay, l.rate, l.n, l.k, l.next].every(Number.isFinite)).map((l) => ({ ...l, owe: num(l.owe), miss: num(l.miss) })).slice(0, 6); F.depos = (Array.isArray(F.depos) ? F.depos : []).filter((d) => d && [d.sum, d.rate, d.n, d.t].every(Number.isFinite)).slice(0, 12);
  F.cars = Object.fromEntries(Object.entries(F.cars && typeof F.cars === 'object' ? F.cars : {}).filter(([k, v]) => PRICES[k] && ['own', 'auto', 'lease'].includes(v))); if (!Object.keys(F.cars).length && !s && PRICES[car]) F.cars[car] = 'own'; F.inc = (Array.isArray(F.inc) ? F.inc : []).filter((q) => Array.isArray(q) && q.every(Number.isFinite)).slice(-7); return F;
}
export const income = (inc) => BASE + (inc.length ? inc.reduce((a, q) => a + q[1], 0) / inc.length : 0);
export const grown = (d, now) => { const k = Math.min(d.n, Math.floor((now - d.t) / MONTH)); return r3(d.sum * (1 + d.rate / 1200) ** k); };
