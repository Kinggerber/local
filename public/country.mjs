// «Страна»: весь Узбекистан одним открытым миром. Масштаб 1:100 (1 км → 10 м), здания и машины — в натуральную величину.
// Данные — public/country/uz.json и uz-height.png (собирает tools/build-uz.py из Natural Earth и Terrain Tiles).
// Рельеф грузится кусками вокруг игрока; дороги, реки, города и машины — тоже только рядом.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { mergeGeometries, mergeVertices } from './vendor/three/BufferGeometryUtils.js';
import { createCharacter, tagSprite } from './world.mjs';
import { makeAuto, setAutoLights, autoEnv, savedCar } from './autos.mjs';
import { createLife } from './country-life.mjs';
import { prepareSights, buildSights } from './country-sights.mjs';
import { loadTracks, prepareTracks, buildTracks, racePlan } from './country-tracks.mjs';
import { planGates, buildGates, planFriendGates } from './country-gates.mjs';

const HV = 1 / 25; // высоты: метры над морем → метры мира (горы выразительнее, чем в масштабе 1:100)
const CHUNK = 64; // клеток в куске рельефа (640 м)
const QUAL = { low: { far: 1500, ratio: 1, shadow: 1024, traffic: 10, peds: 8 }, mid: { far: 2200, ratio: 1.5, shadow: 2048, traffic: 18, peds: 14 }, high: { far: 2800, ratio: 2, shadow: 2048, traffic: 26, peds: 22 } };

// ---------- мелочи ----------
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const strHash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
function rng(seed) { let s = Math.floor(seed * 2 ** 31) || 1; return () => ((s = (s * 48271) % 2147483647) / 2147483647); }
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }; // кратчайший поворот от b к a
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vnoise(x, z) { // плавный шум 0..1
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v;
}
function inRing(x, z, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; }
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- данные ----------
export async function loadCountry(base = '/country/') {
  const [meta, img, tracks, osm] = await Promise.all([
    fetch(base + 'uz.json').then((r) => { if (!r.ok) throw new Error('нет карты страны'); return r.json(); }),
    new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('нет рельефа')); i.src = base + 'uz-height.png'; }),
    loadTracks(base),
    fetch(base + 'osm-districts.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const { w, h } = meta.grid;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data;
  const elev = new Float32Array(w * h), mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { elev[i] = px[i * 4] * 256 + px[i * 4 + 1]; mask[i] = px[i * 4 + 2]; }
  return { meta, elev, mask, tracks, osm };
}

// Поверхность земли: высота с барханами, озёрами и выровненными городами — одна функция и для рельефа, и для машин
function makeGround(D) {
  const { x0, z0, cell, w, h, mask: M } = D.meta.grid;
  const at = (i, j) => Math.max(0, Math.min(w - 1, i)) + Math.max(0, Math.min(h - 1, j)) * w;
  function cellOf(x, z) {
    const gx = Math.max(0, Math.min(w - 1.001, (x - x0) / cell)), gz = Math.max(0, Math.min(h - 1.001, (z - z0) / cell));
    const i = Math.floor(gx), j = Math.floor(gz); return [i, j, gx - i, gz - j];
  }
  function bil(arr, x, z, f = (v) => v) {
    const [i, j, fx, fz] = cellOf(x, z);
    const a = f(arr[at(i, j)]), b = f(arr[at(i + 1, j)]), c = f(arr[at(i, j + 1)]), d = f(arr[at(i + 1, j + 1)]);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }
  const weight = (bit) => (x, z) => bil(D.mask, x, z, (v) => (v & bit ? 1 : 0));
  const sandW = weight(M.sand), lakeW = weight(M.lake), greenW = weight(M.green), stoneW = weight(M.stone), uzW = weight(M.uz);
  const flats = []; // выровненные площадки городов
  function raw(x, z) {
    let y = bil(D.elev, x, z) * HV;
    const s = sandW(x, z);
    if (s > 0) { const d = Math.sin(x * 0.028 + Math.sin(z * 0.009) * 2.2 + vnoise(x * 0.004, z * 0.004) * 4); y += s * (d * d * 4.5 + vnoise(x * 0.03, z * 0.03) * 1.2); } // барханы
    const l = lakeW(x, z); if (l > 0) y -= l * 4;
    return y;
  }
  const basins = []; // водохранилища, которых нет в данных (Чарвак): эллипс, уровень воды
  function basinE(x, z) { let e = 9; for (const b of basins) { const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.R || Math.abs(dz) > b.R) continue; const lx = dx * b.ca + dz * b.sa, lz = -dx * b.sa + dz * b.ca; e = Math.min(e, Math.hypot(lx / b.rx, lz / b.rz)); } return e; }
  function H(x, z) {
    let y = raw(x, z);
    for (const f of flats) {
      const dx = x - f.x, dz = z - f.z; if (Math.abs(dx) > f.r2 || Math.abs(dz) > f.r2) continue;
      const t = smooth(f.r2, f.r, Math.hypot(dx, dz)); if (t > 0) y += (f.y - y) * t;
    }
    for (const b of basins) { // чаша водохранилища: дно ниже воды, берег плавно
      const dx = x - b.x, dz = z - b.z; if (Math.abs(dx) > b.R || Math.abs(dz) > b.R) continue;
      const lx = dx * b.ca + dz * b.sa, lz = -dx * b.sa + dz * b.ca, e = Math.hypot(lx / b.rx, lz / b.rz), t = smooth(1.45, 1.0, e);
      if (t > 0) y += (Math.min(y, b.level - 1.5 - 4 * Math.max(0, 1 - e)) - y) * t;
    }
    return y;
  }
  const lakeAll = (x, z) => Math.max(lakeW(x, z), basins.length ? smooth(1.12, 1.0, basinE(x, z)) : 0);
  return { H, raw, flats, basins, sandW, lakeW: lakeAll, greenW, stoneW, uzW, elevAt: (x, z) => bil(D.elev, x, z) };
}

// ---------- карта (картинка) для мини-карты и большой карты ----------
function drawMapImage(D) {
  const { w, h, mask: M, x0, z0, cell } = D.meta.grid;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), im = ctx.createImageData(w, h), p = im.data;
  for (let i = 0; i < w * h; i++) {
    const m = D.mask[i], e = D.elev[i];
    let col = [196, 178, 130];
    if (m & M.sand) col = [226, 204, 150]; if (m & M.stone) col = [184, 172, 150]; if (m & M.green) col = [128, 168, 88];
    if (e > 1800) col = [150, 140, 128]; if (e > 3300) col = [236, 238, 240];
    if (m & M.lake) col = [80, 140, 186];
    const k = m & M.uz ? 1 : 0.62, sh = 1 - Math.min(0.25, Math.max(-0.15, ((D.elev[i] - (D.elev[i - 1] || e)) / 120)));
    p[i * 4] = col[0] * k * sh; p[i * 4 + 1] = col[1] * k * sh; p[i * 4 + 2] = col[2] * k * sh; p[i * 4 + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const P = (q) => [(q[0] - x0) / cell, (q[1] - z0) / cell];
  ctx.lineCap = ctx.lineJoin = 'round';
  const line = (pts, style, width, close) => { ctx.beginPath(); pts.forEach((q, k) => ctx[k ? 'lineTo' : 'moveTo'](...P(q))); if (close) ctx.closePath(); ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke(); };
  for (const r of D.meta.rivers) line(r.pts, '#3a7fc0', 2.2);
  for (const r of D.meta.roads) line(r.pts, r.kind === 'highway' ? '#f4f1ea' : 'rgba(250,246,236,.75)', r.kind === 'highway' ? 2.6 : 1.4);
  for (const r of D.meta.border) { ctx.setLineDash([6, 4]); line(r, '#c0392b', 2.2, true); ctx.setLineDash([]); }
  return c;
}

// ---------- материалы ----------
let MAT = null;
function mats() {
  if (MAT) return MAT;
  const detail = canvasTex(256, 256, (g, w, h) => {
    const im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 200 + (vnoise(x / 6, y / 6) - 0.5) * 60 + (hash(x, y) - 0.5) * 34; const i = (y * w + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
  });
  detail.colorSpace = THREE.NoColorSpace;
  const asphalt = (lines) => canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#3b3d40'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 50 + Math.random() * 40; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    g.fillStyle = '#e8e6df'; g.fillRect(3, 0, 3, h); g.fillRect(w - 6, 0, 3, h); // края
    if (lines === 2) { g.fillStyle = '#e8e6df'; g.fillRect(w / 2 - 2, 0, 4, h * 0.55); }
    if (lines === 1) { g.fillStyle = '#d8d6cf'; g.fillRect(w / 2 - 1.5, 0, 3, h * 0.4); }
  });
  const facade = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  facade.userData.u = { uNight: { value: 0 } };
  facade.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, facade.userData.u);
    s.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + s.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      mat4 uzM = modelMatrix;
      #ifdef USE_INSTANCING
        uzM = modelMatrix * instanceMatrix;
      #endif
      vWP = (uzM * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(uzM) * objectNormal);`);
    s.fragmentShader = 'uniform float uNight; varying vec3 vWP; varying vec3 vWN;\n' + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wy = vWP.y; vec3 n = normalize(vWN); float win = 0.0, lit = 0.0;
        if (n.y > 0.6) diffuseColor.rgb *= vec3(0.62, 0.6, 0.58); // крыша
        else {
          float s = dot(vWP.xz, vec2(-n.z, n.x));
          float fy = fract(wy / 3.1), fx = fract(s / 3.3);
          float cellId = floor(wy / 3.1) * 37.0 + floor(s / 3.3);
          win = step(0.3, fx) * step(fx, 0.7) * step(0.36, fy) * step(fy, 0.78);
          lit = step(0.55, fract(sin(cellId * 12.9898 + floor(vWP.x / 40.0) * 7.0) * 43758.5)) * uNight;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.2, 0.24), vec3(0.95, 0.78, 0.45), lit), win * 0.92);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.15, win * (1.0 - lit));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.72, 0.38) * lit * win * 3.0;');
  };
  facade.customProgramCacheKey = () => 'uz-facade1';
  const facadeV = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  facadeV.userData.u = facade.userData.u; facadeV.onBeforeCompile = facade.onBeforeCompile; facadeV.customProgramCacheKey = () => 'uz-facade1v';
  MAT = {
    ground: new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.96, metalness: 0, envMapIntensity: 0.35 }),
    highway: new THREE.MeshStandardMaterial({ map: asphalt(2), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    road: new THREE.MeshStandardMaterial({ map: asphalt(1), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    street: new THREE.MeshStandardMaterial({ color: '#3e4043', roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lampPole: new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.5, metalness: 0.6 }),
    lampHead: new THREE.MeshStandardMaterial({ color: '#f1f5f9', emissive: '#ffd08a', emissiveIntensity: 0, roughness: 0.3 }),
    pool: new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,200,120,0.9)'); gr.addColorStop(0.45, 'rgba(255,170,80,0.35)'); gr.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, visible: false }),
    paving: new THREE.MeshStandardMaterial({ color: '#cbbd9f', roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    water: new THREE.MeshStandardMaterial({ color: '#2f6f93', roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.88, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    facade, facadeV, brickV: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }), lawn: new THREE.MeshStandardMaterial({ color: '#6f8f45', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    brick: new THREE.MeshStandardMaterial({ color: '#c8a26a', roughness: 0.85 }),
    tile: new THREE.MeshStandardMaterial({ color: '#2fa3b5', roughness: 0.32, metalness: 0.12 }),
    tileDark: new THREE.MeshStandardMaterial({ color: '#1d5f8c', roughness: 0.4, metalness: 0.1 }),
    arch: new THREE.MeshStandardMaterial({ color: '#2a3a4a', roughness: 0.6 }),
    crown: new THREE.MeshStandardMaterial({ color: '#5f7d3a', roughness: 0.9, flatShading: false }),
    trunk: new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 0.95 }),
    post: new THREE.MeshStandardMaterial({ color: '#d9d4c8', roughness: 0.7 }),
    postTop: new THREE.MeshStandardMaterial({ color: '#1e9e5a', roughness: 0.5 }),
    wall: new THREE.MeshStandardMaterial({ color: '#c9b48e', roughness: 0.95 }),
  };
  return MAT;
}

// ---------- рельеф ----------
const C_SAND = new THREE.Color('#e0c896'), C_SAND2 = new THREE.Color('#cfae74'), C_STEPPE = new THREE.Color('#9d9667'), C_STEPPE2 = new THREE.Color('#857f55');
const C_STONE = new THREE.Color('#b2a68e'), C_ROCK = new THREE.Color('#857b70'), C_SNOW = new THREE.Color('#f1f3f5');
const FIELDS = ['#4f6f2a', '#5f7f30', '#b4a45a', '#8a7650', '#55702f', '#6f8f35', '#3f5f26', '#9c9a5a'].map((c) => new THREE.Color(c)); // хлопок, пшеница, пар, сады, люцерна
function groundColor(G, x, z, ny, out) {
  const e = G.elevAt(x, z), n = vnoise(x * 0.012, z * 0.012), n2 = vnoise(x * 0.05, z * 0.05);
  out.copy(C_STEPPE).lerp(C_STEPPE2, n * 0.7);
  const hills = smooth(500, 900, e) * (1 - smooth(1800, 2400, e)); if (hills > 0) out.lerp(tmpC.set('#6f7b45'), hills * 0.65); // предгорья зеленее
  const s = G.sandW(x, z); if (s > 0) out.lerp(tmpC.copy(C_SAND).lerp(C_SAND2, n2 * 0.6), s);
  const st = G.stoneW(x, z); if (st > 0) out.lerp(C_STONE, st);
  const g = G.greenW(x, z);
  if (g > 0) { // поля-лоскуты: хлопок, пшеница, сады
    const fx = Math.floor((x + Math.sin(z * 0.01) * 12) / 62), fz = Math.floor(z / 44), f = FIELDS[Math.floor(hash(fx, fz) * FIELDS.length)];
    out.lerp(tmpC.copy(f).multiplyScalar(0.92 + n2 * 0.16), g);
  }
  const rock = smooth(1500, 2300, e) * 0.9 + (1 - smooth(0.62, 0.8, ny)) * smooth(300, 900, e);
  if (rock > 0) out.lerp(C_ROCK, Math.min(1, rock));
  const snow = smooth(3000, 3500, e + n * 300) * smooth(0.55, 0.75, ny); if (snow > 0) out.lerp(C_SNOW, snow);
  let urb = 0; for (const f of G.flats) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx) < f.r && Math.abs(dz) < f.r) urb = Math.max(urb, smooth(f.r, f.r - 60, Math.hypot(dx, dz))); }
  if (urb > 0) out.lerp(tmpC.set(n2 > 0.55 ? '#7f9a55' : '#b4ab92'), urb * 0.85); // в городе — утоптанная земля и газоны
  const l = G.lakeW(x, z); if (l > 0) out.lerp(tmpC.set('#8b7d62'), l);
  const outside = 1 - G.uzW(x, z); if (outside > 0) out.lerp(tmpC.set('#a59a86'), outside * 0.25);
  return out;
}
const tmpC = new THREE.Color();
function terrainGeo(G, cx0, cz0, size, step) {
  const n = Math.round(size / step) + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  const c = new THREE.Color(), d = step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = cx0 + i * step, z = cz0 + j * step, y = G.H(x, z), k = j * n + i;
    const nx = G.H(x - d, z) - G.H(x + d, z), nz = G.H(x, z - d) - G.H(x, z + d), ny = 2 * d, L = Math.hypot(nx, ny, nz);
    pos.set([x, y, z], k * 3); nor.set([nx / L, ny / L, nz / L], k * 3); uv.set([x / 7, z / 7], k * 2);
    groundColor(G, x, z, ny / L, c); col.set([c.r, c.g, c.b], k * 3);
  }
  const idx = [];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, e = a + n, f = e + 1; idx.push(a, e, b, b, e, f); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// ---------- растительность: тополя по краям полей, деревья, кусты, саксаул, арча ----------
let VEG = null;
function vegKit() {
  if (VEG) return VEG;
  const blob = (r, detail, sy, amp) => { const g = mergeVertices(new THREE.IcosahedronGeometry(r, detail)); const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + (vnoise(v.x * 2 + 5, v.y * 2 + v.z * 1.7) - 0.5) * amp; p.setXYZ(i, v.x * k, v.y * k * sy, v.z * k); } g.computeVertexNormals(); return g; };
  const leaf = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, envMapIntensity: 0.3 }), bark = new THREE.MeshStandardMaterial({ color: '#5a4a3a', roughness: 0.95 });
  const kinds = {
    poplar: { crown: blob(1.3, 2, 4.2, 0.35).translate(0, 8.2, 0), trunk: new THREE.CylinderGeometry(0.15, 0.25, 4, 6).translate(0, 2, 0), hue: [0.24, 0.38, 0.2] },
    tree: { crown: blob(2.4, 2, 0.85, 0.5).translate(0, 4.6, 0), trunk: new THREE.CylinderGeometry(0.18, 0.3, 3, 6).translate(0, 1.5, 0), hue: [0.22, 0.4, 0.2] },
    shrub: { crown: blob(0.9, 1, 0.65, 0.5).translate(0, 0.45, 0), trunk: null, hue: [0.16, 0.25, 0.28] },
    saxaul: { crown: blob(1.1, 1, 0.6, 0.7).translate(0, 0.9, 0), trunk: new THREE.CylinderGeometry(0.06, 0.12, 0.9, 5).translate(0, 0.45, 0), hue: [0.15, 0.15, 0.36] },
    juniper: { crown: blob(1.2, 1, 1.6, 0.4).translate(0, 2.1, 0), trunk: new THREE.CylinderGeometry(0.1, 0.18, 1.2, 5).translate(0, 0.6, 0), hue: [0.3, 0.3, 0.16] },
  };
  VEG = { kinds, leaf, bark };
  return VEG;
}
// точки растительности в куске: детерминированно, не на дорогах, не в городах и не в воде
function scatter(G, cx0, cz0, size, lod, roadsHere) {
  const out = { poplar: [], tree: [], shrub: [], saxaul: [], juniper: [] }, R = rng(hash(cx0 * 0.01, cz0 * 0.01) + 0.001);
  const nearRoad = (x, z) => { for (const rb of roadsHere) for (let i = rb.i0; i <= rb.i1; i++) { const p = rb.pts[i]; if (Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12) return true; } return false; };
  const urban = (x, z) => G.flats.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + 30);
  const ok = (x, z) => G.lakeW(x, z) < 0.05 && !urban(x, z) && !nearRoad(x, z);
  const dens = lod === 0 ? 1 : 0.35;
  // ряды тополей по краям полей в оазисах
  for (let fz = Math.ceil(cz0 / 44); fz * 44 < cz0 + size; fz++) {
    const z = fz * 44;
    for (let x = cx0; x < cx0 + size; x += 8) {
      const fx = Math.floor(x / 62); if (hash(fx * 3.1, fz * 1.7) > 0.4 || R() > dens) continue;
      const jx = x + R() * 2, jz = z + (R() - 0.5) * 1.5;
      if (G.greenW(jx, jz) > 0.6 && G.elevAt(jx, jz) < 1500 && ok(jx, jz)) out.poplar.push([jx, jz, 0.8 + R() * 0.45]);
    }
  }
  const n = Math.round(260 * dens);
  for (let k = 0; k < n; k++) {
    const x = cx0 + R() * size, z = cz0 + R() * size, e = G.elevAt(x, z), g = G.greenW(x, z), sd = G.sandW(x, z), r = R();
    if (!ok(x, z)) continue;
    if (g > 0.6 && e < 1500) { if (r < 0.35) out.tree.push([x, z, 0.7 + R() * 0.6]); }
    else if (e > 1300 && e < 3000) { if (r < 0.45) out.juniper.push([x, z, 0.7 + R() * 0.7]); }
    else if (sd > 0.5) { if (r < 0.28) out.saxaul.push([x, z, 0.6 + R() * 0.8]); }
    else if (e < 1300 && r < 0.4) out.shrub.push([x, z, 0.6 + R() * 0.7]);
  }
  return out;
}
function vegMeshes(G, pts) {
  const { kinds, leaf, bark } = vegKit(), res = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [name, list] of Object.entries(pts)) {
    if (!list.length) continue;
    const k = kinds[name], cm = new THREE.InstancedMesh(k.crown, leaf, list.length), tm = k.trunk ? new THREE.InstancedMesh(k.trunk, bark, list.length) : null;
    list.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(up, hash(x, z) * 6.28); m4.compose(v.set(x, G.H(x, z) - 0.1, z), q, sc.set(s, s * (0.85 + hash(z, x) * 0.3), s));
      cm.setMatrixAt(i, m4); tm?.setMatrixAt(i, m4);
      cm.setColorAt(i, col.setHSL(k.hue[0] + (hash(x * 1.3, z) - 0.5) * 0.05, k.hue[1], k.hue[2] * (0.85 + hash(z, x * 0.7) * 0.3)));
    });
    cm.castShadow = true; cm.receiveShadow = true; res.push(cm); if (tm) { tm.castShadow = true; res.push(tm); }
  }
  return res;
}

// ---------- ленты: дороги и реки ----------
function resample(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return { x: p[0], z: p[1], lx: -dz / L, lz: dx / L, dx: dx / L, dz: dz / L }; });
}
function ribbon(G, pts, i0, i1, width, lift, flat, vStart) {
  const pos = [], uv = [], idx = []; let v = vStart;
  for (let i = i0; i <= i1; i++) {
    const p = pts[i]; if (i > i0) v += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) / 10;
    const yc = G.H(p.x, p.z);
    for (let k = 0; k <= 2; k++) {
      const o = (k - 1) * width * 0.5, x = p.x + p.lx * o, z = p.z + p.lz * o;
      pos.push(x, (flat ? yc : Math.max(G.H(x, z), yc - 0.6)) + lift, z); uv.push(k / 2, v);
    }
    if (i > i0) { const b = (i - i0) * 3, a = b - 3; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1); } // лицом вверх
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- города ----------
const WALLS = ['#e9e2d2', '#ddd2bb', '#e6d8b8', '#cfc8bd', '#d9cbb0', '#efe9dc', '#c9b99c', '#d7c3a0'].map((c) => new THREE.Color(c));
function cityRadius(c) { return Math.max(Math.round(50 + Math.sqrt(c.pop) * 0.25), c.minR || 0); } // Ташкент ≈ 420 м, малые города ≈ 80–150 м: соседи (Хива и Ургенч — 300 м) не сливаются
// сетка улиц города: поворот, шаг кварталов (для домов, прохожих и заданий)
export function cityFrame(c) { const ang = rng(strHash(c.name))() * Math.PI * 0.5, r = cityRadius(c); return { dist: c.district ? { x: c.district.x, z: c.district.z, R: c.district.R } : null, x: c.x, z: c.z, ang, ca: Math.cos(ang), sa: Math.sin(ang), B: 58, ST: 12, r, n: Math.ceil(r / 58), old: !!c.plaza }; }
function buildCity(G, c, scene, inside = () => true) {
  const M = mats(), R = rng(strHash(c.name)), r = cityRadius(c), y0 = c.y;
  const ang = R() * Math.PI * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
  const W = (lx, lz) => [c.x + lx * ca - lz * sa, c.z + lx * sa + lz * ca];
  const group = new THREE.Group(), boxes = [], trees = [], solids = [];
  const B = 58, ST = 12, lot = B - ST;
  const plaza = c.plaza ? 1 : -1; // в исторических городах центр 3×3 квартала — площадь с ансамблем
  const n = Math.ceil(r / B);
  const DS = c.district, inD = (lx, lz, pad = 0) => { if (!DS) return false; const [x, z] = W(lx, lz); return Math.hypot(x - DS.x, z - DS.z) < DS.R + pad; };
  const dl = DS ? [(DS.x - c.x) * ca + (DS.z - c.z) * sa, -(DS.x - c.x) * sa + (DS.z - c.z) * ca] : null; /* центр квартала в осях сетки */
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const lx = i * B, lz = j * B, d = Math.hypot(lx, lz); if (d > r || !inside(...W(lx, lz))) continue; // у границы город не переходит на чужую сторону
    if (plaza > 0 && Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
    if (inD(lx, lz, 30)) continue; /* здесь настоящий квартал */
    const t = d / r, edge = R();
    if (t > 0.75 && edge < (t - 0.75) * 2.2) continue;
    if (R() < 0.09) { for (let k = 0; k < 7; k++) trees.push([lx + (R() - 0.5) * lot, lz + (R() - 0.5) * lot, 0.8 + R() * 0.6]); continue; } // сквер
    const core = c.capital ? t < 0.3 : t < 0.12, mid = t < (c.pop > 300000 ? 0.62 : 0.45);
    if (core) { // высотки
      const hgt = (c.capital ? 34 : 18) + R() * (c.capital ? 70 : 20);
      boxes.push([lx, lz, 20 + R() * 12, hgt, 20 + R() * 12, R()]);
      if (R() < 0.6) boxes.push([lx + (R() - 0.5) * 16, lz + (R() - 0.5) * 16, 30, 6 + R() * 6, 30, R()]);
    } else if (mid) { // панельные дома во дворах
      const floors = 4 + Math.floor(R() * (c.pop > 300000 ? 6 : 3)), hh = floors * 3.1;
      if (R() < 0.5) { boxes.push([lx, lz - 13, 40, hh, 12, R()]); boxes.push([lx, lz + 13, 40, hh, 12, R()]); }
      else { boxes.push([lx - 13, lz, 12, hh, 40, R()]); boxes.push([lx + 13, lz, 12, hh, 40, R()]); }
      for (let k = 0; k < 3; k++) trees.push([lx + (R() - 0.5) * 20, lz + (R() - 0.5) * 6, 0.9 + R() * 0.4]);
    } else { // махалля: дома за глиняными стенами, во дворах деревья
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (R() < 0.15) continue;
        const hx = lx + (a - 0.5) * 22, hz = lz + (b - 0.5) * 22;
        boxes.push([hx + (R() - 0.5) * 4, hz + (R() - 0.5) * 4, 9 + R() * 5, 3.2 + (R() < 0.3 ? 3 : 0), 8 + R() * 5, R()]);
        trees.push([hx + 6, hz + 6, 0.7 + R() * 0.4]);
      }
    }
  }
  // дома одной «пачкой»
  if (boxes.length) {
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const mesh = new THREE.InstancedMesh(geo, M.facade, boxes.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang);
    boxes.forEach(([lx, lz, w, hgt, d, cr], k) => {
      const [x, z] = W(lx, lz);
      m4.compose(new THREE.Vector3(x, y0 - 0.5, z), q, new THREE.Vector3(w, hgt + 0.5, d)); mesh.setMatrixAt(k, m4);
      mesh.setColorAt(k, WALLS[Math.floor(cr * WALLS.length)]);
      solids.push({ x, z, hw: w / 2 + 0.3, hd: d / 2 + 0.3, ca, sa });
    });
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  }
  // улицы сеткой
  const strips = [], walks = [];
  for (let i = -n; i <= n; i++) {
    const off = i * B + B / 2; if (Math.abs(off) > r) continue;
    const half = Math.sqrt(r * r - off * off);
    for (const dir of [0, 1]) {
      let segs = [[-half, half]];
      if (dl) { /* улица прерывается у настоящего квартала */
        const across = (dir ? dl[0] : dl[1]) - off, along = dir ? dl[1] : dl[0], Rq = DS.R + 4;
        if (Math.abs(across) < Rq) { const hw = Math.sqrt(Rq * Rq - across * across), a = along - hw, b = along + hw; segs = [[-half, Math.min(half, a)], [Math.max(-half, b), half]].filter(([u, v]) => v - u > 2); }
      }
      for (const [u, v] of segs) {
        const g = new THREE.PlaneGeometry(dir ? ST : v - u, dir ? v - u : ST); g.rotateX(-Math.PI / 2);
        g.translate(dir ? off : (u + v) / 2, 0, dir ? (u + v) / 2 : off); strips.push(g);
      }
      for (const sd of [-1, 1]) for (let m = -n; m <= n; m++) { // тротуары вдоль кварталов (на перекрёстках — разрыв): по ним ходят жители
        if (Math.abs(m * B) + lot / 2 > half) continue;
        if (inD(dir ? off : m * B, dir ? m * B : off, lot / 2 + 4)) continue;
        const w = new THREE.BoxGeometry(dir ? 2.6 : lot, 0.16, dir ? lot : 2.6), o = sd * (ST / 2 + 1.3);
        w.translate(dir ? off + o : m * B, 0.03, dir ? m * B : off + o); walks.push(w);
      }
    }
  }
  if (strips.length) { const sm = new THREE.Mesh(mergeGeometries(strips), M.street); sm.rotation.y = -ang; sm.position.set(c.x, y0 + 0.05, c.z); sm.receiveShadow = true; group.add(sm); }
  if (walks.length) { const wm = new THREE.Mesh(mergeGeometries(walks), M.paving); wm.rotation.y = -ang; wm.position.set(c.x, y0 + 0.05, c.z); wm.receiveShadow = true; group.add(wm); }
  // фонари у бордюра через ~29 м, в шахматном порядке; ночью светят и дают пятна света на асфальте
  const lamps = [];
  for (let i = -n; i <= n; i++) {
    const off = i * B + B / 2; if (Math.abs(off) > r) continue;
    const half = Math.sqrt(r * r - off * off);
    for (const dir of [0, 1]) for (let m = -n; m <= n; m++) for (const sd of [-1, 1]) {
      const along = m * B + sd * 14; if (Math.abs(along) > half - 4 || Math.hypot(along, off) > r - 6) continue;
      const lat = off + sd * (ST / 2 + 0.5), lx = dir ? lat : along, lz = dir ? along : lat;
      if (c.plaza && Math.abs(lx) < B * 1.5 && Math.abs(lz) < B * 1.5) continue;
      if (inD(lx, lz, 2)) continue;
      if (!inside(...W(lx, lz))) continue;
      lamps.push([lx, lz, dir ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) : (sd > 0 ? Math.PI : 0)]); // кронштейн — к середине улицы
    }
  }
  if (lamps.length) {
    const poleG = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.11, 7, 6).translate(0, 3.5, 0), new THREE.BoxGeometry(0.08, 0.08, 1.7).translate(0, 6.9, 0.8)]);
    const headG = new THREE.BoxGeometry(0.34, 0.12, 0.7).translate(0, 6.82, 1.55), poolG = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.1, 2.4);
    const pm = new THREE.InstancedMesh(poleG, M.lampPole, lamps.length), hm = new THREE.InstancedMesh(headG, M.lampHead, lamps.length), gm = new THREE.InstancedMesh(poolG, M.pool, lamps.length), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    lamps.forEach(([lx, lz, ry], k) => { const [x, z] = W(lx, lz); m4.compose(new THREE.Vector3(x, y0 + 0.05, z), qq.setFromAxisAngle(up, ry - ang), one); pm.setMatrixAt(k, m4); hm.setMatrixAt(k, m4); gm.setMatrixAt(k, m4); });
    pm.castShadow = true; gm.renderOrder = 2; group.add(pm, hm, gm);
  }
  // площадь и ансамбль: медресе с порталами, купола, минарет
  if (c.plaza) {
    const pz = new THREE.Mesh(new THREE.PlaneGeometry(B * 3 - ST, B * 3 - ST).rotateX(-Math.PI / 2), M.paving); pz.position.set(c.x, y0 + 0.08, c.z); pz.rotation.y = -ang; pz.receiveShadow = true; group.add(pz);
    const ens = ensemble(R); ens.position.set(c.x, y0, c.z); ens.rotation.y = -ang; group.add(ens);
    for (const [lx, lz, w, d] of [[0, -58, 64, 16], [-58, 0, 16, 64], [58, 0, 16, 64]]) { const [x, z] = W(lx, lz); solids.push({ x, z, hw: w / 2 + 1, hd: d / 2 + 1, ca, sa }); }
    { const [x, z] = W(30, 34); solids.push({ x, z, hw: 4.5, hd: 4.5, ca, sa }); }
  }
  if (DS) buildDistrict(DS, c, group, M, solids, trees, (x, z) => [(x - c.x) * ca + (z - c.z) * sa, -(x - c.x) * sa + (z - c.z) * ca]);
  // деревья
  if (trees.length) {
    let crownG = mergeVertices(new THREE.IcosahedronGeometry(2.6, 2)); const p = crownG.attributes.position;
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), k = 1 + (vnoise(v.x * 1.3 + 3, v.y * 1.3 + v.z) - 0.5) * 0.45; p.setXYZ(i, v.x * k, v.y * k * 0.85, v.z * k); }
    crownG.computeVertexNormals(); crownG.translate(0, 5.2, 0);
    const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 3.4, 7); trunkG.translate(0, 1.7, 0);
    const cm = new THREE.InstancedMesh(crownG, M.crown, trees.length), tm = new THREE.InstancedMesh(trunkG, M.trunk, trees.length), m4 = new THREE.Matrix4(), col = new THREE.Color();
    trees.forEach(([lx, lz, s], k) => {
      const [x, z] = W(lx, lz); m4.compose(new THREE.Vector3(x, y0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(x, z) * 6), new THREE.Vector3(s, s, s));
      cm.setMatrixAt(k, m4); tm.setMatrixAt(k, m4); cm.setColorAt(k, col.setHSL(0.22 + hash(z, x) * 0.06, 0.35, 0.3 + hash(x, x) * 0.1));
    });
    cm.castShadow = tm.castShadow = true; cm.receiveShadow = true; group.add(cm, tm);
  }
  scene.add(group);
  return { group, solids, r, lamps: lamps.length, real: DS ? DS.n : 0, domes: DS ? DS.domes : 0, frame: cityFrame(c), dispose() { scene.remove(group); group.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); } };
}
// в исторических городах центр — площадь с ансамблем: настоящий квартал туда не заходит
function onPlaza(c, x, z, pad = 6) { if (!c.plaza) return false; const f = cityFrame(c), dx = x - c.x, dz = z - c.z, lx = dx * f.ca + dz * f.sa, lz = -dx * f.sa + dz * f.ca; return Math.abs(lx) < f.B * 1.5 + pad && Math.abs(lz) < f.B * 1.5 + pad; }
// Настоящий квартал (OSM, ODbL): контуры зданий с высотами, улицы, газоны, вода, деревья. Координаты — метры от центра квартала.
const BRICK = ['#c9a56e', '#d1b07a', '#bf9862', '#d8bb88'].map((h) => new THREE.Color(h));
const REAL_WALLS = ['#e9e2d2', '#ded5c1', '#f1eee6', '#d3c6ad', '#c9c3b8', '#e6d6b8', '#bfc4c4', '#efe6d0', '#d8cdb6', '#cfc0a0'].map((h) => new THREE.Color(h));
function buildDistrict(DS, c, group, M, solids, trees, toLocal) {
  const d = DS.data, X = DS.x, Z = DS.z, y0 = c.y, R = rng(strHash(c.name + ':osm'));
  const pos = [], nor = [], col = [], boxes = [];
  const busy = (x, z) => Math.hypot(x, z) > DS.R - 2 || onPlaza(c, X + x, Z + z); /* за кругом квартала (город мог не вместить его целиком) и на площади — пусто */
  let n = 0;
  const domes = [], cones = [], hp = [], hn = [], hc = [], hist = !!d.hist; /* в историческом центре — жжёный кирпич и глина без окон */
  for (const b of d.b) {
    const h = Math.max(3, b[0]), pts = [];
    for (let i = 1; i < b.length; i += 2) pts.push([b[i], b[i + 1]]);
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    if (pts.length < 3) continue;
    let cx = 0, cz = 0; for (const [x, z] of pts) { cx += x; cz += z; } cx /= pts.length; cz /= pts.length;
    if (busy(cx, cz)) continue; /* площадь с ансамблем остаётся свободной */
    let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], q = pts[(i + 1) % pts.length]; area += a[0] * q[1] - q[0] * a[1]; }
    const sgn = area > 0 ? 1 : -1, wc = (hist ? BRICK : REAL_WALLS)[Math.floor(R() * (hist ? BRICK : REAL_WALLS).length)], sh = 0.9 + R() * 0.12, cr = wc.r * sh, cg = wc.g * sh, cb = wc.b * sh;
    const [BP, BN, BC] = hist ? [hp, hn, hc] : [pos, nor, col];
    const push = (x, y, z, nx, ny, nz) => { BP.push(X + x, y0 + y, Z + z); BN.push(nx, ny, nz); BC.push(cr, cg, cb); };
    let best = 0, ex = 1, ez = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - a[0], dz = q[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) continue;
      if (L > best) { best = L; ex = dx / L; ez = dz / L; }
      const nx = (dz / L) * sgn, nz = (-dx / L) * sgn; /* наружу при любом обходе */
      push(a[0], -0.5, a[1], nx, 0, nz); push(q[0], -0.5, q[1], nx, 0, nz); push(a[0], h, a[1], nx, 0, nz);
      push(a[0], h, a[1], nx, 0, nz); push(q[0], -0.5, q[1], nx, 0, nz); push(q[0], h, q[1], nx, 0, nz);
    }
    let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { tris = []; }
    for (const t of tris) for (const k of [t[0], t[2], t[1]]) push(pts[k][0], h, pts[k][1], 0, 1, 0);
    /* столкновения: прямоугольник по самой длинной стене */
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of pts) { const u = x * ex + z * ez, v = -x * ez + z * ex; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
    solids.push({ x: X + uc * ex - vc * ez, z: Z + uc * ez + vc * ex, hw: (u1 - u0) / 2 + 0.3, hd: (v1 - v0) / 2 + 0.3, ca: ex, sa: ez });
    boxes.push([cx, cz, Math.max(u1 - u0, v1 - v0) / 2 + 2]);
    n++;
  }
  /* части зданий: стены от нижней отметки, сверху плоско, купол или шатёр */
  /* купол в OSM часто нарисован стопкой кругов: радиус меньше — выше. Стопку заменяем барабаном с куполом */
  const pinfo = (d.parts || []).map((q) => { const n = (q.length - 4) / 2; let cx = 0, cz = 0; for (let i = 4; i < q.length; i += 2) { cx += q[i]; cz += q[i + 1]; } cx /= n; cz /= n; let a = 0, b = 1e9; for (let i = 4; i < q.length; i += 2) { const r = Math.hypot(q[i] - cx, q[i + 1] - cz); a = Math.max(a, r); b = Math.min(b, r); } return { cx, cz, rad: a, round: n >= 8 && b > a * 0.8 }; });
  const stackDome = new Map(), stackSkip = new Set();
  pinfo.forEach((u, i) => {
    if (!u.round || stackSkip.has(i) || stackDome.has(i)) return;
    const grp = pinfo.map((v, j) => [v, j]).filter(([v, j]) => v.round && Math.hypot(v.cx - u.cx, v.cz - u.cz) < 1.2 && !stackSkip.has(j)).map(([, j]) => j);
    const uniq = new Set(grp.map((j) => d.parts[j][0] + ':' + pinfo[j].rad.toFixed(1)));
    if (uniq.size < 3) return;
    grp.sort((a, b) => pinfo[b].rad - pinfo[a].rad || d.parts[a][0] - d.parts[b][0]);
    const base = grp[0], top = Math.max(...grp.map((j) => d.parts[j][0]));
    stackDome.set(base, top); grp.slice(1).forEach((j) => stackSkip.add(j));
  });
  for (const [qi, q] of (d.parts || []).entries()) {
    if (stackSkip.has(qi)) continue;
    const [h, mh, rs, rh0] = q, pts = []; for (let i = 4; i < q.length; i += 2) pts.push([q[i], q[i + 1]]);
    if (pts.length < 3) continue;
    let cx = 0, cz = 0; for (const [x, z] of pts) { cx += x; cz += z; } cx /= pts.length; cz /= pts.length;
    if (busy(cx, cz)) continue;
    let rad = 0; for (const [x, z] of pts) rad = Math.max(rad, Math.hypot(x - cx, z - cz));
    let minR = 1e9; for (const [x, z] of pts) minR = Math.min(minR, Math.hypot(x - cx, z - cz));
    const round = rs === 0 && hist && pts.length >= 8 && minR > rad * 0.8 && rad > 3.5 && h - mh < rad * 3; /* стройный минарет — не купол */ /* круглый барабан наверху — под купол (форма крыши в OSM часто не указана) */
    const sd = stackDome.get(qi), shape = sd ? 1 : round ? 1 : rs;
    const rh = sd ? Math.max(1.5, sd - h) : shape ? (rh0 > 0 ? rh0 : Math.min(rad * (shape === 1 ? 0.9 : 0.6), Math.max(2, (h - mh) * 0.8))) : 0, top = sd || round ? h : Math.max(mh + 0.5, h - rh);
    let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b2 = pts[(i + 1) % pts.length]; area += a[0] * b2[1] - b2[0] * a[1]; }
    const sgn = area > 0 ? 1 : -1, wc = hist ? BRICK[Math.floor(R() * BRICK.length)] : REAL_WALLS[Math.floor(R() * REAL_WALLS.length)];
    const [PP, PN, PC] = hist ? [hp, hn, hc] : [pos, nor, col];
    const push = (x, y, z, nx, ny, nz) => { PP.push(X + x, y0 + y, Z + z); PN.push(nx, ny, nz); PC.push(wc.r, wc.g, wc.b); };
    if (top - mh > 0.3) for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b2 = pts[(i + 1) % pts.length], dx = b2[0] - a[0], dz = b2[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.01) continue;
      const nx = (dz / L) * sgn, nz = (-dx / L) * sgn, lo = mh > 0.2 ? mh : -0.5;
      push(a[0], lo, a[1], nx, 0, nz); push(b2[0], lo, b2[1], nx, 0, nz); push(a[0], top, a[1], nx, 0, nz);
      push(a[0], top, a[1], nx, 0, nz); push(b2[0], lo, b2[1], nx, 0, nz); push(b2[0], top, b2[1], nx, 0, nz);
    }
    let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { tris = []; }
    for (const t of tris) for (const k of [t[0], t[2], t[1]]) push(pts[k][0], top, pts[k][1], 0, 1, 0);
    if (shape === 1) domes.push([cx, top, cz, rad * 0.98, rh]); else if (shape === 2 || shape === 3) cones.push([cx, top, cz, rad * 0.95, rh]);
    if (mh < 1 && rad > 1.5) { solids.push({ x: X + cx, z: Z + cz, hw: rad * 0.75, hd: rad * 0.75, ca: 1, sa: 0 }); boxes.push([cx, cz, rad + 1]); }
    n++;
  }
  const placeRound = (list, geo, mat, name) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();
    list.forEach(([x, y, z, r, hh], k) => { m4.compose(new THREE.Vector3(X + x, y0 + y, Z + z), q4, new THREE.Vector3(r, Math.max(0.5, hh), r)); m.setMatrixAt(k, m4); });
    m.castShadow = m.receiveShadow = true; m.name = name; group.add(m);
  };
  placeRound(domes, new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.tile, 'osm-domes');
  if (hp.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(hn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M.brickV); m.castShadow = m.receiveShadow = true; m.name = 'osm-monuments'; group.add(m);
  }
  placeRound(cones, new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0), M.tileDark, 'osm-roofs');
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M.facadeV); m.castShadow = m.receiveShadow = true; m.name = 'osm-buildings'; group.add(m);
  }
  /* улицы и дорожки — ленты по осевым линиям */
  const ribbon = (out, p, w) => {
    const hw = w / 2, v = [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.05) continue;
      const nx = (-dz / L) * hw, nz = (dx / L) * hw;
      v.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, ax - nx, 0, az - nz, ax - nx, 0, az - nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz);
      const cap = new THREE.CircleGeometry(hw, 8).rotateX(-Math.PI / 2).translate(bx, 0, bz); out.push(cap.index ? cap.toNonIndexed() : cap); /* стык без щелей */
    }
    if (v.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); out.push(g); }
  };
  const road = [], foot = [], lines = [];
  const pieces = [];
  for (const r of d.roads) { let cur = []; for (let i = 2; i < r.length; i += 2) { if (busy(r[i], r[i + 1])) { if (cur.length >= 4) pieces.push([r[0], r[1], ...cur]); cur = []; } else cur.push(r[i], r[i + 1]); } if (cur.length >= 4) pieces.push([r[0], r[1], ...cur]); }
  for (const r of pieces) { const p = r.slice(2); ribbon(r[1] ? foot : road, p, Math.max(2, r[0])); lines.push([p, Math.max(2, r[0]) / 2]); }
  const flat = (list) => list.map((p) => { const pts = []; for (let i = 0; i < p.length; i += 2) pts.push(new THREE.Vector2(p[i], -p[i + 1])); return new THREE.ShapeGeometry(new THREE.Shape(pts)).rotateX(-Math.PI / 2); });
  const lay = (geos, mat, dy, name) => {
    const list = geos.map((g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g.index ? g.toNonIndexed() : g; });
    if (!list.length) return;
    const g = mergeGeometries(list); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.position.set(X, y0 + dy, Z); m.receiveShadow = true; m.name = name; group.add(m);
  };
  lay(road, M.street, 0.06, 'osm-roads'); lay(foot, M.paving, 0.07, 'osm-paths');
  const away = (list) => list.filter((p) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return !busy(x / (p.length / 2), z / (p.length / 2)); });
  lay(flat(away(d.green)), M.lawn, 0.04, 'osm-green'); lay(flat(away(d.water)), M.water, 0.09, 'osm-water');
  /* деревья: настоящие + во дворах, где пусто */
  const free = (x, z) => !busy(x, z) && boxes.every(([bx, bz, rr]) => Math.hypot(x - bx, z - bz) > rr) && lines.every(([p, hw]) => {
    for (let i = 0; i + 3 < p.length; i += 2) { const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < hw + 1.5) return false; }
    return true;
  });
  for (const [x, z] of d.trees) if (free(x, z)) trees.push([...toLocal(X + x, Z + z), 0.8 + R() * 0.5]);
  const want = Math.round((DS.R * DS.R) / 260);
  for (let k = 0, got = 0; k < want * 4 && got < want; k++) {
    const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * (DS.R - 4), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (free(x, z)) { trees.push([...toLocal(X + x, Z + z), 0.7 + R() * 0.5]); got++; }
  }
  DS.n = n; DS.domes = domes.length;
}
// Ансамбль площади: три медресе с порталами (пештак), купола на барабанах, минарет. Общий стиль, не копия конкретного здания.
function ensemble(R) {
  const M = mats(), g = new THREE.Group();
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const madrasa = (x, z, ry) => {
    const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
    const put = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; s.add(m); return m; };
    put(new THREE.BoxGeometry(64, 11, 16), M.brick, 0, 5.5, 0);
    put(new THREE.BoxGeometry(64.4, 0.9, 16.4), M.tileDark, 0, 10.6, 0); // поясок изразцов
    put(new THREE.BoxGeometry(24, 24, 5), M.brick, 0, 12, 8.6); // портал
    put(new THREE.BoxGeometry(24.4, 2, 5.4), M.tile, 0, 23.2, 8.6);
    for (const px of [-11.4, 11.4]) put(new THREE.BoxGeometry(1.4, 22, 5.3), M.tile, px, 11, 8.6);
    put(new THREE.CircleGeometry(6.5, 32, 0, Math.PI), M.arch, 0, 12.5, 11.12); // стрельчатая ниша портала: полукруг над прямоугольником
    put(new THREE.PlaneGeometry(13, 12.5), M.arch, 0, 6.25, 11.12);
    for (const px of [-32, 32]) { put(new THREE.CylinderGeometry(1.9, 2.3, 16, 16), M.brick, px, 8, 8); put(new THREE.SphereGeometry(2.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.tile, px, 16, 8); }
    for (const px of [-16, 16]) { put(new THREE.CylinderGeometry(5.2, 5.2, 4, 24), M.brick, px, 13, -2); const dm = put(new THREE.SphereGeometry(5.4, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.tile, px, 15, -2); dm.scale.y = 1.35; }
  };
  madrasa(0, -58, 0); madrasa(-58, 0, Math.PI / 2); madrasa(58, 0, -Math.PI / 2);
  // минарет
  add(new THREE.CylinderGeometry(2.6, 4.2, 40, 20), M.brick, 30, 20, 34);
  for (const y of [12, 24, 36]) add(new THREE.CylinderGeometry(3.2 - y / 40, 3.4 - y / 40, 1.2, 20), M.tile, 30, y, 34);
  add(new THREE.CylinderGeometry(3.4, 2.6, 4, 20), M.brick, 30, 42, 34);
  add(new THREE.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.tile, 30, 44, 34);
  add(new THREE.CylinderGeometry(0.25, 0.25, 2.4, 8), M.post, 30, 47, 34); // шпиль
  return g;
}

// ---------- мир страны ----------
export async function createCountry(container, opts = {}) {
  const D = opts.data || (await loadCountry());
  const G = makeGround(D), meta = D.meta, M = mats();
  const quality = QUAL[opts.quality] ? opts.quality : (matchMedia('(pointer: coarse)').matches ? 'low' : 'mid'), Q = QUAL[quality];
  // города: высота площадки, радиус, выравнивание земли
  for (const q of D.osm?.list || []) { /* исторический центр крупнее условного города — город чуть растёт, но не наезжает на соседей */
    const c = meta.cities.find((k) => k.name === q.city); if (!c || !q.hist) continue;
    const base = cityRadius(c), room = Math.min(...meta.cities.filter((k) => k !== c).map((k) => Math.hypot(k.x - c.x, k.z - c.z) - cityRadius(k) - 20));
    c.minR = Math.round(Math.max(base, Math.min(q.R + 30, room)));
  }
  for (const c of meta.cities) { c.r = cityRadius(c); c.y = G.raw(c.x, c.z); G.flats.push({ x: c.x, z: c.z, y: c.y, r: c.r + 20, r2: c.r + 140 }); }
  for (const q of D.osm?.list || []) {
    const c = meta.cities.find((k) => k.name === q.city); if (!c || q.b.length < 20) continue;
    const R = Math.min(q.R, c.r - 20), off = q.src.startsWith('osm:') ? 0 : Math.max(0, Math.min(q.real, c.r - R - 12)); /* скачанный центр — в середине города */
    c.district = { x: c.x + Math.cos(q.dir) * off, z: c.z + Math.sin(q.dir) * off, R, near: q.near, data: q, n: 0 };
  }
  for (const c of meta.cities) c.plaza = !!c.old && !c.district?.data.hist; /* настоящий исторический центр вместо условного ансамбля */

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Q.ratio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9; renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Страна: WASD или стрелки — идти или ехать, F — сесть в машину или выйти, M — карта, Shift — бег');
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer), envTex = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; autoEnv(renderer); scene.environment = envTex; pm.dispose();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, Q.far + 1500);
  const SKY = new THREE.Color('#a9c7e3'), HAZE = new THREE.Color('#d9dccf');
  scene.fog = new THREE.Fog(HAZE, Q.far * 0.35, Q.far); scene.background = SKY;
  // небо: градиент от дымки у горизонта к голубому
  const skyGeo = new THREE.SphereGeometry(Q.far + 1000, 32, 16);
  const sky = new THREE.Mesh(skyGeo, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THREE.Color('#5d93c9') }, bot: { value: HAZE } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float t = pow(max(vP.y, 0.0), 0.55); gl_FragColor = vec4(mix(bot, top, t), 1.0); }' }));
  scene.add(sky);
  const hemi = new THREE.HemisphereLight('#d6e6ff', '#7d6f52', 0.75); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0d4', 2.8); sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400 }); scene.add(sun, sun.target);
  const SUN_DIR = new THREE.Vector3(-0.45, 0.8, 0.35).normalize();

  // ---- узнаваемые места: чаша Чарвака должна попасть в рельеф до его постройки ----
  const sights = prepareSights(G, meta, (x, z) => meta.border.some((ring) => inRing(x, z, ring)));
  // ---- гоночные трассы «Формулы UZ» у своих городов (площадки тоже выравниваются до рельефа) ----
  const circuits = prepareTracks(G, meta, D.tracks || [], (x, z) => meta.border.some((ring) => inRing(x, z, ring)), sights);
  // ---- далёкий рельеф всей страны (грубо) ----
  const { x0, z0, cell, w: GW, h: GH } = meta.grid, WX = (GW - 1) * cell, WZ = (GH - 1) * cell;
  const far = new THREE.Mesh(terrainGeo(G, x0, z0, Math.max(WX, WZ), 80), M.ground); far.position.y = -2.5; far.receiveShadow = false; scene.add(far);
  const chunks = new Map(); // ключ → { mesh, lod, extra }
  const NCX = Math.ceil((GW - 1) / CHUNK), NCZ = Math.ceil((GH - 1) / CHUNK), CS = CHUNK * cell;
  // ---- дороги и реки: заранее нарезаем по кускам ----
  const ribbons = new Map(); // ключ куска → [{ pts, i0, i1, kind }]
  const lanes = []; // для машин: точки дорог с направлениями
  const keyOf = (x, z) => `${Math.floor((x - x0) / CS)},${Math.floor((z - z0) / CS)}`;
  function bucket(list, kind, step) {
    for (const it of list) {
      const pts = resample(it.pts || it, step); if (pts.length < 2) continue;
      if (kind !== 'river') lanes.push({ pts, kind });
      let start = 0, key = keyOf(pts[0].x, pts[0].z);
      for (let i = 1; i < pts.length; i++) {
        const k2 = keyOf(pts[i].x, pts[i].z);
        if (k2 !== key || i === pts.length - 1) { if (!ribbons.has(key)) ribbons.set(key, []); ribbons.get(key).push({ pts, i0: start, i1: i, kind, name: it.name }); start = i; key = k2; }
      }
    }
  }
  bucket(meta.roads.map((r) => ({ pts: r.pts })).filter((r, i) => meta.roads[i].kind === 'highway'), 'highway', 9);
  bucket(meta.roads.map((r) => ({ pts: r.pts })).filter((r, i) => meta.roads[i].kind !== 'highway'), 'road', 9);
  bucket(meta.rivers, 'river', 12);
  const RIVER_W = { Амударья: 46, Сырдарья: 34, Зарафшан: 16, Нарын: 22, Пяндж: 22 };
  // озёра
  const lakeGroup = new THREE.Group(); scene.add(lakeGroup);
  for (const l of meta.lakes) {
    const ys = l.ring.map(([x, z]) => G.raw(x, z)).sort((a, b) => a - b), level = ys[Math.floor(ys.length * 0.3)] + 0.2;
    const sh = new THREE.Shape(l.ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), M.water); mesh.position.y = level; mesh.receiveShadow = true; lakeGroup.add(mesh);
  }
  const sightObj = buildSights(scene, G, sights, M);
  const trackObj = buildTracks(scene, G, circuits);
  // пограничные столбы (зелёный верх) — видно, где кончается страна
  const posts = [];
  for (const ring of meta.border) for (const p of resample(ring, 160)) posts.push(p);
  const postG = new THREE.CylinderGeometry(0.25, 0.3, 2.4, 6); postG.translate(0, 1.2, 0);
  const postM = new THREE.InstancedMesh(postG, M.post, posts.length), postT = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.5, 0.6).translate(0, 2.55, 0), M.postTop, posts.length);
  posts.forEach((p, i) => { const m4 = new THREE.Matrix4().makeTranslation(p.x, G.H(p.x, p.z), p.z); postM.setMatrixAt(i, m4); postT.setMatrixAt(i, m4); });
  scene.add(postM, postT);

  function buildChunk(ci, cj, lod) {
    const step = lod === 0 ? cell : lod === 1 ? cell * 2 : cell * 4, cx0 = x0 + ci * CS, cz0 = z0 + cj * CS;
    const mesh = new THREE.Mesh(terrainGeo(G, cx0, cz0, CS, step), M.ground); mesh.receiveShadow = true;
    const extra = [];
    if (lod <= 1) for (const rb of ribbons.get(`${ci},${cj}`) || []) {
      const river = rb.kind === 'river', width = river ? RIVER_W[rb.name] || 18 : rb.kind === 'highway' ? 16 : 9.5;
      const geo = ribbon(G, rb.pts, rb.i0, rb.i1, width, river ? 0.45 : 0.14, river, 0);
      const m = new THREE.Mesh(geo, river ? M.water : rb.kind === 'highway' ? M.highway : M.road); m.receiveShadow = true; extra.push(m);
    }
    if (lod <= 1) extra.push(...vegMeshes(G, scatter(G, cx0, cz0, CS, lod, (ribbons.get(`${ci},${cj}`) || []).filter((r) => r.kind !== 'river'))));
    scene.add(mesh, ...extra);
    return { mesh, extra, lod };
  }
  function dropChunk(ch) { scene.remove(ch.mesh, ...ch.extra); ch.mesh.geometry.dispose(); ch.extra.forEach((m) => (m.isInstancedMesh ? m.dispose() : m.geometry.dispose())); } // у растительности геометрия общая — её не трогаем

  // ---- города рядом ----
  const cityObjs = new Map();
  function updateCities(px, pz) {
    for (const c of meta.cities) {
      const d = Math.hypot(c.x - px, c.z - pz), on = d < Q.far + c.r;
      if (on && !cityObjs.has(c.name)) { cityObjs.set(c.name, buildCity(G, c, scene, insideUz)); return; } // по одному за раз
      if (!on && d > Q.far + c.r + 300 && cityObjs.has(c.name)) { cityObjs.get(c.name).dispose(); cityObjs.delete(c.name); }
    }
  }
  function solidsNear(x, z) { const out = []; for (const [name, o] of cityObjs) { const c = meta.cities.find((q) => q.name === name); if (Math.hypot(c.x - x, c.z - z) < c.r + 60) out.push(...o.solids); } return out; }
  // столкновение круга с домами: вытолкнуть наружу
  function collide(pos, rad, solids) {
    let hit = false;
    for (const s of solids) {
      const dx = pos.x - s.x, dz = pos.z - s.z; if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue;
      const lx = dx * s.ca + dz * s.sa, lz = -dx * s.sa + dz * s.ca; // в осях дома (поворот −ang)
      const qx = Math.max(-s.hw, Math.min(s.hw, lx)), qz = Math.max(-s.hd, Math.min(s.hd, lz)), ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
      if (d < rad) {
        let nx, nz, push;
        if (d > 1e-4) { nx = ex / d; nz = ez / d; push = rad - d; } else { const ox = s.hw - Math.abs(lx), oz = s.hd - Math.abs(lz); if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; push = ox + rad; } else { nx = 0; nz = Math.sign(lz) || 1; push = oz + rad; } }
        pos.x += (nx * s.ca - nz * s.sa) * push; pos.z += (nx * s.sa + nz * s.ca) * push; hit = true;
      }
    }
    return hit;
  }

  const insideUz = (x, z) => meta.border.some((ring) => inRing(x, z, ring));
  // ---- игрок и машина ----
  const start = meta.cities.find((c) => c.name === opts.start) || meta.cities.find((c) => c.capital) || meta.cities[0];
  const me = await createCharacter(opts.body || 'worker', opts.cfg || {});
  scene.add(me.group);
  const player = { pos: new THREE.Vector3(), yaw: 0, inCar: false, vy: 0, onGround: true };
  const hex = (c) => /^#[0-9a-f]{6}$/i.test(c || ''); const carColor = hex(opts.carColor) ? opts.carColor : hex(opts.cfg?.top) ? opts.cfg.top : '#e5e7eb'; // по умолчанию — цвета вашей одежды // этот цвет видят и другие игроки
  const car = { g: makeAuto(savedCar().id, savedCar().color || carColor, { hi: true }), pos: new THREE.Vector3(), yaw: 0, v: 0, steer: 0, bumps: 0, bumpT: 0, frozen: false };
  car.g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(car.g);
  // ночью: фары своей машины, звёзды и луна
  const headlight = new THREE.SpotLight('#fff4dc', 0, 60, 0.5, 0.45, 1.2); headlight.visible = false; scene.add(headlight, headlight.target);
  const stars = (() => {
    const n = 1400, pos = new Float32Array(n * 3), R = Q.far + 700;
    for (let i = 0; i < n; i++) { const u = Math.random(), v = 0.04 + Math.random() * 0.96, th = u * Math.PI * 2, ph = Math.acos(v); pos.set([Math.sin(ph) * Math.cos(th) * R, Math.cos(ph) * R, Math.sin(ph) * Math.sin(th) * R], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#dbe4ff', size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
    const moonT = canvasTex(128, 128, (g2, w, h) => { const gr = g2.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2); gr.addColorStop(0, '#fffbe8'); gr.addColorStop(0.42, '#f3efe0'); gr.addColorStop(0.46, 'rgba(240,236,220,0.35)'); gr.addColorStop(1, 'rgba(240,236,220,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, w, h); }, false);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonT, fog: false, depthWrite: false })); moon.position.set(-R * 0.45, R * 0.55, -R * 0.5); moon.scale.setScalar(R * 0.09); pts.add(moon);
    pts.visible = false; pts.renderOrder = -1; scene.add(pts); return pts;
  })();
  const carUD = () => car.g.userData;
  /* свободные точки на улицах города: по сетке от центра наружу, мимо площади и настоящего квартала, по эту сторону границы.
     Сначала — точки «своего» города (соседние близко: Бухара и Каган) */
  function streetSpots(c) {
    const ang = rng(strHash(c.name))() * Math.PI * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
    const cand = [];
    for (const d of [40, 98, 120, 156, 214, 272, 330, 388]) for (const s of [1, -1]) for (const l of [32, -26]) cand.push([l, s * d], [s * d, l]);
    const spots = cand.filter(([lx, lz]) => Math.hypot(lx, lz) < c.r - 10 && !(c.plaza && Math.abs(lx) < 100 && Math.abs(lz) < 100)).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
      .map(([lx, lz]) => [c.x + lx * ca - lz * sa, c.z + lx * sa + lz * ca, -ang]).filter(([x, z]) => !c.district || Math.hypot(x - c.district.x, z - c.district.z) > c.district.R + 8);
    const ok = ([sx, sz]) => insideUz(sx, sz) && insideUz(sx + 3.2 * ca, sz + 3.2 * sa);
    const good = spots.filter(ok);
    return [...good.filter((p) => placeName(p[0], p[1]).city === c.name), ...good.filter((p) => placeName(p[0], p[1]).city !== c.name)];
  }
  function placeAt(c) {
    const ang = rng(strHash(c.name))() * Math.PI * 0.5, ca = Math.cos(ang), sa = Math.sin(ang);
    const [x, z] = streetSpots(c)[0] || [c.x, c.z];
    car.pos.set(x, G.H(x, z), z); car.yaw = -ang; car.v = 0;
    player.pos.set(x + 3.2 * ca, 0, z + 3.2 * sa); player.pos.y = G.H(player.pos.x, player.pos.z); player.yaw = car.yaw; player.inCar = false;
    camState.yaw = car.yaw + Math.PI; camState.dist = 9;
  }
  const camState = { yaw: 0, pitch: 0.32, dist: 9, target: new THREE.Vector3() };
  const keys = new Set(); let joy = { x: 0, y: 0, run: false };
  placeAt(start);
  // ворота единого мира: участок, живой квартал, базар, гараж «Формулы»
  const home = meta.cities.find((c) => c.name === opts.home) || start;
  const gates = planGates(meta.cities, home.name, streetSpots, (c) => circuits.some((q) => q.city === c.name), (x, z) => insideUz(x, z) && G.lakeW(x, z) < 0.3);
  const tl = opts.t || ((x) => x); // перевод подписей на холсте (язык интерфейса)
  const gateObj = buildGates(scene, G, gates, tl);
  let gateNear = null, friendGates = [], friendObj = null;
  const gateAt = (p, R) => { const a = gateObj.near(p, R), b = friendObj?.near(p, R); if (!a || !b) return a || b; return Math.hypot(a.x - p.x, a.z - p.z) <= Math.hypot(b.x - p.x, b.z - p.z) ? a : b; };
  const gateLabel = (q) => (q.kind === 'friend' ? `${q.online ? '🟢' : q.icon} ${tl(q.title)}: ${q.handle}` : `${q.icon} ${tl(q.title)}`);
  if (opts.at && Number.isFinite(opts.at.x) && Number.isFinite(opts.at.z) && insideUz(opts.at.x, opts.at.z)) { /* вернулись из ворот — туда же, пешком, машина рядом */
    const a = opts.at, yaw = Number(a.yaw) || 0;
    player.pos.set(a.x, G.H(a.x, a.z), a.z); player.yaw = yaw; camState.yaw = yaw + Math.PI;
    car.pos.set(a.x - Math.cos(yaw) * 4, 0, a.z + Math.sin(yaw) * 4); car.pos.y = G.H(car.pos.x, car.pos.z); car.yaw = yaw;
  }

  // ---- машины на дорогах ----
  const traffic = [];
  const KINDS = ['sedan', 'sedan', 'hatchback_sports', 'suv', 'van', 'taxi', 'sedan', 'suv'];
  function spawnTraffic() {
    if (traffic.length >= Q.traffic) return;
    for (let tries = 0; tries < 6; tries++) {
      const lane = lanes[Math.floor(Math.random() * lanes.length)], i = Math.floor(Math.random() * (lane.pts.length - 1)), p = lane.pts[i];
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z); if (d < 120 || d > 700) continue;
      const g = makeAuto(KINDS[Math.floor(Math.random() * KINDS.length)]); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
      traffic.push({ g, lane, s: i + Math.random(), dir: Math.random() < 0.5 ? 1 : -1, v: lane.kind === 'highway' ? 24 + Math.random() * 10 : 14 + Math.random() * 6 });
      return;
    }
  }
  function lanePos(t, out) {
    const pts = t.lane.pts, i = Math.max(0, Math.min(pts.length - 2, Math.floor(t.s))), f = t.s - i, a = pts[i], b = pts[i + 1];
    const off = (t.lane.kind === 'highway' ? 3.6 : 2.2) * (t.dir > 0 ? -1 : 1);
    out.x = a.x + (b.x - a.x) * f + a.lx * off; out.z = a.z + (b.z - a.z) * f + a.lz * off;
    out.dx = (b.x - a.x) * t.dir; out.dz = (b.z - a.z) * t.dir; return out;
  }
  const lp = {};
  function tickTraffic(dt) {
    if (Math.random() < 0.3) spawnTraffic();
    const cp = player.inCar ? car.pos : player.pos;
    for (let k = traffic.length - 1; k >= 0; k--) {
      const t = traffic[k];
      lanePos(t, lp);
      const ahead = Math.hypot(lp.x + lp.dx * 0.5 - cp.x, lp.z + lp.dz * 0.5 - cp.z) < 9; // впереди игрок — притормозить
      const segLen = Math.hypot(lp.dx, lp.dz) || 1, v = ahead ? 0 : t.v;
      t.s += (v * dt * t.dir) / segLen;
      if (t.s <= 0 || t.s >= t.lane.pts.length - 1) t.dir *= -1, t.s = Math.max(0.01, Math.min(t.lane.pts.length - 1.01, t.s));
      lanePos(t, lp);
      const y = G.H(lp.x, lp.z);
      t.g.position.set(lp.x, y, lp.z); t.g.rotation.y = Math.atan2(lp.dx, lp.dz);
      const ud = t.g.userData; if (ud.wheels) for (const w of ud.wheels) w.rotation.x += (v * dt) / ud.wheelR;
      if (Math.hypot(lp.x - cp.x, lp.z - cp.z) > 900) { scene.remove(t.g); traffic.splice(k, 1); }
    }
  }

  // ---- управление ----
  const visible = () => container.isConnected && container.offsetParent !== null && !document.hidden;
  const onKey = (e) => {
    if (!visible() || /input|textarea|select/i.test(e.target?.tagName || '')) return;
    const k = e.code;
    if (e.type === 'keydown') {
      if (k === 'KeyF') { e.preventDefault(); toggleCar(); return; }
      if (k === 'KeyM') { e.preventDefault(); toggleMap(); return; }
      if (k === 'KeyJ') { e.preventDefault(); life?.toggleJobs(); return; }
      if (k === 'KeyH') { e.preventDefault(); api.horn(); return; }
      if (k === 'KeyE') { e.preventDefault(); if (!api.enterGate()) api.greet(); return; }
      if (k === 'Space' && !player.inCar) jump();
      if (/^(Arrow|Key[WASD]|Space)/.test(k)) e.preventDefault();
      keys.add(k);
    } else keys.delete(k);
  };
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey);
  let drag = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.focus(); });
  window.addEventListener('pointerup', () => { drag = null; });
  const onMoveP = (e) => { if (!drag) return; camState.yaw -= (e.clientX - drag.x) * 0.006; camState.pitch = Math.max(0.05, Math.min(1.2, camState.pitch + (e.clientY - drag.y) * 0.004)); drag = { x: e.clientX, y: e.clientY }; camState.free = 1.2; };
  window.addEventListener('pointermove', onMoveP);
  renderer.domElement.addEventListener('wheel', (e) => { e.preventDefault(); camState.dist = Math.max(4, Math.min(40, camState.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
  function jump() { if (player.onGround && !player.inCar) { player.vy = 5; player.onGround = false; me.play('jump', 0.1); } }
  function toggleCar() {
    if (player.inCar) { // выйти слева от машины
      player.inCar = false; const lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw);
      player.pos.set(car.pos.x + lx * 2.2, 0, car.pos.z + lz * 2.2); player.pos.y = G.H(player.pos.x, player.pos.z); me.group.visible = true; camState.dist = 7; say('Вы вышли из машины');
    } else if (player.pos.distanceTo(car.pos) < 6) { player.inCar = true; me.group.visible = false; camState.dist = 10; say('За рулём: W — газ, S — тормоз и назад, A/D — руль, F — выйти'); }
    else say('Машина далеко — подойдите к ней ближе (она отмечена на карте)');
  }

  // ---- интерфейс поверх: место, скорость, мини-карта, карта ----
  const hud = document.createElement('div'); hud.className = 'uzhud';
  hud.innerHTML = `<div class="uzplace"><b></b><small></small></div><div class="uzspeed"></div><canvas class="uzmini" width="180" height="180" aria-label="${tl('Мини-карта')}"></canvas><div class="uzmsg" role="status"></div><button type="button" class="uzgate" hidden></button>
    <div class="uzmap" hidden><canvas></canvas><div class="uzmapbar"><b>🗺 Узбекистан</b><span class="muted">Нажмите на город — переедете туда вместе с машиной. M — закрыть.</span><button type="button" class="secondary" data-uzclose>Закрыть</button></div></div>`;
  container.appendChild(hud);
  hud.querySelector('.uzgate').addEventListener('click', () => api.enterGate());
  const mapImg = drawMapImage(D); { // Чарвак — на карте тоже
    const b = sights.find((q) => q.id === 'charvak').basin, g = mapImg.getContext('2d'); g.save(); g.translate((b.x - x0) / cell, (b.z - z0) / cell); g.rotate(b.ang); g.fillStyle = '#5b8fb5'; g.beginPath(); g.ellipse(0, 0, (b.rx * 1.05) / cell, (b.rz * 1.05) / cell, 0, 0, 7); g.fill(); g.restore(); }
  const mini = hud.querySelector('.uzmini'), mctx = mini.getContext('2d');
  const bigWrap = hud.querySelector('.uzmap'), big = bigWrap.querySelector('canvas');
  let msgT = 0; const say = (t) => { const el = hud.querySelector('.uzmsg'); el.textContent = t; el.classList.add('on'); clearTimeout(msgT); msgT = setTimeout(() => el.classList.remove('on'), 4500); };
  const toPx = (x, z) => [(x - x0) / cell, (z - z0) / cell];
  function drawMini() {
    const p = player.inCar ? car.pos : player.pos, [cx, cy] = toPx(p.x, p.z), S = 180, zoom = 2.2, half = S / zoom / 2;
    mctx.save(); mctx.fillStyle = '#9a8f78'; mctx.fillRect(0, 0, S, S);
    mctx.drawImage(mapImg, cx - half, cy - half, half * 2, half * 2, 0, 0, S, S);
    for (const c of meta.cities) { const [x, y] = toPx(c.x, c.z), u = (x - cx + half) * zoom, v = (y - cy + half) * zoom; if (u < -40 || v < -10 || u > S + 40 || v > S + 10) continue; mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.arc(u, v, 3.5, 0, 7); mctx.fill(); mctx.font = '600 11px system-ui'; mctx.strokeStyle = 'rgba(0,0,0,.6)'; mctx.lineWidth = 3; mctx.strokeText(tl(c.name), u + 5, v + 4); mctx.fillText(tl(c.name), u + 5, v + 4); }
    for (const q of circuits) { const [x, y] = toPx(q.x, q.z); if (Math.abs((x - cx) * zoom) > S || Math.abs((y - cy) * zoom) > S) continue; mctx.strokeStyle = '#1f2937'; mctx.lineWidth = 2.5; mctx.beginPath(); q.line.forEach((pt, i) => { const [a, b] = toPx(pt.x, pt.z), u = (a - cx + half) * zoom, v = (b - cy + half) * zoom; if (i) mctx.lineTo(u, v); else mctx.moveTo(u, v); }); mctx.closePath(); mctx.stroke(); }
    const tg = life?.target(); if (tg) { const [x, y] = toPx(tg.x, tg.z); let u = (x - cx) * zoom, v = (y - cy) * zoom; const L = Math.hypot(u, v), mx = S / 2 - 10; if (L > mx) { u *= mx / L; v *= mx / L; } mctx.fillStyle = '#facc15'; mctx.strokeStyle = '#111'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(S / 2 + u, S / 2 + v, 6, 0, 7); mctx.fill(); mctx.stroke(); }
    for (const s2 of peers.values()) { const [x, y] = toPx(s2.target.x, s2.target.z), u = (x - cx + half) * zoom, v = (y - cy + half) * zoom; if (u < 0 || v < 0 || u > S || v > S) continue; mctx.fillStyle = '#22c55e'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(u, v, 5, 0, 7); mctx.fill(); mctx.stroke(); }
    if (!player.inCar) { const [x, y] = toPx(car.pos.x, car.pos.z); mctx.fillStyle = '#2563eb'; mctx.fillRect((x - cx + half) * zoom - 4, (y - cy + half) * zoom - 4, 8, 8); }
    const yaw = player.inCar ? car.yaw : player.yaw;
    mctx.translate(S / 2, S / 2); mctx.rotate(-yaw + Math.PI); mctx.fillStyle = '#ef4444'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 2;
    mctx.beginPath(); mctx.moveTo(0, -9); mctx.lineTo(6, 7); mctx.lineTo(0, 3); mctx.lineTo(-6, 7); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  }
  function drawBig() {
    const W = Math.min(container.clientWidth - 24, 1100), Hh = Math.round((W * GH) / GW); big.width = W * devicePixelRatio; big.height = Hh * devicePixelRatio; big.style.width = W + 'px'; big.style.height = Hh + 'px';
    const g = big.getContext('2d'), k = big.width / GW; g.drawImage(mapImg, 0, 0, big.width, big.height);
    g.font = `600 ${12 * devicePixelRatio}px system-ui`; g.textBaseline = 'middle';
    for (const c of meta.cities) { const [x, y] = toPx(c.x, c.z); g.fillStyle = c.capital ? '#facc15' : '#fff'; g.beginPath(); g.arc(x * k, y * k, (c.capital ? 6 : 4) * devicePixelRatio, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 1.5; g.stroke(); g.lineWidth = 3 * devicePixelRatio; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(tl(c.name), x * k + 8 * devicePixelRatio, y * k); g.fillStyle = '#fff'; g.fillText(tl(c.name), x * k + 8 * devicePixelRatio, y * k); }
    for (const q of sights) { const [x, y] = toPx(q.x, q.z); g.font = `${16 * devicePixelRatio}px system-ui`; g.fillText(q.icon, x * k - 8 * devicePixelRatio, y * k); g.font = `600 ${11 * devicePixelRatio}px system-ui`; g.lineWidth = 3 * devicePixelRatio; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(tl(q.name), x * k + 12 * devicePixelRatio, y * k); g.fillStyle = '#fde68a'; g.fillText(tl(q.name), x * k + 12 * devicePixelRatio, y * k); g.fillStyle = '#fff'; }
    g.font = `600 ${12 * devicePixelRatio}px system-ui`;
    for (const q of circuits) { const [x, y] = toPx(q.x, q.z); g.font = `${14 * devicePixelRatio}px system-ui`; g.fillText('🏁', x * k - 7 * devicePixelRatio, y * k + 5 * devicePixelRatio); }
    const tg = life?.target(); if (tg) { const [x, y] = toPx(tg.x, tg.z); g.fillStyle = '#facc15'; g.beginPath(); g.arc(x * k, y * k, 8 * devicePixelRatio, 0, 7); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 2 * devicePixelRatio; g.stroke(); }
    for (const s2 of peers.values()) { const [x, y] = toPx(s2.target.x, s2.target.z); g.fillStyle = '#22c55e'; g.beginPath(); g.arc(x * k, y * k, 6 * devicePixelRatio, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * devicePixelRatio; g.stroke(); g.lineWidth = 3 * devicePixelRatio; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(s2.handle, x * k + 9 * devicePixelRatio, y * k + 14 * devicePixelRatio); g.fillStyle = '#bbf7d0'; g.fillText(s2.handle, x * k + 9 * devicePixelRatio, y * k + 14 * devicePixelRatio); }
    const p = player.inCar ? car.pos : player.pos, [px, py] = toPx(p.x, p.z); g.fillStyle = '#ef4444'; g.beginPath(); g.arc(px * k, py * k, 7 * devicePixelRatio, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * devicePixelRatio; g.stroke();
  }
  function toggleMap(on = bigWrap.hidden) { bigWrap.hidden = !on; if (on) drawBig(); }
  big.addEventListener('click', (e) => {
    const r = big.getBoundingClientRect(), gx = ((e.clientX - r.left) / r.width) * GW, gy = ((e.clientY - r.top) / r.height) * GH;
    let best = null, bd = 1e9; for (const c of meta.cities) { const [x, y] = toPx(c.x, c.z), d = Math.hypot(x - gx, y - gy); if (d < bd) { bd = d; best = c; } }
    if (best && bd < 30) { travel(best.name); toggleMap(false); }
  });
  hud.querySelector('[data-uzclose]').addEventListener('click', () => toggleMap(false));
  function travel(name) { const c = meta.cities.find((q) => q.name === name); if (!c) return false; placeAt(c); player.inCar = true; me.group.visible = false; camState.dist = 10; say(`🚗 ${c.name}`); lastPlace = ''; return true; }

  // жители и задания
  let life = null;
  life = createLife({ scene, G, meta, cityObjs, player, car, say, hud, Q, lanes, inside: insideUz, frameFor: cityFrame, hideMe: (h) => { me.group.visible = !h; }, camBehind: () => { camState.yaw = car.yaw + Math.PI; }, camYaw: () => camState.yaw });

  function placeName(x, z) {
    let city = null, best = 1e9; for (const c of meta.cities) { const d = Math.hypot(c.x - x, c.z - z); if (d < c.r + 40 && d - c.r < best) { best = d - c.r; city = c; } }
    const region = meta.regions.find((r) => r.rings.some((ring) => inRing(x, z, ring)))?.name || '';
    const inside = meta.border.some((ring) => inRing(x, z, ring)), sight = sights.filter((q) => Math.hypot(q.x - x, q.z - z) < q.r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    const circ = circuits.find((q) => Math.hypot(q.x - x, q.z - z) < q.R + 20);
    const ds = city?.district && Math.hypot(city.district.x - x, city.district.z - z) < city.district.R ? city.district : null;
    return { city: city?.name || null, region, inside, sight: circ ? `🏁 ${circ.name}` : sight?.name || (ds ? `🏙 Настоящий квартал: ${ds.near}` : null), track: circ?.id || null, osm: !!ds };
  }

  // ---- другие игроки: персонаж, своя машина, имя над головой, реплики ----
  const peers = new Map(); // id → { group, char, carG, tag, bubble, target, yaw, anim, car, v, cc, handle }
  const mySlot = { group: me.group, bubble: null, bubbleUntil: 0, car: false };
  let meId = null, myName = '', greetFrom = null;
  let emoteCb = null, onMoveCb = null, lastSent = { t: -9, key: '' }, simT = 0;
  async function addPeer(p) {
    if (peers.has(p.id)) removePeer(p.id);
    const slot = { group: new THREE.Group(), char: null, carG: null, target: new THREE.Vector3(p.x, p.y, p.z), yaw: p.yaw || 0, anim: p.anim || 'idle', car: !!p.car, v: p.v || 0, cc: p.cc || '', ck: p.ck || '', handle: p.handle, bubble: null, bubbleUntil: 0, until: 0 };
    peers.set(p.id, slot);
    slot.group.position.set(p.x, p.y, p.z); scene.add(slot.group);
    slot.tag = tagSprite(p.handle); slot.tag.scale.multiplyScalar(2.2); slot.tag.position.y = 2.15; slot.group.add(slot.tag); // крупнее: камера в стране дальше
    try {
      const c = await createCharacter(p.body, p.cfg || {});
      if (peers.get(p.id) !== slot) return;
      c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      slot.char = c; slot.group.add(c.group); c.play(slot.anim, 0);
    } catch {}
  }
  function removePeer(id) { const s2 = peers.get(id); if (!s2) return; scene.remove(s2.group); if (s2.carG) scene.remove(s2.carG); s2.char?.mixer.stopAllAction(); peers.delete(id); }
  function tickPeers(dt) {
    simT += dt;
    for (const s2 of peers.values()) {
      const g = s2.group, d = Math.hypot(s2.target.x - player.pos.x, s2.target.z - player.pos.z);
      if (g.position.distanceTo(s2.target) > 60) g.position.copy(s2.target); else g.position.lerp(s2.target, 1 - Math.exp(-dt * 8));
      g.visible = d < Q.far * 0.8;
      if (s2.car) {
        if (!s2.carG) { s2.carG = makeAuto(s2.ck || 'lochin', s2.cc || '#64748b'); s2.carG.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(s2.carG); }
        s2.carG.visible = g.visible; s2.carG.position.copy(g.position); s2.carG.position.y = G.H(g.position.x, g.position.z);
        let dy = s2.yaw - s2.carG.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s2.carG.rotation.y += dy * Math.min(1, dt * 8);
        const ud = s2.carG.userData; if (ud.wheels) for (const w of ud.wheels) w.rotation.x += (s2.v * dt) / ud.wheelR;
        if (s2.char) s2.char.group.visible = false; s2.tag.position.y = 2.3;
      } else {
        if (s2.carG) s2.carG.visible = false; s2.tag.position.y = 2.15;
        if (s2.char) { s2.char.group.visible = true; let dy = s2.yaw - s2.char.group.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s2.char.group.rotation.y += dy * Math.min(1, dt * 10); s2.char.play(simT < s2.until ? s2.emote : s2.anim, 0.2); if (d < 150) s2.char.mixer.update(dt); }
        if (!player.inCar) { const rx = player.pos.x - g.position.x, rz = player.pos.z - g.position.z, dd = Math.hypot(rx, rz); if (dd < 0.8 && dd > 1e-3) { player.pos.x += (rx / dd) * (0.8 - dd); player.pos.z += (rz / dd) * (0.8 - dd); } }
      }
      if (s2.bubble && simT > s2.bubbleUntil) { g.remove(s2.bubble); s2.bubble = null; }
      s2.tag.visible = !s2.bubble;
    }
    if (mySlot.bubble) { const host = player.inCar ? car.g : me.group; if (mySlot.bubble.parent !== host) { mySlot.bubble.parent?.remove(mySlot.bubble); host.add(mySlot.bubble); mySlot.bubble.position.y = player.inCar ? 2.4 : 2.45; } if (simT > mySlot.bubbleUntil) { mySlot.bubble.parent?.remove(mySlot.bubble); mySlot.bubble = null; } }
    // своё положение — другим: до 10 раз в секунду, если что-то изменилось, и раз в 2 с в любом случае
    if (onMoveCb) {
      const P = player.inCar ? car.pos : player.pos, yaw = player.inCar ? car.yaw : player.yaw, anim = player.inCar ? 'idle' : player.anim || 'idle';
      const key = `${P.x.toFixed(1)},${P.z.toFixed(1)},${yaw.toFixed(2)},${anim},${player.inCar}`;
      if ((key !== lastSent.key && simT - lastSent.t > 0.1) || simT - lastSent.t > 2) { lastSent = { t: simT, key }; onMoveCb({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), yaw: +yaw.toFixed(2), anim, car: player.inCar ? 1 : 0, v: +(player.inCar ? car.v : 0).toFixed(1), cc: car.g.userData.paint, ck: car.g.userData.auto }); }
    }
  }

  // ---- кадр ----
  let night = false, running = true, last = performance.now(), acc = 0, lastPlace = '', placeInfo = { city: null, region: '', inside: true }, lastChunkCheck = -1;
  const v3 = new THREE.Vector3();
  const gps = { on: false, x: 0, z: 0, moved: 0 }; /* GPS-пробежка: смещения в метрах (восток, юг), без координат */
  function step(dt) {
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + joy.y;
    const side = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joy.x;
    const near = solidsNear(player.inCar ? car.pos.x : player.pos.x, player.inCar ? car.pos.z : player.pos.z);
    if (player.inCar) {
      const thr = Math.max(-1, Math.min(1, fwd)), st = Math.max(-1, Math.min(1, side));
      if (thr > 0) car.v += (car.v < 0 ? 14 : 7.5) * thr * dt; else if (thr < 0) car.v += (car.v > 0 ? -16 : -5) * -thr * dt;
      car.v -= car.v * (thr ? 0.08 : 0.45) * dt; if (!thr && Math.abs(car.v) < 0.3) car.v = 0;
      car.v = Math.max(-9, Math.min(44, car.v));
      car.steer += (st * 0.55 - car.steer) * Math.min(1, dt * 6);
      car.yaw -= (car.v / 2.7) * Math.tan(car.steer) * dt * (1 / (1 + Math.abs(car.v) / 40));
      const old = car.pos.clone();
      if (car.frozen) car.v = 0;
      car.pos.x += Math.sin(car.yaw) * car.v * dt; car.pos.z += Math.cos(car.yaw) * car.v * dt;
      car.bumpT -= dt; const bump = () => { if (car.bumpT <= 0 && Math.abs(car.v) > 3) car.bumps++; car.bumpT = 0.8; }; // удары считают задания (хрупкий груз, оценка пассажира)
      if (car.frozen) car.v = 0;
      if (collide(car.pos, 2.1, near)) { bump(); car.v *= -0.25; }
      for (const s2 of peers.values()) { if (!s2.car || !s2.carG) continue; const dx = car.pos.x - s2.carG.position.x, dz = car.pos.z - s2.carG.position.z, d = Math.hypot(dx, dz); if (d < 4 && d > 1e-3) { bump(); car.pos.x += (dx / d) * (4 - d); car.pos.z += (dz / d) * (4 - d); car.v *= 0.5; } }
      for (const t of traffic) { const dx = car.pos.x - t.g.position.x, dz = car.pos.z - t.g.position.z, d = Math.hypot(dx, dz); if (d < 4) { bump(); car.pos.x += (dx / d) * (4 - d); car.pos.z += (dz / d) * (4 - d); car.v *= 0.3; } }
      if (!placeName(car.pos.x, car.pos.z).inside && placeName(old.x, old.z).inside) { car.pos.copy(old); car.v *= -0.2; say('Граница Узбекистана — дальше дороги нет'); }
      else if (G.lakeW(car.pos.x, car.pos.z) > 0.6 && G.lakeW(old.x, old.z) <= 0.6) { car.pos.copy(old); car.v *= -0.2; say('Дальше вода'); }
      // по земле: высота и наклон по четырём точкам
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), hf = G.H(car.pos.x + fx * 1.6, car.pos.z + fz * 1.6), hb = G.H(car.pos.x - fx * 1.6, car.pos.z - fz * 1.6);
      const hl = G.H(car.pos.x + fz * 0.9, car.pos.z - fx * 0.9), hr = G.H(car.pos.x - fz * 0.9, car.pos.z + fx * 0.9);
      car.pos.y = (hf + hb + hl + hr) / 4;
      car.g.position.copy(car.pos); car.g.rotation.set(0, 0, 0); car.g.rotateY(car.yaw); car.g.rotateX(Math.max(-0.45, Math.min(0.45, -Math.atan2(hf - hb, 3.2)))); car.g.rotateZ(Math.max(-0.35, Math.min(0.35, Math.atan2(hl - hr, 1.8))));
      const ud = carUD(); if (ud.wheels) for (const w of ud.wheels) w.rotation.x += (car.v * dt) / ud.wheelR;
      player.pos.copy(car.pos); player.yaw = car.yaw;
      if (!camState.free) { const d = angDiff(car.yaw + Math.PI, camState.yaw); camState.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 2.5 * (0.3 + Math.min(1, Math.abs(car.v) / 10))); } // камера плавно за машиной
    } else {
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || joy.run, sp = run ? 8 : 4;
      const mx = Math.max(-1, Math.min(1, side)), mz = Math.max(-1, Math.min(1, fwd)), m = Math.hypot(mx, mz);
      const gl = gps.on ? Math.hypot(gps.x, gps.z) : 0; let gpsMv = false;
      if (gl > 0.05 && m <= 0.05) { /* догоняем настоящие шаги плавно: обычно бегом, при отставании — быстрее */
        const k = Math.min(1, (Math.max(3.2, gl * 1.2) * dt) / gl), sx = gps.x * k, sz = gps.z * k, old = player.pos.clone();
        gps.x -= sx; gps.z -= sz; player.pos.x += sx; player.pos.z += sz; player.yaw = Math.atan2(sx, sz); gpsMv = true;
        collide(player.pos, 0.4, near);
        if (!placeName(player.pos.x, player.pos.z).inside && placeName(old.x, old.z).inside) { player.pos.copy(old); gps.x = gps.z = 0; say('Граница Узбекистана — дальше персонаж не побежит'); }
        else if (G.lakeW(player.pos.x, player.pos.z) > 0.6 && G.lakeW(old.x, old.z) <= 0.6) { player.pos.copy(old); gps.x = gps.z = 0; say('Дальше вода'); }
        gps.moved += Math.hypot(player.pos.x - old.x, player.pos.z - old.z);
      }
      if (m > 0.05) {
        const a = camState.yaw + Math.PI, dx = (Math.sin(a) * mz + Math.cos(a) * -mx) , dz = (Math.cos(a) * mz - Math.sin(a) * -mx);
        const L = Math.hypot(dx, dz) || 1, old = player.pos.clone();
        player.pos.x += (dx / L) * sp * Math.min(1, m) * dt; player.pos.z += (dz / L) * sp * Math.min(1, m) * dt;
        player.yaw = Math.atan2(dx, dz);
        collide(player.pos, 0.4, near); { const dx2 = player.pos.x - car.pos.x, dz2 = player.pos.z - car.pos.z, d = Math.hypot(dx2, dz2); if (d < 2.4) { player.pos.x += (dx2 / d) * (2.4 - d); player.pos.z += (dz2 / d) * (2.4 - d); } }
        if (!placeName(player.pos.x, player.pos.z).inside && placeName(old.x, old.z).inside) { player.pos.copy(old); say('Граница Узбекистана'); }
        else if (G.lakeW(player.pos.x, player.pos.z) > 0.6 && G.lakeW(old.x, old.z) <= 0.6) { player.pos.copy(old); say('Дальше вода — купаться здесь нельзя'); }
      }
      const gy = G.H(player.pos.x, player.pos.z);
      player.vy -= 14 * dt; player.pos.y += player.vy * dt;
      if (player.pos.y <= gy) { player.pos.y = gy; player.vy = 0; player.onGround = true; }
      me.group.position.copy(player.pos); me.group.rotation.y += angDiff(player.yaw, me.group.rotation.y) * Math.min(1, dt * 10);
      player.anim = !player.onGround ? 'jump' : gpsMv ? 'run' : m > 0.05 ? (run ? 'run' : 'walk') : 'idle'; me.play(player.anim, 0.2); me.mixer.update(dt);
    }
    if (camState.free) camState.free = Math.max(0, camState.free - dt);
    // камера
    const tgt = player.inCar ? car.pos : player.pos;
    camState.target.lerp(v3.set(tgt.x, tgt.y + (player.inCar ? 1.6 : 1.5), tgt.z), 1 - Math.exp(-dt * 10));
    const dist = camState.dist * (player.inCar ? 1 + Math.abs(car.v) / 60 : 1);
    camera.position.set(camState.target.x + Math.sin(camState.yaw) * Math.cos(camState.pitch) * dist, camState.target.y + Math.sin(camState.pitch) * dist, camState.target.z + Math.cos(camState.yaw) * Math.cos(camState.pitch) * dist);
    const gy2 = G.H(camera.position.x, camera.position.z) + 1; if (camera.position.y < gy2) camera.position.y = gy2;
    camera.lookAt(camState.target); camera.fov = 60 + (player.inCar ? Math.min(14, Math.abs(car.v) * 0.3) : 0); camera.updateProjectionMatrix();
    sun.position.copy(tgt).addScaledVector(SUN_DIR, 200); sun.target.position.copy(tgt); sky.position.copy(camera.position);
    tickTraffic(dt);
    life?.tick(dt);
    tickPeers(dt);
    sightObj.tick(dt, tgt, Q.far);
    trackObj.tick(tgt, Q.far);
    gateObj.tick(dt, tgt, Q.far); friendObj?.tick(dt, tgt, Q.far);
    if (headlight.visible) { headlight.position.set(car.pos.x, car.pos.y + 1, car.pos.z); headlight.target.position.set(car.pos.x + Math.sin(car.yaw) * 20, car.pos.y, car.pos.z + Math.cos(car.yaw) * 20); }
    stars.position.copy(camera.position);
  }
  function chunksTick(force) {
    const p = player.inCar ? car.pos : player.pos, ci = Math.floor((p.x - x0) / CS), cj = Math.floor((p.z - z0) / CS), R = Math.ceil(Q.far / CS);
    const want = new Map();
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
      if (i < 0 || j < 0 || i >= NCX || j >= NCZ) continue;
      const cx = x0 + (i + 0.5) * CS, cz = z0 + (j + 0.5) * CS, d = Math.hypot(cx - p.x, cz - p.z) - CS * 0.7;
      if (d > Q.far) continue;
      want.set(`${i},${j}`, d < 500 ? 0 : d < 1300 ? 1 : 2);
    }
    for (const [k, ch] of chunks) if (!want.has(k)) { dropChunk(ch); chunks.delete(k); }
    let built = 0;
    const order = [...want].sort((a, b) => a[1] - b[1]);
    for (const [k, lod] of order) {
      const ch = chunks.get(k); if (ch && ch.lod === lod) continue;
      if (ch) dropChunk(ch);
      const [i, j] = k.split(',').map(Number); chunks.set(k, buildChunk(i, j, lod));
      if (++built >= (force ? 999 : 2)) break;
    }
    return built;
  }
  function hudTick() {
    const p = player.inCar ? car.pos : player.pos; placeInfo = placeName(p.x, p.z);
    const name = placeInfo.sight || placeInfo.city || (placeInfo.inside ? placeInfo.region : 'За границей'), sub = placeInfo.sight || placeInfo.city ? placeInfo.region : placeInfo.inside ? 'Узбекистан' : '';
    if (name !== lastPlace) { hud.querySelector('.uzplace b').textContent = name; hud.querySelector('.uzplace small').textContent = sub; lastPlace = name; }
    const sp = hud.querySelector('.uzspeed'); sp.hidden = !player.inCar; if (player.inCar) sp.textContent = `${Math.round(Math.abs(car.v) * 3.6)} км/ч`;
    drawMini();
    updateCities(p.x, p.z);
    const gn = gateAt(p, player.inCar ? 7 : 4.5), gb = hud.querySelector('.uzgate');
    if (gn !== gateNear) { gateNear = gn; gb.hidden = !gn; if (gn) gb.textContent = `${matchMedia('(pointer: coarse)').matches ? '👆' : 'E —'} ${gateLabel(gn)}`; }
  }
  function resize() { const w = container.clientWidth || 800, h = container.clientHeight || 500; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  chunksTick(true); updateCities(player.pos.x, player.pos.z); updateCities(player.pos.x, player.pos.z);
  let hudT = 0, loaded = false;
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    if (!visible()) { last = now; return; }
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; // метка кадра бывает чуть раньше времени запуска
    step(dt); chunksTick(false);
    hudT -= dt; if (hudT <= 0) { hudT = 0.2; hudTick(); }
    renderer.render(scene, camera); loaded = true;
  }
  requestAnimationFrame(loop);
  hudTick();
  say(`${start.name}. Машина рядом: подойдите и нажмите F. M — карта страны.`);

  function dispose() {
    running = false; ro.disconnect();
    window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('pointermove', onMoveP);
    for (const ch of chunks.values()) dropChunk(ch); chunks.clear();
    for (const o of cityObjs.values()) o.dispose(); cityObjs.clear();
    for (const t of traffic) scene.remove(t.g); traffic.length = 0;
    life?.dispose(); gateObj.dispose(); friendObj?.dispose(); for (const id of [...peers.keys()]) removePeer(id);
    far.geometry.dispose(); renderer.dispose(); renderer.domElement.remove(); hud.remove();
  }
  const api = {
    uz: true, dispose,
    gates: () => [...gates, ...friendGates].map((q) => ({ id: q.id, kind: q.kind, city: q.city, title: q.title, icon: q.icon, x: Math.round(q.x), z: Math.round(q.z), home: q.kind !== 'friend' && q.city === home.name, ...(q.handle ? { handle: q.handle, online: q.online, guests: q.guests } : {}) })),
    setFriends(list) { /* ворота к друзьям: [{ handle, home, guests }] из /api/world/visits; без изменений — не перестраиваем */
      const key = JSON.stringify((list || []).map((f) => [f.handle, !!f.home, f.guests || 0]));
      if (key === friendObj?.key) return friendGates.length;
      friendObj?.dispose(); gateNear = null;
      friendGates = planFriendGates(list || [], home, gates, (x, z) => insideUz(x, z) && G.lakeW(x, z) < 0.3);
      friendObj = buildGates(scene, G, friendGates, tl); friendObj.key = key;
      return friendGates.length;
    },
    home: () => home.name, say,
    goGate(id) { /* к воротам пешком: на пару шагов перед аркой */
      const q = [...gates, ...friendGates].find((g2) => g2.id === id); if (!q) return false;
      if (player.inCar) toggleCar();
      const x = q.x + Math.sin(q.yaw) * 3, z = q.z + Math.cos(q.yaw) * 3;
      player.pos.set(x, G.H(x, z), z); player.yaw = q.yaw + Math.PI; camState.yaw = q.yaw; chunksTick(true); updateCities(x, z); hudTick(); return true;
    },
    enterGate() { /* стоим у ворот — сказать странице, куда идём, и где вернуться */
      const p = player.inCar ? car.pos : player.pos, q = gateAt(p, player.inCar ? 7 : 4.5); if (!q) return null;
      const at = { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, yaw: Math.round(player.yaw * 100) / 100 };
      const out = { id: q.id, kind: q.kind, city: q.city, title: q.title, at, ...(q.handle ? { handle: q.handle } : {}) };
      if (opts.onGate) opts.onGate(out); else say(gateLabel(q));
      return out;
    }, setWeather() {}, setQuality() {}, setResidents() {},
    onMove(fn) { onMoveCb = fn; lastSent = { t: -9, key: '' }; },
    peerJoin: addPeer, peerLeave: removePeer, clearPeers() { for (const id of [...peers.keys()]) removePeer(id); },
    peerMove(id, d) { const s2 = peers.get(id); if (!s2) return; s2.target.set(d.x, d.y, d.z); s2.yaw = d.yaw; s2.anim = d.anim; s2.car = !!d.car; s2.v = d.v || 0; if ((d.cc && d.cc !== s2.cc) || (d.ck && d.ck !== s2.ck)) { s2.cc = d.cc || s2.cc; s2.ck = d.ck || s2.ck; if (s2.carG) { scene.remove(s2.carG); s2.carG = null; } } },
    peerSay(id, text) { const s2 = id === 'me' ? mySlot : peers.get(id); if (!s2) return; if (s2.bubble) s2.group.remove(s2.bubble); s2.bubble = tagSprite(text, { bubble: true }); s2.bubble.scale.multiplyScalar(2); s2.bubble.center.set(0.5, 0); s2.bubble.position.y = s2.car ? 2.4 : 2.45; s2.group.add(s2.bubble); s2.bubbleUntil = simT + 6; },
    peerEmote(id, k, to) {
      const s2 = peers.get(id); if (!s2) return;
      if (k === 'greet') { s2.emote = 'wave'; s2.until = simT + 2.5; this.peerSay(id, to === meId ? `👋 Салам, ${myName || 'друг'}!` : '👋 Салам!'); if (to === meId) { greetFrom = { id, t: simT }; say(`👋 ${s2.handle} здоровается с вами — E, чтобы ответить`); } return; }
      if (k === 'horn') { s2.hornUntil = simT + 0.6; if (Math.hypot(s2.target.x - player.pos.x, s2.target.z - player.pos.z) < 150) say(`📯 ${s2.handle} сигналит`); return; } s2.emote = k; s2.until = simT + 2.5; },
    peers: () => [...peers.entries()].map(([id, s2]) => ({ id, handle: s2.handle, x: +s2.target.x.toFixed(1), z: +s2.target.z.toFixed(1), car: s2.car, anim: s2.anim, bubble: !!s2.bubble, loaded: !!s2.char, visible: s2.group.visible, dist: Math.round(Math.hypot(s2.target.x - player.pos.x, s2.target.z - player.pos.z)) })),
    // подъехать к другому игроку: на машине, позади него по той же улице
    meet(id) { const s2 = peers.get(id); if (!s2) return false; const x = s2.target.x - Math.sin(s2.yaw) * 9, z = s2.target.z - Math.cos(s2.yaw) * 9; player.inCar = true; me.group.visible = false; car.pos.set(x, G.H(x, z), z); car.yaw = s2.yaw; car.v = 0; camState.yaw = car.yaw + Math.PI; chunksTick(true); hudTick(); say(`🚗 Вы рядом с ${s2.handle}`); return true; },
    sayMe: (text) => api.peerSay('me', text),
    horn() { if (!player.inCar) return false; say('📯 Би-бип!'); emoteCb?.('horn'); return true; },
    onEmote(fn) { emoteCb = fn; },
    state: () => ({ loaded, camYaw: camState.yaw, night, lamps: [...cityObjs.values()].reduce((n, o) => n + o.lamps, 0), x: (player.inCar ? car.pos : player.pos).x, z: (player.inCar ? car.pos : player.pos).z, y: (player.inCar ? car.pos : player.pos).y, inCar: player.inCar, speed: Math.abs(car.v) * 3.6, place: placeInfo, chunks: chunks.size, cities: [...cityObjs.keys()], traffic: traffic.length }),
    sights: () => sights.map((q) => ({ id: q.id, name: q.name, icon: q.icon, x: q.x, z: q.z, inside: q.inside })),
    districts: () => meta.cities.filter((c) => c.district).map((c) => ({ city: c.name, near: c.district.near, x: c.district.x, z: c.district.z, R: c.district.R, real: c.district.data.b.length, built: cityObjs.get(c.name)?.real ?? null, hist: !!c.district.data.hist, domes: cityObjs.get(c.name)?.domes ?? null })),
    blocked(x, z) { return solidsNear(x, z).some((q) => { const dx = x - q.x, dz = z - q.z; return Math.abs(dx * q.ca + dz * q.sa) < q.hw - 0.4 && Math.abs(-dx * q.sa + dz * q.ca) < q.hd - 0.4; }); },
    solidNear() { const p = player.inCar ? car.pos : player.pos; let best = null, bd = 1e9; for (const q of solidsNear(p.x, p.z)) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } } return best && { ...best }; },
    face(x, z) { const p = player.inCar ? car.pos : player.pos; camState.yaw = Math.atan2(p.x - x, p.z - z); },
    gpsRun(on) { gps.on = !!on; gps.x = gps.z = 0; if (on) { gps.moved = 0; if (player.inCar) toggleCar(); } return gps.on; },
    gpsStep(east, north) { if (!gps.on || !Number.isFinite(east) || !Number.isFinite(north)) return; if (Math.hypot(east, north) > 60) return; gps.x += east; gps.z -= north; },
    gpsState: () => ({ on: gps.on, pending: Math.hypot(gps.x, gps.z), moved: gps.moved }),
    view(dist, pitch) { camState.dist = dist; camState.pitch = pitch; return { ...camState }; },
    goDistrict(name) { /* пешком на настоящую улицу квартала */
      const c = meta.cities.find((k) => k.name === name), ds = c?.district; if (!ds) return false;
      let best = null, bd = 1e9; for (const r of ds.data.roads) for (let i = 2; i < r.length; i += 2) { const d = Math.hypot(r[i], r[i + 1]); if (!r[1] && d < bd && d < ds.R - 10 && !onPlaza(c, ds.x + r[i], ds.z + r[i + 1], 10)) { bd = d; best = [r[i], r[i + 1]]; } }
      const [x, z] = best ? [ds.x + best[0], ds.z + best[1]] : [ds.x + (c.x - ds.x) * 0.9, ds.z + (c.z - ds.z) * 0.9];
      if (player.inCar) { player.inCar = false; me.group.visible = true; }
      player.pos.set(x, G.H(x, z), z); camState.yaw = Math.atan2(x - ds.x, z - ds.z); camState.dist = 22; camState.pitch = 0.5; /* камера смотрит в квартал */ chunksTick(true); hudTick(); say(`🏙 ${name}: настоящий квартал — ${ds.near}`); lastPlace = ''; return true;
    },
    visit(id) { const q = sights.find((x) => x.id === id); if (!q?.spot) return false; player.inCar = true; me.group.visible = false; car.pos.set(q.spot.x, G.H(q.spot.x, q.spot.z), q.spot.z); car.yaw = q.spot.yaw; car.v = 0; camState.yaw = car.yaw + Math.PI; camState.dist = 14; camState.pitch = 0.2; chunksTick(true); hudTick(); say(`${q.icon} ${q.name}`); lastPlace = ''; return true; },
    night: () => night, waterAt: (x, z) => G.lakeW(x, z),
    cities: () => meta.cities.map((c) => ({ name: c.name, pop: c.pop, old: c.old, capital: c.capital })),
    travel, toggleCar, toggleMap, jump,
    joystick: (x, y, run = false) => { joy = { x, y, run }; },
    // трассы «Формулы UZ»: список, приехать, заезд на время, общий заезд (место на старте и команды — от сервера)
    circuits: () => { const p = player.inCar ? car.pos : player.pos; return circuits.map((q) => ({ id: q.id, name: q.name, city: q.city, len: q.len, real: q.real, relax: q.relax, x: Math.round(q.x), z: Math.round(q.z), dist: Math.round(Math.hypot(q.x - p.x, q.z - p.z)) })).sort((a, b) => a.dist - b.dist); },
    plan: (id, laps = 1) => { const q = circuits.find((c) => c.id === id); if (!q) return null; const pl = racePlan(q, laps); return { id, name: q.name, city: q.city, laps, per: pl.per, cps: pl.cps.length, len: pl.len, start: pl.start }; },
    goCircuit(id) { const q = circuits.find((c) => c.id === id); if (!q) return false; const s0 = racePlan(q, 1).slot(9); player.inCar = true; me.group.visible = false; car.pos.set(s0.x, G.H(s0.x, s0.z), s0.z); car.yaw = s0.yaw; car.v = 0; camState.yaw = car.yaw + Math.PI; chunksTick(true); hudTick(); say(`🏁 ${q.name} · ${q.city}`); lastPlace = ''; return true; },
    raceOn(id, { laps = 1, slot = 0, wait = 3, online = false, onCp, onFinish } = {}) {
      const q = circuits.find((c) => c.id === id); if (!q) return false;
      const pl = racePlan(q, Math.max(1, Math.min(3, laps | 0)));
      const ok = life.startCircuit({ id, name: q.name, city: q.city, cps: pl.cps, per: pl.per, laps: pl.laps, slot: pl.slot(slot), wait, online, onCp, onFinish, lights: (k) => trackObj.lights(id, k) });
      chunksTick(true); hudTick(); return ok;
    },
    raceGo: (wait) => life.circuitGo(wait), raceResult: (r) => life.circuitResult(r),
    // E: рядом игрок — здороваемся с ним (он увидит), иначе — с прохожим
    greet() {
      const P = player.inCar ? car.pos : player.pos; let best = null, bd = 9;
      if (greetFrom && simT - greetFrom.t < 15 && peers.has(greetFrom.id)) { best = greetFrom.id; bd = 0; }
      if (!best) for (const [id, s2] of peers) { const d = Math.hypot(s2.target.x - P.x, s2.target.z - P.z); if (d < bd) { bd = d; best = id; } }
      if (best) { const s2 = peers.get(best); greetFrom = null; if (!player.inCar) me.play('wave', 0.15); this.peerSay('me', `👋 Салам, ${s2.handle}!`); emoteCb?.('greet', best); return true; }
      return life.greet();
    },
    setMe(id, name) { meId = id; myName = name || ''; },
    emote(k) { if (!['wave', 'jump', 'sit'].includes(k)) return false; if (player.inCar) { say('Сначала выйдите из машины (F)'); return false; } me.play(k, 0.15); emoteCb?.(k); return true; },
    // снимок экрана — сразу в файл на этом устройстве, никуда не отправляется
    photo() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/jpeg', 0.92); }, toggleJobs: (on) => life.toggleJobs(on), cancelJob: () => life.cancel(), offers: () => life.offers(), startJob: (k) => life.start(k), life: () => life.state(),
    // для проверок: несколько шагов без отрисовки
    simulate(sec, { throttle = 0, steer = 0 } = {}) { joy = { x: steer, y: throttle, run: false }; for (let t = 0; t < sec; t += 1 / 30) step(1 / 30); joy = { x: 0, y: 0, run: false }; chunksTick(true); hudTick(); },
    teleport(x, z) { (player.inCar ? car.pos : player.pos).set(x, G.H(x, z), z); chunksTick(true); hudTick(); },
    height: (x, z) => G.H(x, z),
    // для проверок: на ближайшую трассу, по направлению дороги
    teleportRoad(lat, lon) {
      const x = (lon - meta.proj.lon0) * meta.proj.kx, z = -(lat - meta.proj.lat0) * meta.proj.kz; let best = null, bd = 1e12;
      for (const l of lanes) if (l.kind === 'highway') for (const p of l.pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
      if (!best) return false;
      player.inCar = true; me.group.visible = false; car.pos.set(best.x - best.lx * 3.6, 0, best.z - best.lz * 3.6); car.yaw = Math.atan2(best.dx, best.dz); car.v = 0; camState.yaw = car.yaw + Math.PI;
      chunksTick(true); hudTick(); return true;
    },
    teleportLL(lat, lon) { const x = (lon - meta.proj.lon0) * meta.proj.kx, z = -(lat - meta.proj.lat0) * meta.proj.kz; this.teleport(x, z); },
    setTime(h) { const dark = h < 6 || h > 19.5; night = dark; sun.intensity = dark ? 0.1 : 2.8; hemi.intensity = dark ? 0.24 : 0.75; hemi.color.set(dark ? '#8fa8ff' : '#d6e6ff'); renderer.toneMappingExposure = dark ? 0.42 : 0.9; M.lampHead.emissiveIntensity = dark ? 2.2 : 0; M.pool.visible = dark; headlight.visible = dark; headlight.intensity = dark ? 900 : 0; stars.visible = dark; sightObj.setNight(dark); scene.environment = dark ? null : envTex; /* ночью без «студийных» отражений, иначе всё светится */ M.facade.userData.u.uNight.value = dark ? 1 : 0; setAutoLights(dark); scene.background = dark ? new THREE.Color('#0b1220') : SKY; sky.visible = !dark; scene.fog.color.set(dark ? '#0b1220' : HAZE); },
  };
  return api;
}
