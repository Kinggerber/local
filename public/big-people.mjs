// Жители на улицах «Большой карты»: идут поодиночке и парами, ждут на остановках, сидят на скамейках, разговаривают у магазинов,
// говорят по телефону; от машин отбегают и возвращаются. Люди вымышленные, у каждого игрока свои: по сети не передаются.
import * as THREE from './vendor/three/three.module.min.js';
import { makePerson, loadFolk } from './folk.mjs';
import { hold } from './big-phone-look.mjs';
import { outfit, fits, dollWear, mood } from './big-wear.mjs';
const pick = (a) => a[Math.floor(Math.random() * a.length)], hyp = Math.hypot, rnd = Math.random;
const F = ['female03', 'female13', 'female17', 'female01', 'female02', 'female04', 'female05', 'female05', 'female06', 'female06', 'female07', 'female07', 'female08', 'female09', 'female11', 'female14', 'female15', 'female15', 'businessfemale01', 'businessfemale03', 'businessfemale04'];
const M = ['male01', 'male04', 'male12', 'male02', 'male02', 'male03', 'male05', 'male06', 'male07', 'male07', 'male08', 'male08', 'male09', 'male10', 'male11', 'male13', 'male14', 'male16', 'male17', 'male18', 'male20', 'businessmale01', 'businessmale02', 'businessmale03', 'businessmale06', 'businessmale07'];
export const ELDER = new Set(['male03', 'male05', 'male13', 'male14', 'businessmale07']);
// люди в форме: милиция, охрана, врачи, повар, тренер, рабочий, служащие
export const JOB = { pray: ['male03', 'male05', 'male07', 'male08', 'male13', 'male14', 'male16', 'male20', 'businessmale02', 'businessmale03'], flock: ['female02', 'female07', 'female09', 'female14', 'male03', 'male07', 'male16', 'businessfemale03'], police: ['policemale01'], guard: ['securitymale01'], nurse: ['medicalfemale01'], doctor: ['medicalmale03', 'medicalfemale01'], cook: ['cheffemale01'], coach: ['sportsmale04'], jogger: ['sportsmale04', 'sportsfemale02'], builder: ['constructionmale02'], clerkf: ['businessfemale01', 'businessfemale03', 'businessfemale04'], clerkm: ['businessmale02', 'businessmale03'], seller: ['female09', 'female11', 'male17', 'male18', 'female04'] };
const LOOK = { pray: 'mosque', flock: 'church', clerkf: 'work', clerkm: 'work', seller: 'uni', jogger: 'sport' };
let dollN = 0;
async function doll(job) { const f = dollN++ % 2 === 0, id = f ? 'female07' : 'male13', c = await makePerson(id, { height: f ? 1.72 : 1.82 }); c.dress({ ...dollWear(job, dollN, f), doll: true }); c.play('idle2', 0, 0.4); c.update(0); c.update = c.look = c.play = () => {}; return c; }
export const workerPerson = async (job) => { if (job.startsWith('doll')) return doll(job); const id = pick(JOB[job] || JOB.seller), c = await makePerson(id, { height: /female/.test(id) ? 1.6 + rnd() * 0.1 : 1.72 + rnd() * 0.1 }), o = LOOK[job] && outfit(id, LOOK[job]); if (o) c.dress(o); return c; };
// житель «Города»: один и тот же человек всегда выглядит одинаково
export async function residentOf(sex, n, age, job = '') { if (job && (sex === 'f') === /female/.test(JOB[job][0])) return makePerson(JOB[job][0], { height: 1.7 }); if (sex === 'm' && age >= 55) return randomPerson('m', [...ELDER][n % 5]); const L = (sex === 'f' ? F : M).filter((x) => !ELDER.has(x)); return makePerson(L[n % L.length], { height: (sex === 'f' ? 1.57 : 1.69) + (n % 13) / 100 }); }
// можно ли с этим человеком драться: только взрослые мужчины, не пожилые и не в форме врача или милиции
export const canFight = (c) => c.sex === 'm' && !ELDER.has(c.id) && !/police|security|medical/.test(c.id);
const HELLO = ['Ассалому алайкум!', 'Здравствуйте!', 'Салом!', 'Добрый день!', 'Яхшимисиз?'], BUMP = ['Осторожнее, пожалуйста', 'Извините', 'Ой, простите!', 'Аккуратнее!'];
const PARTY = ['femaleparty02', 'femaleparty02', ...F.filter((x) => x !== 'female06'), ...M.filter((x) => !ELDER.has(x))]; export const partyPerson = () => { const id = pick(PARTY); return randomPerson(/female/.test(id) ? 'f' : 'm', id, 'club'); }; // клуб и бар
/** прохожий, одетый по месту и погоде (big-wear.mjs) */
export async function randomPerson(sex = rnd() < 0.48 ? 'f' : 'm', want = '', place = 'street') {
  let id = want || (place === 'beach' && sex === 'm' && rnd() < 0.3 && mood.temp > 22 ? 'sportsmale01' : ''); want = id; for (let i = 0; i < 5 && !want; i++) { id = pick(sex === 'f' ? F : M); if (fits(id) && !(place === 'beach' && /business|female(02|06)/.test(id))) break; } const c = await makePerson(id, { height: (sex === 'f' ? 1.55 : 1.67) + rnd() * 0.17 }), o = outfit(id, place) || {};
  if (ELDER.has(id) && !o.hat && (want || rnd() < 0.6)) o.hat = { kind: 'doppi' }; if (/party|^male01$/.test(id)) delete o.low; /* открытые ноги не красим */ c.dress(o); return c;
}
// герои истории и заказчики: прежний образ → человек
const HERO = { w_casual: 'female05', m_farmer: 'male05', m_hoodie: 'male20', w_suit: 'businessfemale04', m_adventurer: 'male03', w_formal: 'female02', w_adventurer: 'female15', m_casual: 'male07', w_worker: 'female11', worker: 'male08' };
export const heroPerson = (body, cfg = {}) => (body === 'm_farmer' ? makePerson('male05').then((c) => c.dress({ hat: { kind: 'doppi' } })) : body ? makePerson(cfg.hairColor === '#4b5563' ? 'businessmale01' : body === 'w_formal' && cfg.hairColor ? 'female06' : HERO[body] || 'male08') : randomPerson());

// w: { scene, O, surface, pointOn, edges(), nodes, solidAt, focus() → {x,y,z,foot}, hour(), t(ru), bubble(text) → Sprite, cars(): [{x,z,v,yaw}], spots(): [[вид, x, z, поворот]], count(), running() }
export function createPeople(w) {
  const list = [], tp = {}, bubbles = new Map(); let helloT = 0, patrolT = 25; let making = 0, wait = 0, tick = 0; loadFolk().catch(() => {});
  // мягкая тень под ногами: человек стоит на земле, а не висит
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d'), gr = sg.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  const foot = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }), 96), fm = new THREE.Matrix4(); foot.count = 0; foot.frustumCulled = false; w.scene.add(foot);
  const WALK = ['walk', 'walk', 'walk2', 'walk3', 'stroll', 'slow', 'fast'];
  // реплика над головой
  function talk(q, text, sec = 2.6) { if (!q?.c || !w.bubble) return; const o = bubbles.get(q); if (o) q.c.group.remove(o.s); const s = w.bubble(text); s.position.y = q.c.top + 0.16; q.c.group.add(s); bubbles.set(q, { s, t: sec }); }
  const place = (q) => { w.pointOn(q.e, q.s, tp); const c = q.e.cls, o = q.e.hw + (c <= 3 ? 1.2 + q.off * 0.6 : c === 4 ? 0.55 + q.off * 0.3 : 0.3) + (q.shift || 0); q.gx = tp.x - tp.dz * o * q.side; q.gz = tp.z + tp.dx * o * q.side; q.gy = Math.atan2(tp.dx * q.dir, tp.dz * q.dir); };
  const near = (x, z, r) => list.some((q) => hyp(q.x - x, q.z - z) < r);
  async function put(q, sex) {
    making++; try { const c = await (q.job ? workerPerson(q.job) : randomPerson(sex, '', w.beach?.(q.gx, q.gz) ? 'beach' : w.high?.() ? 'resort' : 'street')); if (!w.running()) { c.dispose(); return; } q.c = c; q.x = q.gx; q.z = q.gz; q.yaw = q.gy; q.acc = 0; q.k = tick++; if (q.stay) c.play(q.stay, 0); else { q.clip = q.gait || q.mate?.clip || pick(WALK); q.rest = 12 + rnd() * 50; c.play(q.clip, 0); q.sp = (q.mate ? q.mate.sp : c.speed(q.clip)) * (q.pace && !q.mate ? q.pace : 1); }
      if (q.stay === 'phone' || q.stay === 'text') hold(c);
      w.scene.add(c.group); list.push(q); return q; } catch { return null; } finally { making--; }
  }
  const okFar = (x, z, p) => { const d = hyp(x - p.x, z - p.z); return d > (fresh ? 9 : 42) && d < 130 && !w.solidAt(x, z); }; let fresh = true, last = null;
  async function addWalker(p) {
    const E = [...w.edges()].filter((e) => e.cls >= 1 && e.cls <= 5 && e.L > 20 && e.x1 > p.x - 120 && e.x0 < p.x + 120 && e.z1 > p.z - 120 && e.z0 < p.z + 120); if (!E.length) return;
    const e = pick(E), q = { e, s: rnd() * e.L, side: rnd() < 0.5 ? 1 : -1, dir: rnd() < 0.5 ? 1 : -1, off: rnd(), run: 0 }; const h = w.hour?.() ?? 12; if (rnd() < (h > 5.5 && h < 9.5 ? 0.14 : 0.03)) { q.job = 'jogger'; q.gait = 'run'; q.pace = 0.72; } else if (rnd() < 0.025 && h > 8 && h < 18) q.job = 'builder'; place(q); if (!okFar(q.gx, q.gz, p) || near(q.gx, q.gz, 1.2)) return;
    const a = await put(q); if (a && !q.gait && rnd() < 0.3) { const m = { ...q, c: null, mate: a, run: 0 }; m.gx = q.x + Math.cos(q.gy) * 0.7; m.gz = q.z - Math.sin(q.gy) * 0.7; await put(m); }
  }
  // патруль: двое в форме идут вместе, иногда останавливаются
  async function addPatrol(p) { const E = [...w.edges()].filter((e) => e.cls >= 2 && e.cls <= 4 && e.L > 40 && hyp((e.x0 + e.x1) / 2 - p.x, (e.z0 + e.z1) / 2 - p.z) < 110); if (!E.length) return; const e = pick(E), q = { e, s: rnd() * e.L, side: 1, dir: rnd() < 0.5 ? 1 : -1, off: 0.5, run: 0, job: 'police', gait: 'stroll' }; place(q); if (!okFar(q.gx, q.gz, p)) return; const a = await put(q); if (a) await put({ ...q, c: null, mate: a, run: 0, gx: q.x + Math.cos(q.gy) * 0.7, gz: q.z - Math.sin(q.gy) * 0.7 }); }
  async function addStander(p) { // остановка, скамейка, вход в магазин
    const S = w.spots().filter(([, x, z]) => { const d = hyp(x - p.x, z - p.z); return d < 120 && d > (fresh ? 8 : 40); }); if (!S.length) return addWalker(p); const [k, x, z, a] = pick(S); if (near(x, z, k === 'shop' ? 9 : 3.5)) return; const sn = Math.sin(a), cs = Math.cos(a), at = (u, v) => [x + cs * u + sn * v, z - sn * u + cs * v]; // u — вправо, v — вперёд от лица остановки
    const one = (u, v, yaw, stay, extra = {}, sex) => { const [gx, gz] = at(u, v); if (near(gx, gz, 0.55) || w.solidAt(gx, gz)) return null; return put({ gx, gz, gy: a + yaw, stay, home: [gx, gz, a + yaw], run: 0, ...extra }, sex); };
    if (k === 'stop') { const n = 1 + Math.floor(rnd() * 4); for (let i = 0; i < n; i++) { if (rnd() < 0.4) await one(-1.1 + 0.75 * Math.floor(rnd() * 4), -0.12, 0, rnd() < 0.6 ? 'sit' : 'sit2', { lift: 0.13 }); else await one(-2.6 + rnd() * 5, 0.62 + rnd() * 0.35, (rnd() - 0.5) * 1.6, pick(['idle', 'idle2', 'wait', 'look', 'text', 'phone'])); } }
    else if (k === 'bench') { await one(-0.35, 0.16, 0, pick(['sit', 'sit2'])); if (rnd() < 0.5) await one(0.4, 0.16, 0, pick(['sit', 'sit2'])); }
    else { const v = 1.7 + rnd() * 1.2, u = (rnd() - 0.5) * 2; if (rnd() < 0.65) { const t = rnd() * 1.2 - 0.6; await one(u - 0.45, v, Math.PI / 2 + t * 0.3, pick(['talk', 'talk2', 'talk3'])); await one(u + 0.45, v, -Math.PI / 2 + t * 0.3, pick(['idle', 'talk3', 'talk2', 'idle2'])); if (rnd() < 0.3) await one(u, v + 0.85, Math.PI, pick(['idle', 'idle2', 'talk'])); } else await one(u, v, (rnd() - 0.5) * 2, pick(['phone', 'text', 'look', 'wait'])); }
  }
  const drop = (i) => { const q = list[i]; bubbles.delete(q); q.gone = true; w.scene.remove(q.c.group); q.c.dispose(); list.splice(i, 1); for (const o of list) if (o.mate === q) o.mate = null; };
  // взгляд и вежливость: кто рядом — смотрит на вас, здоровается, отвечает на взмах руки, сторонится
  function mind(q, d, p, dt) {
    const c = q.c, f = p.foot; q.eye = (q.eye || 0) - dt;
    if (q.ctl) return; if (q.watch && (q.watchT -= dt) > 0) { c.look(q.watch.x - w.O.x, c.group.position.y + 1.4, q.watch.z - w.O.z); return; } q.watch = null;
    if (f && d < 7 && (q.eye > 0 || (q.eye < -4 - (q.k % 7) && rnd() < dt * 0.9))) { if (q.eye <= 0) { q.eye = 1.4 + rnd() * 2.2; if (d < 4 && helloT <= 0 && !q.met && rnd() < 0.5) { q.met = true; helloT = 14; talk(q, w.t(pick(HELLO))); } } c.look(p.x - w.O.x, p.y + 1.55, p.z - w.O.z); return; }
    if (q.stay && /talk|idle/.test(q.stay)) { let b = null, bd = 1.7; for (const o of list) if (o !== q && o.stay) { const e = hyp(o.x - q.x, o.z - q.z); if (e < bd) { bd = e; b = o; } } if (b) return c.look(b.x - w.O.x, c.group.position.y + 1.5, b.z - w.O.z); }
    if (q.mate && Math.sin((tick + q.k * 40) * 0.006) > 0.75) return c.look(q.mate.x - w.O.x, c.group.position.y + 1.5, q.mate.z - w.O.z); c.look(null);
  }
  return {
    talk, put, near, canFight,
    // испуг: кто рядом с дракой — отходит, кто дальше — смотрит или снимает
    alarm(x, z, r = 7, far = 16) { for (const q of list) { if (q.ctl || !q.c) continue; const d = hyp(q.x - x, q.z - z); if (d > far) continue; q.watch = { x, z }; q.watchT = 5 + rnd() * 3; if (d < r) { if (/police/.test(q.c.id)) continue; const l = d || 1; q.run = Math.max(q.run, 0.5 + rnd() * 0.7); q.fx = (q.x - x) / l; q.fz = (q.z - z) / l; } else if (!q.film && rnd() < 0.4) q.film = 6 + rnd() * 4; } },
    greet(p) { let n = 0; for (const q of list) if (!q.ctl && hyp(q.x - p.x, q.z - p.z) < 8 && n++ < 4) { q.eye = 3; q.wave = 2.4 + rnd() * 0.6; if (n === 1) talk(q, w.t(pick(HELLO))); } return n; },
    list, clear() { while (list.length) drop(0); w.scene.remove(foot); foot.geometry.dispose(); foot.material.map.dispose(); foot.material.dispose(); },
    tick(dt) {
      const p = w.focus(), max = w.count(); helloT -= dt; for (const [q, b] of bubbles) if ((b.t -= dt) <= 0) { q.c.group.remove(b.s); b.s.material.map?.dispose(); b.s.material.dispose(); bubbles.delete(q); } if (last && hyp(last.x - p.x, last.z - p.z) > 60) fresh = true; last = { x: p.x, z: p.z }; // переехали — улица сразу живая
      if ((patrolT -= dt) < 0) { patrolT = 50; if (max > 5 && !list.some((q) => q.job === 'police')) addPatrol(p).catch(() => {}); }
      if ((wait -= dt) < 0) { wait = fresh ? 0.05 : 0.3; if (list.length + making < max && making < 4) (rnd() < 0.45 ? addStander(p) : addWalker(p)).catch(() => {}); else if (list.length >= max * 0.8) fresh = false; if (list.length > max + 6) { let k = -1, kd = 55; list.forEach((q, i) => { const d = hyp(q.x - p.x, q.z - p.z); if (d > kd && !q.ctl) { kd = d; k = i; } }); if (k >= 0) drop(k); } } const cars = w.cars(); tick++;
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i], d = hyp(q.x - p.x, q.z - p.z); if (d > (q.ctl ? 260 : 160)) { drop(i); continue; }
        let fear = null; if (d < 90 && !q.ctl) for (const c of cars) { if (Math.abs(c.v) < 2.5) continue; const dx = q.x - c.x, dz = q.z - c.z, fx = Math.sin(c.yaw) * Math.sign(c.v), fz = Math.cos(c.yaw) * Math.sign(c.v), f = dx * fx + dz * fz, s = dx * fz - dz * fx; if (f > -2 && f < 5 + Math.abs(c.v) * 0.9 && Math.abs(s) < (q.stay ? 1.6 : 2.0)) { fear = { x: fz * (Math.sign(s) || 1), z: -fx * (Math.sign(s) || 1) }; break; } }
        const ox = q.x, oz = q.z; if (fear) { q.run = 1; q.fx = fear.x; q.fz = fear.z; } else q.run = Math.max(0, q.run - dt); let y = 0; q.c.rate = 1; q.wave = (q.wave || 0) - dt; if (q.film > 0) q.film -= dt; const still = q.wave > 0 || q.film > 0;
        if (q.ctl) { if (q.ctl(q, dt) === false) q.ctl = null; }
        else if (p.foot && d < 0.62 && d > 1e-3 && !q.run) { q.x += ((q.x - p.x) / d) * (0.62 - d); q.z += ((q.z - p.z) / d) * (0.62 - d); if (w.solidAt(q.x, q.z)) { q.x = ox; q.z = oz; } if (!(q.sorry > tick)) { q.sorry = tick + 900; q.eye = 2; q.away = q.stay ? 1 : 0; talk(q, w.t(pick(BUMP)), 2); } }
        if (q.ctl) { /* ведёт драка */ }
        else if (still && !q.run) { const tx = q.film > 0 && q.watch ? q.watch : p, a = Math.atan2(tx.x - q.x, tx.z - q.z); q.yaw += Math.atan2(Math.sin(a - q.yaw), Math.cos(a - q.yaw)) * Math.min(1, dt * 4); q.c.play(q.wave > 0 ? 'wave2' : 'text', 0.3); q.away = 1; }
        else if (q.run > 0) { q.x += q.fx * 4.6 * dt; q.z += q.fz * 4.6 * dt; if (w.solidAt(q.x, q.z)) { q.x = ox; q.z = oz; } q.yaw = Math.atan2(q.fx, q.fz); q.c.play('run', 0.15); q.away = 1; }
        else if (q.stay) {
          const dx = q.home[0] - q.x, dz = q.home[1] - q.z, l = hyp(dx, dz); if (q.away && l > 0.12) { const v = Math.min(l, 1.25 * dt); q.x += (dx / l) * v; q.z += (dz / l) * v; q.yaw = Math.atan2(dx, dz); q.c.play('walk', 0.25); }
          else { if (q.away) { q.away = 0; [q.x, q.z, q.yaw] = q.home; } y = q.lift || 0; q.c.play(q.stay, 0.35); }
        } else {
          let v0 = q.sp;
          if (!q.mate && !q.gait && (q.rest -= dt) < 0) { if (q.rest < -(3 + (q.k % 5))) { q.rest = 25 + rnd() * 60; q.pause = null; } else { q.pause ||= pick(['look', 'look2', 'text', 'phone', 'idle3']); q.c.play(q.pause, 0.4); } }
          if (q.rest < 0 || (q.mate && q.mate.rest < 0)) { if (q.mate) q.c.play('idle2', 0.4); } else {
          if (q.mate) { const m = q.mate, k = 0.7; q.gx = m.x + Math.cos(m.yaw) * k; q.gz = m.z - Math.sin(m.yaw) * k; q.gy = m.yaw; if (w.solidAt(q.gx, q.gz)) { q.gx = m.x - Math.sin(m.yaw); q.gz = m.z - Math.cos(m.yaw); } q.e = m.e; q.s = m.s; q.side = m.side; q.dir = m.dir; q.off = m.off; }
          else { q.s += q.sp * dt * q.dir; if (q.s < 0 || q.s > q.e.L) { const n = q.dir > 0 ? q.e.b : q.e.a, nx = [...(w.nodes.get(n) || [])].filter((e) => e !== q.e && e.cls >= 1 && e.L > 8); if (nx.length && rnd() < 0.75) { const e = pick(nx), a = e.a === n; if (q.dir > 0 !== a) q.side *= -1; q.e = e; q.dir = a ? 1 : -1; q.s = a ? 0 : e.L; } else { q.dir *= -1; q.s = Math.max(0, Math.min(q.e.L, q.s)); } } place(q); }
          const dx = q.gx - q.x, dz = q.gz - q.z, l = hyp(dx, dz) || 1, v = Math.min(l, (l > 1.6 ? v0 * 1.5 : v0 * (q.mate ? 1.12 : 1.05)) * dt), nx = q.x + (dx / l) * v, nz = q.z + (dz / l) * v; if (w.solidAt(nx, nz)) { q.shift = Math.max(-1.4, (q.shift || 0) - dt * 1.5); if (rnd() < 0.01) q.dir *= -1; } else { q.x = nx; q.z = nz; if (q.shift) q.shift = Math.min(0, q.shift + dt * 0.1); } if (l > 0.04) { const a = l > 0.6 ? Math.atan2(dx, dz) : q.gy; q.yaw += Math.atan2(Math.sin(a - q.yaw), Math.cos(a - q.yaw)) * Math.min(1, dt * 6); } q.c.rate = Math.max(0.6, Math.min(1.6, hyp(q.x - ox, q.z - oz) / dt / v0)) * (q.pace || 1) || 1; q.c.play(q.clip, 0.25); q.away = 0; }
        }
        const g = q.c.group; g.position.set(q.x - w.O.x, w.surface(q.x, q.z, p.y + 3) + 0.025 + y, q.z - w.O.z); g.rotation.y = q.yaw; q.acc += dt; mind(q, d, p, dt); const every = d < 45 || q.ctl ? 1 : d < 90 ? 2 : 4; if ((tick + q.k) % every === 0) { q.c.update(q.acc); q.acc = 0; q.c.lod(d); q.c.mesh.castShadow = d < 60; }
      }
      let n = 0; for (const q of list) if (n < 96) { const g = q.c.group.position; foot.setMatrixAt(n++, fm.makeTranslation(g.x, g.y - (q.lift || 0) + 0.05, g.z)); } foot.count = n; foot.instanceMatrix.needsUpdate = true;
    },
  };
}
