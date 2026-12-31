// Большая карта: фоновый поток. Скачивает куски и строит из них геометрию, чтобы картинка не замирала при подгрузке.
import { Graph, route, find } from './big-nav.mjs';
import { inRing, Heights, detailGeo, regionGeo, skyGeo, terrainGeo, wildTrees, mountainTrees, buffersOf, undelta, projection, DT, RT } from './big-geo.mjs';
import { zones, hidden, cleared } from './big-places.mjs';
import { decodeRail } from './big-rail-plan.mjs';
import { decodeResorts, nearOn } from './big-resort-plan.mjs';
import { planYards, yardGeo } from './big-yard-plan.mjs';

const H = new Heights(); let mk = {}, det = new Set(), reg = new Set(), towns = [], ver = '';
const raw = new Map(); // ключ → обещание с данными куска
let onTrack = null; // коридоры трасс «Формулы X»: деревьев, столбиков и заборов поперёк трассы нет
// железная дорога: на путях и под перронами нет деревьев, фонарей и заборов
let RL = null; const subs = new Map(), S6 = 64;
async function railOn() { if (RL !== null) return; try { RL = decodeRail(await json('/big/rail.json')); } catch { RL = false; } }
function railSub(i, j) {
  const k = i + ',' + j; let L = subs.get(k); if (L) return L; L = []; const x0 = i * S6 - 9, z0 = j * S6 - 9, x1 = x0 + S6 + 18, z1 = z0 + S6 + 18, seen = new Set();
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { const c = Math.floor(x / 512) + ',' + Math.floor(z / 512); if (seen.has(c)) continue; seen.add(c); for (const { k: kind, P } of RL.cells.get(c) || []) if (!(kind & 4)) for (let q = 1; q < P.length; q++) { const a = P[q - 1], b = P[q]; if (Math.max(a[0], b[0]) >= x0 && Math.min(a[0], b[0]) <= x1 && Math.max(a[1], b[1]) >= z0 && Math.min(a[1], b[1]) <= z1) L.push([...a, ...b]); } }
  if (subs.size > 20000) subs.clear(); subs.set(k, L); return L;
}
function onRail(x, z) {
  if (!RL) return false; const L = railSub(Math.floor(x / S6), Math.floor(z / S6)); if (!L.length) return false; const R = RL.stations.some((s) => Math.abs(s.x - x) < 220 && Math.abs(s.z - z) < 220) ? 8.5 : 4;
  for (const [ax, az, bx, bz] of L) { const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * u - x, az + dz * u - z) < R) return true; } return false;
}
const railNear = (ox, oz, D) => { if (!RL) return false; for (let i = Math.floor(ox / S6); i <= Math.floor((ox + D) / S6); i++) for (let j = Math.floor(oz / S6); j <= Math.floor((oz + D) / S6); j++) if (railSub(i, j).length) return true; return false; };
// настоящие новостройки и стройки (new.json): готовые получают современный фасад, стройки — каркас и кран
let NW = null; const nwt = new Map(), near4 = (cx, cz, x, z) => Math.hypot(cx - x, cz - z) < 11;
async function newOn() { if (NW) return; try { NW = (await json('/big/new.json')).map((q) => { const P = undelta(q.slice(4), 0, 0); let x = 0, z = 0; for (const p of P) { x += p[0]; z += p[1]; } return { k: q[0] === 3 ? 0 : q[0], res: q[0] === 3, l: q[1], h: q[2], n: q[3], x: x / P.length, z: z / P.length, d: q.slice(4) }; }); } catch { NW = []; } for (const q of NW) { const k = Math.floor(q.x / DT) + ',' + Math.floor(q.z / DT); if (!nwt.has(k)) nwt.set(k, []); nwt.get(k).push(q); } }
// название дома — над входом, вдоль самой длинной стены, ровным шрифтом: своих знаков и логотипов не рисуем
function nameplate(T, q, ox, oz) { const P = undelta(q.d, 0, 0); let b = 0, bl = 0, ar = 0; for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); ar += a[0] * c[1] - c[0] * a[1]; if (l > bl) { bl = l; b = i; } } const a = P[b], c = P[(b + 1) % P.length], s = ar > 0 ? 1 : -1, nx = ((c[1] - a[1]) / bl) * s, nz = (-(c[0] - a[0]) / bl) * s, o = q.k ? 2.8 : 0.62; (T.sg ||= []).unshift([Math.round(((a[0] + c[0]) / 2 + nx * o - ox) * 10), Math.round(((a[1] + c[1]) / 2 + nz * o - oz) * 10), Math.round(nx * 100), Math.round(nz * 100), Math.round(Math.min(bl * 0.7, 3 + q.n.length * 0.42) * 10), 98, q.k ? 19 : 46, 0, q.n]); }
function renew(L, ox, oz, Q) { for (const b of L) { const h = b[0]; if (h < 150) continue; if (h >= 600 && !b[1] && b[2] < 3) b.nw = 1; /* выше двадцати этажей строят только сейчас */ const P = undelta(b[6], ox, oz); let x = 0, z = 0; for (const p of P) { x += p[0]; z += p[1]; } x /= P.length; z /= P.length; const I = Math.floor(x / DT), J = Math.floor(z / DT); for (const q of Q || [0, 1, -1].flatMap((u) => [0, 1, -1].flatMap((v) => nwt.get(I + u + ',' + (J + v)) || []))) if (q.k !== 1 && near4(q.x, q.z, x, z)) { if (q.k === 2) b.hid = 2; else if (!b[1]) { b.nw = 1; b.res = q.res; } break; } } }
let Z = []; // знаменитые места: там стоят точные модели, примерные дома, вывески и деревья убираются
function tidy(T, ox, oz) {
  if (T.tidy) return T; T.tidy = 1;
  { const Q = nwt.get(Math.round(ox / DT) + ',' + Math.round(oz / DT)); if (Q) { T.b ||= []; renew(T.b, ox, oz, Q); for (const q of Q) { const x10 = Math.round(ox * 10), z10 = Math.round(oz * 10), d = [q.d[0] - x10, q.d[1] - z10, ...q.d.slice(2)]; if (q.k === 2) { T.b.push([64, 0, 0, 0, 0, 0, d]); continue; } if (q.n && q.k < 2) nameplate(T, q, ox, oz); if (q.k !== 1) continue; const h = q.h || (q.l || 5 + (Math.abs(q.d[0]) % 8)) * 3.3, b = [Math.round(h * 10), 0, 1, 0, 0, 0, d]; b.nw = 2; b.crane = h > 16 || Math.abs(q.d[1]) % 3 === 0; T.b.push(b); } } } lanes(T, ox, oz); if (!Z.some((p) => p.x > ox - p.r && p.x < ox + DT + p.r && p.z > oz - p.r && p.z < oz + DT + p.r)) return T; const mid = (d) => { const P = undelta(d, ox, oz); let x = 0, z = 0; for (const p of P) { x += p[0]; z += p[1]; } return [x / P.length, z / P.length]; }, out = (x10, z10) => !cleared(Z, ox + x10 / 10, oz + z10 / 10);
  for (const b of T.b || []) if (hidden(Z, ...mid(b[6]), b[2])) b.hid = 1; T.sg = (T.sg || []).filter((s) => out(s[0], s[1])); T.e = (T.e || []).filter((s) => out(s[0], s[1])); T.s = (T.s || []).filter((s) => out(s[1], s[2])); T.f = (T.f || []).filter((f) => !undelta(f[1], ox, oz).some((q, i, P) => { const a = P[i - 1] || q, n = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 3) || 1; for (let k = 0; k <= n; k++) if (cleared(Z, a[0] + ((q[0] - a[0]) * k) / n, a[1] + ((q[1] - a[1]) * k) / n)) return true; return false; }) && !cleared(Z, ...mid(f[1])));
  const t = T.t || [], k = []; for (let i = 0; i < t.length; i += 3) if (!cleared(Z, ox + t[i] / 2, oz + t[i + 1] / 2)) k.push(t[i], t[i + 1], t[i + 2]); T.t = k; return T;
}
function lanes(T, ox, oz) {
  const tr = onTrack && onTrack(ox, oz, DT), rl = railNear(ox, oz, DT); if (!tr && !rl) return; const on = (x, z) => (tr && onTrack(x, z)) || (rl && onRail(x, z)); const t = T.t || [], k = []; for (let i = 0; i < t.length; i += 3) if (!on(ox + t[i] / 2, oz + t[i + 1] / 2)) k.push(t[i], t[i + 1], t[i + 2]); T.t = k; T.s = (T.s || []).filter((s) => !on(ox + s[1] / 10, oz + s[2] / 10));
  const F = []; for (const f of T.f || []) { const P = undelta(f[1], ox, oz); let cur = [], cut = false; const out = []; for (let i = 0; i < P.length; i++) { const a = P[i - 1] || P[i], b = P[i], n = i ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)) : 1; for (let q = 1; q <= n; q++) { const x = a[0] + ((b[0] - a[0]) * q) / n, z = a[1] + ((b[1] - a[1]) * q) / n; if (on(x, z)) { cut = true; if (cur.length > 1) out.push(cur); cur = []; } else if (!cur.length || q === n) cur.push([x, z]); else if (q === n - 1) cur.push([x, z]); } } if (cur.length > 1) out.push(cur);
    if (!cut) { F.push(f); continue; } for (const c of out) { let px = 0, pz = 0; const d = []; for (const [x, z] of c) { const u = Math.round((x - ox) * 10), v = Math.round((z - oz) * 10); d.push(u - px, v - pz); px = u; pz = v; } F.push([f[0], d, ...f.slice(2)]); } }
  T.f = F;
}
const json = (url) => { if (!raw.has(url)) { raw.set(url, fetch(url + '?v=' + ver).then((r) => { if (!r.ok) throw new Error(url + ': ' + r.status); return r.json(); }).catch((e) => { raw.delete(url); throw e; })); if (raw.size > 260) raw.delete(raw.keys().next().value); } return raw.get(url); };
const urban = (x, z) => { if (det.has(Math.floor(x / DT) + ',' + Math.floor(z / DT))) return 1; let u = 0; for (const t of towns) { const d = Math.hypot(x - t[0], z - t[1]); if (d < t[2]) u = Math.max(u, Math.min(1, (t[2] - d) / (t[2] * 0.35))); } return u; };
async function segsNear(x0, z0, x1, z1) { // дороги страны у куска: деревья на них не растут
  const out = [];
  for (let i = Math.floor((x0 - 60) / RT); i <= Math.floor((x1 + 60) / RT); i++) for (let j = Math.floor((z0 - 60) / RT); j <= Math.floor((z1 + 60) / RT); j++) {
    if (!reg.has(i + ',' + j)) continue; const T = await json(`/big/r/${i}_${j}.json`);
    for (const [arr, k, w] of [...(T.r || []).map((r) => [r[8], 10, r[1] / 20]), ...(T.l || []).map((l) => [l[1], 1, l[0] / 20])]) { const P = undelta(arr, i * RT, j * RT, k); for (let q = 1; q < P.length; q++) { const a = P[q - 1], b = P[q]; if (Math.max(a[0], b[0]) < x0 - 20 || Math.min(a[0], b[0]) > x1 + 20 || Math.max(a[1], b[1]) < z0 - 20 || Math.min(a[1], b[1]) > z1 + 20) continue; out.push([...a, ...b, w]); } }
  }
  if (RL) for (let i = Math.floor((x0 - 9) / S6); i <= Math.floor((x1 + 9) / S6); i++) for (let j = Math.floor((z0 - 9) / S6); j <= Math.floor((z1 + 9) / S6); j++) for (const q of railSub(i, j)) out.push([...q, 4]);
  return out;
}
// граф дорог: страна — один файл, подробные районы — те, что рядом с началом или концом пути
const G = new Graph(); let areas = [];
async function graph(...pts) { await Promise.all([['country', 1], ...areas.map((a) => [a.id, pts.some(([x, z]) => x > a.x0 - 40000 && x < a.x1 + 40000 && z > a.z0 - 40000 && z < a.z1 + 40000)])].map(async ([id, need]) => { if (need && !G.loaded.has(id)) G.add(id, await json(`/big/nav-${id}.json`)); })); return G; }
// горы: деревья не растут на дорогах, домах, склонах и под канатками
let RS = null; async function alpine(i, j, T, old) {
  if (!RS) try { RS = decodeResorts(await json('/big/resorts.json')); } catch { RS = []; }
  const ox = i * DT, oz = j * DT, S = await segsNear(ox, oz, ox + DT, oz + DT), B = [], hit = (o) => o.P.some((p, k) => { const a = o.P[k - 1] || p; return Math.max(a[0], p[0]) > ox - 30 && Math.min(a[0], p[0]) < ox + DT + 30 && Math.max(a[1], p[1]) > oz - 30 && Math.min(a[1], p[1]) < oz + DT + 30; }), L = RS.flatMap((r) => [...r.pistes.filter((o) => !o.area && hit(o)).map((o) => [o, 15]), ...r.lifts.filter(hit).map((o) => [o, 7])]);
  for (const r of T?.r || []) { const P = undelta(r[8], ox, oz); for (let q = 1; q < P.length; q++) S.push([...P[q - 1], ...P[q], r[1] / 20]); }
  for (const b of T?.b || []) { const P = undelta(b[6], ox, oz); let x = 0, z = 0; for (const p of P) { x += p[0]; z += p[1]; } x /= P.length; z /= P.length; B.push([x, z, Math.max(...P.map((p) => Math.hypot(p[0] - x, p[1] - z)))]); }
  const dams = RS.flatMap((r) => r.dams).filter((d) => d.poly.some((p) => Math.hypot(p[0] - ox, p[1] - oz) < 1600)), dry = (x, z) => dams.some((d) => inRing(x, z, d.poly)); // на плотине деревья не растут
  const f = H.fineAt(ox + DT / 2, oz + DT / 2), lv = f?.lakes || [], K = []; for (let q = 0; q < (old?.length || 0); q += 4) if (!L.some(([o, r]) => nearOn(o, ox + old[q], oz + old[q + 2]).d < r) && !dry(ox + old[q], oz + old[q + 2])) K.push(old[q], old[q + 1], old[q + 2], old[q + 3]);
  const out = K.length > 1600 ? new Float32Array(0) : mountainTrees(H, i, j, (x, z, d) => { const y = H.at(x, z); if (dry(x, z)) return false; if (lv.some((v) => y < v + 1.5 && y > v - 70)) return false; for (const [ax, az, bx, bz, w] of S) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < w + d) return false; } for (const [bx, bz, r] of B) if (Math.hypot(bx - x, bz - z) < r + d) return false; for (const [o, r] of L) if (nearOn(o, x, z).d < r) return false; return true; }); out.kept = new Float32Array(K); return out;
}
const JOBS = {
  async lines(m) { // улицы для карты: по классам — ломаные подряд, NaN между ними; названия — по одному на улицу в клетке
    const g = await graph([(m.x0 + m.x1) / 2, (m.z0 + m.z1) / 2]), out = [[], [], [], [], [], []], names = new Map(), C = (m.x1 - m.x0) / 5;
    for (const e of g.edges) { if (e.cls > m.cls || e.x1 < m.x0 || e.x0 > m.x1 || e.z1 < m.z0 || e.z0 > m.z1) continue; const q = out[e.cls]; for (const p of e.P) q.push(p[0] - m.x0, p[1] - m.z0); q.push(NaN, NaN);
      if (e.name != null) { const p = e.P[e.P.length >> 1], k = g.names[e.name][0] + Math.floor(p[0] / C) + '_' + Math.floor(p[1] / C), o = names.get(k); if (!o || e.L > o[3]) { const a = e.P[0], b = e.P[e.P.length - 1]; names.set(k, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0]), e.L, e.cls, g.names[e.name]]); } } }
    return { lines: out.map((q) => new Float32Array(q)), names: [...names.values()].sort((a, b) => a[4] - b[4] || b[3] - a[3]).slice(0, 160) };
  },
  async route(m) { return { route: route(await graph([m.x, m.z], [m.tx, m.tz]), m.x, m.z, m.yaw, m.tx, m.tz) }; },
  async places(m) { const g = await graph([m.x, m.z]); return { list: g.poi.map((p) => ({ n: [p[0], p[1]], x: p[2], z: p[3], d: Math.hypot(p[2] - m.x, p[3] - m.z) })).filter((p) => p.d < 7000) }; }, // откуда и куда бывают заказы
  async find(m) { const G = await graph([m.x, m.z]); await newOn(); const poi = G.poi, own = NW.filter((q) => q.n && q.k < 2).map((q) => [q.n, q.n, q.x, q.z]); return { list: find({ names: G.names, edges: G.edges, poi: own.concat(poi) }, m.q, m.x, m.z) }; },
  async fresh() { await newOn(); const seen = new Set(); return { list: NW.filter((q) => q.n && q.k < 2 && !seen.has(q.n) && seen.add(q.n)).map((q) => ({ n: q.n, x: q.x, z: q.z, l: q.l, site: q.k === 1 })) }; },
  init(m) { mk = m.mask; det = new Set(m.d); reg = new Set(m.r); towns = m.towns; ver = m.v; areas = m.areas || []; Z = zones(projection(m.proj)); if (m.lanes) { const C = new Set(), S = new Set(); for (const [w, P] of m.lanes) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5) || 1; for (let q = 0; q < n; q++) { const x = a[0] + ((b[0] - a[0]) * q) / n, z = a[1] + ((b[1] - a[1]) * q) / n; S.add(Math.floor(x / DT) + ',' + Math.floor(z / DT)); for (let u = -w; u <= w; u += 1.5) for (let v = -w; v <= w; v += 1.5) if (u * u + v * v <= w * w) C.add(Math.floor((x + u) / 1.5) + ',' + Math.floor((z + v) / 1.5)); } } onTrack = (x, z, tile) => { if (!tile) return C.has(Math.floor(x / 1.5) + ',' + Math.floor(z / 1.5)); const i = Math.round(x / DT), j = Math.round(z / DT); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) if (S.has(i + u + ',' + (j + v))) return true; return false; }; } return {}; },
  async relief(m) { H.addFine(m.area, await json(`/big/relief-${m.area}.json`)); return {}; },
  height(m) { H.add(m.i, m.j, m.h, m.m); return {}; },
  terrain: (m) => ({ geo: terrainGeo(H, mk, m.x, m.z, m.n, m.step, m.lower || 0, m.step > 200 ? () => 0 : urban) }),
  async wild(m) { await railOn(); if (H.fineAt((m.i + 0.5) * DT, (m.j + 0.5) * DT)) return { trees: await alpine(m.i, m.j, null) }; return { trees: wildTrees(H, mk, m.i, m.j, await segsNear(m.i * DT, m.j * DT, (m.i + 1) * DT, (m.j + 1) * DT), urban) }; },
  async detail(m) { await Promise.all([railOn(), newOn()]); const T = tidy(await json(`/big/d/${m.i}_${m.j}.json`), m.i * DT, m.j * DT); T.yd ||= planYards(T, m.i * DT, m.j * DT, H, (x, z) => !cleared(Z, x, z) && !(onTrack && onTrack(x, z)) && !(RL && onRail(x, z))); const geo = detailGeo(T, m.i, m.j, H, m.fine !== false); geo.yard = yardGeo(T.yd, m.i * DT, m.j * DT, H); if (T.yd.lamps.length) { const a = geo.lamps; geo.lamps = new Float32Array(a.length + T.yd.lamps.length); geo.lamps.set(a); geo.lamps.set(T.yd.lamps, a.length); } if (H.fineAt((m.i + 0.5) * DT, (m.j + 0.5) * DT)) { const b = await alpine(m.i, m.j, T, geo.trees), a = b.kept; for (let q = 0; q < a.length; q += 4) if (a[q + 1] > 1250) a[q + 3] = 10.36 + Math.abs(Math.sin(a[q] * 12.9 + a[q + 2] * 7.7)) * 0.55; /* в горах — арча */ geo.trees = new Float32Array(a.length + b.length); geo.trees.set(a); geo.trees.set(b, a.length); } return { geo, yard: T.yd.pads.length ? { pads: T.yd.pads, items: T.yd.items, cars: T.yd.cars } : null, raw: { r: T.r || [], b: (T.b || []).filter((b) => !b.hid), n: T.n || [], f: (T.f || []).filter((f) => f[0] !== 1) } }; },
  async region(m) { const T = await json(`/big/r/${m.i}_${m.j}.json`); return { geo: regionGeo(T, m.i, m.j, H), raw: { r: T.r || [], b: [], n: T.n || [] } }; },
  async sky(m) { const L = (await Promise.all([json(`/big/sky-${m.area.id}.json`), newOn()]))[0]; if (!L.nw) { L.nw = 1; renew(L, m.area.x0, m.area.z0); } for (const b of L) { const P = undelta(b[6], m.area.x0, m.area.z0); if (hidden(Z, P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length, b[2])) b.hid = 1; } return { geo: skyGeo(L, m.area, H) }; },
};
onmessage = async ({ data: m }) => { try { const r = await JOBS[m.type](m); postMessage({ id: m.id, ...r }, [...new Set(buffersOf(r.geo).concat(buffersOf(r.trees)))]); } catch (e) { postMessage({ id: m.id, error: String(e?.message || e) }); } };
