// Прохожие на улицах «Большой карты»: идут вдоль дорог рядом с игроком, отбегают от машин, на красный не лезут под колёса.
// Люди вымышленные, у каждого игрока свои: по сети не передаются.
import { createCharacter } from './world.mjs';
const LOOKS = ['w_casual', 'm_casual', 'w_formal', 'm_hoodie', 'w_suit', 'm_adventurer', 'w_adventurer', 'm_farmer', 'w_worker', 'worker'], SKIN = ['#f1c9a5', '#e0ac7e', '#c98d5f'], HAIR = ['#1c1410', '#2f1e14', '#4a2f1c', '#8a8a8a'], TOP = ['#334155', '#7c2d12', '#1d4ed8', '#166534', '#e5e7eb', '#a16207', '#9d174d', '#0f766e'];
const pick = (a) => a[Math.floor(Math.random() * a.length)], hyp = Math.hypot;
// w: { scene, O, surface, pointOn, edges(), nodes, solidAt, focus(), cars(): [{x,z,v,yaw}], count(), running() }
export function createPeople(w) {
  const list = [], tp = {}; let making = 0, wait = 0;
  const place = (q) => { w.pointOn(q.e, q.s, tp); const o = q.e.hw + 1.5 + q.off; q.gx = tp.x - tp.dz * o * q.side; q.gz = tp.z + tp.dx * o * q.side; q.gy = Math.atan2(tp.dx * q.dir, tp.dz * q.dir); };
  async function add(p) {
    const E = [...w.edges()].filter((e) => e.cls >= 2 && e.cls <= 5 && e.L > 20 && e.x1 > p.x - 130 && e.x0 < p.x + 130 && e.z1 > p.z - 130 && e.z0 < p.z + 130); if (!E.length) return;
    const e = pick(E), q = { e, s: Math.random() * e.L, side: Math.random() < 0.5 ? 1 : -1, dir: Math.random() < 0.5 ? 1 : -1, off: Math.random() * 0.8, sp: 1.1 + Math.random() * 0.5, run: 0 }; place(q); const d = hyp(q.gx - p.x, q.gz - p.z); if (d < 28 || d > 130 || w.solidAt(q.gx, q.gz)) return;
    making++; try { const c = await createCharacter(pick(LOOKS), { skin: pick(SKIN), hairColor: pick(HAIR), top: pick(TOP), bottom: pick(TOP), height: 158 + Math.random() * 28 }); if (!w.running()) return; c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); q.c = c; q.x = q.gx; q.z = q.gz; q.yaw = q.gy; c.play('walk', 0); w.scene.add(c.group); list.push(q); } catch {} finally { making--; }
  }
  const drop = (i) => { w.scene.remove(list[i].c.group); list[i].c.mixer.stopAllAction(); list.splice(i, 1); };
  return {
    list, clear() { while (list.length) drop(0); },
    tick(dt) {
      const p = w.focus(); if ((wait -= dt) < 0) { wait = 0.35; if (list.length + making < w.count()) add(p); while (list.length > w.count()) drop(0); } const cars = w.cars();
      for (let i = list.length - 1; i >= 0; i--) {
        const q = list[i], d = hyp(q.x - p.x, q.z - p.z); if (d > 170) { drop(i); continue; }
        let fear = null; for (const c of cars) { if (Math.abs(c.v) < 2.5) continue; const dx = q.x - c.x, dz = q.z - c.z, fx = Math.sin(c.yaw) * Math.sign(c.v), fz = Math.cos(c.yaw) * Math.sign(c.v), f = dx * fx + dz * fz, s = dx * fz - dz * fx; if (f > -2 && f < 5 + Math.abs(c.v) * 0.9 && Math.abs(s) < 2.4) { fear = { x: fz * (Math.sign(s) || 1), z: -fx * (Math.sign(s) || 1) }; break; } }
        const ox = q.x, oz = q.z; if (fear) { q.run = 1; q.fx = fear.x; q.fz = fear.z; } else q.run = Math.max(0, q.run - dt);
        if (q.run > 0) { q.x += q.fx * 5.5 * dt; q.z += q.fz * 5.5 * dt; if (w.solidAt(q.x, q.z)) { q.x = ox; q.z = oz; } q.yaw = Math.atan2(q.fx, q.fz); q.c.play('run', 0.15); }
        else {
          q.s += q.sp * dt * q.dir; if (q.s < 0 || q.s > q.e.L) { const n = q.dir > 0 ? q.e.b : q.e.a, nx = [...(w.nodes.get(n) || [])].filter((e) => e !== q.e && e.cls >= 2 && e.L > 8); if (nx.length && Math.random() < 0.75) { const e = pick(nx), a = e.a === n; if (q.dir > 0 !== a) q.side *= -1; q.e = e; q.dir = a ? 1 : -1; q.s = a ? 0 : e.L; } else { q.dir *= -1; q.s = Math.max(0, Math.min(q.e.L, q.s)); } }
          place(q); const dx = q.gx - q.x, dz = q.gz - q.z, l = hyp(dx, dz) || 1, v = Math.min(l, (l > 2 ? 2.2 : q.sp * 1.25) * dt), nx = q.x + (dx / l) * v, nz = q.z + (dz / l) * v; if (w.solidAt(nx, nz)) { q.off = Math.max(-1.2, q.off - dt * 1.5); q.dir *= Math.random() < 0.01 ? -1 : 1; } else { q.x = nx; q.z = nz; } if (l > 0.05) { const a = l > 0.6 ? Math.atan2(dx, dz) : q.gy; q.yaw += Math.atan2(Math.sin(a - q.yaw), Math.cos(a - q.yaw)) * Math.min(1, dt * 6); } q.c.play('walk', 0.25);
        }
        q.c.group.position.set(q.x - w.O.x, w.surface(q.x, q.z, p.y + 3) + 0.04, q.z - w.O.z); q.c.group.rotation.y = q.yaw; if (d < 110) q.c.mixer.update(dt);
      }
    },
  };
}
