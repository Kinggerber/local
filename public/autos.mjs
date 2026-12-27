// Машины, построенные кодом (без моделей и без эмблем — как «безымянные» машины в играх про город).
// Кузов — плавный «лофт» из сечений-суперэллипсов вдоль машины, салон — стекло со стойками и крышей,
// колёса — шина с профилем, диск со спицами; фары, фонари, решётка, бамперы, пустые номера, зеркала,
// швы дверей и ручки. Краска — автомобильная с лаком (clearcoat). Размеры — настоящие, в метрах; перед — +z.
// Виды: седан, хэтчбек, внедорожник, минивэн, купе, такси, полиция.
import * as THREE from './vendor/three/three.module.min.js';

export const isAuto = (name) => name in TYPES;

// ---------- материалы ----------
const M = {};
function mats() {
  if (M.glass) return M;
  M.glassSky = { value: 1 };
  M.glass = new THREE.MeshStandardMaterial({ color: '#0b1015', roughness: 0.06, metalness: 0.2, envMapIntensity: 0.45 });
  M.rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
  M.trim = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.55 });
  M.chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.18, metalness: 1 });
  M.rim = new THREE.MeshStandardMaterial({ color: '#9ea3a8', roughness: 0.3, metalness: 0.9 });
  M.plate = new THREE.MeshStandardMaterial({ color: '#e9eaec', roughness: 0.5 });
  M.head = new THREE.MeshStandardMaterial({ color: '#dfe6ee', roughness: 0.08, metalness: 0.3, emissive: '#fff3d6', emissiveIntensity: 0 });
  M.tail = new THREE.MeshStandardMaterial({ color: '#6d0a0a', roughness: 0.15, emissive: '#ff2a1a', emissiveIntensity: 0 });
  M.red = new THREE.MeshStandardMaterial({ color: '#7a0d0d', emissive: '#ff2020', emissiveIntensity: 0.4 });
  M.blue = new THREE.MeshStandardMaterial({ color: '#0d1f7a', emissive: '#2040ff', emissiveIntensity: 0.4 });
  M.navy = new THREE.MeshPhysicalMaterial({ color: '#16254a', roughness: 0.35, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 });
  M.sign = new THREE.MeshStandardMaterial({ map: signTexture('TAXI'), emissive: '#ffffff', emissiveMap: signTexture('TAXI'), emissiveIntensity: 0.15, roughness: 0.4 });
  return M;
}
function signTexture(text) {
  if (M['tx_' + text]) return M['tx_' + text];
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#f2c230'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#111'; g.font = 'bold 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (M['tx_' + text] = t);
}
// Включить фары и фонари (вызывается миром, когда темнеет)
export function setAutoLights(dark) { const m = mats(); m.glassSky.value = dark ? 0.15 : 1; m.head.emissiveIntensity = dark ? 2.4 : 0; m.tail.emissiveIntensity = dark ? 1.6 : 0; m.sign.emissiveIntensity = dark ? 0.9 : 0.15; }
const paintMat = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06 });

// доли цветов примерно как на улицах: белых, чёрных, серебристых и серых больше всего, ярких мало
const PAINT = [['#eeeeec', 24], ['#18191c', 18], ['#a8acb1', 14], ['#666a6f', 13], ['#24395f', 8], ['#7d1a1e', 7], ['#ded9cb', 5], ['#2b4535', 3], ['#4f3527', 3], ['#355a86', 5]];
let seq = 0;
function pickPaint() {
  const total = PAINT.reduce((a, [, w]) => a + w, 0); let x = ((seq++ * 0.618034) % 1) * total;
  for (const [c, w] of PAINT) { if ((x -= w) < 0) return c; }
  return PAINT[0][0];
}

// ---------- шейдер кузова и салона ----------
// body: тёмные ниши колёсных арок прямо на кузове; cab: стекло, стойки, крыша, чёрная средняя стойка —
// по профилям пояса и крыши в координатах машины (ровные края окон при любой сетке)
function autoShader(m, mode, B) {
  const C = B.cabInfo;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uBelt: { value: C.beltA }, uRoof: { value: C.roofA }, uZ: { value: new THREE.Vector4(...C.z) }, uP: { value: new THREE.Vector4(...C.p) },
      uHalf: { value: C.half }, uArch: { value: new THREE.Vector3(...B.arch) } });
    sh.vertexShader = 'varying vec3 vL;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vLN = normal;');
    sh.fragmentShader = `varying vec3 vL; varying vec3 vLN; uniform float uBelt[48]; uniform float uRoof[48]; uniform vec4 uZ; uniform vec4 uP; uniform float uHalf; uniform vec3 uArch;
      float prof(float z, bool roofP) { float f = clamp((z - uZ.x) / (uZ.y - uZ.x), 0.0, 1.0) * 47.0; int i = int(min(floor(f), 46.0)); float t = f - float(i);
        return roofP ? mix(uRoof[i], uRoof[i + 1], t) : mix(uBelt[i], uBelt[i + 1], t); }
      ` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float aKind = 0.0; // 0 — краска, 1 — стекло, 2 — чёрное
        ${mode === 'body' ? `
        if (abs(vL.x) > uArch.z * 0.55) for (int k = 0; k < 2; k++) {
          float wz = k == 0 ? -uArch.x : uArch.x;
          float d = length(vec2(vL.z - wz, vL.y - uArch.y));
          if (d < uArch.y + 0.07 && vL.y > uArch.y * 0.35) aKind = 2.0;
        }` : `
        vec3 n = normalize(vLN); float z = vL.z, y = vL.y;
        float bl = prof(z, false), h = prof(z, true), tt = clamp((y - bl) / (uP.w - bl), 0.0, 1.0);
        aKind = 1.0;
        if (n.y > 0.75 && z > uZ.z - 0.12 && z < uZ.w + 0.12) aKind = 0.0;       // крыша
        else if (y < bl + 0.035) aKind = 0.0;                                     // кромка у пояса
        else if (abs(n.x) > 0.5) {
          float zf = uZ.y - 0.22 + (uZ.w - (uZ.y - 0.22)) * tt, zr = uZ.x + 0.22 + (uZ.z - (uZ.x + 0.22)) * tt;
          if (abs(z - uP.x) < 0.045 || abs(z - uP.y) < 0.045) aKind = 2.0;        // средняя стойка
          else if (h - y < 0.055 || z > zf - 0.05 || z < zr + uP.z) aKind = 0.0;   // верх, передняя и задняя стойки
        } else {
          float hw = uHalf * (1.0 - 0.2 * clamp((y - bl) / max(h - bl, 0.01), 0.0, 1.0));
          if (abs(vL.x) > hw - 0.08) aKind = 0.0;                                  // края лобового и заднего стекла
        }`}
        if (aKind > 1.5) diffuseColor.rgb = vec3(0.012);
        else if (aKind > 0.5) diffuseColor.rgb = vec3(0.035, 0.045, 0.055);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (aKind > 1.5) roughnessFactor = 0.9; else if (aKind > 0.5) roughnessFactor = 0.05;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (aKind > 1.5) metalnessFactor = 0.0; else if (aKind > 0.5) metalnessFactor = 0.25;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (aKind > 0.5 && aKind < 1.5) totalEmissiveRadiance += vec3(0.22, 0.28, 0.36) * (0.12 + 0.7 * pow(1.0 - abs(normal.z), 2.0)) * uGlassSky;`);
    sh.uniforms.uGlassSky = M.glassSky;
    sh.fragmentShader = 'uniform float uGlassSky;\n' + sh.fragmentShader;
  };
  m.customProgramCacheKey = () => 'auto-' + mode;
  return m;
}

// ---------- геометрия ----------
// Лофт: сечения-суперэллипсы {z, w, y0, y1} вдоль оси z, taper — сужение кверху (у салона)
function loft(st, { seg = 28, n = 5, taper = 0 } = {}) {
  const pos = [], idx = [], e = 2 / n;
  for (const s of st) {
    const yc = (s.y0 + s.y1) / 2, h = (s.y1 - s.y0) / 2;
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2, c = Math.cos(t), si = Math.sin(t);
      const y = yc + h * Math.sign(si) * Math.abs(si) ** e, k = 1 - taper * Math.max(0, (y - s.y0) / ((s.y1 - s.y0) || 1));
      pos.push((s.w / 2) * Math.sign(c) * Math.abs(c) ** e * k, y, s.z);
    }
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
    idx.push(a, b, c, b, d, c); // наружу
  }
  // торцы
  for (const [i, flip] of [[0, false], [st.length - 1, true]]) {
    const s = st[i], ci = pos.length / 3; pos.push(0, (s.y0 + s.y1) / 2, s.z);
    for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + ((j + 1) % seg); flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Профиль, заданный точками [z, значение], — плавная интерполяция (Катмулл-Ром)
function curve(pts) {
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const tab = c.getPoints(200);
  return (z) => { let best = tab[0]; for (const p of tab) if (Math.abs(p.x - z) < Math.abs(best.x - z)) best = p; return best.y; };
}
function stations(z0, z1, n, f) { const out = []; for (let i = 0; i <= n; i++) { const t = i / n, z = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * t)); out.push(f(z)); } return out; }
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// колесо: шина (профиль со скруглением), диск со спицами, ступица; ось — x
function wheelGeo(R, W) {
  if (M['wheel' + R + W]) return M['wheel' + R + W];
  const r0 = R * 0.62, pts = [];
  for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; pts.push(new THREE.Vector2(R - 0.05 + Math.cos(a) * 0.05, (W / 2 - 0.05) * Math.sign(Math.sin(a)) + Math.sin(a) * 0.05)); }
  pts.unshift(new THREE.Vector2(r0, -W / 2)); pts.push(new THREE.Vector2(r0, W / 2));
  const tire = new THREE.LatheGeometry(pts, 36); tire.rotateZ(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(r0, r0, 0.03, 28); disc.rotateZ(Math.PI / 2); disc.translate(W / 2 - 0.05, 0, 0);
  const hub = new THREE.CylinderGeometry(0.05, 0.06, 0.05, 14); hub.rotateZ(Math.PI / 2); hub.translate(W / 2 - 0.02, 0, 0);
  const spokes = [];
  for (let k = 0; k < 5; k++) { const s = box(0.03, r0 * 0.95, 0.06); s.translate(W / 2 - 0.03, r0 * 0.47, 0); s.rotateX((k / 5) * Math.PI * 2); spokes.push(s); }
  return (M['wheel' + R + W] = { tire, disc, hub, spokes });
}

// ---------- виды машин (размеры в метрах) ----------
// body: профили низа/верха кузова и ширины; cab: салон — от и до, профиль крыши; wheels: радиус, база, колея
const TYPES = {
  sedan: { L: 4.6, W: 1.8, body: { top: [[-2.3, 0.78], [-2.15, 0.98], [-1.6, 1.0], [0, 0.98], [1.3, 0.93], [2.0, 0.86], [2.3, 0.7]], bottom: 0.3 },
    cab: { z0: -1.55, z1: 1.15, roof: [[-1.55, 0.98], [-1.15, 1.32], [-0.75, 1.44], [0.1, 1.46], [0.5, 1.36], [1.15, 0.98]] }, wheel: { R: 0.32, base: 2.75 } },
  hatchback: { L: 4.15, W: 1.77, body: { top: [[-2.07, 0.84], [-1.95, 1.0], [-1.2, 1.0], [0.4, 0.96], [1.5, 0.88], [2.07, 0.7]], bottom: 0.3 },
    cab: { z0: -2.0, z1: 0.95, roof: [[-2.0, 0.98], [-1.9, 1.3], [-1.6, 1.44], [0.0, 1.47], [0.35, 1.38], [0.95, 0.97]] }, wheel: { R: 0.31, base: 2.6 } },
  suv: { L: 4.7, W: 1.9, body: { top: [[-2.35, 1.0], [-2.25, 1.18], [0, 1.2], [1.6, 1.16], [2.15, 1.08], [2.35, 0.92]], bottom: 0.42 },
    cab: { z0: -2.25, z1: 1.2, roof: [[-2.25, 1.15], [-2.15, 1.7], [-1.9, 1.82], [0.2, 1.84], [0.6, 1.74], [1.2, 1.16]] }, wheel: { R: 0.38, base: 2.8 } },
  van: { L: 4.9, W: 1.9, body: { top: [[-2.45, 0.9], [-2.35, 1.06], [0, 1.05], [1.8, 1.0], [2.3, 0.92], [2.45, 0.75]], bottom: 0.34 },
    cab: { z0: -2.35, z1: 1.75, roof: [[-2.35, 1.03], [-2.3, 1.78], [-2.1, 1.9], [0.6, 1.92], [1.1, 1.75], [1.75, 1.02]] }, wheel: { R: 0.34, base: 3.0 } },
  coupe: { L: 4.45, W: 1.86, body: { top: [[-2.22, 0.72], [-2.1, 0.88], [-1.4, 0.9], [0.3, 0.86], [1.5, 0.8], [2.22, 0.6]], bottom: 0.24 },
    cab: { z0: -1.55, z1: 0.8, roof: [[-1.55, 0.88], [-1.0, 1.16], [-0.5, 1.26], [0.0, 1.26], [0.3, 1.16], [0.8, 0.88]] }, wheel: { R: 0.33, base: 2.65 } },
};
const NAMES = { sedan: 'sedan', taxi: 'sedan', police_car: 'sedan', hatchback: 'hatchback', suv: 'suv', van: 'van', hatchback_sports: 'coupe' };
for (const k of Object.keys(NAMES)) if (!TYPES[k]) TYPES[k] = TYPES[NAMES[k]];

const built = {};
// Геометрия вида — один раз; детали: [геометрия, материал ('paint' — краска машины)]
function build(kind) {
  if (built[kind]) return built[kind];
  const T = TYPES[kind], L = T.L, W = T.W, top = curve(T.body.top), bot = T.body.bottom, parts = [];
  // кузов: к краям сужается и закругляется
  const body = loft(stations(-L / 2, L / 2, 26, (z) => {
    const e = 1 - Math.min(1, (L / 2 - Math.abs(z)) / 0.28), wz = W * (1 - 0.12 * e * e), y0 = bot + 0.12 * e * e;
    return { z, w: wz, y0, y1: Math.max(y0 + 0.05, top(z)) };
  }), { n: 5 });
  parts.push([body, 'body']);
  // салон: стекло, сверху крыша в цвет, стойки
  const roof = curve(T.cab.roof), cz0 = T.cab.z0, cz1 = T.cab.z1, belt = (z) => top(z) - 0.06;
  const cab = loft(stations(cz0, cz1, 64, (z) => ({ z, w: W - 0.16, y0: belt(z), y1: Math.max(belt(z) + 0.02, roof(z)) })), { n: 7, taper: 0.2, seg: 56 });
  const rz0 = cz0 + (cz1 - cz0) * 0.2, rz1 = cz0 + (cz1 - cz0) * 0.68, top2 = roof((rz0 + rz1) / 2);
  const half = (y, z) => ((W - 0.16) / 2) * (1 - 0.2 * Math.max(0, (y - belt(z)) / ((roof(z) - belt(z)) || 1)));
  const zb = (cz0 + cz1) / 2 - 0.05, zc = kind === 'suv' || kind === 'van' ? cz0 + (cz1 - cz0) * 0.25 : null;
  const cpil = kind === 'sedan' || kind === 'coupe' ? 0.16 : 0.06;
  // где стекло, а где стойки и крыша, решает шейдер по профилям пояса и крыши (ровные края окон)
  const N = 48, beltA = [], roofA = [];
  for (let k = 0; k < N; k++) { const z = cz0 + ((cz1 - cz0) * k) / (N - 1); beltA.push(belt(z)); roofA.push(roof(z)); }
  const cabInfo = { beltA, roofA, z: [cz0, cz1, rz0, rz1], p: [zb, zc ?? -99, cpil, top2], half: (W - 0.16) / 2 };
  parts.push([cab, 'cab']);
  // колёса и арки
  const R = T.wheel.R, WW = 0.22, xs = W / 2 - 0.13, wz = T.wheel.base / 2, wheels = [];
  for (const z of [-wz, wz]) for (const s of [-1, 1]) {
    wheels.push({ x: s * xs, y: R, z, s });
  }
  // фары, фонари, решётка, бамперы, номера
  const zf = L / 2, zr = -L / 2, yh = top(zf - 0.12) - 0.1, yt = top(zr + 0.1) - 0.1;
  for (const s of [-1, 1]) {
    const h = new THREE.SphereGeometry(0.5, 20, 12); h.scale(0.24, 0.07, 0.06); h.translate(s * (W / 2 - 0.27), yh, zf - 0.08); parts.push([h, 'head']);
    const t = new THREE.SphereGeometry(0.5, 20, 12); t.scale(0.3, 0.08, 0.05); t.translate(s * (W / 2 - 0.25), yt, zr + 0.07); parts.push([t, 'tail']);
    const m = box(0.18, 0.1, 0.07); m.translate(s * (W / 2 + 0.06), belt(cz1 - 0.25) + 0.08, cz1 - 0.25); parts.push([m, 'paint']);   // зеркало
    const hd = box(0.012, 0.03, 0.14); hd.translate(s * (W / 2 + 0.003), belt(0) - 0.1, 0.45); parts.push([hd, 'chrome']);           // ручки
    const hd2 = hd.clone(); hd2.translate(0, 0, -0.95); parts.push([hd2, 'chrome']);
    for (const zs of [0.95, -0.15, -1.1]) { const sm = box(0.006, top(zs) - bot - 0.2, 0.008); sm.translate(s * (W / 2 + 0.001), (top(zs) + bot) / 2 + 0.02, zs); parts.push([sm, 'trim']); } // швы дверей
    const skirt = box(0.03, 0.07, T.wheel.base - 2 * R - 0.2); skirt.translate(s * (W / 2 - 0.01), bot + 0.06, 0); parts.push([skirt, 'trim']);
  }
  const grille = box(W * 0.42, 0.14, 0.05); grille.translate(0, yh - 0.12, zf - 0.04); parts.push([grille, 'trim']);
  for (const [zz, yy] of [[zf - 0.09, bot + 0.1], [zr + 0.09, bot + 0.1]]) { const b = box(W * 0.78, 0.1, 0.1); b.translate(0, yy, zz); parts.push([b, 'trim']); } // нижняя чёрная часть бампера
  const pf = box(0.52, 0.11, 0.012); pf.translate(0, bot + 0.24, zf + 0.012); parts.push([pf, 'plate']);
  const pr = box(0.52, 0.11, 0.012); pr.translate(0, yt - 0.2, zr - 0.012); parts.push([pr, 'plate']);
  if (kind === 'suv' || kind === 'van') for (const s of [-1, 1]) { const rr = box(0.04, 0.04, (rz1 - rz0) * 0.9); rr.translate(s * (W - 0.16) * 0.36, roof((rz0 + rz1) / 2) + 0.05, (rz0 + rz1) / 2); parts.push([rr, 'trim']); }
  return (built[kind] = { parts, wheels, R, WW, cabInfo, arch: [wz, R, W / 2], roofY: roof((rz0 + rz1) / 2), rz: (rz0 + rz1) / 2, W, L, belt, top, bot });
}

// Новая машина: свой цвет кузова; такси — жёлтое с шашкой на крыше, полиция — белая с синими дверями и мигалкой
export function makeAuto(name, color = null) {
  const m = mats(), kind = NAMES[name] || 'sedan', B = build(kind);
  const paint = paintMat(color || (name === 'taxi' ? '#e8b51c' : name === 'police_car' ? '#f1f2f4' : pickPaint()));
  const bodyMat = autoShader(paint.clone(), 'body', B), cabMat = autoShader(paint.clone(), 'cab', B);
  const mat = (k) => (k === 'paint' ? paint : k === 'body' ? bodyMat : k === 'cab' ? cabMat : m[k]);
  const g = new THREE.Group();
  for (const [geo, k] of B.parts) { const o = new THREE.Mesh(geo, mat(k)); o.castShadow = k === 'paint' || k === 'body' || k === 'cab'; o.receiveShadow = true; g.add(o); }
  const wg = wheelGeo(B.R, B.WW), wheels = [];
  for (const w of B.wheels) {
    const wh = new THREE.Group();
    const tire = new THREE.Mesh(wg.tire, m.rubber); tire.castShadow = true; wh.add(tire);
    const side = new THREE.Group(); side.scale.x = w.s; // диск — снаружи
    side.add(new THREE.Mesh(wg.disc, m.rim), new THREE.Mesh(wg.hub, m.chrome), ...wg.spokes.map((s) => new THREE.Mesh(s, m.rim)));
    wh.add(side); wh.position.set(w.x, w.y, w.z); g.add(wh); wheels.push(wh);
  }
  if (name === 'taxi') {
    const s = new THREE.Mesh(box(0.5, 0.16, 0.2), m.sign); s.position.set(0, B.roofY + 0.09, B.rz); g.add(s);
  }
  if (name === 'police_car') {
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(box(0.008, B.top(0) - B.bot - 0.28, 2.1), m.navy); p.position.set(sd * (B.W / 2 + 0.006), B.bot + 0.12 + (B.top(0) - B.bot - 0.28) / 2, -0.05); g.add(p); }
    const base = new THREE.Mesh(box(1.1, 0.06, 0.24), m.trim); base.position.set(0, B.roofY + 0.04, B.rz); g.add(base);
    const r = new THREE.Mesh(box(0.5, 0.09, 0.22), m.red); r.position.set(-0.28, B.roofY + 0.11, B.rz);
    const bl = new THREE.Mesh(box(0.5, 0.09, 0.22), m.blue); bl.position.set(0.28, B.roofY + 0.11, B.rz); g.add(r, bl);
  }
  g.userData.wheels = wheels; g.userData.wheelR = B.R; g.userData.paint = '#' + paint.color.getHexString(); g.userData.auto = kind;
  return g;
}
