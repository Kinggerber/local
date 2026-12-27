// Реалистичные фасады для моделей домов и высоток (Kenney, CC0). У них одна текстура-палитра: стены, окна
// и отделка различаются только цветом клетки. При загрузке каждая вершина размечается по цвету палитры
// (стена / стекло / тёмная отделка), а шейдер рисует:
//  - стены: штукатурка или кирпич, тон свой у каждого дома, у земли — чуть темнее (пыль, брызги);
//  - окна: тёмное отражающее стекло, вечером часть окон светится тёплым светом (у каждого окна — свой «жилец»);
//  - отделку и цоколь: бетон с фактурой.
import * as THREE from './vendor/three/three.module.min.js';

export const night = { value: 0 }; // 0 — день, 1 — ночь (мир меняет по солнцу)

// ---------- фактуры (серые, тон даёт палитра) ----------
function canvasTex(draw, n = 256) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  draw(c.getContext('2d'), n);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function rnd(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let TEX = null;
function textures() {
  if (TEX) return TEX;
  // кирпич: 4 кирпича по ширине, 16 рядов на рисунок (≈ 1 × 1 м), перевязка со сдвигом, светлый шов
  const brick = canvasTex((g, n) => {
    const r = rnd(5); g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, n, n);
    const bw = n / 4, bh = n / 16;
    for (let row = 0; row < 16; row++) for (let i = -1; i < 5; i++) {
      const x = i * bw + (row % 2 ? bw / 2 : 0), l = 120 + r() * 70 | 0;
      g.fillStyle = `rgb(${l},${l - 4},${l - 8})`; g.fillRect(x + 2, row * bh + 2, bw - 4, bh - 3);
    }
    for (let i = 0; i < 4000; i++) { const l = 80 + r() * 120 | 0; g.fillStyle = `rgba(${l},${l},${l},0.35)`; g.fillRect(r() * n, r() * n, 1, 1); }
  });
  // штукатурка: мелкое зерно и мягкие разводы
  const plaster = canvasTex((g, n) => {
    const r = rnd(9); g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 30; i++) { const x = r() * n, y = r() * n, rad = 30 + r() * 60, l = 200 + r() * 55 | 0; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${l},${l},${l},0.45)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = gr; g.fillRect(0, 0, n, n); }
    for (let i = 0; i < 16000; i++) { const l = 175 + r() * 80 | 0; g.fillStyle = `rgba(${l},${l},${l},0.5)`; g.fillRect(r() * n, r() * n, 1, 1); }
  });
  // бетон: плиты 2 × 1 м со швами, зерно
  const concrete = canvasTex((g, n) => {
    const r = rnd(13); g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 12000; i++) { const l = 140 + r() * 100 | 0; g.fillStyle = `rgba(${l},${l},${l},0.5)`; g.fillRect(r() * n, r() * n, 1 + r(), 1 + r()); }
    g.fillStyle = 'rgba(90,90,90,0.6)'; g.fillRect(0, 0, n, 2); g.fillRect(0, n / 2, n, 2); g.fillRect(0, 0, 2, n);
  });
  return (TEX = { brick, plaster, concrete });
}

// тона стен (sRGB): штукатурка — тёплый белый, песочный, светло-жёлтый, серо-голубой, терракота; кирпич — красный и жёлтый
const PALETTE = ['#e9e4da', '#d9c7a7', '#e6d39a', '#c4c9cc', '#c98f6b', '#c0785a', '#d4b27c'].map((h) => new THREE.Color(h));
const BRICK_FROM = 5; // с этого номера — кирпич

// ---------- разметка вершин по цвету палитры ----------
function pixels(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  // загрузчик glTF отдаёт ImageBitmap уже перевёрнутым (imageOrientation: flipY): клетка палитры = (u, v) как есть
  return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
}
function kindOf(r, g, b) {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (b - r > 44 && b > g + 12) return 2;      // стекло (голубые клетки)
  if (lum > 110 && sat < 45) return 1;         // стена (белые, светло-серые и сине-серые)
  if (lum < 110 && sat < 35) return 3;         // тёмная отделка, цоколь, рамы
  return 0;                                    // прочее (крыши, двери, вывески) — только приглушить
}
function mark(mesh, px, tex) {
  const geo = mesh.geometry;
  if (geo.attributes.aKind) return;
  const uv = geo.attributes.uv, n = geo.attributes.position.count, k = new Float32Array(n), v = new THREE.Vector2();
  tex.updateMatrix();
  for (let i = 0; i < n; i++) {
    if (!uv) break;
    v.set(uv.getX(i), uv.getY(i)).applyMatrix3(tex.matrix);
    const x = Math.min(px.w - 1, Math.max(0, Math.floor((v.x - Math.floor(v.x)) * px.w))), y = Math.min(px.h - 1, Math.max(0, Math.floor((v.y - Math.floor(v.y)) * px.h)));
    // клетки палитры — вертикальные градиенты (ряды по 1/4 высоты): роль определяем по верхнему цвету клетки
    const top = Math.min(px.h - 1, Math.floor(y / (px.h / 4)) * (px.h / 4) + 2), o = (top * px.w + x) * 4;
    k[i] = kindOf(px.d[o], px.d[o + 1], px.d[o + 2]);
  }
  geo.setAttribute('aKind', new THREE.BufferAttribute(k, 1));
}

// ---------- шейдер ----------
function patch(m) {
  const T = textures();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tBrick: { value: T.brick }, tPlaster: { value: T.plaster }, tConcrete: { value: T.concrete }, uNight: night, uPal: { value: PALETTE.map((c) => c.clone()) } });
    sh.vertexShader = 'attribute float aKind;\nvarying float vKind;\nvarying vec3 vFP;\nvarying vec3 vFN;\nvarying vec4 vBld;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vKind = aKind;
      vFP = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vFN = normalize(mat3(modelMatrix) * objectNormal);
      vec3 o = modelMatrix[3].xyz;
      vBld = vec4(fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453), o.y, 0.0, 0.0);`);
    sh.fragmentShader = `uniform sampler2D tBrick; uniform sampler2D tPlaster; uniform sampler2D tConcrete; uniform float uNight; uniform vec3 uPal[${PALETTE.length}];
      varying float vKind; varying vec3 vFP; varying vec3 vFN; varying vec4 vBld;
      float fHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      vec3 tri(sampler2D t, float s, vec3 w) { return texture2D(t, vFP.zy * s).rgb * w.x + texture2D(t, vFP.xz * s).rgb * w.y + texture2D(t, vFP.xy * s).rgb * w.z; }
      ` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 fw = pow(abs(normalize(vFN)), vec3(4.0)); fw /= (fw.x + fw.y + fw.z);
        float fGlass = 0.0; vec3 fGlow = vec3(0.0);
        float fLow = 1.0 - 0.22 * smoothstep(1.6, 0.0, vFP.y - vBld.y);  // у земли темнее
        if (vKind > 0.5 && vKind < 1.5) {
          int pi = int(floor(vBld.x * ${PALETTE.length}.0));
          vec3 base = uPal[0];
          for (int i = 0; i < ${PALETTE.length}; i++) if (i == pi) base = uPal[i];
          vec3 tx = pi >= ${BRICK_FROM} ? tri(tBrick, 1.0, fw) : tri(tPlaster, 0.45, fw);
          diffuseColor.rgb = base * tx * (pi >= ${BRICK_FROM} ? 1.5 : 1.08) * fLow;
        } else if (vKind > 1.5 && vKind < 2.5) {
          fGlass = 1.0;
          diffuseColor.rgb = mix(vec3(0.10, 0.13, 0.16), vec3(0.22, 0.27, 0.32), clamp(normalize(vFN).y * 0.5 + 0.5, 0.0, 1.0)) * (0.85 + 0.3 * fHash(floor(vFP * 0.7)));
          vec3 cell = floor(vec3(vFP.x / 1.3, vFP.y / 2.9, vFP.z / 1.3));
          float h = fHash(cell + vec3(vBld.x * 17.0));
          float on = step(h, 0.32 * uNight) * step(0.5, fw.y < 0.5 ? 1.0 : 0.0);
          fGlow = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.9, 1.0), step(0.8, fHash(cell * 1.7))) * on * (0.9 + h);
        } else if (vKind > 2.5) {
          diffuseColor.rgb = vec3(0.30, 0.29, 0.28) * tri(tConcrete, 0.5, fw) * fLow;
        } else {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), 0.6);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fGlass > 0.5 ? 0.12 : max(roughnessFactor, 0.85);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = fGlass > 0.5 ? 0.35 : 0.0;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fGlow;');
  };
  m.customProgramCacheKey = () => 'facade4';
}

export const isFacade = (name) => /^(building_|skyscraper_)/.test(name);
// Подготовить загруженную модель дома (один раз на модель: геометрия и материал общие у всех копий)
export function facadeize(root) {
  const cache = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m?.map?.image) continue;
      if (!cache.has(m.map.image)) cache.set(m.map.image, pixels(m.map.image));
      mark(o, cache.get(m.map.image), m.map);
      if (!m.userData.facade) { patch(m); m.userData.facade = true; }
    }
  });
  return root;
}
