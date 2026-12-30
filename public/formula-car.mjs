// Болид «Формулы X» для миров Local: та же машина, что в игре public/formula (её выгружает tools/build-formula-car.js), с раскрасками её команд. Перед — +z, метры.
import * as THREE from './vendor/three/three.module.min.js';
const DIR = new URL('./autos/', import.meta.url).href; let job = null, K = null, brakeM = null; const skins = new Map();
export const TEAMS = [{ id: 'turon', name: 'Turon Racing', c: '#1f5fd1' }, { id: 'registon', name: 'Registon GP', c: '#0f8f8a' }, { id: 'lochin', name: 'Lochin Motorsport', c: '#d8261c' }, { id: 'amu', name: 'Amudaryo Racing', c: '#e07b12' }];
export const SPEC = { name: 'Formula X', body: 'болид', L: 6.26, W: 2, H: 1.2, base: 3.75, R: 0.36, vmax: 88, acc: 2.5, brk: 2.6, grip: 27, f1: true };
const need = async (r) => { if (!r.ok) throw new Error('болид: ' + r.status); return r; };
async function load() {
  const [I, buf] = await Promise.all([fetch(DIR + 'formula.json').then(need).then((r) => r.json()), fetch(DIR + 'formula.bin').then(need).then((r) => r.arrayBuffer())]), P = {}; let o = 0; const pad = (n) => Math.ceil(n / 4) * 4;
  for (const q of I.mesh) {
    const n = q.n, p = new Uint16Array(buf, o, n * 3); o += pad(n * 6); const nr = new Int8Array(buf, o, n * 4); o += n * 4; const c = new Uint8Array(buf, o, n * 4); o += n * 4; const mr = new Uint8Array(buf, o, n * 4); o += n * 4; const ix = new Uint32Array(buf, o, q.i); o += q.i * 4;
    const pos = new Float32Array(n * 3); for (let i = 0; i < pos.length; i++) pos[i] = q.a[i % 3] + (p[i] / 65535) * q.e; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr.slice(), 4, true)); g.setAttribute('kc', new THREE.BufferAttribute(c.slice(), 4, true)); g.setAttribute('mr', new THREE.BufferAttribute(mr.slice(), 4, true)); g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); g.computeBoundingSphere(); P[q.k] = { g, at: q.at };
  }
  return (K = { I, P });
}
const tex = (n) => { const t = new THREE.TextureLoader().load(DIR + n + '.webp'); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function skin(team) { // цвет — из вершин, рисунок команды — с картинок сбоку и сверху, как в самой игре
  if (skins.has(team.id)) return skins.get(team.id); const m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.05, roughness: 1, metalness: 1 }), [x0, xl] = K.I.lx, U = { livS: { value: tex(`formula-${team.id}-s`) }, livT: { value: tex(`formula-${team.id}-t`) }, uP: { value: new THREE.Color(team.c) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); const V = 'varying vec3 vLP, vLN; varying vec4 vKc; varying vec2 vMr;\n'; sh.vertexShader = 'attribute vec4 kc, mr;\n' + V + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = vec3(position.z, position.y, -position.x); vLN = normal; vKc = kc; vMr = mr.xy;');
    sh.fragmentShader = 'uniform sampler2D livS, livT; uniform vec3 uP;\n' + V + sh.fragmentShader.replace('#include <map_fragment>', `vec3 kb = vKc.rgb * vKc.rgb; if (vKc.a > 0.75) { float ux = (vLP.x - (${x0.toFixed(3)})) / ${xl.toFixed(3)}; vec2 us = vec2(ux, clamp(vLP.y / 1.25, 0.006, 0.994) * 0.5); float wt = smoothstep(0.5, 0.85, abs(normalize(vLN).y)); vec3 sd = vLP.z < 0.0 ? texture2D(livS, us).rgb : texture2D(livS, us + vec2(0.0, 0.5)).rgb; kb = mix(sd, texture2D(livT, vec2(ux, 1.0 - (vLP.z + 1.05) / 2.1)).rgb, wt); } else if (vKc.a > 0.25) kb = uP; diffuseColor.rgb = kb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vMr.x, 0.05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMr.y;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= step(0.25, vKc.a);');
  };
  m.customProgramCacheKey = () => 'formula-skin'; skins.set(team.id, m); return m;
}
export const teamOf = (v) => { const q = TEAMS.find((t) => t.id === v || t.c === v); if (q) return q; let b = TEAMS[0], bd = 9; try { const a = new THREE.Color(v), c = new THREE.Color(); for (const t of TEAMS) { c.set(t.c); const d = Math.hypot(a.r - c.r, a.g - c.g, a.b - c.b); if (d < bd) { bd = d; b = t; } } } catch { /* цвет не разобрать */ } return b; };
export const bolidReady = () => (job ??= load().catch((e) => { job = null; throw e; }));
export function makeBolid(which) {
  const team = teamOf(which || 'turon'), g = new THREE.Group(), wheels = [0, 1, 2, 3].map(() => new THREE.Group()), brake = new THREE.Group(); brakeM ??= new THREE.MeshBasicMaterial({ color: '#ff2414', toneMapped: false }); const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.03), brakeM); b.position.set(0, 0.42, -2.93); brake.add(b); brake.visible = false; g.add(brake);
  Object.assign(g.userData, { wheels, front: wheels.slice(0, 2), wheelR: SPEC.R, paint: team.c, auto: 'formula', name: team.name, team: team.id, brake, spec: SPEC, livery: '', ready: false });
  const fill = () => { const m = skin(team), add = (to, k) => { const q = new THREE.Mesh(K.P[k].g, m); q.castShadow = q.receiveShadow = true; to.add(q); }; add(g, 'body'); wheels.forEach((w, i) => { w.rotation.order = 'YXZ'; w.position.fromArray(K.P['w' + i].at); add(w, 'w' + i); g.add(w); }); g.userData.ready = true; };
  if (K) fill(); else bolidReady().then(fill, (e) => console.warn(e.message)); return g;
}
