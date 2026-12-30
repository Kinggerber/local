// Поезда «Большой карты»: разбор данных, скорость по перегонам, расписание. Без экрана.
// Пути и вокзалы — OpenStreetMap (tools/build-big-rail.py). Расписание расчётное: время в пути считается по длине и допустимой скорости.
import { undelta } from './big-geo.mjs';
import { along, cumul } from './big-transit-plan.mjs';
export { along };
const DS = 50, STOP = [120, 300], DAY = 86400;
/** прибытие и отправление по каждой остановке и скорость через каждые 50 м; dir −1 — обратный рейс */
function profile(L, dir) {
  const S = dir > 0 ? L.S : [...L.S].reverse().map(([k, m]) => [k, L.len - m]), n = Math.ceil(L.len / DS), acc = L.fast ? 0.45 : 0.3, v = new Float32Array(n + 1), lim = (s) => { let r = L.V[0][1]; const q = dir > 0 ? s : L.len - s; for (const [a, b] of L.V) if (a <= q) r = b; else break; return r / 3.6; };
  const zero = new Set(S.map(([, m]) => Math.round(m / DS))); for (let i = 0; i <= n; i++) v[i] = zero.has(i) ? 0 : lim(i * DS);
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * DS)); for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * acc * DS));
  const t = new Float64Array(n + 1), stops = []; let k = 0; for (let i = 0; i <= n; i++) { if (i) t[i] = t[i - 1] + (2 * DS) / (v[i - 1] + v[i] || 1); if (zero.has(i) && k < S.length) { const arr = t[i]; if (k && k < S.length - 1) t[i] += STOP[L.fast ? 0 : 1]; stops.push({ st: S[k][0], s: S[k][1], arr, dep: t[i] }); k++; } }
  return { dir, v, t, n, stops, total: t[n] };
}
/** где поезд на секунде пути: { s — метр линии, v — м/с, i — следующая остановка } */
export function posAt(L, dir, sec) {
  const P = L.run[dir > 0 ? 0 : 1], T = P.t; if (sec <= 0) return { s: dir > 0 ? 0 : L.len, v: 0, i: 0, wait: true }; if (sec >= P.total) return { s: dir > 0 ? L.len : 0, v: 0, i: P.stops.length - 1, wait: true, end: true };
  let i = 1; while (i < P.stops.length && P.stops[i].dep <= sec) i++; const q = P.stops[i]; if (q && sec >= q.arr) return { s: dir > 0 ? q.s : L.len - q.s, v: 0, i, wait: true };
  let a = 1, b = P.n; while (a < b) { const m = (a + b) >> 1; if (T[m] < sec) a = m + 1; else b = m; } const k = a - 1, dt = sec - T[k], v0 = P.v[k], v1 = P.v[a], ac = (v1 * v1 - v0 * v0) / (2 * DS), s = Math.min(L.len, k * DS + Math.min(DS, v0 * dt + (ac * dt * dt) / 2)); return { s: dir > 0 ? s : L.len - s, v: Math.max(0, v0 + ac * dt), i, wait: false };
}
/** секунда пути, когда поезд в m метрах до остановки i */
export function before(L, dir, i, m) { const P = L.run[dir > 0 ? 0 : 1], q = P.stops[i], p = P.stops[i - 1]; const s = Math.max((p?.s ?? 0) + 60, q.s - m); const k = Math.ceil(s / DS); return Math.max(p?.dep ?? 0, Math.min(q.arr, P.t[Math.min(P.n, k)])); }
export function decodeRail(J) {
  const stations = J.stations.map((s, i) => ({ i, id: s.id, n: s.n, x: s.x / 10, z: s.z / 10, L: [] })), lines = J.trains.map((q, i) => { const P = undelta(q.P), C = cumul(P), L = { i, id: q.id, fast: !!q.fast, P, C, len: Math.floor(C.at(-1) / DS) * DS, S: q.S, V: q.V, T: q.T }; L.S = q.S.map(([k, m]) => [k, Math.min(Math.round(m / DS) * DS, L.len)]); L.S.forEach(([k, m], j) => stations[k].L.push([i, j, m])); return L; });
  for (const L of lines) L.run = [profile(L, 1), profile(L, -1)];
  const cells = new Map(), tr = J.tracks.map(([k, ...d]) => ({ k, P: undelta(d) })); tr.forEach((q) => { const seen = new Set(); for (let i = 1; i < q.P.length; i++) { const [a, b] = q.P[i - 1], [c, d] = q.P[i], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / 200)); for (let j = 0; j <= n; j++) seen.add(Math.floor((a + ((c - a) * j) / n) / 512) + ',' + Math.floor((b + ((d - b) * j) / n) / 512)); } for (const k of seen) { if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); } });
  return { stations, lines, cells };
}
// отправления с конечной: скорый каждые два часа днём, обычные — утром, днём и вечером
export const departs = (L, dir) => { const o = (L.i * 25 + (dir < 0 ? 35 : 0)) * 60; return (L.fast ? [6, 8, 10, 12, 14, 16, 18, 20] : [0, 5, 8, 11, 14, 17, 20, 22]).map((h) => (h * 3600 + o) % DAY); };
/** поезда линии в пути: [{ L, dir, id, t — секунда пути }] ; sec — секунды суток */
export function running(L, sec) { const out = []; for (const dir of [1, -1]) { const T = L.run[dir > 0 ? 0 : 1].total; departs(L, dir).forEach((d, i) => { for (let t = (((sec - d) % DAY) + DAY) % DAY; t < T + 600; t += DAY) out.push({ L, dir, id: `${L.id}${dir > 0 ? 'a' : 'b'}${i}.${Math.floor(t / DAY)}`, t }); }); } return out; }
export const FARES = { fast: 0.62, slow: 0.26 }; // тысяч сумов за километр
export const fare = (L, a, b) => Math.max(8, Math.round(Math.abs(a - b) / 1000 * (L.fast ? FARES.fast : FARES.slow)));
/** табло вокзала: ближайшие отправления */
export function boardOf(R, st, sec, max = 9) {
  const out = []; for (const [li] of st.L) { const L = R.lines[li]; for (const dir of [1, -1]) { const P = L.run[dir > 0 ? 0 : 1], j = P.stops.findIndex((q) => q.st === st.i); if (j < 0 || j === P.stops.length - 1) continue; let best = 1e9; for (const d of departs(L, dir)) best = Math.min(best, (((d + P.stops[j].dep - sec) % DAY) + DAY) % DAY); out.push({ L, dir, j, wait: best, at: (sec + best) % DAY, to: P.stops.at(-1).st }); } } return out.sort((a, b) => a.wait - b.wait).slice(0, max);
}
