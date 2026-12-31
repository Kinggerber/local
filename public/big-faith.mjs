// Мечети и церкви «Большой карты» по настоящим часам: перед намазом люди идут в мечеть и потом расходятся, в пятницу их много; в церкви — службы и колокола
// в субботу вечером и в воскресенье утром. Здесь нет денег, очков и игр. Азан звучит только из файла самого игрока, иначе — тихий сигнал. Ещё здесь праздничный салют.
import * as THREE from './vendor/three/three.module.min.js';
import { holidays, services, salute, fasting } from './big-days.mjs';
const hyp = Math.hypot, MIN = 60e3;
export const NAMES = { fajr: 'Фаджр', dhuhr: 'Зухр', asr: 'Аср', maghrib: 'Магриб', isha: 'Иша' };
/** события дня: [{ id, t0 — сбор, t — начало, t1 — конец, n — сколько людей, name, kind }]; T — времена намаза (Date), d — местное время */
export function plan(kind, d, T) {
  const mid = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5 * 36e5, hs = holidays(d), out = [];
  if (kind === 'mosque') { if (!T) return out; for (const k of Object.keys(NAMES)) { if (!T[k]) continue; const t = +T[k], j = k === 'dhuhr' && d.getUTCDay() === 5; out.push({ id: k, kind, t, t0: t - (j ? 35 : 12) * MIN, t1: t + (j ? 45 : 18) * MIN, n: j ? 14 : 5, name: j ? 'Пятничная молитва' : NAMES[k], juma: j }); } if (hs.some((h) => h.kind === 'mosque') && T.sunrise) { const t = +T.sunrise + 25 * MIN; out.push({ id: 'hayit', kind, t, t0: t - 40 * MIN, t1: t + 35 * MIN, n: 14, name: 'Праздничная молитва', juma: true }); } }
  if (kind === 'church') for (const [m, name] of services(d)) { const t = mid + m * MIN; out.push({ id: 's' + m, kind, t, t0: t - 25 * MIN, t1: t + 120 * MIN, n: 9, name }); } return out.sort((a, b) => a.t - b.t);
}
export const phase = (e, now) => (now >= e.t0 && now < e.t + 6 * MIN ? 'come' : now >= e.t + 6 * MIN && now < e.t1 ? 'in' : now >= e.t1 && now < e.t1 + 14 * MIN ? 'go' : '');

// w: { scene, O, people(), doors(), times(x,z) → {fajr: Date…}, time() мс, local() Date, focus(), nearEdge(x,z,r), solidAt, surface, quiet() — в комнате, sound(kind, громкость, ударов), say, t, night() }
export function createFaith(w) {
  const { t } = w, heard = new Set(), crowd = []; let wait = 0, put = 0, near = null, day = '', fire = [], fireT = 0, show = 0, busy = false;
  const eventsAt = (p) => plan(p.k, w.local(), p.k === 'mosque' ? w.times(p.x, p.z) : null), nowIn = (p) => eventsAt(p).find((e) => phase(e, w.time()));
  // свободная прямая от улицы до двери
  function way(p) { if (p.way !== undefined) return p.way; const d = w.doors().doorOf(p), e = w.nearEdge(p.x, p.z, 140), L = []; if (e) L.push([e.x, e.z]); for (let i = 0; i < 16; i++) L.push([d[0] + Math.cos(i * 0.3927) * 32, d[1] + Math.sin(i * 0.3927) * 32]); p.way = null; for (const q of L) { const l = hyp(q[0] - d[0], q[1] - d[1]); if (l < 6 || l > 90) continue; let ok = true; for (let k = 1; k < l && ok; k += 0.8) ok = !w.solidAt(d[0] + ((q[0] - d[0]) * k) / l, d[1] + ((q[1] - d[1]) * k) / l); if (ok) { p.way = { d, q }; break; } } return p.way; }
  async function walker(p, out) { const W = way(p), P = w.people(); if (!W || !P) return; const [a, b] = out ? [W.d, W.q] : [W.q, W.d], l = hyp(b[0] - a[0], b[1] - a[1]), off = (Math.random() - 0.5) * 1.6, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); busy = true; try { let s = 0; const q = await P.put({ gx: a[0] + nx * off, gz: a[1] + nz * off, gy: yaw, gait: Math.random() < 0.5 ? 'walk' : 'walk2', run: 0, holy: true, ctl(o, dt) { s += o.sp * dt; const k = Math.min(1, s / l), c = off * Math.min(1, (1 - k) * l * 0.4); if (k >= 1) { o.x = 1e9; return true; } o.x = a[0] + (b[0] - a[0]) * k + nx * (out ? off : c); o.z = a[1] + (b[1] - a[1]) * k + nz * (out ? off : c); o.yaw = yaw; o.c.play(o.clip, 0.2); return true; } }, p.k === 'mosque' ? 'm' : undefined); if (q) crowd.push(q); } finally { busy = false; } }
  // салют над городом: до пяти вспышек сразу
  const N = 130, geo = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); return g; };
  function burst() { const f = w.focus(), a = Math.random() * 6.28, r = 170 + Math.random() * 160, col = new THREE.Color().setHSL(Math.random(), 0.85, 0.62), o = new THREE.Points(geo(), new THREE.PointsMaterial({ color: col, size: 3.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })), V = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const u = Math.random() * 2 - 1, p = Math.random() * 6.283, s = Math.sqrt(1 - u * u), v = 24 + Math.random() * 9; V[i * 3] = s * Math.cos(p) * v; V[i * 3 + 1] = u * v; V[i * 3 + 2] = s * Math.sin(p) * v; } o.frustumCulled = false; fire.push({ o, V, t: 0, x: f.x + Math.cos(a) * r, y: f.y + 95 + Math.random() * 60, z: f.z + Math.sin(a) * r }); w.scene.add(o); w.boom?.(); }
  function flames(dt) { for (const q of [...fire]) { q.t += dt; if (q.t > 2.6) { w.scene.remove(q.o); q.o.geometry.dispose(); q.o.material.dispose(); fire.splice(fire.indexOf(q), 1); continue; } const p = q.o.geometry.attributes.position, k = (1 - Math.exp(-1.6 * q.t)) / 1.6; for (let i = 0; i < N; i++) p.setXYZ(i, q.V[i * 3] * k, q.V[i * 3 + 1] * k - 3.2 * q.t * q.t, q.V[i * 3 + 2] * k); p.needsUpdate = true; q.o.position.set(q.x - w.O.x, q.y, q.z - w.O.z); q.o.material.opacity = Math.max(0, 1 - (q.t / 2.6) ** 2); } }
  const api = {
    eventsAt, nowIn, get near() { return near; }, get crowd() { return crowd; }, get fires() { return fire.length; }, way, party(sec = 30) { show = sec; },
    /** насколько полон зал: 0…1 */
    full(p) { if (!p || !['mosque', 'church'].includes(p.k)) return 0; const e = nowIn(p), f = e && phase(e, w.time()); return !e ? 0.15 : f === 'in' ? (e.juma || p.k === 'church' ? 1 : 0.6) : f === 'come' ? 0.5 : 0.25; },
    tick(dt) {
      flames(dt); for (let i = crowd.length - 1; i >= 0; i--) if (crowd[i].gone || crowd[i].x > 1e8) crowd.splice(i, 1);
      const d = w.local(); if (show > 0) show -= dt; if ((show > 0 || (w.real() && salute(d))) && !w.quiet() && (fireT -= dt) <= 0) { fireT = 0.7 + Math.random() * 1.1; if (fire.length < 5) burst(); }
      if ((put -= dt) <= 0 && near && !w.quiet() && !busy) { put = 1.6; const e = nowIn(near), f = e && phase(e, w.time()); if ((f === 'come' || f === 'go') && crowd.length < e.n && hyp(near.x - w.focus().x, near.z - w.focus().z) < 140) walker(near, f === 'go').catch(() => {}); }
      if ((wait -= dt) > 0) return; wait = 1.5; if (!w.real()) { near = null; return; } const key = d.toISOString().slice(0, 10);
      if (key !== day) { day = key; heard.clear(); const H = holidays(d); if (H.length) w.say(`${H[0].icon} ${t('Сегодня')} — ${t(H[0].name)}${H[0].off ? `. ${t('Нерабочий день')}` : ''}`); else if (fasting(d)) w.say(`🌙 ${t('Идёт месяц Рамазан')}`); }
      const f = w.focus(), L = w.doors().around(['mosque', 'church'], 700), now = w.time(); near = L[0] || null; for (const k of ['mosque', 'church']) { const p = L.find((q) => q.k === k); if (!p) continue; const vol = Math.max(0.08, 1 - hyp(p.x - f.x, p.z - f.z) / 700) * (w.quiet() ? 0.35 : 1);
        for (const e of eventsAt(p)) { const end = k === 'church' && Math.abs(now - e.t1) < 45e3, id = k + e.id + (end ? 'e' : ''); if ((!end && (now < e.t || now - e.t > 90e3)) || heard.has(id)) continue; heard.add(id); if (k === 'mosque') { w.sound('azan', vol, 1); w.say(`🕌 ${t('Время намаза')}: ${t(e.name)}`); } else { w.sound('bell', vol, end ? 5 : 9); w.say(`🔔 ${t(end ? 'Служба закончилась' : 'Колокола зовут на службу')}: ${w.doors().name(p)}`); } } }
    },
    dispose() { for (const q of fire) { w.scene.remove(q.o); q.o.geometry.dispose(); q.o.material.dispose(); } fire = []; },
  }; return api;
}
