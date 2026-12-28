// Большая карта: светофоры по общим часам и навигатор — кратчайший по времени путь и подсказки поворотов. Без экрана.
import { undelta } from './big-geo.mjs';

// ---------- светофоры: цикл 64 с, у каждого перекрёстка свой сдвиг; фазы 0 и 1 — поперечные дороги, 2 — пешеходный ----------
export const CYCLE = 64;
const PLAN = { 0: [0, 28], 1: [33, 59], 2: [0, 46] }; // зелёный с … по …; потом 3 с жёлтый
/** @returns {{ c: 'g'|'y'|'r'|'ry', left: number }} цвет и секунд до смены */
export function signal(id, phase, t) {
  const u = (((t + id * 17.3) % CYCLE) + CYCLE) % CYCLE, [a, b] = PLAN[phase], y = b + 3;
  if (u >= a && u < b) return { c: 'g', left: b - u };
  if (u >= b && u < y) return { c: 'y', left: y - u };
  const left = (a - u + CYCLE) % CYCLE; return { c: left < 2 ? 'ry' : 'r', left };
}

// ---------- граф ----------
const COST = [1, 1, 1.03, 1.1, 1.35, 2.2], MAXV = 100 / 3.6 * 1.05;
export class Graph {
  constructor() { this.edges = []; this.out = new Map(); this.names = []; this.poi = []; this.loaded = new Set(); }
  add(key, V) {
    if (this.loaded.has(key)) return; this.loaded.add(key); const base = this.names.length; this.names.push(...V.n); this.poi.push(...(V.p || []));
    for (const [a, b, m, sp, ni, d, tl] of V.e) {
      const P = undelta(d, 0, 0, 1); let L = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; P.forEach((p, i) => { if (i) L += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); });
      const cls = m & 7, e = { id: this.edges.length, a, b, cls, one: !!(m & 8), link: !!(m & 16), ln: m >> 5, sp, name: ni < 0 ? null : base + ni, P, L, x0, x1, z0, z1, tl: tl || null, w: (L / Math.max(2, (sp || 20) / 3.6)) * COST[cls] + (cls === 5 ? 6 : 0) };
      this.edges.push(e); for (const n of e.one ? [a] : [a, b]) { let q = this.out.get(n); if (!q) this.out.set(n, (q = [])); q.push(e); }
    }
  }
  nearest(x, z, max = 4000, minL = 0) {
    let best = null, bd = max;
    for (const e of this.edges) {
      if (e.L < minL || x < e.x0 - bd || x > e.x1 + bd || z < e.z0 - bd || z > e.z1 + bd) continue; let s = 0;
      for (let i = 1; i < e.P.length; i++) { const a = e.P[i - 1], b = e.P[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l || 1))), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(px - x, pz - z) + (e.cls === 5 ? 6 : 0); if (d < bd) { bd = d; best = { e, s: s + t * l, d, x: px, z: pz, yaw: Math.atan2(dx, dz) }; } s += l; }
    }
    return best;
  }
}
const angle = (d) => { d = (d + Math.PI) % (Math.PI * 2); return (d < 0 ? d + Math.PI * 2 : d) - Math.PI; };
// направление отрезка у начала (end = 0) или у конца (1), усреднённое по ~14 м; dir — куда едем
function heading(e, dir, end) { const P = dir > 0 ? e.P : [...e.P].reverse(), Q = end ? [...P].reverse() : P, a = Q[0]; let b = Q[1], l = 0; for (let i = 1; i < Q.length; i++) { b = Q[i]; l += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (l > 14) break; } return end ? Math.atan2(a[0] - b[0], a[1] - b[1]) : Math.atan2(b[0] - a[0], b[1] - a[1]); }

class Heap { constructor() { this.k = []; this.v = []; } get size() { return this.k.length; }
  push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.k, V = this.v, r = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; } }

/** Путь от (x, z, направление yaw) к (tx, tz). Состояние — отрезок и сторона движения, поэтому развороты и повороты стоят времени. */
export function route(G, x, z, yaw, tx, tz) {
  const A = G.nearest(x, z), B = G.nearest(tx, tz, 30000); if (!A || !B) return null;
  const n = G.edges.length, g = new Float64Array(n * 2).fill(Infinity), from = new Int32Array(n * 2).fill(-1), done = new Uint8Array(n * 2), Q = new Heap(), h = (px, pz) => Math.hypot(px - B.x, pz - B.z) / MAXV;
  const endOf = (e, dir) => (dir > 0 ? e.P[e.P.length - 1] : e.P[0]), open = (e, dir, c, f) => { const k = e.id * 2 + (dir > 0 ? 0 : 1); if (c < g[k]) { g[k] = c; from[k] = f; const p = endOf(e, dir); Q.push(c + h(p[0], p[1]), k); } };
  let best = Infinity, last = -1; const bw = B.e.w / (B.e.L || 1);
  const reach = (dir, c, f) => { const r = c + (dir > 0 ? B.s : B.e.L - B.s) * bw; if (r < best) { best = r; last = f; lastDir = dir; } }; let lastDir = 1;
  for (const dir of A.e.one ? [1] : [1, -1]) { // разворот на месте — если дорога сзади
    const back = Math.cos(A.yaw + (dir > 0 ? 0 : Math.PI) - yaw) < -0.2 ? 25 : 0, left = dir > 0 ? A.e.L - A.s : A.s, w = A.e.w / (A.e.L || 1);
    if (A.e === B.e && (dir > 0 ? B.s >= A.s : B.s <= A.s)) { const c = Math.abs(B.s - A.s) * w + back; if (c < best) { best = c; last = -2; lastDir = dir; } }
    open(A.e, dir, left * w + back, -2);
  }
  while (Q.size) {
    const k = Q.pop(); if (done[k]) continue; done[k] = 1; const e = G.edges[k >> 1], dir = k & 1 ? -1 : 1, c = g[k], p = endOf(e, dir); if (c + h(p[0], p[1]) >= best) break;
    const node = dir > 0 ? e.b : e.a, outs = G.out.get(node) || [], y0 = heading(e, dir, 1);
    for (const f of outs) for (const fd of f.a === node && (f.b === node && !f.one) ? [1, -1] : [f.a === node ? 1 : -1]) {
      if (fd < 0 && f.one) continue; let t = 0; if (f === e) t = outs.length > 1 ? 90 : 12; else { const a = angle(heading(f, fd, 0) - y0), q = Math.abs(a); t = q > 2.6 ? 30 : q > 0.9 ? (a > 0 ? 7 : 3) : 0; } // поворот налево дольше, чем направо
      if (outs.length > 2 && e.cls < 5) t += 1.5; if (f === B.e) reach(fd, c + t, k); open(f, fd, c + t + f.w, k);
    }
  }
  if (!Number.isFinite(best)) return null;
  const list = []; for (let k = last; k >= 0; k = from[k]) list.push([G.edges[k >> 1], k & 1 ? -1 : 1]); list.reverse();
  const cut = (e, dir, s0, s1) => { const out = []; let s = 0; const at = (q) => { let u = 0; for (let i = 1; i < e.P.length; i++) { const l = Math.hypot(e.P[i][0] - e.P[i - 1][0], e.P[i][1] - e.P[i - 1][1]); if (u + l >= q || i === e.P.length - 1) { const t = l ? Math.min(1, (q - u) / l) : 0; return [e.P[i - 1][0] + (e.P[i][0] - e.P[i - 1][0]) * t, e.P[i - 1][1] + (e.P[i][1] - e.P[i - 1][1]) * t]; } u += l; } }; const lo = Math.min(s0, s1), hi = Math.max(s0, s1); out.push(at(lo)); e.P.forEach((p, i) => { if (i) s += Math.hypot(p[0] - e.P[i - 1][0], p[1] - e.P[i - 1][1]); if (s > lo + 0.1 && s < hi - 0.1) out.push(p); }); out.push(at(hi)); return dir > 0 ? out : out.reverse(); };
  const parts = last === -2 ? [[A.e, lastDir, cut(A.e, lastDir, A.s, B.s)]] : [...list.map(([e, d], i) => [e, d, i ? (d > 0 ? e.P : [...e.P].reverse()) : cut(e, d, A.s, d > 0 ? e.L : 0)]), [B.e, lastDir, cut(B.e, lastDir, lastDir > 0 ? 0 : B.e.L, B.s)]];
  const pts = [], S = [], segs = []; let s = 0; for (const [e, d, P] of parts) { const s0 = s; for (const p of P) { const q = pts[pts.length - 1]; const l = q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0; if (q && l < 0.05) continue; s += l; pts.push(p); S.push(s); } segs.push({ a: e.a, b: e.b, d, s0, s1: s, sp: e.sp, cls: e.cls, name: e.name == null ? null : G.names[e.name] }); }
  return { pts, S, segs, steps: steps(G, parts, segs), dist: s, time: best, to: [B.x, B.z] };
}
// подсказки: где повернуть, на какую улицу, какими полосами
function steps(G, parts, segs) {
  const out = [];
  for (let i = 1; i < parts.length; i++) {
    const [e, d] = parts[i - 1], [f, fd] = parts[i], node = d > 0 ? e.b : e.a, others = (G.out.get(node) || []).filter((q) => q !== e && q !== f && (q.cls < 5 || f.cls === 5)); if (e === f && d === fd) continue;
    const a = angle(heading(f, fd, 0) - heading(e, d, 1)), p = out[out.length - 1], s = segs[i].s0;
    if (!others.length && Math.abs(a) < 2.6) { if (p && s - p.s < 28) { p.a += a; p.name = segs[i].name || p.name; } continue; }
    if (Math.abs(a) < 0.42 && !(p && s - p.s < 28)) continue; // прямо — молчим
    if (p && s - p.s < 28 && (Math.sign(a) === Math.sign(p.a) || Math.abs(a) < 0.42 || Math.abs(p.a) < 0.42)) { p.a += a; p.name = segs[i].name || p.name; continue; } // сложный перекрёсток — один манёвр
    out.push({ s, a, name: segs[i].name, tl: d > 0 ? e.tl : null, ln: e.one ? e.ln : Math.max(1, e.ln >> 1), e: i - 1 });
  }
  const res = [];
  for (const q of out) { const m = Math.abs(q.a); if (m < 0.42) continue; const side = q.a > 0 ? 'left' : 'right', type = m > 2.6 ? 'uturn' : m < 0.95 ? 'slight-' + side : side, bit = type === 'uturn' ? 8 : q.a > 0 ? 1 : 4;
    const L = q.tl || Array.from({ length: q.ln }, (_, k) => (k === 0 ? 1 : 0) | (k === q.ln - 1 ? 4 : 0) | (q.ln < 3 || (k > 0 && k < q.ln - 1) ? 2 : 0)); let ok = L.map((b) => !!(b & bit)); if (!ok.some(Boolean)) ok = L.map((_, k) => (q.a > 0 ? k === 0 : k === L.length - 1)); res.push({ s: q.s, type, name: q.name, lanes: L, ok }); }
  const end = segs[segs.length - 1]; res.push({ s: end.s1, type: 'arrive', name: end.name, lanes: [], ok: [] }); return res;
}
/** Поиск улиц и мест: сначала начало названия, потом ближе к игроку. */
export function find(G, q, x, z, max = 8) {
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[ʻʼ’‘`']/g, ''), w = norm(q).trim(); if (w.length < 2) return [];
  const score = (n) => { let b = 9; for (const s of n) { const t = norm(s), i = t.indexOf(w); if (i === 0) b = Math.min(b, 0); else if (i > 0) b = Math.min(b, /[\s"«(-]/.test(t[i - 1]) ? 1 : 2); } return b; };
  const hit = new Map(); G.names.forEach((n, i) => { const k = score(n); if (k < 9) hit.set(i, k); }); const st = new Map();
  if (hit.size) for (const e of G.edges) if (hit.has(e.name)) { const p = e.P[e.P.length >> 1], d = Math.hypot(p[0] - x, p[1] - z), key = G.names[e.name][0], o = st.get(key); if (!o || d < o.d) st.set(key, { kind: 'street', n: G.names[e.name], x: p[0], z: p[1], d, k: hit.get(e.name) }); }
  const poi = G.poi.map((p) => ({ kind: 'poi', n: [p[0], p[1]], x: p[2], z: p[3], d: Math.hypot(p[2] - x, p[3] - z), k: score([p[0], p[1]]) })).filter((p) => p.k < 9);
  const seen = new Set(); return [...st.values(), ...poi].sort((a, b) => a.k - b.k || a.d - b.d).filter((q) => !seen.has(q.n[0]) && seen.add(q.n[0])).slice(0, max);
}
