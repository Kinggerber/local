// Балкон своей квартиры на «Большой карте»: стоит на настоящем доме, на своём этаже, внизу живёт тот же город — машины, люди, погода, огни.
// Ходить можно только по балкону; стол со стулом, цветы (их поливают), бельё, дверь обратно в комнату.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
const hyp = Math.hypot, FL = 3.1, W = 4.2, D = 1.45, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const SPOTS = { door: [0, 0.35], chair: [-1.05, 0.7], pots: [1.35, 0.75] };
/** высота пола балкона над землёй у дома */
export const levelOf = (fl) => (Math.max(2, fl) - 1) * FL;
// w: { scene, O, H, player, me, camState, night(), low }
export function createBalcony(w) {
  const { O, player } = w; let on = null, G = null, own = [], lit = null, bloom = null, hidden = false, sit = false; const L = { x: 0, z: 0.7 };
  const world = (x, z) => { const s = Math.sin(on.yaw), c = Math.cos(on.yaw); return [on.wx + x * c + z * s, on.wz - x * s + z * c]; };
  function build() {
    const keep = (o) => (own.push(o), o), std = (o) => keep(new THREE.MeshStandardMaterial({ roughness: 0.7, ...o })), box = (a, b, c, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(a, b, c); if (ry) g.rotateY(ry); return g.translate(x, y, z); }, cyl = (r0, r1, h, x, y, z) => new THREE.CylinderGeometry(r0, r1, h, 16).translate(x, y, z); G = new THREE.Group();
    const add = (m, list, o = {}) => { const g = keep(mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q)))); list.forEach((q) => q.dispose()); const e = new THREE.Mesh(g, m); e.castShadow = e.receiveShadow = !o.glass; if (o.glass) e.renderOrder = 4; G.add(e); return e; };
    add(std({ color: '#cfcac0', roughness: 0.92 }), [box(W, 0.18, D, 0, -0.09, D / 2), box(W, 0.18, D, 0, FL - 0.27, D / 2)]);
    add(std({ color: '#b98f63', roughness: 0.6 }), Array.from({ length: 10 }, (_, i) => box(W - 0.12, 0.02, D / 10 - 0.012, 0, 0.012, (i + 0.5) * (D / 10)))); // доски пола
    const dark = std({ color: '#2c3036', roughness: 0.4, metalness: 0.7 }), posts = []; for (let i = 0; i <= 4; i++) posts.push(box(0.045, 1.08, 0.045, -W / 2 + 0.05 + (i * (W - 0.1)) / 4, 0.54, D - 0.05)); posts.push(box(W, 0.05, 0.07, 0, 1.1, D - 0.05), box(W, 0.04, 0.04, 0, 0.1, D - 0.05)); for (const s of [-1, 1]) posts.push(box(0.07, 0.05, D, s * (W / 2 - 0.05), 1.1, D / 2), box(0.04, 0.04, D, s * (W / 2 - 0.05), 0.1, D / 2));
    posts.push(box(0.02, 0.02, D - 0.2, -1.9, 2.3, D / 2), box(0.02, 0.02, D - 0.2, -1.6, 2.3, D / 2)); // верёвки для белья
    for (const [x, h, y] of [[-0.52, 2.2, 1.1], [0.52, 2.2, 1.1], [0.66, 1.3, 1.55], [2, 1.3, 1.55]]) posts.push(box(0.07, h, 0.1, x, y, 0.04)); posts.push(box(1.11, 0.07, 0.1, 0, 2.22, 0.04), box(1.4, 0.07, 0.1, 1.33, 2.22, 0.04), box(1.4, 0.07, 0.1, 1.33, 0.9, 0.04), box(0.03, 0.22, 0.06, 0.38, 1.05, 0.1)); add(dark, posts);
    add(std({ color: '#cfe3e6', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.24, depthWrite: false }), [box(W - 0.14, 0.92, 0.012, 0, 0.6, D - 0.05), ...[-1, 1].map((s) => box(0.012, 0.92, D - 0.1, s * (W / 2 - 0.05), 0.6, D / 2))], { glass: true });
    lit = std({ color: '#39434a', roughness: 0.12, metalness: 0.4, emissive: '#ffcf8a', emissiveIntensity: 0 }); add(lit, [box(1, 2.15, 0.03, 0, 1.12, 0.03), box(1.3, 1.26, 0.03, 1.33, 1.56, 0.03), cyl(0.09, 0.09, 0.05, 0, FL - 0.4, D / 2)]);
    const wood = std({ color: '#7d5a3a' }), T = [cyl(0.3, 0.3, 0.03, -1.65, 0.62, 0.95), cyl(0.025, 0.025, 0.6, -1.65, 0.31, 0.95), cyl(0.18, 0.18, 0.02, -1.65, 0.03, 0.95)]; T.push(box(0.44, 0.04, 0.42, -1.05, 0.44, 0.95), box(0.04, 0.46, 0.4, -0.85, 0.7, 0.95)); for (const a of [-0.18, 0.18]) for (const b of [-0.16, 0.16]) T.push(box(0.035, 0.44, 0.035, -1.05 + a, 0.22, 0.95 + b)); add(wood, T);
    add(std({ color: '#f2efe6', roughness: 0.2 }), [cyl(0.05, 0.075, 0.12, -1.7, 0.7, 0.9), cyl(0.045, 0.028, 0.05, -1.52, 0.66, 1.05), box(0.02, 0.7, 0.42, -1.9, 1.93, 0.6), box(0.02, 0.5, 0.36, -1.6, 2.04, 0.95)]); add(std({ color: '#3f6f9f', roughness: 0.95 }), [box(0.02, 0.62, 0.36, -1.9, 1.98, 1.08), box(0.02, 0.86, 0.3, -1.6, 1.86, 0.5)]);
    const P = [[0.95, 1.24], [1.3, 1.26], [1.68, 1.22], [1.86, 0.7]]; add(std({ color: '#b5643c', roughness: 0.85 }), P.map(([x, z]) => cyl(0.13, 0.09, 0.22, x, 0.13, z))); const leaf = [], fl = []; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (const [x, z] of P) for (let i = 0; i < 16; i++) { const a = rnd() * 6.283, k = 0.05 + rnd() * 0.13, h = 0.3 + rnd() * 0.3; leaf.push(new THREE.PlaneGeometry(0.07, 0.24).rotateX(-0.5).rotateY(a).translate(x + Math.sin(a) * k, h, z + Math.cos(a) * k)); if (i < 6) fl.push(new THREE.IcosahedronGeometry(0.035 + rnd() * 0.02, 0).translate(x + Math.sin(a) * k * 1.15, h + 0.13, z + Math.cos(a) * k * 1.15)); }
    add(std({ color: '#3f7f3b', side: THREE.DoubleSide }), leaf); bloom = add(std({ color: '#d83f5f' }), fl);
  }
  const free = () => { if (!G) return; w.scene.remove(G); own.forEach((o) => o.dispose()); own = []; G = null; };
  const api = {
    get on() { return on; }, get inside() { return !!on; }, get sitting() { return sit; }, L,
    /** q: дверь дома (в 1,4 м от стены), yaw — от стены, fl — этаж */
    go(q, fresh) { free(); const s = Math.sin(q.yaw), c = Math.cos(q.yaw); on = { q, yaw: q.yaw, wx: q.x - s * 1.38, wz: q.z - c * 1.38, y: w.H.at(q.x, q.z) + levelOf(q.fl) }; build(); bloom.visible = !!fresh; w.scene.add(G); L.x = 0; L.z = 0.62; sit = false; player.yaw = q.yaw; api.step(0, 0, 0, 0); Object.assign(w.camState, { yaw: q.yaw + Math.PI, pitch: 0.12, fix: null }); return true; },
    off() { if (!on) return false; const q = on.q; free(); on = null; sit = false; w.me.group.visible = true; hidden = false; Object.assign(player, { x: q.x, z: q.z, y: w.H.at(q.x, q.z), vy: 0, anim: 'idle' }); return true; },
    water() { if (bloom) bloom.visible = true; }, sit(v) { sit = v; if (v) { L.x = -1.05; L.z = 0.95; player.yaw = on.yaw - 1.2; } else L.z = 0.62; },
    /** ближайшее дело: дверь, стул, цветы */
    get spot() { if (!on) return ''; let b = '', d = 0.62; for (const [k, [x, z]] of Object.entries(SPOTS)) { const l = hyp(L.x - x, L.z - z); if (l < d) { d = l; b = k; } } return b; },
    step(dt, fwd, side, camYaw) {
      if (!on) return; const m = Math.min(1, hyp(fwd, side)); if (sit && m > 0.1) api.sit(false); if (m > 0.05 && !sit) { const a = camYaw + Math.PI, dx = Math.sin(a) * fwd - Math.cos(a) * side, dz = Math.cos(a) * fwd + Math.sin(a) * side, s = Math.sin(on.yaw), c = Math.cos(on.yaw), v = 1.3 * dt; L.x = clamp(L.x + (dx * c - dz * s) * v, -1.12, 1.6); L.z = clamp(L.z + (dx * s + dz * c) * v, 0.34, L.x < -0.6 ? 0.72 : 1.08); player.yaw = Math.atan2(dx, dz); }
      const [x, z] = world(L.x, L.z); Object.assign(player, { x, z, y: on.y, vy: 0, ground: true, anim: sit ? 'sit' : m > 0.05 ? 'walk' : 'idle' }); lit.emissiveIntensity = w.night() ? 0.85 : 0;
      const me = w.me; me.legs?.(m > 0.05 ? 0.1 : 1); me.play(player.anim, 0.2); me.look?.(null); me.group.rotation.y += turn(player.yaw, me.group.rotation.y) * Math.min(1, dt * 10); me.mixer.update(dt);
    },
    camera(cam, C) { // из-за спины; к стене не прижимается — тогда глазами
      if (!on) return false; const [bx, bz] = world(0, 0); G.position.set(bx - O.x, on.y, bz - O.z); G.rotation.y = on.yaw; const p = clamp(C.pitch, -0.9, 1.2), u = [Math.sin(C.yaw) * Math.cos(p), Math.sin(p), Math.cos(C.yaw) * Math.cos(p)], h = sit ? 1.15 : 1.56, out = u[0] * Math.sin(on.yaw) + u[2] * Math.cos(on.yaw); let d = Math.min(5.2, C.dist || 4); if (out < 0) d = Math.min(d, (L.z - 0.16) / -out); const top = (FL - 0.42 - h) / Math.max(1e-3, u[1]); if (u[1] > 0 && L.z + out * top < D + 0.1) d = Math.min(d, top); const low = (h - 0.15) / Math.max(1e-3, -u[1]); if (u[1] < 0 && L.z + out * low < D + 0.1) d = Math.min(d, low); hidden = d < 0.95; if (hidden) d = 0; w.me.group.visible = !hidden;
      const T = [player.x - O.x, on.y + h, player.z - O.z]; cam.position.set(T[0] + u[0] * d, T[1] + u[1] * d, T[2] + u[2] * d); cam.lookAt(T[0] - u[0], T[1] - u[1], T[2] - u[2]); return true;
    }, dispose() { free(); on = null; },
  }; return api;
}
