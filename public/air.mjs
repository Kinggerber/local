// Вертолёты и самолёты: модели (public/air, tools/build-air.py), своя окраска, винты, огни. Имена и ливреи свои, знаков производителей и авиакомпаний нет.
import * as THREE from './vendor/three/three.module.min.js';
const DIR = '/air/', need = (r) => { if (!r.ok) throw new Error('нет модели'); return r; };
/* окраска: a, b — цвета; line — граница низа [высота, подъём к хвосту на метр, кривизна]; gap, strip — белый просвет и вторая полоса; tail — [z, наклон]: хвост одним цветом; w — полуширина фюзеляжа */
export const LIVERY = {
  kaptar: { a: '#0e6f86', b: '#e8a72b', base: '#f4f5f3', line: [1.42, 0.02, 0.012], gap: 0.07, strip: 0.07, tail: [-3.9, 0.55], w: 9 },
  bahodir: { a: '#1b4f8a', b: '#e07b1f', base: '#eef0ee', line: [1.75, 0, 0.0], gap: 0.1, strip: 0.14, tail: [-9.6, 0.4], w: 9 },
  qaldirgoch: { a: '#b3262b', b: '#23395d', base: '#f5f5f2', line: [0.98, -0.045, 0.004], gap: 0.05, strip: 0.05, tail: [-3.55, 0.45], w: 0.75, low: 0.62 },
  polvon: { a: '#2c7a3f', b: '#f0c02e', base: '#f3efe0', line: [2.05, 0, 0.006], gap: 0.08, strip: 0.1, tail: [-5.2, 0.5], w: 1.4, low: 1.32 },
  torgay: { a: '#0d8a8f', b: '#f0a92b', base: '#f7f8f7', line: [1.52, 0, 0.022], gap: 0.08, strip: 0.09, tail: [-5.4, 0.62], w: 1.6 },
  semurg: { a: '#0b7f95', b: '#f0a92b', base: '#f8f9f9', line: [2.55, 0, 0.0085], gap: 0.12, strip: 0.14, tail: [-12.1, 0.62], w: 2.2 },
  alpomish: { a: '#12467f', b: '#2bb3b0', base: '#f8f9f9', line: [3.3, 0, 0.0052], gap: 0.2, strip: 0.22, tail: [-19.5, 0.72], w: 3.2 },
};
let info = null; const kits = new Map(), tl = new THREE.TextureLoader(), tex = (n, srgb) => new Promise((ok, no) => tl.load(DIR + n + '.webp', (t) => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; ok(t); }, undefined, no));
function paint(m, L, mask) {
  const c = (h) => new THREE.Color(h), v = (a) => new THREE.Vector4(a[0], a[1], a[2] || 0, 0);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uMask: { value: mask }, uA: { value: c(L.a) }, uB: { value: c(L.b) }, uC: { value: c(L.base) }, uL: { value: v(L.line) }, uT: { value: new THREE.Vector4(L.tail[0], L.tail[1], L.gap, L.strip) }, uW: { value: new THREE.Vector2(L.w, L.low ?? -9) } });
    sh.vertexShader = 'varying vec3 vAir;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAir = position;');
    sh.fragmentShader = 'varying vec3 vAir; uniform sampler2D uMask; uniform vec3 uA, uB, uC; uniform vec4 uL, uT; uniform vec2 uW;\nfloat edge(float d){ float w = fwidth(d) * 0.7 + 1e-5; return smoothstep(-w, w, d); }\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 p = vAir; float back = max(0.0, -p.z), hull = 1.0 - edge(abs(p.x) - uW.x), d = uL.x + uL.y * p.z + uL.z * back * back - p.y;
        vec3 k = uC; k = mix(k, uB, edge(d + uT.z + uT.w) * hull); k = mix(k, uC, edge(d + uT.z) * hull); k = mix(k, uA, edge(d) * hull);
        float tl = uT.x - (p.y - uL.x) * -uT.y - p.z; k = mix(k, uB, edge(tl + uT.z + uT.w) * hull); k = mix(k, uC, edge(tl + uT.z) * hull); k = mix(k, uA, edge(tl) * hull);
        k = mix(k, uC, edge(uW.y - p.y)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * k, texture2D(uMask, vMapUv).r); }`);
  }; m.customProgramCacheKey = () => 'air'; return m;
}
const discTex = (() => { let t = null; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), q = g.createRadialGradient(128, 128, 10, 128, 128, 126); q.addColorStop(0, 'rgba(30,32,36,.55)'); q.addColorStop(0.3, 'rgba(40,42,46,.3)'); q.addColorStop(0.9, 'rgba(50,52,56,.2)'); q.addColorStop(0.955, 'rgba(210,180,60,.3)'); q.addColorStop(1, 'rgba(210,180,60,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(0,0,0,${0.05 + (i % 5) * 0.03})`; g.lineWidth = 3 + (i % 4) * 4; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(i * 0.2417) * 128, 128 + Math.sin(i * 0.2417) * 128); g.stroke(); } t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }; })();
const glowTex = (() => { let t = null; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 1, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,255,255,.6)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return (t = new THREE.CanvasTexture(c)); }; })();
async function load(id) {
  info ??= fetch(DIR + 'air.json').then(need).then((r) => r.json()).catch((e) => { info = null; throw e; }); const [D, buf, c, m] = await Promise.all([info, fetch(DIR + id + '.bin').then(need).then((r) => r.arrayBuffer()), tex(id + '-c', true), tex(id + '-m')]), I = D[id], n = I.nv;
  const P = new Float32Array(buf, 0, n * 3), N = new Int8Array(buf, n * 12, n * 4), U = new Uint16Array(buf, n * 16, n * 2), X = new Uint32Array(buf, n * 20, I.ni), pos = new THREE.BufferAttribute(P, 3);
  const mat = paint(new THREE.MeshStandardMaterial({ map: c, roughnessMap: m, metalnessMap: m, metalness: 1, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.9 }), LIVERY[id], m), cab = new THREE.MeshStandardMaterial({ map: c, roughness: 0.85, side: THREE.DoubleSide }), glass = new THREE.MeshStandardMaterial({ color: id === 'bahodir' ? '#0c1216' : '#1a2a33', roughness: 0.04, metalness: 0.3, transparent: id !== 'bahodir', opacity: id === 'bahodir' ? 1 : 0.36, side: THREE.DoubleSide, depthWrite: id === 'bahodir', envMapIntensity: 1.5 });
  const geo = I.g.map((q) => { const g = new THREE.BufferGeometry(), [v, k] = q.v; g.setAttribute('position', new THREE.BufferAttribute(P.subarray(v * 3, (v + k) * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.subarray(v * 4, (v + k) * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(U.subarray(v * 2, (v + k) * 2), 2, true)); g.setIndex(new THREE.BufferAttribute(X.subarray(q.i[0], q.i[0] + q.i[1]), 1)); return g; }); void pos;
  return { id, I, geo, mat, cab, glass };
}
export const airKit = (id) => { let k = kits.get(id); if (!k) { k = load(id); kits.set(id, k); k.catch(() => kits.delete(id)); } return k; };
/** одно воздушное судно: { g, spin(dt, об/с), lights(ночь, время), cabin(вид изнутри), size } */
export async function makeCraft(id) {
  const K = await airKit(id), g = new THREE.Group(), spins = [], cabs = [], hide = [], own = [];
  K.I.g.forEach((q, i) => { const o = new THREE.Mesh(K.geo[i], q.k === 'glass' ? K.glass : q.k === 'cabin' ? K.cab : K.mat); o.castShadow = q.k !== 'glass' && q.k !== 'cabin'; o.receiveShadow = true; if (q.k === 'glass') { o.renderOrder = 3; hide.push(o); } g.add(o);
    if (q.k === 'cabin') { o.visible = false; cabs.push(o); }
    if (q.k.startsWith('spin')) { o.position.set(...q.p); const e = new THREE.CircleGeometry(q.r, 40), d = new THREE.Mesh(e, new THREE.MeshBasicMaterial({ map: discTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 })); if (q.ax === 'y') d.rotation.x = -Math.PI / 2; else if (q.ax === 'x') d.rotation.y = Math.PI / 2; const h = new THREE.Group(); h.position.set(...q.p); h.add(d); d.visible = false; d.renderOrder = 4; g.add(h); own.push(e, d.material); spins.push({ o, d, ax: q.ax, k: q.ax === 'x' ? 4.6 : q.ax === 'y' ? 1 : 3.4, s: q.p[0] > 0 && q.ax === 'z' ? -1 : 1 }); } });
  const { lo, hi } = K.I, W = K.I.g.some((q) => q.ax === 'y') ? 0.55 : (hi[0] - lo[0]) / 2 - 0.1, plane = !K.I.g.some((q) => q.ax === 'y'), mid = plane ? (id === 'polvon' ? 0.62 : id === 'torgay' ? 0.52 : id === 'qaldirgoch' ? 0.74 : id === 'semurg' ? 0.36 : 0.44) : 0.35, H = hi[1], glow = (x, y, z, c, s) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); o.position.set(x, y, z); o.scale.setScalar(s); o.visible = false; g.add(o); own.push(o.material); return o; }, zw = plane ? { qaldirgoch: 0.9, polvon: 1.9, torgay: 0.6, semurg: -6.2, alpomish: -12 }[id] ?? 0 : 0;
  const L = [glow(-W, H * mid, zw, '#28ff5a', 1.5), glow(W, H * mid, zw, '#ff2a20', 1.5), glow(0, H * (plane ? 0.96 : 0.62), lo[2] + 0.3, '#ffffff', 1.4), glow(0, H * (plane ? 0.55 : 0.2), 0, '#ff3020', 2.6)]; // левый борт — красный, правый — зелёный; нос смотрит в +z
  return { id, g, K, size: { lo, hi }, inside: false,
    spin(dt, rps) { const f = Math.min(1, Math.max(0, (rps - 1.2) / 2.6)); for (const q of spins) { q.o.rotation[q.ax] += Math.min(rps * q.k * 6.283, 38) * dt * q.s; q.d.visible = f > 0.02; q.d.material.opacity = f * (q.ax === 'y' ? 0.75 : 0.85); q.o.material = f > 0.98 && q.ax !== 'y' ? K.mat : K.mat; } },
    lights(on, T, run) { L[0].visible = L[1].visible = on; L[2].visible = on && T % 1.2 < 0.09; L[3].visible = run && T % 1.05 < 0.12; },
    cabin(v) { this.inside = v; for (const o of cabs) o.visible = v; for (const o of hide) o.visible = !v; },
    dispose() { g.removeFromParent(); for (const q of own) q.dispose(); } };
}
