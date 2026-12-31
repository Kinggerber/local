// Машины Local: настоящие размеры классов, которые ездят по Узбекистану, имена свои, чужих эмблем нет.
// Модели — открытые наборы без марок (CC BY 4.0, авторы и ссылки — public/autos/NOTICE.md), пересобраны tools/build-autos.py:
// у каждой кузов с перекрашиваемой краской, стёкла, фары, отдельные колёса и упрощённый вид издалека. Перед — +z, метры.
import * as THREE from './vendor/three/three.module.min.js';
import { cabinShape } from './auto-shape.mjs';

// ---------- модели ----------
// k — множитель размера; base, R, L, W, H — уже в метрах; py — высота номеров спереди и сзади; g — прозрачность стёкол
const SPECS = {
  lochin: { name: 'Lochin', body: 'седан', about: 'самый частый седан в городе', L: 4.48, W: 1.735, H: 1.5, base: 2.62, R: 0.31, k: 1, py: [0.44, 0.78], g: 0.42, own: 1, vmax: 50, acc: 1 },
  uchqun: { name: 'Uchqun', body: 'малолитражка', about: 'городской хэтчбек', L: 3.64, W: 1.6, H: 1.52, base: 2.29, R: 0.285, k: 1, py: [0.36, 0.72], g: 0.45, own: 1, vmax: 42, acc: 0.85 },
  nafis: { name: 'Nafis', body: 'седан', about: 'неубиваемый седан девяностых', L: 4.48, W: 1.66, H: 1.39, base: 2.57, R: 0.285, k: 1, py: [0.4, 0.62], g: 0.45, own: 1, vmax: 47, acc: 0.88 },
  moychechak: { name: 'Moychechak', body: 'малолитражка', about: 'маленькая и юркая', L: 3.5, W: 1.495, H: 1.485, base: 2.2, R: 0.265, k: 1, py: [0.36, 0.62], g: 0.45, own: 1, vmax: 39, acc: 0.78 },
  arava: { name: 'Arava', body: 'микровэн', about: 'семь мест и вся улица помещается', L: 3.52, W: 1.4, H: 1.81, base: 2.02, R: 0.265, k: 1, py: [0.42, 0.56], g: 0.5, own: 1, vmax: 32, acc: 0.6 },
  yukcha: { name: 'Yukcha', body: 'грузовичок', about: 'возит всё: от арбузов до дивана', L: 3.49, W: 1.4, H: 1.8, base: 2.02, R: 0.265, k: 1, py: [0.42, 0.66], g: 0.5, own: 1, vmax: 32, acc: 0.6 },
  tulpor: { name: 'Tulpor', body: 'кроссовер', about: 'семейный кроссовер', L: 4.27, W: 1.79, H: 1.63, base: 2.65, R: 0.335, k: 1, py: [0.5, 0.86], g: 0.45, own: 1, vmax: 50, acc: 1 },
  yulduz: { name: 'Yulduz', body: 'электроседан', about: 'тихий и очень быстрый', L: 4.98, W: 1.91, H: 1.495, base: 3.1, R: 0.355, k: 1, py: [0.5, 0.86], g: 0.6, own: 1, ev: 1, vmax: 56, acc: 1.5 },
  bobo: { name: 'Bobo', body: 'классика', about: 'дедушкина машина, на ходу', L: 3.77, W: 1.57, H: 1.4, base: 2.14, R: 0.295, k: 1, py: [0.36, 0.56], g: 0.4, own: 1, vmax: 33, acc: 0.55 },
  turna: { name: 'Turna', body: 'седан', about: 'большой седан', L: 4.53, W: 1.75, H: 1.4, base: 2.71, R: 0.317, k: 1.04, py: [0.36, 0.62], vmax: 45, acc: 0.85 },
  laylak: { name: 'Laylak', body: 'универсал', about: 'длинный багажник', L: 4.6, W: 1.77, H: 1.45, base: 2.77, R: 0.32, k: 1.05, py: [0.36, 0.62], vmax: 47, acc: 0.88 },
  chaqqon: { name: 'Chaqqon', body: 'хэтчбек', about: 'бодрый хэтчбек', L: 4.07, W: 1.67, H: 1.39, base: 2.48, R: 0.309, k: 1.03, py: [0.42, 0.62], vmax: 46, acc: 0.95 },
  chumchuq: { name: 'Chumchuq', body: 'малолитражка', about: 'паркуется где угодно', L: 3.52, W: 1.42, H: 1.42, base: 2.25, R: 0.262, k: 1.08, py: [0.36, 0.6], vmax: 38, acc: 0.75 },
  burgut: { name: 'Burgut', body: 'внедорожник', about: 'большой внедорожник', L: 4.8, W: 1.84, H: 1.8, base: 2.84, R: 0.391, k: 1.04, py: [0.5, 0.95], vmax: 50, acc: 0.95 },
  yolbars: { name: 'Yolbars', body: 'внедорожник', about: 'для гор и пустыни', L: 4.1, W: 1.84, H: 1.63, base: 2.41, R: 0.372, k: 1.04, py: [0.6, 0.55], vmax: 43, acc: 0.9 },
  karvon: { name: 'Karvon', body: 'минивэн', about: 'для дальней дороги', L: 4.89, W: 1.79, H: 1.87, base: 3.01, R: 0.337, k: 1.06, py: [0.4, 0.8], vmax: 45, acc: 0.8 },
  shunqor: { name: 'Shunqor', body: 'купе', about: 'раллийный характер', L: 4.41, W: 1.7, H: 1.33, base: 2.51, R: 0.312, k: 1.04, py: [0.34, 0.6], vmax: 60, acc: 1.3 },
  qarchigay: { name: 'Qarchigʻay', body: 'спорткар', about: 'самый быстрый', L: 4.3, W: 1.88, H: 1.14, base: 2.71, R: 0.339, k: 1.1, py: [0.28, 0.42], vmax: 74, acc: 1.6 },
  qoplon: { name: 'Qoplon', body: 'пикап', about: 'рабочий пикап', L: 5.28, W: 1.81, H: 1.73, base: 3.26, R: 0.383, k: 1.02, py: [0.5, 0.62], vmax: 45, acc: 0.85 },
};
// служебные и рабочие машины: ездят по улицам, в гараже их нет
const WORK = {
  taxi: { name: 'Taksi', body: 'такси', L: 4.83, W: 1.76, H: 1.43, base: 2.64, R: 0.325, k: 0.95, py: [0.42, 0.72], color: ['#f3f3ef', '#e3ad17', '#f3f3ef'], sign: [0.4, 1.48] },
  police: { name: 'Politsiya', body: 'патруль', L: 4.91, W: 1.76, H: 1.78, base: 2.64, R: 0.325, k: 0.95, py: [0.42, 0.72], color: ['#f1f3f4'], stripe: 1 },
  van: { name: 'Damir', body: 'фургон', L: 5.08, W: 1.79, H: 1.88, base: 3.07, R: 0.355, k: 0.95, py: [0.5, 0.6], color: ['#f0f0ec', '#f0f0ec', '#9da2a7', '#1f3a68'] },
  yukchi: { name: 'Yukchi', body: 'грузовик', L: 6.72, W: 2.44, H: 2.96, base: 3.85, R: 0.389, k: 1, py: [0.5, 0.6], g: 0.5, color: ['#f0f0ec', '#dfe6ec', '#c9d3dc'] },
  bus: { name: 'Avtobus', body: 'автобус', L: 10.45, W: 2.51, H: 2.64, base: 6.35, R: 0.456, k: 1.05, py: [0.5, 0.7], color: ['#1f8a4c', '#1d5fae'] },
  truck: { name: 'Tozalik', body: 'мусоровоз', L: 7.65, W: 2.21, H: 2.83, base: 4.5, R: 0.464, k: 1, py: [0.6, 1], color: ['#e07b1a', '#2f7d4a'] },
};
for (const s of Object.values(WORK)) Object.assign(s, { vmax: 40, acc: 0.6 });
const ALL = { ...SPECS, ...WORK };
// старые названия видов в мирах → модели
const ALIAS = { sedan: 'lochin', police_car: 'police', hatchback: 'chaqqon', suv: 'burgut', hatchback_sports: 'shunqor', pickup: 'qoplon' };
export const isAuto = (name) => name in ALIAS || name in ALL;
export const isOwnCar = (id) => id in SPECS;
export const CARS = Object.entries(SPECS).map(([id, s]) => ({ id, name: s.name, body: s.body, about: s.about, H: s.H, ev: !!s.ev, vmax: s.vmax, acc: s.acc, L: s.L, W: s.W, base: s.base }));
// поток на улицах: как на настоящих улицах — белые седаны, малолитражки и микровэны, реже грузовики и автобусы
export const TRAFFIC = ['lochin', 'uchqun', 'arava', 'nafis', 'lochin', 'taxi', 'tulpor', 'moychechak', 'lochin', 'yukcha', 'uchqun', 'turna', 'lochin', 'van', 'yulduz', 'nafis', 'arava', 'chaqqon', 'lochin', 'bus', 'uchqun', 'tulpor', 'taxi', 'moychechak', 'nafis', 'burgut', 'lochin', 'yulduz', 'karvon', 'yukchi', 'arava', 'bobo', 'uchqun', 'laylak', 'qoplon', 'police', 'lochin', 'yolbars', 'chumchuq', 'truck', 'shunqor', 'yukcha', 'qarchigay'];
export const PAINTS = ['#e9eae8', '#131417', '#9da2a7', '#54585d', '#1f3a68', '#7c1519', '#23493b', '#c8a14a', '#5b3a29', '#2f6fb0'];
const STREET = [['#e9eae8', 52], ['#131417', 13], ['#9da2a7', 11], ['#54585d', 7], ['#1f3a68', 4], ['#7c1519', 4], ['#d8d2c2', 4], ['#23493b', 2], ['#5b3a29', 1], ['#355a86', 2]];
let seq = 0;
function pickPaint() { const total = STREET.reduce((a, [, w]) => a + w, 0); let x = ((seq++ * 0.618034) % 1) * total; for (const [c, w] of STREET) if ((x -= w) < 0) return c; return STREET[0][0]; }

// ---------- материалы ----------
const mats = new Set(), paints = new Map(), signMat = {}; let envTex = null, brakeMat = null, headMat = null, opticsMat = null, night = false;
const lit = (m, k = 1) => { m.userData.env = k; m.envMap = envTex; m.envMapIntensity = night && !skyEnv ? 0.12 : k; mats.add(m); return m; };
// отражения улицы: небо, горизонт с домами, асфальт — вместо студийной комнаты
let skyEnv = false; // отражается настоящее небо мира, а не студия
export function setAutoEnv(e) { skyEnv = true; envTex = e; for (const m of mats) { m.envMap = e; m.needsUpdate = true; } }
export function autoEnv(renderer) {
  skyEnv = false;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), s = g.createLinearGradient(0, 0, 0, 262); [[0, '#3f73b5'], [0.55, '#8db7de'], [1, '#e6eef2']].forEach((q) => s.addColorStop(...q)); g.fillStyle = s; g.fillRect(0, 0, 1024, 262);
  const r = g.createLinearGradient(0, 256, 0, 512); [[0, '#77756f'], [0.25, '#4b4b4b'], [1, '#333']].forEach((q) => r.addColorStop(...q)); g.fillStyle = r; g.fillRect(0, 256, 1024, 256);
  let x = 0, i = 0; while (x < 1024) { const w = 18 + ((i * 37) % 46), t = 8 + ((i * 53) % 34); g.fillStyle = ['#a89f90', '#8d8a85', '#c0b7a5', '#4d6144', '#55694a'][i % 5]; g.fillRect(x, 258 - t, w, t); x += w + ((i * 13) % 14); i++; }
  g.filter = 'blur(6px)'; g.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < 12; k++) { g.beginPath(); g.ellipse((k * 191) % 1024, 60 + ((k * 47) % 130), 70 + ((k * 29) % 70), 10 + (k % 4) * 4, 0, 0, 7); g.fill(); } g.filter = 'none';
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.PMREMGenerator(renderer), e = pm.fromEquirectangular(t).texture; pm.dispose(); t.dispose(); envTex = e; for (const m of mats) { m.envMap = e; m.needsUpdate = true; } return e;
}
// цвет кузова меняется только там, где краска (карта m: r — краска, g — шероховатость, b — металл); пластик, хром и швы остаются своими
function paintMat(K, color) {
  const id = K.id + color; if (paints.has(id)) { const m = paints.get(id); paints.delete(id); paints.set(id, m); return m; }
  if (paints.size > 80) { const [k, m] = paints.entries().next().value; paints.delete(k); mats.delete(m); }
  const lum = new THREE.Color(color).getHSL({}).l, m = lit(new THREE.MeshPhysicalMaterial({ map: K.c, roughnessMap: K.m, metalnessMap: K.m, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04, side: K.two ? THREE.DoubleSide : THREE.FrontSide }));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPaint: { value: new THREE.Color(color) }, uMetal: { value: lum > 0.8 || lum < 0.12 ? 0.05 : 0.45 }, uStripe: { value: ALL[K.id].stripe ? 1 : 0 } });
    sh.vertexShader = 'varying vec3 vL;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position;');
    sh.fragmentShader = 'varying vec3 vL; uniform vec3 uPaint; uniform float uMetal, uStripe; float kP;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        kP = texture2D(roughnessMap, vRoughnessMapUv).r; { vec3 p = uPaint; if (uStripe > 0.5 && abs(vL.y - 0.66) < 0.1) p = vec3(0.008, 0.045, 0.27); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * p, kP); }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, uMetal, kP);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= kP;');
  };
  m.customProgramCacheKey = () => 'auto3-paint'; paints.set(id, m); return m;
}
const glassMats = {}; const glassMat = (a) => (glassMats[a] ??= lit(new THREE.MeshPhysicalMaterial({ color: '#07090b', roughness: 0.03, metalness: 0, transparent: true, opacity: a, depthWrite: false, side: THREE.DoubleSide }), 1.4));
const lampMat = (map) => { const m = lit(new THREE.MeshStandardMaterial({ map, roughness: 0.12, metalness: 0, emissive: '#fff', emissiveMap: map, emissiveIntensity: night ? 1.9 : 0.12 })); m.userData.lamp = 1; return m; };
// Включить фары и фонари (вызывается миром, когда темнеет)
export function setAutoLights(dark, glare = dark) { night = !!glare; if (headMat) headMat.visible = night; for (const m of mats) { m.envMapIntensity = dark && !skyEnv ? 0.12 : m.userData.env; if (m.userData.lamp) m.emissiveIntensity = dark ? 1.9 : 0.12; } for (const k in signMat) signMat[k].emissiveIntensity = dark ? 0.9 : 0.15; }
function sign(text, bg, fg, w = 256, h = 64) {
  if (signMat[text]) return signMat[text]; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = `bold ${h * 0.7}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * 0.54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (signMat[text] = new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.15, roughness: 0.4 }));
}
// номера вымышленные: региона 00 не бывает
const plates = []; function plate() {
  if (plates.length >= 14) return plates[Math.floor(Math.random() * 14)]; const c = document.createElement('canvas'); c.width = 416; c.height = 90; const g = c.getContext('2d'); g.fillStyle = '#f3f4f2'; g.fillRect(0, 0, 416, 90); g.strokeStyle = '#17191b'; g.lineWidth = 5; g.strokeRect(4, 4, 408, 82); g.beginPath(); g.moveTo(88, 4); g.lineTo(88, 86); g.stroke(); g.fillStyle = '#15171a'; g.font = 'bold 60px "Arial Narrow", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('00', 46, 49); g.fillText(`L ${100 + Math.floor(Math.random() * 899)} CL`, 222, 49, 248);
  [['#1e9bd7', 0], ['#ffffff', 8], ['#1f9d4c', 16]].forEach(([q, y]) => { g.fillStyle = q; g.fillRect(358, 17 + y, 42, 8); }); g.fillStyle = '#c62828'; g.fillRect(358, 24, 42, 1.5); g.fillRect(358, 32, 42, 1.5); g.fillStyle = '#15171a'; g.font = 'bold 25px "Arial Narrow", system-ui, sans-serif'; g.fillText('UZ', 379, 62);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }); plates.push(m); return m;
}

// ---------- загрузка ----------
const DIR = new URL('./autos/', import.meta.url).href, kits = new Map(), texs = new Map(); let info = null;
const tex = (name, srgb) => { if (!texs.has(name)) texs.set(name, new Promise((ok, no) => new THREE.TextureLoader().load(DIR + name + '.webp', (t) => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; ok(t); }, undefined, no))); return texs.get(name); };
const need = async (r) => { if (!r.ok) throw new Error('машина: ' + r.status); return r; };
async function load(id) {
  info ??= fetch(DIR + 'cars.json').then(need).then((r) => r.json()); const own = id === 'yukchi' || !!SPECS[id]?.own, pack = !own && !(id in WORK);
  const [D, buf, c, m, op, wc, wm] = await Promise.all([info, fetch(DIR + id + '.bin').then(need).then((r) => r.arrayBuffer()), tex(id + '-c', true), tex(id + '-m'), own ? null : tex('optics', true), pack ? tex(id + '-wc', true) : null, pack ? tex(id + '-wm') : null]);
  const I = D[id], P = {}; let o = 0; P.wheels = [];
  for (const q of I.mesh) { // точки и uv — 16 бит, нормали — 8 бит
    const n = q.n, p = new Uint16Array(buf, o, n * 3); o += n * 6; const u = new Uint16Array(buf, o, n * 2); o += n * 4; const nr = new Int8Array(buf, o, n * 3); o += n * 3; o += o % 2; const ix = new Uint16Array(buf, o, q.i); o += q.i * 2; o += (4 - (o % 4)) % 4;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), g = new THREE.BufferGeometry(); for (let i = 0; i < pos.length; i++) pos[i] = q.a[i % 3] + (p[i] / 65535) * q.e; for (let i = 0; i < uv.length; i++) uv[i] = q.va[i % 2] + (u[i] / 65535) * q.ve;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nr.slice(), 3, true)); g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); g.computeBoundingSphere(); if (q.k === 'wheel') P.wheels.push({ g, at: q.at }); else P[q.k] = g;
  }
  return { id, I, P, c, m, two: own, lamp: own ? lampMat(c) : (opticsMat ??= lampMat(op)), rim: pack ? lit(new THREE.MeshStandardMaterial({ map: wc, roughnessMap: wm, metalnessMap: wm, roughness: 1, metalness: 1 })) : null };
}
function kit(id) { let k = kits.get(id); if (!k) { k = { now: null, p: null }; k.p = load(id).then((v) => (k.now = v), (e) => { kits.delete(id); throw e; }); kits.set(id, k); } return k; }
// дождаться моделей заранее (снимки, проверки)
export const autosReady = (ids = Object.keys(ALL)) => Promise.all(ids.map((id) => kit(ALIAS[id] || id).p));

// ---------- сборка ----------
export const autoShape = (id) => { const { S, F } = cabinShape(id), q = SPECS[id] || SPECS.lochin; return { S: { ...S, name: q.name, vmax: q.vmax, acc: q.acc }, F }; }; // для салона
const plateG = new THREE.PlaneGeometry(0.52, 0.112), glowG = new THREE.PlaneGeometry(0.62, 0.34), box = (w, h, d) => new THREE.BoxGeometry(w, h, d); let taxiG = null, barG = null;
const at = (tab, y) => { const L = Object.entries(tab).map(([a, b]) => [+a, b]).sort((a, b) => a[0] - b[0]); let i = 0; while (i < L.length - 2 && y > L[i + 1][0]) i++; const t = Math.max(0, Math.min(1, (y - L[i][0]) / (L[i + 1][0] - L[i][0]))); return L[i][1].map((v, n) => v + (L[i + 1][1][n] - v) * t); };
const halo = (...c) => { const q = document.createElement('canvas'); q.width = q.height = 64; const x = q.getContext('2d'), r = x.createRadialGradient(32, 32, 2, 32, 32, 32); c.forEach((v, i) => r.addColorStop([0, 0.35, 1][i], v)); x.fillStyle = r; x.fillRect(0, 0, 64, 64); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(q), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); };
const glow = () => (brakeMat ??= halo('rgba(255,70,50,1)', 'rgba(255,20,15,.55)', 'rgba(255,0,0,0)')), beam = () => { if (!headMat) { headMat = halo('rgba(255,250,235,1)', 'rgba(255,236,200,.42)', 'rgba(255,220,170,0)'); headMat.visible = night; } return headMat; };
let turnMat = null; const amber = () => (turnMat ??= halo('rgba(255,186,40,1)', 'rgba(255,130,0,.6)', 'rgba(255,110,0,0)'));
function fill(g, K, color, far) {
  const { P, I } = K, S = ALL[K.id], k = S.k, u = g.userData, paint = paintMat(K, color), lod = new THREE.LOD(), near = new THREE.Group(), lo = new THREE.Group(), gl = glassMat(S.g || 0.8);
  const add = (to, geo, m, cast = true) => { const q = new THREE.Mesh(geo, m); q.castShadow = cast; q.receiveShadow = true; to.add(q); return q; };
  const hull = new THREE.Group(); near.add(hull); add(hull, P.body, paint); add(hull, P.optics, K.lamp, false); add(hull, P.glass, gl, !S.g).renderOrder = 1; u.hull = hull;
  P.wheels.forEach((w, i) => { const q = u.wheels[i] || (u.wheels[i] = new THREE.Group()); q.rotation.order = 'YXZ'; q.position.fromArray(w.at); add(q, w.g, K.rim || paint); near.add(q); });
  add(lo, P.lo, paint); add(lo, P.wlo, K.rim || paint, false); add(lo, P.optics, K.lamp, false); add(lo, P.glass, gl, false);
  const pm = plate(), [f, r] = S.py.map((y) => y / k), p1 = new THREE.Mesh(plateG, pm), p2 = new THREE.Mesh(plateG, pm); p1.position.set(0, f, at(I.plate, f)[0] + 0.012); p2.position.set(0, r, at(I.plate, r)[1] - 0.012); p2.rotation.y = Math.PI; p1.scale.setScalar(1 / k); p2.scale.setScalar(1 / k); hull.add(p1, p2);
  if (u.livery) { const z = Math.max(I.glass[0] * 0.3 + I.glass[1] * 0.7 - 0.75, I.glass[0] + 0.3), top = Math.max(...I.prof.filter((q) => Math.abs(q[0] - z) < 0.16).map((q) => q[1])); // знак на крыше
    if (u.livery === 'taxi') { const t = add(hull, (taxiG ??= box(0.42, 0.13, 0.15)), sign('TAXI', '#f2c230', '#111')); if (S.sign) { t.position.set(0, S.sign[1], S.sign[0]); t.scale.set(1.35, 1.1, 1.2); } else t.position.set(0, top + 0.06, z); lo.add(t.clone()); }
    else for (const [x, c] of [[-0.29, '#b3141a'], [0.29, '#1738c4']]) { const t = add(hull, (barG ??= box(0.55, 0.085, 0.2)), sign(c === '#1738c4' ? ' ' : '  ', c, c, 8, 8)); t.position.set(x, top + 0.04, z); } }
  for (const [i, b] of u.brake.children.entries()) { b.position.set((i ? 1 : -1) * (I.tail[0] - 0.14) * k, I.tail[1] * k, (I.tail[2] - 0.03) * k); }
  for (const s of [-1, 1]) { const q = new THREE.Mesh(glowG, beam()); q.raycast = () => {}; q.position.set(s * I.head[0], I.head[1], I.head[2] + 0.03); q.scale.set(1.1, 1.6, 1); hull.add(q); lo.add(q.clone()); } // свет фар ночью
  for (const [n, s] of [[0, 1], [1, -1]]) { const G = new THREE.Group(); for (const [p, back] of [[I.head, 0], [I.tail, 1]]) { const q = new THREE.Mesh(glowG, amber()); q.raycast = () => {}; q.position.set(s * (p[0] + 0.05) * k, p[1] * k, (p[2] + (back ? -0.05 : 0.05)) * k); q.rotation.y = back ? Math.PI : 0; q.scale.set(0.8, 1.2, 1); G.add(q); } G.visible = false; u.turn[n] = G; g.add(G); } // поворотники: левый, правый
  lod.addLevel(near, 0); lod.addLevel(lo, far, 0.08); lod.scale.setScalar(k); g.add(lod); u.ready = true;
}
// Новая машина. opts.hi — своя (подробный вид дольше), opts.livery — 'taxi' | 'police' (знак на крыше). Пока модель грузится, группа пустая.
export function makeAuto(name, color = null, opts = {}) {
  const id = ALL[name] ? name : ALIAS[name] || 'lochin', S = ALL[id], g = new THREE.Group(), K = kit(id), c = color || (S.color ? S.color[seq++ % S.color.length] : pickPaint());
  const brake = new THREE.Group(), wheels = [0, 1, 2, 3].map(() => new THREE.Group()); for (const s of [-1, 1]) { const b = new THREE.Mesh(glowG, glow()); b.rotation.y = Math.PI; b.raycast = () => {}; brake.add(b); void s; } brake.visible = false; g.add(brake);
  Object.assign(g.userData, { wheels, front: wheels.slice(0, 2), wheelR: S.R, paint: '#' + new THREE.Color(c).getHexString(), auto: id, name: S.name, brake, turn: [], lean: [0, 0], spec: S, livery: opts.livery || (id === 'taxi' ? 'taxi' : ''), ready: false });
  if (K.now) fill(g, K.now, c, opts.hi ? 90 : 45); else K.p.then((k) => fill(g, k, c, opts.hi ? 90 : 45), (e) => console.warn(e.message)); return g;
}
// Кузов живёт на подвеске: при торможении клюёт носом, в повороте кренится наружу. acc — разгон м/с², lat — к правому борту, м/с²
export function autoLean(g, acc, lat, dt) {
  const u = g.userData, L = u.lean; if (!L) return; const k = u.spec.H > 2 ? 0.004 : u.spec.H > 1.6 ? 0.0062 : 0.0045, m = (v, a) => Math.max(-a, Math.min(a, v)), f = 1 - Math.exp(-dt * 6); L[0] += (m(-acc * k, 0.042) - L[0]) * f; L[1] += (m(lat * k * 1.3, 0.055) - L[1]) * f;
  if (u.hull) { u.hull.rotation.x = L[0]; u.hull.rotation.z = L[1]; }
}
// поворотники: −1 — левый, 1 — правый, 2 — аварийка, 0 — выключены; t — секунды
export function autoSignal(g, side, t) { const T = g.userData.turn; if (!T?.length) return; const on = t % 0.72 < 0.4; T[0].visible = on && (side === -1 || side === 2); T[1].visible = on && (side === 1 || side === 2); }
// своя машина из гаража — выбор хранится только в этом браузере
export function savedCar() { try { const c = JSON.parse(localStorage.getItem('pb_car')); if (c && SPECS[c.id]) return { id: c.id, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null }; } catch { /* ещё не выбирали */ } return { id: 'lochin', color: null }; }
export function saveCar(id, color) { try { localStorage.setItem('pb_car', JSON.stringify({ id, color })); } catch { /* нет места */ } }
