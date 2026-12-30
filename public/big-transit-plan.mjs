// Метро и автобусы «Большой карты»: разбор данных, расписание, поиск пути на транспорте. Без экрана.
// Данные — настоящие маршруты OpenStreetMap (tools/build-big-transit.py). Расписание расчётное: интервалы похожи на настоящие, но не взяты у перевозчика.
import { undelta } from './big-geo.mjs';
const hyp = Math.hypot;
export const FARE = 3; // 3000 сумов
export const cumul = (P) => { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return S; };
/** точка линии на метре s: { x, z, dx, dz } */
export function along(L, s, out = {}) { const S = L.C, P = L.P; let a = 1, b = S.length - 1; s = Math.max(0, Math.min(S[b], s)); while (a < b) { const m = (a + b) >> 1; if (S[m] < s) a = m + 1; else b = m; } const l = S[a] - S[a - 1] || 1e-6, t = (s - S[a - 1]) / l, p = P[a - 1], q = P[a]; out.x = p[0] + (q[0] - p[0]) * t; out.z = p[1] + (q[1] - p[1]) * t; out.dx = (q[0] - p[0]) / l; out.dz = (q[1] - p[1]) / l; return out; }
export function decode(J, a) {
  const P = (d) => undelta(d, a.x0, a.z0), at = (q) => [a.x0 + q[0] / 10, a.z0 + q[1] / 10], box = (L) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of L.P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return Object.assign(L, { x0, x1, z0, z1, C: cumul(L.P) }); };
  const stations = J.stations.map((s, i) => { const [x, z] = at(s.p); return { i, n: s.n, x, z, up: !!s.up, E: s.E.map(at), L: [], to: [] }; }), stops = J.stops.map((s, i) => { const [x, z] = at(s); return { i, x, z, n: s[2] || null, B: [] }; });
  const lines = J.lines.map((l, i) => { const L = box({ ...l, i, P: P(l.P), S: l.S }); L.S.forEach(([k], j) => stations[k].L.push([i, j])); return L; }), buses = J.buses.map((b, i) => { const B = box({ ...b, i, P: P(b.P) }); B.S.forEach(([k], j) => stops[k].B.push([i, j])); return B; });
  for (const [p, q] of J.walk) { stations[p].to.push(q); stations[q].to.push(p); }
  const grid = new Map(), key = (x, z) => Math.floor(x / 256) + ',' + Math.floor(z / 256), T = { id: a.id, lines, stations, stops, buses, near(x, z, r) { const out = []; for (let i = Math.floor((x - r) / 256); i <= Math.floor((x + r) / 256); i++) for (let j = Math.floor((z - r) / 256); j <= Math.floor((z + r) / 256); j++) for (const s of grid.get(i + ',' + j) || []) { const d = hyp(s.x - x, s.z - z); if (d <= r) out.push([s, d]); } return out.sort((p, q) => p[1] - q[1]); } };
  for (const s of stops) { const k = key(s.x, s.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); } return T;
}
// ---- расписание ----
const mins = (h) => { const [a, b] = h.split('-').map((q) => { const [x, y] = q.split(':'); return +x * 60 + +y; }); return [a, b <= a ? b + 1440 : b]; };
export const worksAt = (h, m) => { const [a, b] = mins(h); return (m >= a && m < b) || m + 1440 < b; };
export const headway = (kind, m) => { const peak = (m >= 420 && m < 570) || (m >= 1020 && m < 1170); return kind === 'metro' ? (peak ? 180 : m > 1290 || m < 360 ? 480 : 300) : peak ? 480 : 720; };
const DWELL = 24, VMAX = 16.5, ACC = 1.0;
export const runTime = (d) => (d > (VMAX * VMAX) / ACC ? d / VMAX + VMAX / ACC : 2 * Math.sqrt(d / ACC));
export const runAt = (d, t) => { const T = runTime(d), v = Math.min(VMAX, (T / 2) * ACC), ta = v / ACC; if (t <= 0) return 0; if (t >= T) return d; return t < ta ? (ACC * t * t) / 2 : t > T - ta ? d - (ACC * (T - t) ** 2) / 2 : (ACC * ta * ta) / 2 + v * (t - ta); };
function table(L, dir) { const k = dir > 0 ? 'T1' : 'T2'; if (L[k]) return L[k]; const N = L.S.length, out = []; let t = 0; for (let j = 0; j < N; j++) { const i = dir > 0 ? j : N - 1 - j; if (j) t += runTime(Math.abs(L.S[i][1] - L.S[i - dir][1])); out.push([i, t, t + DWELL]); t += DWELL; } out.total = t; return (L[k] = out); }
/** поезда линии сейчас: [{ s, dir, id, v }]; sec — секунды суток. Одинаково у всех игроков */
export function trains(L, sec) {
  const m = sec / 60; if (!worksAt(L.h, m)) return []; const H = headway('metro', m), out = [];
  for (const dir of [1, -1]) { const T = table(L, dir), off = (L.i * 53 + (dir < 0 ? 97 : 0)) % H; for (let t = ((((sec - off) % H) + H) % H), id = Math.floor((sec - off) / H); t < T.total; t += H, id--) { let k = 0; while (k < T.length - 1 && T[k + 1][1] <= t) k++; const [i, , dep] = T[k], s0 = L.S[i][1]; if (t <= dep || k === T.length - 1) { out.push({ s: s0, dir, id, v: 0 }); continue; } const s1 = L.S[T[k + 1][0]][1], d = Math.abs(s1 - s0), u = runAt(d, t - dep); out.push({ s: s0 + dir * u, dir, id, v: runAt(d, t - dep + 0.5) * 2 - u * 2 }); } } return out;
}
/** через сколько секунд автобус придёт на остановку j маршрута */
export function busEta(B, j, sec) { const m = sec / 60; if (!worksAt(B.h, m)) return null; const H = headway('bus', m), run = B.S[j][1] / 6.2 + j * 14, off = (B.i * 131) % H; return (((run + off - sec) % H) + H) % H; }
// ---- поиск пути: пешком, метро, автобус ----
class Heap { constructor() { this.a = []; } get size() { return this.a.length; } push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] <= k) break; a[i] = a[p]; i = p; } a[i] = [k, v]; } pop() { const a = this.a, r = a[0], x = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[c][0] >= x[0]) break; a[i] = a[c]; i = c; } a[i] = x; } return r; } }
const FOOT = 1.25, TWIST = 1.25; // шаг и поправка: пешком не по прямой
export const gate = (s, x, z) => s.E.reduce((b, e) => { const d = hyp(e[0] - x, e[1] - z); return d < b[2] ? [e[0], e[1], d] : b; }, [s.x, s.z, s.E.length ? 1e9 : hyp(s.x - x, s.z - z)]);
export function plan(T, from, to, sec, only = '') {
  const m = sec / 60, nS = T.stops.length, nM = T.stations.length, base = [nS + nM + 2]; let n = base[0]; const veh = []; T.lines.forEach((L) => { L.v0 = n; n += L.S.length * 2; veh.push(L); }); T.buses.forEach((B) => { B.v0 = n; n += B.S.length; });
  const A = nS + nM, Z = A + 1, g = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), how = new Array(n), Q = new Heap(), foot = (d) => (d * TWIST) / FOOT;
  const open = (k, c, f, h) => { if (c < g[k]) { g[k] = c; prev[k] = f; how[k] = h; Q.push(c, k); } };
  const endS = new Map(), endM = new Map(); for (const [s, d] of T.near(to[0], to[1], 1100)) endS.set(s.i, d); for (const s of T.stations) { const d = gate(s, ...to)[2]; if (d < 2200) endM.set(s.i, d); }
  g[A] = 0; Q.push(0, A); const direct = hyp(to[0] - from[0], to[1] - from[1]); if (direct < 3500 || only) open(Z, foot(direct), A, 'walk');
  const useM = only !== 'bus', useB = only !== 'metro', lineOn = T.lines.map((L) => useM && worksAt(L.h, m)), busOn = T.buses.map((B) => useB && worksAt(B.h, m)), done = new Uint8Array(n);
  const stop = (i, c, f) => { const s = T.stops[i]; for (const [b, j] of s.B) if (busOn[b] && j < T.buses[b].S.length - 1) open(T.buses[b].v0 + j, c + headway('bus', m) / 3 + 60, f, 'board'); };
  while (Q.size) {
    const [c, k] = Q.pop(); if (done[k]) continue; done[k] = 1; if (k === Z) break;
    if (k === A) { if (useB) for (const [s, d] of T.near(from[0], from[1], 1100)) open(s.i, foot(d), A, 'walk'); if (useM) for (const s of T.stations) { const d = gate(s, ...from)[2]; if (d < 3000) open(nS + s.i, foot(d), A, 'walk'); } continue; }
    if (k < nS) { const s = T.stops[k]; if (how[k] !== 'walk') { for (const [q, d] of T.near(s.x, s.z, 320)) if (q !== s) open(q.i, c + foot(d) + 20, k, 'walk'); if (useM) for (const q of T.stations) { const d = gate(q, s.x, s.z)[2]; if (d < 700) open(nS + q.i, c + foot(d), k, 'walk'); } } if (endS.has(k)) open(Z, c + foot(endS.get(k)), k, 'walk'); stop(k, c, k); continue; }
    if (k < A) { const s = T.stations[k - nS]; for (const [l, j] of s.L) if (lineOn[l]) { const L = T.lines[l]; if (j < L.S.length - 1) open(L.v0 + j * 2, c + headway('metro', m) / 2 + 70, k, 'board'); if (j > 0) open(L.v0 + j * 2 + 1, c + headway('metro', m) / 2 + 70, k, 'board'); } if (how[k] !== 'pass') for (const q of s.to) open(nS + q, c + 170, k, 'pass'); if (how[k] !== 'walk' && useB) for (const e of s.E.length ? s.E : [[s.x, s.z]]) for (const [q, d] of T.near(e[0], e[1], 420)) open(q.i, c + foot(d) + 60, k, 'walk'); if (endM.has(s.i)) open(Z, c + foot(endM.get(s.i)) + 60, k, 'walk'); continue; }
    const L = T.lines.find((q) => k >= q.v0 && k < q.v0 + q.S.length * 2); if (L) { const j = (k - L.v0) >> 1, d = (k - L.v0) & 1 ? -1 : 1; open(nS + L.S[j][0], c + 25, k, 'off'); const e = j + d; if (e >= 0 && e < L.S.length) open(L.v0 + e * 2 + (d < 0 ? 1 : 0), c + runTime(Math.abs(L.S[e][1] - L.S[j][1])) + DWELL, k, 'ride'); continue; }
    let lo = 0, hi = T.buses.length - 1; while (lo < hi) { const q = (lo + hi + 1) >> 1; if (T.buses[q].v0 <= k) lo = q; else hi = q - 1; } const B = T.buses[lo], j = k - B.v0; open(B.S[j][0], c + 8, k, 'off'); if (j < B.S.length - 1) open(k + 1, c + (B.S[j + 1][1] - B.S[j][1]) / 6.2 + 14, k, 'ride');
  }
  if (!Number.isFinite(g[Z])) return null; const seq = []; for (let k = Z; k >= 0; k = prev[k]) seq.push(k); seq.reverse();
  const legs = [], pos = (k) => (k === A ? { x: from[0], z: from[1] } : k === Z ? { x: to[0], z: to[1] } : k < nS ? { stop: k, x: T.stops[k].x, z: T.stops[k].z } : k < A ? { st: k - nS, x: T.stations[k - nS].x, z: T.stations[k - nS].z } : null);
  for (let i = 1; i < seq.length; i++) { const k = seq[i], h = how[k]; if (h === 'walk' || h === 'pass') { const p = pos(seq[i - 1]), q = pos(k); if (q.st != null && h === 'walk') { const e = gate(T.stations[q.st], p.x, p.z); q.x = e[0]; q.z = e[1]; } legs.push({ k: h, a: p, b: q, m: Math.round(hyp(q.x - p.x, q.z - p.z) * TWIST), t: g[k] - g[seq[i - 1]] }); } else if (h === 'board') { const L = T.lines.find((q) => k >= q.v0 && k < q.v0 + q.S.length * 2); let e = i; while (how[seq[e]] !== 'off') e++; const last = seq[e - 1]; legs.push(L ? { k: 'metro', l: L.i, d: (k - L.v0) & 1 ? -1 : 1, j0: (k - L.v0) >> 1, j1: (last - L.v0) >> 1, a: pos(seq[i - 1]), b: pos(seq[e]), n: Math.abs(((last - L.v0) >> 1) - ((k - L.v0) >> 1)), t: g[seq[e]] - g[seq[i - 1]] } : (() => { const B = T.buses.find((q) => k >= q.v0 && k < q.v0 + q.S.length); return { k: 'bus', r: B.i, j0: k - B.v0, j1: last - B.v0, a: pos(seq[i - 1]), b: pos(seq[e]), n: last - k, t: g[seq[e]] - g[seq[i - 1]] }; })()); i = e; } }
  let fare = 0, under = false; for (const l of legs) { if (l.k === 'bus') { fare += FARE; under = false; } else if (l.k === 'metro') { if (!under) fare += FARE; under = true; } else if (l.k === 'walk') under = false; }
  return { legs, time: g[Z], fare };
}
