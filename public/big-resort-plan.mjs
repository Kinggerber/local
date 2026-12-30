// Горные курорты: расчёты без графики — канатки, склоны, лыжи, снеговая линия. Проверяется тестом отдельно от браузера.
// Канатки, склоны и вершины — OpenStreetMap (ODbL). Цены и время работы игровые.
const hyp = Math.hypot;
// вид подъёмника: скорость м/с, шаг кабинок, высота опор, полширины троса, цена (тысяч сумов), насколько ниже троса ноги пассажира
export const LIFT = [
  { id: 'gondola', v: 7, gap: 84, h: 13, w: 2.7, cost: 60, drop: 3.75, icon: '🚠', name: 'Канатная дорога' },
  { id: 'chair', v: 3.6, gap: 30, h: 9, w: 2.3, cost: 30, drop: 3.1, icon: '🚡', name: 'Кресельный подъёмник' },
  { id: 'drag', v: 3, gap: 22, h: 5.4, w: 1.3, cost: 15, drop: 0, icon: '🎿', name: 'Бугельный подъёмник' },
  { id: 'carpet', v: 1.4, gap: 0, h: 0, w: 0, cost: 0, drop: 0, icon: '🛷', name: 'Лента-подъёмник' },
  { id: 'zip', v: 15, gap: 0, h: 7, w: 0, cost: 70, drop: 2.6, icon: '🪂', name: 'Зиплайн' },
];
export const RENT = 90, OPEN = [8, 23], LEVEL = [{ id: 'easy', c: '#2f9e44', name: 'лёгкий' }, { id: 'mid', c: '#1c7ed6', name: 'средний' }, { id: 'hard', c: '#c92a2a', name: 'сложный' }];
const line = (d) => { const P = []; let x = 0, z = 0; for (let i = 0; i < d.length; i += 2) { x += d[i]; z += d[i + 1]; P.push([x / 10, z / 10]); } return P; };
const measure = (o) => { o.cum = [0]; for (let i = 1; i < o.P.length; i++) o.cum.push(o.cum[i - 1] + hyp(o.P[i][0] - o.P[i - 1][0], o.P[i][1] - o.P[i - 1][1])); o.len = o.cum.at(-1); return o; };
export function decodeResorts(J) {
  return J.map((r) => ({ ...r,
    lifts: r.lifts.map(([kind, name, d], i) => measure({ key: `${r.id}:${i}`, kind, name, P: line(d) })).filter((l) => l.len > 40),
    pistes: r.pistes.map(([level, area, name, d], i) => measure({ key: `${r.id}:p${i}`, level, area: !!area, name, P: line(d) })),
    peaks: r.peaks.map(([name, h, x, z]) => ({ key: name[0], name, h, x, z })), sights: r.sights.map(([kind, name, x, z]) => ({ kind, name, x, z })),
    dams: (r.dams || []).map(([name, h, top, crest, poly], i) => ({ key: `${r.id}:d${i}`, name, h, top, crest: line(crest), poly: line(poly) })) }));
}
/** точка на ломаной: x, z и направление */
export function on(o, s, out = {}) {
  s = Math.max(0, Math.min(o.len, s)); let a = 0, b = o.cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (o.cum[m] <= s) a = m; else b = m; }
  const l = o.cum[b] - o.cum[a] || 1, u = (s - o.cum[a]) / l, A = o.P[a], B = o.P[b]; out.x = A[0] + (B[0] - A[0]) * u; out.z = A[1] + (B[1] - A[1]) * u; out.dx = (B[0] - A[0]) / l; out.dz = (B[1] - A[1]) / l; out.i = a; return out;
}
/** ближайшее место на ломаной: s — вдоль, d — в стороне */
export function nearOn(o, x, z) {
  let bd = 1e9, bs = 0; for (let i = 1; i < o.P.length; i++) { const [ax, az] = o.P[i - 1], dx = o.P[i][0] - ax, dz = o.P[i][1] - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = hyp(ax + dx * u - x, az + dz * u - z); if (d < bd) { bd = d; bs = o.cum[i - 1] + (o.cum[i] - o.cum[i - 1]) * u; } } return { s: bs, d: bd };
}
const flip = (o) => { o.P.reverse(); return measure(o); };
/** трос: опоры стоят в вершинах линии; если земля между ними горбится, опоры выше. Низ линии — всегда начало */
export function rig(L, h) {
  const T = LIFT[L.kind], at = {}, g = (s) => { on(L, s, at); return h(at.x, at.z); }; if (g(0) > g(L.len)) flip(L); if (L.kind === 4) flip(L); // зиплайн едет вниз
  let N = []; for (let i = 1; i < L.cum.length; i++) { const a = L.cum[i - 1], l = L.cum[i] - a, n = Math.max(1, L.kind === 4 ? 1 : Math.round(l / (L.kind === 2 ? 90 : 210))); for (let k = 0; k < n; k++) N.push(a + (l * k) / n); } N.push(L.len);
  N = N.filter((s, i) => i === 0 || i === N.length - 1 || (s > 34 && s < L.len - 34)); const st = L.kind === 0 ? 4.6 : L.kind === 1 ? 3.9 : L.kind === 4 ? 4.2 : 2.9, H = N.map((s, i) => g(s) + (i === 0 || i === N.length - 1 ? st : T.h)), need = T.drop + (L.kind === 0 ? 3.2 : L.kind === 1 ? 1.6 : 1.9);
  if (T.h) for (let pass = 0; pass < 4; pass++) for (let i = 1; i < N.length; i++) { let up = 0; for (let s = N[i - 1] + 14; s < N[i] - 14; s += 14) { const u = (s - N[i - 1]) / (N[i] - N[i - 1]), y = H[i - 1] + (H[i] - H[i - 1]) * u - sag(N[i] - N[i - 1], u); up = Math.max(up, g(s) + need - y); } if (up > 0) { if (i - 1 > 0) H[i - 1] += up * (i === N.length - 1 ? 1.6 : 0.7); if (i < N.length - 1) H[i] += up * (i === 1 ? 1.6 : 0.7); } }
  L.N = N; L.H = H; L.G = N.map(g); L.v = T.v; return L;
}
const sag = (l, u) => Math.min(9, l * l * 0.00008) * 4 * u * (1 - u);
export function ropeY(L, s) { let i = 1; while (i < L.N.length - 1 && L.N[i] < s) i++; const l = L.N[i] - L.N[i - 1], u = Math.max(0, Math.min(1, (s - L.N[i - 1]) / l)); return L.H[i - 1] + (L.H[i] - L.H[i - 1]) * u - sag(l, u); }
/** кабинки по кругу: вверх справа, вниз слева. t — общие часы, поэтому у друзей кабинки там же */
export const cars = (L) => { const g = LIFT[L.kind].gap; return g ? Math.max(2, Math.round((2 * L.len) / g)) : 0; };
export const loopAt = (L, k, t) => { const R = 2 * L.len, n = cars(L); return (((t * L.v + (k * R) / n) % R) + R) % R; };
export const toLine = (L, q) => (q < L.len ? { s: q, dir: 1 } : { s: 2 * L.len - q, dir: -1 });
/** снеговая линия, м: зимой низко, в конце лета — только вечные снега */
const SNOW = [1250, 1300, 1750, 2300, 2900, 3450, 3900, 4000, 3600, 2900, 2150, 1450];
export function snowLine(date) { const m = date.getUTCMonth(), d = (date.getUTCDate() - 15) / 30.5, o = d < 0 ? (m + 11) % 12 : (m + 1) % 12, u = Math.abs(d); return SNOW[m] * (1 - u) + SNOW[o] * u; }
export const isOpen = (h) => h >= OPEN[0] && h < OPEN[1];
/** шаг лыжника. q: x, z, yaw, v; pole/brake/turn — управление; h — высота земли; возвращает уклон под лыжами */
export function skiStep(q, inp, dt, h) {
  const dx = Math.sin(q.yaw), dz = Math.cos(q.yaw), e = 1.6, y = h(q.x, q.z), k = Math.max(-1, Math.min(1, (y - h(q.x + dx * e, q.z + dz * e)) / e)), kx = Math.max(-1, Math.min(1, (h(q.x - dz * e, q.z + dx * e) - h(q.x + dz * e, q.z - dx * e)) / (2 * e))), n = Math.hypot(1, k), turn = Math.max(-1, Math.min(1, inp.turn || 0));
  let a = (9.81 * k) / n - 0.045 * 9.81 * Math.sign(q.v || k) * (Math.abs(q.v) > 0.05 || Math.abs(k) > 0.05 ? 1 : 0) - (inp.pole ? 0.0072 : 0.0115) * q.v * Math.abs(q.v) - Math.abs(turn) * Math.min(3.4, Math.abs(q.v) * 0.2); // уклон, трение, воздух, врезание кантов
  if (inp.pole && q.v < 4.2) a += 2.4; if (inp.brake) a -= Math.min(7.5, 2 + q.v * 1.4) * (q.v > 0.05 ? 1 : 0); q.v = Math.max(0, Math.min(34, q.v + a * dt)); if (inp.brake && q.v < 0.3) q.v = 0; if (!inp.pole && q.v < 0.25 && k < 0.06) q.v = 0;
  q.yaw += (-turn * (2.1 / (1 + q.v * 0.05)) + kx * -0.28 * Math.min(1, q.v / 5) * (inp.brake ? 0 : 1)) * dt; q.lean = (q.lean || 0) + (turn * Math.min(0.55, q.v * 0.035) - (q.lean || 0)) * Math.min(1, dt * 6); q.x += dx * q.v * dt; q.z += dz * q.v * dt; return k;
}
/** спуск по склону на время: старт у верха, финиш у низа, дальше 70 м в стороне — сошёл с трассы */
export function runStep(R, P, x, z, dt) {
  const n = nearOn(P, x, z); if (!R) return n.s < Math.min(45, P.len * 0.15) && n.d < 32 ? { key: P.key, t: 0, s: n.s } : null; R.t += dt; R.s = n.s; if (n.d > 70) { R.off = true; return R; } if (n.s > P.len - 12) R.done = true; return R;
}
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;
export function downhill(P, h) { if (!P.set) { P.set = 1; if (!P.area && h(...P.P[0]) < h(...P.P.at(-1))) flip(P); P.y0 = h(...P.P[0]); P.y1 = h(...P.P.at(-1)); } return P; }
