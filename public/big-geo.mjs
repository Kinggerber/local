// Большая карта 1:1 — чистая геометрия: проекция, высоты, дороги, дома, рельеф. Без экрана: работает и в фоновом потоке, и в тестах.
// Всё в метрах: x — на восток, z — на юг, y — вверх. Геометрия куска считается от его угла, чтобы не терять точность вдали от начала координат.
import { ShapeUtils, Vector2 } from './vendor/three/three.module.min.js';

export const DT = 512, RT = 16384, HT = 65536, HC = 512, TALL = 32; // шаги кусков; дома выше TALL рисуются силуэтом города
const rad = Math.PI / 180;

// ---------- проекция (равноугольная коническая) ----------
export function projection(p) {
  const t = (f) => Math.tan(Math.PI / 4 + f / 2), a1 = p.p1 * rad, a2 = p.p2 * rad, l0 = p.lon0 * rad;
  const n = Math.log(Math.cos(a1) / Math.cos(a2)) / Math.log(t(a2) / t(a1)), F = (p.R * Math.cos(a1) * t(a1) ** n) / n, r0 = F / t(p.lat0 * rad) ** n;
  return {
    fwd(lat, lon) { const r = F / t(lat * rad) ** n, a = n * (lon * rad - l0); return [r * Math.sin(a), r * Math.cos(a) - r0]; },
    inv(x, z) { const q = r0 + z, r = Math.hypot(x, q); return [(2 * Math.atan((F / r) ** (1 / n)) - Math.PI / 2) / rad, (l0 + Math.atan2(x, q) / n) / rad]; },
  };
}
export const undelta = (d, ox = 0, oz = 0, k = 10) => { const p = []; let x = 0, z = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; z += d[i + 1]; p.push([ox + x / k, oz + z / k]); } return p; };

// ---------- мелочи ----------
export const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function vnoise(x, z) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v; }
export function inRing(x, z, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; }

// ---------- высоты: куски 131×131 (по одному ряду запаса), между точками — гладкая кривая ----------
export class Heights {
  constructor() { this.tiles = new Map(); this.fine = []; }
  /** точный рельеф курорта (сетка 32 м): по тем же треугольникам, что и земля рядом с героем */
  addFine(id, q) { if (this.fine.some((f) => f.id === id)) return; const h = new Float32Array(q.nx * q.nz); q.h.forEach((r, j) => { let s = 0; for (let i = 0; i < r.length; i++) h[j * q.nx + i] = (s += r[i]) / 10; }); this.fine.push({ id, x0: q.x0, z0: q.z0, nx: q.nx, nz: q.nz, st: q.st, W: (q.nx - 1) * q.st, D: (q.nz - 1) * q.st, lakes: q.lakes || [], h }); }
  fineAt(x, z) { for (const f of this.fine) if (x > f.x0 && z > f.z0 && x < f.x0 + f.W && z < f.z0 + f.D) return f; return null; }
  add(i, j, h, m) { this.tiles.set(i + ',' + j, { h, m }); }
  has(i, j) { return this.tiles.has(i + ',' + j); }
  at(x, z) {
    let w = 0, f = 0; const F = this.fine.length ? this.fineAt(x, z) : null;
    if (F) { const u = (x - F.x0) / F.st, v = (z - F.z0) / F.st, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * F.nx + i, h = F.h, n = F.nx; f = a + b <= 1 ? h[o] + (h[o + 1] - h[o]) * a + (h[o + n] - h[o]) * b : h[o + n + 1] + (h[o + n] - h[o + n + 1]) * (1 - a) + (h[o + 1] - h[o + n + 1]) * (1 - b); w = smooth(0, 700, Math.min(x - F.x0, z - F.z0, F.x0 + F.W - x, F.z0 + F.D - z)); if (w >= 1) return f; }
    const gx = x / HC, gz = z / HC, ci = Math.floor(gx), cj = Math.floor(gz), ti = Math.floor(ci / 128), tj = Math.floor(cj / 128), T = this.tiles.get(ti + ',' + tj);
    if (!T) return F ? f : 250;
    const i = ci - ti * 128, j = cj - tj * 128, fx = gx - ci, fz = gz - cj, h = T.h, W = 131;
    const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    const o = j * W + i, r0 = cr(h[o], h[o + 1], h[o + 2], h[o + 3], fx), r1 = cr(h[o + W], h[o + W + 1], h[o + W + 2], h[o + W + 3], fx), r2 = cr(h[o + 2 * W], h[o + 2 * W + 1], h[o + 2 * W + 2], h[o + 2 * W + 3], fx), r3 = cr(h[o + 3 * W], h[o + 3 * W + 1], h[o + 3 * W + 2], h[o + 3 * W + 3], fx);
    const c = cr(r0, r1, r2, r3, fz); return w ? c + (f - c) * w : c;
  }
  zone(x, z, bit) { // доля зоны 0..1
    const gx = x / HC, gz = z / HC, ci = Math.floor(gx), cj = Math.floor(gz), ti = Math.floor(ci / 128), tj = Math.floor(cj / 128), T = this.tiles.get(ti + ',' + tj); if (!T) return 0;
    const o = (cj - tj * 128 + 1) * 131 + (ci - ti * 128 + 1), fx = gx - ci, fz = gz - cj, b = (k) => (T.m[k] & bit ? 1 : 0);
    return (b(o) * (1 - fx) + b(o + 1) * fx) * (1 - fz) + (b(o + 131) * (1 - fx) + b(o + 132) * fx) * fz;
  }
}

// ---------- накопитель вершин ----------
class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.a = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(x, y, z, nx, ny, nz) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127); return this.p.length / 3 - 1; }
  out(attr = 0) {
    if (!this.p.length) return null;
    const o = { p: new Float32Array(this.p), n: new Int8Array(this.n), i: this.count > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i) };
    if (this.c.length) o.c = new Uint8Array(this.c);
    if (attr) { o.a = new Float32Array(this.a); o.as = attr; }
    return o;
  }
}
export const buffersOf = (o, out = []) => { if (o && typeof o === 'object') { if (ArrayBuffer.isView(o)) out.push(o.buffer); else for (const k in o) buffersOf(o[k], out); } return out; };

// ---------- дороги ----------
export function polyNormals(P) { // «вправо» в каждой точке, на изломе — биссектриса
  const N = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[Math.min(n - 1, i + 1)];
    let x1 = b[0] - a[0], z1 = b[1] - a[1], x2 = c[0] - b[0], z2 = c[1] - b[1]; const l1 = Math.hypot(x1, z1), l2 = Math.hypot(x2, z2);
    if (l1 > 1e-6) { x1 /= l1; z1 /= l1; } if (l2 > 1e-6) { x2 /= l2; z2 /= l2; } if (l1 <= 1e-6) { x1 = x2; z1 = z2; } if (l2 <= 1e-6) { x2 = x1; z2 = z1; }
    let mx = -(z1 + z2), mz = x1 + x2; const L = Math.hypot(mx, mz); if (L < 0.2) { mx = -z1; mz = x1; N.push([mx, mz]); continue; }
    mx /= L; mz /= L; const k = 1 / Math.max(0.6, mx * -z1 + mz * x1); N.push([mx * k, mz * k]);
  }
  return N;
}
// точки через ≤ step, чтобы лента лежала на рельефе; e — подъём (мост)
export function densify(P, E, step) {
  const q = [], e = [];
  for (let i = 0; i < P.length; i++) {
    if (i) { const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / step); for (let k = 1; k <= n; k++) { const t = k / (n + 1); q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); e.push(E ? E[i - 1] + (E[i] - E[i - 1]) * t : 0); } }
    q.push(P[i]); e.push(E ? E[i] : 0);
  }
  return [q, e];
}
// лента по осевой; attr(u, v, L) → добавочные числа вершины
function ribbon(B, P, Y, hw, lift, meta) {
  const N = polyNormals(P); let v = 0, L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  for (let i = 0; i < P.length; i++) {
    if (i) v += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    for (const s of [-1, 1]) { B.v(P[i][0] + N[i][0] * hw * s, Y(i, s) + lift, P[i][1] + N[i][1] * hw * s, 0, 1, 0); if (meta != null) B.a.push(hw * s, v, L, meta); }
    if (i) { const c = B.count - 2, a = c - 2; B.i.push(a, a + 1, c, a + 1, c + 1, c); }
  }
}
export const roadCode = (r) => r[2] + (r[3] & 1 ? 16 : 0) + r[0] * 32 + (r[3] & 2 ? 256 : 0) + (r[3] & 32 ? 512 : 0) + (r[3] & 64 ? 1024 : 0);

function roadsGeo(list, H, ox, oz, step, city) {
  const road = new Buf(), side = new Buf(), path = new Buf(), zebra = new Buf(), conc = new Buf(), lamps = [], elev = [];
  // полотна всех дорог куска: где дороги сходятся, перила раскрываются, а фонари не ставятся на проезжую часть
  const decks = []; list.forEach((r) => { if (r[0] > 5) return; const P = undelta(r[8]), hw = r[1] / 20; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i]; decks.push([r, ax, az, bx - ax, bz - az, hw, r[9] ? r[9][i - 1] / 10 : 0, r[9] ? r[9][i] / 10 : 0, Math.min(ax, bx) - hw, Math.max(ax, bx) + hw, Math.min(az, bz) - hw, Math.max(az, bz) + hw]); } });
  const onDeck = (r, x, z, e) => decks.some((d) => { if (d[0] === r || x < d[8] || x > d[9] || z < d[10] || z > d[11]) return false; const L2 = d[3] * d[3] + d[4] * d[4] || 1, t = Math.max(0, Math.min(1, ((x - d[1]) * d[3] + (z - d[2]) * d[4]) / L2)); return Math.abs(d[6] + (d[7] - d[6]) * t - e) < 1.6 && Math.hypot(d[1] + d[3] * t - x, d[2] + d[4] * t - z) < d[5] - 0.1; });
  for (const r of list) {
    const [cls, w10, , fl] = r, hw = w10 / 20; if (cls === 7 && !city) continue;
    const [P, E] = densify(undelta(r[8]), r[9]?.map((e) => e / 10), r[9] && city ? 5 : step), up = !!r[9], g = P.map((p) => H.at(ox + p[0], oz + p[1]));
    const N = up ? polyNormals(P) : null;
    // на ровном месте край ленты лежит на земле, на мосту — на одной высоте с осью
    const NN = N || polyNormals(P), Y = (off) => (i, s) => (up && E[i] > 0.05 ? g[i] + E[i] : H.at(ox + P[i][0] + NN[i][0] * off * s, oz + P[i][1] + NN[i][1] * off * s));
    if (cls <= 5) {
      const order = 0.05 + (5 - cls) * 0.006;
      ribbon(road, P, Y(hw), hw, order, roadCode(r));
      if (city && cls <= 4 && !(fl & 8)) { const extra = cls <= 3 ? 2.6 : 1.3; if (!up) { ribbon(side, P, Y(hw + extra), hw + extra, 0.02, 0); ribbon(side, P, Y(hw + 0.2), hw + 0.2, 0.038, 1); } }
      if (up) {
        const br = !!(fl & 4);
        for (let i = 0; i < P.length; i++) {
          const y = g[i] + E[i] + 0.02, dn = br && E[i] > 2 ? y - 1 : g[i] - 0.6;
          for (const s of [-1, 1]) { const x = P[i][0] + N[i][0] * (hw + 0.25) * s, z = P[i][1] + N[i][1] * (hw + 0.25) * s, top = E[i] > 1.4 && !onDeck(r, x, z, E[i]) ? y + 0.85 : y - 0.12; conc.v(x, top, z, N[i][0] * s, 0, N[i][1] * s); conc.v(x, dn, z, N[i][0] * s, 0, N[i][1] * s); conc.c.push(172, 170, 164, 150, 147, 140); }
          if (br && E[i] > 2) for (const s of [-1, 1]) { conc.v(P[i][0] + N[i][0] * (hw + 0.25) * s, dn, P[i][1] + N[i][1] * (hw + 0.25) * s, 0, -1, 0); conc.c.push(120, 118, 114); } else for (let k = 0; k < 2; k++) { conc.v(P[i][0], g[i] - 0.6, P[i][1], 0, -1, 0); conc.c.push(120, 118, 114); }
          if (i) { const c = conc.count - 6, a = c - 6; conc.i.push(a, c, a + 1, a + 1, c, c + 1, a + 2, a + 3, c + 2, a + 3, c + 3, c + 2, a + 4, c + 4, a + 5, a + 5, c + 4, c + 5); }
          if (i) elev.push([ox + P[i - 1][0], oz + P[i - 1][1], g[i - 1] + E[i - 1], ox + P[i][0], oz + P[i][1], g[i] + E[i], hw + 0.2]);
        }
        if (br) { let acc = 14; for (let i = 1; i < P.length; i++) { acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc < 26 || E[i] < 4) continue; acc = 0; for (const s of [-0.5, 0.5]) box(conc, P[i][0] + N[i][0] * hw * s, g[i] - 0.5, P[i][1] + N[i][1] * hw * s, 0.6, E[i] - 0.4, 0.6, [160, 158, 152]); } }
      }
      if (city && cls <= 3 && !(fl & 8)) { let acc = 20; for (let i = 1; i < P.length; i++) { acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc < 34) continue; acc = 0; const s = lamps.length % 2 ? 1 : -1, off = hw + 0.9; if (onDeck(r, P[i][0] + NN[i][0] * off * s, P[i][1] + NN[i][1] * off * s, up ? E[i] : 0)) { acc = 28; continue; } lamps.push([P[i][0] + NN[i][0] * off * s, Y(off)(i, s), P[i][1] + NN[i][1] * off * s, Math.atan2(-NN[i][0] * s, -NN[i][1] * s)]); } }
      if (city && cls <= 4 && (r[10] || r[11])) { // стоп-линии у светофоров и стрелки по полосам
        const Q = undelta(r[8]), S = [0]; for (let i = 1; i < Q.length; i++) S.push(S[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const L = S[S.length - 1], one = fl & 1;
        const spot = (s, d) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const l = S[i] - S[i - 1] || 1, t = (s - S[i - 1]) / l, a = Q[i - 1], b = Q[i], x = ((b[0] - a[0]) / l) * d, z = ((b[1] - a[1]) / l) * d, e = up ? (r[9][i - 1] + (r[9][i] - r[9][i - 1]) * t) / 10 : 0; return (u, v) => { const px = a[0] + (b[0] - a[0]) * t + x * v - z * u, pz = a[1] + (b[1] - a[1]) * t + z * v + x * u; return [px, H.at(ox + px, oz + pz) + e + 0.095, pz]; }; }; // u — вправо по ходу, v — вперёд
        const poly = (f, ps, tri) => { const n = zebra.count; for (const [u, v] of ps) { const p = f(u, v); zebra.v(p[0], p[1], p[2], 0, 1, 0); zebra.a.push(0, 0, 1, 0); } for (const k of tri) zebra.i.push(n + k); }, quad = (f, u0, u1, v0, v1) => poly(f, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [0, 1, 2, 0, 2, 3]);
        for (const [sd, d] of r[10] || []) quad(spot(Math.max(0.5, Math.min(L - 0.5, sd / 10)), d), one ? 0.2 - hw : 0.15, hw - 0.2, -0.45, 0);
        const lanes = r[11], stop = (r[10] || []).find((q) => q[1] > 0), end = stop ? stop[0] / 10 : L - 8, w = lanes ? (hw * 2) / lanes.length : 0;
        if (lanes) for (const back of [9, 45]) if (end - back > 4) { const f0 = spot(end - back, 1); lanes.forEach((bits, k) => { const c = -hw + w * (k + 0.5), f = (u, v) => f0(c + u, v); quad(f, -0.09, 0.09, -2.4, bits & 2 ? 1.2 : 0.4); if (bits & 2) poly(f, [[-0.38, 1.1], [0.38, 1.1], [0, 2.5]], [0, 1, 2]); for (const [bit, m] of [[1, -1], [4, 1], [8, -1]]) if (bits & bit) { const o = m > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; poly(f, [[0, 0], [m * 0.6, 0], [m * 0.6, 0.18], [0, 0.4]], o); poly(f, [[m * 0.55, -0.3], [m * 1.25, 0.09], [m * 0.55, 0.5]], m > 0 ? [0, 1, 2] : [0, 2, 1]); } }); }
      }
    } else if (cls === 7) ribbon(zebra, P, (i, s) => Y(hw)(i, s), hw, 0.1, 0);
    else ribbon(path, P, Y(hw), hw, 0.03);
  }
  return { road: road.out(4), side: side.out(4), path: path.out(), zebra: zebra.out(4), conc: conc.out(), lamps: new Float32Array(lamps.flat()), elev };
}
function box(B, x, y, z, hx, h, hz, col) {
  const F = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  for (const [nx, , nz] of F) { const tx = -nz, tz = nx, a = B.count; for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { B.v(x + (nx + tx * s) * (hx / 1), y + t * h, z + (nz + tz * s) * hz, nx, 0, nz); B.c.push(...col); } B.i.push(a, a + 2, a + 1, a, a + 3, a + 2); }
}

// ---------- плоские участки: газоны, вода ----------
function flat(B, ring, holes, yOf, maxEdge, col) {
  const c = ring.map(([x, z]) => new Vector2(x, z)), h = holes.map((r) => r.map(([x, z]) => new Vector2(x, z)));
  let tris; try { tris = ShapeUtils.triangulateShape(c, h); } catch { return; }
  const pts = ring.concat(...holes), st = tris.map((t) => t.map((k) => pts[k])); let guard = 6000;
  while (st.length && guard-- > 0) {
    const t = st.pop(), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), e = [d(t[0], t[1]), d(t[1], t[2]), d(t[2], t[0])], m = Math.max(...e), k = e.indexOf(m);
    if (m > maxEdge) { const a = t[k], b = t[(k + 1) % 3], q = t[(k + 2) % 3], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; st.push([a, mid, q], [mid, b, q]); continue; }
    const cr = (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]), id = t.map(([x, z]) => { const i = B.v(x, yOf(x, z), z, 0, 1, 0); if (col) B.c.push(...col); return i; });
    if (cr > 0) B.i.push(id[0], id[1], id[2]); else B.i.push(id[0], id[2], id[1]);
  }
}

// ---------- дома ----------
const WALL = { // цвета стен по виду дома: светлая штукатурка, панель, стекло, кирпич
  0: [[226, 214, 190], [214, 196, 162], [232, 226, 212], [198, 176, 142], [220, 204, 180], [205, 190, 170], [190, 150, 120]],
  1: [[222, 214, 198], [206, 200, 188], [228, 208, 176], [198, 204, 206], [216, 190, 160], [236, 232, 222]],
  2: [[118, 142, 158], [150, 165, 172], [206, 202, 194], [96, 116, 132], [186, 178, 166]],
  3: [[232, 222, 200], [220, 206, 178], [236, 232, 226]], 4: [[170, 168, 162], [186, 176, 160], [150, 154, 156]], 5: [[214, 184, 132], [226, 206, 168]], 6: [[190, 192, 194]], 8: [[216, 184, 136], [208, 174, 126], [222, 194, 150]], 9: [[204, 168, 122], [198, 162, 116]], 10: [[206, 172, 126], [198, 164, 118], [212, 182, 138]], 11: [[206, 172, 126]], 12: [[204, 176, 134], [196, 166, 122], [214, 188, 148], [188, 158, 118]],
};
const ROOF = [[122, 116, 110], [146, 92, 70], [104, 112, 118], [150, 140, 126], [98, 118, 104], [168, 164, 158]];
export function buildingRings(b) { return b.slice(6).map((d) => undelta(d)); }
const round = (P, cx, cz) => { let a = 1e9, b = 0; for (const [x, z] of P) { const r = Math.hypot(x - cx, z - cz); a = Math.min(a, r); b = Math.max(b, r); } return b < a * 1.22 && b < 16; }; // круглое: барабан купола или минарет
// код стены: вид + 16·зерно + 2048·высота в полуметрах + 2²¹·материал (1 кирпич, 2 панель, 3 штукатурка, 4 стекло)
const code = (kind, seed, h, mat = 0) => kind + seed * 16 + Math.min(1023, Math.max(1, Math.round(h * 2))) * 2048 + mat * 2097152;
function quad(B, ps, n, col, uv, L, w) { // четыре точки по кругу; лицом — куда смотрит n
  const k = B.count, [a, b, c] = ps, nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  ps.forEach((p, i) => { B.v(...p, ...n); B.c.push(...col); B.a.push(uv[i][0], uv[i][1], L, w); }); if (nx * n[0] + ny * n[1] + nz * n[2] > 0) B.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else B.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
}
// выступ на стене: x, z — точка стены, t — вдоль, n — наружу; лицо и бока — вида kind, верх и низ — гладкие
function bump(B, x, z, nx, nz, w, out, y0, y1, base, col, w4, cap = col, thin = 0) { // thin: 1 — отвес без верха и низа, 2 — горизонтальная труба без торцов
  const tx = -nz, tz = nx, P = (t, o, y) => [x + tx * t + nx * o, y, z + tz * t + nz * o], h = w / 2, a = y0 - base, b = y1 - base;
  quad(B, [P(-h, out, y0), P(h, out, y0), P(h, out, y1), P(-h, out, y1)], [nx, 0, nz], col, [[0, a], [w, a], [w, b], [0, b]], w, w4);
  if (thin < 2) for (const s of [-1, 1]) quad(B, [P(h * s, 0, y0), P(h * s, out, y0), P(h * s, out, y1), P(h * s, 0, y1)], [tx * s, 0, tz * s], col, [[0, a], [out, a], [out, b], [0, b]], out, w4);
  if (thin !== 1) for (const [y, n] of [[y0, -1], [y1, 1]]) quad(B, [P(-h, 0, y), P(h, 0, y), P(h, out, y), P(-h, out, y)], [0, n, 0], cap, [[0, 0], [0, 0], [0, 0], [0, 0]], 0, 15);
}
// ---------- конструкции: новостройки, стройки, мелочи на крышах и у стен ----------
const NEW = [ // стена, акцент, металл — сочетания современных домов
  [[226, 222, 212], [92, 74, 58], [60, 62, 66]], [[206, 198, 184], [58, 60, 64], [44, 46, 50]], [[236, 236, 232], [150, 104, 66], [70, 72, 76]], [[190, 170, 146], [232, 228, 218], [66, 62, 58]], [[168, 172, 176], [226, 226, 222], [48, 52, 58]], [[214, 186, 150], [120, 72, 50], [72, 66, 60]], [[232, 226, 208], [104, 122, 116], [58, 66, 64]],
  [[168, 104, 78], [228, 220, 204], [52, 48, 46]], [[96, 98, 102], [196, 158, 98], [40, 42, 46]], [[242, 241, 237], [44, 46, 50], [44, 46, 50]], [[204, 140, 104], [240, 232, 216], [84, 62, 50]], [[196, 206, 194], [244, 242, 234], [70, 82, 76]],
], PLINTH = [[122, 116, 106], [104, 100, 96], [134, 118, 98], [96, 92, 90], [128, 108, 92]], Z0 = [[0, 0], [0, 0], [0, 0], [0, 0]];
// новостройка: пилоны на всю высоту, парящие плиты балконов с ограждением, витрины внизу, венец на крыше
function modern(B, M, q) {
  const { a, dx, dz, L, nx, nz, y0, top, c1, c2, glass, seed, i } = q, at = (t) => [a[0] + dx * t, a[1] + dz * t], H = top - y0, fh = glass ? 3.5 : 3.1;
  if (L < 1.2) return; { const [x, z] = at(L / 2), k = 1.6 + (seed % 4) * 0.5; if (L > 3) { bump(B, x, z, nx, nz, L + 0.3, 0.16, top - 0.25, top + 0.12, y0, c2, 15); bump(B, x, z, nx, nz, L + 0.3, 0.16, top + k - 0.32, top + k, y0, c2, 15); for (let t = 0; t <= Math.floor(L / 3.2); t++) { const [px, pz] = at(Math.min(L - 0.15, 0.15 + t * 3.2)); bump(B, px, pz, nx, nz, 0.16, 0.16, top + 0.1, top + k - 0.3, y0, c2, 15, c2, 1); } } } // венец
  const n = Math.max(1, Math.floor(L / 3)), cw = L / n, m = 3 + (seed % 3), step = glass ? 1 : m, style = glass ? 0 : Math.floor(seed / 7) % 3; if (L > 5 && style !== 1) for (let j = 0; j <= n; j += step) { const [x, z] = at(Math.min(L - 0.2, Math.max(0.2, j * cw))); bump(B, x, z, nx, nz, glass ? 0.12 : 0.42, glass ? 0.22 : 0.3, y0 - 0.3, top + 0.1, y0, glass ? c2 : c1, 15, c2, 1); }
  if (L > 7) { const [x, z] = at(L / 2); bump(B, x, z, nx, nz, L + 0.2, 0.55, y0 + 4.05, y0 + 4.4, y0, c2, 15); } // козырёк над магазинами
  if (style && M && L > 3.5) { const nf = Math.min(32, Math.floor((H - 0.6) / fh)), [x, z] = at(L / 2);
    if (style === 1) for (let f = 2; f <= nf; f++) bump(M, x, z, nx, nz, L + (f % 3 ? 0.5 : 0.9), f % 3 ? 0.28 : 0.5, y0 + f * fh - 0.2, y0 + f * fh + 0.2, y0, f % 3 ? c1.map((c) => Math.min(255, c * 1.06)) : c2, 15); // ленты перекрытий вокруг дома
    else for (let f = 2; f + 2 <= nf; f += 3) for (let j = (f + i) % 2; j + 1 < n; j += 4) { const w = Math.min(2, n - j) * cw - 0.3, [u, v] = at(j * cw + w / 2 + 0.15), y1 = y0 + f * fh + 0.05, y2 = y1 + 3 * fh - 0.45; for (const e of [-1, 1]) { const [p, q2] = at(j * cw + 0.15 + (e < 0 ? 0.11 : w - 0.11)); bump(M, p, q2, nx, nz, 0.22, 0.75, y1, y2, y0, c1, 15); } for (const y of [y1, y2]) bump(M, u, v, nx, nz, w, 0.75, y - 0.12, y + 0.12, y0, c1, 15); } } // выступающие рамы на три этажа
  if (!M || glass || L < 8) return; const nf = Math.min(28, Math.floor((H - 1) / fh)); // балконы: через простенок, плита и стеклянное ограждение
  for (let j = 0; j + 1 < n; j += m) { const w = Math.min(m - 1, n - j) * cw * (seed % 2 ? 1 : 0.62) - 0.5; if (w < 2) continue; const [x, z] = at(Math.min(L - w / 2 - 0.3, (j + (m > 3 && seed % 2 ? 1.5 : 1)) * cw + 0.1)); if ((i + j / m + seed) % 3 === 2) continue;
    for (let f = 2; f < nf; f++) { const y = y0 + f * fh; bump(M, x, z, nx, nz, w, 1.25, y - 0.16, y, y0, [214, 212, 206], 15); bump(M, x, z, nx, nz, w, 1.2, y, y + 1.02, y0, [158, 172, 174], 15, [70, 74, 78], 1); const [ox, oz] = [x + nx * 0.02, z + nz * 0.02]; bump(M, ox, oz, nx, nz, w + 0.04, 1.24, y + 1.0, y + 1.06, y0, c2, 15, c2, 2); } }
}
// мелочи: спутниковые тарелки, баки и солнечные нагреватели на крышах, айваны у домов, портики у общественных зданий, навесы
function extras(M, q) {
  const { P, y0, top, h, typ, nw, glass, rs, s, s2, col, cx, cz } = q; let bi = 0, bl = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > bl) { bl = l; bi = i; } } if (bl < 4) return;
  const a = P[bi], b = P[(bi + 1) % P.length], tx = (b[0] - a[0]) / bl, tz = (b[1] - a[1]) / bl; let nx = tz, nz = -tx; if (inRing((a[0] + b[0]) / 2 + nx * 0.4, (a[1] + b[1]) / 2 + nz * 0.4, P)) { nx = -nx; nz = -nz; } const at = (t, o) => [a[0] + tx * t + nx * o, a[1] + tz * t + nz * o];
  if (q.roof && typ < 4 && rs !== 1 && rs !== 2) { // плоская крыша
    const n = Math.min(typ === 1 || nw ? 9 : 6, Math.floor((bl * h) / 60) + (typ ? 2 : 0)); for (let k = 0; k < n; k++) { const r = hash(cx + k * 7.3, cz - k * 3.1), r2 = hash(cz + k * 5.7, cx + k), [x, z] = at(bl * (0.08 + 0.84 * r), -(1.4 + r2 * 7)); if (!inRing(x, z, P) || !inRing(x + 1.2, z + 1.2, P) || !inRing(x - 1.2, z - 1.2, P)) continue; const w = (k + Math.floor(s * 5)) % 5;
      if (w === 0) dish(M, x, top, z, s * 0.6 + 2.6); else if (w === 1) { bump(M, x, z, nx, nz, 1.5, 1.1, top, top + 1.15, top, [186, 190, 192], 15, [140, 144, 148]); bump(M, x + tx * 0.35, z + tz * 0.35, nx, nz, 0.5, 0.5, top + 1.15, top + 1.35, top, [96, 100, 104], 15); } else if (w === 2) solar(M, x, top, z, 3); else if (w === 3) { bump(M, x, z, nx, nz, 0.6, 0.6, top, top + 1.7, top, [160, 120, 92], 15, [90, 84, 80]); bump(M, x - nx * 0.05, z - nz * 0.05, nx, nz, 0.76, 0.76, top + 1.7, top + 1.8, top, [110, 106, 100], 15); } else for (let e = 0; e < 3; e++) bump(M, x, z, nx, nz, 0.05, 0.05, top + (e ? 2 + e * 0.5 : 0), top + (e ? 2.05 + e * 0.5 : 3.4), top, [120, 122, 124], 15); }
  } else if (typ === 0 && rs === 3 && s > 0.35 && h < 9) { const [x, z] = at(bl * (0.2 + s2 * 0.6), 0.12); if (s > 0.7) dish(M, x, top - 0.7, z, 2.6 + s2); }
  if (typ === 0 && h < 5.5 && bl > 7 && s2 > 0.66) { // айван: навес на резных столбах
    const w = Math.min(bl - 1, 9), y1 = Math.min(top - 0.25, y0 + 3.1), [x, z] = at(bl / 2, 0), wd = [122, 84, 54]; bump(M, x, z, nx, nz, w, 1.9, y1 - 0.14, y1, y0, wd, 15, [146, 112, 80]); bump(M, x, z, nx, nz, w, 1.8, y0 - 0.4, y0 + 0.28, y0, [150, 138, 122], 15); const n = Math.max(2, Math.round(w / 2.3)); for (let k = 0; k <= n; k++) { const [px, pz] = at(bl / 2 - w / 2 + 0.12 + ((w - 0.24) * k) / n, 1.62); for (const [d, e, f] of [[0.16, 0.28, y1 - y0 - 0.14], [0.27, 0.28, 0.75], [0.3, y1 - y0 - 0.5, y1 - y0 - 0.14]]) bump(M, px - nx * (d / 2 - 0.08), pz - nz * (d / 2 - 0.08), nx, nz, d, d, y0 + e, y0 + f, y0, wd, 15, wd, 1); }
  }
  if (typ === 3 && !nw && !glass && h > 6.5 && h < 24 && bl > 20 && s > 0.45) { // портик: ступени, колонны, антаблемент и фронтон
    const w = Math.min(bl * 0.42, 21), dp = 3, ht = Math.min(h - 0.9, 10.5), [x, z] = at(bl / 2, 0), c = col.map((e) => Math.min(255, e * 1.08)), n = Math.max(4, 2 * Math.round(w / 6.4)); for (let k = 0; k < 3; k++) bump(M, x, z, nx, nz, w + 1.2 - k * 0.3, dp + 1.2 - k * 0.35, y0 - 0.5, y0 + 0.16 * (k + 1), y0, [168, 162, 150], 15);
    for (let k = 0; k < n; k++) { const [px, pz] = at(bl / 2 - w / 2 + 0.5 + ((w - 1) * k) / (n - 1), dp - 0.5); post(M, px, y0 + 0.46, pz, 0.42, ht - 1.3, c); }
    bump(M, x, z, nx, nz, w + 0.4, dp + 0.15, y0 + ht - 0.85, y0 + ht, y0, c, 15); const A = at(bl / 2 - w / 2 - 0.2, dp + 0.15), C = at(bl / 2 + w / 2 + 0.2, dp + 0.15), A0 = at(bl / 2 - w / 2 - 0.2, 0), C0 = at(bl / 2 + w / 2 + 0.2, 0), Q = at(bl / 2, dp + 0.15), Q0 = at(bl / 2, 0), y = y0 + ht, yk = Math.min(top + 0.9, y + w * 0.13);
    quad(M, [[A[0], y, A[1]], [C[0], y, C[1]], [Q[0], yk, Q[1]], [Q[0], yk, Q[1]]], [nx, 0, nz], c.map((e) => e * 0.94), Z0, 0, 15); for (const [U, V] of [[A, A0], [C, C0]]) quad(M, [[U[0], y, U[1]], [Q[0], yk, Q[1]], [Q0[0], yk, Q0[1]], [V[0], y, V[1]]], [0, 1, 0], [150, 126, 104], Z0, 0, 15);
  }
}
function post(M, x, y, z, r, h, c) { const n = 8; for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, b = ((k + 1) / n) * 6.2832, m = (a + b) / 2, P = (e, rr, yy) => [x + Math.cos(e) * rr, yy, z + Math.sin(e) * rr]; quad(M, [P(a, r, y), P(b, r, y), P(b, r * 0.86, y + h), P(a, r * 0.86, y + h)], [Math.cos(m), 0, Math.sin(m)], c, Z0, 0, 15); } for (const [yy, d, e] of [[y, 0.3, 0.16], [y + h, 0.3, 0.2]]) bump(M, x, z - r - 0.1, 0, 1, r * 2 + 0.2, r * 2 + 0.2, yy - (yy > y ? e : 0), yy + (yy > y ? 0 : e), y, c, 15); }
function dish(M, x, y, z, a) { const nx = Math.cos(a), nz = Math.sin(a); bump(M, x - nx * 0.1, z - nz * 0.1, nx, nz, 0.06, 0.06, y, y + 0.9, y, [110, 112, 114], 15); const n = 8, C = [x, y + 0.95, z], p = (k) => { const e = (k / n) * 6.2832, u = Math.cos(e) * 0.45, v = Math.sin(e) * 0.45; return [x - nz * u + nx * (0.12 + v * 0.35), y + 0.95 + v * 0.9, z + nx * u + nz * (0.12 + v * 0.35)]; }; for (let k = 0; k < n; k++) { quad(M, [C, p(k), p(k + 1), C], [nx, -0.35, nz], [214, 214, 210], Z0, 0, 15); quad(M, [C, p(k), p(k + 1), C], [-nx, 0.35, -nz], [170, 172, 172], Z0, 0, 15); } }
function solar(M, x, y, z, n) { for (let k = 0; k < n; k++) { const u = x + (k - n / 2) * 1.12; quad(M, [[u, y + 0.25, z + 0.75], [u + 1.06, y + 0.25, z + 0.75], [u + 1.06, y + 1.15, z - 0.75], [u, y + 1.15, z - 0.75]], [0, 0.85, 0.5], [26, 38, 66], Z0, 0, 15); quad(M, [[u, y + 0.23, z + 0.75], [u + 1.06, y + 0.23, z + 0.75], [u + 1.06, y + 1.13, z - 0.75], [u, y + 1.13, z - 0.75]], [0, -0.85, -0.5], [150, 152, 154], Z0, 0, 15); } }
// стройка: каркас — плиты и колонны, кладка нижних этажей, сетка на лесах, забор, бытовки, башенный кран
function site(B, M, P, h, H, ox, oz, crane) {
  let y0 = -1e9, cx = 0, cz = 0, ar = 0, per = 0; P.forEach(([x, z], i) => { y0 = Math.max(y0, H.at(ox + x, oz + z)); cx += x; cz += z; const q = P[(i + 1) % P.length]; ar += x * q[1] - q[0] * z; per += Math.hypot(q[0] - x, q[1] - z); }); cx /= P.length; cz /= P.length; const s = hash(Math.round(ox + cx), Math.round(oz + cz)), fh = 3.3, nf = Math.max(2, Math.round(h / fh)), done = Math.floor(nf * (0.2 + s * 0.45)), con = [158, 150, 136], sg = ar > 0 ? 1 : -1, brick = s > 0.5 ? [178, 112, 84] : [190, 188, 182];
  let tris = []; try { tris = ShapeUtils.triangulateShape(P.map(([x, z]) => new Vector2(x, z)), []); } catch { return; }
  const plate = (y, up) => { const k = B.count; for (const [x, z] of P) { B.v(x, y, z, 0, up, 0); B.c.push(...con); B.a.push(0, 0, 0, 15); } for (const [a, q, c] of tris) { const A = P[a], Q = P[q], C = P[c], cr = (Q[1] - A[1]) * (C[0] - A[0]) - (Q[0] - A[0]) * (C[1] - A[1]); if (cr * up > 0) B.i.push(k + a, k + q, k + c); else B.i.push(k + a, k + c, k + q); } };
  for (let f = 0; f <= nf; f++) { const y = y0 + f * fh; plate(y, 1); if (f) plate(y - 0.22, -1); for (let i = 0; i < P.length; i++) { const a = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l < 0.2) continue; const nx = ((q[1] - a[1]) / l) * sg, nz = (-(q[0] - a[0]) / l) * sg; quad(B, [[a[0], y - (f ? 0.22 : 1.8), a[1]], [q[0], y - (f ? 0.22 : 1.8), q[1]], [q[0], y, q[1]], [a[0], y, a[1]]], [nx, 0, nz], con, Z0, 0, 15);
    if (f < done && l > 1) { const g = 0.18, n = Math.max(1, Math.round(l / 5)); for (let k = 0; k < n; k++) { const t0 = (k + 0.04) / n, t1 = (k + (hash(k + f * 3, i + s * 9) > 0.25 ? 0.96 : 0.5)) / n, W = (t, yy) => [a[0] + (q[0] - a[0]) * t - nx * g, yy, a[1] + (q[1] - a[1]) * t - nz * g], w = (t1 - t0) * l; quad(B, [W(t0, y), W(t1, y), W(t1, y + fh - 0.22), W(t0, y + fh - 0.22)], [nx, 0, nz], brick, [[0, 0], [w, 0], [w, 3.08], [0, 3.08]], w, 15); } }
    if (f === nf) for (let t = 0; t < l; t += 1.6) bump(M, a[0] + ((q[0] - a[0]) * t) / l - nx * 0.4, a[1] + ((q[1] - a[1]) * t) / l - nz * 0.4, nx, nz, 0.03, 0.03, y, y + 0.9, y, [132, 84, 58], 15); } } // арматура наверху
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } const st = Math.max(5.6, Math.sqrt(((x1 - x0) * (z1 - z0)) / 60)); // колонны сеткой
  for (let x = x0 + 0.5; x < x1; x += st) for (let z = z0 + 0.5; z < z1; z += st) if (inRing(x, z, P)) bump(B, x, z - 0.2, 0, 1, 0.42, 0.42, y0, y0 + nf * fh + (hash(x, z) > 0.5 ? 1.3 : 0), y0, con, 15, con, 1); for (const [x, z] of P) bump(B, x + (cx - x) * 0.03, z + (cz - z) * 0.03, 0, 1, 0.4, 0.4, y0, y0 + nf * fh, y0, con, 15, con, 1);
  // забор из профлиста и сетка
  for (let i = 0; i < P.length; i++) { const a = P[i], q = P[(i + 1) % P.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l < 1) continue; const nx = ((q[1] - a[1]) / l) * sg, nz = (-(q[0] - a[0]) / l) * sg, o = 2.6, mx = (a[0] + q[0]) / 2 + nx * o, mz = (a[1] + q[1]) / 2 + nz * o, gy = H.at(ox + mx, oz + mz); for (const e of [0, 0.05]) bump(B, mx + nx * e, mz + nz * e, nx, nz, l + 2, 0.03, gy - 0.4, gy + 2.05, gy, s > 0.6 ? [46, 92, 140] : [70, 120, 84], 15); if (l > 9 && i % 2 === 0 && done > 1) { const top = y0 + Math.min(nf, done + 2) * fh; bump(B, (a[0] + q[0]) / 2, (a[1] + q[1]) / 2, nx, nz, l * 0.86, 1.1, y0 + 2.6, top, y0, [104, 142, 116], 15, [120, 122, 120], 1); if (l > 9 && i % 2 === 0) for (let t = -l * 0.43; t <= l * 0.43; t += 2.4) bump(B, (a[0] + q[0]) / 2 - nz * t + nx * 1.12, (a[1] + q[1]) / 2 + nx * t + nz * 1.12, nx, nz, 0.06, 0.06, y0 - 0.4, y0 + Math.min(nf, done + 2) * fh + 0.9, y0, [150, 152, 154], 15, undefined, 1); } }
  if (crane) tower(B, x1 + 4.5, (z0 + z1) / 2, H.at(ox + x1 + 4.5, oz + (z0 + z1) / 2), y0 + nf * fh + 11, Math.min(48, Math.max(26, (x1 - x0) * 0.8 + 12)), s * 6.28);
}
function tower(B, x, z, y, yt, len, a) { // башенный кран: решётка из поясов и раскосов
  const c = [226, 170, 34], beam = (p, q, w) => { const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l], u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let r = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const rl = Math.hypot(...r); r = r.map((e) => e / rl); const v = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]]; for (const [A, C] of [[r, v], [v, r]]) for (const s of [1, -1]) quad(B, [p.map((e, i) => e + (A[i] * s - C[i]) * w), q.map((e, i) => e + (A[i] * s - C[i]) * w), q.map((e, i) => e + (A[i] * s + C[i]) * w), p.map((e, i) => e + (A[i] * s + C[i]) * w)], A.map((e) => e * s), c, Z0, 0, 15); };
  const E = [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]], n = Math.ceil((yt - y) / 2.6); for (const [u, v] of E) beam([x + u, y - 1, z + v], [x + u, yt, z + v], 0.07); for (let k = 0; k < n; k++) for (let e = 0; e < 4; e++) { const p = E[e], q = E[(e + 1) % 4], s = k % 2; beam([x + (s ? p : q)[0], y + k * 2.6, z + (s ? p : q)[1]], [x + (s ? q : p)[0], Math.min(yt, y + (k + 1) * 2.6), z + (s ? q : p)[1]], 0.035); }
  bump(B, x, z - 2.2, 0, 1, 4.4, 4.4, y - 0.8, y + 0.5, y, [160, 158, 152], 15); const co = Math.cos(a), si = Math.sin(a), at = (t, o, h) => [x + co * t - si * o, yt + h, z + si * t + co * o]; for (const o of [-0.6, 0.6]) beam(at(-13, o, 0.4), at(len, o, 0.4), 0.07); beam(at(0, 0, 1.6), at(len, 0, 1.5), 0.06); beam(at(0, 0, 0), at(0, 0, 7), 0.12); beam(at(0, 0, 7), at(len * 0.66, 0, 1.6), 0.03); beam(at(0, 0, 7), at(-12, 0, 0.6), 0.03);
  for (let t = 0, k = 0; t < len - 1.5; t += 1.8, k++) { beam(at(t, k % 2 ? -0.6 : 0.6, 0.4), at(t + 1.8, 0, 1.55), 0.028); beam(at(t, k % 2 ? 0.6 : -0.6, 0.4), at(t + 1.8, 0, 1.55), 0.028); } const w = at(-11, 0, 0), g = at(1.6, 1.3, 0); bump(B, w[0] - si * -0.9, w[2] + co * -0.9, -si, co, 2.6, 1.8, yt - 1.9, yt + 0.5, yt, [150, 150, 146], 15); bump(B, g[0], g[2], -si, co, 1.5, 1.3, yt - 1.7, yt + 0.4, yt, [232, 232, 226], 15); const hk = at(len * 0.6, 0, 0); beam([hk[0], yt + 0.3, hk[2]], [hk[0], yt - 9, hk[2]], 0.02); bump(B, hk[0], hk[2] - 0.2, 0, 1, 0.4, 0.4, yt - 9.6, yt - 9, yt, [190, 60, 40], 15);
}
// шале и горный отель: каменный низ, бревно и доска выше, крутая двускатная крыша со свесами, резные балконы, труба
const LOG = [[176, 120, 74], [150, 100, 62], [196, 144, 94], [128, 86, 56]], SHING = [[92, 58, 44], [70, 74, 80], [64, 86, 72], [116, 66, 46]], DARK = [74, 46, 28];
function lodge(B, M, q) {
  const { P, rings, y0, h, s, s2, cx, cz, seed } = q, n = P.length, wd = LOG[Math.floor(s * 3.99)], rc = SHING[Math.floor(s2 * 3.99)], st = [148, 142, 132], z4 = [[0, 0], [0, 0], [0, 0], [0, 0]]; let ar = 0, bi = 0, bl = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); ar += a[0] * b[1] - b[0] * a[1]; if (l > bl) { bl = l; bi = i; } } ar /= 2; if (bl < 1.5) return;
  const e0 = P[bi], e1 = P[(bi + 1) % n], tx = (e1[0] - e0[0]) / bl, tz = (e1[1] - e0[1]) / bl; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, z] of P) { const u = x * tx + z * tz, v = -x * tz + z * tx; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const W = v1 - v0, L = u1 - u0, box = Math.abs(ar) > W * L * 0.8 && rings.length === 1, gab = box && W < 24, low = h < 5.4, top = y0 + Math.max(low ? 3.1 : 0, h), C = (u, v) => [u * tx - v * tz, u * tz + v * tx], pt = (u, v, y) => { const [x, z] = C(u, v); return [x, y, z]; }, g0 = low ? 0.75 : 3.1;
  const wall = (a, b, y1, y2, col, w, out = 0) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) return; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if (inRing((a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2, P)) { nx = -nx; nz = -nz; } quad(B, [[a[0] + nx * out, y1, a[1] + nz * out], [b[0] + nx * out, y1, b[1] + nz * out], [b[0] + nx * out, y2, b[1] + nz * out], [a[0] + nx * out, y2, a[1] + nz * out]], [nx, 0, nz], col, [[0, y1 - y0], [l, y1 - y0], [l, y2 - y0], [0, y2 - y0]], l, w); return [nx, nz, l]; };
  const wk = code(0, seed, top - y0, 6), R4 = box ? [C(u0, v0), C(u1, v0), C(u1, v1), C(u0, v1)] : P; rings.forEach((R0, ri) => { const R = ri || !box ? R0 : R4; for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length], N = wall(a, b, y0 - 1.8, top, wd, wk); if (!N || ri) continue; const [nx, nz, l] = N, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; if (M && low) bump(M, mx, mz, nx, nz, l + 0.2, 0.12, y0 - 1.8, y0 + 0.62, y0, st, code(0, seed, 1, 7), [160, 154, 144]);
    if (M) for (const [x, z] of [a]) for (let k = 0, y = y0 + g0; y < top - 0.2 && k < 60; k++, y += 0.34) { bump(M, x - dx * 0.08 - nx * 0.2, z - dz * 0.08 - nz * 0.2, nx, nz, 0.3, 0.4, y, y + 0.22, y0, wd.map((c) => c * 1.12), 15, wd, 2); } // торцы брёвен в углу
    if (!M || l < 5) continue; const nf = Math.floor((top - y0 + 0.4) / 3.1); for (let f = 1; f < Math.min(9, nf); f++) { const y = y0 + f * 3.1, w = l * (seed % 2 ? 0.94 : 0.7), o = 1.25; if (l > 90) break; bump(M, mx, mz, nx, nz, w, o, y - 0.16, y, y0, DARK, 15, [138, 98, 64]); const g = o - 0.05; bump(M, mx + nx * (g - 0.04), mz + nz * (g - 0.04), nx, nz, w, 0.08, y + 0.92, y + 1.04, y0, DARK, 15, [120, 80, 50]); bump(M, mx + nx * (g - 0.02), mz + nz * (g - 0.02), nx, nz, w, 0.045, y + 0.14, y + 0.84, y0, wd.map((c) => c * 1.1), code(14, 5, 1), wd, 1); const m = Math.max(1, Math.round(w / 3.4)); for (let k = 0; k <= m; k++) { const t = -w / 2 + 0.08 + ((w - 0.16) * k) / m; bump(M, mx + dx * t + nx * (g - 0.1), mz + dz * t + nz * (g - 0.1), nx, nz, 0.13, 0.14, y, y + (f < nf - 1 || gab ? Math.min(3, top - y - 0.1) : 1.1), y0, DARK, 15, DARK, 1); } } // балкон во всю стену: резные доски и столбы
  } });
  const slab = (a, b, c, d) => { const X = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), Y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), Z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), l = Math.hypot(X, Y, Z) || 1, g = Y < 0 ? -1 : 1, N = [(X / l) * g, (Y / l) * g, (Z / l) * g], w = Math.hypot(b[0] - a[0], b[2] - a[2]), t = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]); quad(B, [a, b, c, d], N, rc, [[0, 0], [w, 0], [w, t], [0, t]], w, 12); const o = (p) => [p[0], p[1] - 0.2, p[2]]; if (M) { quad(M, [o(a), o(b), o(c), o(d)], [-N[0], -N[1], -N[2]], [112, 76, 48], z4, 0, 15); for (const [p, r] of [[a, b], [b, c], [d, a]]) { const ex = r[0] - p[0], ez = r[2] - p[2], el = Math.hypot(ex, ez) || 1; let nx = ez / el, nz = -ex / el; if ((p[0] - cx) * nx + (p[2] - cz) * nz < 0) { nx = -nx; nz = -nz; } quad(M, [[p[0], p[1] - 0.24, p[2]], [r[0], r[1] - 0.24, r[2]], [r[0], r[1] + 0.03, r[2]], [p[0], p[1] + 0.03, p[2]]], [nx, 0, nz], DARK, z4, 0, 15); } } };
  if (gab) { // конёк вдоль длинной стороны; у больших домов — поперечные фронтоны-мансарды
    const along = L >= W, pit = W < 9 ? 0.85 : W < 15 ? 0.62 : 0.46, D = along ? W : L, rh = (D / 2) * pit, ov = M ? 1.1 : 0.7, vm = along ? (v0 + v1) / 2 : (u0 + u1) / 2, a0 = along ? u0 : v0, a1 = along ? u1 : v1, b0 = along ? v0 : u0, b1 = along ? v1 : u1, p = (a, b, y) => (along ? pt(a, b, y) : pt(b, a, y)), yk = top + rh, ye = top - ov * pit;
    slab(p(a0 - ov, b0 - ov, ye), p(a1 + ov, b0 - ov, ye), p(a1 + ov, vm, yk), p(a0 - ov, vm, yk)); slab(p(a0 - ov, b1 + ov, ye), p(a1 + ov, b1 + ov, ye), p(a1 + ov, vm, yk), p(a0 - ov, vm, yk));
    for (const [a, sg] of [[a0, -1], [a1, 1]]) { const A = p(a, b0, top), E = p(a, b1, top), K = p(a, vm, yk - 0.05), N = along ? [tx * sg, 0, tz * sg] : [-tz * sg, 0, tx * sg]; quad(B, [A, E, K, K], N, wd, [[0, top - y0], [D, top - y0], [D / 2, yk - y0], [D / 2, yk - y0]], D, code(0, seed, yk - y0, 6)); if (rh > 2.6) { const [x, , z] = p(a, vm, 0), w = Math.min(2.4, D * 0.2); bump(B, x, z, N[0], N[2], w, 0.1, top + 0.35, top + Math.min(2.2, rh * 0.55), y0, [92, 74, 52], 15, DARK); if (M) { bump(M, x, z, N[0], N[2], w - 0.24, 0.16, top + 0.47, top + Math.min(2.2, rh * 0.55) - 0.12, top + 0.47, [40, 50, 58], code(7, 30, 2)); } } }
    if (L > 22 && along && !low) { const k = Math.min(5, Math.floor(L / 13)), w = Math.min(4.6, D * 0.42); for (let i = 0; i < k; i++) for (const sd of [-1, 1]) { const u = a0 + ((i + 0.5) * L) / k, b = sd < 0 ? b0 : b1, N = [-tz * sd, 0, tx * sd], y1 = top + 1.7, y2 = y1 + w * 0.42, vi = b - sd * Math.min(D / 2, 2.2 / pit + 1.2), f = (uu, y) => p(uu, b + sd * 0.12, y); quad(B, [f(u - w / 2, top - 0.3), f(u + w / 2, top - 0.3), f(u + w / 2, y1), f(u - w / 2, y1)], N, wd, [[0, 3.1], [w, 3.1], [w, 5.1], [0, 5.1]], w, code(0, seed, 7, 6)); quad(B, [f(u - w / 2, y1), f(u + w / 2, y1), f(u, y2), f(u, y2)], N, wd, z4, 0, 15); for (const s3 of [-1, 1]) { quad(B, [p(u + (s3 * w) / 2, b, top - 0.3), p(u + (s3 * w) / 2, vi, top + 1.2), p(u + (s3 * w) / 2, vi, y1), p(u + (s3 * w) / 2, b, y1)], [tx * s3, 0, tz * s3], wd, z4, 0, 15); slab(p(u + s3 * (w / 2 + 0.5), b + sd * 0.7, y1 - 0.42), p(u, b + sd * 0.7, y2 + 0.06), p(u, vi - sd * 1.6, y2 + 0.06), p(u + s3 * (w / 2 + 0.5), vi, y1 - 0.42)); } } }
    if (M) for (let k = 0; k < (L > 25 ? 3 : 1); k++) { const [x, , z] = p(a0 + (a1 - a0) * (k + 0.7) / (L > 25 ? 3 : 1.4), vm + (b1 - b0) * 0.12, 0); bump(M, x, z, 1, 0, 0.75, 0.75, top + rh * 0.4, yk + 1.05, top, st, code(0, seed, 1, 7), DARK); }
  } else { // сложный план: плоская кровля с широким деревянным карнизом и мансардным скатом по кругу
    const cnt = B.count; let tr = []; try { tr = ShapeUtils.triangulateShape(P.map(([x, z]) => new Vector2(x, z)), rings.slice(1).map((r) => r.map(([x, z]) => new Vector2(x, z)))); } catch { tr = []; } const all = [].concat(...rings); for (const [x, z] of all) { B.v(x, top, z, 0, 1, 0); B.c.push(...rc); B.a.push(x, z, 2, 31); } for (const t of tr) { const [a, b, c] = t.map((k) => all[k]); if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0) B.i.push(cnt + t[0], cnt + t[1], cnt + t[2]); else B.i.push(cnt + t[0], cnt + t[2], cnt + t[1]); }
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.4) continue; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if (inRing((a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2, P)) { nx = -nx; nz = -nz; } const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, o = 0.95, O = (p, d, k, y) => [p[0] + nx * d + dx * k, y, p[1] + nz * d + dz * k]; slab(O(a, o, -0.5, top - 0.5), O(b, o, 0.5, top - 0.5), O(b, -0.25, 0, top + 1.25), O(a, -0.25, 0, top + 1.25)); quad(B, [O(a, -0.25, 0, top), O(b, -0.25, 0, top), O(b, -0.25, 0, top + 1.25), O(a, -0.25, 0, top + 1.25)], [-nx, 0, -nz], wd, z4, 0, 15); }
  }
}
const GATE = [[44, 92, 84], [38, 72, 112], [96, 60, 40], [70, 78, 84], [30, 104, 70], [112, 84, 52], [130, 132, 134]], CANOPY = [150, 146, 140];
function buildingsGeo(list, H, ox, oz, filter, T = {}, fine = false, M = new Buf()) { // fine — подробный кусок: парапеты, трубы, кондиционеры, свесы крыш
  const B = new Buf(), D = new Buf(), X = T.x || {}; // M — мелочи: трубы, кондиционеры, свесы; рисуются только рядом
  for (let bi = 0; bi < list.length; bi++) {
    const b = list[bi]; if (!filter(b)) continue; const real = X[bi];
    const [h10, mh10, typ, rs, rh10] = b, rings = buildingRings(b), P = rings[0]; if (P.length < 3) continue; if (b.nw === 2) { site(B, fine ? M : new Buf(), P, h10 / 10, H, ox, oz, b.crane); continue; }
    let y0 = 1e9, cx = 0, cz = 0; for (const [x, z] of P) { y0 = Math.min(y0, H.at(ox + x, oz + z)); cx += x; cz += z; } cx /= P.length; cz /= P.length;
    const s = hash(Math.round(ox + cx), Math.round(oz + cz)), s2 = hash(Math.round(oz + cz), Math.round(ox + cx)), pal = WALL[typ] || WALL[0], wc = pal[Math.floor(s * pal.length)], f = 0.92 + s2 * 0.14, nw = b.nw || 0, NP = nw === 1 && NEW[Math.floor(s2 * NEW.length)], mat = nw === 1 && typ < 3 ? 5 : real?.[2] || 0, col = nw === 1 ? NP[0] : real?.[0] || (mat === 1 && typ < 5 ? [172, 118, 86] : wc).map((c) => Math.min(255, c * f)), rc = nw === 1 ? [150, 152, 154] : real?.[1] || (typ > 8 ? [176, 150, 116] : typ === 0 ? ROOF[Math.floor(s2 * ROOF.length)] : ROOF[s2 > 0.5 ? 0 : 5]).map((c) => c * (0.92 + s * 0.14));
    if (H.fine?.length && !mh10 && !nw && typ < 4 && h10 < 340 && H.fineAt(ox + cx, oz + cz) && (y0 > 1150 || (y0 > 780 && (typ === 2 ? s < 0.75 : s < 0.22)))) { lodge(B, fine ? M : null, { P, rings, y0, h: h10 / 10, typ, s, s2, cx, cz, seed: Math.floor(s2 * 97), at: (x, z) => H.at(ox + x, oz + z) }); continue; } // горы: шале и отели в горном стиле
    const bot = mh10 ? y0 + mh10 / 10 : y0 - 1.6, top = y0 + h10 / 10, glass = mat === 4 || (nw === 1 && typ === 2 && !b.res) || (typ === 2 && !b.res && !real?.[0] && (s > 0.45 || h10 > 450) && h10 > 75) ? 1 : 0, kind = glass ? 7 : typ === 12 ? 0 : nw === 1 ? 1 : typ, seed = Math.floor(s2 * 97), w4 = code(kind, seed, h10 / 10, mat);
    let acs = 0; rings.forEach((R, ri) => {
      let area = 0; for (let i = 0; i < R.length; i++) { const a = R[i], q = R[(i + 1) % R.length]; area += a[0] * q[1] - q[0] * a[1]; }
      const sg = (area > 0 ? 1 : -1) * (ri ? -1 : 1); let u = 0;
      for (let i = 0; i < R.length; i++) {
        const a = R[i], q = R[(i + 1) % R.length], dx = q[0] - a[0], dz = q[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05) continue;
        const nx = (dz / L) * sg, nz = (-dx / L) * sg, k = B.count;
        for (const [p, y, t] of [[a, bot, 0], [q, bot, L], [a, top, 0], [q, top, L]]) { B.v(p[0], y, p[1], nx, 0, nz); B.c.push(...col); B.a.push(t, y - y0, L, w4); }
        if (sg > 0) B.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); else B.i.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); u += L;
        if (fine && !mh10 && !ri && typ < 6) {
          const tx = dx / L, tz = dz / L, sd = hash(Math.round(ox + a[0]), Math.round(oz + a[1])), at2 = (t) => [a[0] + tx * t, a[1] + tz * t];
          if (rs !== 3 && rs !== 1 && rs !== 2 && h10 > 55 && L > 1.5 && !glass && !nw) { // парапет плоской крыши
            const ph = 0.6, w = 0.24, c1 = col.map((c) => c * 0.96), c2 = [150, 148, 142], O2 = (p, o, y) => [p[0] - nx * o, y, p[1] - nz * o], z0 = [[0, 0], [0, 0], [0, 0], [0, 0]];
            quad(B, [O2(a, 0, top), O2(q, 0, top), O2(q, 0, top + ph), O2(a, 0, top + ph)], [nx, 0, nz], c1, z0, 0, 15); quad(B, [O2(a, w, top), O2(q, w, top), O2(q, w, top + ph), O2(a, w, top + ph)], [-nx, 0, -nz], c1, z0, 0, 15); quad(B, [O2(a, -0.05, top + ph), O2(q, -0.05, top + ph), O2(q, w, top + ph), O2(a, w, top + ph)], [0, 1, 0], c2, z0, 0, 15);
          }
          if (!nw && !glass && kind < 4 && L > 0.8 && h10 > 26) { const [px, pz] = at2(L / 2), ph = typ ? 0.72 : 0.42; bump(M, px, pz, nx, nz, L + 0.12, 0.07, y0 - 0.6, y0 + ph, y0, PLINTH[Math.floor(s * PLINTH.length)], 15, [168, 164, 154]); } // цоколь выступает из стены
          if (L > (typ ? 7 : 9) && h10 > 26 && !glass && kind !== 5 && !nw) { const [px, pz] = at2(0.3); bump(M, px, pz, nx, nz, 0.11, 0.13, y0 + 0.25, top - 0.05, y0, typ ? [150, 152, 150] : [120, 96, 74], 15, undefined, 1); } // водосток
          if ((kind === 1 || kind === 0) && !nw && L > 6 && sd > 0.62) { const [px, pz] = at2(L / 2), gy = y0 + (kind === 1 ? 2.92 : Math.min(2.75, h10 / 10 - 0.35)); bump(M, px, pz, nx, nz, L - 0.5, 0.1, gy, gy + 0.055, y0, [214, 170, 44], 15, undefined, 2); const [vx, vz] = at2(0.6 + sd); bump(M, vx, vz, nx, nz, 0.055, 0.1, y0 + 0.1, gy, y0, [214, 170, 44], 15, undefined, 1); } // газовая труба
          if (kind < 4 && !nw && L > 2.2 && acs < 16) { const bw = kind === 3 ? 3.3 : kind === 0 ? 3.4 : 3, fh = kind === 3 ? 3.5 : 3.1, n = Math.max(1, Math.floor(L / bw)), cw = L / n, nf = Math.floor((h10 / 10 - 0.4) / fh); // кондиционеры под окнами
            for (let f = kind ? 1 : 0; f < nf; f++) for (let j = 0; j < n && acs < 16; j++) { const r = hash(j * 3.7 + sd * 91, f * 5.3 + i); if (r > (kind === 1 ? 0.13 : 0.1)) continue; const [px, pz] = at2((j + 0.5) * cw + (r > 0.05 ? 0.25 : -0.3)), yy = y0 + f * fh + (kind ? 0.12 : 1.95); bump(M, px, pz, nx, nz, 0.82, 0.34, yy, yy + 0.56, yy, [206, 205, 198], code(14, 4, 1), [190, 190, 184]); acs++; } }
        }
        if (nw === 1) { if (!mh10 && !ri) modern(B, fine ? M : null, { a, dx: dx / L, dz: dz / L, L, nx, nz, y0, top, c1: NP[1], c2: NP[2], glass, seed, i, ox, oz }); }
        else if (kind === 1 && !mh10 && h10 >= 80 && L >= 11 && !ri) { // лоджии столбцами: своя у каждого этажа, застеклены кто как
          const n = Math.max(1, Math.floor(L / 3)), cw = L / n, m = seed % 3, on = (j) => (m === 0 ? j % 4 === 1 || j % 4 === 2 : m === 1 ? j % 3 === 1 : j % 5 === 1 || j % 5 === 3), nf = Math.floor((h10 / 10 - 0.3) / 3.1);
          if (L > 14.5 || seed % 2) for (let j = 0; j < n; j++) if (on(j) && (j > 0 || n < 4)) { const t = ((j + 0.5) * cw) / L; bump(B, a[0] + dx * t, a[1] + dz * t, nx, nz, cw * 0.94, 1.05, y0 + 3.1, y0 + nf * 3.1 + 0.25, y0, col, code(13, (seed * 7 + j * 13 + i * 5) % 97, nf * 3.1), rc); }
        } else if ((kind === 2 || kind === 3) && !mh10 && L > 7 && !ri && h10 < 320 && h10 > 45) bump(B, (a[0] + q[0]) / 2, (a[1] + q[1]) / 2, nx, nz, L + 0.5, 0.38, top - 0.32, top + 0.1, y0, col.map((c) => c * 0.94), 15); // карниз
      }
    });
    if (fine && !mh10) extras(M, { P, y0, top, h: h10 / 10, typ, nw, glass, rs, s, s2, col, ox, oz, cx, cz, roof: rs !== 3 });
    let rd = null; const vr = (x, y, z, n, c) => { const i = B.v(x, y, z, ...n); B.c.push(...c); if (rd) B.a.push((x - P[0][0]) * rd[0] + (z - P[0][1]) * rd[1], y - top, 1, 12); else B.a.push(x, z, 2, 31); return i; };
    if (rs === 3 && P.length === 4 && h10 < 160) { // двускатная с вальмами: конёк вдоль длинной стороны
      const e = (i) => Math.hypot(P[(i + 1) % 4][0] - P[i][0], P[(i + 1) % 4][1] - P[i][1]), o = e(0) + e(2) > e(1) + e(3) ? 0 : 1, eave = fine ? 0.45 : 0, q = [0, 1, 2, 3].map((k) => { const [x, z] = P[(k + o) % 4]; if (!eave) return [x, z]; const p1 = P[(k + o + 1) % 4], p0 = P[(k + o + 3) % 4], a1 = Math.hypot(x - p1[0], z - p1[1]) || 1, a0 = Math.hypot(x - p0[0], z - p0[1]) || 1; return [x + ((x - p1[0]) / a1 + (x - p0[0]) / a0) * eave, z + ((z - p1[1]) / a1 + (z - p0[1]) / a0) * eave]; }); // свес крыши
      if (eave) { const z0 = [[0, 0], [0, 0], [0, 0], [0, 0]], b1 = [118, 88, 62], cxx = (q[0][0] + q[2][0]) / 2, czz = (q[0][1] + q[2][1]) / 2; quad(M, q.map(([x, z]) => [x, top - 0.2, z]), [0, -1, 0], b1, z0, 0, 15); for (let i = 0; i < 4; i++) { const a = q[i], c = q[(i + 1) % 4], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; let nx = (c[1] - a[1]) / l, nz = (a[0] - c[0]) / l; if ((a[0] - cxx) * nx + (a[1] - czz) * nz < 0) { nx = -nx; nz = -nz; } quad(M, [[a[0], top - 0.2, a[1]], [c[0], top - 0.2, c[1]], [c[0], top - 0.03, c[1]], [a[0], top - 0.03, a[1]]], [nx, 0, nz], b1, z0, 0, 15); }
        if (s2 > 0.45) bump(M, cx + (P[0][0] - cx) * 0.35, cz + (P[0][1] - cz) * 0.35, 1, 0, 0.5, 0.5, top + 0.2, top + 2.1 + s * 0.6, top, [150, 96, 72], 15, [90, 80, 74]); } // дымоход
      const m1 = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2], m0 = [(q[3][0] + q[0][0]) / 2, (q[3][1] + q[0][1]) / 2], wd = Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1]), ln = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) || 1, ins = Math.min(0.45, (wd * 0.35) / ln), rh = rh10 / 10 || Math.min(3.2, wd * 0.28);
      rd = [(m1[0] - m0[0]) / ln, (m1[1] - m0[1]) / ln];
      const r0 = [m0[0] + (m1[0] - m0[0]) * ins, m0[1] + (m1[1] - m0[1]) * ins], r1 = [m1[0] + (m0[0] - m1[0]) * ins, m1[1] + (m0[1] - m1[1]) * ins];
      for (const t of [[q[0], q[1], r1, 0], [q[0], r1, r0, 0], [q[2], q[3], r0, 1], [q[2], r0, r1, 1], [q[1], q[2], r1, 2], [q[3], q[0], r0, 2]]) {
        const y = (p) => (p === r0 || p === r1 ? top + rh : top - 0.05), A = [t[0][0], y(t[0]), t[0][1]], C = [t[1][0], y(t[1]), t[1][1]], G = [t[2][0], y(t[2]), t[2][1]];
        let nx = (C[1] - A[1]) * (G[2] - A[2]) - (C[2] - A[2]) * (G[1] - A[1]), ny = (C[2] - A[2]) * (G[0] - A[0]) - (C[0] - A[0]) * (G[2] - A[2]), nz = (C[0] - A[0]) * (G[1] - A[1]) - (C[1] - A[1]) * (G[0] - A[0]); const L = Math.hypot(nx, ny, nz) || 1, sg = ny < 0 ? -1 : 1, n = [(nx / L) * sg, (ny / L) * sg, (nz / L) * sg];
        const i = [A, C, G].map((p) => vr(...p, n, rc)); if (sg > 0) B.i.push(...i); else B.i.push(i[0], i[2], i[1]);
      }
      continue;
    }
    const c2 = P.map(([x, z]) => new Vector2(x, z)), hs = rings.slice(1).map((r) => r.map(([x, z]) => new Vector2(x, z))); let tris = []; try { tris = ShapeUtils.triangulateShape(c2, hs); } catch { tris = []; }
    const all = [].concat(...rings), base = B.count; for (const [x, z] of all) vr(x, top, z, [0, 1, 0], rc);
    for (const t of tris) { const [a, q, c] = t.map((k) => all[k]), cr = (q[1] - a[1]) * (c[0] - a[0]) - (q[0] - a[0]) * (c[1] - a[1]); if (cr > 0) B.i.push(base + t[0], base + t[1], base + t[2]); else B.i.push(base + t[0], base + t[2], base + t[1]); }
    if (mh10) { const lo = B.count; for (const [x, z] of all) { B.v(x, bot, z, 0, -1, 0); B.c.push(...col.map((c) => c * 0.8)); B.a.push(0, 0, 0, 15); } for (const t of tris) { const [a, q, c] = t.map((k) => all[k]), cr = (q[1] - a[1]) * (c[0] - a[0]) - (q[0] - a[0]) * (c[1] - a[1]); if (cr > 0) B.i.push(lo + t[0], lo + t[2], lo + t[1]); else B.i.push(lo + t[0], lo + t[1], lo + t[2]); } } // низ нависающей части
    if (!mh10 && !nw && rs !== 1 && rs !== 2 && h10 >= 80 && h10 < 400 && typ < 4 && inRing(cx, cz, P)) for (let k = 0; k < (typ === 1 ? 1 : 3); k++) { // выходы на крышу и вентиляция
      const e = P[(k * 2) % P.length], t = typ === 1 ? 0 : 0.45, x = cx + (e[0] - cx) * t, z = cz + (e[1] - cz) * t, w = typ === 1 ? 2.6 : 1.7, l = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) || 1; bump(B, x, z, (P[1][1] - P[0][1]) / l, (P[0][0] - P[1][0]) / l, w, w, top - 0.1, top + (typ === 1 ? 2.1 : 1.1), top, typ === 1 ? col : [176, 180, 182], 15, rc);
    }
    if (rs === 1 || rs === 2 || (typ === 5 && P.length >= 7 && h10 > 40) || (rs !== 4 && (typ === 8 || typ === 10) && P.length >= 7 && round(P, cx, cz))) { // купол или шатёр
      let R = 1e9; for (const [x, z] of P) R = Math.min(R, Math.hypot(x - cx, z - cz)); R = Math.max(1, R); const rh = rh10 / 10 || R * (rs === 2 ? 0.7 : 0.95), n = 16, m = rs === 2 ? 1 : 6, k = D.count;
      for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, f2 = (j / m) * Math.PI / 2, r = rs === 2 ? R * (1 - j) : R * Math.cos(f2), y = rs === 2 ? rh * j : rh * Math.sin(f2), up = rs === 2 ? 0.6 : Math.sin(f2), sd = rs === 2 ? 0.8 : Math.cos(f2); D.v(cx + Math.cos(a) * r, top + y, cz + Math.sin(a) * r, Math.cos(a) * sd, up, Math.sin(a) * sd); }
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = k + j * (n + 1) + i, c = a + n + 1; D.i.push(a, c, a + 1, a + 1, c, c + 1); }
    }
  }
  const at = (x, z) => H.at(ox + x, oz + z), piece = (x, z, nx, nz, w, h, sub, out, col) => { const y = at(x, z) - 0.03, tx = -nz * w / 2, tz = nx * w / 2, px = x + nx * out, pz = z + nz * out; quad(B, [[px - tx, y, pz - tz], [px + tx, y, pz + tz], [px + tx, y + h, pz + tz], [px - tx, y + h, pz - tz]], [nx, 0, nz], col, [[0, 0], [w, 0], [w, h], [0, h]], w, code(14, sub, h)); };
  for (const [x10, z10, nx1, nz1, w10, , , shop] of T.sg || []) if (shop) piece(x10 / 10, z10 / 10, nx1 / 100, nz1 / 100, w10 / 10, 2.6, 0, 0.09, [70, 74, 78]);
  for (const [x10, z10, nx1, nz1, k] of T.e || []) {
    const x = x10 / 10, z = z10 / 10, nx = nx1 / 100, nz = nz1 / 100, r = hash(Math.round(ox + x), Math.round(oz + z)), y = at(x, z);
    if (k === 3) { const c = GATE[Math.floor(r * GATE.length)]; for (const s of [1, -1]) piece(x, z, nx * s, nz * s, 3.3, 2.45, 3, 0.16, c); continue; }
    piece(x, z, nx, nz, k === 1 ? 1.35 : 1.9, k === 1 ? 2.15 : 2.4, k, 0.05, k === 1 ? GATE[Math.floor(r * GATE.length)] : [60, 52, 44]);
    bump(B, x, z, nx, nz, k === 1 ? 2.2 : 2.7, k === 1 ? 1.4 : 1.7, y + 2.6, y + 2.76, y, CANOPY, 15); bump(B, x, z, nx, nz, k === 1 ? 1.9 : 2.6, 1.2, y - 0.3, y + 0.14, y, CANOPY, 15);
  }
  return { walls: B.out(4), domes: D.out(), small: M.out(4) };
}

// ---------- подробный кусок 512 м ----------
const GREEN = { 1: [80, 104, 52], 2: [76, 102, 50], 3: [138, 104, 76] };
export function detailGeo(T, i, j, H, fine = true) {
  const ox = i * DT, oz = j * DT, gr = new Buf(), wt = new Buf(), fn = new Buf(), y = (x, z) => H.at(ox + x, oz + z);
  const R = roadsGeo(T.r || [], H, ox, oz, 24, true), M = new Buf(); if (fine) buildingsGeo(T.b || [], H, ox, oz, (b) => !b.hid && b.nw === 1 && b[0] > TALL * 10, { x: T.x }, true, M); // балконы высоток: стены их рисует силуэт города
  const B = buildingsGeo(T.b || [], H, ox, oz, (b) => !b.hid && (b.nw === 2 || b[0] <= TALL * 10), T, fine, M);
  for (const [k, d] of T.g || []) flat(gr, undelta(d), [], (x, z) => y(x, z) + (k === 3 ? 0.03 : k === 2 ? 0.015 : 0.01), 48, GREEN[k]);
  for (const d of T.w || []) { const r = undelta(d), lv = Math.min(...r.map(([x, z]) => y(x, z))); flat(wt, r, [], (x, z) => Math.max(lv, y(x, z)) + 0.035, 48); }
  for (const [w10, d] of T.l || []) { const [P] = densify(undelta(d), null, 24); ribbon(wt, P, (q) => y(P[q][0], P[q][1]), w10 / 20, 0.03); }
  for (const [k, d] of T.f || []) { // заборы: 0 — стена, 1 — решётка, 2 — дувал махалли
    const [P] = densify(undelta(d), null, 24), r = hash(d[0], d[1] + ox), h = k === 1 ? 1.6 : k ? 2 + r * 0.5 : 2.2, c = k === 1 ? [[52, 74, 66], [60, 64, 68], [120, 124, 126]][Math.floor(r * 3)] : [[206, 192, 164], [196, 176, 142], [214, 206, 190], [184, 160, 128], [176, 130, 100]][Math.floor(r * (k ? 5 : 3))], N = polyNormals(P), hw = k === 1 ? 0 : 0.11;
    const row = (off0, y0, off1, y1, nn, sg) => { let u = 0; for (let q = 0; q < P.length; q++) { if (q) u += Math.hypot(P[q][0] - P[q - 1][0], P[q][1] - P[q - 1][1]); const g = y(P[q][0], P[q][1]), n = nn ? [0, 1, 0] : [N[q][0] * sg, 0, N[q][1] * sg]; fn.v(P[q][0] + N[q][0] * off0, g + y0, P[q][1] + N[q][1] * off0, ...n); fn.v(P[q][0] + N[q][0] * off1, g + y1, P[q][1] + N[q][1] * off1, ...n); fn.c.push(...c, ...c); fn.a.push(u, y0, h, k, u, y1, h, k); if (q) { const e = fn.count - 2, a = e - 2; fn.i.push(a, a + 1, e, a + 1, e + 1, e); } } };
    row(hw, h, hw, -0.4, 0, 1); if (hw) { row(-hw, h, -hw, -0.4, 0, -1); row(-hw - 0.04, h, hw + 0.04, h, 1, 1); }
  }
  const t = T.t || [], trees = new Float32Array((t.length / 3) * 4); for (let k = 0, q = 0; k < t.length; k += 3, q += 4) { const x = t[k] / 2, z = t[k + 1] / 2; trees[q] = x; trees[q + 1] = y(x, z); trees[q + 2] = z; trees[q + 3] = t[k + 2] / 10; }
  const props = (T.s || []).filter((q) => q[0]).map(([k, a, b, yaw, name]) => [k, a / 10, y(a / 10, b / 10), b / 10, yaw != null ? yaw / 100 : hash(a, b) * 6.28, name || '']); // остановки, скамейки, урны
  const signs = (T.sg || []).map(([a, b, nx, nz, w, cat, top, shop, name]) => [a / 10, y(a / 10, b / 10) + top / 10, b / 10, nx / 100, nz / 100, w / 10, cat, name]);
  return { ...R, ...B, green: gr.out(), water: wt.out(), fence: fn.out(4), trees, props, signs };
}
export function skyGeo(list, area, H) { return buildingsGeo(list, H, area.x0, area.z0, (b) => !b.hid); }

// ---------- кусок дорог и воды страны, 16 км ----------
export function regionGeo(T, i, j, H) {
  const ox = i * RT, oz = j * RT, wt = new Buf(), R = roadsGeo(T.r || [], H, ox, oz, 24, false);
  for (const [lv, d] of T.w || []) flat(wt, undelta(d, 0, 0, 1), [], lv == null ? (x, z) => H.at(ox + x, oz + z) + 0.9 : () => lv / 10, lv == null ? 260 : 1e9);
  for (const [w10, d] of T.l || []) { const [P] = densify(undelta(d, 0, 0, 1), null, 40); ribbon(wt, P, (q) => H.at(ox + P[q][0], oz + P[q][1]), w10 / 20, 0.12); }
  return { road: R.road, conc: R.conc, elev: R.elev, water: wt.out() };
}

// ---------- рельеф: сетка n×n с цветом земли ----------
const mix = (a, b, t) => { a[0] += (b[0] - a[0]) * t; a[1] += (b[1] - a[1]) * t; a[2] += (b[2] - a[2]) * t; };
const FIELDS = [[79, 111, 42], [95, 127, 48], [170, 156, 90], [138, 118, 80], [85, 112, 47], [111, 143, 53], [63, 95, 38], [150, 148, 90]];
export const field = (x, z) => [Math.floor((x + Math.sin(z * 0.002) * 60) / 330), Math.floor((z + Math.sin(x * 0.0016) * 50) / 210)];
function groundColor(H, mk, x, z, e, ny, urban) {
  const n = vnoise(x * 0.0021, z * 0.0021), n2 = vnoise(x * 0.011, z * 0.011), c = [157, 150, 103]; mix(c, [133, 127, 85], n * 0.7);
  const hills = smooth(500, 900, e) * (1 - smooth(1800, 2400, e)); if (hills > 0) mix(c, [111, 123, 69], hills * 0.65);
  const s = H.zone(x, z, mk.sand); if (s > 0) mix(c, [218 - n2 * 14, 194 - n2 * 18, 144 - n2 * 20], s);
  const st = H.zone(x, z, mk.stone); if (st > 0) mix(c, [178, 166, 142], st);
  const g = H.zone(x, z, mk.green); if (g > 0) { const [a, b] = field(x, z); mix(c, FIELDS[Math.floor(hash(a, b) * FIELDS.length)], g * 0.9); }
  const rock = smooth(1500, 2300, e) * 0.9 + (1 - smooth(0.7, 0.9, ny)) * smooth(300, 900, e); if (rock > 0) mix(c, [133, 123, 112], Math.min(1, rock));
  const snow = smooth(2900, 3500, e + n * 400) * smooth(0.5, 0.75, ny); if (snow > 0) mix(c, [241, 243, 245], snow);
  if (urban > 0) mix(c, n2 > 0.52 ? [118, 128, 82] : [150, 138, 112], urban * 0.9);
  const f = 0.94 + hash(Math.round(x), Math.round(z)) * 0.1; return [c[0] * f, c[1] * f, c[2] * f];
}
export function terrainGeo(H, mk, x0, z0, n, step, lower, urban) {
  const N = n + 1, p = new Float32Array(N * N * 3), nr = new Int8Array(N * N * 3), c = new Uint8Array(N * N * 3), ix = new Uint16Array(n * n * 6), h = new Float32Array((N + 2) * (N + 2));
  for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) h[(j + 1) * (N + 2) + i + 1] = H.at(x0 + i * step, z0 + j * step);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k += 3) {
    const o = (j + 1) * (N + 2) + i + 1, y = h[o], nx = h[o - 1] - h[o + 1], nz = h[o - N - 2] - h[o + N + 2], ny = 2 * step, L = Math.hypot(nx, ny, nz), x = x0 + i * step, z = z0 + j * step;
    p[k] = i * step; p[k + 1] = y - lower; p[k + 2] = j * step; nr[k] = (nx / L) * 127; nr[k + 1] = (ny / L) * 127; nr[k + 2] = (nz / L) * 127;
    const q = groundColor(H, mk, x, z, y, ny / L, urban(x, z)); c[k] = q[0]; c[k + 1] = q[1]; c[k + 2] = q[2];
  }
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * N + i, b = a + 1, d = a + N, e = d + 1; ix[k++] = a; ix[k++] = d; ix[k++] = b; ix[k++] = b; ix[k++] = d; ix[k++] = e; }
  return { p, n: nr, c, i: ix };
}

// ---------- растительность вне городов: ряды деревьев по краям полей, кусты в степи и песках ----------
export function wildTrees(H, mk, ci, cj, segs, urban) {
  const ox = ci * DT, oz = cj * DT, out = []; let s = Math.floor(hash(ci, cj) * 2147483000) || 1; const R = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const clear = (x, z, d) => segs.every(([ax, az, bx, bz, hw]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z) > hw + d; });
  const put = (x, z, k, d) => { if (clear(x, z, d) && H.zone(x, z, mk.lake) < 0.2) out.push(x - ox, H.at(x, z), z - oz, k); };
  for (let q = 0; q < 150; q++) {
    const x = ox + R() * DT, z = oz + R() * DT, u = urban(x, z), g = H.zone(x, z, mk.green), sand = H.zone(x, z, mk.sand), e = H.at(x, z), r = R();
    if (u > 0.3) { if (r < 0.5) put(x, z, 0.7 + R() * 0.5, 4); } else if (g > 0.4) { if (r < 0.05) put(x, z, 0.8 + R() * 0.5, 5); } else if (r < (sand > 0.5 ? 0.35 : e > 900 && e < 2400 ? 0.4 : 0.16)) put(x, z, e > 900 ? 0.4 + R() * 0.5 : 0.12 + R() * 0.16, 3);
  }
  for (let x = ox; x < ox + DT; x += 8) for (let z = oz; z < oz + DT; z += 8) { // межа между полями
    if (H.zone(x, z, mk.green) < 0.5) continue; const [a, b] = field(x, z), [a2] = field(x + 8, z), [, b2] = field(x, z + 8);
    if ((a !== a2 && hash(a, b + 9) > 0.45) || (b !== b2 && hash(a + 5, b) > 0.55)) put(x + R() * 2, z + R() * 2, 0.9 + R() * 0.5, 5);
  }
  return new Float32Array(out);
}

// ---------- горный лес: арча на склонах, кусты в саях, шиповник у дорог. k ≥ 10 — арча (размер k − 10) ----------
export function mountainTrees(H, ci, cj, clear) {
  const ox = ci * DT, oz = cj * DT, out = []; let s = Math.floor(hash(ci + 5, cj + 11) * 2147483000) || 1; const R = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let q = 0; q < 620; q++) {
    const x = ox + R() * DT, z = oz + R() * DT, r = R(), k = R(), y = H.at(x, z); if (y < 760 || y > 2750) continue;
    const gx = (H.at(x + 7, z) - H.at(x - 7, z)) / 14, gz = (H.at(x, z + 7) - H.at(x, z - 7)) / 14, sl = Math.hypot(gx, gz); if (sl > 1.05) continue;
    const wood = vnoise(x * 0.0052, z * 0.0052) + (gz > 0.08 ? 0.14 : -0.06), belt = smooth(1050, 1500, y) * (1 - smooth(2250, 2700, y)), p = belt * smooth(0.42, 0.72, wood) * 0.95 + 0.02; // северные склоны лесистее
    if (r < p) { if (clear(x, z, 2.5)) out.push(x - ox, y, z - oz, 10.32 + k * k * 0.6); } else if (r > 0.86 && y < 2300 && clear(x, z, 1.5)) out.push(x - ox, y, z - oz, 0.2 + k * 0.2);
  }
  return new Float32Array(out);
}
