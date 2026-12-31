// Лодки на Чарваке: где поставить причал, как ходит лодка, буи и прогулочный круг. Без three.js — чтобы проверять отдельно.
// Берег и глубина — по рельефу; причалы, прокат и цены придуманы.
const hyp = Math.hypot, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const BOATS = [ // скорость м/с, разгон, поворот рад/с, снос вбок, осадка; летние — с апреля по октябрь
  { id: 'pedal', icon: '🦢', name: 'Катамаран', cost: 40, v: 2.4, a: 0.9, turn: 0.75, grip: 2.4, L: 3, W: 1.7, need: 0.45, summer: true },
  { id: 'motor', icon: '🚤', name: 'Моторный катер', cost: 150, v: 15.5, a: 3.4, turn: 0.85, grip: 1.5, L: 5.6, W: 2.1, need: 0.8 },
  { id: 'jet', icon: '🌊', name: 'Гидроцикл', cost: 120, v: 19, a: 5.6, turn: 1.35, grip: 1.7, L: 3, W: 1.15, need: 0.5, summer: true },
  { id: 'tour', icon: '⛴', name: 'Прогулочный катер', cost: 30, v: 7.5, a: 0.9, turn: 0.32, grip: 2.2, L: 13, W: 3.9, need: 1.1 },
];
export const HOURS = [8, 21], season = (d) => d.getUTCMonth() > 2 && d.getUTCMonth() < 10, works = (h) => h >= HOURS[0] && h < HOURS[1];

/** причал: от места на берегу туда, где быстрее всего глубоко. depth(x, z) — глубина воды, на суше меньше нуля */
export function pierAt(depth, x, z) {
  if (depth(x, z) > -0.3) { let f = null; for (let r = 4; r <= 160 && !f; r += 4) for (let i = 0; i < 24 && !f; i++) { const a = (i * Math.PI) / 12, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (depth(X, Z) < -0.6) f = [X + Math.sin(a) * 4, Z + Math.cos(a) * 4]; } if (!f) return null; [x, z] = f; } // отметка пляжа бывает в воде — отходим на берег
  let best = null;
  for (let k = 0; k < 32; k++) { const a = (k * Math.PI) / 16, s = Math.sin(a), c = Math.cos(a), d = (r) => depth(x + s * r, z + c * r); let r0 = -1; for (let r = 0; r <= 240; r += 2) if (d(r) > 0.15) { r0 = r; break; } if (r0 < 0) continue; let r1 = 0; for (let r = r0 + 14; r <= r0 + 46; r += 2) if (d(r) > 2.6) { r1 = r; break; } if (!r1) continue; let ok = true; for (let r = r0 + 6; r < r1 + 220; r += 6) if (d(r) < (r > r1 ? 2.6 : 0.2)) { ok = false; break; } if (!ok) continue; const q = r0 * 0.6 + (r1 - r0) - Math.min(30, d(r1 + 60)) * 0.5; if (!best || q < best.q) best = { q, yaw: a, r0, r1 }; }
  if (!best) return null; const s = Math.sin(best.yaw), c = Math.cos(best.yaw), r0 = best.r0 - 5, r1 = Math.max(best.r1, best.r0 + 22) + 4; return { x: x + s * r0, z: z + c * r0, ex: x + s * r1, ez: z + c * r1, yaw: best.yaw, len: r1 - r0 };
}
const deep = (depth, a, b, need) => { const n = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 10)); for (let i = 0; i <= n; i++) if (depth(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n) < need) return false; return true; };
/** прогулочный круг: веер лучей от причала до мелководья; соседние концы соединены только по глубокой воде */
export function tour(depth, P, max = 680) {
  const o = [P.ex + Math.sin(P.yaw) * 30, P.ez + Math.cos(P.yaw) * 30], A = [-1.15, -0.75, -0.38, 0, 0.38, 0.75, 1.15].map((a) => P.yaw + a), R = A.map((a) => { let r = 20; while (r < max && depth(o[0] + Math.sin(a) * (r + 40), o[1] + Math.cos(a) * (r + 40)) > 4) r += 20; return Math.max(40, r * 0.82); }), at = (i) => [o[0] + Math.sin(A[i]) * R[i], o[1] + Math.cos(A[i]) * R[i]];
  for (let n = 0; n < 60; n++) { let bad = false; for (let i = 1; i < A.length; i++) if (!deep(depth, at(i - 1), at(i), 3)) { bad = true; if (R[i] > R[i - 1]) R[i] = Math.max(40, R[i] * 0.88); else R[i - 1] = Math.max(40, R[i - 1] * 0.88); } if (!bad) break; }
  return [o, ...A.map((_, i) => at(i)), o];
}
/** буи: зигзаг по кругу перед причалом */
export function buoys(depth, P, n = 10) {
  for (let R = 150; R >= 40; R -= 10) for (const e of [0, 0.35, -0.35, 0.7, -0.7]) { const a = P.yaw + e, cx = P.ex + Math.sin(a) * (R + 70), cz = P.ez + Math.cos(a) * (R + 70), L = []; for (let i = 0; i < n; i++) { const q = a + Math.PI + (i / n) * Math.PI * 2, r = R * (i % 2 ? 0.72 : 1); L.push([cx + Math.sin(q) * r, cz + Math.cos(q) * r]); } if (L.every((p, i) => deep(depth, p, L[(i + 1) % n], 2.4))) return L; }
  return [];
}
/** круг по буям: r = { i, t, done } */
export function lapStep(r, L, x, z, dt) { if (!L.length) return null; if (!r) return hyp(L[0][0] - x, L[0][1] - z) < 13 ? { i: 1, t: 0 } : null; r.t += dt; const p = L[r.i % L.length]; if (hyp(p[0] - x, p[1] - z) < 13) { if (r.i === L.length) r.done = true; else r.i++; } return r; }

/** один шаг лодки. q: { x, z, yaw, v, s, r, lean, trim }; go: { fwd, side }; depth — глубина; block(x, z) — причал или другая лодка */
export function boatStep(q, B, go, dt, depth, block) {
  const f = Math.max(-1, Math.min(1, go.fwd || 0)), sd = Math.max(-1, Math.min(1, go.side || 0)), top = f < 0 ? B.v * 0.28 : B.v; if (f) q.v += f * B.a * Math.max(0, 1 - (Math.sign(q.v) === Math.sign(f) ? Math.abs(q.v) / top : 0)) * dt; q.v *= Math.exp(-dt * (f ? 0.04 : 0.32 + Math.abs(q.v) * 0.012)); if (!f && Math.abs(q.v) < 0.04) q.v = 0;
  const bite = Math.min(1, Math.abs(q.v) / 2.6), want = -sd * B.turn * bite * (q.v < 0 ? -1 : 1) * (1 - 0.35 * Math.min(1, Math.abs(q.v) / B.v)), r0 = q.r || 0; q.r = r0 + (want - r0) * Math.min(1, dt * 2.6); q.yaw = wrap(q.yaw + q.r * dt); q.s = ((q.s || 0) + q.r * q.v * 0.55 * dt) * Math.exp(-dt * B.grip); // при повороте лодку сносит наружу
  const s = Math.sin(q.yaw), c = Math.cos(q.yaw), nx = q.x + (s * q.v - c * q.s) * dt, nz = q.z + (c * q.v + s * q.s) * dt, lean = q.r * Math.min(1, Math.abs(q.v) / 9); q.lean = (q.lean || 0) + (lean * 0.42 - (q.lean || 0)) * Math.min(1, dt * 4); q.trim = (q.trim || 0) + ((B.v > 9 ? Math.min(1, Math.max(0, q.v) / 7) * (0.13 - Math.min(0.07, q.v * 0.005)) : 0) - (q.trim || 0)) * Math.min(1, dt * 2); q.hit = 0;
  const e = B.L * 0.42 * (q.v < 0 ? -1 : 1); if (depth(nx + s * e, nz + c * e) < B.need || depth(nx, nz) < B.need || block?.(nx, nz) || block?.(nx + s * e, nz + c * e)) { q.hit = Math.abs(q.v); q.v *= -0.25; q.s = 0; const d0 = depth(q.x, q.z); if (d0 < B.need) { for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6, x = q.x + Math.sin(a) * 3, z = q.z + Math.cos(a) * 3; if (depth(x, z) > d0 + 0.1 && !block?.(x, z)) { q.x += Math.sin(a) * 1.5 * dt; q.z += Math.cos(a) * 1.5 * dt; break; } } } } else { q.x = nx; q.z = nz; }
  return q;
}
/** рулевой: вести лодку по точкам */
export function pilot(q, L, B, near = 14) { const p = L[q.i % L.length], d = hyp(p[0] - q.x, p[1] - q.z); if (d < near) q.i++; const a = wrap(Math.atan2(p[0] - q.x, p[1] - q.z) - q.yaw); return { fwd: Math.abs(a) > 1.2 ? 0.35 : 0.85, side: -Math.max(-1, Math.min(1, a * 2)) }; }
