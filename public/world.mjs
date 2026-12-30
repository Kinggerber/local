// «Мой мир»: свой участок в живом мире. Персонаж с анимациями (CC0-модели Quaternius и Kenney, /models),
// ходьба с клавиатуры или джойстика, камера за спиной, столкновения, солнце и луна по реальному времени
// и городу, облака, дождь и снег по текущей погоде, питомец, фонари ночью.
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/three/meshopt_decoder.module.js';
import * as SkeletonUtils from './vendor/three/SkeletonUtils.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { makePart, ghostify } from './builder.mjs';
import { isFlora, makeFlora } from './flora.mjs';
import { isFacade, facadeize, night as facadeNight } from './facade.mjs';
import { isAuto, makeAuto, setAutoLights, autoEnv } from './autos.mjs';
import { humanize } from './people.mjs';

// ---------- персонажи ----------
// recolor: у модели отдельные материалы кожи, волос, одежды — красим в цвета вашего аватара
export const BODIES = {
  worker: { title: 'Мой стиль', recolor: true, icon: '🧍' },
  rogue: { title: 'Путешественник', recolor: true, icon: '🧭' },
  m_hoodie: { title: 'Худи', recolor: 'skin', icon: '🧥', colors: { purple: 'top' } },
  m_farmer: { title: 'Фермер', recolor: 'skin', icon: '🌾' },
  m_casual: { title: 'Повседневный', recolor: 'skin', icon: '👕' },
  m_beach: { title: 'Пляжный', recolor: 'skin', icon: '🏖️' },
  m_adventurer: { title: 'Искатель', recolor: 'skin', icon: '🗺️' },
  mini_male_a: { title: 'Артём', icon: '👦' }, mini_male_b: { title: 'Тимур', icon: '👦' }, mini_male_c: { title: 'Даниэль', icon: '👦' },
  mini_male_d: { title: 'Рустам', icon: '👦' }, mini_male_e: { title: 'Марк', icon: '👦' }, mini_male_f: { title: 'Лев', icon: '👦' },
  mini_female_a: { title: 'Лена', icon: '👧' }, mini_female_b: { title: 'Мадина', icon: '👧' }, mini_female_c: { title: 'Ева', icon: '👧' },
  mini_female_d: { title: 'Сабина', icon: '👧' }, mini_female_e: { title: 'Алиса', icon: '👧' }, mini_female_f: { title: 'Нигора', icon: '👧' },
  // Quaternius «Ultimate Modular Women» (CC0): одежда — как задумал автор, кожа и волосы — в цветах аватара
  w_casual: { title: 'Повседневная', recolor: 'skin', icon: '👩', female: true, colors: { orange: 'top' } },
  w_formal: { title: 'Нарядное платье', recolor: 'skin', icon: '💃', female: true, colors: { red: 'hairColor', limegreen: 'top' } }, // у этой модели волосы — материал «Red», платье — «LimeGreen»
  w_suit: { title: 'Деловой костюм', recolor: 'skin', icon: '👩‍💼', female: true },
  w_punk: { title: 'Панк', recolor: 'skin', icon: '🎸', female: true, colors: { pink: 'top' } },
  w_adventurer: { title: 'Путешественница', recolor: 'skin', icon: '🎒', female: true },
  w_medieval: { title: 'Рыцарь', recolor: 'skin', icon: '🛡️', female: true },
  w_worker: { title: 'Рабочая форма', recolor: 'skin', icon: '👷‍♀️', female: true },
  w_scifi: { title: 'Будущее', recolor: 'skin', icon: '👩‍🚀', female: true },
  w_soldier: { title: 'Спецформа', recolor: 'skin', icon: '🪖', female: true },
  w_witch: { title: 'Ведьма', recolor: 'skin', icon: '🧙‍♀️', female: true, h: 1.97 }, // со шляпой
};
// телосложение: ширина фигуры относительно обычной
export const BUILDS = { slim: { title: 'Худощавое', w: 0.9 }, normal: { title: 'Обычное', w: 1 }, athletic: { title: 'Спортивное', w: 1.07 }, heavy: { title: 'Полное', w: 1.2 } };
export const PETS = { cat: '🐱 Кот', shiba: '🐕 Сиба', pug: '🐶 Мопс', husky: '🐺 Хаски', fox: '🦊 Лиса', none: 'Без питомца' };
const RECOLOR = { skin: 'skin', hair: 'hairColor', hair_white: 'hairColor', eyebrows: 'hairColor', shirt: 'top', undershirt: 'top', pants: 'bottom', socks: 'shoes', boots: 'shoes', eyes: 'eyes', pupil: 'eyes' };
// анимации у разных авторов называются по-разному: ищем по смыслу
const ANIMS = {
  idle: [/^idle$/, /^man_idle$/, /^idle_neutral$/, /^idle_2$/],
  walk: [/^walk$/, /^man_walk$/],
  run: [/^run$/, /^man_run$/, /^sprint$/, /^gallop$/],
  jump: [/^jump$/, /^man_jump$/, /^jump_loop$/, /^jump_start$/],
  sit: [/^sit$/, /^man_sitting$/],
  wave: [/^wave$/, /^emote-yes$/, /^man_clapping$/, /^interact$/],
};
const animName = (clip) => clip.name.split('|').pop().toLowerCase();

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
// Модели окружения (дома, забор, ящики, машины) у авторов яркие, «конфетные»: приглушаем насыщенность
// до натуральной один раз при загрузке. Персонажей и животных не трогаем — у них цвета кожи и шерсти.
const LIVE = new Set(['cat', 'shiba', 'pug', 'husky', 'fox', 'deer']);
// известные материалы моделей — натуральные цвета (дерево, камень, трава, металл)
const NATURAL = { grass: '#5b7f3a', leafsgreen: '#4f7a35', dirt: '#7a5a3f', wood: '#8a6a4c', woodbark: '#5e4634', wooddark: '#5f4734', woodinner: '#c9ae8a',
  stone: '#a7a49c', stonedark: '#85827a', metal: '#b9bcc0', metaldark: '#7d8187', metalred: '#8f4a2e', colorred: '#a8343a' };
// модели, у которых в текстуре «игрушечный» цвет: полностью снять цвет и задать натуральный тон
const TINT = { crate: '#a5835e' };
function naturalize(root, name) {
  const tint = TINT[name], amount = tint ? 1 : 0.6;
  const seen = new Set(), hsl = {};
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m?.color || seen.has(m)) continue;
      seen.add(m);
      if (m.map) { // цвета нарисованы в текстуре — снимаем насыщенность в шейдере
        m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), ${amount.toFixed(2)});`); };
        m.customProgramCacheKey = () => 'natural' + amount;
        if (tint) m.color.set(tint);
      }
      const nat = NATURAL[String(m.name).toLowerCase()];
      if (nat) { m.color.set(nat); continue; }
      m.color.getHSL(hsl);
      if (hsl.s < 0.12) continue;
      m.color.setHSL(hsl.h, hsl.s * (hsl.s > 0.35 ? 0.45 : 0.7), Math.min(hsl.l * 0.95, 0.68));
    }
  });
  return root;
}
const load = (name) => {
  if (!cache.has(name)) cache.set(name, loader.loadAsync(`/models/${name}.glb`).then((g) => (BODIES[name] ? (humanize(g.scene), g) : LIVE.has(name) ? g : ((isFacade(name) ? facadeize : naturalize)(g.scene, name), g))).catch((e) => { cache.delete(name); throw e; }));
  return cache.get(name);
};
// «неосвещаемые» материалы (KHR_materials_unlit) светились бы ночью — делаем обычными
const litCache = new WeakMap();
function lit(m) {
  if (!m.isMeshBasicMaterial) return m;
  if (!litCache.has(m)) {
    const n = new THREE.MeshStandardMaterial({ color: m.color, map: m.map, transparent: m.transparent, opacity: m.opacity, side: m.side, roughness: 0.9, metalness: 0, name: m.name });
    n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = m.customProgramCacheKey; // приглушение цветов (naturalize)
    litCache.set(m, n);
  }
  return litCache.get(m);
}
function prep(obj, { shadow = true } = {}) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = shadow; o.receiveShadow = true;
    if (o.isSkinnedMesh) o.frustumCulled = false;
    o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material);
  });
  return obj;
}
// Габариты как на экране: сначала обновить скелет, затем точный подсчёт по вершинам с учётом костей
function bounds(obj) {
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj, true);
}
// подогнать по высоте: ступни на земле
function fitHeight(obj, h) {
  const size = bounds(obj).getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(h / (size.y || 1));
  obj.position.y -= bounds(obj).min.y;
  return obj;
}
async function instance(name, { height = null, shadow = true } = {}) {
  if (isAuto(name)) { // машины строятся кодом в настоящих размерах (public/autos.mjs), у каждой свой цвет
    const o = makeAuto(name);
    if (!shadow) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return { object: o, clips: [] };
  }
  if (isFlora(name)) { // деревья и кусты строятся кодом (public/flora.mjs)
    const o = makeFlora(name);
    if (!shadow) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    if (height) fitHeight(o, height);
    return { object: o, clips: [] };
  }
  const g = await load(name);
  const o = prep(SkeletonUtils.clone(g.scene), { shadow });
  if (height) fitHeight(o, height);
  return { object: o, clips: g.animations };
}

export async function createCharacter(body, cfg = {}, { height = 1.75 } = {}) {
  const key = BODIES[body] ? body : 'worker';
  const { object, clips } = await instance(key);
  if (BODIES[key].recolor) {
    const onlySkin = BODIES[key].recolor === 'skin';
    object.traverse((o) => {
      if (!o.isMesh) return;
      o.material = [].concat(o.material).map((m) => {
        const name = String(m.name).toLowerCase();
        const k = name.startsWith('hair') ? 'hairColor' : name === 'skin' ? 'skin' : BODIES[key].colors?.[name] || (onlySkin ? null : RECOLOR[name]); // у некоторых образов — и основной цвет одежды
        if (name === 'skin_darker' && /^#[0-9a-f]{6}$/i.test(cfg.skin || '')) { const c = m.clone(); c.color.set(cfg.skin).multiplyScalar(0.86); return c; } // губы и тени лица — в тон кожи, чуть темнее
        if (!k || !/^#[0-9a-f]{6}$/i.test(cfg[k] || '')) return m;
        const c = m.clone(); c.color.set(cfg[k]); return c;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
  }
  const root = new THREE.Group();
  fitHeight(object, (BODIES[key].h || height) * (height / 1.75));
  // рост (150–200 см) и телосложение
  const k2 = Math.max(150, Math.min(200, Number(cfg.height) || 175)) / 175, w = BUILDS[cfg.build]?.w || 1;
  object.scale.multiplyScalar(k2); object.position.y *= k2; object.scale.x *= w; object.scale.z *= w;
  root.add(object);
  const mixer = new THREE.AnimationMixer(object);
  const actions = {};
  for (const [k, pats] of Object.entries(ANIMS)) {
    const clip = pats.map((p) => clips.find((c) => p.test(animName(c)))).find(Boolean);
    if (clip) actions[k] = mixer.clipAction(clip);
  }
  for (const k of ['jump', 'wave']) if (actions[k]) { actions[k].setLoop(THREE.LoopOnce, 1); actions[k].clampWhenFinished = true; }
  let current = null;
  function play(k, fade = 0.2) {
    const a = actions[k] || actions.idle;
    if (!a || a === current) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    current?.fadeOut(fade);
    current = a;
    current.userData = { key: k };
  }
  play('idle', 0);
  return { group: root, mixer, actions, play, get anim() { return current?.userData?.key || 'idle'; }, body: key };
}

// ---------- мир ----------
const SKY_R = 380;
// Фактуры земли: трава, плитка, асфальт, бетон. Серые, оттенок даёт цвет материала; рисуются один раз.
const surfTex = {};
function surfaceTexture(kind) {
  if (surfTex[kind]) return surfTex[kind];
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); let seed = kind.length * 7919; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const speck = (count, lo, hi, w, h, a = 1) => { for (let i = 0; i < count; i++) { const l = lo + r() * (hi - lo) | 0; g.fillStyle = `rgba(${l},${l},${l},${a})`; g.fillRect(r() * n, r() * n, w(), h()); } };
  if (kind === 'grass') {
    g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 40; i++) { const l = 150 + r() * 80 | 0, x = r() * n, y = r() * n, rad = 20 + r() * 50; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${l},${l},${l},0.5)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`); g.fillStyle = gr; g.fillRect(0, 0, n, n); }
    for (let i = 0; i < 9000; i++) { const l = 110 + r() * 145 | 0, x = r() * n, y = r() * n; g.strokeStyle = `rgba(${l},${l},${l},0.85)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 4); g.stroke(); }
  } else if (kind === 'asphalt') {
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, n, n);
    speck(14000, 60, 200, () => 1, () => 1, 0.7); speck(900, 40, 90, () => 1 + r() * 2, () => 1 + r() * 2, 0.6);
  } else { // paving / tiles: плиты со швами
    const step = kind === 'tiles' ? 64 : 32;
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y += step) for (let x = 0; x < n; x += step) { const l = 185 + r() * 50 | 0, off = kind === 'paving' && (y / step) % 2 ? step / 2 : 0; g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(x + off + 1, y + 1, step - 2, step - 2); if (off) g.fillRect(off - step + 1 + x, y + 1, step - 2, step - 2); }
    speck(5000, 150, 235, () => 1, () => 1, 0.5);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (surfTex[kind] = t);
}
// материал поверхности: фактура с повтором по размеру (tile — метров на один рисунок)
const TILE = { grass: 3, asphalt: 5, paving: 2, tiles: 2.4 };
function surface(kind, color, w, d, { rough = 0.95, vertexColors = false } = {}) {
  const map = surfaceTexture(kind).clone(); map.needsUpdate = true; map.repeat.set(w / TILE[kind], d / TILE[kind]);
  return new THREE.MeshStandardMaterial({ color, map, roughness: rough, vertexColors });
}
const QUALITY = {
  high: { ratio: 2, shadow: 2048, shadows: true, trees: 70, npcs: 18 },
  medium: { ratio: 1.5, shadow: 1024, shadows: true, trees: 45, npcs: 12 },
  low: { ratio: 1, shadow: 512, shadows: false, trees: 25, npcs: 8 },
};
export const autoQuality = () => (matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4 ? 'medium' : 'high');
// детерминированная случайность: мир одинаковый при каждом входе
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const PLOT = 16; // полуразмер участка, м

// высота земли: участок и дорога ровные, дальше — мягкие холмы (в городе ровно всё до пригорода)
let cityMode = false;
function groundY(x, z) {
  const d = Math.max(Math.abs(x), Math.abs(z));
  const flat = cityMode ? 96 : PLOT + 6;
  if (d < flat || (!cityMode && Math.abs(z - 26) < 8)) return 0;
  const k = Math.min(1, (d - flat) / 30);
  return k * (Math.sin(x * 0.045) * 2.2 + Math.cos(z * 0.05) * 1.8 + Math.sin((x + z) * 0.11) * 0.6 + 1.2);
}

function label(text, { w = 512, h = 128, bg = '#0f172acc', fg = '#fff', size = 54 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 28); g.fill();
  g.fillStyle = fg; g.font = `bold ${size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(T(text), w / 2, h / 2 + 2, w - 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// перевод подписей на холсте: язык интерфейса из i18n.js (на русском — как есть)
export const T = (x) => (globalThis.I18N ? globalThis.I18N.t(x) : x);

// подпись над головой: имя или реплика (спрайт всегда смотрит в камеру)
// житель: взрослые — люди с настоящими пропорциями (folk.mjs), дети и если модель не пришла — прежние фигуры
async function residentPerson(r) {
  if (!r.user && (r.age || 0) >= 18 && (r.scale || 1) > 0.9) try { const P = await import('./big-people.mjs'), f = r.gender ? r.gender === 'f' : BODIES[r.body]?.female || /^mini_female/.test(r.body || ''), n = [...String(r.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), job = /врач|доктор/i.test(r.role || '') ? 'doctor' : /повар/i.test(r.role || '') ? 'cook' : /охран/i.test(r.role || '') ? 'guard' : ''; return await P.residentOf(f ? 'f' : 'm', n, r.age || 30, job); } catch { /* прежняя фигура */ }
  return createCharacter(r.body, r.cfg);
}
export function tagSprite(text, { bubble = false } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = bubble ? 34 : 30;
  g.font = `${bubble ? 600 : 700} ${fs}px system-ui, sans-serif`;
  const lines = [];
  if (bubble) { let line = ''; for (const w of String(text).split(/\s+/)) { if (g.measureText(line + ' ' + w).width > 420 && line) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; } lines.push(line); } else lines.push(String(text));
  const w = Math.min(480, Math.max(...lines.map((l) => g.measureText(l).width)) + 40), h = lines.length * (fs + 10) + 24 + (bubble ? 16 : 0);
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  g.font = `${bubble ? 600 : 700} ${fs}px system-ui, sans-serif`;
  g.fillStyle = bubble ? '#ffffff' : '#0f172acc'; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4 - (bubble ? 16 : 0), 22); g.fill();
  if (bubble) { g.beginPath(); g.moveTo(w / 2 - 14, h - 20); g.lineTo(w / 2, h - 2); g.lineTo(w / 2 + 14, h - 20); g.fill(); }
  g.fillStyle = bubble ? '#111827' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'top';
  lines.forEach((l, i) => g.fillText(l, w / 2, 14 + i * (fs + 10)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  const k = 0.0042; sp.scale.set(w * k, h * k, 1); sp.renderOrder = 10;
  return sp;
}

export async function createWorld(container, opts = {}) {
  const Sky = window.Sky;
  // place: 'plot' — свой участок (по умолчанию), 'city' — общий живой город (public/city.js)
  const CITY = opts.place === 'city' && !!window.City, City = window.City;
  cityMode = CITY;
  const COUNTRY = opts.country || 'mix'; // страна города: имена, дома, святыни (public/city.js)
  const cityData = CITY ? City.cityAt(new Date(), COUNTRY) : null;
  let cfg = opts.cfg || {}, body = opts.body || 'worker', petKind = opts.pet || 'cat';
  let coords = opts.coords || { lat: 41.31, lon: 69.28 }, weather = opts.weather || null, timeOverride = null;
  let quality = QUALITY[opts.quality] ? opts.quality : autoQuality();
  const q = () => QUALITY[quality];

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, q().ratio));
  renderer.shadowMap.enabled = q().shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Мой мир: управление — WASD или стрелки, Shift — бег, пробел — прыжок, E — помахать');
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; pm.dispose(); autoEnv(renderer);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
  const clock = new THREE.Clock();
  const statics = new THREE.Group(); scene.add(statics);
  const colliders = []; // { x, z, r } или { box: [x0, z0, x1, z1] }

  // ---- свет ----
  const hemi = new THREE.HemisphereLight('#cfe4ff', '#5a6b3c', 0.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(q().shadow, q().shadow); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 });
  scene.add(sun, sun.target);
  const moon = new THREE.DirectionalLight('#9fb6ff', 0); scene.add(moon, moon.target);

  // ---- небо: купол с градиентом по положению солнца, звёзды, солнце и луна ----
  const skyGeo = new THREE.SphereGeometry(SKY_R, 48, 24);
  const skyCol = new THREE.Float32BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3);
  skyGeo.setAttribute('color', skyCol);
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -2; scene.add(sky);
  const starGeo = new THREE.BufferGeometry(), sp = [], r0 = rng(7);
  for (let i = 0; i < 900; i++) { const u = r0() * Math.PI * 2, v = Math.acos(r0() * 0.95); sp.push(Math.sin(v) * Math.cos(u) * SKY_R * 0.95, Math.cos(v) * SKY_R * 0.95, Math.sin(v) * Math.sin(u) * SKY_R * 0.95); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff4d0', fog: false }));
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshBasicMaterial({ color: '#e6ecff', fog: false }));
  scene.add(sunDisc, moonDisc);
  scene.fog = new THREE.Fog('#c9d8ea', 60, SKY_R * 0.9);

  // ---- земля ----
  const groundGeo = new THREE.PlaneGeometry(SKY_R * 2, SKY_R * 2, 160, 160); groundGeo.rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position, gc = [], rg = rng(3), grassA = new THREE.Color('#5f7f3c'), grassB = new THREE.Color('#7d8f4a');
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i); gp.setY(i, groundY(x, z));
    const c = grassA.clone().lerp(grassB, rg() * 0.7); gc.push(c.r, c.g, c.b);
  }
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3)); groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeo, surface('grass', '#ffffff', SKY_R * 2, SKY_R * 2, { rough: 1, vertexColors: true }));
  ground.receiveShadow = true; statics.add(ground);
  // ---- модели вокруг ----
  const place = async (name, x, z, { ry = 0, h = null, r = 0, box = null, shadow = true } = {}) => {
    const { object, clips } = await instance(name, { height: h, shadow });
    object.position.set(x, groundY(x, z) + object.position.y, z); object.rotation.y = ry;
    statics.add(object);
    if (r) colliders.push({ x, z, r });
    if (box) colliders.push({ box: [x - box[0], z - box[1], x + box[0], z + box[1]] });
    return { object, clips };
  };
  const jobs = [];
  if (!CITY) {
  // участок: трава посветлее, дорожка из плит, табличка
  const plot = new THREE.Mesh(new THREE.PlaneGeometry(PLOT * 2, PLOT * 2), surface('grass', '#7f9c55', PLOT * 2, PLOT * 2, { rough: 1 }));
  plot.rotation.x = -Math.PI / 2; plot.position.y = 0.01; plot.receiveShadow = true; statics.add(plot);
  const stone = surface('tiles', '#b9b3a6', 1.6, 1.1, { rough: 0.9 });
  for (let z = PLOT + 1; z > -6; z -= 1.3) { const t = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 1.1), stone); t.position.set(Math.sin(z * 0.4) * 0.3, 0.03, z); t.receiveShadow = true; statics.add(t); }
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), new THREE.MeshStandardMaterial({ color: '#7c4a25' })); post.position.y = 0.7; post.castShadow = true;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: label(`Участок ${opts.owner || ''}`.trim()), transparent: true }));
  board.position.y = 1.55; sign.add(post, board); sign.position.set(2.6, 0, PLOT + 0.8); statics.add(sign);
  // дорога вдоль участка: асфальт, разметка, тротуар
  const road = new THREE.Mesh(new THREE.PlaneGeometry(SKY_R * 2, 8), surface('asphalt', '#4a4d55', SKY_R * 2, 8));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 26); road.receiveShadow = true; statics.add(road);
  const dashM = new THREE.MeshBasicMaterial({ color: '#f1f1e6' });
  for (let x = -SKY_R; x < SKY_R; x += 6) { const d = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.18), dashM); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.03, 26); statics.add(d); }
  for (const z of [21.4, 30.6]) { const s = new THREE.Mesh(new THREE.BoxGeometry(SKY_R * 2, 0.15, 1.2), surface('paving', '#c9c6bf', SKY_R * 2, 1.2, { rough: 0.9 })); s.position.set(0, 0.075, z); s.receiveShadow = true; statics.add(s); }

  // забор по краю участка, со стороны дороги — калитка
  for (let i = -PLOT; i < PLOT; i += 2) {
    for (const [x, z, ry] of [[i + 1, -PLOT, 0], [-PLOT, i + 1, Math.PI / 2], [PLOT, i + 1, Math.PI / 2], [i + 1, PLOT, 0]]) {
      if (z === PLOT && Math.abs(x) < 2.5) continue;
      jobs.push(place('fence', x, z, { ry, h: 0.9 }));
    }
  }
  colliders.push({ box: [-PLOT - 0.2, -PLOT - 0.2, PLOT + 0.2, -PLOT + 0.2] }, { box: [-PLOT - 0.2, -PLOT, -PLOT + 0.2, PLOT] }, { box: [PLOT - 0.2, -PLOT, PLOT + 0.2, PLOT] },
    { box: [-PLOT, PLOT - 0.2, -2.5, PLOT + 0.2] }, { box: [2.5, PLOT - 0.2, PLOT, PLOT + 0.2] });
  // на участке — немного природы и костёр; остальное место — для стройки (следующий шаг)
  // всё, что на самом участке, — детали конструктора (их можно двигать и убирать); новый участок — со стартовым набором
  // через дорогу — соседние дома, дальше — высотки
  const houses = ['building_a', 'building_b', 'building_c', 'building_d', 'building_e', 'building_f', 'building_g', 'building_h'];
  houses.forEach((n, i) => jobs.push(place(n, -42 + i * 12, 38, { ry: Math.PI, h: 7 + (i % 3) * 2, box: [4.5, 4.5] })));
  ['skyscraper_a', 'skyscraper_b', 'skyscraper_c', 'skyscraper_a', 'skyscraper_b'].forEach((n, i) => jobs.push(place(n, -60 + i * 30, 70 + (i % 2) * 14, { h: 26 + (i % 3) * 8, box: [6, 6] })));
  // машины у тротуара
  [['sedan', -20], ['taxi', -8], ['suv', 14], ['van', 30], ['police_car', 44]].forEach(([n, x], i) => jobs.push(place(n, x, i % 2 ? 23.6 : 28.4, { ry: i % 2 ? Math.PI / 2 : -Math.PI / 2, h: 1.5, box: [2.2, 1.1] })));
  // лес и камни вокруг
  const rt = rng(11), trees = ['tree_pine', 'tree_pine_tall', 'tree_oak', 'tree_fat', 'tree_autumn', 'tree_dark'];
  for (let i = 0; i < q().trees; i++) {
    const a = rt() * Math.PI * 2, d = 26 + rt() * 110, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > 18 && z < 48) continue; // дорога и дома
    jobs.push(place(trees[i % trees.length], x, z, { h: 5 + rt() * 6, ry: rt() * 6, r: 0.7 }));
    if (i % 4 === 0) jobs.push(place(['rock_large', 'rock_small', 'rock_tall'][i % 3], x + 3, z + 2, { h: 0.8 + rt() * 1.5, ry: rt() * 6, r: 0.8 }));
  }

  }

  // ---- фонари: включаются, когда темнеет ----
  const lamps = [];
  const lampM = new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd27a', emissiveIntensity: 0 });
  for (const x of CITY ? [] : [-30, -10, 10, 30]) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 10), new THREE.MeshStandardMaterial({ color: '#2b2f3a', metalness: 0.6, roughness: 0.4 }));
    pole.position.y = 2.1; pole.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), lampM); head.position.y = 4.3;
    const l = new THREE.PointLight('#ffd27a', 0, 16, 1.6); l.position.y = 4.1;
    g.add(pole, head, l); g.position.set(x, 0, 21.6); statics.add(g); lamps.push(l);
    colliders.push({ x, z: 21.6, r: 0.25 });
  }
  // ---- постройки: детали конструктора ----
  const Parts = window.Parts, LH = Parts.LEVEL_H;
  const STARTER = [['tree_oak', -11, -10], ['tree_autumn', 11, -11], ['tree_oak', -12, 9], ['bush', -6, -13], ['bush', 8, 12], ['flower', -3, 12], ['flower', 4, 13],
    ['campfire', 6, -4], ['bench', 6, -2], ['crate', -9, 2], ['barrels', -10.5, 3.5]].map(([t, x, z]) => ({ t, x, z, r: 0, l: 0, c: null, m: null }));
  let parts = CITY ? cityData.parts.map((p) => ({ ...p })) : Array.isArray(opts.parts) ? opts.parts.map((p) => ({ ...p })) : STARTER.map((p) => ({ ...p }));
  const buildRoot = new THREE.Group(); scene.add(buildRoot);
  let objs = [];                 // объекты деталей (в том же порядке, что parts)
  let partColliders = [], surfaces = [], lightSpots = [];
  const lightPool = Array.from({ length: 8 }, () => { const l = new THREE.PointLight('#ffd9a0', 0, 9, 1.6); scene.add(l); return l; });
  let darkNow = false;
  const baseY = (p) => p.l * LH;
  // габариты детали в плане (с поворотом) и по высоте
  function boxOf(p, def = Parts.PARTS[p.t]) {
    const [w, d] = Parts.footprint(Parts.dims(p, def), p.r);
    return [p.x - w / 2, p.z - d / 2, p.x + w / 2, p.z + d / 2];
  }
  function rebuildPhysics() {
    partColliders = []; surfaces = []; lightSpots = [];
    parts.forEach((p, i) => {
      if (p.hidden) return; // ещё не построено (стройка в городе)
      const def = Parts.PARTS[p.t], y0 = baseY(p), b = boxOf(p, def);
      if (def.walk) surfaces.push({ box: b, top: y0 + def.h, p, stairs: !!def.stairs });
      if (def.solid && !def.top) {
        if (def.door) { // в дверной проём можно пройти: сплошные только края
          const along = p.r % 2 === 0, half = 0.525;
          const a = along ? [b[0], b[1], b[0] + half, b[3]] : [b[0], b[1], b[2], b[1] + half];
          const c = along ? [b[2] - half, b[1], b[2], b[3]] : [b[0], b[3] - half, b[2], b[3]];
          partColliders.push({ box: a, y0, y1: y0 + def.h }, { box: c, y0, y1: y0 + def.h });
        } else partColliders.push({ box: b, y0, y1: y0 + def.h });
      }
      if (def.top) surfaces.push({ box: b, top: y0 + 2.8 + (p.t === 'roof' ? 0.18 : 0), p }); // по крыше можно ходить
      if (objs[i]?.userData.lightAt) lightSpots.push(objs[i].localToWorld(objs[i].userData.lightAt.clone()));
    });
  }
  // высота поверхности под ногами: земля, пол, ступени лестницы (подняться можно на 0,6 м за шаг)
  function surfaceY(x, z, y) {
    let top = groundY(x, z);
    for (const s of surfaces) {
      const [x0, z0, x1, z1] = s.box;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      let h = s.top;
      if (s.stairs) { // ступени поднимаются к «задней» стороне детали (с учётом поворота)
        const p = s.p, lx = x - p.x, lz = z - p.z, r = p.r;
        const local = r === 0 ? lz : r === 1 ? -lx : r === 2 ? -lz : lx; // +D/2 — низ, −D/2 — верх
        h = baseY(p) + Math.max(0, Math.min(1, (1.6 - local) / 3.2)) * LH;
      }
      if (h <= y + 0.6 && h > top) top = h;
    }
    return top;
  }
  function placeObj(o, p) { o.position.set(p.x, baseY(p), p.z); o.rotation.y = (p.r * Math.PI) / 2; o.updateMatrixWorld(true); }
  async function renderParts() {
    const myVer = ++renderVer;
    const made = await Promise.all(parts.map((p) => makePart(p, instance).catch(() => new THREE.Group())));
    if (myVer !== renderVer) return;
    buildRoot.clear(); objs = made;
    made.forEach((o, i) => { placeObj(o, parts[i]); o.visible = !parts[i].hidden; buildRoot.add(o); });
    if (CITY) mergeCity();
    rebuildPhysics(); lastLights = -1;
  }
  let renderVer = 0, lastLights = -1;
  // изменения: пересобрать одну деталь, не весь участок
  async function refreshPart(i) {
    const o = await makePart(parts[i], instance);
    if (objs[i]) buildRoot.remove(objs[i]);
    objs[i] = o; placeObj(o, parts[i]); buildRoot.add(o);
    rebuildPhysics(); lastLights = -1;
  }

  // ---- город: кварталы, улицы с тротуарами и переходами, парк с фонтаном, дома без входа, высотки ----
  let fountainSpray = null;
  // дом без входа: подогнать по ширине (кварталы рассчитаны на 10 м), столкновения — по настоящим габаритам
  const placeShell = (name, x, z, { w = 10, h = null, ry = 0 } = {}) => instance(name, { shadow: true }).then(({ object }) => {
    object.rotation.y = ry;
    const s0 = bounds(object).getSize(new THREE.Vector3());
    object.scale.multiplyScalar(h ? h / (s0.y || 1) : w / (Math.max(s0.x, s0.z) || 1));
    const b0 = bounds(object); object.position.set(x - (b0.min.x + b0.max.x) / 2, -b0.min.y, z - (b0.min.z + b0.max.z) / 2);
    statics.add(object);
    const b = bounds(object); colliders.push({ box: [b.min.x, b.min.z, b.max.x, b.max.z] });
  });
  function buildCity() {
    const W = 78;
    const SURF = { '#3a3d45': ['asphalt', '#4a4d55'], '#86c45a': ['grass', '#7f9c55'], '#d4cfc6': ['paving', '#cfc9bf'], '#d6cfc2': ['tiles', '#d6cfc2'], '#c9c6bf': ['paving', '#c9c6bf'] };
    const flat = (w, d, color, x, z, y = 0.015, rough = 0.95) => {
      const [kind, tint] = SURF[color] || [];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), kind ? surface(kind, tint, w, d, { rough }) : new THREE.MeshStandardMaterial({ color, roughness: rough }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; statics.add(m); return m;
    };
    for (const bx of [-48, 0, 48]) for (const bz of [-48, 0, 48]) if (bx || bz) flat(36, 36, '#d4cfc6', bx, bz, 0.012);
    flat(36, 36, '#86c45a', 0, 0, 0.012, 1);
    flat(3, 36, '#d6cfc2', 0, 0, 0.018); flat(36, 3, '#d6cfc2', 0, 0, 0.019);
    const ringM = new THREE.Mesh(new THREE.RingGeometry(4.6, 6.4, 48), new THREE.MeshStandardMaterial({ color: '#d6cfc2', roughness: 0.95 }));
    ringM.rotation.x = -Math.PI / 2; ringM.position.y = 0.021; ringM.receiveShadow = true; statics.add(ringM);
    // дороги, тротуары между перекрёстками, разметка и «зебры»
    for (const c of City.STREETS) { flat(2 * W, 8, '#3a3d45', 0, c, 0.022); flat(8, 2 * W, '#3a3d45', c, 0, 0.023); }
    const segs = []; let a = -W;
    for (const s of City.STREETS) { if (s - 4 > a) segs.push([a, s - 4]); a = s + 4; }
    if (a < W) segs.push([a, W]);
    for (const c of City.STREETS) for (const o of [-5, 5]) for (const [s0, s1] of segs) { flat(s1 - s0, 2, '#c9c6bf', (s0 + s1) / 2, c + o, 0.03); flat(2, s1 - s0, '#c9c6bf', c + o, (s0 + s1) / 2, 0.031); }
    const dash = [], zebra = [];
    for (const c of City.STREETS) for (const [s0, s1] of segs) for (let v = s0 + 2; v < s1 - 1; v += 6) dash.push([v, c, 0], [c, v, Math.PI / 2]);
    for (const s of City.STREETS) for (const l of City.LANES) for (let k = -3; k <= 3; k++) zebra.push([s + k * 1.1, l, 0], [l, s + k * 1.1, Math.PI / 2]);
    const marks = (geo, list, color, y) => {
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), list.length), o = new THREE.Object3D();
      list.forEach(([x, z, r], i) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.receiveShadow = true; statics.add(m);
    };
    marks(new THREE.PlaneGeometry(2.6, 0.18), dash, '#f1f1e6', 0.026);
    marks(new THREE.PlaneGeometry(0.5, 2.2), zebra, '#f4f4f0', 0.027);
    // фонтан в центре парка
    const stoneM = new THREE.MeshStandardMaterial({ color: '#c8c2b6', roughness: 0.75 });
    const waterM = new THREE.MeshPhysicalMaterial({ color: '#4f8fa8', transparent: true, opacity: 0.72, roughness: 0.05, clearcoat: 1 });
    const fg = new THREE.Group(), mk = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = o.receiveShadow = true; fg.add(o); return o; };
    mk(new THREE.CylinderGeometry(3.2, 3.4, 0.55, 40), stoneM, 0.275); mk(new THREE.CylinderGeometry(2.95, 2.95, 0.06, 40), waterM, 0.53).castShadow = false;
    mk(new THREE.CylinderGeometry(0.3, 0.4, 1.7, 16), stoneM, 0.85); mk(new THREE.CylinderGeometry(1.1, 0.45, 0.3, 28), stoneM, 1.6); mk(new THREE.CylinderGeometry(1, 1, 0.04, 28), waterM, 1.75).castShadow = false;
    fountainSpray = mk(new THREE.ConeGeometry(0.9, 1.4, 24, 1, true), new THREE.MeshPhysicalMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }), 2.4);
    fountainSpray.rotation.x = Math.PI; fountainSpray.castShadow = false;
    statics.add(fg); colliders.push({ x: 0, z: 0, r: 3.4 });
    // вывески магазинов и мест
    const postM = new THREE.MeshStandardMaterial({ color: '#2b2f3a', metalness: 0.6, roughness: 0.4 });
    for (const sg of cityData.signs) {
      const w = sg.w || 5, m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 200) / 1024), new THREE.MeshBasicMaterial({ map: label(sg.text, { w: 1024, h: 200, size: 92, bg: '#0f172ae8' }), transparent: true }));
      m.position.set(sg.x, sg.y, sg.z); m.rotation.y = sg.ry || 0; statics.add(m);
      if (sg.post) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, sg.y - 0.15, 0.1), postM); p.position.set(sg.x - Math.sin(sg.ry || 0) * 0.08, (sg.y - 0.15) / 2, sg.z - Math.cos(sg.ry || 0) * 0.08); p.castShadow = true; statics.add(p); }
    }
    // дома без входа и высотки на окраине
    for (const sh of cityData.shells) jobs.push(placeShell(sh.model, sh.x, sh.z, { w: sh.model === 'building_c' && sh.x === -48 ? 12 : 10, ry: sh.ry }));
    for (const sk of cityData.skyscrapers) jobs.push(placeShell(sk.model, sk.x, sk.z, { h: sk.h }));
    // лес за городом
    const rt = rng(11), trees = ['tree_pine', 'tree_pine_tall', 'tree_oak', 'tree_fat', 'tree_autumn', 'tree_dark'];
    for (let i = 0, n = 0; i < 400 && n < q().trees; i++) {
      const ang = rt() * Math.PI * 2, d = 100 + rt() * 40, x = Math.cos(ang) * d, z = Math.sin(ang) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) < 99 || cityData.skyscrapers.some((s2) => Math.hypot(s2.x - x, s2.z - z) < 14)) continue;
      n++; jobs.push(place(trees[i % trees.length], x, z, { h: 5 + rt() * 6, ry: rt() * 6, r: 0.7 }));
    }
  }
  // стены и полы зданий одного дома — в несколько общих объектов (по материалу): тысячи деталей рисуются быстро
  const mergedRoot = new THREE.Group(); scene.add(mergedRoot);
  function mergeCity() {
    mergedRoot.clear();
    const groups = new Map();
    objs.forEach((o, i) => {
      const p = parts[i], def = Parts.PARTS[p.t];
      if (!p.b || p.site || def.cat !== 'build' || def.top || p.l !== 0 || def.light) { if (def.cat !== 'build' && p.b && p.b !== 'park') o.userData.cull = true; return; }
      o.updateMatrixWorld(true);
      o.traverse((m) => {
        if (!m.isMesh || m.isInstancedMesh) return;
        const key = p.b + '|' + m.material.uuid;
        let g = groups.get(key); if (!g) groups.set(key, (g = { mat: m.material, geos: [] }));
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
        geo.applyMatrix4(m.matrixWorld); g.geos.push(geo);
        m.geometry.dispose();
      });
      buildRoot.remove(o);
      objs[i] = new THREE.Group(); objs[i].userData.merged = true;
    });
    for (const { mat, geos } of groups.values()) {
      const g = mergeGeometries(geos, false); geos.forEach((x) => x.dispose());
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mergedRoot.add(mesh);
    }
    state.merged = mergedRoot.children.length;
  }
  // стройка растёт по ходу рабочего дня
  let siteShown = -1;
  const siteTotal = CITY ? parts.filter((p) => p.seq != null).length : 0;
  function siteUpdate(d) {
    if (!CITY || !cityData.site) return;
    const st = City.building(d), shown = st.lot === cityData.site.lot ? Math.floor(siteTotal * st.progress) : siteTotal;
    state.site = { lot: cityData.site.lot + 1, progress: Math.round((shown / Math.max(1, siteTotal)) * 100) };
    if (shown === siteShown) return;
    siteShown = shown;
    parts.forEach((p, i) => { if (p.seq == null) return; p.hidden = p.seq >= shown; if (objs[i]) objs[i].visible = !p.hidden; });
    rebuildPhysics(); lastRoof = -1;
  }

  // ---- жители: по распорядку из city.js, рядом с вами — живые персонажи ----
  let residents = [], extraRes = Array.isArray(opts.residents) ? opts.residents : [], resT = -99, onPickCb = null;
  const npcs = new Map(); // id → { group, char, r, tag, bubble }
  function npcTick(dt) {
    const d0 = now(), city = City.cityAt(d0, COUNTRY);
    if (simT - resT > 30 || !residents.length) { resT = simT; residents = City.residents(d0, extraRes, COUNTRY); siteUpdate(d0); }
    if (mini && simT - miniT > 0.2) { miniT = simT; drawMini(); }
    const near = [];
    for (const r of residents) {
      const L = (r._L = City.lifeAt(r, d0, city));
      if (L.hidden) continue;
      const d = Math.hypot(L.x - player.pos.x, L.z - player.pos.z);
      if (d < 75) near.push([d, r]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const show = near.slice(0, q().npcs), want = new Set(show.map(([, r]) => r.id));
    for (const [id, s2] of npcs) if (!want.has(id)) s2.group.visible = false;
    for (const [d, r] of show) {
      let s2 = npcs.get(r.id);
      if (!s2) {
        s2 = { group: new THREE.Group(), char: null, r, tag: null, bubble: null };
        s2.group.userData.npc = r.id; npcs.set(r.id, s2); scene.add(s2.group);
        residentPerson(r).then((c) => { if (npcs.get(r.id) !== s2) return; c.group.scale.multiplyScalar(r.scale || 1); s2.char = c; s2.group.add(c.group); c.group.rotation.y = r._L?.yaw || 0; }).catch(() => {});
      }
      s2.r = r;
      const L = r._L;
      s2.group.visible = true;
      s2.group.position.set(L.x, surfaceY(L.x, L.z, 0.3), L.z);
      if (s2.char) {
        let dy = L.yaw - s2.char.group.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        s2.char.group.rotation.y += dy * Math.min(1, dt * 8);
        s2.char.play(L.anim, 0.25); s2.char.mixer.update(dt);
      }
      const tagOn = d < 14;
      if (tagOn && !s2.tag) { s2.tag = tagSprite(T(`${r.name}, ${r.age}`)); s2.tag.position.y = 2.05 * (r.scale || 1) + 0.12; s2.group.add(s2.tag); }
      if (s2.tag) s2.tag.visible = tagOn && !s2.bubble;
      if (s2.bubble && simT > s2.bubbleUntil) { s2.group.remove(s2.bubble); s2.bubble = null; }
    }
    if (npcs.size > 40) for (const [id, s2] of npcs) { if (want.has(id)) continue; scene.remove(s2.group); s2.char?.mixer.stopAllAction(); npcs.delete(id); if (npcs.size <= 30) break; }
    state.npcs = show.length;
  }
  const npcInfo = (r) => ({ id: r.id, name: r.name, age: r.age, role: r.role, stage: r.stage, user: !!r.user, owner: r.owner || null, what: r._L?.what || '', hidden: !!r._L?.hidden, home: r.home, x: r._L ? +r._L.x.toFixed(1) : 0, z: r._L ? +r._L.z.toFixed(1) : 0 });
  function sayNpc(s2) {
    if (s2.bubble) s2.group.remove(s2.bubble);
    const r = s2.r;
    s2.bubble = bubbleOn(s2.group, `${T(r.name)}, ${r.age} · ${T(r.role)} — ${T(r._L?.what || '')}`, 2.05 * (r.scale || 1) + 0.2); s2.bubbleUntil = simT + 6;
  }
  function pickNpc() {
    ray.setFromCamera(ndc, camera);
    const vis = [...npcs.values()].filter((s2) => s2.group.visible && s2.char);
    const hit = ray.intersectObjects(vis.map((s2) => s2.group), true)[0];
    if (!hit) return false;
    let o = hit.object; while (o && !o.userData.npc) o = o.parent;
    const s2 = o && npcs.get(o.userData.npc); if (!s2) return false;
    sayNpc(s2); onPickCb?.(npcInfo(s2.r));
    return true;
  }
  // ---- мини-карта города: улицы, здания, вы, жители, машины; нажатие на здание — перейти к нему ----
  let mini = null, miniT = 0, holyUntil = -1;
  const MINI_COLORS = { home: '#f59e0b', market: '#2563eb', cafe: '#a16207', office: '#64748b', cars: '#0ea5e9', boutique: '#db2777', mosque: '#0e9fb3', church: '#f8fafc', site: '#f97316' };
  function buildMini() {
    const S = matchMedia('(max-width: 600px)').matches ? 140 : 196, R = 112, K = S / (2 * R), dpr = Math.min(2, devicePixelRatio || 1);
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    const wrap = document.createElement('div');
    wrap.className = 'minimap';
    wrap.setAttribute('role', 'img'); wrap.setAttribute('aria-label', 'Карта города: нажмите на здание, чтобы перейти к нему');
    Object.assign(wrap.style, { position: 'absolute', top: '10px', right: '10px', width: S + 'px', height: S + 'px', borderRadius: '14px', overflow: 'hidden', boxShadow: '0 6px 18px #0006', border: '2px solid #ffffffcc', zIndex: 3, cursor: 'pointer', background: '#7fb35a' });
    const base = document.createElement('canvas'), dyn = document.createElement('canvas');
    for (const c of [base, dyn]) { c.width = c.height = S * dpr; Object.assign(c.style, { position: 'absolute', inset: 0, width: S + 'px', height: S + 'px' }); wrap.append(c); }
    const mx = (x) => (x + R) * K * dpr, mz = (z) => (z + R) * K * dpr, g = base.getContext('2d');
    const rect = (x0, z0, x1, z1, fill, stroke) => { g.fillStyle = fill; g.fillRect(mx(x0), mz(z0), (x1 - x0) * K * dpr, (z1 - z0) * K * dpr); if (stroke) { g.strokeStyle = stroke; g.lineWidth = dpr; g.strokeRect(mx(x0), mz(z0), (x1 - x0) * K * dpr, (z1 - z0) * K * dpr); } };
    for (const bx of [-48, 0, 48]) for (const bz of [-48, 0, 48]) rect(bx - 18, bz - 18, bx + 18, bz + 18, bx || bz ? '#d6d3cc' : '#86c45a');
    for (const c of City.STREETS) { rect(-78, c - 4, 78, c + 4, '#4b5563'); rect(c - 4, -78, c + 4, 78, '#4b5563'); }
    g.fillStyle = '#7dd3fc'; g.beginPath(); g.arc(mx(0), mz(0), 3.2 * K * dpr, 0, Math.PI * 2); g.fill();
    for (const s2 of cityData.shells) rect(s2.x - 5, s2.z - 5, s2.x + 5, s2.z + 5, '#a8a29e');
    for (const b of [...cityData.buildings, cityData.site].filter(Boolean)) rect(b.x0, b.z0, b.x1, b.z1, MINI_COLORS[b.kind] || '#94a3b8', '#0f172a88');
    g.font = `${11 * dpr}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const b of [...cityData.buildings.filter((x) => x.kind !== 'home'), cityData.park, cityData.site].filter(Boolean)) g.fillText(b.icon, mx((b.x0 + b.x1) / 2), mz((b.z0 + b.z1) / 2));
    g.fillText('🏫', mx(-48), mz(46));
    wrap.addEventListener('pointerdown', (e) => e.stopPropagation());
    wrap.addEventListener('click', (e) => {
      const r = wrap.getBoundingClientRect(), x = (e.clientX - r.left) / K - R, z = (e.clientY - r.top) / K - R;
      const hit = Object.values(cityData.places).find((p) => p.x0 != null && x >= p.x0 - 1 && x <= p.x1 + 1 && z >= p.z0 - 1 && z <= p.z1 + 1);
      if (hit) api.goto(hit.id);
    });
    container.append(wrap);
    mini = { wrap, dyn, K, R, dpr, S };
    drawMini();
  }
  function drawMini() {
    const { dyn, K, R, dpr } = mini, g = dyn.getContext('2d'), mx = (x) => (x + R) * K * dpr, mz = (z) => (z + R) * K * dpr;
    g.clearRect(0, 0, dyn.width, dyn.height);
    g.fillStyle = '#fde047'; for (const c of cars) g.fillRect(mx(c.x) - 1.5 * dpr, mz(c.z) - 1.5 * dpr, 3 * dpr, 3 * dpr);
    g.lineWidth = dpr; g.strokeStyle = '#0f172a';
    for (const r of residents) { const L = r._L; if (!L || L.hidden) continue; g.fillStyle = r.user ? '#a855f7' : '#ffffff'; g.beginPath(); g.arc(mx(L.x), mz(L.z), 1.8 * dpr, 0, Math.PI * 2); g.fill(); g.stroke(); }
    g.fillStyle = '#3b82f6'; for (const s2 of peers.values()) { g.beginPath(); g.arc(mx(s2.group.position.x), mz(s2.group.position.z), 3 * dpr, 0, Math.PI * 2); g.fill(); g.stroke(); }
    const x = mx(player.pos.x), z = mz(player.pos.z), fx = Math.sin(player.yaw), fz = Math.cos(player.yaw), sz = 7 * dpr;
    g.fillStyle = '#ef4444'; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr; g.beginPath();
    g.moveTo(x + fx * sz, z + fz * sz); g.lineTo(x - fx * sz * 0.6 + fz * sz * 0.6, z - fz * sz * 0.6 - fx * sz * 0.6); g.lineTo(x - fx * sz * 0.6 - fz * sz * 0.6, z - fz * sz * 0.6 + fx * sz * 0.6); g.closePath(); g.fill(); g.stroke();
  }
  const onMiniKey = (e) => { if (e.code !== 'KeyM' || e.repeat || !CITY || !running || !visible() || e.target.closest?.('input,textarea,select,[contenteditable="true"]')) return; api.minimap(!(mini && mini.wrap.style.display !== 'none')); };
  addEventListener('keydown', onMiniKey);

  // ---- «Персонаж = я»: курьер с заказом и своя машина у дома ----
  const couriers = [];
  async function spawnCourier(text) {
    const c = await createCharacter('worker', { top: '#f97316', bottom: '#1f2937', skin: '#c98f6b', hairColor: '#111111', shoes: '#111827' });
    const g = new THREE.Group(); g.add(c.group);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.34), new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6 }));
    box.position.set(0.28, 1.0, 0.22); box.castShadow = true; c.group.add(box);
    const a = Math.random() * Math.PI * 2;
    g.position.set(player.pos.x + Math.cos(a) * 14, player.pos.y, player.pos.z + Math.sin(a) * 14);
    scene.add(g);
    couriers.push({ g, c, box, text, phase: 'go', t: 0, away: null });
    state.couriers = couriers.length;
  }
  function courierTick(dt) {
    for (const k of [...couriers]) {
      const to = k.phase === 'leave' ? k.away : player.pos, dx = to.x - k.g.position.x, dz = to.z - k.g.position.z, d = Math.hypot(dx, dz);
      if (k.phase === 'go' && d < 1.4) {
        k.phase = 'hand'; k.t = 0; k.c.play('wave'); k.box.visible = false;
        bubbleOn(k.g, `🛵 Ваш заказ: ${k.text}`); state.delivered = (state.delivered || 0) + 1;
        setTimeout(() => { if (me) { api.peerSay('me', 'Спасибо! 😋'); emote('wave'); } }, 1200);
      } else if (k.phase === 'hand') {
        k.t += dt;
        if (k.t > 3.5) { k.phase = 'leave'; k.away = new THREE.Vector3(k.g.position.x - dx / Math.max(d, 0.01) * 18, 0, k.g.position.z - dz / Math.max(d, 0.01) * 18); k.g.children.filter((o) => o.isSprite).forEach((o) => k.g.remove(o)); }
      } else if (k.phase === 'leave' && d < 0.6) {
        scene.remove(k.g); k.c.mixer.stopAllAction(); couriers.splice(couriers.indexOf(k), 1); state.couriers = couriers.length; continue;
      } else if (k.phase !== 'hand') {
        const v = Math.min(d, 3.2 * dt);
        k.g.position.x += (dx / d) * v; k.g.position.z += (dz / d) * v;
        k.c.group.rotation.y = Math.atan2(dx, dz); k.c.play('run', 0.2);
      }
      k.g.position.y = surfaceY(k.g.position.x, k.g.position.z, k.g.position.y + 0.3);
      k.c.mixer.update(dt);
    }
  }
  let lifeCar = null;
  async function placeLifeCar(model, homeId) {
    if (lifeCar) { scene.remove(lifeCar); lifeCar = null; }
    const h = CITY && model && cityData.places[homeId];
    if (!h || h.x0 == null) return false;
    const { object } = await instance(model, { height: model === 'van' ? 2.1 : 1.5 });
    const x = h.front === 'n' ? h.x0 + 2 : h.x0 + 6, z = h.front === 'n' ? h.z0 - 1.2 : h.z1 + 1.2; // у крыльца, вдоль дома
    lifeCar = new THREE.Group(); lifeCar.add(object); lifeCar.position.set(x, 0.02, z); lifeCar.rotation.y = Math.PI / 2; scene.add(lifeCar);
    colliders.push({ box: [x - 2.2, z - 1.05, x + 2.2, z + 1.05], lifeCar: true });
    state.lifeCar = { model, home: homeId, x, z };
    return true;
  }

  // ---- машины: едут по кольцам, тормозят перед людьми и другими машинами ----
  const cars = [];
  async function spawnCars() {
    for (const c of City.CARS) {
      try {
        const { object } = await instance(c.model, { height: c.model === 'van' ? 2.1 : 1.5 });
        const g = new THREE.Group(); g.add(object); scene.add(g);
        const loop = [...City.CAR_LOOPS[c.loop], City.CAR_LOOPS[c.loop][0]], len = City.polyLen(loop);
        cars.push({ g, loop, len, s: (((Date.now() / 1000) * 7) % len + c.phase * len) % len, v: 8, yaw: null, x: 0, z: 0, fx: 0, fz: 1 });
      } catch {}
    }
  }
  function carTick(dt) {
    for (const c of cars) {
      const p = City.along(c.loop, c.s), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      let block = false;
      const check = (x, z) => { const dx = x - p.x, dz = z - p.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (ahead > 0.5 && ahead < 7.5 && side < 1.7) block = true; };
      check(player.pos.x, player.pos.z);
      for (const s2 of npcs.values()) if (s2.group.visible) check(s2.group.position.x, s2.group.position.z);
      for (const o of cars) if (o !== c) check(o.x, o.z);
      c.v += ((block ? 0 : 8) - c.v) * Math.min(1, dt * (block ? 6 : 1.2));
      c.s = (c.s + c.v * dt) % c.len;
      c.x = p.x; c.z = p.z; c.fx = fx; c.fz = fz;
      if (c.yaw == null) c.yaw = p.yaw;
      let d = p.yaw - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); c.yaw += d * Math.min(1, dt * 6);
      c.g.position.set(p.x, 0.02, p.z); c.g.rotation.y = c.yaw;
      const ud = c.g.children[0]?.userData; if (ud?.wheels) for (const w of ud.wheels) w.rotation.x += (c.v * dt) / ud.wheelR; // колёса крутятся
    }
  }
  if (CITY) buildCity();

  // ---- облака ----
  const clouds = [], cloudM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, opacity: 0.92, fog: false });
  const rc = rng(21);
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(4 + rc() * 4, 14, 10), cloudM); s.position.set(k * 5 - 10, rc() * 2, rc() * 4); s.scale.y = 0.6; g.add(s); }
    g.position.set(rc() * 500 - 250, 70 + rc() * 30, rc() * 500 - 250);
    scene.add(g); clouds.push(g);
  }

  // ---- осадки: частицы вокруг камеры ----
  const N = 2500, precipGeo = new THREE.BufferGeometry(), pp = new Float32Array(N * 3), rp = rng(5);
  for (let i = 0; i < N; i++) { pp[i * 3] = rp() * 60 - 30; pp[i * 3 + 1] = rp() * 30; pp[i * 3 + 2] = rp() * 60 - 30; }
  precipGeo.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const precip = new THREE.Points(precipGeo, new THREE.PointsMaterial({ color: '#cfe3ff', size: 0.08, transparent: true, opacity: 0.75, depthWrite: false }));
  precip.visible = false; scene.add(precip);
  // дождь — штрихи: у каждой капли верх и низ
  const RN = 1800, rainGeo = new THREE.BufferGeometry(), rpos = new Float32Array(RN * 6), rr = rng(9);
  for (let i = 0; i < RN; i++) { const x = rr() * 50 - 25, y = rr() * 26, z = rr() * 50 - 25; rpos.set([x, y, z, x + 0.04, y - 0.55, z], i * 6); }
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#c3d6ee', transparent: true, opacity: 0.55, depthWrite: false }));
  rain.visible = false; scene.add(rain);
  let flash = 0;

  // ---- персонаж и питомец ----
  let me = null, pet = null, petMixer = null, petActs = {}, petAnim = null;
  const player = { pos: new THREE.Vector3(0, 0, CITY ? 16 : PLOT - 2), vel: new THREE.Vector3(), yaw: Math.PI, onGround: true, action: null, actionUntil: 0 };
  async function spawn() {
    const c = await createCharacter(body, cfg);
    if (me) { scene.remove(me.group); me.mixer.stopAllAction(); }
    me = c; scene.add(me.group);
    me.group.position.copy(player.pos); me.group.rotation.y = player.yaw;
  }
  async function spawnPet() {
    if (pet) { scene.remove(pet); petMixer?.stopAllAction(); pet = null; }
    if (!PETS[petKind] || petKind === 'none') return;
    const { object, clips } = await instance(petKind, { height: petKind === 'husky' || petKind === 'shiba' || petKind === 'fox' ? 0.8 : 0.45 });
    pet = new THREE.Group(); pet.add(object); pet.position.set(player.pos.x + 1.5, 0, player.pos.z - 1); scene.add(pet);
    petMixer = new THREE.AnimationMixer(object); petActs = {};
    for (const k of ['idle', 'walk', 'run']) { const clip = ANIMS[k].map((p) => clips.find((c) => p.test(animName(c)))).find(Boolean); if (clip) petActs[k] = petMixer.clipAction(clip); }
    petAnim = null; petPlay('idle');
  }
  function petPlay(k) { const a = petActs[k] || petActs.idle; if (!a || a === petAnim) return; a.reset().fadeIn(0.2).play(); petAnim?.fadeOut(0.2); petAnim = a; }

  // ---- гости: другие люди на участке ----
  const peers = new Map(); // id → { group, char, tag, bubble, target, yaw, anim, until }
  let readOnly = CITY || !!opts.readOnly, onMoveCb = null, lastSent = { t: -9, key: '' }, myBubble = null, myBubbleUntil = 0;
  async function addPeer(p) {
    if (peers.has(p.id)) removePeer(p.id);
    const slot = { group: new THREE.Group(), char: null, target: new THREE.Vector3(p.x, p.y, p.z), yaw: p.yaw || 0, anim: p.anim || 'idle', bubble: null, until: 0, handle: p.handle };
    peers.set(p.id, slot);
    slot.group.position.set(p.x, p.y, p.z); scene.add(slot.group);
    slot.tag = tagSprite(p.handle); slot.tag.position.y = 2.15; slot.group.add(slot.tag);
    try {
      const c = await createCharacter(p.body, p.cfg || {});
      if (peers.get(p.id) !== slot) return;
      slot.char = c; slot.group.add(c.group); c.play(slot.anim, 0);
    } catch {}
  }
  function removePeer(id) { const s2 = peers.get(id); if (!s2) return; scene.remove(s2.group); s2.char?.mixer.stopAllAction(); peers.delete(id); }
  function bubbleOn(group, text, y = 2.55) {
    const b = tagSprite(text, { bubble: true }); b.position.y = y; b.center.set(0.5, 0); group.add(b); return b;
  }
  function updatePeers(dt, t) {
    for (const s2 of peers.values()) {
      const g = s2.group;
      g.position.lerp(s2.target, 1 - Math.exp(-dt * 10));
      let d = s2.yaw - (s2.char?.group.rotation.y || 0); d = Math.atan2(Math.sin(d), Math.cos(d));
      if (s2.char) { s2.char.group.rotation.y += d * Math.min(1, dt * 10); s2.char.play(t < s2.until ? s2.emote : s2.anim, 0.2); s2.char.mixer.update(dt); }
      if (s2.bubble && t > s2.bubbleUntil) { g.remove(s2.bubble); s2.bubble = null; }
    }
    if (myBubble && t > myBubbleUntil && me) { me.group.remove(myBubble); myBubble = null; }
    // своё положение — другим: не чаще 10 раз в секунду и только если что-то изменилось (или раз в 2 с)
    if (onMoveCb && me) {
      const anim = player.action || me.anim, key = `${player.pos.x.toFixed(2)},${player.pos.y.toFixed(2)},${player.pos.z.toFixed(2)},${player.yaw.toFixed(2)},${anim}`;
      if ((key !== lastSent.key && t - lastSent.t > 0.1) || t - lastSent.t > 2) { lastSent = { t, key }; onMoveCb({ x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2), yaw: +player.yaw.toFixed(2), anim }); }
    }
  }

  // ---- управление ----
  const keys = new Set();
  const joy = { x: 0, y: 0, run: false };
  const cam = { yaw: 0, pitch: 0.32, dist: 7, target: new THREE.Vector3() }; // камера за спиной: персонаж смотрит вглубь участка (−z)
  const onKey = (e) => {
    if (e.target.closest?.('input,textarea,select,[contenteditable="true"]')) return;
    const k = e.code;
    if (mode === 'build' && e.type === 'keydown' && running && visible()) {
      const z = (e.ctrlKey || e.metaKey) && k === 'KeyZ', y = (e.ctrlKey || e.metaKey) && (k === 'KeyY' || (k === 'KeyZ' && e.shiftKey));
      if (y) { e.preventDefault(); return api.redo(); }
      if (z) { e.preventDefault(); return api.undo(); }
      if (k === 'KeyR') { e.preventDefault(); return api.rotate(); }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); return api.remove(); }
      if (k === 'Escape') { e.preventDefault(); return api.setTool(null); }
    }
    if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE'].includes(k)) return;
    if (!running || !visible()) return;
    if (mode === 'build' && (k === 'Space' || k === 'KeyE')) return;
    e.preventDefault();
    if (e.type === 'keydown') { keys.add(k); if (k === 'Space') jump(); if (k === 'KeyE') emote('wave'); } else keys.delete(k);
  };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  const visible = () => container.isConnected && container.getClientRects().length > 0 && !document.hidden;
  // камера: тянуть по экрану (мышь или палец не на джойстике), колесо — ближе/дальше
  let drag = null;
  const bcam = { yaw: 0.6, pitch: 0.95, dist: 26, target: new THREE.Vector3(0, 0, 0) }; // камера стройки: сверху на участок
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  function pointerNdc(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
  renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, id: e.pointerId, moved: 0 }; try { renderer.domElement.setPointerCapture(e.pointerId); } catch {} renderer.domElement.focus({ preventScroll: true }); });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (mode === 'build' && (!drag || drag.moved < 6)) { pointerNdc(e); hover(); }
    if (!drag || e.pointerId !== drag.id) return;
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    if (drag.moved < 6) return;
    const C = mode === 'build' ? bcam : cam;
    C.yaw -= (e.clientX - drag.x) * 0.006; C.pitch = Math.max(0.05, Math.min(mode === 'build' ? 1.45 : 1.25, C.pitch + (e.clientY - drag.y) * 0.004));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    const click = drag && drag.moved < 6;
    drag = null;
    if (click && mode === 'build') { pointerNdc(e); hover(); clickBuild(); }
    else if (click && CITY) { pointerNdc(e); pickNpc(); } // нажали на жителя — он представится
  });
  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (mode === 'build') bcam.dist = Math.max(6, Math.min(70, bcam.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
    else cam.dist = Math.max(2.5, Math.min(16, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
  }, { passive: false });

  // ---- конструктор: режим, инструмент, призрак, выбор, отмена ----
  let mode = 'walk', level = 0, tool = null, ghost = null, ghostKey = '', hoverPt = null, selected = -1, selBox = null;
  const toolState = { r: 0, c: null, m: null };
  const history = [], future = [];
  const listeners = { change: () => {}, select: () => {} };
  const grid = new THREE.GridHelper(Parts.PLOT * 2, Parts.PLOT, '#ffffff', '#ffffff');
  grid.material.transparent = true; grid.material.opacity = 0.35; grid.material.depthWrite = false; grid.visible = false; scene.add(grid);
  const snapshot = () => JSON.stringify(parts);
  function commit(before) { history.push(before); if (history.length > 60) history.shift(); future.length = 0; listeners.change(parts.map((p) => ({ ...p }))); }
  function hitPlane() {
    ray.setFromCamera(ndc, camera);
    const y = level * LH, d = ray.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    const k = (y - ray.ray.origin.y) / d.y;
    return k > 0 ? ray.ray.origin.clone().addScaledVector(d, k) : null;
  }
  async function setGhost() {
    const key = tool ? `${tool}:${toolState.r}:${toolState.c}:${toolState.m}` : '';
    if (key === ghostKey) return;
    ghostKey = key;
    if (ghost) { scene.remove(ghost); ghost = null; }
    if (!tool) return;
    const g = await makePart({ t: tool, x: 0, z: 0, r: toolState.r, l: level, c: toolState.c, m: toolState.m }, instance);
    if (ghostKey !== key) return;
    ghost = ghostify(g); ghost.rotation.y = (toolState.r * Math.PI) / 2; scene.add(ghost); hover();
  }
  function ghostSpot() {
    if (!hoverPt || !tool) return null;
    const sp = Parts.snap(tool, hoverPt.x, hoverPt.z, toolState.r);
    return { ...sp, ok: Parts.inside(tool, sp.x, sp.z, toolState.r) };
  }
  function hover() {
    if (mode !== 'build') return;
    hoverPt = hitPlane();
    const sp = ghostSpot();
    if (ghost && sp) { ghost.visible = true; ghost.position.set(sp.x, level * LH + 0.01, sp.z); ghostify(ghost, sp.ok); } else if (ghost) ghost.visible = false;
  }
  function select(i) {
    selected = i;
    if (selBox) { scene.remove(selBox); selBox = null; }
    if (i >= 0 && objs[i]) { selBox = new THREE.BoxHelper(objs[i], '#facc15'); scene.add(selBox); }
    listeners.select(i >= 0 ? { index: i, ...parts[i], def: Parts.PARTS[parts[i].t] } : null);
  }
  function clickBuild() {
    if (tool) {
      const sp = ghostSpot();
      if (!sp?.ok) return;
      return api.place(tool, sp.x, sp.z, toolState.r, level, toolState.c, toolState.m);
    }
    // выбор детали на экране
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(objs.filter((o) => o.visible), true)[0];
    if (!hit) return select(-1);
    let o = hit.object; while (o && !objs.includes(o)) o = o.parent;
    select(objs.indexOf(o));
  }

  function jump() { if (player.onGround && !player.action) { player.vel.y = 5.2; player.onGround = false; me?.play('jump', 0.1); } }
  function emote(k) {
    if (!me || !player.onGround) return;
    if (k === 'sit') { player.action = player.action === 'sit' ? null : 'sit'; me.play(player.action ? 'sit' : 'idle'); return; }
    if (!me.actions[k]) return;
    player.action = k; player.actionUntil = simT + Math.min(3, me.actions[k].getClip().duration);
    me.play(k, 0.15);
  }

  // столкновения: вытолкнуть из круга или прямоугольника; границы мира
  function collide(p, rad = 0.35) {
    for (const c of colliders) {
      if (c.box) {
        const [x0, z0, x1, z1] = c.box;
        const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1));
        const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d < rad) {
          if (d > 1e-4) { p.x = cx + (dx / d) * rad; p.z = cz + (dz / d) * rad; }
          else { const o = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], m = Math.min(...o); if (m === o[0]) p.x = x0 - rad; else if (m === o[1]) p.x = x1 + rad; else if (m === o[2]) p.z = z0 - rad; else p.z = z1 + rad; }
        }
      } else {
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + rad;
        if (d < min && d > 1e-4) { p.x = c.x + (dx / d) * min; p.z = c.z + (dz / d) * min; }
      }
    }
    for (const c of partColliders) {
      if (p.y + 1.6 < c.y0 || p.y > c.y1 - 0.35) continue; // стена другого этажа или то, на чём стоим
      const [x0, z0, x1, z1] = c.box;
      const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1));
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d > 1e-4) { p.x = cx + (dx / d) * rad; p.z = cz + (dz / d) * rad; }
        else { const o = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], m = Math.min(...o); if (m === o[0]) p.x = x0 - rad; else if (m === o[1]) p.x = x1 + rad; else if (m === o[2]) p.z = z0 - rad; else p.z = z1 + rad; }
      }
    }
    // машины: два круга вдоль кузова
    for (const c of cars) for (const k of [-1.2, 1.2]) {
      const cx = c.x + c.fx * k, cz = c.z + c.fz * k, dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz), min = 1.1 + rad;
      if (d < min && d > 1e-4) { p.x = cx + (dx / d) * min; p.z = cz + (dz / d) * min; }
    }
    const R = 140, d = Math.hypot(p.x, p.z);
    if (d > R) { p.x *= R / d; p.z *= R / d; }
  }

  // яркость отражений окружения: днём — студия, ночью почти нет (иначе всё «светится»)
  let envK = -1;
  function setEnv(k) {
    if (Math.abs(k - envK) < 0.04) return;
    envK = k;
    scene.traverse((o) => { if (o.isMesh && o !== sky) [].concat(o.material).forEach((m) => { if ('envMapIntensity' in m) m.envMapIntensity = k; }); });
  }
  // ---- время суток и погода ----
  let lastSky = -1;
  function skyUpdate(now) {
    const sunP = Sky.sunPosition(now, coords.lat, coords.lon), moonP = Sky.moonPosition(now, coords.lat, coords.lon);
    const dir = (p, r) => { const alt = (p.altitude * Math.PI) / 180, az = (p.azimuth * Math.PI) / 180; return new THREE.Vector3(Math.sin(az) * Math.cos(alt) * r, Math.sin(alt) * r, -Math.cos(az) * Math.cos(alt) * r); };
    const sd = dir(sunP, SKY_R * 0.8), md = dir(moonP, SKY_R * 0.78);
    const col = Sky.skyColors(sunP.altitude);
    const wx = weather?.effect || null, overcast = ['rain', 'storm', 'snow', 'fog', 'clouds'].includes(wx);
    const grey = (h, k) => new THREE.Color(h).lerp(new THREE.Color('#8b93a1'), overcast ? k : 0);
    const top = grey(col.top, 0.55), mid = grey(col.middle, 0.5), hor = grey(col.horizon, 0.45);
    const pos = skyGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = Math.max(0, pos.getY(i) / SKY_R);
      const c = k < 0.18 ? hor.clone().lerp(mid, k / 0.18) : mid.clone().lerp(top, Math.min(1, (k - 0.18) / 0.6));
      skyCol.setXYZ(i, c.r, c.g, c.b);
    }
    skyCol.needsUpdate = true;
    const day = Math.max(0, Math.min(1, (sunP.altitude + 4) / 14));
    sun.position.copy(player.pos).add(sd.clone().setLength(90)); sun.target.position.copy(player.pos);
    sun.intensity = day * (overcast ? 1.1 : 2.6);
    sun.color.set(sunP.altitude < 12 ? '#ffb877' : '#fff1d6');
    sun.castShadow = q().shadows && day > 0.05;
    moon.position.copy(player.pos).add(md.clone().setLength(90)); moon.target.position.copy(player.pos);
    moon.intensity = (1 - day) * (moonP.altitude > 0 ? 0.35 : 0.08);
    hemi.color.copy(top).lerp(new THREE.Color('#ffffff'), 0.4); hemi.groundColor.set(day > 0.3 ? '#5a6b3c' : '#1c2433');
    hemi.intensity = 0.15 + day * 0.55;
    setEnv(0.12 + day * 0.6);
    sunDisc.position.copy(sd); sunDisc.visible = sunP.altitude > -2 && !overcast;
    sunDisc.material.color.set(sunP.altitude < 8 ? '#ffb46b' : '#fff4d0');
    moonDisc.position.copy(md); moonDisc.visible = moonP.altitude > 0 && !overcast;
    stars.material.opacity = overcast ? 0 : col.stars;
    scene.fog.color.copy(hor);
    scene.fog.near = wx === 'fog' ? 8 : overcast ? 40 : 70; scene.fog.far = wx === 'fog' ? 70 : SKY_R * 0.9;
    renderer.toneMappingExposure = 0.55 + day * 0.5;
    const dark = day < 0.35;
    lampM.emissiveIntensity = dark ? 2.2 : 0; facadeNight.value = dark ? 1 : 0; setAutoLights(dark); lamps.forEach((l) => { l.intensity = dark ? 14 : 0; });
    if (darkNow !== dark) { darkNow = dark; lastLights = -1; }
    cloudM.color.set(overcast ? '#9aa3b0' : day > 0.3 ? '#ffffff' : '#56607a'); cloudM.opacity = overcast ? 0.97 : 0.88;
    clouds.forEach((c, i) => { c.visible = overcast || i % 2 === 0; });
    precip.visible = wx === 'snow'; precip.material.size = 0.16; precip.material.color.set('#ffffff');
    rain.visible = wx === 'rain' || wx === 'storm'; rain.material.color.set(day > 0.3 ? '#c3d6ee' : '#7f8fa8');
    state.sun = Math.round(sunP.altitude); state.phase = col.phase; state.lampsOn = dark;
  }
  const now = () => { if (timeOverride == null) return new Date(); const d = new Date(); d.setHours(Math.floor(timeOverride), Math.round((timeOverride % 1) * 60), 0, 0); return d; };

  // ---- кадр ----
  const state = { loaded: false, pos: player.pos, anim: 'idle', moving: false, sun: 0, phase: '', lampsOn: false, fps: 0 };
  let running = true, frame = 0, fpsT = 0, fpsN = 0;
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
  let simT = 0, lastRoof = -1;
  function loop() {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    fpsN++; if (t - fpsT > 1) { state.fps = fpsN; fpsN = 0; fpsT = t; }
    if (!visible()) return;
    update(dt, t);
    renderer.render(scene, camera);
  }
  // шаг мира (движение, анимации, камера, небо) — отдельно от отрисовки
  function update(dt, t) {
    simT = t;
    // движение относительно камеры
    let ix = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joy.x;
    let iz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + joy.y;
    const mag = Math.min(1, Math.hypot(ix, iz));
    const runFlag = keys.has('ShiftLeft') || keys.has('ShiftRight') || joy.run;
    if (mag > 0.08 && player.action === 'sit') { player.action = null; }
    if (mag > 0.08 && player.action && player.action !== 'sit') player.action = null;
    fwd.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)); right.set(-fwd.z, 0, fwd.x);
    move.set(0, 0, 0).addScaledVector(fwd, iz).addScaledVector(right, ix);
    if (move.lengthSq() > 0) move.normalize();
    let speed = mag > 0.08 ? (runFlag ? 5.6 : 2.3) * Math.max(0.4, mag) : 0;
    if (mode === 'build') { bcam.target.addScaledVector(move, (runFlag ? 30 : 14) * dt * (speed ? 1 : 0)); bcam.target.x = Math.max(-40, Math.min(40, bcam.target.x)); bcam.target.z = Math.max(-40, Math.min(40, bcam.target.z)); speed = 0; }
    player.pos.addScaledVector(move, speed * dt);
    // гравитация и прыжок
    player.vel.y -= 14 * dt; player.pos.y += player.vel.y * dt;
    collide(player.pos);
    const gy = surfaceY(player.pos.x, player.pos.z, player.pos.y);
    if (player.pos.y <= gy) { player.pos.y = gy; player.vel.y = 0; player.onGround = true; }
    else if (player.pos.y - gy > 0.05 && player.vel.y <= 0 && player.pos.y - gy < 0.35 && player.onGround) { player.pos.y = gy; } // вниз по ступеням — без «полёта»
    else if (player.pos.y - gy > 0.35) player.onGround = false;
    if (me) {
      if (speed > 0) { const target = Math.atan2(move.x, move.z); let d = target - player.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); player.yaw += d * Math.min(1, dt * 12); }
      me.group.position.copy(player.pos); me.group.rotation.y = player.yaw;
      if (player.action && player.action !== 'sit' && t > player.actionUntil) player.action = null;
      if (!player.action) me.play(!player.onGround ? 'jump' : speed > 3.5 ? 'run' : speed > 0 ? 'walk' : 'idle', 0.2);
      me.mixer.update(dt);
      state.anim = me.anim; state.moving = speed > 0;
    }
    updatePeers(dt, t);
    if (couriers.length) courierTick(dt);
    if (CITY) { npcTick(dt); carTick(dt); if (fountainSpray) fountainSpray.scale.set(1 + Math.sin(t * 5) * 0.04, 1 + Math.sin(t * 3.3) * 0.08, 1 + Math.cos(t * 5) * 0.04); }
    // питомец идёт следом
    if (pet) {
      const dx = player.pos.x - pet.position.x, dz = player.pos.z - pet.position.z, d = Math.hypot(dx, dz);
      const want = d > 2.2 ? Math.min(d - 2, d > 6 ? 6 : 2.6) : 0;
      if (want > 0) { pet.position.x += (dx / d) * want * dt; pet.position.z += (dz / d) * want * dt; pet.rotation.y = Math.atan2(dx, dz); }
      pet.position.y = surfaceY(pet.position.x, pet.position.z, pet.position.y);
      petPlay(want > 3 ? 'run' : want > 0 ? 'walk' : 'idle'); petMixer.update(dt);
    }
    // камера за спиной, мягко догоняет; не уходит под землю
    const C = mode === 'build' ? bcam : cam;
    if (mode === 'build') cam.target.lerp(new THREE.Vector3(bcam.target.x, level * LH, bcam.target.z), 1 - Math.exp(-dt * 8));
    else cam.target.lerp(new THREE.Vector3(player.pos.x, player.pos.y + 1.5, player.pos.z), 1 - Math.exp(-dt * 10));
    // в здании города камера не выходит за стены и не поднимается выше потолка
    let cd = C.dist;
    const inB = CITY && mode === 'walk' && state.inside && cityData.places[state.inside];
    if (inB) {
      const sx = Math.sin(C.yaw) * Math.cos(C.pitch), sz = Math.cos(C.yaw) * Math.cos(C.pitch), m = 0.35;
      const tx = sx > 1e-3 ? (inB.x1 - m - cam.target.x) / sx : sx < -1e-3 ? (inB.x0 + m - cam.target.x) / sx : Infinity;
      const tz = sz > 1e-3 ? (inB.z1 - m - cam.target.z) / sz : sz < -1e-3 ? (inB.z0 + m - cam.target.z) / sz : Infinity;
      cd = Math.max(0.8, Math.min(cd, tx, tz));
    }
    const cx = cam.target.x + Math.sin(C.yaw) * Math.cos(C.pitch) * cd, cz = cam.target.z + Math.cos(C.yaw) * Math.cos(C.pitch) * cd;
    let cy = Math.max(groundY(cx, cz) + 0.4, cam.target.y + Math.sin(C.pitch) * cd);
    if (inB) cy = Math.min(cy, player.pos.y + 2.55);
    camera.position.set(cx, cy, cz); camera.lookAt(cam.target);
    // небо — раз в 2 секунды (солнце движется медленно)
    if (t - lastSky > 2) { lastSky = t; skyUpdate(now()); }
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    clouds.forEach((c, i) => { c.position.x += (0.6 + (i % 3) * 0.3) * dt * (weather?.effect === 'wind' ? 4 : 1); if (c.position.x > 260) c.position.x = -260; });
    // свет ламп и костров: 8 ближайших к камере, только когда темно
    if (t - lastLights > 1) {
      lastLights = t;
      const spots = [...lightSpots].sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position)).slice(0, lightPool.length);
      lightPool.forEach((l, i) => { const sp = spots[i]; l.visible = !!sp && darkNow; if (sp) l.position.copy(sp); });
      buildRoot.traverse((o) => { if (o.userData.glow) o.material.emissiveIntensity = darkNow || (simT < holyUntil && o.parent?.userData.part?.t === 'minaret') ? 2.2 : 0; });
    }
    lightPool.forEach((l, i) => { if (l.visible) l.intensity = 7 + Math.sin(t * 9 + i) * 0.6; });
    // внутри дома крыша и верхний этаж не закрывают обзор
    if (mode === 'walk' && t - lastRoof > 0.25) {
      lastRoof = t;
      const px = player.pos.x, pz = player.pos.z;
      const under = parts.find((p) => !p.hidden && Parts.PARTS[p.t].top && baseY(p) + 2.8 > player.pos.y + 1 && (() => { const [x0, z0, x1, z1] = boxOf(p); return px > x0 && px < x1 && pz > z0 && pz < z1; })());
      // прячем крышу и верхний этаж только того здания, где вы стоите; мебель далёких зданий не рисуем
      objs.forEach((o, i) => {
        if (o.userData.merged) return;
        const p = parts[i];
        let v = !p.hidden && (!under || p.b !== under.b || !(Parts.PARTS[p.t].top ? baseY(p) + 2.8 > player.pos.y + 1 : baseY(p) > player.pos.y + 1.5));
        if (v && o.userData.cull) v = Math.abs(p.x - px) < 40 && Math.abs(p.z - pz) < 40;
        o.visible = v;
      });
      state.indoors = !!under;
      if (CITY) state.inside = cityData.buildings.find((b) => px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1)?.id || null;
    }
    if (precip.visible) {
      const a = precipGeo.attributes.position;
      for (let i = 0; i < N; i++) { let y = a.getY(i) - 1.6 * dt; if (y < 0) y += 30; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t + i) * 0.01); }
      a.needsUpdate = true; precip.position.set(camera.position.x, 0, camera.position.z);
    }
    if (rain.visible) {
      const a = rainGeo.attributes.position.array, f = 18 * dt;
      for (let i = 0; i < RN; i++) { const o = i * 6; let y = a[o + 1] - f; if (y < 0) y += 26; a[o + 1] = y; a[o + 4] = y - 0.55; }
      rainGeo.attributes.position.needsUpdate = true; rain.position.set(camera.position.x, 0, camera.position.z);
      if (weather?.effect === 'storm' && Math.random() < dt * 0.15) flash = 0.25;
    }
    if (flash > 0) { flash -= dt; hemi.intensity += 3 * flash; }
  }

  const resize = () => { const w = container.clientWidth, h = container.clientHeight || 480; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = h + 'px'; camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  // загрузка: персонаж и питомец сразу, окружение следом
  await Promise.all([spawn(), spawnPet()]);
  skyUpdate(now());
  loop();
  await Promise.allSettled([...jobs, renderParts(), ...(CITY ? [spawnCars()] : [])]);
  if (CITY) { siteUpdate(now()); resT = -99; lastRoof = -1; if (opts.minimap !== false) buildMini(); }
  statics.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  state.loaded = true;
  state.objects = statics.children.length;

  const api = {
    state: () => ({ ...state, mode, level, tool, selected, parts: parts.length, pos: { x: +player.pos.x.toFixed(2), y: +player.pos.y.toFixed(2), z: +player.pos.z.toFixed(2) }, body, pet: petKind, quality, weather: weather?.effect || null, action: player.action }),
    async setBody(b, c) { body = BODIES[b] ? b : body; if (c) cfg = c; await spawn(); },
    async setPet(p) { petKind = PETS[p] ? p : 'none'; await spawnPet(); },
    setWeather(w) { weather = w; lastSky = -1; },
    setCoords(c) { coords = c; lastSky = -1; },
    setTime(h) { timeOverride = h == null ? null : Math.max(0, Math.min(23.99, Number(h))); lastSky = -1; },
    setQuality(k) {
      if (!QUALITY[k]) return; quality = k;
      renderer.setPixelRatio(Math.min(devicePixelRatio, q().ratio)); renderer.shadowMap.enabled = q().shadows;
      sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(q().shadow, q().shadow); resize(); lastSky = -1;
    },
    // джойстик на телефоне: x — вправо, y — вперёд (−1..1)
    joystick(x, y, run = false) { joy.x = Math.max(-1, Math.min(1, x)); joy.y = Math.max(-1, Math.min(1, y)); joy.run = run; },
    jump, emote,
    // для автотестов: прогнать мир на n шагов по 1/30 с без отрисовки (не зависит от скорости видеокарты)
    teleport(x, z, y = 0) { player.pos.set(x, y, z); player.vel.set(0, 0, 0); },
    simulate(seconds) { for (let i = 0; i < seconds * 30; i++) update(1 / 30, simT + 1 / 30); },
    // повернуться к точке (камера — за спиной)
    face(x, z) { player.yaw = Math.atan2(x - player.pos.x, z - player.pos.z); cam.yaw = player.yaw + Math.PI; },
    look(dx, dy) { cam.yaw -= dx * 0.006; cam.pitch = Math.max(0.05, Math.min(1.25, cam.pitch + dy * 0.004)); },
    canvas: renderer.domElement,
    // ---- город ----
    city: CITY,
    npcs: () => [...npcs.values()].filter((s2) => s2.group.visible).map((s2) => ({ ...npcInfo(s2.r), loaded: !!s2.char })),
    residents: () => residents.map(npcInfo),
    cars: () => cars.map((c) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), v: +c.v.toFixed(1) })),
    setResidents(list) { extraRes = Array.isArray(list) ? list : []; for (const [id, s2] of npcs) if (id.startsWith('u')) { scene.remove(s2.group); npcs.delete(id); } resT = -99; },
    onPick(fn) { onPickCb = fn; },
    places: () => (CITY ? Object.values(cityData.places).map((p) => ({ id: p.id, title: p.title, icon: p.icon, kind: p.kind })) : []),
    // перейти к месту: встать на тротуаре лицом ко входу (в парк — у фонтана)
    goto(id) {
      const pl = CITY && cityData.places[id]; if (!pl) return false;
      const from = pl.gates ? { x: 0, z: 9 } : pl.out, to = pl.gates ? { x: 0, z: 0 } : pl.door;
      const yaw = Math.atan2(to.x - from.x, to.z - from.z);
      player.pos.set(from.x, 0, from.z); player.vel.set(0, 0, 0); player.yaw = yaw; cam.yaw = yaw + Math.PI;
      if (pet) pet.position.set(from.x + 1.2, 0, from.z + 1.2);
      lastRoof = -1; return true;
    },
    // подойти к жителю
    meet(id) {
      const r = residents.find((x) => x.id === id); if (!r?._L || r._L.hidden) return false;
      const L = r._L; player.pos.set(L.x - Math.sin(L.yaw) * -1.6, 0, L.z - Math.cos(L.yaw) * -1.6); player.vel.set(0, 0, 0);
      player.yaw = Math.atan2(L.x - player.pos.x, L.z - player.pos.z); cam.yaw = player.yaw + Math.PI; if (pet) pet.position.set(player.pos.x + 1, 0, player.pos.z + 1);
      lastRoof = -1; return true;
    },
    sayNpc(id) { const s2 = npcs.get(id); if (s2) sayNpc(s2); return !!s2; },
    // «Персонаж = я»: курьер приносит заказ вашему персонажу; ваша машина — у вашего дома в городе
    courier: (text) => spawnCourier(String(text || 'заказ').slice(0, 60)),
    setLifeCar: (model, homeId) => { for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].lifeCar) colliders.splice(i, 1); return placeLifeCar(model, homeId); },
    // страна города, святыни (для звука азана и колоколов) и расстояние до них
    country: () => (CITY ? { id: COUNTRY, ...cityData.profile } : null),
    landmarks: () => (CITY ? cityData.holy.map((h) => ({ ...h, dist: +Math.hypot(h.x - player.pos.x, h.z - player.pos.z).toFixed(1) })) : []),
    minimap(on) { if (!CITY) return false; if (on && !mini) buildMini(); if (mini) mini.wrap.style.display = on ? '' : 'none'; return !!on; },
    // азан или колокол: минарет светится, над святыней — облачко
    holyMoment(kind, text) {
      const h = cityData?.holy.find((x) => x.kind === kind); if (!h) return false;
      const g = new THREE.Group(); g.position.set(h.x, kind === 'mosque' ? 15 : 13, h.z); scene.add(g);
      bubbleOn(g, text, 0); setTimeout(() => scene.remove(g), 12000);
      if (kind === 'mosque') { holyUntil = simT + 90; lastLights = -1; } // фонарь минарета горит, пока звучит азан
      return true;
    },
    // ---- гости ----
    peerJoin: (p) => addPeer(p),
    peerLeave: (id) => removePeer(id),
    peerMove(id, d) { const s2 = peers.get(id); if (!s2) return; s2.target.set(d.x, d.y, d.z); s2.yaw = d.yaw; s2.anim = d.anim; },
    peerSay(id, text) {
      const t = simT;
      if (id === 'me') { if (myBubble) me.group.remove(myBubble); myBubble = bubbleOn(me.group, text, 2.2); myBubbleUntil = t + 6; return; }
      const s2 = peers.get(id); if (!s2) return;
      if (s2.bubble) s2.group.remove(s2.bubble);
      s2.bubble = bubbleOn(s2.group, text); s2.bubbleUntil = t + 6;
    },
    peerEmote(id, k) { const s2 = peers.get(id); if (s2) { s2.emote = k; s2.until = simT + 2.5; } },
    peers: () => [...peers.entries()].map(([id, s2]) => ({ id, handle: s2.handle, x: +s2.target.x.toFixed(2), z: +s2.target.z.toFixed(2), anim: s2.anim, bubble: !!s2.bubble, loaded: !!s2.char })),
    clearPeers() { for (const id of [...peers.keys()]) removePeer(id); },
    onMove(fn) { onMoveCb = fn; lastSent = { t: -9, key: '' }; },
    async setParts(list) { parts = Array.isArray(list) ? list.map((p) => ({ ...p })) : STARTER.map((p) => ({ ...p })); select(-1); await renderParts(); },
    // ---- конструктор ----
    parts: () => parts.map((p) => ({ ...p })),
    onChange(fn) { listeners.change = fn; },
    onSelect(fn) { listeners.select = fn; },
    setMode(m) {
      mode = m === 'build' && !readOnly ? 'build' : 'walk'; grid.visible = mode === 'build';
      if (mode === 'build') { bcam.target.set(player.pos.x * 0.3, 0, player.pos.z * 0.3); objs.forEach((o) => { o.visible = true; }); state.indoors = false; }
      else { api.setTool(null); select(-1); if (ghost) ghost.visible = false; }
      grid.position.y = level * LH + 0.02;
    },
    setLevel(l) { level = l === 1 ? 1 : 0; grid.position.y = level * LH + 0.02; ghostKey = ''; setGhost(); },
    setTool(t) { tool = Parts.PARTS[t] ? t : null; if (tool) select(-1); setGhost(); if (!tool && ghost) { scene.remove(ghost); ghost = null; ghostKey = ''; } },
    setColor(c) { toolState.c = /^#[0-9a-f]{6}$/i.test(c || '') ? c : null; if (selected >= 0) api.edit({ c: toolState.c }); else setGhost(); },
    setMaterial(m) { toolState.m = m || null; if (selected >= 0) api.edit({ m: toolState.m }); else setGhost(); },
    rotate() {
      if (selected >= 0) return api.edit({ r: (parts[selected].r + 1) % 4 });
      toolState.r = (toolState.r + 1) % 4; setGhost();
    },
    async place(t, x, z, r = 0, l = 0, c = null, m = null) {
      const def = Parts.PARTS[t];
      if (!def) return false;
      const sp = Parts.snap(t, x, z, r);
      if (!Parts.inside(t, sp.x, sp.z, r) || parts.length >= (opts.limit || 400)) return false;
      const before = snapshot();
      const p = { t, x: sp.x, z: sp.z, r, l, c: c || null, m: def.mats?.includes(m) ? m : null };
      parts.push(p); objs.push(null);
      await refreshPart(parts.length - 1);
      commit(before);
      return true;
    },
    async edit(patch) {
      if (selected < 0) return;
      const before = snapshot(), i = selected, p = { ...parts[i], ...patch };
      if (patch.r != null || patch.x != null || patch.z != null) { const sp = Parts.snap(p.t, p.x, p.z, p.r); Object.assign(p, sp); if (!Parts.inside(p.t, p.x, p.z, p.r)) return; }
      parts[i] = p; await refreshPart(i); select(i); commit(before);
    },
    async remove() {
      if (selected < 0) return;
      const before = snapshot(), i = selected;
      buildRoot.remove(objs[i]); parts.splice(i, 1); objs.splice(i, 1); select(-1); rebuildPhysics(); commit(before);
    },
    async duplicate() {
      if (selected < 0) return;
      const p = parts[selected], def = Parts.PARTS[p.t], step = Math.max(1, def.edge ? 2 : Math.ceil(Math.max(def.w, def.d)));
      for (const [dx, dz] of [[step, 0], [0, step], [-step, 0], [0, -step]]) if (await api.place(p.t, p.x + dx, p.z + dz, p.r, p.l, p.c, p.m)) { select(parts.length - 1); return true; }
      return false;
    },
    async move(x, z) { if (selected >= 0) await api.edit({ x, z }); },
    async undo() { if (!history.length) return; future.push(snapshot()); parts = JSON.parse(history.pop()); select(-1); await renderParts(); listeners.change(api.parts()); },
    async redo() { if (!future.length) return; history.push(snapshot()); parts = JSON.parse(future.pop()); select(-1); await renderParts(); listeners.change(api.parts()); },
    async template(name, x = -5, z = -5) {
      if (name !== 'house') return;
      const before = snapshot(), add = Parts.house(x, z).filter((p) => Parts.inside(p.t, p.x, p.z, p.r));
      if (parts.length + add.length > (opts.limit || 400)) return false;
      parts.push(...add); await renderParts(); commit(before); return true;
    },
    async clear() { const before = snapshot(); parts = []; select(-1); await renderParts(); commit(before); },
    dispose() {
      running = false; cancelAnimationFrame(frame); ro.disconnect();
      removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); removeEventListener('keydown', onMiniKey); mini?.wrap.remove();
      scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
      scene.environment?.dispose(); renderer.dispose(); renderer.domElement.remove();
    },
  };
  return api;
}
