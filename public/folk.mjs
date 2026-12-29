// Живые люди: тела и движения из public/folk (Microsoft Rocketbox, MIT; собирает tools/build-people.mjs). Один человек — один вызов отрисовки.
import * as THREE from './vendor/three/three.module.min.js';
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
// { group, play(имя, переход), update(dt), anim, speed(имя) } — движения: walk, walk2, walk3, stroll, slow, fast, run, idle, idle2, look, wait, phone, text, talk, talk2, talk3, sit, sit2, wave
export async function makePerson(id, { height = 0 } = {}) {
  const b = await body(id), bones = b.loc.map((p, i) => { const o = new THREE.Bone(); o.position.copy(p); return o; }); b.par.forEach((p, i) => p >= 0 && bones[p].add(bones[i]));
  const mesh = new THREE.SkinnedMesh(b.geos[0], b.mat); mesh.add(bones[0]); mesh.bind(new THREE.Skeleton(bones, b.inv), new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4); mesh.computeBoundingSphere = () => {}; mesh.name = 'folk';
  const group = new THREE.Group(); group.add(mesh); const k0 = height ? height / b.m.h : 1; group.scale.setScalar(k0); const set = moves[b.m.sex], hip = b.hip / HIP[b.m.sex];
  let cur = null, old = null, t = 0, t0 = 0, mix = 1, len = 0.25, lod = 0; const P = new Float32Array(3);
  const sample = (c, time, w) => { // между кадрами — плавно
    const x = ((time % c.d) / c.d) * c.f, f = Math.floor(x) % c.f, loop = c.v > 0, g = loop ? (f + 1) % c.f : Math.min(c.f - 1, f + 1), u = x - Math.floor(x), q = c.q;
    for (let i = 0; i < NB; i++) { const a = (f * NB + i) * 4, e = (g * NB + i) * 4; q1.set(q[a], q[a + 1], q[a + 2], q[a + 3]); q2.set(q[e], q[e + 1], q[e + 2], q[e + 3]); if (q1.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q1.set(q1.x + (q2.x - q1.x) * u, q1.y + (q2.y - q1.y) * u, q1.z + (q2.z - q1.z) * u, q1.w + (q2.w - q1.w) * u).normalize(); if (w >= 1) bones[i].quaternion.copy(q1); else bones[i].quaternion.slerp(q1, w); }
    for (let j = 0; j < 3; j++) { const v = (c.p[f * 3 + j] + (c.p[g * 3 + j] - c.p[f * 3 + j]) * u) * hip; P[j] = w >= 1 ? v : P[j] + (v - P[j]) * w; }
  };
  const api = {
    group, mesh, id, sex: b.m.sex, get anim() { return cur?.n || 'idle'; }, rate: 1, speed: (n) => (set[n]?.v || 0) * hip * k0,
    play(n, fade = 0.25, from = null) { const c = set[n] || set.idle; if (c === cur) return; old = fade > 0 ? cur : null; t0 = t; cur = c; t = from ?? (c.v ? 0 : Math.random() * c.d * 0.6); mix = old ? 0 : 1; len = fade || 1; },
    update(dt) { if (!cur) return; t += dt * api.rate; if (old && (mix += dt / len) < 1) { t0 += dt; sample(old, t0, 1); sample(cur, t, mix * mix * (3 - 2 * mix)); } else { old = null; sample(cur, t, 1); } bones[0].position.set(P[0], P[1], P[2]); },
    lod(d) { const n = d < 14 ? 0 : d < 55 ? 1 : 2; if (n !== lod) { lod = n; mesh.geometry = b.geos[n]; } },
    top: b.m.h, skull: b.skull, attach(o, i, x, y, z, tilt = 0) { const h = new THREE.Group(); h.matrixAutoUpdate = false; h.matrix.copy(b.inv[i]); if (tilt || y) { o.position.set(x, y, z); o.rotation.x = tilt; h.add(o); bones[i].add(h); } else bones[i].add(o); }, // в координатах стоящего человека, или прямо в кости
    dispose() { mesh.skeleton.dispose(); }, bones,
  };
  api.mixer = { update: api.update, stopAllAction() {} }; api.play('idle', 0); api.update(0); return api;
}
export function disposeFolk() { for (const p of bodies.values()) p.then((b) => { b.geos.forEach((g) => g.dispose()); b.mat.map.dispose(); b.mat.dispose(); }).catch(() => {}); bodies.clear(); }
