// Детали конструктора «Мой мир»: геометрия и материалы. Деталь строится от центра своего основания (y = 0),
// мир ставит её на этаж и поворачивает. Каталог и размеры — public/parts.js (window.Parts).
import * as THREE from './vendor/three/three.module.min.js';

const P = () => window.Parts;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 16) => new THREE.CylinderGeometry(rt, rb, h, s);

// ---------- текстуры материалов (рисуются один раз, серые — красятся цветом детали) ----------
const texCache = {};
function canvasTex(key, draw, repeat = 1) {
  if (!texCache[key]) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    draw(c.getContext('2d'), 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    texCache[key] = t;
  }
  const t = texCache[key].clone(); t.repeat.set(repeat, repeat); t.needsUpdate = true;
  return t;
}
const noise = (g, n, a = 0.08) => { for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * n, Math.random() * n, 2, 2); } };
const TEX = {
  wood: (r) => canvasTex('wood', (g, n) => {
    g.fillStyle = '#e8e2d8'; g.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y += 32) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.06})`; g.fillRect(0, y, n, 32); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, n, 1.5); g.fillRect((y * 7) % n, y, 1.5, 32); }
    for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(0,0,0,.07)'; g.beginPath(); const y = Math.random() * n; g.moveTo(0, y); g.bezierCurveTo(n / 3, y + 4, n / 2, y - 4, n, y + 2); g.stroke(); }
  }, r),
  brick: (r) => canvasTex('brick', (g, n) => {
    g.fillStyle = '#cfc9c0'; g.fillRect(0, 0, n, n);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 4; col++) { const x = col * 64 + (row % 2) * 32, y = row * 32; g.fillStyle = `rgba(255,255,255,${0.75 + Math.random() * 0.25})`; g.fillRect(x + 2, y + 2, 60, 28); }
    noise(g, n, 0.1);
  }, r),
  tile: (r) => canvasTex('tile', (g, n) => { g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i <= n; i += 64) { g.fillRect(i - 1, 0, 2, n); g.fillRect(0, i - 1, n, 2); } noise(g, n, 0.04); }, r),
  stone: (r) => canvasTex('stone', (g, n) => {
    g.fillStyle = '#d9d6d0'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.1})`; g.beginPath(); g.ellipse(Math.random() * n, Math.random() * n, 20 + Math.random() * 30, 14 + Math.random() * 22, Math.random() * 3, 0, Math.PI * 2); g.fill(); }
    noise(g, n, 0.12);
  }, r),
  carpet: (r) => canvasTex('carpet', (g, n) => { g.fillStyle = '#f0f0f0'; g.fillRect(0, 0, n, n); noise(g, n, 0.15); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 10; g.strokeRect(14, 14, n - 28, n - 28); }, r),
  plaster: (r) => canvasTex('plaster', (g, n) => { g.fillStyle = '#f5f5f5'; g.fillRect(0, 0, n, n); noise(g, n, 0.05); }, r),
};
// материалы общие для одинаковых деталей (цвет, отделка, повтор текстуры): в городе тысячи деталей — меньше работы видеокарте
const matCache = new Map();
function material(color, m, { roughness = 0.75, metal = 0, rx = 1, ry = 1 } = {}) {
  const key = `${color}|${m}|${roughness}|${metal}|${rx}|${ry}`;
  if (matCache.has(key)) return matCache.get(key);
  let mat;
  if (m === 'glass') mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false });
  else if (m === 'metal') mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.8 });
  else {
    const map = TEX[m]?.(1) || null;
    if (map) map.repeat.set(rx, ry);
    mat = new THREE.MeshStandardMaterial({ color, map, roughness: m === 'tile' ? 0.35 : m === 'carpet' ? 1 : roughness, metalness: metal });
  }
  matCache.set(key, mat);
  return mat;
}
// много одинаковых мелочей (товары, бутылки, одежда) — одним объектом: [x, y, z, цвет, sx, sy, sz, поворот]
function inst(g, geo, items, { roughness = 0.6, shadow = true } = {}) {
  const im = new THREE.InstancedMesh(geo, material('#ffffff', null, { roughness }), items.length);
  const o = new THREE.Object3D(), col = new THREE.Color();
  items.forEach((it, i) => { o.position.set(it[0], it[1], it[2]); o.scale.set(it[4] || 1, it[5] || 1, it[6] || 1); o.rotation.set(it[8] || 0, it[7] || 0, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.set(it[3])); });
  im.castShadow = shadow; im.receiveShadow = true; g.add(im); return im;
}
// одинаковые «случайные» товары у одной и той же детали
const seeded = (p) => { let s = (Math.round((p?.x || 0) * 31 + (p?.z || 0) * 17 + 7) * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
const GOODS = ['#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#0891b2', '#f97316', '#facc15', '#f8fafc', '#65a30d', '#be123c'];
const FASHION = ['#111827', '#f8fafc', '#1d4ed8', '#be123c', '#a16207', '#15803d', '#f472b6', '#d4d4d8', '#7c2d12', '#0f766e', '#fde68a', '#6d28d9'];
const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
let fridgeGlow = null; // подсветка внутри холодильника
const FRIDGE_GLOW = () => (fridgeGlow ??= new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#bae6fd', emissiveIntensity: 0.45 }));
const wood = () => material('#8a5a3b', 'wood'), dark = () => material('#2b2f36', null, { roughness: 0.4 }), white = () => material('#f4f1ea', null, { roughness: 0.5 });

// ---------- детали ----------
const BUILD = {
  floor: (g, c, m, _, p) => { const w = p?.w || 2, d = p?.d || 2; add(g, box(w, 0.1, d), material(c, m || 'wood', { rx: w / 2, ry: d / 2 }), 0, 0.05, 0); },
  path: (g, c, m) => add(g, box(1, 0.05, 1), material(c, m || 'stone'), 0, 0.025, 0),
  wall: (g, c, m, _, p) => { const w = p?.w || 2; add(g, box(w, 2.8, 0.16), material(c, m || 'plaster', { rx: w / 2 }), 0, 1.4, 0); },
  window: (g, c, m) => {
    const w = material(c, m || 'plaster');
    add(g, box(2, 0.9, 0.16), w, 0, 0.45, 0); add(g, box(2, 0.7, 0.16), w, 0, 2.45, 0);
    for (const x of [-0.725, 0.725]) add(g, box(0.55, 1.2, 0.16), w, x, 1.5, 0);
    add(g, box(0.9, 1.2, 0.03), material('#cfe6ff', 'glass'), 0, 1.5, 0).castShadow = false;
    const fr = material('#f8fafc', null, { roughness: 0.4 });
    add(g, box(0.94, 0.05, 0.2), fr, 0, 0.92, 0); add(g, box(0.05, 1.2, 0.05), fr, 0, 1.5, 0);
  },
  door: (g, c, m) => {
    const w = material(c, m || 'plaster');
    for (const x of [-0.7375, 0.7375]) add(g, box(0.525, 2.8, 0.16), w, x, 1.4, 0);
    add(g, box(0.95, 0.7, 0.16), w, 0, 2.45, 0);
    const hinge = new THREE.Group(); hinge.position.set(-0.47, 0, 0.06); hinge.rotation.y = -1.25; g.add(hinge); // дверь приоткрыта внутрь
    add(hinge, box(0.92, 2.06, 0.05), material('#7a4a2a', 'wood'), 0.46, 1.03, 0);
    add(hinge, new THREE.SphereGeometry(0.035, 10, 8), material('#d4af37', 'metal'), 0.82, 1.0, 0.04);
  },
  railing: (g, c, m) => {
    const r = material(c, m || 'metal');
    if (m === 'glass') add(g, box(2, 0.9, 0.04), r, 0, 0.5, 0);
    else for (let x = -0.95; x <= 0.96; x += 0.38) add(g, box(0.05, 0.95, 0.05), r, x, 0.48, 0);
    add(g, box(2, 0.06, 0.09), material(c, m === 'glass' ? 'metal' : m || 'metal'), 0, 0.98, 0);
  },
  roof: (g, c, m, _, p) => { const w = (p?.w || 2) + 0.02, d = (p?.d || 2) + 0.02; add(g, box(w, 0.18, d), material(c, m || 'tile', { rx: w / 2, ry: d / 2 }), 0, 2.89, 0); },
  roof_slope: (g, c, m) => {
    const s = new THREE.Shape(); s.moveTo(-1, 0); s.lineTo(1, 0); s.lineTo(-1, 1.1); s.closePath(); // поднимается к задней стороне
    const geo = new THREE.ExtrudeGeometry(s, { depth: 2.02, bevelEnabled: false }); geo.translate(0, 0, -1.01); geo.rotateY(Math.PI / 2);
    add(g, geo, material(c, m || 'tile'), 0, 2.8, 0);
  },
  stairs: (g, c, m) => {
    const n = 11, H = P().LEVEL_H, D = 3.2, mat = material(c, m || 'wood');
    for (let i = 0; i < n; i++) { const h = ((i + 1) * H) / n, z = D / 2 - (i + 0.5) * (D / n); add(g, box(1.2, h, D / n + 0.005), mat, 0, h / 2, z); }
  },
  column: (g, c, m) => { const w = material(c, m || 'plaster'); add(g, cyl(0.17, 0.19, 2.5, 20), w, 0, 1.4, 0); add(g, box(0.4, 0.15, 0.4), w, 0, 0.075, 0); add(g, box(0.4, 0.15, 0.4), w, 0, 2.725, 0); },
  bed: (g, c) => {
    add(g, box(1.6, 0.35, 2.1), wood(), 0, 0.175, 0); add(g, box(1.5, 0.2, 2), white(), 0, 0.45, 0.02);
    add(g, box(1.54, 0.08, 1.35), material(c, 'carpet'), 0, 0.58, 0.35);
    for (const x of [-0.38, 0.38]) add(g, box(0.6, 0.12, 0.38), white(), x, 0.6, -0.72);
    add(g, box(1.6, 0.95, 0.08), wood(), 0, 0.48, -1.04);
  },
  sofa: (g, c, _, w = 2) => {
    const f = material(c, 'carpet');
    add(g, box(w, 0.42, 0.9), f, 0, 0.21, 0); add(g, box(w, 0.55, 0.22), f, 0, 0.6, -0.34);
    for (const x of [-(w / 2 - 0.1), w / 2 - 0.1]) add(g, box(0.2, 0.62, 0.9), f, x, 0.31, 0);
    const n = Math.round(w / 0.85); for (let i = 0; i < n; i++) add(g, box((w - 0.45) / n - 0.03, 0.12, 0.62), material(c, 'carpet'), -w / 2 + 0.22 + ((w - 0.45) / n) * (i + 0.5), 0.48, 0.08);
  },
  armchair: (g, c) => BUILD.sofa(g, c, null, 0.9),
  table: (g, c) => { const w = material(c, 'wood'); add(g, box(1.4, 0.06, 0.9), w, 0, 0.72, 0); for (const [x, z] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) add(g, box(0.06, 0.7, 0.06), w, x, 0.35, z); },
  chair: (g, c) => { const w = material(c, 'wood'); add(g, box(0.46, 0.05, 0.46), w, 0, 0.46, 0); add(g, box(0.46, 0.45, 0.05), w, 0, 0.7, -0.2); for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) add(g, box(0.04, 0.45, 0.04), w, x, 0.22, z); },
  desk: (g, c) => {
    const w = material(c, null, { roughness: 0.5 });
    add(g, box(1.4, 0.05, 0.7), w, 0, 0.74, 0); for (const x of [-0.66, 0.66]) add(g, box(0.05, 0.72, 0.66), w, x, 0.36, 0);
    add(g, box(0.62, 0.38, 0.03), new THREE.MeshStandardMaterial({ color: '#0b1220', emissive: '#1d4ed8', emissiveIntensity: 0.35, roughness: 0.2 }), 0, 1.07, -0.2);
    add(g, box(0.06, 0.18, 0.06), dark(), 0, 0.85, -0.22); add(g, box(0.45, 0.02, 0.15), dark(), 0, 0.77, 0.1);
  },
  shelf: (g, c) => {
    const w = material(c, 'wood');
    add(g, box(1.2, 1.9, 0.03), w, 0, 0.95, -0.16); for (const x of [-0.585, 0.585]) add(g, box(0.03, 1.9, 0.35), w, x, 0.95, 0);
    const cols = ['#b91c1c', '#1d4ed8', '#047857', '#ca8a04', '#7c3aed', '#be185d', '#0f766e'];
    for (let s = 0; s < 5; s++) {
      const y = 0.02 + s * 0.46; add(g, box(1.17, 0.03, 0.33), w, 0, y, 0);
      if (s === 4) continue;
      let x = -0.54; while (x < 0.5) { const bw = 0.04 + Math.random() * 0.05, bh = 0.24 + Math.random() * 0.12; add(g, box(bw, bh, 0.24), material(cols[Math.floor(Math.random() * cols.length)], null, { roughness: 0.7 }), x + bw / 2, y + bh / 2 + 0.015, 0.02); x += bw + 0.008; }
    }
  },
  tv: (g, c) => { add(g, box(1.5, 0.45, 0.45), material(c, 'wood'), 0, 0.225, 0); add(g, box(1.3, 0.76, 0.05), material('#0a0a0a', null, { roughness: 0.15 }), 0, 0.95, -0.05); add(g, box(0.1, 0.12, 0.06), dark(), 0, 0.51, -0.05); },
  kitchen: (g, c) => {
    add(g, box(2, 0.86, 0.6), material(c, null, { roughness: 0.5 }), 0, 0.43, 0); add(g, box(2.02, 0.05, 0.65), material('#3f3f46', 'stone'), 0, 0.885, 0);
    for (const x of [-0.5, 0, 0.5]) add(g, box(0.02, 0.7, 0.01), dark(), x, 0.42, 0.305);
    add(g, box(0.5, 0.02, 0.4), material('#9ca3af', 'metal'), 0.55, 0.915, 0); for (const [x, z] of [[-0.75, -0.1], [-0.45, -0.1], [-0.75, 0.15], [-0.45, 0.15]]) add(g, cyl(0.09, 0.09, 0.012, 20), dark(), x, 0.915, z);
  },
  fridge: (g, c) => { add(g, box(0.7, 1.85, 0.7), material(c, null, { roughness: 0.25, metal: 0.3 }), 0, 0.925, 0); add(g, box(0.71, 0.01, 0.71), dark(), 0, 1.2, 0); add(g, box(0.03, 0.4, 0.04), material('#9ca3af', 'metal'), 0.28, 1.45, 0.37); },
  rug: (g, c) => add(g, box(2, 0.02, 1.4), material(c, 'carpet'), 0, 0.01, 0),
  plant: (g, c) => {
    add(g, cyl(0.2, 0.15, 0.4, 16), material(c, null, { roughness: 0.8 }), 0, 0.2, 0);
    const leaf = material('#3f8f3a', null, { roughness: 0.8 });
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const l = add(g, new THREE.SphereGeometry(0.17, 10, 8), leaf, Math.cos(a) * 0.12, 0.6 + (i % 3) * 0.14, Math.sin(a) * 0.12); l.scale.y = 1.6; }
  },
  hedge: (g, c) => add(g, box(2, 1.2, 0.6), material(c, 'stone', { roughness: 1 }), 0, 0.6, 0),
  flowerbed: (g, c) => {
    add(g, box(2, 0.3, 1), material(c, 'stone'), 0, 0.15, 0); add(g, box(1.85, 0.06, 0.85), material('#4a2f1d', null, { roughness: 1 }), 0, 0.3, 0);
    const cols = ['#e11d48', '#f59e0b', '#a855f7', '#f8fafc', '#ec4899'];
    for (let i = 0; i < 14; i++) { const x = -0.8 + (i % 7) * 0.27, z = i < 7 ? -0.2 : 0.2; add(g, cyl(0.01, 0.01, 0.2), material('#15803d'), x, 0.42, z); add(g, new THREE.SphereGeometry(0.06, 8, 6), material(cols[i % cols.length], null, { roughness: 0.6 }), x, 0.54, z); }
  },
  pool: (g, c) => {
    const rim = material(c, 'tile');
    add(g, box(4, 0.25, 0.2), rim, 0, 0.125, -0.9); add(g, box(4, 0.25, 0.2), rim, 0, 0.125, 0.9); add(g, box(0.2, 0.25, 2), rim, -1.9, 0.125, 0); add(g, box(0.2, 0.25, 2), rim, 1.9, 0.125, 0);
    add(g, box(3.6, 0.05, 1.6), material('#7dd3fc', 'tile'), 0, 0.03, 0);
    const water = add(g, box(3.6, 0.02, 1.6), new THREE.MeshPhysicalMaterial({ color: '#38bdf8', transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.1, clearcoat: 1 }), 0, 0.2, 0);
    water.castShadow = false;
  },
  bench: (g, c) => { const w = material(c, 'wood'); for (const z of [-0.18, 0, 0.18]) add(g, box(1.6, 0.04, 0.14), w, 0, 0.45, z); add(g, box(1.6, 0.3, 0.04), w, 0, 0.72, -0.26); for (const x of [-0.7, 0.7]) add(g, box(0.06, 0.45, 0.5), dark(), x, 0.225, 0); },
  lamp: (g, c) => { add(g, cyl(0.15, 0.17, 0.04, 16), dark(), 0, 0.02, 0); add(g, cyl(0.015, 0.015, 1.4, 8), dark(), 0, 0.72, 0); const sh = add(g, new THREE.ConeGeometry(0.22, 0.28, 20, 1, true), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0, side: THREE.DoubleSide, roughness: 0.8 }), 0, 1.45, 0); sh.userData.glow = true; g.userData.lightAt = new THREE.Vector3(0, 1.35, 0); },
  lamp_post: (g, c) => { add(g, cyl(0.06, 0.08, 3, 10), material('#2b2f3a', 'metal'), 0, 1.5, 0); const h = add(g, new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0 }), 0, 3.1, 0); h.userData.glow = true; g.userData.lightAt = new THREE.Vector3(0, 3, 0); },

  // ---- святыни: купол, минарет, колокольня ----
  dome: (g, c, m, _, p) => { // барабан и купол над крышей (поверх 2,98 м), сверху — навершие с полумесяцем
    const r = ((p?.w || 6) / 2) * 0.92, gold = material('#d4a72c', 'metal'), y0 = 2.98;
    add(g, cyl(r, r, 0.9, 40), material('#e7c9a0', 'brick'), 0, y0 + 0.45, 0);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; add(g, box(0.35, 0.5, 0.05), material('#1e3a8a', null, { roughness: 0.4 }), Math.sin(a) * (r + 0.01), y0 + 0.5, Math.cos(a) * (r + 0.01)).rotation.y = a; }
    const d = add(g, new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), material(c, m || 'tile'), 0, y0 + 0.9, 0); d.scale.y = 1.25;
    const top = y0 + 0.9 + r * 1.25;
    add(g, cyl(0.06, 0.08, 0.9, 10), gold, 0, top + 0.45, 0); add(g, new THREE.SphereGeometry(0.16, 16, 12), gold, 0, top + 0.6, 0);
    const cr = add(g, new THREE.TorusGeometry(0.3, 0.06, 8, 24, Math.PI * 1.45), gold, 0, top + 1.15, 0); cr.rotation.z = Math.PI * 0.27;
  },
  minaret: (g, c, m) => { // ствол с бирюзовыми поясами, балкон муэдзина с фонарём, маленький купол
    const w = material(c, m || 'brick'), blue = material('#0e9fb3', 'tile'), gold = material('#d4a72c', 'metal');
    add(g, box(2, 1, 2), w, 0, 0.5, 0); add(g, cyl(0.78, 0.95, 12, 28), w, 0, 7, 0);
    for (const y of [4, 8, 11.6]) add(g, cyl(0.84, 0.86, 0.45, 28), blue, 0, y, 0);
    add(g, cyl(1.25, 0.9, 0.35, 28), w, 0, 13.2, 0);
    const rail = add(g, new THREE.TorusGeometry(1.2, 0.05, 6, 32), gold, 0, 13.85, 0); rail.rotation.x = Math.PI / 2;
    add(g, cyl(0.6, 0.62, 1.6, 24), w, 0, 14.2, 0);
    const lantern = add(g, cyl(0.45, 0.45, 0.6, 16), new THREE.MeshStandardMaterial({ color: '#fde68a', emissive: '#fbbf24', emissiveIntensity: 0 }), 0, 13.7, 0); lantern.userData.glow = true;
    const d = add(g, new THREE.SphereGeometry(0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), blue, 0, 15, 0); d.scale.y = 1.3;
    add(g, cyl(0.04, 0.05, 0.8, 8), gold, 0, 16.2, 0);
    const cr = add(g, new THREE.TorusGeometry(0.2, 0.04, 8, 20, Math.PI * 1.45), gold, 0, 16.75, 0); cr.rotation.z = Math.PI * 0.27;
    g.userData.lightAt = new THREE.Vector3(0, 13.6, 0);
  },
  bell_tower: (g, c, m) => { // башня, звонница с колоколом; сверху — луковица с крестом (m = 'metal') или шпиль
    const w = material(c, 'plaster'), gold = material('#d4a72c', 'metal');
    add(g, box(3, 9, 3), w, 0, 4.5, 0);
    for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) add(g, box(0.4, 2.2, 0.4), w, x, 10.1, z);
    add(g, box(3.1, 0.3, 3.1), w, 0, 11.35, 0);
    const pts = [[0, 0], [0.55, 0], [0.62, 0.15], [0.5, 0.5], [0.36, 0.9], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
    add(g, new THREE.LatheGeometry(pts, 24), gold, 0, 9.4, 0).rotation.x = Math.PI; // колокол раструбом вниз
    add(g, new THREE.SphereGeometry(0.12, 10, 8), gold, 0, 9.35, 0);
    if (m === 'stone') { const sp = add(g, new THREE.ConeGeometry(2.1, 4.5, 4), material('#334155', 'metal'), 0, 13.75, 0); sp.rotation.y = Math.PI / 4; }
    else {
      const on = [[0, 0], [1.1, 0], [1.45, 0.6], [1.35, 1.3], [0.9, 1.9], [0.35, 2.4], [0.08, 2.85], [0, 3.05]].map(([x, y]) => new THREE.Vector2(x, y));
      add(g, cyl(1.1, 1.2, 0.8, 24), w, 0, 11.9, 0);
      add(g, new THREE.LatheGeometry(on, 32), gold, 0, 12.3, 0);
      add(g, box(0.08, 1.1, 0.08), gold, 0, 15.9, 0); add(g, box(0.6, 0.08, 0.08), gold, 0, 16.15, 0); add(g, box(0.4, 0.07, 0.07), gold, 0, 15.75, 0).rotation.z = -0.35;
    }
  },

  // ---- магазин ----
  store_shelf: (g, c, _, __, p) => { // двусторонний стеллаж: товары с обеих сторон
    const R = seeded(p);
    add(g, box(2, 0.12, 0.9), material('#475569'), 0, 0.06, 0); add(g, box(2, 1.7, 0.05), material(c, null, { roughness: 0.5 }), 0, 0.95, 0);
    for (const x of [-0.98, 0.98]) add(g, box(0.04, 1.8, 0.9), material(c, null, { roughness: 0.5 }), x, 0.9, 0);
    const boards = [], goods = [];
    for (const side of [-1, 1]) for (const y of [0.15, 0.55, 0.95, 1.35]) {
      boards.push([0, y, side * 0.24, '#cbd5e1', 1.92, 1, 1]);
      let x = -0.9; while (x < 0.86) { const w = 0.1 + R() * 0.1, h = 0.16 + R() * 0.18; if (x + w > 0.92) break; goods.push([x + w / 2, y + 0.015 + h / 2, side * 0.27, GOODS[Math.floor(R() * GOODS.length)], w - 0.015, h, 0.3]); x += w; }
    }
    inst(g, box(1, 0.03, 0.42), boards, { roughness: 0.4 }); inst(g, box(1, 1, 1), goods, { roughness: 0.55 });
  },
  fridge_case: (g, c, _, __, p) => {
    const R = seeded(p), body = material(c, null, { roughness: 0.3, metal: 0.2 });
    add(g, box(2, 2, 0.06), body, 0, 1, -0.37); for (const x of [-0.97, 0.97]) add(g, box(0.06, 2, 0.8), body, x, 1, 0);
    add(g, box(2, 0.12, 0.8), body, 0, 1.94, 0); add(g, box(2, 0.25, 0.8), body, 0, 0.125, 0);
    add(g, box(1.88, 1.6, 0.02), FRIDGE_GLOW(), 0, 1.05, -0.33).castShadow = false;
    const shelves = [], bottles = [];
    for (const y of [0.3, 0.72, 1.14, 1.56]) {
      shelves.push([0, y, -0.02, '#e2e8f0', 1, 1, 1]);
      const col = ['#dc2626', '#16a34a', '#f97316', '#2563eb', '#f8fafc', '#facc15'][Math.floor(R() * 6)];
      for (let x = -0.86; x <= 0.87; x += 0.115) for (const z of [-0.2, 0.05]) bottles.push([x, y + 0.13, z, R() < 0.8 ? col : GOODS[Math.floor(R() * GOODS.length)], 1, 0.85 + R() * 0.3, 1]);
    }
    inst(g, box(1.88, 0.02, 0.6), shelves, { roughness: 0.3 }); inst(g, cyl(0.035, 0.035, 0.24, 8), bottles, { roughness: 0.25 });
    add(g, box(1.9, 1.62, 0.02), material('#e0f2fe', 'glass'), 0, 1.05, 0.38).castShadow = false;
    add(g, box(1.9, 0.07, 0.02), new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0ea5e9', emissiveIntensity: 0.8 }), 0, 1.89, 0.395);
  },
  clothes_rack: (g, c, _, __, p) => {
    const R = seeded(p), mtl = material(c, 'metal');
    for (const x of [-0.75, 0.75]) { add(g, box(0.06, 0.03, 0.6), mtl, x, 0.015, 0); add(g, cyl(0.015, 0.015, 1.5, 8), mtl, x, 0.75, 0); }
    const bar = add(g, cyl(0.015, 0.015, 1.56, 8), mtl, 0, 1.5, 0); bar.rotation.z = Math.PI / 2;
    const items = [];
    for (let x = -0.64; x <= 0.65; x += 0.16) { const h = 0.7 + R() * 0.35; items.push([x, 1.46 - h / 2, 0, FASHION[Math.floor(R() * FASHION.length)], 1, h, 1]); }
    inst(g, box(0.05, 1, 0.46), items, { roughness: 0.9 });
  },
  checkout: (g, c) => {
    add(g, box(0.9, 0.85, 2), material(c, null, { roughness: 0.5 }), 0, 0.425, 0);
    add(g, box(0.5, 0.04, 1.3), material('#111827', null, { roughness: 0.9 }), -0.1, 0.87, -0.3);
    add(g, box(0.3, 0.22, 0.3), dark(), 0.22, 0.96, 0.6);
    const scr = add(g, box(0.3, 0.2, 0.02), new THREE.MeshStandardMaterial({ color: '#0b1220', emissive: '#2563eb', emissiveIntensity: 0.5 }), 0.22, 1.2, 0.6); scr.rotation.y = -Math.PI / 2;
    add(g, box(0.2, 0.01, 0.2), new THREE.MeshStandardMaterial({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 0.6 }), -0.1, 0.9, 0.35);
    add(g, cyl(0.03, 0.03, 1.2, 8), material('#94a3b8', 'metal'), 0.4, 1.45, 0.95);
    const num = add(g, box(0.28, 0.22, 0.04), new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#22c55e', emissiveIntensity: 0.4 }), 0.4, 2.1, 0.95); num.rotation.y = Math.PI / 2;
  },
  produce: (g, c, _, __, p) => {
    const R = seeded(p), w = material(c, 'wood');
    add(g, box(1.6, 0.7, 1), w, 0, 0.35, 0);
    const fruit = [], kinds = [['#dc2626', 0.05], ['#f97316', 0.05], ['#facc15', 0.045], ['#65a30d', 0.05], ['#7c3aed', 0.035], ['#16a34a', 0.07]];
    [-0.53, 0, 0.53].forEach((x0) => {
      const crate = add(g, box(0.5, 0.12, 0.9), w, x0, 0.8, 0); crate.rotation.x = 0.25;
      const [col, r] = kinds[Math.floor(R() * kinds.length)];
      for (let i = 0; i < 24; i++) { const x = x0 - 0.2 + (i % 4) * 0.13 + R() * 0.02, z = -0.38 + Math.floor(i / 4) * 0.15; fruit.push([x, 0.9 - z * 0.25 + r - 0.04, z, col, r / 0.05, r / 0.05, r / 0.05]); }
    });
    inst(g, new THREE.SphereGeometry(0.05, 10, 8), fruit, { roughness: 0.45 });
  },
  mannequin: (g, c) => {
    const plast = material('#f5f5f4', null, { roughness: 0.35 });
    add(g, cyl(0.22, 0.22, 0.03, 20), dark(), 0, 0.015, 0); add(g, cyl(0.02, 0.02, 0.6, 8), dark(), 0, 0.3, 0);
    add(g, new THREE.ConeGeometry(0.3, 0.85, 20), material(c, 'carpet'), 0, 0.95, 0);
    add(g, cyl(0.11, 0.15, 0.45, 16), material(c, 'carpet'), 0, 1.45, 0);
    add(g, cyl(0.04, 0.05, 0.1, 10), plast, 0, 1.72, 0); add(g, new THREE.SphereGeometry(0.1, 16, 12), plast, 0, 1.84, 0);
    for (const x of [-0.17, 0.17]) { const a = add(g, cyl(0.035, 0.03, 0.55, 8), plast, x, 1.38, 0); a.rotation.z = x > 0 ? 0.15 : -0.15; }
  },
};

// Деталь целиком: группа с центром основания в нуле. instance(name, opts) — загрузчик моделей из мира.
export async function makePart(p, instance) {
  const def = P().PARTS[p.t];
  const g = new THREE.Group();
  if (def.model) {
    const { object } = await instance(def.model, { height: def.h });
    g.add(object);
    if (p.t === 'campfire') g.userData.lightAt = new THREE.Vector3(0, 0.5, 0);
  } else BUILD[p.t]?.(g, p.c || def.color, p.m || null, undefined, p);
  g.userData.part = p;
  return g;
}
// Призрак детали при постройке: полупрозрачный, зелёный — можно ставить, красный — нельзя
export function ghostify(g, ok = true) {
  g.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    if (!o.userData.ghostMat) o.userData.ghostMat = new THREE.MeshBasicMaterial({ color: ok ? '#22c55e' : '#ef4444', transparent: true, opacity: 0.45, depthWrite: false });
    o.userData.ghostMat.color.set(ok ? '#22c55e' : '#ef4444');
    o.material = o.userData.ghostMat;
  });
  return g;
}
