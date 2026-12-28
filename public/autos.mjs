// Машины Local: свои модели с вымышленными именами, построены кодом (без чужих моделей и эмблем).
// Кузов и кабина — плавные «скруглённые коробки», изогнутые по профилям (капот, стекло, крыша, борта) в настоящих размерах.
// Мелочи — стёкла, швы дверей, фары, решётка, фонари, надписи — рисуются один раз на вид в атлас (бок, верх, перёд, зад)
// и накладываются по направлению поверхности. Колёсные арки вырезаны, внутри — ниши, шины, литые диски, тормоза.
// Вдали машина сама упрощается. Перед — +z, метры.
import * as THREE from './vendor/three/three.module.min.js';

// ---------- модели ----------
// top/bot — верх и низ кузова по длине; cab: [зад у пояса, перед у пояса, зад крыши, перед крыши], H — высота; lamp/tail/grille — рисунок
const SPECS = {
  lochin: { name: 'Lochin', body: 'седан', L: 4.78, W: 1.85, H: 1.45, base: 2.82, R: 0.348, bot: 0.2, top: [[-2.39, 0.93], [-2.2, 1.02], [-1.6, 1.045], [-0.6, 1.0], [0.6, 0.965], [1.2, 0.95], [1.9, 0.9], [2.39, 0.81]],
    cab: [-1.98, 1.28, -0.98, 0.32], roofDrop: 0.05, notch: 1, lamp: 'slim', tail: 'wide', grille: 'bars', rim: 0, vmax: 52, acc: 1 },
  chaqqon: { name: 'Chaqqon', body: 'хэтчбек', L: 4.06, W: 1.76, H: 1.5, base: 2.57, R: 0.325, bot: 0.2, top: [[-2.03, 0.98], [-1.7, 1.04], [-0.6, 1.0], [0.6, 0.97], [1.05, 0.95], [1.65, 0.89], [2.03, 0.81]],
    cab: [-1.99, 1.16, -1.55, 0.28], roofDrop: 0.06, lamp: 'drop', tail: 'tall', grille: 'smile', rim: 1, vmax: 46, acc: 0.95 },
  burgut: { name: 'Burgut', body: 'внедорожник', L: 4.76, W: 1.93, H: 1.74, base: 2.82, R: 0.385, bot: 0.29, top: [[-2.38, 1.08], [-2.1, 1.15], [-0.6, 1.14], [0.7, 1.12], [1.2, 1.1], [1.9, 1.07], [2.38, 1.0]],
    cab: [-2.31, 1.26, -1.92, 0.42], roofDrop: 0.06, clad: 1, rails: 1, lamp: 'split', tail: 'bar', grille: 'mesh', rim: 2, vmax: 50, acc: 0.95 },
  karvon: { name: 'Karvon', body: 'минивэн', L: 5.02, W: 1.93, H: 1.82, base: 3.06, R: 0.355, bot: 0.22, top: [[-2.51, 1.03], [-2.3, 1.09], [-0.6, 1.07], [0.9, 1.04], [1.6, 1.01], [2.1, 0.96], [2.51, 0.87]],
    cab: [-2.46, 1.72, -2.22, 0.62], roofDrop: 0.05, rails: 1, slide: 1, lamp: 'slim', tail: 'tall', grille: 'bars', rim: 1, vmax: 45, acc: 0.8 },
  shunqor: { name: 'Shunqor', body: 'купе', L: 4.62, W: 1.91, H: 1.31, base: 2.73, R: 0.358, bot: 0.15, top: [[-2.31, 0.9], [-2.15, 0.96], [-1.5, 0.95], [-0.5, 0.88], [0.5, 0.85], [1.0, 0.84], [1.7, 0.79], [2.31, 0.67]],
    cab: [-1.95, 1.0, -0.62, 0.05], roofDrop: 0.05, two: 1, notch: 1, lamp: 'blade', tail: 'bar', grille: 'wide', rim: 3, vmax: 68, acc: 1.45 },
  qoplon: { name: 'Qoplon', body: 'пикап', L: 5.3, W: 1.95, H: 1.83, base: 3.24, R: 0.395, bot: 0.34, top: [[-2.65, 1.13], [-2.3, 1.15], [-0.8, 1.15], [0.8, 1.15], [1.5, 1.13], [2.2, 1.08], [2.65, 0.98]],
    cab: [-0.98, 1.4, -0.72, 0.62], roofDrop: 0.03, clad: 1, bed: 1, lamp: 'split', tail: 'tall', grille: 'mesh', rim: 2, vmax: 45, acc: 0.85 },
};
// старые названия видов в мирах → модели
const ALIAS = { sedan: 'lochin', taxi: 'lochin', police_car: 'lochin', hatchback: 'chaqqon', suv: 'burgut', van: 'karvon', hatchback_sports: 'shunqor', pickup: 'qoplon' };
export const isAuto = (name) => name in ALIAS || name in SPECS;
export const CARS = Object.entries(SPECS).map(([id, s]) => ({ id, name: s.name, body: s.body, vmax: s.vmax, acc: s.acc, L: s.L, W: s.W, base: s.base }));
export const PAINTS = ['#e9eae8', '#131417', '#9da2a7', '#54585d', '#1f3a68', '#7c1519', '#23493b', '#c8a14a', '#5b3a29', '#2f6fb0'];
const STREET = [['#e9eae8', 26], ['#131417', 18], ['#9da2a7', 15], ['#54585d', 12], ['#1f3a68', 7], ['#7c1519', 6], ['#d8d2c2', 5], ['#23493b', 3], ['#5b3a29', 3], ['#355a86', 4]];
let seq = 0;
function pickPaint() { const total = STREET.reduce((a, [, w]) => a + w, 0); let x = ((seq++ * 0.618034) % 1) * total; for (const [c, w] of STREET) if ((x -= w) < 0) return c; return STREET[0][0]; }

// ---------- математика формы ----------
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, bell = (x, s) => Math.exp(-(x * x) / (s * s));
function curve(p) { // плавная линия через точки (эрмит без выбросов)
  const n = p.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => { if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1]; let i = 0; while (x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1]; };
}
const SEC = curve([[0, 0.9], [0.1, 0.95], [0.3, 0.975], [0.55, 0.985], [0.74, 1], [0.8, 0.992], [0.92, 0.955], [1, 0.9]]);
const NOSE = curve([[0, 0.13], [0.15, 0.03], [0.35, 0], [0.6, 0.012], [0.85, 0.04], [1, 0.1]]), STERN = curve([[0, 0.14], [0.18, 0.02], [0.4, 0], [0.62, 0.035], [0.9, 0.05], [1, 0.09]]);

function shape(S) { // функции поверхности: a — поперёк, b — вверх, c — вдоль, все −1…1
  const top = curve(S.top), h = S.L / 2, [z0, z1, r0, r1] = S.cab, zm = (r0 + r1) / 2, rh = (r1 - r0) / 2 + 0.25, wz = S.base / 2;
  const roof = (z) => S.H - S.roofDrop * Math.min(3, ((z - zm) / rh) ** 2);
  const body = (a, b, c) => {
    const v = (b + 1) / 2, ac = Math.abs(c), w = clamp((ac - 0.55) / 0.45, 0, 1) ** 2, aa = Math.abs(a), pull = c > 0 ? NOSE(v) + 0.17 * aa ** 4 : STERN(v) + 0.13 * aa ** 3.5;
    const z = Math.sign(c) * (h * ac - w * pull), flare = bell(z - wz, 0.42) + bell(z + wz, 0.46), door = bell(z, 0.95) * bell(v - 0.34, 0.2);
    const hw = (S.W / 2) * SEC(v) * (1 - 0.05 * clamp((Math.abs(z) - h * 0.55) / (h * 0.45), 0, 1) ** 2) - 0.022 + 0.022 * flare * bell(v - 0.55, 0.45) - 0.016 * door;
    const hood = z > z1 ? 1 : 0.4, crown = (0.028 * (1 - a * a) - 0.012 * hood * bell(aa - 0.62, 0.12)) * clamp((h - Math.abs(z)) / 0.35, 0, 1);
    return [a * hw, mix(S.bot + (ac > 0.9 ? (ac - 0.9) * 0.5 : 0), top(z) + crown, v), z];
  };
  const cabin = (a, b, c) => {
    const v = (b + 1) / 2, bow = Math.sin(Math.PI * v) * 0.045, zf = mix(z1, r1, v) + bow, zr = mix(z0, r0, v) - bow * (S.notch ? 1.3 : 0.6), t = (c + 1) / 2, e = Math.abs(c) ** 4;
    const z = mix(zr, zf, t) - Math.sign(c) * e * (c > 0 ? 0.13 : 0.08) * a * a;
    const u = clamp((z - (z0 + z1) / 2) / ((z1 - z0) / 2), -1, 1), plan = 1 - (S.notch ? 0.1 : 0.055) * (u < 0 ? Math.abs(u) ** 3 : Math.abs(u) ** 4 * 0.7);
    const hw = mix((S.W / 2) * 0.9 - 0.03, (S.W / 2) * (S.H > 1.6 ? 0.77 : 0.7), v ** 1.25) * plan;
    return [a * hw, mix(top(z) - 0.09, roof(z) + 0.022 * (1 - a * a), v), z];
  };
  return { top, roof, body, cabin, wz, h, z0, z1, r0, r1 };
}
// сетка скруглённой коробки: 6 граней, у рёбер гуще
function shell(f, dims, r, q) {
  const pos = [], idx = [], R = r.map((x, i) => Math.min(0.9, x / dims[i])), n = dims.map((d, i) => Math.max(6, Math.round([18, 18, 58][i] * q)));
  const map = (p) => { const o = [0, 0, 0], k = [0, 0, 0]; let l = 0; for (let i = 0; i < 3; i++) { k[i] = clamp(p[i], -1 + R[i], 1 - R[i]); o[i] = (p[i] - k[i]) / R[i]; l += o[i] ** 2; } l = Math.sqrt(l) || 1; return f(...k.map((x, i) => x + (o[i] / l) * R[i])); };
  const grid = (t) => mix(t, Math.sin((t * Math.PI) / 2), 0.75);
  for (const [ax, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of [-1, 1]) {
    const st = pos.length / 3; for (let i = 0; i <= n[u]; i++) for (let j = 0; j <= n[v]; j++) { const p = [0, 0, 0]; p[ax] = s; p[u] = grid((i / n[u]) * 2 - 1); p[v] = grid((j / n[v]) * 2 - 1); pos.push(...map(p)); }
    for (let i = 0; i < n[u]; i++) for (let j = 0; j < n[v]; j++) { const a = st + i * (n[v] + 1) + j, b = a + n[v] + 1; s > 0 ? idx.push(a, b, b + 1, a, b + 1, a + 1) : idx.push(a, b + 1, b, a, a + 1, b + 1); }
  }
  // нормали общие для совпавших вершин — рёбра граней не видны
  const key = new Map(), id = []; for (let i = 0; i < pos.length; i += 3) { const k = pos.slice(i, i + 3).map((x) => Math.round(x * 5000)).join(); if (!key.has(k)) key.set(k, key.size); id.push(key.get(k)); }
  const N = new Float32Array(key.size * 3), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) { A.fromArray(pos, idx[i] * 3); B.fromArray(pos, idx[i + 1] * 3).sub(A); C.fromArray(pos, idx[i + 2] * 3).sub(A); B.cross(C); for (let k = 0; k < 3; k++) { const o = id[idx[i + k]] * 3; N[o] += B.x; N[o + 1] += B.y; N[o + 2] += B.z; } }
  const nor = []; for (const o of id) { A.fromArray(N, o * 3).normalize(); nor.push(A.x, A.y, A.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// склейка: [геометрия, цвет, шероховатость, металл, доп]
function merge(list) {
  const P = [], N = [], C = [], X = [], I = [], col = new THREE.Color();
  for (const [g, c = '#fff', ro = 0.5, me = 0, plain = 0] of list) { const st = P.length / 3, p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < p.length; i++) { P.push(p[i]); N.push(n[i]); } col.set(c); for (let i = 0; i < p.length / 3; i++) { C.push(col.r, col.g, col.b); X.push(ro, me, plain); } if (g.index) for (const i of g.index.array) I.push(i + st); else for (let i = 0; i < p.length / 3; i++) I.push(i + st); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aMR', new THREE.Float32BufferAttribute(X, 3)); g.setIndex(I); return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// ---------- атлас ----------
const HV = 2.0; // высота видов, м
function atlas(id, S, F, livery, k) {
  const m = 0.04, px = (1024 * k) / Math.max(S.L + 2 * m, 4.1), Wc = Math.round(1024 * k), Hc = Math.ceil(HV * px * 3);
  const mk = () => { const c = document.createElement('canvas'); c.width = Wc; c.height = Hc; return c.getContext('2d'); }, A = mk(), B = mk();
  B.fillStyle = 'rgb(80,0,110)'; B.fillRect(0, 0, Wc, Hc);
  const T = { side: [1, -1, S.L / 2 + m, HV], top: [1, 1, S.L / 2 + m, HV + 1], front: [1, -1, 1, 3 * HV], rear: [1, -1, 3.05, 3 * HV] }, R = { side: [0, 0, 99, HV], top: [0, HV, 99, HV], front: [0, 2 * HV, 2.02, HV], rear: [2.05, 2 * HV, 2.05, HV] };
  let V = null; const both = (f) => { f(A, 0); f(B, 1); };
  const view = (v, f) => { V = v; both((g) => { g.save(); g.setTransform(px, 0, 0, px, 0, 0); g.beginPath(); g.rect(...R[v]); g.clip(); g.transform(T[v][0], 0, 0, T[v][1], T[v][2], T[v][3]); g.lineCap = g.lineJoin = 'round'; }); f(); both((g) => g.restore()); };
  const mr = (o) => `rgb(${Math.round((o.r ?? 0.5) * 255)},${Math.round((o.e ?? 0) * 255)},${Math.round((o.m ?? 0) * 255)})`;
  const path = (g, P) => { g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); };
  const fill = (P, c, o = {}) => both((g, b) => { path(g, P); g.closePath(); g.fillStyle = b ? mr(o) : c; g.fill(); if (o.round) { g.strokeStyle = g.fillStyle; g.lineWidth = o.round; g.stroke(); } });
  const line = (P, w, c, o = {}) => both((g, b) => { path(g, P); if (o.close) g.closePath(); g.strokeStyle = b ? mr(o) : c; g.lineWidth = w; g.stroke(); });
  const disc = (x, y, r, c, o = {}, r2 = r) => both((g, b) => { g.beginPath(); g.ellipse(x, y, r, r2, 0, 0, 7); g.fillStyle = b ? mr(o) : c; g.fill(); });
  const soft = (P, c, w) => { const g = A; path(g, P); g.strokeStyle = c; g.lineWidth = w; g.stroke(); }; // только оттенок
  const grad = (y0, y1, ...st) => { const g = A.createLinearGradient(0, y0, 0, y1); st.forEach((c, i) => g.addColorStop(i / (st.length - 1), c)); return g; };
  const sym = (f) => { for (const s of [-1, 1]) f(s); }, seam = (P) => { line(P, 0.007, 'rgba(6,7,8,.92)', { r: 0.9 }); }, smooth = (P, n = 10) => { const c = new THREE.SplineCurve(P.map((p) => new THREE.Vector2(...p))); return c.getPoints(P.length * n).map((p) => [p.x, p.y]); };
  const GL = { r: 0.04, m: 0.1 }, BL = { r: 0.12, m: 0 }, PL = { r: 0.75, m: 0 }, CR = { r: 0.16, m: 1 }, glass = '#0b1014';
  const { h, wz } = F, W2 = S.W / 2, Ra = S.R + 0.045, cy = S.R + 0.01, belt = (z) => F.top(z), [z0, z1, r0, r1] = S.cab, clad = S.clad;
  const onF = (y) => { let v = clamp((y - S.bot) / (F.top(h - 0.15) - S.bot), 0, 1); return v; };
  const fy = F.top(h - 0.12), ry = F.top(-h + 0.08); // верх передка и задка

  // --- бок ---
  view('side', () => {
    if (livery === 'police') { fill([[-h, 0.62], [h, 0.62], [h, 0.8], [-h, 0.86]], '#15337d', { r: 0.25 }); line([[-h, 0.6], [h, 0.6]], 0.02, '#c9a227', { r: 0.3 }); }
    if (livery === 'taxi') for (let i = 0; i < 34; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) fill([[-1.35 + i * 0.075, 0.66 + j * 0.075], [-1.275 + i * 0.075, 0.66 + j * 0.075], [-1.275 + i * 0.075, 0.735 + j * 0.075], [-1.35 + i * 0.075, 0.735 + j * 0.075]], '#121212', { r: 0.4 });
    // окна: по настоящей поверхности кабины
    const pt = (v, c) => { const p = F.cabin(1, v * 2 - 1, c); return [p[2], p[1]]; }, vb = (c) => { const z = pt(0.3, c)[0]; return clamp((belt(z) + 0.05 - pt(0, c)[1]) / (pt(1, c)[1] - pt(0, c)[1]), 0, 1); }, vt = 0.83;
    const cf = 0.94, cr = S.bed ? -0.8 : S.notch ? (S.two ? -0.5 : -0.62) : S.H > 1.6 ? -0.86 : -0.7, win = [];
    for (let i = 0; i <= 12; i++) win.push(pt(mix(vb(cf), vt, i / 12), cf)); for (let i = 0; i <= 20; i++) win.push(pt(vt, mix(cf, cr, i / 20))); for (let i = 0; i <= 12; i++) win.push(pt(mix(vt, vb(cr) + (S.notch ? 0.1 : 0), i / 12), cr)); for (let i = 1; i < 20; i++) win.push(pt(vb(mix(cr, cf, i / 20)), mix(cr, cf, i / 20)));
    fill(win, '#090b0d', { ...BL, round: 0.055 }); fill(win, grad(belt(0), S.H, '#12181d', glass, '#070a0c'), { ...GL, round: 0.012 });
    if (!clad) line(win.slice(0, 1).concat(win.slice(45).reverse()), 0.012, '#c7cbd0', CR);
    both((g) => { g.save(); path(g, win); g.closePath(); g.clip(); });
    const pil = (z, w, tilt = 0) => fill([[z - w / 2, belt(z) - 0.05], [z + w / 2, belt(z) - 0.05], [z + w / 2 - tilt, S.H], [z - w / 2 - tilt, S.H]], '#08090a', { r: 0.2 });
    const zb = S.two ? (z0 + z1) / 2 - 0.35 : S.bed ? 0.2 : (r0 + r1) / 2 + (S.slide ? 0.42 : 0.12), zc = S.two ? null : S.bed ? null : S.slide ? -0.72 : S.notch ? -1.12 : zb - 0.92;
    for (const z of [zb + 0.42, zb - 0.45, S.slide ? zb - 1.35 : null]) if (z != null && !(S.two && z < zb)) { disc(z, belt(z) + 0.14, 0.13, '#171d22', GL, 0.1); fill([[z - 0.15, belt(z) - 0.1], [z + 0.12, belt(z) - 0.1], [z + 0.08, belt(z) + 0.07], [z - 0.14, belt(z) + 0.07]], '#151a1f', { ...GL, round: 0.05 }); }
    pil(zb, 0.1, 0.03); if (zc != null) pil(zc, S.slide ? 0.09 : 0.035, S.notch ? -0.1 : 0); if (S.slide) pil(1.18, 0.05, 0.28);
    both((g) => g.restore());
    // двери
    const sill = S.bot + 0.15, dA = Math.min(z1 - 0.02, wz - Ra - 0.06), rx = -wz, up = belt(zb) - 0.0;
    seam(smooth([[dA - 0.02, belt(dA) + 0.0], [dA + 0.03, 0.72], [dA + 0.01, 0.5], [dA - 0.03, sill]])); seam([[zb + 0.03, up], [zb + 0.045, 0.6], [zb + 0.03, sill]]); seam([[dA - 0.03, sill], [zb + 0.03, sill]]);
    if (!S.two) { const ze = S.bed ? z0 + 0.06 : S.slide ? -0.98 : -1.12, zl = Math.max(ze, rx + Ra + 0.05); seam(smooth([[ze, belt(ze)], [ze + 0.01, 0.86], [Math.max(ze + 0.05, rx + 0.3), cy + Ra + 0.02], [zl + 0.03, 0.52], [zl + 0.05, sill]])); seam([[zb + 0.03, sill], [zl + 0.05, sill]]); if (S.slide) line([[ze, 0.98], [-2.1, 0.99]], 0.018, '#141618', PL); if (S.bed) seam([[z0 - 0.05, 1.15], [z0 - 0.05, S.bot + 0.1]]); }
    const hy = belt(0) - 0.125, handle = (z) => { disc(z, hy - 0.004, 0.105, 'rgba(0,0,0,.42)', { r: 0.5 }, 0.032); line([[z - 0.085, hy + 0.004], [z + 0.085, hy + 0.008]], 0.026, clad || S.two ? '#1a1c1e' : '#b9bec4', clad || S.two ? BL : CR); line([[z - 0.08, hy + 0.012], [z + 0.08, hy + 0.016]], 0.006, 'rgba(255,255,255,.55)', CR); };
    handle(zb + 0.2); if (!S.two) handle(S.bed ? z0 + 0.25 : S.slide ? -0.72 : -0.86);
    // складки борта, люк бака, стыки бамперов
    soft(smooth([[h - 0.45, belt(h - 0.45) - 0.14], [0.5, belt(0) - 0.2], [-0.8, belt(-0.8) - 0.19], [-h + 0.35, belt(-h) - 0.12]]), 'rgba(0,0,0,.2)', 0.022); soft(smooth([[h - 0.45, belt(h - 0.45) - 0.12], [0.5, belt(0) - 0.18], [-0.8, belt(-0.8) - 0.17], [-h + 0.35, belt(-h) - 0.1]]), 'rgba(255,255,255,.22)', 0.012);
    soft([[wz - Ra - 0.16, sill + 0.05], [-wz + Ra + 0.16, sill + 0.05]], 'rgba(0,0,0,.13)', 0.03);
    if (!S.bed) line([[-wz - 0.02, 0.82], [-wz + 0.15, 0.82], [-wz + 0.15, 0.95], [-wz - 0.02, 0.95]], 0.005, 'rgba(8,8,9,.8)', { close: 1, r: 0.8 });
    seam([[wz + Ra * 0.93, cy + 0.24], [h - 0.27, fy - 0.17]]); seam([[-wz - Ra * 0.93, cy + 0.24], [-h + 0.3, ry - 0.3], [-h, ry - 0.31]]);
    if (clad) { sym((s) => { both((g, b) => { g.beginPath(); g.arc(s * wz, cy, Ra + 0.028, 0, 7); g.strokeStyle = b ? mr(PL) : '#17191b'; g.lineWidth = 0.1; g.stroke(); }); }); fill([[-h, 0], [h, 0], [h, S.bot + 0.12], [wz + Ra, S.bot + 0.12], [wz, S.bot + 0.14], [-wz, S.bot + 0.14], [-h, S.bot + 0.14]], '#17191b', PL); line([[-wz + Ra + 0.1, S.bot + 0.06], [wz - Ra - 0.1, S.bot + 0.06]], 0.018, '#9a9ea2', { r: 0.35, m: 0.9 }); }
    else fill([[-h, 0], [h, 0], [h, S.bot + 0.045], [-h, S.bot + 0.045]], '#121315', PL);
    // фары и фонари заходят на борт
    const ly = fy - 0.09; if (S.lamp === 'split') { line([[h, ly + 0.05], [h - 0.36, ly + 0.06]], 0.035, '#f4f7fb', { r: 0.1, e: 1 }); fill([[h, ly - 0.02], [h - 0.26, ly - 0.02], [h - 0.24, ly - 0.17], [h, ly - 0.17]], '#0b0d10', GL); }
    else { const d = S.lamp === 'drop' ? 0.5 : 0.4; fill([[h, ly + 0.05], [h - d, ly + 0.075], [h - d + 0.1, ly - 0.02], [h, ly - 0.08]], '#0d1014', { ...GL, round: 0.02 }); line([[h, ly + 0.035], [h - d + 0.03, ly + 0.065]], 0.014, '#fafcff', { r: 0.1, e: 1 }); }
    const ty = ry - 0.13; if (S.tail === 'tall') fill([[-h, ty + 0.12], [-h + 0.2, ty + 0.13], [-h + 0.16, ty - 0.24], [-h, ty - 0.24]], '#7a0a10', { ...GL, e: 0.45, round: 0.02 }); else { fill([[-h, ty + 0.07], [-h + 0.4, ty + 0.08], [-h + 0.28, ty - 0.05], [-h, ty - 0.08]], '#6d090e', { ...GL, e: 0.35, round: 0.02 }); line([[-h, ty + 0.05], [-h + 0.35, ty + 0.06]], 0.016, '#e8232c', { ...GL, e: 1 }); }
  });

  // --- стёкла спереди и сзади: одна линия на двух видах ---
  const pane = (c, a1, v0, v1, pr) => { const P = [], q = (a, v) => pr(F.cabin(a, v * 2 - 1, c)); for (let i = 0; i <= 14; i++) P.push(q(mix(-a1, a1, i / 14), v0)); for (let i = 1; i <= 10; i++) P.push(q(a1, mix(v0, v1, i / 10))); for (let i = 1; i <= 14; i++) P.push(q(mix(a1, -a1, i / 14), v1)); for (let i = 1; i < 10; i++) P.push(q(-a1, mix(v1, v0, i / 10))); return P; };
  const pT = (p) => [p[2], p[0]], pF = (p) => [p[0], p[1]], pR = (p) => [-p[0], p[1]];
  const wind = (pr) => { fill(pane(1, 0.91, 0.02, 0.9, pr), '#08090a', { ...BL, round: 0.02 }); fill(pane(1, 0.87, 0.24, 0.87, pr), '#10161b', { ...GL, round: 0.02 }); for (const s of [-1, 1]) { const P = pane(1, 1, 0.3, 0.52, (p) => p); fill(P.map((p) => { const x = s * (0.37 + (p[0] / S.W) * 0.34); return pr([x, p[1], p[2]]); }), '#1a2127', { ...GL, round: 0.03 }); } };
  const backV = S.bed ? [0.3, 0.85] : S.notch ? [0.2, 0.86] : [0.24, 0.84];
  const back = (pr) => { fill(pane(-1, 0.88, backV[0], backV[1], pr), '#08090a', { ...BL, round: 0.04 }); fill(pane(-1, 0.85, backV[0] + 0.05, backV[1] - 0.03, pr), glass, { ...GL, round: 0.02 }); for (let i = 1; i < 10; i++) { const v = mix(backV[0] + 0.07, backV[1] - 0.05, i / 10); line([-0.78, -0.4, 0, 0.4, 0.78].map((a) => pr(F.cabin(a, v * 2 - 1, -1))), 0.0035, 'rgba(120,70,50,.6)', GL); } };

  // --- верх ---
  view('top', () => {
    fill([[z1 - 0.12, -0.8], [z1 + 0.06, -0.72], [z1 + 0.09, 0], [z1 + 0.06, 0.72], [z1 - 0.12, 0.8]], '#0c0d0e', PL); wind(pT); back(pT);
    for (const [x0, x1] of [[0.62, 0.02], [-0.1, -0.62]]) line([[z1 + 0.02, x0], [z1 - 0.12, (x0 + x1) / 2], [z1 - 0.19, x1]], 0.016, '#050505', PL);
    sym((s) => { seam(smooth([[z1 - 0.02, s * (W2 * 0.86)], [mix(z1, h, 0.5), s * W2 * 0.85], [h - 0.34, s * W2 * 0.76], [h - 0.18, s * W2 * 0.6]])); soft(smooth([[z1 + 0.05, s * 0.52], [mix(z1, h, 0.5), s * 0.46], [h - 0.15, s * 0.33]]), 'rgba(255,255,255,.2)', 0.02); soft(smooth([[z1 + 0.05, s * 0.545], [mix(z1, h, 0.5), s * 0.485], [h - 0.15, s * 0.35]]), 'rgba(0,0,0,.2)', 0.02); });
    seam([[h - 0.18, -W2 * 0.6], [h - 0.12, 0], [h - 0.18, W2 * 0.6]]);
    if (S.notch) { sym((s) => seam([[z0 - 0.02, s * W2 * 0.76], [-h + 0.12, s * W2 * 0.72]])); seam([[z0 + 0.04, -W2 * 0.76], [z0 - 0.0, 0], [z0 + 0.04, W2 * 0.76]]); }
    if (S.bed) { fill([[-h + 0.13, -0.74], [z0 - 0.06, -0.74], [z0 - 0.06, 0.74], [-h + 0.13, 0.74]], '#101214', { ...PL, round: 0.04 }); for (let i = 1; i < 6; i++) line([[mix(-h + 0.1, z0, i / 6), -0.74], [mix(-h + 0.1, z0, i / 6), 0.74]], 0.012, '#24272a', PL); }
    else if (livery !== 'taxi' && livery !== 'police') { const zc = (r0 + r1) / 2; fill(S.H > 1.6 || S.two ? [[r0 + 0.35, -0.42], [r1 - 0.12, -0.44], [r1 - 0.12, 0.44], [r0 + 0.35, 0.42]] : [[zc - 0.05, -0.36], [r1 - 0.12, -0.38], [r1 - 0.12, 0.38], [zc - 0.05, 0.36]], '#090c0f', { ...GL, round: 0.05 }); }
    sym((s) => soft([[r0 - 0.1, s * W2 * 0.63], [r1 + 0.05, s * W2 * 0.63]], 'rgba(0,0,0,.35)', 0.014));
  });

  // --- перёд ---
  const gridFill = (P, kind) => { fill(P, '#0a0b0c', { ...PL, round: 0.02 }); both((g, b) => { g.save(); path(g, P); g.closePath(); g.clip(); g.strokeStyle = b ? mr({ r: 0.35, m: 0.4 }) : '#3a3e43'; g.lineWidth = 0.007; if (kind === 'bars') for (let y = 0.2; y < 1.2; y += 0.028) { g.beginPath(); g.moveTo(-1, y); g.lineTo(1, y); g.stroke(); } else for (let y = 0.2, r = 0; y < 1.2; y += 0.03, r++) for (let x = -1; x < 1; x += 0.052) { g.beginPath(); g.ellipse(x + (r % 2) * 0.026, y, 0.022, 0.012, 0, 0, 7); g.stroke(); } g.restore(); }); };
  view('front', () => {
    wind(pF); const y = fy - 0.09, X = W2, b0 = S.bot;
    seam([[-X * 0.66, fy - 0.025], [0, fy - 0.012], [X * 0.66, fy - 0.025]]);
    const G = S.grille === 'bars' ? [[-0.42, y + 0.035], [0.42, y + 0.035], [0.36, y - 0.15], [-0.36, y - 0.15]] : S.grille === 'mesh' ? [[-0.5, y + 0.03], [0.5, y + 0.03], [0.46, y - 0.22], [-0.46, y - 0.22]] : S.grille === 'smile' ? [[-0.42, y - 0.03], [0.42, y - 0.03], [0.3, y - 0.09], [-0.3, y - 0.09]] : [[-0.3, y - 0.06], [0.3, y - 0.06], [0.4, y - 0.16], [-0.4, y - 0.16]];
    gridFill(G, S.grille === 'bars' ? 'bars' : 'mesh'); line(G, 0.014, S.two ? '#0b0c0d' : '#c3c8cd', { ...(S.two ? BL : CR), close: 1 });
    // нижний воздухозаборник и боковые ниши
    const lo = b0 + (clad ? 0.18 : 0.13); if (clad) fill([[-1, 0], [1, 0], [1, b0 + 0.15], [-1, b0 + 0.15]], '#17191b', PL);
    gridFill([[-0.5, lo + 0.1], [0.5, lo + 0.1], [0.58, lo], [-0.58, lo]], 'mesh'); fill([[-0.7, b0 + 0.0], [0.7, b0 + 0.0], [0.66, b0 + 0.045], [-0.66, b0 + 0.045]], clad ? '#a4a8ac' : '#131416', clad ? { r: 0.35, m: 0.9 } : PL);
    sym((s) => { fill([[s * 0.63, lo + 0.13], [s * (X - 0.12), lo + 0.17], [s * (X - 0.13), lo + 0.02], [s * 0.68, lo]], '#0d0e10', { ...PL, round: 0.02 }); line([[s * 0.68, lo + 0.075], [s * (X - 0.18), lo + 0.1]], 0.014, '#e8edf2', { r: 0.1, e: 0.5 }); });
    sym((s) => {
      const px2 = (x, yy, r) => { disc(s * x, yy, r, '#22272d', GL); disc(s * x, yy, r * 0.82, '#c9d2dc', { r: 0.06, m: 0.6, e: 0.75 }); disc(s * x, yy, r * 0.62, '#59636e', { ...GL, e: 0.95 }); disc(s * (x - r * 0.2), yy + r * 0.2, r * 0.22, '#ffffff', { ...GL, e: 1 }); };
      if (S.lamp === 'split') { line([[s * 0.55, y + 0.045], [s * X, y + 0.055]], 0.036, '#f4f7fb', { r: 0.1, e: 1 }); fill([[s * 0.6, y - 0.02], [s * X, y - 0.02], [s * X, y - 0.17], [s * 0.64, y - 0.17]], '#0b0d10', { ...GL, round: 0.02 }); px2(0.7, y - 0.095, 0.05); px2(0.82, y - 0.095, 0.05); }
      else { const i = S.lamp === 'drop' ? 0.5 : 0.47, lowY = S.lamp === 'blade' ? 0.06 : S.lamp === 'drop' ? 0.12 : 0.085; fill([[s * i, y + 0.0], [s * 0.7, y + 0.045], [s * X, y + 0.05], [s * X, y - lowY], [s * 0.62, y - lowY - 0.01]], '#0d1014', { ...GL, round: 0.02 }); line([[s * (i + 0.02), y - 0.0], [s * 0.7, y + 0.04], [s * X, y + 0.045]], 0.013, '#fafcff', { r: 0.1, e: 1 }); if (S.lamp !== 'blade') line([[s * (i + 0.02), y - 0.0], [s * 0.6, y - lowY]], 0.011, '#fafcff', { r: 0.1, e: 1 }); const pr = S.lamp === 'blade' ? 0.026 : 0.036; for (const x of S.lamp === 'drop' ? [0.68] : [0.64, 0.73]) px2(x, y - lowY * 0.42, S.lamp === 'drop' ? 0.055 : pr); }
    });
    // свой знак: ромб
    const ey = S.grille === 'bars' || S.grille === 'mesh' ? y - 0.055 : y + 0.02; fill([[0, ey + 0.042], [0.062, ey], [0, ey - 0.042], [-0.062, ey]], '#d5dade', CR); fill([[0, ey + 0.024], [0.036, ey], [0, ey - 0.024], [-0.036, ey]], '#14171a', BL);
  });

  // --- зад ---
  view('rear', () => {
    back(pR); const y = ry - 0.13, X = W2, b0 = S.bot, RL = { ...GL, e: 0.35 }, RB = { ...GL, e: 1 };
    if (!S.notch && !S.bed) { const p = F.cabin(0, 1, -1); line([[-0.32, p[1] - 0.075], [0.32, p[1] - 0.075]], 0.016, '#a5151b', { r: 0.2, e: 0.3 }); }
    fill([[-1, 0], [1, 0], [1, b0 + (clad ? 0.2 : 0.1)], [-1, b0 + (clad ? 0.2 : 0.1)]], '#141618', PL); seam([[-X, y - 0.18], [-0.72, y - 0.2], [-0.64, y - 0.3], [0.64, y - 0.3], [0.72, y - 0.2], [X, y - 0.18]]);
    sym((s) => { seam([[s * 0.72, y - 0.2], [s * 0.76, ry]]); line([[s * 0.55, b0 + 0.17], [s * (X - 0.12), b0 + 0.18]], 0.022, '#8e1015', { r: 0.2, e: 0.15 }); });
    if (S.tail === 'bar') { line([[-X, y + 0.02], [X, y + 0.02]], 0.075, '#43060a', RL); line([[-X, y + 0.025], [X, y + 0.025]], 0.02, '#ee252e', RB); sym((s) => { for (let i = 0; i < 5; i++) line([[s * (0.6 + i * 0.065), y - 0.01], [s * (0.63 + i * 0.065), y + 0.05]], 0.014, '#ee252e', RB); }); }
    else sym((s) => {
      if (S.tail === 'tall') { const P = [[s * (X - 0.2), y + 0.12], [s * X, y + 0.12], [s * X, y - 0.24], [s * (X - 0.15), y - 0.24]]; fill(P, '#6d090e', { ...RL, round: 0.03 }); line([[s * (X - 0.15), y + 0.09], [s * (X - 0.045), y + 0.07], [s * (X - 0.045), y - 0.1]], 0.02, '#ee252e', RB); fill([[s * (X - 0.15), y - 0.12], [s * (X - 0.03), y - 0.12], [s * (X - 0.03), y - 0.17], [s * (X - 0.14), y - 0.17]], '#c9ced2', { r: 0.1 }); fill([[s * (X - 0.14), y - 0.18], [s * (X - 0.03), y - 0.18], [s * (X - 0.03), y - 0.23], [s * (X - 0.13), y - 0.23]], '#c06a16', { r: 0.1 }); }
      else { fill([[s * 0.42, y + 0.045], [s * X, y + 0.075], [s * X, y - 0.085], [s * 0.6, y - 0.06]], '#6d090e', { ...RL, round: 0.02 }); line([[s * 0.47, y + 0.03], [s * X, y + 0.052]], 0.018, '#ee252e', RB); line([[s * 0.62, y - 0.045], [s * X, y - 0.06]], 0.012, '#ee252e', RB); fill([[s * 0.56, y - 0.005], [s * 0.67, y], [s * 0.68, y - 0.03], [s * 0.6, y - 0.032]], '#cfd4d8', { r: 0.1 }); }
    });
    if (S.notch && S.tail === 'wide') line([[-0.42, y + 0.02], [0.42, y + 0.02]], 0.014, '#c3c8cd', CR);
    if (!S.clad) sym((s) => { disc(s * 0.6, b0 + 0.055, 0.062, '#c8ccd0', CR, 0.036); disc(s * 0.6, b0 + 0.055, 0.05, '#050505', PL, 0.026); });
    const word = (t, x, yy, sz, al) => both((g, b) => { g.save(); g.translate(x, yy); g.scale(0.01, -0.01); g.font = `700 ${sz * 100}px system-ui, sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; if ('letterSpacing' in g) g.letterSpacing = sz * 22 + 'px'; g.fillStyle = b ? mr(CR) : '#d9dde1'; g.fillText(t, 0, 0); g.restore(); });
    if (S.bed) word(S.name.toUpperCase(), 0, y - 0.02, 0.13, 'center'); else if (S.tail === 'bar') word(S.name.toUpperCase(), 0, y - 0.055, 0.05, 'center'); else word(S.name.toUpperCase(), -0.62, y - 0.125, 0.046, 'left');
    if (livery === 'police') word('POLITSIYA', 0, y + 0.06, 0.07, 'center');
  });
  const tex = (g, srgb) => { const t = new THREE.CanvasTexture(g.canvas); t.flipY = false; t.anisotropy = 8; t.premultiplyAlpha = srgb; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const sx = px / Wc, sy = px / Hc; return { a: tex(A, true), b: tex(B, false), k: new THREE.Vector2(sx, sy), o: Object.fromEntries(Object.entries(T).map(([n, t]) => [n, new THREE.Vector2(t[2] * sx, t[3] * sy)])) };
}

// ---------- материалы ----------
const U = { uNight: { value: 0 } }, mats = new Map(); let bitsMat, brakeMat, signMat = {}, envTex = null;
// отражения улицы: небо, горизонт с домами, асфальт — вместо студийной комнаты
export function autoEnv(renderer) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), s = g.createLinearGradient(0, 0, 0, 262); [[0, '#3f73b5'], [0.55, '#8db7de'], [1, '#e6eef2']].forEach((q) => s.addColorStop(...q)); g.fillStyle = s; g.fillRect(0, 0, 1024, 262);
  const r = g.createLinearGradient(0, 256, 0, 512); [[0, '#77756f'], [0.25, '#4b4b4b'], [1, '#333']].forEach((q) => r.addColorStop(...q)); g.fillStyle = r; g.fillRect(0, 256, 1024, 256);
  let x = 0, i = 0; while (x < 1024) { const w = 18 + ((i * 37) % 46), t = 8 + ((i * 53) % 34); g.fillStyle = ['#a89f90', '#8d8a85', '#c0b7a5', '#4d6144', '#55694a'][i % 5]; g.fillRect(x, 258 - t, w, t); x += w + ((i * 13) % 14); i++; }
  g.filter = 'blur(6px)'; g.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < 12; k++) { g.beginPath(); g.ellipse((k * 191) % 1024, 60 + ((k * 47) % 130), 70 + ((k * 29) % 70), 10 + (k % 4) * 4, 0, 0, 7); g.fill(); } g.filter = 'none';
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(renderer), e = pm.fromEquirectangular(t).texture; pm.dispose(); t.dispose(); envTex = e; if (bitsMat) { bitsMat.envMap = e; bitsMat.needsUpdate = true; } for (const m of mats.values()) { m.envMap = e; m.needsUpdate = true; } return e;
}
function bits() {
  if (bitsMat) return bitsMat; bitsMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, envMap: envTex });
  bitsMat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute vec3 aMR; varying vec3 vMR;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR;'); sh.fragmentShader = 'varying vec3 vMR;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.y;'); }; bitsMat.customProgramCacheKey = () => 'auto2-bits'; return bitsMat;
}
function paintMat(key, B, color) {
  const id = key + color; if (mats.has(id)) return mats.get(id);
  if (mats.size > 90) { const [k, m] = mats.entries().next().value; mats.delete(k); void m; }
  const lum = new THREE.Color(color).getHSL({}).l, m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.36, metalness: lum > 0.8 ? 0.05 : 0.5, clearcoat: 1, clearcoatRoughness: 0.03, envMap: envTex, envMapIntensity: U.uNight.value ? 0.12 : 1 }), T = B.tex;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { tA: { value: T.a }, tB: { value: T.b }, uK: { value: T.k }, oS: { value: T.o.side }, oT: { value: T.o.top }, oF: { value: T.o.front }, oR: { value: T.o.rear }, uArch: { value: new THREE.Vector4(B.F.wz, B.S.R + 0.01, B.S.R + 0.045, B.S.W / 2 - 0.36) } });
    sh.vertexShader = 'attribute vec3 aMR; varying vec3 vL; varying vec3 vLN; varying float vP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal; vP = aMR.z;');
    sh.fragmentShader = `varying vec3 vL; varying vec3 vLN; varying float vP; uniform sampler2D tA, tB; uniform vec2 uK, oS, oT, oF, oR; uniform vec4 uArch; uniform float uNight;
      vec4 aA; vec4 aB; vec2 pk(vec3 p, int k) { return (k == 0 ? vec2(p.z, -p.y) : k == 1 ? vec2(p.z, p.x) : k == 2 ? vec2(p.x, -p.y) : vec2(-p.x, -p.y)) * uK; }\n` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 dX = dFdx(vL), dY = dFdy(vL); aA = vec4(0.0); aB = vec4(0.3, 0.0, 0.4, 1.0);
        if (vP < 0.5) {
          float dz = min(abs(vL.z - uArch.x), abs(vL.z + uArch.x)); if (abs(vL.x) > uArch.w && (length(vec2(dz, vL.y - uArch.y)) < uArch.z || (vL.y < uArch.y && dz < uArch.z))) discard;
          vec3 n = normalize(vLN), an = abs(n); int k = an.x > max(an.y * 0.75, an.z) ? 0 : an.y > an.z ? 1 : n.z > 0.0 ? 2 : 3; vec2 uv = pk(vL, k) + (k == 0 ? oS : k == 1 ? oT : k == 2 ? oF : oR), gx = pk(dX, k), gy = pk(dY, k);
          aA = textureGrad(tA, uv, gx, gy); aB = textureGrad(tB, uv, gx, gy);
          if (n.y < -0.4) { aA = vec4(0.01, 0.01, 0.01, 1.0); aB = vec4(0.9, 0.0, 0.0, 1.0); }
        }
        diffuseColor.rgb = diffuseColor.rgb * (1.0 - aA.a) + aA.rgb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, aB.r, aA.a);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(metalness, aB.b, aA.a);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - smoothstep(0.4, 0.65, roughnessFactor);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += aB.g * aA.a * (vL.z > 0.0 ? vec3(1.0, 0.96, 0.88) * mix(0.45, 3.0, uNight) : vec3(1.0, 0.05, 0.04) * mix(0.12, 1.5, uNight));');
  };
  m.customProgramCacheKey = () => 'auto2-paint'; mats.set(id, m); return m;
}
// Включить фары и фонари (вызывается миром, когда темнеет)
export function setAutoLights(dark) { U.uNight.value = dark ? 1 : 0; for (const m of mats.values()) m.envMapIntensity = dark ? 0.12 : 1; if (bitsMat) bitsMat.envMapIntensity = dark ? 0.12 : 1; for (const k in signMat) signMat[k].emissiveIntensity = dark ? 0.9 : 0.15; }
function sign(text, bg, fg, w = 256, h = 64) {
  if (signMat[text]) return signMat[text]; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `bold ${h * 0.7}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * 0.54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (signMat[text] = new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.15, roughness: 0.4 }));
}
// номера вымышленные: региона 00 не бывает
const plates = []; function plate() {
  if (plates.length >= 14) return plates[Math.floor(Math.random() * 14)]; const c = document.createElement('canvas'); c.width = 416; c.height = 90; const g = c.getContext('2d'); g.fillStyle = '#f3f4f2'; g.fillRect(0, 0, 416, 90); g.strokeStyle = '#17191b'; g.lineWidth = 5; g.strokeRect(4, 4, 408, 82); g.beginPath(); g.moveTo(88, 4); g.lineTo(88, 86); g.stroke(); g.fillStyle = '#15171a'; g.font = 'bold 60px "Arial Narrow", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('00', 46, 49); g.fillText(`L ${100 + Math.floor(Math.random() * 899)} CL`, 248, 49);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }); plates.push(m); return m;
}

// ---------- колёса ----------
function wheel(S, style, lo) {
  const R = S.R, W = S.W > 1.9 ? 0.245 : 0.215, r0 = R * (S.clad ? 0.66 : 0.72), seg = lo ? 14 : 44, L = [], rot = (g) => g.rotateZ(-Math.PI / 2), P = (a) => a.map((p) => new THREE.Vector2(...p));
  const tire = [[r0 - 0.004, -W / 2 + 0.012], [r0 + 0.012, -W / 2 + 0.002], [mix(r0, R, 0.5), -W / 2 - 0.004], [R - 0.022, -W / 2 + 0.008], [R - 0.006, -W / 2 + 0.024], [R, -W / 2 + 0.05], [R, W / 2 - 0.05], [R - 0.006, W / 2 - 0.024], [R - 0.022, W / 2 - 0.008], [mix(r0, R, 0.5), W / 2 + 0.004], [r0 + 0.012, W / 2 - 0.002], [r0 - 0.004, W / 2 - 0.012]];
  L.push([rot(new THREE.LatheGeometry(P(tire), seg)), '#131415', 0.88, 0]);
  if (lo) { const d = rot(new THREE.CylinderGeometry(r0, r0, 0.02, 14)); d.translate(W / 2 - 0.03, 0, 0); L.push([d, '#6d7277', 0.4, 0.7]); return merge(L); }
  for (const x of [-0.042, -0.014, 0.014, 0.042]) L.push([rot(new THREE.CylinderGeometry(R + 0.0006, R + 0.0006, 0.005, seg, 1, true)).translate(x, 0, 0), '#050506', 1, 0]); // канавки
  const silver = style === 2 ? '#33373b' : style === 3 ? '#1c1e21' : '#b4b9be', face = W / 2 - 0.03;
  L.push([rot(new THREE.LatheGeometry(P([[r0 * 0.9, -W / 2 + 0.02], [r0 * 0.93, 0], [r0 * 0.95, W / 2 - 0.05], [r0, W / 2 - 0.012], [r0 + 0.003, W / 2 - 0.006], [r0 - 0.012, W / 2 - 0.004], [r0 - 0.02, W / 2 - 0.03]]), seg)), style === 3 ? '#9fa4a9' : '#a3a8ad', 0.25, 0.95]);
  // литой диск: круг с окнами между спицами
  const sh = new THREE.Shape(), n = [5, 5, 6, 10][style], re = r0 * 0.965, w = [0.2, 0.34, 0.26, 0.3][style]; sh.absarc(0, 0, re, 0, Math.PI * 2);
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, d = (Math.PI * 2) / n, o = new THREE.Path(), pt = (r, t) => [Math.cos(a + t) * r, Math.sin(a + t) * r], ri = r0 * [0.3, 0.36, 0.34, 0.3][style], ro = r0 * 0.875, half = d / 2, wi = half - (w * d) / 2 * (r0 / ri) * 0.42, wo = half - ((w * d) / 2) * 0.62;
    const A = []; for (let i = 0; i <= 6; i++) A.push(pt(ro, mix(-wo, wo, i / 6))); for (let i = 0; i <= 3; i++) A.push(pt(ri, mix(Math.max(0.05, wi), -Math.max(0.05, wi), i / 3))); o.setFromPoints(P(A)); sh.holes.push(o);
    if (style === 0) { const b = a + half, s = (t, r) => [Math.cos(b + t) * r, Math.sin(b + t) * r], q = new THREE.Path(); q.setFromPoints(P([s(0.055, ro * 0.97), s(-0.055, ro * 0.97), s(-0.05, r0 * 0.5), s(0.05, r0 * 0.5)])); sh.holes.push(q); } }
  const f = new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.009, bevelSegments: 1, curveSegments: 22 }), p = f.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)) / r0; p.setZ(i, p.getZ(i) - 0.03 * (1 - r) ** 2 * 1.6); } f.computeVertexNormals(); f.rotateY(Math.PI / 2); f.translate(face - 0.025, 0, 0); L.push([f, silver, 0.28, 0.92]);
  const cyl = (r, d, x, c, ro, me, y = 0, z = 0, s = 20) => L.push([rot(new THREE.CylinderGeometry(r, r, d, s)).translate(x, y, z), c, ro, me]);
  cyl(r0 * 0.84, 0.02, face - 0.095, '#70757a', 0.38, 0.95, 0, 0, 30); cyl(r0 * 0.4, 0.05, face - 0.085, '#2a2c2e', 0.6, 0.6); cyl(r0 * 0.9, 0.012, -W / 2 + 0.05, '#0a0a0b', 0.9, 0, 0, 0, 24);
  cyl(r0 * 0.145, 0.022, face - 0.035, '#17191b', 0.3, 0.2); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.3; cyl(0.0095, 0.02, face - 0.045, '#d0d4d8', 0.25, 1, Math.cos(a) * r0 * 0.225, Math.sin(a) * r0 * 0.225, 6); }
  return merge(L);
}

// ---------- сборка вида ----------
const built = new Map(), forms = new Map();
function form(id) {
  if (forms.has(id)) return forms.get(id); const S = SPECS[id], F = shape(S), Ra = S.R + 0.045, cy = S.R + 0.01, W2 = S.W / 2;
  const hull = (q) => { // кузов + кабина + зеркала одной сеткой
    const L = [[shell(F.body, [W2, 0.36, S.L / 2], [0.09, 0.055, 0.13], q)], [shell(F.cabin, [W2 * 0.8, 0.3, (S.cab[1] - S.cab[0]) / 2], [0.1, 0.09, 0.16], q)]];
    for (const s of [-1, 1]) { const zM = S.slide ? S.cab[1] - 0.62 : S.cab[1] - 0.42, y = F.top(zM) + 0.09, m = new THREE.SphereGeometry(1, q < 0.6 ? 8 : 18, q < 0.6 ? 6 : 12), p = m.attributes.position; for (let i = 0; i < p.count; i++) { const Z = p.getZ(i); p.setXYZ(i, Math.sign(p.getX(i)) * Math.abs(p.getX(i)) ** 0.7 * 0.115, Math.sign(p.getY(i)) * Math.abs(p.getY(i)) ** 0.75 * (S.clad ? 0.085 : 0.066), Z < 0 ? Z * 0.012 : Z * 0.085); } m.computeVertexNormals(); m.translate(s * (W2 + 0.085), y, zM); L.push([m, '#fff', 0, 0, 1]); }
    return merge(L);
  };
  const small = (lo) => {
    const L = [];
    for (const z of [-F.wz, F.wz]) for (const s of [-1, 1]) { // ниши арок
      const out = W2 - 0.02, inn = W2 - 0.36, n = lo ? 8 : 26, P = [], N = [], I = []; for (let i = 0; i <= n + 2; i++) { const a = -Math.PI * 0 + (Math.PI * (i - 1)) / n, edge = i === 0 || i === n + 2, x = edge ? Math.cos(i ? Math.PI : 0) : Math.cos(a), y = edge ? (S.bot + 0.02 - cy) / Ra : Math.sin(a); for (const X of [out, inn]) { P.push(s * X, cy + y * Ra, z + x * Ra); N.push(0, -y, -x); } } for (let i = 0; i < n + 2; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); L.push([g, '#08090a', 0.95, 0]); L.push([box(0.01, cy + Ra - S.bot, Ra * 2, s * inn, (cy + Ra + S.bot) / 2, z), '#060607', 0.95, 0]);
      if (!lo) L.push([box(0.07, 0.15, 0.09, s * (W2 - 0.115), S.R + 0.05, z + (z > 0 ? -1 : 1) * S.R * 0.42), S.two ? '#a3181c' : '#54585c', 0.4, 0.3]); }
    if (lo) { for (const z of [-F.wz, F.wz]) for (const s of [-1, 1]) { const w = wheel(S, S.rim, true); if (s < 0) w.rotateY(Math.PI); w.translate(s * (W2 - 0.122), S.R, z); const c = w.attributes.color.array, x = w.attributes.aMR.array; L.push([w, '#1c1d1f', 0.8, 0]); void c; void x; } return merge(L); }
    for (const s of [-1, 1]) { const zM = S.slide ? S.cab[1] - 0.62 : S.cab[1] - 0.42, y = F.top(zM) + 0.09; L.push([box(0.11, 0.03, 0.05, s * (W2 - 0.03), y - 0.062, zM + 0.02), '#101113', 0.5, 0]); L.push([box(0.185, 0.105, 0.004, s * (W2 + 0.085), y, zM - 0.0125), '#8c98a3', 0.03, 1]); }
    if (S.rails) for (const s of [-1, 1]) { const a = S.cab[2] + 0.12, b = S.cab[3] - 0.05, P = []; for (let i = 0; i <= 14; i++) { const z = mix(a, b, i / 14), e = Math.min(1, Math.min(i, 14 - i) / 1.4); P.push(new THREE.Vector3(s * W2 * 0.665, F.roof(z) - 0.02 + e * 0.05, z)); } L.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 28, 0.014, 6), '#9a9fa4', 0.3, 0.9]); }
    // антенна-плавник
    if (!S.bed) { const f = new THREE.ConeGeometry(0.035, 0.07, 10); f.scale(0.6, 1, 2.4); f.translate(0, F.roof(S.cab[2] + 0.16) + 0.045, S.cab[2] + 0.16); L.push([f, '#0c0d0e', 0.3, 0]); }
    if (S.two) L.push([box(1.35, 0.018, 0.17, 0, F.top(-S.L / 2 + 0.2) + 0.045, -S.L / 2 + 0.2), '#0d0e10', 0.25, 0.1], [box(0.02, 0.06, 0.09, 0.5, F.top(-S.L / 2 + 0.2) + 0.012, -S.L / 2 + 0.22), '#0d0e10', 0.4, 0], [box(0.02, 0.06, 0.09, -0.5, F.top(-S.L / 2 + 0.2) + 0.012, -S.L / 2 + 0.22), '#0d0e10', 0.4, 0]);
    return merge(L);
  };
  const o = { S, F, hull: hull(1), hullLo: hull(0.4), small: small(false), smallLo: small(true), wheel: wheel(S, S.rim, false) }; forms.set(id, o); return o;
}
function build(id, livery, hi) { const key = id + '|' + livery + (hi ? '|hi' : ''); if (built.has(key)) return built.get(key); const f = form(id), B = { ...f, key, tex: atlas(id, f.S, f.F, livery, hi ? 2 : 1) }; built.set(key, B); return B; }

const shadowOn = (m) => { m.castShadow = m.receiveShadow = true; return m; };
// Новая машина. opts.hi — подробный рисунок (своя машина), opts.livery — 'taxi' | 'police'
const shapes = {};
export const autoShape = (id) => (shapes[id] ??= { S: SPECS[id], F: shape(SPECS[id]) }); // для салона
export function makeAuto(name, color = null, opts = {}) {
  const id = SPECS[name] ? name : ALIAS[name] || 'lochin', livery = opts.livery || (name === 'taxi' ? 'taxi' : name === 'police_car' ? 'police' : ''), B = build(id, livery, !!opts.hi), { S, F } = B;
  const c = color || (livery === 'taxi' ? '#e3ad17' : livery === 'police' ? '#eef0f2' : pickPaint()), paint = paintMat(B.key, B, c), g = new THREE.Group(), lod = new THREE.LOD(), near = new THREE.Group(), far = new THREE.Group(), wheels = [];
  near.add(shadowOn(new THREE.Mesh(B.hull, paint)), shadowOn(new THREE.Mesh(B.small, bits()))); far.add(shadowOn(new THREE.Mesh(B.hullLo, paint)), new THREE.Mesh(B.smallLo, bits()));
  for (const z of [F.wz, -F.wz]) for (const s of [-1, 1]) { const w = new THREE.Group(), m = shadowOn(new THREE.Mesh(B.wheel, bits())); if (s < 0) m.rotation.y = Math.PI; w.rotation.order = 'YXZ'; w.add(m); w.position.set(s * (S.W / 2 - 0.122), S.R, z); near.add(w); wheels.push(w); }
  const pm = plate(), pg = new THREE.PlaneGeometry(0.52, 0.112), at = (y, c2) => { const v = clamp((y - S.bot) / (F.top(c2 * S.L / 2 * 0.95) - S.bot), 0, 1); return F.body(0, v * 2 - 1, c2)[2]; };
  const yf = S.bot + (S.clad ? 0.24 : 0.2) + 0.08, yr = F.top(-F.h + 0.08) - (S.tail === 'bar' ? 0.32 : 0.36), p1 = new THREE.Mesh(pg, pm), p2 = new THREE.Mesh(pg, pm); p1.position.set(0, yf, at(yf, 1) + 0.014); p2.position.set(0, yr, at(yr, -1) - 0.016); p2.rotation.y = Math.PI; near.add(p1, p2);
  if (livery === 'taxi') { const t = new THREE.Mesh(box(0.42, 0.13, 0.15), sign('TAXI', '#f2c230', '#111')); t.position.set(0, S.H + 0.075, (S.cab[2] + S.cab[3]) / 2); g.add(t); }
  if (livery === 'police') { const z = (S.cab[2] + S.cab[3]) / 2; for (const [x, k] of [[-0.29, '#b3141a'], [0.29, '#1738c4']]) { const b = new THREE.Mesh(box(0.55, 0.085, 0.2), sign(k === '#1738c4' ? ' ' : '  ', k, k, 8, 8)); b.position.set(x, S.H + 0.075, z); g.add(b); } }
  // стоп-сигналы: свечение поверх фонарей
  if (!brakeMat) { const q = document.createElement('canvas'); q.width = q.height = 64; const x = q.getContext('2d'), r = x.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,70,50,1)'); r.addColorStop(0.35, 'rgba(255,20,15,.55)'); r.addColorStop(1, 'rgba(255,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); brakeMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(q), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); }
  const brake = new THREE.Group(), bg = new THREE.PlaneGeometry(0.62, 0.34); for (const s of [-1, 1]) { const b = new THREE.Mesh(bg, brakeMat); b.position.set(s * (S.W / 2 - 0.2), F.top(-F.h + 0.08) - 0.12, -F.h - 0.02); b.rotation.y = Math.PI; b.raycast = () => {}; brake.add(b); } brake.visible = false; g.add(brake);
  lod.addLevel(near, 0); lod.addLevel(far, opts.hi ? 90 : 42, 0.08); g.add(lod);
  Object.assign(g.userData, { wheels, front: wheels.slice(0, 2), wheelR: S.R, paint: '#' + paint.color.getHexString(), auto: id, name: S.name, brake, spec: S }); return g;
}
// своя машина из гаража — выбор хранится только в этом браузере
export function savedCar() { try { const c = JSON.parse(localStorage.getItem('pb_car')); if (c && SPECS[c.id]) return { id: c.id, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null }; } catch { /* ещё не выбирали */ } return { id: 'lochin', color: null }; }
export function saveCar(id, color) { try { localStorage.setItem('pb_car', JSON.stringify({ id, color })); } catch { /* нет места */ } }
