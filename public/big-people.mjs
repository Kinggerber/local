// Жители на улицах «Большой карты»: идут поодиночке и парами, ждут на остановках, сидят на скамейках, разговаривают у магазинов,
// говорят по телефону; от машин отбегают и возвращаются. Люди вымышленные, у каждого игрока свои: по сети не передаются.
import * as THREE from './vendor/three/three.module.min.js';
import { makePerson, loadFolk } from './folk.mjs';
const pick = (a) => a[Math.floor(Math.random() * a.length)], hyp = Math.hypot, rnd = Math.random;
const F = ['female01', 'female02', 'female04', 'female05', 'female05', 'female06', 'female06', 'female07', 'female07', 'female08', 'female09', 'female11', 'female14', 'female15', 'female15', 'businessfemale03', 'businessfemale04'];
const M = ['male02', 'male02', 'male03', 'male05', 'male06', 'male07', 'male07', 'male08', 'male08', 'male09', 'male10', 'male11', 'male13', 'male14', 'male16', 'male17', 'male18', 'male20', 'businessmale01', 'businessmale06', 'businessmale06', 'businessmale07'];
const ELDER = new Set(['male03', 'male05', 'male13', 'male14', 'businessmale07']);
// доппи — чёрная тюбетейка с белым узором; телефон в руке
let capG = null, capM = null, phG = null, phM = null;
function cap() {
  if (!capG) { capG = new THREE.CylinderGeometry(0.86, 1.02, 0.07, 20, 1); const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#14161a'; g.fillRect(0, 0, 256, 32); g.strokeStyle = g.fillStyle = '#e9e6dd'; g.lineWidth = 2.5; for (let i = 0; i < 8; i++) { const x = i * 32 + 16; g.beginPath(); g.moveTo(x - 9, 25); g.quadraticCurveTo(x - 10, 6, x + 4, 7); g.quadraticCurveTo(x + 11, 14, x, 18); g.stroke(); g.beginPath(); g.arc(x + 1, 14, 2.5, 0, 7); g.fill(); } g.fillRect(0, 29, 256, 2); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const top = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.8 }); capM = [new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), top, top]; }
  const m = new THREE.Mesh(capG, capM); m.castShadow = true; return m;
}
export const phone = () => { phG ||= new THREE.BoxGeometry(0.075, 0.155, 0.011); phM ||= new THREE.MeshStandardMaterial({ color: '#111418', roughness: 0.3, metalness: 0.4 }); return new THREE.Mesh(phG, phM); };
export async function randomPerson(sex = rnd() < 0.48 ? 'f' : 'm', want = '') {
  const id = want || pick(sex === 'f' ? F : M), c = await makePerson(id, { height: (sex === 'f' ? 1.55 : 1.67) + rnd() * 0.17 });
  if (ELDER.has(id) && (want || rnd() < 0.6)) { const m = cap(); const k = c.skull; m.scale.set(k.rx + 0.008, 1, k.rz + 0.008); c.attach(m, 5, k.x, c.top - 0.028, k.z, 0.02); } return c;
}
// герои истории и заказчики: прежний образ → человек
const HERO = { w_casual: 'female05', m_farmer: 'male05', m_hoodie: 'male20', w_suit: 'businessfemale04', m_adventurer: 'male03', w_formal: 'female02', w_adventurer: 'female15', m_casual: 'male07', w_worker: 'female11', worker: 'male08' };
export const heroPerson = (body, cfg = {}) => (body === 'm_farmer' ? randomPerson('m', 'male05') : body ? makePerson(cfg.hairColor === '#4b5563' ? 'businessmale01' : body === 'w_formal' && cfg.hairColor ? 'female06' : HERO[body] || 'male08') : randomPerson());

// w: { scene, O, surface, pointOn, edges(), nodes, solidAt, focus(), cars(): [{x,z,v,yaw}], spots(): [[вид, x, z, поворот]], count(), running() }
export function createPeople(w) {
  const list = [], tp = {}; let making = 0, wait = 0, tick = 0; loadFolk().catch(() => {});
  // мягкая тень под ногами: человек стоит на земле, а не висит
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d'), gr = sg.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(0.45, 'rgba(0,0,0,.34)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  const foot = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.85, 0.85).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }), 64), fm = new THREE.Matrix4(); foot.count = 0; foot.frustumCulled = false; w.scene.add(foot);
  const WALK = ['walk', 'walk', 'walk2', 'walk3', 'stroll', 'slow', 'fast'];
  const place = (q) => { w.pointOn(q.e, q.s, tp); const c = q.e.cls, o = q.e.hw + (c <= 3 ? 1.2 + q.off * 0.6 : c === 4 ? 0.55 + q.off * 0.3 : 0.3) + (q.shift || 0); q.gx = tp.x - tp.dz * o * q.side; q.gz = tp.z + tp.dx * o * q.side; q.gy = Math.atan2(tp.dx * q.dir, tp.dz * q.dir); };
  const near = (x, z, r) => list.some((q) => hyp(q.x - x, q.z - z) < r);
  async function put(q, sex) {
    making++; try { const c = await randomPerson(sex); if (!w.running()) { c.dispose(); return; } q.c = c; q.x = q.gx; q.z = q.gz; q.yaw = q.gy; q.acc = 0; q.k = tick++; if (q.stay) c.play(q.stay, 0); else { q.clip = q.mate?.clip || pick(WALK); if (rnd() < 0.08 && !q.mate) q.tel = 1; c.play(q.clip, 0); q.sp = q.mate ? q.mate.sp : c.speed(q.clip); }
      if (q.stay === 'phone' || q.stay === 'text') { const m = phone(); c.attach(m, 13, 0, 0, 0, 0); m.position.set(0.1, 0.035, 0.0); m.rotation.set(0, 0, 1.45); }
      w.scene.add(c.group); list.push(q); return q; } catch { return null; } finally { making--; }
  }
  const okFar = (x, z, p) => { const d = hyp(x - p.x, z - p.z); return d > (fresh ? 9 : 42) && d < 130 && !w.solidAt(x, z); }; let fresh = true, last = null;
  async function addWalker(p) {
    const E = [...w.edges()].filter((e) => e.cls >= 1 && e.cls <= 5 && e.L > 20 && e.x1 > p.x - 120 && e.x0 < p.x + 120 && e.z1 > p.z - 120 && e.z0 < p.z + 120); if (!E.length) return;
    const e = pick(E), q = { e, s: rnd() * e.L, side: rnd() < 0.5 ? 1 : -1, dir: rnd() < 0.5 ? 1 : -1, off: rnd(), run: 0 }; place(q); if (!okFar(q.gx, q.gz, p) || near(q.gx, q.gz, 1.2)) return;
    const a = await put(q); if (a && rnd() < 0.3) { const m = { ...q, c: null, mate: a, run: 0 }; m.gx = q.x + Math.cos(q.gy) * 0.7; m.gz = q.z - Math.sin(q.gy) * 0.7; await put(m); }
  }
  async function addStander(p) { // остановка, скамейка, вход в магазин
    const S = w.spots().filter(([, x, z]) => { const d = hyp(x - p.x, z - p.z); return d < 120 && d > (fresh ? 8 : 40); }); if (!S.length) return addWalker(p); const [k, x, z, a] = pick(S); if (near(x, z, k === 'shop' ? 9 : 3.5)) return; const sn = Math.sin(a), cs = Math.cos(a), at = (u, v) => [x + cs * u + sn * v, z - sn * u + cs * v]; // u — вправо, v — вперёд от лица остановки
    const one = (u, v, yaw, stay, extra = {}, sex) => { const [gx, gz] = at(u, v); if (near(gx, gz, 0.55) || w.solidAt(gx, gz)) return null; return put({ gx, gz, gy: a + yaw, stay, home: [gx, gz, a + yaw], run: 0, ...extra }, sex); };
    if (k === 'stop') { const n = 1 + Math.floor(rnd() * 4); for (let i = 0; i < n; i++) { if (rnd() < 0.4) await one(-1.1 + 0.75 * Math.floor(rnd() * 4), -0.12, 0, rnd() < 0.6 ? 'sit' : 'sit2', { lift: 0.13 }); else await one(-2.6 + rnd() * 5, 0.62 + rnd() * 0.35, (rnd() - 0.5) * 1.6, pick(['idle', 'idle2', 'wait', 'look', 'text', 'phone'])); } }
    else if (k === 'bench') { await one(-0.35, 0.16, 0, pick(['sit', 'sit2'])); if (rnd() < 0.5) await one(0.4, 0.16, 0, pick(['sit', 'sit2'])); }
    else { const v = 1.7 + rnd() * 1.2, u = (rnd() - 0.5) * 2; if (rnd() < 0.65) { const t = rnd() * 1.2 - 0.6; await one(u - 0.45, v, Math.PI / 2 + t * 0.3, pick(['talk', 'talk2', 'talk3'])); await one(u + 0.45, v, -Math.PI / 2 + t * 0.3, pick(['idle', 'talk3', 'talk2', 'idle2'])); if (rnd() < 0.3) await one(u, v + 0.85, Math.PI, pick(['idle', 'idle2', 'talk'])); } else await one(u, v, (rnd() - 0.5) * 2, pick(['phone', 'text', 'look', 'wait'])); }
  }
  const drop = (i) => { const q = list[i]; w.scene.remove(q.c.group); q.c.dispose(); list.splice(i, 1); for (const o of list) if (o.mate === q) o.mate = null; };
  return {
    list, clear() { while (list.length) drop(0); w.scene.remove(foot); foot.geometry.dispose(); foot.material.map.dispose(); foot.material.dispose(); },
    tick(dt) {
      const p = w.focus(), max = w.count(); if (last && hyp(last.x - p.x, last.z - p.z) > 60) fresh = true; last = { x: p.x, z: p.z }; // переехали — улица сразу живая
      if ((wait -= dt) < 0) { wait = fresh ? 0.05 : 0.3; if (list.length + making < max && making < 4) (rnd() < 0.45 ? addStander(p) : addWalker(p)).catch(() => {}); else if (list.length >= max * 0.8) fresh = false; if (list.length > max + 4) { let k = -1, kd = 55; list.forEach((q, i) => { const d = hyp(q.x - p.x, q.z - p.z); if (d > kd) { kd = d; k = i; } }); if (k >= 0) drop(k); } } const cars = w.cars(); tick++;
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i], d = hyp(q.x - p.x, q.z - p.z); if (d > 160) { drop(i); continue; }
        let fear = null; if (d < 90) for (const c of cars) { if (Math.abs(c.v) < 2.5) continue; const dx = q.x - c.x, dz = q.z - c.z, fx = Math.sin(c.yaw) * Math.sign(c.v), fz = Math.cos(c.yaw) * Math.sign(c.v), f = dx * fx + dz * fz, s = dx * fz - dz * fx; if (f > -2 && f < 5 + Math.abs(c.v) * 0.9 && Math.abs(s) < (q.stay ? 1.6 : 2.0)) { fear = { x: fz * (Math.sign(s) || 1), z: -fx * (Math.sign(s) || 1) }; break; } }
        const ox = q.x, oz = q.z; if (fear) { q.run = 1; q.fx = fear.x; q.fz = fear.z; } else q.run = Math.max(0, q.run - dt); let y = 0; q.c.rate = 1;
        if (q.run > 0) { q.x += q.fx * 4.6 * dt; q.z += q.fz * 4.6 * dt; if (w.solidAt(q.x, q.z)) { q.x = ox; q.z = oz; } q.yaw = Math.atan2(q.fx, q.fz); q.c.play('run', 0.15); q.away = 1; }
        else if (q.stay) {
          const dx = q.home[0] - q.x, dz = q.home[1] - q.z, l = hyp(dx, dz); if (q.away && l > 0.12) { const v = Math.min(l, 1.25 * dt); q.x += (dx / l) * v; q.z += (dz / l) * v; q.yaw = Math.atan2(dx, dz); q.c.play('walk', 0.25); }
          else { if (q.away) { q.away = 0; [q.x, q.z, q.yaw] = q.home; } y = q.lift || 0; q.c.play(q.stay, 0.35); }
        } else {
          let v0 = q.sp;
          if (q.mate) { const m = q.mate, k = 0.7; q.gx = m.x + Math.cos(m.yaw) * k; q.gz = m.z - Math.sin(m.yaw) * k; q.gy = m.yaw; if (w.solidAt(q.gx, q.gz)) { q.gx = m.x - Math.sin(m.yaw); q.gz = m.z - Math.cos(m.yaw); } q.e = m.e; q.s = m.s; q.side = m.side; q.dir = m.dir; q.off = m.off; }
          else { q.s += q.sp * dt * q.dir; if (q.s < 0 || q.s > q.e.L) { const n = q.dir > 0 ? q.e.b : q.e.a, nx = [...(w.nodes.get(n) || [])].filter((e) => e !== q.e && e.cls >= 1 && e.L > 8); if (nx.length && rnd() < 0.75) { const e = pick(nx), a = e.a === n; if (q.dir > 0 !== a) q.side *= -1; q.e = e; q.dir = a ? 1 : -1; q.s = a ? 0 : e.L; } else { q.dir *= -1; q.s = Math.max(0, Math.min(q.e.L, q.s)); } } place(q); }
          const dx = q.gx - q.x, dz = q.gz - q.z, l = hyp(dx, dz) || 1, v = Math.min(l, (l > 1.6 ? v0 * 1.5 : v0 * (q.mate ? 1.12 : 1.05)) * dt), nx = q.x + (dx / l) * v, nz = q.z + (dz / l) * v; if (w.solidAt(nx, nz)) { q.shift = Math.max(-1.4, (q.shift || 0) - dt * 1.5); if (rnd() < 0.01) q.dir *= -1; } else { q.x = nx; q.z = nz; if (q.shift) q.shift = Math.min(0, q.shift + dt * 0.1); } if (l > 0.04) { const a = l > 0.6 ? Math.atan2(dx, dz) : q.gy; q.yaw += Math.atan2(Math.sin(a - q.yaw), Math.cos(a - q.yaw)) * Math.min(1, dt * 6); } q.c.rate = Math.max(0.6, Math.min(1.6, hyp(q.x - ox, q.z - oz) / dt / v0)) || 1; q.c.play(q.clip, 0.25); q.away = 0;
        }
        const g = q.c.group; g.position.set(q.x - w.O.x, w.surface(q.x, q.z, p.y + 3) + 0.025 + y, q.z - w.O.z); g.rotation.y = q.yaw; q.acc += dt; const every = d < 32 ? 1 : d < 70 ? 2 : 4; if ((tick + q.k) % every === 0) { q.c.update(q.acc); q.acc = 0; q.c.lod(d); q.c.mesh.castShadow = d < 45; }
      }
      let n = 0; for (const q of list) if (n < 64) { const g = q.c.group.position; foot.setMatrixAt(n++, fm.makeTranslation(g.x, g.y - (q.lift || 0) + 0.05, g.z)); } foot.count = n; foot.instanceMatrix.needsUpdate = true;
    },
  };
}
