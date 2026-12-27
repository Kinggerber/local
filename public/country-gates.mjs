// Ворота единого мира: из «Страны» — на свой участок, в живой квартал, на биржу Rocket и в гараж «Формулы UZ».
// Ворота стоят на улицах городов: в домашнем городе — все, в остальных — базар, у городов с трассой — гараж.
// Сами переходы делает страница (opts.onGate): страна только показывает ворота и говорит, у каких вы стоите.
import * as THREE from './vendor/three/three.module.min.js';
import { tagSprite } from './world.mjs';

export const GATE_KINDS = {
  plot: { icon: '🏡', title: 'Мой участок', color: '#22c55e', note: 'свой участок: стройка, питомец, гости' },
  city: { icon: '🏙', title: 'Живой квартал', color: '#3b82f6', note: 'жители по распорядку, свой дом и машина' },
  bazaar: { icon: '🚀', title: 'Биржа Rocket', color: '#f59e0b', note: 'витрина и терминал, аукционы' },
  formula: { icon: '🏁', title: 'Гараж «Формулы UZ»', color: '#ef4444', note: 'болид, чемпионат, 47 трасс' },
  friend: { icon: '🏡', title: 'В гости', color: '#a855f7', note: 'участок друга или близкого' },
};
export const FRIEND_GATES_MAX = 8;

// «улица друзей» в домашнем городе: арка на каждого, к кому можно в гости (сервер уже проверил доступ).
// Ставим по кругу за окраиной, начиная от ворот своего участка, в 11 м друг от друга и от других ворот.
export function planFriendGates(friends, city, taken, inside = () => true) {
  const out = [], R = city.r + 18, step = 11 / R, plot = taken.find((q) => q.kind === 'plot');
  const a0 = plot ? Math.atan2(plot.z - city.z, plot.x - city.x) : 0;
  const free = (x, z) => [...taken, ...out].every((q) => Math.hypot(q.x - x, q.z - z) > 10);
  let k = 0;
  for (const f of friends.slice(0, FRIEND_GATES_MAX)) {
    for (; k < 160; k++) { /* 0, +1, −1, +2, −2… шагов от участка — друзья рядом с вашими воротами */
      const ang = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step, x = city.x + Math.cos(ang) * R, z = city.z + Math.sin(ang) * R;
      if (!inside(x, z) || !free(x, z)) continue;
      out.push({ id: 'friend:' + f.handle, kind: 'friend', handle: f.handle, online: !!f.home, guests: f.guests || 0, city: city.name, x, z, yaw: -ang + Math.PI / 2, ...GATE_KINDS.friend });
      k++; break;
    }
  }
  return out;
}

// spotsOf(c) — свободные точки на улицах города (как для появления), [x, z, yaw]
export function planGates(cities, home, spotsOf, hasTrack, inside = () => true) {
  const out = [];
  for (const c of cities) {
    const kinds = c.name === home ? ['plot', 'city', 'bazaar', 'formula'] : ['bazaar', ...(hasTrack(c) ? ['formula'] : [])];
    const spots = spotsOf(c).slice(1); /* первая точка — место появления */
    for (let a = 0; a < 12; a++) { /* улиц мало (центр занят историческим кварталом) — на окраине, за последними домами */
      const ang = (a / 12) * Math.PI * 2, x = c.x + Math.cos(ang) * (c.r + 8), z = c.z + Math.sin(ang) * (c.r + 8);
      if (inside(x, z)) spots.push([x, z, -ang + Math.PI / 2]);
    }
    const free = (s) => out.every((q) => Math.hypot(q.x - s[0], q.z - s[1]) > 15); /* соседние города делят улицы — ворота не друг на друге */
    kinds.forEach((k, i) => { const s = [spots[i * 2 + 1], ...spots].find((p) => p && free(p)); if (s) out.push({ id: `${k}:${c.name}`, kind: k, city: c.name, x: s[0], z: s[1], yaw: s[2] || 0, ...GATE_KINDS[k] }); });
  }
  return out;
}

export function buildGates(scene, G, gates, t = (x) => x) {
  const objs = [];
  const pillar = new THREE.CylinderGeometry(0.32, 0.38, 4.2, 10).translate(0, 2.1, 0);
  const beam = new THREE.TorusGeometry(1.9, 0.26, 8, 24, Math.PI);
  const ring = new THREE.RingGeometry(2.2, 2.6, 40).rotateX(-Math.PI / 2);
  const stone = new THREE.MeshStandardMaterial({ color: '#e7dcc8', roughness: 0.8 });
  for (const q of gates) {
    const g = new THREE.Group(), y = G.H(q.x, q.z);
    g.position.set(q.x, y, q.z); g.rotation.y = q.yaw; g.visible = false;
    const tile = new THREE.MeshStandardMaterial({ color: q.color, emissive: q.color, emissiveIntensity: 0.35, roughness: 0.4 });
    for (const sx of [-1.9, 1.9]) { const p = new THREE.Mesh(pillar, stone); p.position.x = sx; p.castShadow = true; g.add(p); }
    const b = new THREE.Mesh(beam, tile); b.position.y = 4.2; b.castShadow = true; g.add(b);
    const r = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: q.color, transparent: true, opacity: 0.55, depthWrite: false })); r.position.y = 0.06; g.add(r);
    const tag = tagSprite(q.handle ? `${q.online ? '🟢' : q.icon} ${q.handle}` : `${q.icon} ${t(q.title)}`); /* ник не переводим */ tag.scale.multiplyScalar(2.6); tag.position.y = 6.9; g.add(tag);
    g.name = 'gate:' + q.id; scene.add(g); objs.push({ q, g, r });
  }
  let time = 0;
  return {
    tick(dt, p, far) {
      time += dt;
      for (const o of objs) {
        const d = Math.hypot(o.q.x - p.x, o.q.z - p.z);
        o.g.visible = d < Math.min(far, 900);
        if (o.g.visible) o.r.material.opacity = 0.35 + 0.25 * Math.sin(time * 3);
      }
    },
    near(p, R = 5) { let best = null, bd = R; for (const o of objs) { const d = Math.hypot(o.q.x - p.x, o.q.z - p.z); if (d < bd) { bd = d; best = o.q; } } return best; },
    dispose() { for (const o of objs) scene.remove(o.g); pillar.dispose(); beam.dispose(); ring.dispose(); stone.dispose(); },
  };
}
