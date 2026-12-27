// Деревья и кусты без «гранёной» мультяшности: ствол с ветками, пышная крона из комков листвы,
// ели ярусами с опущенными лапами. Строятся кодом (без загрузки моделей), несколько вариантов на вид —
// геометрия общая, поэтому сотня деревьев стоит как десяток.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries, mergeVertices } from './vendor/three/BufferGeometryUtils.js';

// ---------- шум ----------
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hash(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash(xi + dx, yi + dy, zi + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const fbm = (x, y, z) => vnoise(x, y, z) * 0.6 + vnoise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3, z * 4.3) * 0.1;

// ---------- текстуры (рисуются один раз) ----------
const tex = {};
function canvasTex(key, size, draw) {
  if (tex[key]) return tex[key];
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (tex[key] = t);
}
// листва: светлая основа, много мелких листьев разных оттенков, тени между ними (красится цветом материала)
const leafTex = () => canvasTex('leaf', 256, (g, n) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, n, n);
  const r = rng(7);
  for (let i = 0; i < 2600; i++) {
    const x = r() * n, y = r() * n, l = 90 + r() * 165 | 0, a = r() * Math.PI;
    g.fillStyle = `rgb(${l},${l},${l})`;
    g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 2 + r() * 3, 1 + r() * 1.6, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
});
const barkTex = () => canvasTex('bark', 128, (g, n) => {
  g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, n, n);
  const r = rng(3);
  for (let i = 0; i < 260; i++) { const x = r() * n, l = 70 + r() * 110 | 0; g.fillStyle = `rgba(${l},${l},${l},0.8)`; g.fillRect(x, 0, 1 + r() * 2.5, n); }
  for (let i = 0; i < 120; i++) { const l = 60 + r() * 60 | 0; g.fillStyle = `rgba(${l},${l},${l},0.6)`; g.fillRect(r() * n, r() * n, 3 + r() * 6, 1); }
});

// Фактура по трём осям в мировых координатах: на неровной кроне нет швов развёртки и «граней»
function triplanar(m, scale) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.triScale = { value: scale };
    sh.vertexShader = 'varying vec3 vTriP;\nvarying vec3 vTriN;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvTriP = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTriN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'uniform float triScale;\nvarying vec3 vTriP;\nvarying vec3 vTriN;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `vec3 tw = pow(abs(normalize(vTriN)), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
      vec4 tc = texture2D(map, vTriP.zy * triScale) * tw.x + texture2D(map, vTriP.xz * triScale) * tw.y + texture2D(map, vTriP.xy * triScale) * tw.z;
      diffuseColor *= tc;`);
  };
  m.customProgramCacheKey = () => 'triplanar' + scale;
  return m;
}
const mats = {};
function mat(key, color, map, extra = {}, scale = 1) {
  return mats[key] || (mats[key] = triplanar(new THREE.MeshStandardMaterial({ color, map, roughness: 0.95, metalness: 0, vertexColors: true, ...extra }), scale));
}

// ---------- детали ----------
// изогнутая сужающаяся ветка/ствол от a к b
function limb(a, b, r0, r1, rand, seg = 7) {
  const geo = new THREE.CylinderGeometry(r1, r0, 1, seg, 4, false);
  const len = a.distanceTo(b), pos = geo.attributes.position;
  const bend = (rand() - 0.5) * 0.25 * len;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + 0.5; // 0..1
    pos.setY(i, y * len); pos.setX(i, pos.getX(i) + Math.sin(y * Math.PI) * bend);
    const k = 1 + (vnoise(pos.getX(i) * 9, y * 6, pos.getZ(i) * 9) - 0.5) * 0.25; pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k);
  }
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  geo.applyQuaternion(q); geo.translate(a.x, a.y, a.z); geo.computeVertexNormals();
  return shade(geo, () => 1);
}
// комок листвы: неровная сфера, снизу и внутри темнее
function clump(c, r, rand, crown) {
  const ico = new THREE.IcosahedronGeometry(r, 3); ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const geo = mergeVertices(ico), pos = geo.attributes.position, v = new THREE.Vector3(), o = rand() * 50;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); const n = v.clone().normalize();
    const k = 0.78 + fbm(n.x * 2.2 + o, n.y * 2.2, n.z * 2.2) * 0.5 + (vnoise(n.x * 7 + o, n.y * 7, n.z * 7) - 0.5) * 0.08;
    v.copy(n).multiplyScalar(r * k); v.y *= 0.85; pos.setXYZ(i, v.x + c.x, v.y + c.y, v.z + c.z);
  }
  geo.computeVertexNormals();
  return shade(geo, (p) => {
    const up = THREE.MathUtils.clamp((p.y - crown.y0) / (crown.y1 - crown.y0), 0, 1);
    const out = THREE.MathUtils.clamp(Math.hypot(p.x - crown.cx, p.z - crown.cz) / crown.r, 0, 1);
    return 0.45 + up * 0.35 + out * 0.25;
  });
}
function shade(geo, f) {
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); const s = Math.min(1.15, f(p)); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = s; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  return geo;
}
// UV по положению: текстура листвы ложится без швов полюсов
function boxUV(geo, s) {
  const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i)), x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ay >= ax && ay >= az) uv.setXY(i, x * s, z * s); else if (ax >= az) uv.setXY(i, z * s, y * s); else uv.setXY(i, x * s, y * s);
  }
  return geo;
}
const prepGeo = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); return n; };

// ---------- виды ----------
const LEAF = {
  oak: ['#4f7a35', '#5b8a3c'], fat: ['#5f8f3f', '#6c9a45'], dark: ['#3c5e2b', '#45693a'], autumn: ['#b8742f', '#c99a3f'], bush: ['#4d7a35', '#5a8740'],
};
function deciduous(kind, seed) {
  const r = rng(seed), wood = [], leaf = [];
  const H = kind === 'fat' ? 3.6 : 4.4, trunkTop = new THREE.Vector3((r() - 0.5) * 0.3, H * 0.55, (r() - 0.5) * 0.3);
  wood.push(limb(new THREE.Vector3(0, -0.1, 0), trunkTop, 0.24, 0.15, r, 9));
  const crown = { cx: trunkTop.x, cz: trunkTop.z, y0: H * 0.45, y1: H * 1.02, r: kind === 'fat' ? 2.1 : 1.7 };
  const nb = 4 + (r() * 2 | 0), tips = [];
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + r() * 0.6, from = trunkTop.clone().lerp(new THREE.Vector3(0, 0, 0), r() * 0.25);
    const to = new THREE.Vector3(trunkTop.x + Math.cos(a) * crown.r * (0.6 + r() * 0.3), H * (0.72 + r() * 0.2), trunkTop.z + Math.sin(a) * crown.r * (0.6 + r() * 0.3));
    wood.push(limb(from, to, 0.11, 0.04, r, 6)); tips.push(to);
  }
  tips.push(new THREE.Vector3(trunkTop.x, H * 0.92, trunkTop.z));
  for (const t of tips) leaf.push(clump(t, crown.r * (0.55 + r() * 0.2), r, crown));
  for (let i = 0; i < 3; i++) { const a = r() * Math.PI * 2, d = crown.r * (0.3 + r() * 0.4); leaf.push(clump(new THREE.Vector3(crown.cx + Math.cos(a) * d, H * (0.7 + r() * 0.25), crown.cz + Math.sin(a) * d), crown.r * (0.45 + r() * 0.2), r, crown)); }
  return build(wood, leaf, kind);
}
function bush(seed, big) {
  const r = rng(seed), leaf = [], R = big ? 1 : 0.7;
  const crown = { cx: 0, cz: 0, y0: 0, y1: R * 1.3, r: R * 1.2 };
  for (let i = 0; i < 6; i++) { const a = r() * Math.PI * 2, d = R * r() * 0.6; leaf.push(clump(new THREE.Vector3(Math.cos(a) * d, R * (0.45 + r() * 0.35), Math.sin(a) * d), R * (0.45 + r() * 0.2), r, crown)); }
  return build([], leaf, 'bush');
}
// ель: ствол и 8–11 ярусов «лап», нижние шире и опущены, край рваный
function conifer(seed, tall, dark) {
  const r = rng(seed), wood = [], leaf = [], H = tall ? 6.5 : 5, n = tall ? 11 : 8;
  wood.push(limb(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, H * 0.96, 0), 0.2, 0.04, r, 8));
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), y = H * (0.18 + t * 0.74), rad = (1 - t) * (tall ? 1.6 : 1.8) + 0.25, h = (H * 0.8) / n * 1.9;
    const geo = new THREE.ConeGeometry(rad, h, 18, 3, true), pos = geo.attributes.position, o = r() * 40;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k), yy = pos.getY(k), a = Math.atan2(z, x), d = Math.hypot(x, z) / rad;
      const jag = 1 + (vnoise(Math.cos(a) * 3 + o, Math.sin(a) * 3, yy * 2) - 0.5) * 0.45 + (Math.sin(a * 9 + o) * 0.06);
      pos.setXYZ(k, x * jag, yy - d * d * h * 0.35, z * jag);
    }
    geo.rotateY(r() * 6); geo.translate(0, y, 0); geo.computeVertexNormals();
    leaf.push(shade(geo, (p) => 0.5 + t * 0.35 + Math.min(1, Math.hypot(p.x, p.z) / rad) * 0.3));
  }
  return build(wood, leaf, dark ? 'pine_dark' : 'pine');
}
function palm(seed) {
  const r = rng(seed), wood = [], leaf = [], H = 5.2;
  let prev = new THREE.Vector3(0, -0.1, 0); const lean = r() * Math.PI * 2;
  for (let i = 1; i <= 6; i++) { const t = i / 6, p = new THREE.Vector3(Math.cos(lean) * t * t * 0.9, H * t, Math.sin(lean) * t * t * 0.9); wood.push(limb(prev, p, 0.2 - t * 0.06, 0.19 - t * 0.07, r, 9)); prev = p; }
  const top = prev;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.3, L = 2.4 + r() * 0.6, geo = new THREE.PlaneGeometry(L, 0.55, 10, 2), pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) { const x = pos.getX(k) + L / 2, w = Math.sin((x / L) * Math.PI) * 1; pos.setXYZ(k, x, -(x * x) * 0.13, pos.getY(k) * w); }
    geo.rotateY(-a); geo.translate(top.x, top.y, top.z); geo.computeVertexNormals();
    leaf.push(shade(geo, (p) => 0.7 + Math.min(0.4, (p.y - top.y + 1) * 0.2)));
  }
  return build(wood, leaf, 'palm', true);
}
function build(wood, leaf, kind, doubleSide = false) {
  const g = new THREE.Group();
  if (wood.length) { const geo = boxUV(mergeGeometries(wood.map(prepGeo)), 2.2); g.add(new THREE.Mesh(geo, mat('bark', '#6b5442', barkTex(), {}, 2.2))); }
  const col = { pine: '#2f5230', pine_dark: '#24412a', palm: '#4f7f35' }[kind] || LEAF[kind][0];
  const geo = boxUV(mergeGeometries(leaf.map(prepGeo)), 0.9);
  g.add(new THREE.Mesh(geo, mat('leaf_' + kind, col, leafTex(), doubleSide ? { side: THREE.DoubleSide } : {}, 1.3)));
  return g;
}

const MAKERS = {
  tree_oak: (s) => deciduous('oak', s), tree_fat: (s) => deciduous('fat', s), tree_autumn: (s) => deciduous('autumn', s), tree_dark: (s) => deciduous('dark', s),
  tree_pine: (s) => conifer(s, false, false), tree_pine_tall: (s) => conifer(s, true, true), tree_palm: (s) => palm(s),
  bush: (s) => bush(s, false), bush_large: (s) => bush(s, true),
};
export const isFlora = (name) => name in MAKERS;
const VARIANTS = 3, built = new Map(), counters = {};
// Новое дерево: один из вариантов этого вида (геометрия и материалы общие)
export function makeFlora(name) {
  const v = (counters[name] = ((counters[name] || 0) + 1) % VARIANTS), key = name + v;
  if (!built.has(key)) built.set(key, MAKERS[name](101 + v * 977 + name.length * 31));
  const src = built.get(key), g = new THREE.Group();
  for (const m of src.children) { const c = new THREE.Mesh(m.geometry, m.material); c.castShadow = true; c.receiveShadow = true; g.add(c); }
  g.userData.flora = name;
  return g;
}
