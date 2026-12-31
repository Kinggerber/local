// Живые люди: тела и движения из public/folk (Microsoft Rocketbox, MIT; собирает tools/build-people.mjs). Один человек — один вызов отрисовки.
import * as THREE from './vendor/three/three.module.min.js';
import { dress, strip, seen, disposeWear } from './wear.mjs';
const NB = 22; let index = null, moves = null; const bodies = new Map();
const HIP = { f: 0.92, m: 0.898 }; // высота таза в записи движений — по росту человека пересчитывается
export function loadFolk(base = '/folk/') {
  return (index ||= (async () => {
    const [J, B] = await Promise.all([fetch(base + 'folk.json').then((r) => { if (!r.ok) throw new Error('нет жителей'); return r.json(); }), fetch(base + 'moves.bin').then((r) => r.arrayBuffer())]);
    moves = { f: {}, m: {} }; for (const c of J.moves) moves[c.s][c.n] = { ...c, q: new Int16Array(B, c.o, c.f * NB * 4), p: new Float32Array(B.slice(c.o + c.f * NB * 8, c.o + c.f * NB * 8 + c.f * 12)) };
    J.base = base; return J;
  })().catch((e) => { index = null; throw e; }));
}
export const folkIds = async (sex) => (await loadFolk()).people.filter((p) => !sex || p.sex === sex).map((p) => p.id);
async function body(id) {
  if (!bodies.has(id)) bodies.set(id, (async () => {
    const J = await loadFolk(), m = J.people.find((p) => p.id === id); if (!m) throw new Error('нет жителя ' + id);
    const [B, tex] = await Promise.all([fetch(J.base + id + '.bin').then((r) => { if (!r.ok) throw new Error(id); return r.arrayBuffer(); }), new THREE.TextureLoader().loadAsync(J.base + id + '.webp')]);
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; let o = 0; const take = (T, n) => { const a = new T(B, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; };
    const bind = take(Float32Array, NB * 7), p16 = take(Int16Array, m.v * 3), n8 = take(Int8Array, m.v * 4), uv = take(Uint16Array, m.v * 2), si = take(Uint8Array, m.v * 4), sw = take(Uint8Array, m.v * 4), ix = m.i.map((n) => take(Uint16Array, n));
    const pos = new Float32Array(m.v * 3); for (let i = 0; i < pos.length; i++) pos[i] = p16[i] / 10000;
    const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(n8, 4, true), uv: new THREE.BufferAttribute(uv, 2, true), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true) };
    const geos = ix.map((i) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(i, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3); return g; });
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, roughness: 0.78, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide });
    const inv = [], loc = []; for (let i = 0; i < NB; i++) { const w = new THREE.Matrix4().compose(new THREE.Vector3(...bind.slice(i * 7, i * 7 + 3)), new THREE.Quaternion(...bind.slice(i * 7 + 3, i * 7 + 7)), new THREE.Vector3(1, 1, 1)); inv.push(w.clone().invert()); loc.push(new THREE.Vector3().setFromMatrixPosition(i ? inv[J.par[i]].clone().multiply(w) : w)); }
    const sk = [9, -9, 9, -9]; for (let i = 0; i < m.v; i++) if (si[i * 4] === 5 && pos[i * 3 + 1] > m.h - 0.075 && pos[i * 3 + 1] < m.h - 0.045) { const x = pos[i * 3], z = pos[i * 3 + 2]; sk[0] = Math.min(sk[0], x); sk[1] = Math.max(sk[1], x); sk[2] = Math.min(sk[2], z); sk[3] = Math.max(sk[3], z); } // темя: куда садится шапка
    return { skull: { x: (sk[0] + sk[1]) / 2, z: (sk[2] + sk[3]) / 2, rx: (sk[1] - sk[0]) / 2, rz: (sk[3] - sk[2]) / 2 }, m, geos, mat, inv, loc, par: J.par, hip: loc[0].y, head: new THREE.Vector3().setFromMatrixPosition(inv[5].clone().invert()).toArray() };
  })().catch((e) => { bodies.delete(id); throw e; }));
  return bodies.get(id);
}
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), vE = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// удар: секунды, какая рука или нога, когда попадает (доля), куда — метры для роста 1,75: вбок к своей стороне, вверх, вперёд; поворот корпуса
export const STRIKES = { jab: { d: 0.36, limb: 'L', hit: 0.42, to: [-0.02, 1.47, 0.66], twist: -0.35 }, cross: { d: 0.46, limb: 'R', hit: 0.45, to: [0.02, 1.45, 0.7], twist: 0.62 }, hook: { d: 0.55, limb: 'L', hit: 0.48, to: [-0.2, 1.48, 0.46], twist: -0.85, arc: 0.42 }, body: { d: 0.48, limb: 'R', hit: 0.45, to: [0.04, 1.08, 0.6], twist: 0.6, dip: 0.13 }, kick: { d: 0.72, limb: 'RL', hit: 0.46, to: [0.05, 0.92, 0.86], twist: 0.3, lean: 0.28 } };
// { group, play(имя, переход), update(dt), anim, speed(имя) } — движения: walk, walk2, walk3, stroll, slow, fast, run, idle, idle2, look, wait, phone, text, talk, talk2, talk3, sit, sit2, wave
export async function makePerson(id, { height = 0 } = {}) {
  const b = await body(id), bones = b.loc.map((p, i) => { const o = new THREE.Bone(); o.position.copy(p); return o; }); b.par.forEach((p, i) => p >= 0 && bones[p].add(bones[i]));
  const mesh = new THREE.SkinnedMesh(b.geos[0], b.mat); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones, b.inv), new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4); mesh.computeBoundingSphere = () => {}; mesh.name = 'folk';
  const group = new THREE.Group(), inner = new THREE.Group(); inner.add(mesh); group.add(inner); const k0 = height ? height / b.m.h : 1; group.scale.setScalar(k0); const set = moves[b.m.sex], hip = b.hip / HIP[b.m.sex];
  let cur = null, old = null, t = 0, t0 = 0, mix = 1, len = 0.25, lod = 0; const P = new Float32Array(3);
  const sample = (c, time, w) => { // между кадрами — плавно
    const x = ((time % c.d) / c.d) * c.f, f = Math.floor(x) % c.f, loop = c.v > 0, g = loop ? (f + 1) % c.f : Math.min(c.f - 1, f + 1), u = x - Math.floor(x), q = c.q;
    for (let i = 0; i < NB; i++) { const a = (f * NB + i) * 4, e = (g * NB + i) * 4; q1.set(q[a], q[a + 1], q[a + 2], q[a + 3]); q2.set(q[e], q[e + 1], q[e + 2], q[e + 3]); if (q1.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q1.set(q1.x + (q2.x - q1.x) * u, q1.y + (q2.y - q1.y) * u, q1.z + (q2.z - q1.z) * u, q1.w + (q2.w - q1.w) * u).normalize(); if (w >= 1) bones[i].quaternion.copy(q1); else bones[i].quaternion.slerp(q1, w); }
    for (let j = 0; j < 3; j++) { const v = (c.p[f * 3 + j] + (c.p[g * 3 + j] - c.p[f * 3 + j]) * u) * hip; P[j] = w >= 1 ? v : P[j] + (v - P[j]) * w; }
  };
  // ---- поверх записанных движений: дыхание, взгляд, бой ----
  const own = Math.random() * 9, sway = 0.8 + Math.random() * 0.5, arms = (Math.random() - 0.5) * 0.09, look = { on: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }; let life = own, near = true;
  const F = { w: 0, want: 0, block: 0, wantBlock: 0, kind: '', t: 0, hurt: 0, side: 1, fall: 0, down: false, legs: 1, aim: null }; const S = b.m.h / 1.75;
  const wq = (i, o) => bones[i].getWorldQuaternion(o), wp = (i, o) => o.setFromMatrixPosition(bones[i].matrixWorld);
  function turnW(i, q, w = 1) { if (w < 1) q.slerpQuaternions(qC.identity(), q.clone(), w); wq(i, qA).premultiply(q); bones[i].parent.getWorldQuaternion(qB); bones[i].quaternion.copy(qB.invert().multiply(qA)); bones[i].updateMatrixWorld(true); }
  const spin = (i, ax, a) => { if (Math.abs(a) < 1e-4) return; group.getWorldQuaternion(qC); vE.copy(ax).applyQuaternion(qC); turnW(i, new THREE.Quaternion().setFromAxisAngle(vE, a)); };
  const point = (i, j, dir, w) => { wp(i, vA); wp(j, vB).sub(vA).normalize(); turnW(i, new THREE.Quaternion().setFromUnitVectors(vB, dir), w); };
  function reach(i, j, k, T, pole, w) { // две кости тянутся к точке: плечо–локоть–кисть, бедро–колено–стопа
    if (w <= 0.001) return; const s = wp(i, new THREE.Vector3()), e = wp(j, new THREE.Vector3()), h = wp(k, new THREE.Vector3()), a = s.distanceTo(e), c = e.distanceTo(h), to = vC.copy(T).sub(s); let d = to.length(); d = Math.max(Math.abs(a - c) + 0.02, Math.min(a + c - 0.004, d)); to.normalize(); const x = (a * a - c * c + d * d) / (2 * d), r = Math.sqrt(Math.max(0, a * a - x * x)), n = vD.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
    const el = new THREE.Vector3().copy(s).addScaledVector(to, x).addScaledVector(n, r), hd = new THREE.Vector3().copy(s).addScaledVector(to, d); point(i, j, el.clone().sub(s).normalize(), w); wp(j, e); point(j, k, hd.sub(e).normalize(), w);
  }
  const W = (x, y, z) => group.localToWorld(new THREE.Vector3(x * S, y * S, z * S)), D = (x, y, z) => { group.getWorldQuaternion(qC); return new THREE.Vector3(x, y, z).applyQuaternion(qC); };
  function layer(dt) {
    life += dt; const st = cur && !cur.v; F.w += Math.max(-dt * 5, Math.min(dt * 6, F.want - F.w)); F.block += Math.max(-dt * 8, Math.min(dt * 9, F.wantBlock - F.block)); F.hurt = Math.max(0, F.hurt - dt * 2.6);
    const lk = look.on && !F.down ? 1 : 0, busy = F.w > 0 || F.hurt > 0 || F.fall > 0 || F.down; if (!near && !busy) return; group.updateMatrixWorld(true);
    // грудь дышит, вес переходит с ноги на ногу, у каждого своя осанка
    const br = Math.sin(life * 1.5 * sway) * 0.012; spin(2, X, br); spin(3, X, -br * 0.4 + 0.004); if (st) { spin(1, Y, Math.sin(life * 0.43 * sway) * 0.035); spin(4, Y, Math.sin(life * 0.31 + own) * 0.06); } spin(7, new THREE.Vector3(0, 0, 1), arms); spin(11, new THREE.Vector3(0, 0, 1), -arms);
    let ty = 0, tp = 0; if (lk) { const v = group.worldToLocal(vA.set(look.x, look.y, look.z)), a = Math.atan2(v.x, v.z), h = Math.hypot(v.x, v.z); if (Math.abs(a) < 1.9) { ty = Math.max(-1.15, Math.min(1.15, a)); tp = Math.max(-0.35, Math.min(0.4, Math.atan2(b.m.h * 0.93 - v.y, h))); } } const k = Math.min(1, dt * 4.5); look.yaw += (ty - look.yaw) * k; look.pitch += (tp - look.pitch) * k;
    if (Math.abs(look.yaw) + Math.abs(look.pitch) > 0.004) { spin(3, Y, look.yaw * 0.2); spin(4, Y, look.yaw * 0.32); spin(5, Y, look.yaw * 0.42); spin(5, X, look.pitch * 0.8); }
    if (!busy) return; const fk = ease(F.fall), g = F.w * (1 - fk), K = F.kind && STRIKES[F.kind]; let u = 0, out = 0;
    if (K) { F.t += dt; u = F.t / K.d; if (u >= 1) F.kind = ''; else out = u < K.hit ? ease(u / K.hit) ** 1.4 : 1 - ease((u - K.hit) / (1 - K.hit)); }
    if (g > 0) { // стойка: боком, колени мягкие, кулаки у подбородка
      const dip = 0.055 + (K?.dip || 0) * out + F.block * 0.03 + Math.abs(Math.sin(life * 3.4)) * 0.012; bones[0].position.y -= dip * g * S; bones[0].updateMatrixWorld(true); spin(1, Y, (-0.28 + (K ? K.twist * out : 0)) * g); spin(2, X, (0.13 + F.block * 0.12 - (K?.lean || 0) * out) * g); spin(5, Y, 0.24 * g);
      if (F.legs > 0.02) { const L = g * F.legs; reach(14, 15, 16, W(0.12, 0.085, 0.2), D(0.25, 0, 1), L); if (!(K?.limb === 'RL')) reach(18, 19, 20, W(-0.17, 0.095, -0.24), D(-0.35, 0, 1), L); }
      const bob = Math.sin(life * 3.4) * 0.012, hy = 1.4 + F.block * 0.1 + bob, hand = (sd, z, x) => W(sd * (x - F.block * 0.035), hy, z + F.block * 0.02); let l = hand(1, 0.36, 0.13), r = hand(-1, 0.27, 0.12);
      if (K && K.limb !== 'RL') { const sd = K.limb === 'L' ? 1 : -1, T = F.aim && out > 0 ? vA.set(F.aim.x, F.aim.y, F.aim.z).clone() : W(sd * K.to[0], K.to[1], K.to[2]); const h = sd > 0 ? l : r; h.lerp(T, out); if (K.arc) h.add(D(sd * K.arc * Math.sin(Math.min(1, u / K.hit) * Math.PI) * (u < K.hit ? 1 : 0), 0, 0)); }
      reach(7, 8, 9, l, D(0.55, -1, -0.15), g); reach(11, 12, 13, r, D(-0.55, -1, -0.15), g);
      if (K?.limb === 'RL') { const T = W(-0.14, 0.095, -0.2).lerp(W(-0.05, K.to[1], K.to[2]), out); T.y += Math.sin(Math.min(1, u * 1.6) * Math.PI) * 0.1; reach(18, 19, 20, T, D(-0.3, 0.6, 1), g); }
    }
    if (F.hurt > 0 && !fk) { const h = Math.sin(F.hurt * Math.PI) * 0.9; spin(1, X, -0.22 * h); spin(3, Y, F.side * 0.3 * h); spin(5, Y, F.side * 0.55 * h); spin(5, X, -0.35 * h); }
    if (F.fall > 0 || F.down) { F.fall = Math.max(0, Math.min(1, F.fall + (F.down ? dt / 0.75 : -dt / 1.5))); const f = ease(F.fall), m = Math.sin(F.fall * Math.PI); inner.rotation.x = -1.5 * f; inner.position.set(0, 0.11 * f - 0.3 * m, 0.55 * f); group.updateMatrixWorld(true); const q = f * 0.35 + m * 0.75; spin(14, X, -q); spin(15, X, q * 1.7); spin(18, X, -q * 0.7); spin(19, X, q * 1.2); const o = Math.max(f, m); reach(7, 8, 9, inner.localToWorld(new THREE.Vector3(0.62 * S, 1.12 * S, 0.02)), D(0, 1, 0), o * 0.9); reach(11, 12, 13, inner.localToWorld(new THREE.Vector3(-0.42 * S, 0.95 * S, 0.12)), D(0, 1, 0), o * 0.9); spin(5, Y, F.side * 0.5 * f); } else if (inner.rotation.x) { inner.rotation.x = 0; inner.position.set(0, 0, 0); }
  }
  const api = {
    look(x, y, z) { if (x == null) look.on = false; else { look.on = true; look.x = x; look.y = y; look.z = z; } }, get looking() { return look.on; },
    // бой: guard(вкл), strike(вид, точка), block(вкл), hurt(сторона), knock(упал?) ; fighting — удар идёт
    guard(v) { F.want = v ? 1 : 0; if (!v) F.wantBlock = 0; }, block(v) { F.wantBlock = v ? 1 : 0; }, strike(kind, aim = null) { if (F.kind || F.down || F.fall > 0.05 || !STRIKES[kind]) return false; F.kind = kind; F.t = 0; F.aim = aim; F.want = 1; F.w = Math.max(F.w, 0.6); return true; }, hurt(side = 1) { F.hurt = 1; F.side = side; F.kind = ''; }, knock(v) { F.down = !!v; if (v) { F.side = Math.random() < 0.5 ? -1 : 1; F.fall = Math.max(F.fall, 0.01); F.kind = ''; } }, legs(v) { F.legs += (v - F.legs) * 0.2; }, get striking() { return F.kind; }, get lying() { return F.fall; }, get stance() { return F.w; },
    group, mesh, id, sex: b.m.sex, get anim() { return cur?.n || 'idle'; }, rate: 1, speed: (n) => (set[n]?.v || 0) * hip * k0,
    play(n, fade = 0.25, from = null) { const c = set[n] || set.idle; if (c === cur) return; old = fade > 0 ? cur : null; t0 = t; cur = c; t = from ?? (c.v ? 0 : Math.random() * c.d * 0.6); mix = old ? 0 : 1; len = fade || 1; },
    update(dt) { if (!cur) return; t += dt * api.rate; if (old && (mix += dt / len) < 1) { t0 += dt; sample(old, t0, 1); sample(cur, t, mix * mix * (3 - 2 * mix)); } else { old = null; sample(cur, t, 1); } bones[0].position.set(P[0], P[1], P[2]); layer(dt); },
    lod(d) { near = d < 26; seen(api, d); const n = d < 22 ? 0 : d < 85 ? 1 : 2; if (n !== lod) { lod = n; mesh.geometry = b.geos[n]; } },
    top: b.m.h, skull: b.skull, attach(o, i, x, y, z, tilt = 0) { const h = new THREE.Group(); h.matrixAutoUpdate = false; h.matrix.copy(b.inv[i]); if (tilt || y) { o.position.set(x, y, z); o.rotation.x = tilt; h.add(o); bones[i].add(h); return h; } bones[i].add(o); return o; }, // в координатах стоящего человека, или прямо в кости
    dispose() { strip(api); mesh.skeleton.dispose(); }, bones, body: b, dress: (w) => dress(api, w),
  };
  api.mixer = { update: api.update, stopAllAction() {} }; api.play('idle', 0); api.update(0); return api;
}
export function disposeFolk() { Promise.allSettled([...bodies.values()]).then((L) => disposeWear(L.filter((q) => q.value).map((q) => q.value))); for (const p of bodies.values()) p.then((b) => { b.geos.forEach((g) => g.dispose()); b.mat.map.dispose(); b.mat.dispose(); }).catch(() => {}); bodies.clear(); }
