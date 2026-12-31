// «Большая карта»: Узбекистан в масштабе 1:1. Мир грузится кусками вокруг игрока и выгружается позади.
// Данные — public/big/ (собирает tools/build-big.py), геометрия строится в фоновом потоке (big-worker.mjs).
// Координаты мира — метры в обычных числах JS; на видеокарту уходят координаты от «плавающего» начала рядом с игроком.
import { som } from './money.mjs';
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { createCharacter, tagSprite } from './world.mjs';
import { makeAuto, setAutoLights, autoEnv, setAutoEnv, savedCar, saveCar, isOwnCar, TRAFFIC, autoLean, autoSignal } from './autos.mjs';
import { createRules } from './big-rules.mjs';
import { createWork } from './big-work.mjs';
import { createPeers } from './big-peers.mjs';
import { createPeople, heroPerson } from './big-people.mjs';
import { createFight } from './big-fight.mjs';
import { createRooms } from './big-rooms.mjs';
import { createMetro } from './big-metro.mjs';
import { createTransit } from './big-transit.mjs';
import { createRail } from './big-rail.mjs';
import { createResort } from './big-resort.mjs';
import { createAir } from './big-air.mjs';
import { createYards } from './big-yards.mjs';
import { createBalcony } from './big-balcony.mjs';
import { createHome } from './big-home.mjs';
import { createVisits } from './big-visit.mjs';
import { disposeFolk } from './folk.mjs';
import { createLandmarks } from './big-landmarks.mjs';
import { hold } from './big-phone-look.mjs';
import { createAddresses } from './big-addr.mjs';
import { PLACES, zones, cleared } from './big-places.mjs';
import { createSky, createLens, photo, disposePhotos, DAYS, sunDir, FLAT_N } from './big-view.mjs';
import { createGrass } from './big-grass.mjs';
import { createStory } from './big-story.mjs';
import { createVoices } from './big-voice.mjs';
import { createPhone } from './big-phone.mjs';
import { createCabin } from './big-cabin.mjs';
import { signal } from './big-nav.mjs';
import { WX, WX_HEAD, WX_ROUGH, WX_ALPHA, wxGround, wxUniforms, dress, lookOf, createWeather } from './big-weather.mjs';
import { createNow } from './big-now.mjs';
import { createFormula, unpack } from './big-formula.mjs';
import { makeBolid } from './formula-car.mjs';
import { createDoors } from './big-doors.mjs';
import { createFaith } from './big-faith.mjs';
import { createFamily } from './big-family.mjs';
import { createLife } from './big-life.mjs';
import { createShops } from './big-shops.mjs';
import { mood } from './big-wear.mjs';
import { holidays } from './big-days.mjs';
import { createBank } from './big-bank.mjs';
import { SIZES } from './big-home-plan.mjs';
import { wallMat, fenceMat, sideMat, createTrees, pickSpecies, signMesh, propGeos, SPECIES } from './big-look.mjs';
import { Heights, projection, undelta, buildingRings, inRing, hash, polyNormals, DT, RT, HT } from './big-geo.mjs';

const QUAL = { // det — радиус подробных кусков, near — рельеф вблизи (кусков 512 м), far — дальность ближней сцены
  low: { det: 620, ratio: 1, shadow: 1024, traffic: 10, people: 14, near: 2, far: 5200, wild: 1, leaf: 40, sign: 110, drops: 2200, grass: 0, lens: false },
  mid: { det: 1050, ratio: 1.25, shadow: 2048, traffic: 20, people: 34, near: 3, far: 6500, wild: 2, leaf: 55, sign: 200, drops: 6500, grass: 15000, grassR: 21, lens: true },
  high: { det: 1600, ratio: 2, shadow: 2048, traffic: 32, people: 60, near: 4, far: 7500, wild: 3, leaf: 100, sign: 300, drops: 11000, grass: 36000, grassR: 32, lens: true },
};
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const tl = (s) => globalThis.I18N?.t?.(s) ?? s;
const lang = () => globalThis.I18N?.lang || 'ru';
const nm = (n) => (n ? (lang() === 'ru' ? n[0] : n[1]) : '');

export async function loadBig(base = '/big/') { const r = await fetch(base + 'index.json'); if (!r.ok) throw new Error('нет большой карты'); return r.json(); }

// ---------- материалы ----------
function waterMat(m, U) { // мелкая рябь, в глубине темнее, по краям отражается небо
  m.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = 'varying vec2 vXZ;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vXZ = position.xz;'); s.fragmentShader = 'uniform float uTime; varying vec2 vXZ;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', `{ vec2 q = vXZ, g = vec2(0.0); float t = uTime, k = 0.03; for (int i = 0; i < 6; i++) { float fi = float(i), a = fi * 2.4 + 0.5, f = 0.6 * pow(1.75, fi); vec2 d = vec2(cos(a), sin(a)); g += d * cos(dot(q, d) * f + t * sqrt(f) * 2.0 + fi * 1.7) * k; } g *= 1.0 - smoothstep(60.0, 500.0, length(vViewPosition)) * 0.8; normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz); }`); };
  m.customProgramCacheKey = () => 'big-water'; return m;
}
function makeMats() {
  const U = { uNight: { value: 0 }, uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uMask: { value: 0 }, uLine: { value: 9e4 } }, off = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k * 0.2, polygonOffsetUnits: -k * 400 }); // слои дороги друг над другом: сдвиг растёт с расстоянием, вблизи не прячет колёса и ботинки
  const noise = (() => { const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n); for (let i = 0; i < n * n; i++) { const v = 205 + (hash(i % n, (i / n) | 0) - 0.5) * 60; im.data.set([v, v, v, 255], i * 4); } g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; })();
  const grain = (mat, scale, key, extra = {}) => { // зерно по плоскости x–z, без отдельных координат текстуры
    mat.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise }; s.uniforms.uNight = U.uNight; wxUniforms(s, U); if (extra.ph) s.uniforms.uPh = photo(extra.ph); if (extra.lawn) { s.uniforms.uLawn = photo('grass'); s.uniforms.uLawnC = photo('grassc', { color: true, blank: [122, 116, 50] }); }
      s.vertexShader = 'varying vec2 vXZ;\n' + (extra.vhead || '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vXZ = position.xz;' + (extra.vert || ''));
      s.fragmentShader = 'uniform sampler2D uNoise, uPh, uLawn, uLawnC; uniform float uNight; varying vec2 vXZ;\n' + WX_HEAD + (extra.fhead || '') + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= 0.62 + 0.3 * (texture2D(uNoise, vXZ * ${scale.toFixed(4)}).r + texture2D(uNoise, vXZ * ${(scale * 0.09).toFixed(5)}).r) * 0.78;\n vec2 phN = vec2(0.0); ${extra.ph ? `{ vec3 ph = texture2D(uPh, vXZ * ${(extra.ps / 512).toFixed(6)}).rgb; float pd = 1.0 - smoothstep(30.0, 140.0, length(vViewPosition)); diffuseColor.rgb *= mix(1.0, ph.r * 2.0, ${extra.pa || '1.0'} * (0.35 + 0.65 * pd)); phN = (ph.gb * 2.0 - 1.0) * pd; }\n` : ''}` + (extra.frag || '') + wxGround('vXZ', extra.wx || 0)).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + WX_ROUGH).replace('#include <dithering_fragment>', '#include <dithering_fragment>' + WX_ALPHA);
      if (extra.ph || extra.lawn) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FLAT_N(extra.pn || '0.8'));
      if (extra.rough) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + extra.rough);
      if (extra.emis) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + extra.emis);
    };
    mat.customProgramCacheKey = () => 'big-' + key; return mat;
  };
  const uHole = { value: new THREE.Vector4(0, 0, 0, 0) }, hole = (m) => { const f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f(s, r); s.uniforms.uHole = uHole; s.fragmentShader = 'uniform vec4 uHole;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', 'if (vXZ.x > uHole.x && vXZ.y > uHole.y && vXZ.x < uHole.z && vXZ.y < uHole.w) discard;\n#include <clipping_planes_fragment>'); }; m.userData.uHole = uHole; return m; }; // под уже построенной ближней землёй средняя не рисуется
  const S = (o) => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...o });
  // разметка: across — поперёк дороги, along — вдоль, L — длина, code — полосы, одностороннее, вид
  const road = grain(S({ color: '#5a5854', roughness: 0.86, envMapIntensity: 0.8, ...off(3) }), 0.21, 'road3', { wx: 1, ph: 'asphalt', ps: 160, pa: '1.0', pn: '0.7',
    vhead: 'attribute vec4 aX; varying vec4 vX;\n', vert: 'vX = aX;', fhead: 'varying vec4 vX;\n',
    frag: `{ float code = floor(vX.w + 0.5), lanes = mod(code, 16.0), one = mod(floor(code / 16.0), 2.0), cls = mod(floor(code / 32.0), 8.0), link = mod(floor(code / 256.0), 2.0), ja = mod(floor(code / 512.0), 2.0), jb = mod(floor(code / 1024.0), 2.0);
      { float p1 = texture2D(uNoise, vXZ * 0.004).r * texture2D(uNoise, vXZ * 0.021).r, q = abs(fract((vX.x + max(lanes, 1.0) * 1.75) / 3.5) - 0.5); diffuseColor.rgb *= 0.8 + 0.42 * p1; diffuseColor.rgb *= 1.0 - 0.09 * smoothstep(0.16, 0.24, q) * smoothstep(0.42, 0.32, q); vec2 pc = floor(vec2(vX.x / 2.3, vX.y / 7.0)); float r = fract(sin(dot(pc + code, vec2(12.98, 78.23))) * 43758.5); diffuseColor.rgb *= r > 0.955 ? 0.74 : 1.0; float cr = abs(texture2D(uNoise, vXZ * 0.013).r - texture2D(uNoise, vXZ.yx * 0.019 + 0.4).r); diffuseColor.rgb *= 1.0 - 0.3 * step(p1, 0.56) * (1.0 - smoothstep(0.0, 0.006, cr)) * (1.0 - smoothstep(20.0, 60.0, length(vViewPosition))); }
      float a = vX.x, v = vX.y, L = vX.z, aw = fwidth(a) + 0.001, hw = max(lanes, 1.0) * 1.75, ink = 0.0;
      float gap = min(ja > 0.5 ? v : 99.0, jb > 0.5 ? L - v : 99.0), on = smoothstep(9.0, 10.0, gap);
      if (cls < 3.5) {
        ink = max(ink, 1.0 - smoothstep(0.07, 0.07 + aw, abs(abs(a) - hw)));
        float p = (a + hw) / 3.5, k = floor(p + 0.5), d = abs(p - k) * 3.5, mid = lanes * 0.5;
        if (k > 0.5 && k < lanes - 0.5) {
          bool centre = one < 0.5 && abs(k - mid) < 0.3;
          float line = centre && lanes > 3.5 ? 1.0 - smoothstep(0.06, 0.06 + aw, abs(d - 0.14)) : 1.0 - smoothstep(0.07, 0.07 + aw, d);
          float dash = centre && lanes > 3.5 ? 1.0 : mix(step(fract(v / 9.0), 0.34), 1.0, step(gap, 26.0) * (centre ? 1.0 : 0.0));
          ink = max(ink, line * dash);
        }
        ink *= on * (1.0 - smoothstep(0.4, 1.4, aw));
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78), ink * 0.8); }` });
  // земля вблизи: пятна травы по грунту, камешки; газон — неровный, с проплешинами
  const GRASS = `{ float d = length(vViewPosition), a = texture2D(uNoise, vXZ * 0.0031).r + texture2D(uNoise, vXZ * 0.017 + 0.3).r * 0.8 + texture2D(uNoise, vXZ * 0.11).r * 0.4, g = smoothstep(1.7, 1.86, a), f = texture2D(uNoise, vXZ * 0.9).r, nearK = 1.0 - smoothstep(25.0, 90.0, d); vec3 c = diffuseColor.rgb; float warm = step(c.b, c.r); vec3 lw = texture2D(uLawnC, vXZ * 0.21875).rgb * vec3(5.0, 5.9, 18.0) * 0.98; vec3 ln = texture2D(uLawn, vXZ * 0.21875).rgb; float gm = clamp(g * 0.75 * warm + (1.0 - warm), 0.0, 1.0); diffuseColor.rgb = mix(c, c * mix(vec3(1.0), vec3(0.72, 0.84, 0.56), warm) * mix(vec3(1.0), lw, 0.8), gm); phN = mix(phN, (ln.gb * 2.0 - 1.0) * nearK, gm); }`;
  const LAWN = `{ float d = length(vViewPosition), a = texture2D(uNoise, vXZ * 0.006).r * texture2D(uNoise, vXZ * 0.037).r, f = texture2D(uNoise, vXZ * vec2(1.7, 1.3)).r, nearK = 1.0 - smoothstep(20.0, 80.0, d); diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.18, 1.05, 0.8), diffuseColor.rgb * vec3(0.72, 0.86, 0.66), smoothstep(0.52, 0.78, a)); vec3 lw = texture2D(uLawnC, vXZ * 0.234375).rgb * vec3(5.0, 5.9, 18.0), lf = texture2D(uLawnC, vXZ.yx * 0.03125).rgb * vec3(5.0, 5.9, 18.0); diffuseColor.rgb *= mix(vec3(1.0), lw, 0.85 * nearK + 0.1) * mix(vec3(1.0), lf, 0.35) * mix(1.0, 0.82 + 0.2 * f, nearK); diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.74) * vec3(1.02, 0.9, 0.84); phN = (texture2D(uLawn, vXZ * 0.234375).gb * 2.0 - 1.0) * nearK; }`;
  const zebra = S({ color: '#e9e9e6', roughness: 0.8, ...off(5), alphaTest: 0.5 });
  zebra.onBeforeCompile = (s) => { s.vertexShader = 'attribute vec4 aX; varying vec4 vX;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vX = aX;'); s.fragmentShader = 'varying vec4 vX;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a = step(fract(vX.y / 1.1), 0.5);'); };
  zebra.customProgramCacheKey = () => 'big-zebra';
  const walls = dress(wallMat(S({ vertexColors: true, roughness: 0.86 }), U, noise), U);
  return { U,
    ground: grain(S({ vertexColors: true, roughness: 0.97, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 400 }), 0.13, 'ground3', { ph: 'soil', ps: 144, pn: '0.8', lawn: 1, frag: GRASS }),
    midGround: hole(grain(S({ vertexColors: true, roughness: 0.97, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 400 }), 0.13, 'ground3m', { ph: 'soil', ps: 144, pn: '0.8', lawn: 1, frag: GRASS })),
    farGround: dress(S({ vertexColors: true, roughness: 1, envMapIntensity: 0.75 }), U, 'far'), road, zebra, walls,
    side: sideMat(S({ color: '#9d968a', ...off(1) }), noise, U), path: grain(S({ color: '#8f8674', ...off(2) }), 0.4, 'path3', { wx: 2, ph: 'soil', ps: 200, pn: '0.7' }),
    green: grain(S({ vertexColors: true, roughness: 0.98, envMapIntensity: 0.8, ...off(0.6) }), 0.3, 'green3', { lawn: 1, pn: '0.9', frag: LAWN }),
    water: waterMat(S({ color: '#24483f', roughness: 0.06, metalness: 0, envMapIntensity: 1.25, side: THREE.DoubleSide, ...off(4) }), U),
    conc: dress(S({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), U, 'conc'), fence: dress(fenceMat(S({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), noise), U), prop: dress(S({ vertexColors: true, roughness: 0.6, metalness: 0.15 }), U, 'prop'), yard: dress(S({ vertexColors: true, roughness: 0.94, ...off(3) }), U, 'conc'), pane: new THREE.MeshStandardMaterial({ color: '#9fc0cc', transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }),
    bulb: new THREE.MeshBasicMaterial({ toneMapped: false }), sigbox: S({ color: '#1b1f24', roughness: 0.6 }), route: new THREE.MeshBasicMaterial({ color: '#2f7bff', transparent: true, opacity: 0.72, depthWrite: false, ...off(9) }),
    dome: dress(S({ color: '#2d9db0', roughness: 0.3, metalness: 0.15 }), U, 'dome'),
    pole: S({ color: '#5d666e', roughness: 0.5, metalness: 0.6 }), lamp: new THREE.MeshStandardMaterial({ color: '#f4f5f6', emissive: '#ffd59a', emissiveIntensity: 0, roughness: 0.4 }),
    pool: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, visible: false, ...off(7), map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,205,140,.8)'); r.addColorStop(0.28, 'rgba(180,135,82,.5)'); r.addColorStop(0.55, 'rgba(84,58,32,.22)'); r.addColorStop(0.8, 'rgba(22,14,7,.06)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() }),
  };
}
const toGeo = (o) => { if (!o) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(o.n, 3, true)); if (o.c) g.setAttribute('color', new THREE.BufferAttribute(o.c, 3, true)); if (o.a) g.setAttribute('aX', new THREE.BufferAttribute(o.a, o.as)); g.setIndex(new THREE.BufferAttribute(o.i, 1)); g.computeBoundingSphere(); return g; };
// цвета в кусках — обычные sRGB, видеокарта ждёт линейные
const linear = (() => { const t = new Uint8Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; t[i] = Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 255); } return (o) => { if (o?.c) for (let i = 0; i < o.c.length; i++) o.c[i] = t[o.c[i]]; return o; }; })();

export async function createBig(container, opts = {}) {
  const [D, RAWT] = await Promise.all([opts.data || loadBig(), fetch('/big/tracks.json').then((r) => (r.ok ? r.json() : [])).catch(() => [])]);
  const PR = projection(D.proj), quality = QUAL[opts.quality] ? opts.quality : opts.quality === 'medium' ? 'mid' : matchMedia('(pointer: coarse)').matches ? 'low' : 'mid', Q = { ...QUAL[quality] };
  const detSet = new Set(D.d.map(String)), regSet = new Set(D.r.map(String)), hSet = new Set(D.h.map(String));
  const border = D.border.map((r) => undelta(r, 0, 0, 0.05)), H = new Heights();
  const PL = D.places.map(([k, x, z, ru, uz, pop]) => ({ k, x, z, n: [ru, uz], pop, r: k === 0 ? Math.max(1800, Math.min(13000, Math.sqrt(pop || 60000) * 8.6)) : k === 1 ? 1500 : 650 }));
  const cities = PL.filter((p) => p.k === 0);

  // ---- экран ----
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, Q.ratio); renderer.setPixelRatio(ratio); renderer.autoClear = false; renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.domElement.tabIndex = 0; renderer.domElement.setAttribute('aria-label', 'Большая карта: WASD или стрелки — ехать или идти, F — сесть в машину или выйти, M — карта, C — вид');
  container.appendChild(renderer.domElement);
  const M = makeMats(), leafT = await photo('leaves', { color: true, blank: [150, 160, 120], repeat: false }).ready, TG = createTrees(renderer, M.U, leafT), PG = propGeos(), scene = new THREE.Scene(), farScene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer), envTex = pm.fromScene(new RoomEnvironment(renderer), 0.04).texture; scene.environment = envTex; pm.dispose(); const carEnv = autoEnv(renderer);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, Q.far), farCam = new THREE.PerspectiveCamera(60, 1, 300, 110000);
  scene.fog = new THREE.FogExp2(DAYS.day.haze, DAYS.day.fog); farScene.fog = new THREE.Fog(DAYS.day.haze, -9000, 70000);
  const SKYD = createSky(renderer), sky = SKYD.mesh, lens = createLens(renderer); lens.on = opts.lens ?? Q.lens; let day = 'day', look = DAYS.day; const wx = createWeather({ U: M.U, scene, max: Q.drops, sound: (k) => { const q = globalThis.Sound; if (!q) return; if (k) q.weather(k); else q.stopAmbient(); } });
  farScene.add(sky);
  const starG = new THREE.BufferGeometry(); { const p = []; for (let i = 0; i < 900; i++) { const a = hash(i, 1) * 6.283, y = hash(i, 2) * 0.95 + 0.04, r = Math.sqrt(1 - y * y); p.push(Math.cos(a) * r * 90000, y * 90000, Math.sin(a) * r * 90000); } starG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
  const stars = new THREE.Points(starG, new THREE.PointsMaterial({ color: '#dfe8ff', size: 1.6, sizeAttenuation: false, fog: false })); stars.visible = false; farScene.add(stars);
  const lights = [scene, farScene].map((s) => { const h = new THREE.HemisphereLight('#d6e6ff', '#7d6f52', 0.8), d = new THREE.DirectionalLight('#fff1dc', 3.5); s.add(h, d, d.target); return { h, d }; });
  const sun = lights[0].d, SUN = sunDir(DAYS.day); lights[1].d.position.copy(SUN);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 500 });
  let torch = false; const headB = [false, 0], head = new THREE.SpotLight('#fff1d6', 0, 80, 0.5, 0.5, 1.2); head.visible = false; scene.add(head, head.target);

  // ---- фоновый поток ----
  const worker = new Worker(new URL('./big-worker.mjs', import.meta.url), { type: 'module' }), waits = new Map(); let jobId = 0, running = true, lost = 0;
  worker.onmessage = ({ data }) => { const w = waits.get(data.id); waits.delete(data.id); if (w) data.error ? w[1](new Error(data.error)) : w[0](data); };
  worker.onerror = (e) => { for (const w of waits.values()) w[1](new Error(e.message || 'фоновый поток')); waits.clear(); };
  const ask = (m, tr) => new Promise((ok, bad) => { m.id = ++jobId; waits.set(m.id, [ok, bad]); worker.postMessage(m, tr || []); });
  await ask({ type: 'init', proj: D.proj, v: D.v, areas: D.areas, lanes: unpack(RAWT).map((q) => [Math.max(...q.W) + 1.6, q.P]), mask: D.mask, d: [...detSet], r: [...regSet], towns: PL.map((p) => [p.x, p.z, p.r * (p.k === 0 ? 0.8 : 0.7)]) });
  const hJobs = new Map(), alps = new Map(), ALPS = D.areas.filter((a) => a.resort);
  function relief(a) { if (!alps.has(a.id)) alps.set(a.id, Promise.all([fetch(`/big/relief-${a.id}.json?v=${D.v}`).then((r) => { if (!r.ok) throw new Error('рельеф: ' + r.status); return r.json(); }), ask({ type: 'relief', area: a.id })]).then(([q]) => { H.addFine(a.id, q); midAt = null; }).catch((e) => { alps.delete(a.id); throw e; })); return alps.get(a.id); } // точный рельеф гор
  function needHeights(x, z) { // девять кусков высот вокруг
    const ti = Math.floor(x / HT), tj = Math.floor(z / HT), out = ALPS.filter((a) => x > a.x0 - 12000 && x < a.x1 + 12000 && z > a.z0 - 12000 && z < a.z1 + 12000).map(relief);
    for (let i = ti - 1; i <= ti + 1; i++) for (let j = tj - 1; j <= tj + 1; j++) {
      const k = i + ',' + j; if (!hSet.has(k)) continue;
      if (!hJobs.has(k)) hJobs.set(k, (async () => {
        const im = new Image(); im.src = `/big/h/${i}_${j}.png?v=${D.v}`; await im.decode();
        const c = document.createElement('canvas'); c.width = c.height = 131; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
        const px = g.getImageData(0, 0, 131, 131).data, h = new Float32Array(131 * 131), m = new Uint8Array(131 * 131); for (let q = 0; q < h.length; q++) { h[q] = (px[q * 4] * 256 + px[q * 4 + 1]) / 4 - 100; m[q] = px[q * 4 + 2]; }
        H.add(i, j, h, m); await ask({ type: 'height', i, j, h, m });
      })().catch((e) => { hJobs.delete(k); throw e; }));
      out.push(hJobs.get(k));
    }
    return Promise.all(out);
  }

  // ---- плавающее начало координат ----
  const O = { x: 0, z: 0 }, objs = new Set(); // объекты с мировым углом { g, x, z }
  const place = (o) => o.g.position.set(o.x - O.x, 0, o.z - O.z);
  function rebase(x, z) { const nx = Math.round(x / 2048) * 2048, nz = Math.round(z / 2048) * 2048; if (nx === O.x && nz === O.z) return; camState.target.x += O.x - nx; camState.target.z += O.z - nz; O.x = nx; O.z = nz; for (const o of objs) place(o); }
  const put = (g, x, z, sc = scene) => { const o = { g, x, z, sc }; objs.add(o); place(o); sc.add(g); return o; };
  const drop = (o) => { if (!o) return; o.sc.remove(o.g); o.g.traverse((m) => m.userData.free?.()); objs.delete(o); o.g.traverse((m) => { if (m.isInstancedMesh) m.dispose(); else if (m.isMesh) m.geometry.dispose(); }); };
  const mesh = (o, mat, cast = false) => { if (!o) return null; const m = new THREE.Mesh(toGeo(linear(o)), mat); m.receiveShadow = true; m.castShadow = cast; return m; };

  // ---- куски мира ----
  const near = new Map(), wild = new Map(), detail = new Map(), region = new Map(), skies = new Map(); let mid = null, farT = null, busy = 0;
  const nodes = new Map(); // перекрёсток → рёбра
  const grid = new Map(); // клетка 32 м → стены домов
  const cell = (x, z) => Math.floor(x / 32) + ',' + Math.floor(z / 32);
  function addEdges(raw, ox, oz, T) {
    T.edges = raw.r.filter((r) => r[0] <= 5).map((r) => {
      const P = undelta(r[8], ox, oz), S = [0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; P.forEach((p, i) => { if (i) S.push(S[i - 1] + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); });
      return { cls: r[0], hw: r[1] / 20, ln: Math.max(1, r[2]), one: !!(r[3] & 1), link: !!(r[3] & 2), name: raw.n[r[4]] || null, sp: r[5], a: r[6], b: r[7], P, S, L: S[S.length - 1], E: r[9]?.map((e) => e / 10), stops: (r[10] || []).map(([s, dir, id, ph]) => ({ s: s / 10, dir, id, ph })), x0, x1, z0, z1 };
    }).filter((e) => e.L > 0.5);
    for (const e of T.edges) for (const [n] of [[e.a], [e.b]]) { if (!nodes.has(n)) nodes.set(n, new Set()); nodes.get(n).add(e); }
  }
  function dropEdges(T) { for (const e of T.edges || []) for (const n of [e.a, e.b]) { const s = nodes.get(n); if (s) { s.delete(e); if (!s.size) nodes.delete(n); } } for (let k = traffic.length - 1; k >= 0; k--) if (T.edges?.includes(traffic[k].e)) dropCar(k); }
  function addSolids(raw, ox, oz, T) {
    T.solids = []; T.cells = new Set();
    for (const b of raw.b) {
      if (b[1] > 25 || b[2] === 6) continue; const P = undelta(b[6], ox, oz); if (P.length < 3) continue;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const s = { P, t: b[2], h: b[0] / 10, x0, x1, z0, z1, holes: b.length > 7 ? buildingRings(b).slice(1).map((r) => r.map(([x, z]) => [x + ox, z + oz])) : [], y: H.at((x0 + x1) / 2, (z0 + z1) / 2), name: raw.n[b[5]] || null };
      T.solids.push(s);
      for (let i = Math.floor(x0 / 32); i <= Math.floor(x1 / 32); i++) for (let j = Math.floor(z0 / 32); j <= Math.floor(z1 / 32); j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(s); T.cells.add(k); }
    }
  }
  function addWalls(raw, ox, oz, T) { // глухие заборы и дувалы — тоже преграда
    for (const [, d] of raw.f || []) { const P = undelta(d, ox, oz); for (let i = 1; i < P.length; i++) {
      const [ax, az] = P[i - 1], [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az); if (L < 0.4) continue; const nx = (-(bz - az) / L) * 0.17, nz = ((bx - ax) / L) * 0.17, Q = [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], X = Q.map((p) => p[0]), Z = Q.map((p) => p[1]);
      const s = { P: Q, h: 2.2, x0: Math.min(...X), x1: Math.max(...X), z0: Math.min(...Z), z1: Math.max(...Z), holes: [], y: H.at((ax + bx) / 2, (az + bz) / 2), name: null }; T.solids.push(s);
      for (let u = 0; u <= L + 8; u += 8) { const t = Math.min(1, u / L), k = cell(ax + (bx - ax) * t, az + (bz - az) * t); if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(s); T.cells.add(k); }
    } }
  }
  function dropSolids(T) { for (const k of T.cells || []) { const s = grid.get(k); if (!s) continue; for (const q of T.solids) s.delete(q); if (!s.size) grid.delete(k); } }
  function trees(arr, ox, oz) {
    if (!arr.length) return null; const n = arr.length / 4, m = new THREE.InstancedMesh(TG.far, TG.farM, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const x = arr[i * 4], y = arr[i * 4 + 1], z = arr[i * 4 + 2], k0 = arr[i * 4 + 3], cone = k0 >= 10, k = cone ? k0 - 10 : k0, h = hash(x, z), h2 = hash(z, x); m.setMatrixAt(i, m4.compose(p.set(x, y - 0.1, z), q.setFromAxisAngle(up, h * 6.28), s.set(k * (0.86 + h * 0.25), k * (0.85 + h2 * 0.35), k * (0.86 + h * 0.25)))); m.setColorAt(i, c.setRGB(0.85 + h * 0.3 + 4 * (cone ? 3 : pickSpecies(x + ox, z + oz, k)), 0.86 + h2 * 0.26, 0.8 + h * 0.2)); }
    m.computeBoundingSphere(); return m;
  }
  const poleG = new THREE.CylinderGeometry(0.07, 0.11, 8, 5).translate(0, 4, 0), armG = mergeGeometries([poleG.toNonIndexed(), new THREE.BoxGeometry(0.08, 0.08, 1.8).toNonIndexed().translate(0, 7.9, 0.85)]), lampG = new THREE.BoxGeometry(0.28, 0.1, 0.7).translate(0, 7.86, 1.7), poolG = new THREE.PlaneGeometry(27, 27).rotateX(-Math.PI / 2).translate(0, 0.12, 2.5);
  const sigG = mergeGeometries([new THREE.CylinderGeometry(0.08, 0.11, 5.9, 6).toNonIndexed().translate(0, 2.95, 0), new THREE.BoxGeometry(3.7, 0.1, 0.1).toNonIndexed().translate(1.8, 5.85, 0)]), boxG = new THREE.BoxGeometry(0.5, 1.45, 0.3), bulbG = new THREE.CircleGeometry(0.19, 12).rotateY(Math.PI);
  function inst(geo, mat, list, cast) { if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4(); list.forEach(([x, y, z, a], i) => m.setMatrixAt(i, m4.makeRotationY(a || 0).setPosition(x, y, z))); m.computeBoundingSphere(); m.castShadow = !!cast; return m; }
  const add = (g, ...ms) => { for (const m of ms) if (m) g.add(m); };
  async function buildDetail(k, i, j) {
    const T = { state: 1, i, j, trees: null }; detail.set(k, T);
    const r = await ask({ type: 'detail', i, j, fine: quality !== 'low' }); if (!running || detail.get(k) !== T) return;
    const g = new THREE.Group(), q = r.geo, lamps = []; for (let n = 0; n < q.lamps.length; n += 4) if (!q.props.some((s) => s[0] === 1 && Math.hypot(s[1] - q.lamps[n], s[3] - q.lamps[n + 2]) < 4)) lamps.push([...q.lamps.slice(n, n + 4)]);
    T.flat = { green: mesh(q.green, M.green), side: mesh(q.side, M.side), path: mesh(q.path, M.path), road: mesh(q.road, M.road), zebra: mesh(q.zebra, M.zebra), water: mesh(q.water, M.water), yard: mesh(q.yard, M.yard) };
    T.small = mesh(q.small, M.walls); if (T.small) T.small.visible = false; T.cast = [mesh(q.walls, M.walls), mesh(q.domes, M.dome), mesh(q.conc, M.conc)].filter(Boolean);
    add(g, ...Object.values(T.flat), mesh(q.fence, M.fence), T.small, ...T.cast, inst(armG, M.pole, lamps), inst(lampG, M.lamp, lamps), inst(poolG, M.pool, lamps), ...props(q.props, T));
    T.treeData = q.trees; T.g = g; T.elev = q.elev; T.nTrees = q.trees.length / 4; T.nB = r.raw.b.length; T.signs = q.signs; T.spots = [...q.props.filter((s) => s[0] < 3).map((s) => [s[0] === 1 ? 'stop' : 'bench', s[1] + i * DT, s[3] + j * DT, s[4]]), ...q.signs.filter((s) => s[6] < 9).map((s) => ['shop', s[0] + i * DT, s[2] + j * DT, Math.atan2(s[3], s[4])])];
    addEdges(r.raw, i * DT, j * DT, T); addSolids(r.raw, i * DT, j * DT, T); addWalls(r.raw, i * DT, j * DT, T); buildSignals(T); if (r.yard) yards?.build(k, r.yard, i * DT, j * DT, g); T.obj = put(g, i * DT, j * DT); T.state = 2; lodTrees(T, focus());
  }
  // остановки, скамейки, урны; вывески рисуются, только пока кусок рядом
  function props(list, T) { const of = (k) => list.filter((q) => q[0] === k).map((q) => [q[1], q[2], q[3], q[4]]), st = of(1); T.stops = list.filter((q) => q[0] === 1).map(([, x, y, z, a, name]) => [x + Math.sin(a) * 1.03, y + 2.62, z + Math.cos(a) * 1.03, Math.sin(a), Math.cos(a), 3.6, 99, name || 'Bekat']); T.nStops = st.length; const s = inst(PG.stop, M.prop, st, true); if (s) s.receiveShadow = true; return [s, inst(PG.glass, M.pane, st), inst(PG.bench, M.prop, of(2)), inst(PG.bin, M.prop, of(3))]; }
  function lodSigns(T, d) {
    if (!T.signs) return; const has = !!T.board; if (!has && d < Q.sign && T.signs.length + T.stops.length) { T.board = signMesh(T.signs, T.stops); if (T.board) { T.board.material.emissiveIntensity = night ? 0.85 : 0; T.g.add(T.board); } else T.signs = null; }
    else if (has && d > Q.sign + 120) { T.g.remove(T.board); T.board.userData.free(); T.board = null; }
  }
  // светофоры: стойка с консолью справа у стоп-линии, по три огня; цвет — от общих часов
  const clock = () => Date.now() / 1000 + clockShift; let clockShift = 0;
  const HEADS = [[0, 2.95], [-3.4, 5.35]], LC = { r: new THREE.Color('#ff2a1c'), y: new THREE.Color('#ffb300'), g: new THREE.Color(0, 0.95, 0.2) }, OFF = { r: new THREE.Color('#2a0b09'), y: new THREE.Color('#2a2005'), g: new THREE.Color('#06240f') };
  function buildSignals(T) {
    const list = []; for (const e of T.edges) for (const st of e.stops) { pointOn(e, st.s, tp); const dx = tp.dx * st.dir, dz = tp.dz * st.dir, x = tp.x - dz * (e.hw + 0.9), z = tp.z + dx * (e.hw + 0.9), y = H.at(x, z) + tp.e, a = Math.atan2(dx, dz); list.push({ x: x - T.i * DT, y, z: z - T.j * DT, a, st }); }
    T.sig = list; if (!list.length) return; const m4 = new THREE.Matrix4(), hd = [], lm = new THREE.InstancedMesh(bulbG, M.bulb, list.length * HEADS.length * 3); let n = 0; lm.setColorAt(0, OFF.r);
    for (const q of list) for (const [u, v] of HEADS) { const x = q.x - Math.cos(q.a) * u, z = q.z + Math.sin(q.a) * u; hd.push([x, q.y + v, z, q.a]); for (let k = 0; k < 3; k++) lm.setMatrixAt(n++, m4.makeRotationY(q.a).setPosition(x - Math.sin(q.a) * 0.16, q.y + v + 0.45 - k * 0.45, z - Math.cos(q.a) * 0.16)); }
    lm.computeBoundingSphere(); T.bulbs = lm; add(T.g, inst(sigG, M.pole, list.map((q) => [q.x, q.y, q.z, q.a])), inst(boxG, M.sigbox, hd), lm); T.sigKey = '';
  }
  function tickSignals() { const t = clock(); for (const T of detail.values()) { if (T.state !== 2 || !T.bulbs) continue; const cs = T.sig.map((q) => signal(q.st.id, q.st.ph, t).c), key = cs.join(); if (key === T.sigKey) continue; T.sigKey = key; let n = 0; for (const c of cs) for (let h = 0; h < HEADS.length; h++) { const on = { r: c[0] === 'r', y: c === 'y' || c === 'ry', g: c === 'g' }; for (const k of ['r', 'y', 'g']) T.bulbs.setColorAt(n++, on[k] ? LC[k] : OFF[k]); } T.bulbs.instanceColor.needsUpdate = true; } }
  const tileDist = (i, j, S, p) => Math.hypot(Math.max(i * S - p.x, 0, p.x - (i + 1) * S), Math.max(j * S - p.z, 0, p.z - (j + 1) * S));
  function lodTrees(T, p) { const d = tileDist(T.i, T.j, DT, p); lodSigns(T, d); for (const m of T.cast) m.castShadow = d < 120; if (T.small) T.small.visible = d < 130, T.small.castShadow = d < 60; if (T.trees === null || T.trees === undefined) { T.trees = trees(T.treeData, T.i * DT, T.j * DT) || false; if (T.trees) T.g.add(T.trees); T.hid = []; leafAt = null; } }
  // подробные деревья — только рядом с игроком: в дальних рядах их место пустует
  let leafAt = null; const LEAF = 360, leafs = TG.near.map((g) => { const m = new THREE.InstancedMesh(g, TG.nearM, LEAF); m.customDepthMaterial = TG.depthM; m.setColorAt(0, new THREE.Color()); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }), leafG = new THREE.Group(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), lm = new THREE.Matrix4(), lc = new THREE.Color(), leafN = new Array(SPECIES).fill(0); leafG.add(...leafs); put(leafG, 0, 0);
  function nearTrees(p) {
    if (leafAt && Math.hypot(leafAt[0] - p.x, leafAt[1] - p.z) < 14) return; leafAt = [p.x, p.z]; leafN.fill(0); const ob = [...objs].find((o) => o.g === leafG); ob.x = O.x; ob.z = O.z; place(ob);
    for (const map of [detail, wild]) for (const T of map.values()) {
      if (T.state !== 2 || !T.trees) continue; const was = T.hid.length, d = tileDist(T.i, T.j, DT, p); for (const [i, m] of T.hid) T.trees.setMatrixAt(i, m); T.hid = [];
      if (d < Q.leaf) { const a = T.treeData, lx = p.x - T.i * DT, lz = p.z - T.j * DT; for (let i = 0; i < a.length; i += 4) { const dx = a[i] - lx, dz = a[i + 2] - lz; if (dx * dx + dz * dz > Q.leaf * Q.leaf) continue; const k = i / 4, m = new THREE.Matrix4(); T.trees.getColorAt(k, lc); const sp = Math.floor(lc.r / 4), n = leafN[sp], leafM = leafs[sp]; if (n >= LEAF) continue; lc.r -= sp * 4; T.trees.getMatrixAt(k, m); T.hid.push([k, m]); T.trees.setMatrixAt(k, ZERO); lm.copy(m); lm.elements[12] += T.i * DT - O.x; lm.elements[14] += T.j * DT - O.z; leafM.setMatrixAt(n, lm); leafM.setColorAt(n, lc); leafN[sp]++; } }
      if (was || T.hid.length) T.trees.instanceMatrix.needsUpdate = true;
    }
    leafs.forEach((m, i) => { m.count = leafN[i]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }
  async function buildRegion(k, i, j) {
    const T = { state: 1, i, j }; region.set(k, T); const r = await ask({ type: 'region', i, j }); if (!running || region.get(k) !== T) return;
    const g = new THREE.Group(); T.road = mesh(r.geo.road, M.road); add(g, T.road, mesh(r.geo.conc, M.conc), mesh(r.geo.water, M.water)); T.elev = r.geo.elev; addEdges(r.raw, i * RT, j * RT, T); T.obj = put(g, i * RT, j * RT); T.state = 2;
  }
  const inFlight = () => [...detail.values(), ...region.values(), ...near.values(), ...wild.values()].filter((t) => t.state === 1).length;
  const fail = (map, k) => (e) => { map.delete(k); lost = simT + 4; console.warn('большая карта:', e.message); };
  let midAt = null, farAt = null;
  // знаменитые места: точные модели (big-landmarks.mjs)
  function addSolid(s) { s.cells = []; for (let i = Math.floor(s.x0 / 32); i <= Math.floor(s.x1 / 32); i++) for (let j = Math.floor(s.z0 / 32); j <= Math.floor(s.z1 / 32); j++) { const k = i + ',' + j; if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(s); s.cells.push(k); } }
  function dropSolid(s) { for (const k of s.cells) { const c = grid.get(k); if (c) { c.delete(s); if (!c.size) grid.delete(k); } } }
  const marks = createLandmarks({ PR, H, need: needHeights, running: () => running, put, drop, addSolid, dropSolid });
  async function visit(id) { // к месту — пешком на лучшую точку, машина рядом
    const v = marks.view(id); if (!v || !(await teleport(v.x, v.z))) return false; await marks.near(v); if (!running) return false; const s = Math.sin(v.yaw), c = Math.cos(v.yaw); Object.assign(player, { inCar: false, x: v.x, z: v.z, y: H.at(v.x, v.z), yaw: v.yaw, vy: 0 }); me.group.visible = true; Object.assign(car, { x: v.x - c * 4.5 - s * 1.5, z: v.z + s * 4.5 - c * 1.5, yaw: v.yaw, v: 0 }); car.y = H.at(car.x, car.z); rebase(v.x, v.z); Object.assign(camState, { yaw: v.yaw + Math.PI, pitch: 0.02, dist: 6, free: 4 }); if (camState.mode === 3) camState.mode = 0; camState.target.set(v.x - O.x, player.y + 1.55, v.z - O.z); streaming(player); hudTick(true); say('🕌 ' + nm(PLACES.find((q) => q.id === id).n)); return true;
  }
  // трава под ногами (big-grass.mjs)
  const PZ = zones(PR), grass = Q.grass ? createGrass({ U: M.U, put, O, max: Q.grass, R: Q.grassR, DT, height: (x, z) => H.at(x, z), tile: (i, j) => { const k = i + ',' + j; const rk = Math.floor((i * DT) / RT) + ',' + Math.floor((j * DT) / RT); if (regSet.has(rk) && region.get(rk)?.state !== 2) return undefined; if (near.get(k)?.state !== 2) return undefined; if (!detSet.has(k)) return null; const T = detail.get(k); return T?.state === 2 ? T : undefined; },
big(i, j) { const a = Math.floor((i * DT) / RT), b = Math.floor((j * DT) / RT), T = region.get(a + ',' + b); return T?.road ? [[T.road, i * DT - a * RT, j * DT - b * RT]] : []; },
    edges: (x, z, r) => { const L = []; for (const e of allEdges()) if (x > e.x0 - r - e.hw && x < e.x1 + r + e.hw && z > e.z0 - r - e.hw && z < e.z1 + r + e.hw) for (let i = 1; i < e.P.length; i++) L.push([e.P[i - 1][0], e.P[i - 1][1], e.P[i][0] - e.P[i - 1][0], e.P[i][1] - e.P[i - 1][1], e.hw + 0.5]); return L; },
    lush(x, z) { const T = near.get(Math.floor(x / DT) + ',' + Math.floor(z / DT)); if (T?.state !== 2) return 0; const c = T.obj.g.geometry.attributes.color.array, k = (Math.round((z / DT - T.j) * 16) * 17 + Math.round((x / DT - T.i) * 16)) * 3; return c[k + 1] / (c[k] + 1) + 0.02 - 1.2 * (c[k + 2] > c[k + 1]); }, busy: (x, z, far) => solidAt(x, z) || cleared(PZ, x, z) || (far && H.zone(x, z, D.mask.lake) > 0.6) }) : null;
  function streaming(p) { // что нужно рядом — попросить, что далеко — убрать
    marks.tick(p); const high = !!airRef?.high; // с высоты и на скорости деревья и дома поштучно не нужны
    if (!running || simT < lost) return; let free = 5 - inFlight(); const ti = Math.floor(p.x / DT), tj = Math.floor(p.z / DT);
    needHeights(p.x, p.z).catch(() => { lost = simT + 4; });
    if (!hJobs.size || !H.has(Math.floor(p.x / HT), Math.floor(p.z / HT))) return;
    const want = []; const R = Q.near;
    for (let i = ti - R; i <= ti + R; i++) for (let j = tj - R; j <= tj + R; j++) want.push([tileDist(i, j, DT, p), i, j]);
    want.sort((a, b) => a[0] - b[0]);
    for (const [d, i, j] of want) {
      const k = i + ',' + j;
      if (free > 0 && !near.has(k)) { free--; const T = { state: 1, i, j }; near.set(k, T); ask({ type: 'terrain', x: i * DT, z: j * DT, n: 16, step: 32 }).then((r) => { if (!running || near.get(k) !== T) return; T.obj = put(mesh(r.geo, M.ground), i * DT, j * DT); T.state = 2; }).catch(fail(near, k)); }
      if (high && d > (airRef.alt > 1500 ? -1 : 500)) continue; if (detSet.has(k)) { if (free > 0 && d < Q.det && !detail.has(k)) { free--; buildDetail(k, i, j).catch(fail(detail, k)); } }
      else if (free > 0 && d < Q.wild * DT * 0.8 && !wild.has(k)) { free--; const T = { state: 1, i, j }; wild.set(k, T); ask({ type: 'wild', i, j }).then((r) => { if (!running || wild.get(k) !== T) return; T.cast = []; T.treeData = r.trees; T.g = new THREE.Group(); T.obj = put(T.g, i * DT, j * DT); T.state = 2; lodTrees(T, focus()); }).catch(fail(wild, k)); }
    }
    for (let i = Math.floor((p.x - 5000) / RT); i <= Math.floor((p.x + 5000) / RT); i++) for (let j = Math.floor((p.z - 5000) / RT); j <= Math.floor((p.z + 5000) / RT); j++) { const k = i + ',' + j; if (regSet.has(k) && !region.has(k)) buildRegion(k, i, j).catch(fail(region, k)); }
    for (const [k, T] of near) if (T.state === 2 && Math.max(Math.abs(T.i - ti), Math.abs(T.j - tj)) > R + 1) { drop(T.obj); near.delete(k); }
    for (const [k, T] of wild) if (T.state === 2 && tileDist(T.i, T.j, DT, p) > Q.wild * DT + 400) { drop(T.obj); wild.delete(k); } else if (T.state === 2) lodTrees(T, p);
    for (const [k, T] of detail) if (T.state === 2) { if (tileDist(T.i, T.j, DT, p) > Q.det + 450) { dropEdges(T); dropSolids(T); yards?.drop(k); drop(T.obj); detail.delete(k); } else lodTrees(T, p); }
    for (const [k, T] of region) if (T.state === 2 && tileDist(T.i, T.j, RT, p) > 7000) { dropEdges(T); drop(T.obj); region.delete(k); }
    nearTrees(p);
    if (mid) { let r = -1; ring: for (let q = 0; q <= R; q++) { for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) if (near.get(ti + i + ',' + (tj + j))?.state !== 2) break ring; r = q; } const v = M.midGround.userData.uHole.value, e = 24; const up = airRef?.on && airRef.alt > 1100; for (const T of near.values()) if (T.obj) T.obj.g.visible = !up; if (r < 0 || up) v.set(0, 0, 0, 0); else v.set((ti - r) * DT + e - mid.x, (tj - r) * DT + e - mid.z, (ti + r + 1) * DT - e - mid.x, (tj + r + 1) * DT - e - mid.z); }
    const m0 = [Math.round(p.x / 1024) * 1024, Math.round(p.z / 1024) * 1024]; // средний рельеф: ±6 км
    if (!midAt || Math.max(Math.abs(midAt[0] - m0[0]), Math.abs(midAt[1] - m0[1])) >= 1024) { midAt = m0; const x = m0[0] - 6144, z = m0[1] - 6144; (H.fineAt(p.x, p.z) ? ask({ type: 'terrain', x, z, n: 192, step: 64, lower: 1.2 }) : ask({ type: 'terrain', x, z, n: 96, step: 128, lower: 2.5 })).then((r) => { if (!running) return; drop(mid); mid = put(mesh(r.geo, M.midGround), x, z); }).catch(() => { midAt = null; }); }
    const f0 = [Math.round(p.x / 8192) * 8192, Math.round(p.z / 8192) * 8192]; // дальний: ±66 км, горы на горизонте
    if (!farAt || f0[0] !== farAt[0] || f0[1] !== farAt[1]) { farAt = f0; const x = f0[0] - 65536, z = f0[1] - 65536; needHeights(p.x, p.z).then(() => ask({ type: 'terrain', x, z, n: 128, step: 1024, lower: 12 })).then((r) => { if (!running) return; drop(farT); farT = put(mesh(r.geo, M.farGround), x, z, farScene); }).catch(() => { farAt = null; }); }
    for (const a of D.areas) { const d = Math.hypot(Math.max(a.x0 - p.x, 0, p.x - a.x1), Math.max(a.z0 - p.z, 0, p.z - a.z1)); if (d < 9000 && a.tall && !skies.has(a.id)) { const T = {}; skies.set(a.id, T); ask({ type: 'sky', area: a }).then((r) => { if (!running || skies.get(a.id) !== T) return; const g = new THREE.Group(); add(g, mesh(r.geo.walls, M.walls), mesh(r.geo.domes, M.dome)); g.children.forEach((m) => { m.castShadow = true; }); T.obj = put(g, a.x0, a.z0); }).catch(() => skies.delete(a.id)); } else if (d > 14000 && skies.get(a.id)?.obj) { drop(skies.get(a.id).obj); skies.delete(a.id); } }
  }
  const ready = (p) => { const k = Math.floor(p.x / DT) + ',' + Math.floor(p.z / DT); return near.get(k)?.state === 2 && (!detSet.has(k) || detail.get(k)?.state === 2) && [...region.values()].every((t) => t.state === 2) && region.size + detail.size > 0; };

  // ---- поверхность: земля, мост или перрон ----
  let railRef = null, resortRef = null, airRef = null; const yards = createYards({ scene, O, mat: M.prop, addSolid, dropSolid, focus: () => focus(), hour: () => { const d = live.local(); return d.getUTCHours() + d.getUTCMinutes() / 60; }, clear: (x, z) => Math.hypot(player.x - x, player.z - z) > 3.6 && Math.hypot(car.x - x, car.z - z) > 4.6, max: { low: 8, mid: 18, high: 30 }[quality] || 14 });
  const elevNear = () => { const out = []; for (const m of [detail, region]) for (const T of m.values()) if (T.state === 2 && T.elev.length) out.push(T.elev); if (railRef) out.push(...railRef.elev); if (resortRef) out.push(...resortRef.elev); return out; };
  function surface(x, z, y) {
    const g = H.at(x, z); let best = g;
    for (const list of elevNear()) for (const [ax, az, ay, bx, bz, by, hw] of list) {
      if (Math.min(ax, bx) - hw > x || Math.max(ax, bx) + hw < x || Math.min(az, bz) - hw > z || Math.max(az, bz) + hw < z) continue;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = ((x - ax) * dx + (z - az) * dz) / L2; if (t < -0.02 || t > 1.02) continue;
      if (Math.abs((x - ax) * dz - (z - az) * dx) / Math.sqrt(L2) > hw) continue; const s = ay + (by - ay) * Math.max(0, Math.min(1, t)); if (s > best && s < y + 1.3) best = s;
    }
    return best;
  }
  // круг против стен домов: вытолкнуть наружу
  function collide(pos, r, y) {
    let hit = false; const seen = new Set();
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) for (const s of grid.get(cell(pos.x + dx, pos.z + dz)) || []) {
      if (seen.has(s)) continue; seen.add(s);
      if (pos.x < s.x0 - r || pos.x > s.x1 + r || pos.z < s.z0 - r || pos.z > s.z1 + r || y > s.y + s.h) continue;
      const ins = inRing(pos.x, pos.z, s.P) && !s.holes.some((h) => inRing(pos.x, pos.z, h)); let bd = 1e9, bx = 0, bz = 0;
      for (const R of [s.P, ...s.holes]) for (let i = 0; i < R.length; i++) { const a = R[i], b = R[(i + 1) % R.length], ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((pos.x - a[0]) * ex + (pos.z - a[1]) * ez) / (ex * ex + ez * ez || 1))), qx = a[0] + ex * t, qz = a[1] + ez * t, d = Math.hypot(pos.x - qx, pos.z - qz); if (d < bd) { bd = d; bx = qx; bz = qz; } }
      if (!ins && bd >= r) continue; const nx = (pos.x - bx) / (bd || 1), nz = (pos.z - bz) / (bd || 1);
      if (ins) { pos.x = bx - nx * r; pos.z = bz - nz * r; } else { pos.x = bx + nx * r; pos.z = bz + nz * r; } hit = true;
    }
    const T = detail.get(Math.floor(pos.x / DT) + ',' + Math.floor(pos.z / DT)); if (T?.treeData) { const lx = pos.x - T.i * DT, lz = pos.z - T.j * DT, a = T.treeData, q = r * 0.6 + 0.25; for (let i = 0; i < a.length; i += 4) { const dx = lx - a[i], dz = lz - a[i + 2]; if (dx > q || dx < -q || dz > q || dz < -q) continue; const d = Math.hypot(dx, dz); if (d < q && d > 1e-4) { pos.x += (dx / d) * (q - d); pos.z += (dz / d) * (q - d); hit = true; } } }
    return hit;
  }
  // маска озёр страны грубая: в подробном районе верим точному контуру воды, иначе целый квартал «под водой»
  const wetC = new Map(); let wetN = ''; function wetHere(x, z) {
    const T = detail.get(Math.floor(x / DT) + ',' + Math.floor(z / DT)); if (T?.state !== 2) return true; let n = region.size; for (const q of detail.values()) if (q.state === 2) n++; const st = n + ':' + Math.floor(x / DT) + ',' + Math.floor(z / DT); if (st !== wetN) { wetN = st; wetC.clear(); }
    const a = Math.floor(x / 32), b = Math.floor(z / 32), k = a + ',' + b; if (!wetC.has(k)) wetC.set(k, waterTris(a * 32 + 16, b * 32 + 16, 34, false)); return wetC.get(k).some((t) => inRing(x, z, t));
  }
  const water = (x, z) => { const f = H.fineAt(x, z); if (f) { if (resortRef?.onDam(x, z) || resortRef?.onPier(x, z)) return false; const y = H.at(x, z); return f.lakes.some((v) => y < v - 0.9 && y > v - 80) && H.zone(x, z, D.mask.lake) > 0; } return H.zone(x, z, D.mask.lake) > 0.6 && wetHere(x, z); }, inUz = (x, z) => border.some((r) => inRing(x, z, r));

  // ---- я: персонаж и машина (x, y, z — координаты мира) ----
  const me = await heroPerson(opts.body, opts.cfg || {}).catch(() => createCharacter(opts.body, opts.cfg || {})); me.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(me.group);
  const carColor = /^#[0-9a-f]{6}$/i.test(opts.cfg?.top || '') ? opts.cfg.top : '#2f6fb0', mine = savedCar(); let carG = makeAuto(mine.id, mine.color || carColor, { hi: true }); scene.add(carG);
  let livery = '';
  let garage = null; // своя машина, пока герой в болиде
  function setBolid(team) { if (team) garage ??= { id: carG.userData.auto, c: carG.userData.paint }; else if (!garage) return false; scene.remove(carG); carG = team ? makeBolid(team) : makeAuto(garage.id, garage.c, { hi: true, livery }); if (!team) garage = null; scene.add(carG); return true; }
  function setCar(id, color) { if (!isOwnCar(id) || garage) return false; const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : carG.userData.paint; scene.remove(carG); carG = makeAuto(id, c, { hi: true, livery }); scene.add(carG); saveCar(id, c); return true; }
  const player = { x: 0, y: 0, z: 0, yaw: 0, vy: 0, inCar: true, ground: true, anim: 'idle' }, car = { x: 0, y: 0, z: 0, yaw: 0, v: 0, steer: 0, vy: 0, bumps: 0, pitch: 0, roll: 0 };
  const focus = () => (player.inCar ? car : player), keys = new Set(), joy = { x: 0, y: 0, run: false }, camState = { yaw: 0, pitch: 0.24, dist: 9, target: new THREE.Vector3(), free: 0, mode: 0 };
  let simT = 0, edge = null, loading = true, night = false;

  // ---- ближайшая улица ----
  const allEdges = function* () { for (const T of detail.values()) if (T.state === 2) yield* T.edges; for (const T of region.values()) if (T.state === 2) yield* T.edges; };
  function nearestEdge(x, z, max = 60, maxCls = 5) {
    let best = null, bd = max;
    for (const e of allEdges()) { if (e.cls > maxCls || x < e.x0 - bd || x > e.x1 + bd || z < e.z0 - bd || z > e.z1 + bd) continue; for (let i = 1; i < e.P.length; i++) { const a = e.P[i - 1], b = e.P[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (d < bd) { bd = d; best = { e, s: e.S[i - 1] + t * (e.S[i] - e.S[i - 1]), d }; } } }
    return best;
  }
  function pointOn(e, s, out) { let i = 1; while (i < e.S.length - 1 && e.S[i] < s) i++; const a = e.P[i - 1], b = e.P[i], l = e.S[i] - e.S[i - 1] || 1, t = Math.max(0, Math.min(1, (s - e.S[i - 1]) / l)); out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.dx = (b[0] - a[0]) / l; out.dz = (b[1] - a[1]) / l; out.e = e.E ? e.E[i - 1] + (e.E[i] - e.E[i - 1]) * t : 0; return out; }
  const laneOff = (e, dir, k) => { const w = (e.hw * 2) / e.ln; if (e.one) return e.hw - w * (k + 0.5); const n = Math.max(1, Math.floor(e.ln / 2)); return e.ln === 1 ? e.hw * 0.5 : e.hw - w * (Math.min(k, n - 1) + 0.5); };
  const laneN = (e) => (e.one ? e.ln : Math.max(1, Math.floor(e.ln / 2)));

  // ---- другие машины на улицах ----
  const traffic = [], LOOK = TRAFFIC, tp = {}, lenOf = (t) => Math.max(4.8, t.g.userData.spec.L + 0.3);
  function dropCar(k) { scene.remove(traffic[k].g); traffic.splice(k, 1); }
  function spawnCar(p) {
    const list = [...allEdges()].filter((e) => e.cls <= 4 && e.L > 25 && e.x1 > p.x - 420 && e.x0 < p.x + 420 && e.z1 > p.z - 420 && e.z0 < p.z + 420); if (!list.length) return;
    const e = list[Math.floor(Math.random() * list.length)], s = Math.random() * e.L; pointOn(e, s, tp); const d = Math.hypot(tp.x - p.x, tp.z - p.z); if (d < 70 || d > 420) return; if (e.cls === 4 && Math.random() < 0.7) return;
    const dir = e.one || Math.random() < 0.5 ? 1 : -1, k = Math.floor(Math.random() * laneN(e)); if (e.stops.some((q) => q.dir === dir && (q.s - s) * dir > -2 && (q.s - s) * dir < 25)) return; if (traffic.some((t) => t.e === e && t.dir === dir && t.k === k && Math.abs(t.s - s) < 10 + lenOf(t))) return;
    const g = makeAuto(LOOK[Math.floor(Math.random() * LOOK.length)]); scene.add(g); const o = laneOff(e, dir, k); traffic.push({ g, e, s, dir, k, v: 8, max: 0.75 + Math.random() * 0.3, x: tp.x - tp.dz * dir * o, z: tp.z + tp.dx * dir * o, yaw: Math.atan2(tp.dx * dir, tp.dz * dir) });
  }
  // заранее выбрать, куда ехать на следующем перекрёстке, и занять свою полосу: направо — правую, налево — левую
  function after(e, dir) {
    const n = dir > 0 ? e.b : e.a, all = [...(nodes.get(n) || [])].filter((x) => x !== e && x.cls <= 4 && (x.a === n || !x.one)), same = all.filter((x) => x.cls <= e.cls), list = same.length && Math.random() < 0.8 ? same : all, nx = list[Math.floor(Math.random() * list.length)]; if (!nx) return null;
    const nd = nx.a === n ? 1 : -1, P = nd > 0 ? nx.P : [...nx.P].reverse(), E = dir > 0 ? e.P : [...e.P].reverse(), q = E.length, a = angDiff(Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]), Math.atan2(E[q - 1][0] - E[q - 2][0], E[q - 1][1] - E[q - 2][1])); return { e: nx, dir: nd, turn: Math.abs(a) > 0.6 ? Math.sign(a) : 0 };
  }
  function chooseNext(t) { // план на 60 м вперёд: на коротких отрезках видно и следующую стоп-линию
    if (t.for !== t.e) { t.for = t.e; if (t.plan?.[0]?.e === t.e && t.plan[0].dir === t.dir) t.plan.shift(); else t.plan = []; t.first = null; }
    let l = 0, e = t.e, d = t.dir; for (const q of t.plan) { l += q.e.L; e = q.e; d = q.dir; } while (t.plan.length < 6 && l < 60) { const q = after(e, d); if (!q) break; t.plan.push(q); l += q.e.L; e = q.e; d = q.dir; }
    const f = t.plan[0] || null; if (f !== t.first) { t.first = f; t.nx = f?.e || null; t.turn = f?.turn || 0; if (t.turn) t.k = t.turn < 0 ? 0 : laneN(t.e) - 1; }
  }
  function tickTraffic(dt, p) {
    const now = clock(), all = transit.buses.length ? [...traffic, ...transit.buses] : traffic;
    if (!crew.race && !story.racing && !fx.on && traffic.length < Q.traffic * (live.life()?.cars ?? 1) && Math.random() < 0.25) spawnCar(p);
    for (let q = traffic.length - 1; q >= 0; q--) {
      const t = traffic[q], e = t.e; if (!t.plan || t.for !== e) chooseNext(t); const left = t.dir > 0 ? e.L - t.s : t.s; let v0 = Math.min(28, (e.sp / 3.6) * t.max);
      let held = false; const ahead = []; { let q = e, qd = t.dir, base = t.dir > 0 ? -t.s : t.s - e.L; for (let k = 0; base < 60; k++) { for (const st of q.stops) if (st.dir === qd) ahead.push([st, base + (qd > 0 ? st.s : q.L - st.s)]); base += q.L; const g = t.plan[k]; if (!g) break; q = g.e; qd = g.dir; } }
      for (const [st, d] of ahead) { if (d < -1 || d > 60) continue; held = true; const c = signal(st.id, st.ph, now).c; if (c === 'r' || c === 'ry' || (c === 'y' && d > (t.v * t.v) / 11)) v0 = Math.min(v0, Math.sqrt(5.5 * Math.max(0, d - 3.4))); }
      if (left < 22 && t.turn) v0 = Math.min(v0, 5 + left * 0.35); else if (!held && left < 22 && (e.cls >= 3 || (nodes.get(t.dir > 0 ? e.b : e.a)?.size || 0) > 2)) v0 = Math.min(v0, 6 + left * 0.35);
      const fx = Math.sin(t.yaw), fz = Math.cos(t.yaw); let gap = 99; // кто впереди: другая машина или игрок
      const seeAhead = (x, z, len) => { const dx = x - t.x, dz = z - t.z, f = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (f > 0 && f < 30 && s < 1.9) gap = Math.min(gap, f - len); };
      for (const o of all) if (o !== t) { const c = Math.cos(o.yaw - t.yaw); if (c < 0.5 && (t.stuck > 3 || c < -0.6 || Math.hypot(o.x - t.x, o.z - t.z) > 11)) continue; seeAhead(o.x, o.z, (lenOf(o) + lenOf(t)) / 2); } // встречные не мешают, поперечного ждём недолго
      seeAhead(car.x, car.z, 2.4 + lenOf(t) / 2); if (!player.inCar) seeAhead(player.x, player.z, 3.2);
      if (gap < 9 && t.v < 3 && laneN(e) > 1 && !((t.moved || 0) > simT)) { // впереди стоят не у светофора — объехать по соседней полосе, если она свободна
        t.moved = simT + 1.5 + Math.random(); if (!ahead.some(([st, d]) => d > 0 && d < 45 && signal(st.id, st.ph, now).c !== 'g')) for (const k of [t.k + 1, t.k - 1]) { if (k < 0 || k >= laneN(e)) continue; pointOn(e, t.s, tp); const o = laneOff(e, t.dir, k), lx = tp.x - tp.dz * t.dir * o, lz = tp.z + tp.dx * t.dir * o, free = (x, z) => { const dx = x - lx, dz = z - lz, f = dx * fx + dz * fz; return Math.abs(dx * fz - dz * fx) > 1.8 || f > 16 || f < -9; }; if (free(car.x, car.z) && all.every((o2) => o2 === t || free(o2.x, o2.z))) { t.k = k; t.go = simT + 3; break; } }
      }
      if (t.go > simT) gap = Math.max(gap, 4.5);
      if (gap < 18) v0 = Math.min(v0, Math.max(0, (gap - 1.5) * 0.8)); t.stuck = t.v < 0.4 ? (t.stuck || 0) + dt : 0;
      t.v += Math.max(-9 * dt, Math.min(2.6 * dt, v0 - t.v)); t.s += t.v * dt * t.dir;
      if (t.s < 0 || t.s > e.L) { // перекрёсток: выбрать, куда дальше
        const n = t.dir > 0 ? e.b : e.a, over = t.dir > 0 ? t.s - e.L : -t.s, opts2 = [...(nodes.get(n) || [])].filter((x) => x !== e && x.cls <= 4 && (x.a === n || !x.one)); if (!opts2.length) { if (!e.one && e.cls >= 3) { t.dir *= -1; t.s = Math.max(0, Math.min(e.L, t.s)); } else dropCar(q); continue; }
        const same = opts2.filter((x) => x.cls <= e.cls), list = same.length && Math.random() < 0.8 ? same : opts2, nx = opts2.includes(t.nx) ? t.nx : list[Math.floor(Math.random() * list.length)]; t.e = nx; t.dir = nx === t.first?.e ? t.first.dir : nx.a === n ? 1 : -1; t.s = t.dir > 0 ? Math.min(over, nx.L) : Math.max(0, nx.L - over); t.k = Math.min(t.k, laneN(nx) - 1);
      }
      pointOn(t.e, t.s, tp); const o = laneOff(t.e, t.dir, t.k), gx = tp.x - tp.dz * t.dir * o, gz = tp.z + tp.dx * t.dir * o, f = 1 - Math.exp(-dt * 5), ox = t.x, oz = t.z; t.x += t.v * dt * Math.sin(t.yaw); t.z += t.v * dt * Math.cos(t.yaw); t.x += (gx - t.x) * f; t.z += (gz - t.z) * f;
      t.yaw += angDiff(Math.atan2(tp.dx * t.dir, tp.dz * t.dir), t.yaw) * (1 - Math.exp(-dt * 4)); const d = Math.hypot(t.x - p.x, t.z - p.z); if (d > 520 || (t.stuck > 70 && d > 60)) { dropCar(q); continue; }
      { const dy = angDiff(t.yaw, t.yaw0 ?? t.yaw) / Math.max(dt, 1e-3); autoLean(t.g, clampV((t.v - (t.v0 ?? t.v)) / Math.max(dt, 1e-3), 9), clampV(dy * t.v, 9), dt); t.v0 = t.v; t.yaw0 = t.yaw; const sg = t.turn && left < 34 ? -Math.sign(t.turn) : Math.abs(dy) > 0.25 && t.v > 1 ? -Math.sign(dy) : t.moved > simT ? 2 : 0; if (sg) { t.sg = sg; t.sgT = simT + 0.7; } else if (simT > (t.sgT || 0)) t.sg = 0; autoSignal(t.g, t.sg || 0, simT + t.max * 3); }
      t.g.position.set(t.x - O.x, H.at(t.x, t.z) + tp.e + 0.1, t.z - O.z); t.g.rotation.y = t.yaw; const ud = t.g.userData; ud.brake.visible = t.v < 0.3 || v0 < t.v - 0.6; const tr = angDiff(Math.atan2(tp.dx * t.dir, tp.dz * t.dir), t.yaw); for (const w of ud.wheels) w.rotation.x += Math.hypot(t.x - ox, t.z - oz) / ud.wheelR; for (const w of ud.front) w.rotation.y = Math.max(-0.5, Math.min(0.5, tr));
    }
  }

  // ---- интерфейс поверх ----
  const hud = document.createElement('div'); hud.className = 'uzhud bighud';
  hud.innerHTML = `<div class="uzplace"><b></b><small></small><span class="bignow" data-noi18n></span></div><div class="uzspeed"></div><div class="biglim" hidden></div><div class="bigcam" hidden data-noi18n>📷 <b></b></div><div class="bigflash"></div><canvas class="uzmini" width="180" height="180" aria-label="${tl('Мини-карта')}"></canvas><div class="uzmsg" role="status"></div>
    <div class="bigbtns"><button type="button" data-b="car" aria-label="Сесть или выйти">🚗</button><button type="button" data-b="view" aria-label="Вид">🎥</button><button type="button" data-b="map" aria-label="Карта">🗺</button><button type="button" class="bigphbtn" data-b="phone" data-noi18n aria-label="Телефон">📱<em hidden></em></button></div>
    <div class="bignav" hidden><svg viewBox="0 0 24 28" width="46" height="54" aria-hidden="true"><path d="M12 24V4m-6 6l6-6 6 6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><div data-noi18n><b></b><small></small><span class="biglanes"></span><span class="bigeta"></span><span class="bigjob"></span></div><button type="button" data-b="voice" aria-label="Голос навигатора">🔊</button><button type="button" data-b="navoff" aria-label="Закончить маршрут">✕</button></div><div class="bigsig" hidden data-noi18n><i></i><i></i><i></i><b></b></div>
    <div class="bigstory" data-noi18n hidden><span></span><button type="button" data-b="train" hidden></button></div><div class="bigphone" role="dialog" aria-label="Телефон" data-noi18n hidden></div><div class="bigtalk" role="dialog" aria-live="polite" data-noi18n hidden></div><div class="bigrace" data-noi18n hidden><b></b><button type="button" data-b="fxoff" aria-label="Закончить">✕</button></div><button type="button" class="bigdoor" data-b="door" data-noi18n hidden></button><div class="bigdoorcard" role="dialog" aria-label="Место" data-noi18n hidden></div><button type="button" class="bigsit" data-b="sit" data-noi18n hidden></button><button type="button" class="bigdoor bigbus" data-b="bus" data-noi18n hidden></button><div class="bigdoorcard bigtrcard" role="dialog" aria-label="Транспорт" data-noi18n hidden></div><button type="button" class="bigdoor bigrlbtn" data-b="rail" data-noi18n hidden></button><div class="bigdoorcard bigtrcard bigrlcard" role="dialog" aria-label="Вокзал" data-noi18n hidden></div><button type="button" class="bigdoor bigrsbtn" data-b="resort" data-noi18n hidden></button><div class="bigdoorcard bigtrcard bigrscard" role="dialog" aria-label="Горный курорт" data-noi18n hidden></div><button type="button" class="bigdoor bigairbtn" data-b="air" data-noi18n hidden></button><div class="bigdoorcard bigtrcard bigrlcard bigaircard" role="dialog" aria-label="Аэропорт" data-noi18n hidden></div><div class="bigair" data-noi18n hidden></div><button type="button" class="bigdoor bighomebtn" data-b="home" data-noi18n hidden></button><div class="bigdoorcard bigtrcard bighomecard" role="dialog" aria-label="Мой дом" data-noi18n hidden></div><div class="bigtrip" data-noi18n hidden><span></span><button type="button" data-b="tripoff" aria-label="Закончить маршрут">✕</button></div><div class="bighp" data-noi18n hidden><div role="meter" aria-label="${tl('Ваше здоровье')}" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="foe" aria-hidden="true"><i></i></div></div><button type="button" class="bigpart" data-b="part" data-noi18n hidden>🤝 ${tl('Разнять')} · Enter</button><div class="bigfists"><button type="button" data-b="punch" aria-label="Удар">👊</button><button type="button" data-b="kick" aria-label="Удар ногой">🦵</button><button type="button" data-b="guard" aria-label="Блок">🛡</button></div><div class="bigfade"></div><div class="bigload" role="status">Загружаю улицы…</div>
    <div class="uzmap bigmap" hidden><canvas></canvas><div class="uzmapbar"><b>🗺 Карта</b><input type="search" placeholder="Куда едем? Город, улица, место" aria-label="Поиск на карте" autocomplete="off"><button type="button" class="secondary" data-b="close">Закрыть</button><div class="bigfind" hidden></div></div><div class="bigpick" hidden><div data-noi18n><b></b><small></small></div><button type="button" data-b="route">🧭 Маршрут</button><button type="button" class="secondary" data-b="transit">🚇 На транспорте</button><button type="button" class="secondary" data-b="jump">🚀 Перенестись</button><button type="button" class="secondary" data-b="race">🏁 Гонка сюда</button><button type="button" class="secondary" data-b="unpick" aria-label="Убрать точку">✕</button></div></div>`;
  container.appendChild(hud); const $ = (s) => hud.querySelector(s); let msgT = 0;
  const say = (t) => { const el = $('.uzmsg'); el.textContent = t; el.classList.add('on'); clearTimeout(msgT); msgT = setTimeout(() => el.classList.remove('on'), 4500); };
  hud.addEventListener('click', (e) => { const sy = e.target.closest('[data-say]'); if (sy) { story.answer(sy.dataset.say); renderer.domElement.focus({ preventScroll: true }); return; } const b = e.target.closest('[data-b]')?.dataset.b; if (b === 'phone') phone.toggle(); else if (b === 'punch' || b === 'kick') hit(b); else if (b === 'part') fight.part(); else if (b === 'door') doors.enter(); else if (b === 'bus') { transit.enter(); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'rail') { rail.enter(); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'resort') { resort.enter(); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'air') { air.enter(); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'home') { home.enter(); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'tripoff') transit.endTrip(); else if (b === 'transit' && pick) { const q = pick; unpick(); toggleMap(false); transit.planTo(q.x, q.z, q.title); } else if (b === 'fxoff') { if (crew.race) opts.onQuitRace?.(); else fx.leave(); } else if (b === 'heroes') { setVoices(!heroes.on); renderer.domElement.focus({ preventScroll: true }); } else if (b === 'car') toggleCar(); else if (b === 'view') toggleView(); else if (b === 'map') toggleMap(); else if (b === 'close') toggleMap(false); else if (b === 'route' && pick) { const q = pick; unpick(); toggleMap(false); crew.unfollow(); setRoute(q.x, q.z, q.title); } else if (b === 'jump' && pick) { const q = pick; unpick(); toggleMap(false); teleport(q.x, q.z, 30000); } else if (b === 'race' && pick) { const q = pick; unpick(); toggleMap(false); opts.onRace?.(q); } else if (b === 'sit') { if (crew.ride) crew.out(); else crew.sit(); } else if (b === 'train') story.train(); else if (b === 'unpick') { unpick(); drawMap(); } else if (b === 'navoff') { crew.unfollow(); stopNav(); } else if (b === 'voice') { voice = !voice; e.target.closest('button').classList.toggle('on', voice); if (voice) speak(tl('Голос включён')); } });
  { const g = $('[data-b="guard"]'); g.addEventListener('pointerdown', (e) => { e.preventDefault(); fight.block(true); }); for (const n of ['pointerup', 'pointerleave', 'pointercancel']) g.addEventListener(n, () => fight.block(false)); }
  const mini = $('.uzmini'), mg = mini.getContext('2d'), RC = ['#f2a33c', '#f6c453', '#fbe08a', '#ffffff', '#ffffff', '#e5e7eb'];
  function strokeEdges(g, kx, x0, z0, W, Hh, list) { for (let c = 5; c >= 0; c--) { g.strokeStyle = RC[c]; g.lineWidth = Math.max(1, [5, 4.4, 3.8, 3, 2, 1][c] * Math.min(1.6, kx * 3.4)); g.beginPath(); for (const e of list) { if (e.cls !== c || (e.x1 - x0) * kx < 0 || (e.x0 - x0) * kx > W || (e.z1 - z0) * kx < 0 || (e.z0 - z0) * kx > Hh) continue; e.P.forEach(([x, z], i) => { const u = (x - x0) * kx, v = (z - z0) * kx; if (i) g.lineTo(u, v); else g.moveTo(u, v); }); } g.stroke(); } }
  const arrow = (g, x, y, yaw, k) => { g.save(); g.translate(x, y); g.rotate(-yaw + Math.PI); g.scale(k, k); g.fillStyle = '#ef4444'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore(); };
  function drawMini() { const p = focus(), S = 180, k = p === car && Math.abs(car.v) > 20 ? 0.13 : 0.24, x0 = p.x - S / 2 / k, z0 = p.z - S / 2 / k; mg.fillStyle = '#9fb08a'; mg.fillRect(0, 0, S, S); strokeEdges(mg, k, x0, z0, S, S, [...allEdges()]); drawRoute(mg, (x) => (x - x0) * k, (z) => (z - z0) * k, 5); if (!player.inCar) { mg.fillStyle = '#2563eb'; mg.fillRect((car.x - x0) * k - 4, (car.z - z0) * k - 4, 8, 8); } drawPeers(mg, (x) => (x - x0) * k, (z) => (z - z0) * k, S, S); mg.fillStyle = '#f59e0b'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; home.map(mg, (x) => Math.max(9, Math.min(S - 9, (x - x0) * k)), (z) => Math.max(9, Math.min(S - 9, (z - z0) * k))); mg.fillStyle = '#f59e0b'; for (const [x, z] of story.points()) { mg.beginPath(); mg.arc(Math.max(7, Math.min(S - 7, (x - x0) * k)), Math.max(7, Math.min(S - 7, (z - z0) * k)), 5, 0, 7); mg.fill(); mg.stroke(); } arrow(mg, S / 2, S / 2, p.yaw, 1); }
  function drawPeers(g, X, Y, W, Hh, names) { for (const s of crew.peers.values()) { let x = X(s.x), y = Y(s.z); const outside = x < 0 || y < 0 || x > W || y > Hh; if (outside && names) continue; x = Math.max(7, Math.min(W - 7, x)); y = Math.max(7, Math.min(Hh - 7, y)); g.fillStyle = s.id === crew.following ? '#22c55e' : '#a855f7'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, outside ? 4 : 5.5, 0, 7); g.fill(); g.stroke(); if (names) { g.font = '700 12px system-ui'; g.lineWidth = 3; g.strokeText('@' + s.handle, x + 9, y); g.fillStyle = '#581c87'; g.fillText('@' + s.handle, x + 9, y); } } }

  // ---- большая карта: двигать, приближать, нажать — переехать ----
  const wrap = $('.bigmap'), mc = wrap.querySelector('canvas'), mv = { x: 0, z: 0, k: 0 }; let mapLines = null;
  // улицы на карте: фоновый поток отдаёт их с запасом вокруг видимой части
  let SL = null, slAsk = '', slN = 0;
  function drawStreets(g, X, Y, W, Hh) {
    const x0 = mv.x - W / 2 / mv.k, x1 = mv.x + W / 2 / mv.k, z0 = mv.z - Hh / 2 / mv.k, z1 = mv.z + Hh / 2 / mv.k, cls = mv.k > 0.12 ? 5 : mv.k > 0.045 ? 4 : 3;
    if (!SL || SL.cls !== cls || x0 < SL.x0 || x1 > SL.x1 || z0 < SL.z0 || z1 > SL.z1) { const w = (x1 - x0) * 0.6, h = (z1 - z0) * 0.6, m = { type: 'lines', x0: x0 - w, x1: x1 + w, z0: z0 - h, z1: z1 + h, cls }, k = [cls, Math.round(x0 * mv.k / 60), Math.round(z0 * mv.k / 60), mv.k.toFixed(4)].join(); if (k !== slAsk) { slAsk = k; const my = ++slN; ask({ ...m }).then((r) => { if (!running || my !== slN) return; SL = { ...m, ...r }; slAsk = ''; if (!wrap.hidden) drawMap(); }).catch(() => { slAsk = ''; }); } }
    if (!SL) return; for (let c = 5; c >= 0; c--) { const a = SL.lines[c]; if (!a.length || c > cls) continue; const w = Math.max(1, [7, 6.4, 5.4, 4.2, 3, 1.6][c] * Math.min(2.6, mv.k * 14)); for (const [col, lw] of c < 5 ? [['#b9ae90', w + 1.6], [RC[c], w]] : [[RC[c], w]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); let on = false; for (let i = 0; i < a.length; i += 2) { if (a[i] !== a[i]) { on = false; continue; } const x = X(a[i] + SL.x0), y = Y(a[i + 1] + SL.z0); if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; } g.stroke(); } }
  }
  function streetNames(g, X, Y, W, Hh) { // подпись вдоль улицы, если помещается
    if (!SL) return; const box = []; g.font = '500 11px system-ui'; g.textAlign = 'center'; for (const [x, z, a, L, , n] of SL.names) { const u = X(x), v = Y(z); if (u < 0 || v < 0 || u > W || v > Hh) continue; const t = nm(n), w = g.measureText(t).width; if (L * mv.k < w * 0.22 || box.some((b) => Math.abs(b[0] - u) < (b[2] + w) / 2 * Math.max(0.35, Math.abs(Math.cos(a))) + 8 && Math.abs(b[1] - v) < 16 + w * 0.5 * Math.abs(Math.sin(a)))) continue; box.push([u, v, w]); g.save(); g.translate(u, v); g.rotate(Math.abs(a) > Math.PI / 2 ? a + Math.PI : a); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, 0, 0); g.fillStyle = '#374151'; g.fillText(t, 0, 0); g.restore(); } g.textAlign = 'left';
  }
  function drawMap() {
    mapLines ??= { roads: D.roads.map(([c, d]) => [c, undelta(d, 0, 0, 0.05)]), lakes: D.lakes.map((d) => undelta(d, 0, 0, 0.05)), rivers: D.rivers.map((d) => undelta(d, 0, 0, 0.05)) };
    const R = Math.min(devicePixelRatio, 2), W = wrap.clientWidth, Hh = wrap.clientHeight; if (!W) return; if (mc.width !== Math.round(W * R) || mc.height !== Math.round(Hh * R)) { mc.width = Math.round(W * R); mc.height = Math.round(Hh * R); mc.style.width = W + 'px'; mc.style.height = Hh + 'px'; }
    const g = mc.getContext('2d'), X = (x) => (x - mv.x) * mv.k + W / 2, Y = (z) => (z - mv.z) * mv.k + Hh / 2; g.setTransform(R, 0, 0, R, 0, 0); g.fillStyle = '#5c6670'; g.fillRect(0, 0, W, Hh); g.lineJoin = g.lineCap = 'round';
    const path = (P, close) => { P.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); if (close) g.closePath(); };
    g.fillStyle = '#d9d3bb'; g.strokeStyle = '#8b5e3c'; g.lineWidth = 2; g.beginPath(); border.forEach((r) => path(r, true)); g.fill(); g.stroke();
    g.fillStyle = '#7fb2cf'; g.beginPath(); mapLines.lakes.forEach((r) => path(r, true)); g.fill(); g.strokeStyle = '#7fb2cf'; g.lineWidth = Math.max(1.4, Math.min(5, mv.k * 60)); g.beginPath(); mapLines.rivers.forEach((r) => path(r)); g.stroke();
    if (mv.k > 0.004) { g.fillStyle = '#c9d8b0'; for (const a of D.areas) g.fillRect(X(a.x0), Y(a.z0), (a.x1 - a.x0) * mv.k, (a.z1 - a.z0) * mv.k); }
    for (const c of [1, 0]) { g.strokeStyle = c ? '#e9b949' : '#df7f2d'; g.lineWidth = Math.max(c ? 0.9 : 1.6, Math.min(7, mv.k * 22)); g.beginPath(); for (const [k, P] of mapLines.roads) if (k === c) path(P); g.stroke(); }
    if (mv.k > 0.02) drawStreets(g, X, Y, W, Hh);
    if (mv.k < 0.02) { g.strokeStyle = '#15803d'; g.lineWidth = 2; for (const a of D.areas) g.strokeRect(X(a.x0) - 3, Y(a.z0) - 3, Math.max(8, (a.x1 - a.x0) * mv.k + 6), Math.max(8, (a.z1 - a.z0) * mv.k + 6)); }
    drawRoute(g, X, Y, 6); if (nav) flag(g, X(nav.to[0]), Y(nav.to[1])); if (pick) flag(g, X(pick.x), Y(pick.z));
    const used = []; g.textBaseline = 'middle'; if (mv.k > 0.05) streetNames(g, X, Y, W, Hh); for (const p of PL) { if (p.k > (mv.k > 0.012 ? 2 : mv.k > 0.0022 ? 1 : 0)) break; const x = X(p.x), y = Y(p.z); if (x < -50 || y < -10 || x > W + 50 || y > Hh + 10) continue; const f = [13, 11.5, 10.5][p.k], w = nm(p.n).length * f * 0.58 + 10; if (used.some((u) => x < u[0] + u[2] && u[0] < x + w && Math.abs(y - u[1]) < f + 2)) continue; used.push([x, y, w]); g.fillStyle = p.k ? '#fff' : '#facc15'; g.strokeStyle = '#1f2937'; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, p.k ? 2.6 : 4.2, 0, 7); g.fill(); g.stroke(); g.font = `600 ${f}px system-ui`; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(nm(p.n), x + 7, y); g.fillStyle = '#1f2937'; g.fillText(nm(p.n), x + 7, y); }
    resort.map(g, X, Y, mv.k, W, Hh); air.map(g, X, Y, mv.k, W, Hh); rail.map(g, X, Y, mv.k, W, Hh); transit.map(g, X, Y, mv.k, W, Hh); home.map(g, X, Y, true); drawPeers(g, X, Y, W, Hh, true); const p = focus(); arrow(g, X(p.x), Y(p.z), p.yaw, 1.3); g.font = '11px system-ui'; const cr = tl('© участники OpenStreetMap, ODbL'), cw = g.measureText(cr).width; g.fillStyle = 'rgba(17,24,39,.75)'; g.fillRect(6, Hh - 24, cw + 12, 18); g.fillStyle = '#f8fafc'; g.fillText(cr, 12, Hh - 15);
  }
  function toggleMap(on = wrap.hidden) { wrap.hidden = !on; container.parentElement?.classList.toggle('bigmapon', on); if (!on) unpick(); if (on) { const p = focus(); if (!mv.k) mv.k = 0.035; mv.x = p.x; mv.z = p.z; drawMap(); } else renderer.domElement.focus({ preventScroll: true }); }
  const zoomAt = (f, x, y) => { const r = mc.getBoundingClientRect(), dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, k = Math.max(0.00035, Math.min(0.6, mv.k * f)); mv.x += dx / mv.k - dx / k; mv.z += dy / mv.k - dy / k; mv.k = k; drawMap(); };
  mc.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY > 0 ? 0.8 : 1.25, e.clientX, e.clientY); }, { passive: false });
  const pts = new Map(); let moved = 0;
  mc.addEventListener('pointerdown', (e) => { if (!pts.size) moved = 0; pts.set(e.pointerId, [e.clientX, e.clientY]); try { mc.setPointerCapture(e.pointerId); } catch {} });
  mc.addEventListener('pointermove', (e) => { const a = pts.get(e.pointerId); if (!a) return; const b = [...pts.entries()].find(([k]) => k !== e.pointerId)?.[1], n = [e.clientX, e.clientY]; if (b) { moved = 99; zoomAt(Math.hypot(n[0] - b[0], n[1] - b[1]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1), (n[0] + b[0]) / 2, (n[1] + b[1]) / 2); } else { moved += Math.abs(n[0] - a[0]) + Math.abs(n[1] - a[1]); mv.x -= (n[0] - a[0]) / mv.k; mv.z -= (n[1] - a[1]) / mv.k; drawMap(); } pts.set(e.pointerId, n); });
  mc.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
  mc.addEventListener('pointerup', (e) => { const had = pts.delete(e.pointerId); if (!had || moved > 8 || pts.size) return; const r = mc.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / mv.k + mv.x, z = (e.clientY - r.top - r.height / 2) / mv.k + mv.z; if (!inUz(x, z)) return say(tl('Это за границей Узбекистана')); $('.bigfind').hidden = true; const c = PL.find((q) => Math.hypot(q.x - x, q.z - z) * mv.k < 14 && q.k <= (mv.k > 0.012 ? 2 : mv.k > 0.0022 ? 1 : 0)), st = !c && mv.k > 0.05 ? (nearestEdge(x, z, 25)?.e.name || SL?.names.map((q) => [Math.hypot(q[0] - x, q[1] - z), q[5]]).filter((q) => q[0] * mv.k < 30).sort((a, b) => a[0] - b[0])[0]?.[1]) : null; setPick(c ? c.x : x, c ? c.z : z, c ? nm(c.n) : nm(st) || tl('Точка на карте')); });

  // ---- навигатор: путь считает фоновый поток, здесь — подсказки, линия на дороге, перерасчёт ----
  let nav = null, navT = 0, navAsk = 0, voice = false; const sayRoad = (n) => nm(n) || '';
  const ICON = { left: 'M14 24V13a4 4 0 0 0-4-4H4m5-5L4 9l5 5', right: 'M10 24V13a4 4 0 0 1 4-4h6m-5-5l5 5-5 5', 'slight-left': 'M14 24v-9L6 6m0 7V6h7', 'slight-right': 'M10 24v-9l8-9m0 7V6h-7', uturn: 'M18 24V11a5.500 5.500 0 0 0-11 0v8m-4-4l4 5 4-5', arrive: 'M12 24s-7-7-7-13a7 7 0 0 1 14 0c0 6-7 13-7 13zm0-10a3 3 0 1 0 0-6 3 3 0 0 0 0 6', straight: 'M12 24V4m-6 6l6-6 6 6' };
  const WORD = { left: 'Поверните налево', right: 'Поверните направо', 'slight-left': 'Держитесь левее', 'slight-right': 'Держитесь правее', uturn: 'Развернитесь', arrive: 'Вы приедете', straight: 'Прямо' };
  const dist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} ${tl('км')}` : `${Math.max(10, Math.round(m / 10) * 10)} ${tl('м')}`), dur = (t) => { const m = Math.max(1, Math.round(t / 60)); return m >= 60 ? `${Math.floor(m / 60)} ${tl('ч')} ${m % 60} ${tl('мин')}` : `${m} ${tl('мин')}`; };
  async function setRoute(x, z, title, again) {
    const p = focus(), my = ++navAsk; if (!again) { $('.bignav').hidden = false; navOn(true); $('.bignav').classList.add('wait'); $('.bignav b').textContent = tl('Считаю путь…'); $('.bignav small').textContent = title || ''; }
    let r = null; try { r = (await ask({ type: 'route', x: p.x, z: p.z, yaw: p.yaw, tx: x, tz: z })).route; } catch (e) { console.warn('навигатор:', e.message); } if (!running || my !== navAsk) return null;
    $('.bignav').classList.remove('wait'); if (!r) { if (!again) { stopNav(); say(tl('Дорога туда не нашлась')); } return null; }
    nav = { ...r, title: title || '', x, z, i: 0, s: 0, off: 0, said: -1, bad: 0 }; lineAt = null; navTick(0); if (!wrap.hidden) drawMap(); return r;
  }
  function navOn(on) { hud.classList.toggle('navon', on); container.parentElement?.classList.toggle('bignavon', on); }
  function stopNav() { nav = null; navAsk++; navOn(false); $('.bignav').hidden = true; dropLine(); if (!wrap.hidden) drawMap(); }
  function speak(t) { if (!voice || !globalThis.speechSynthesis || heroes.busy) return; /* героя не перебиваем */ const l = lang(), v = speechSynthesis.getVoices().find((q) => q.localService && q.lang.toLowerCase().startsWith(l)); if (!v) return; /* только голос самого устройства — в сеть ничего не уходит */ const u = new SpeechSynthesisUtterance(t); u.voice = v; u.lang = v.lang; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  function navTick(dt) {
    if (!nav || loading) return; const p = focus(), N = nav; let bd = 1e9, bs = N.s, bi = N.i;
    for (let i = Math.max(1, N.i - 3); i < N.pts.length && N.S[i - 1] < N.s + 400; i++) { const a = N.pts[i - 1], b = N.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = N.S[i] - N.S[i - 1] || 1, t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (l * l))), d = Math.hypot(a[0] + dx * t - p.x, a[1] + dz * t - p.z) + Math.max(0, N.S[i - 1] - N.s - 120) * 0.1; if (d < bd) { bd = d; bs = N.S[i - 1] + t * l; bi = i; } }
    N.off = bd; if (bd < 45) { N.s = bs; N.i = bi; N.bad = 0; } else { N.bad += dt; if (N.bad > 2.5 && !N.raw) { N.bad = -4; setRoute(N.x, N.z, N.title, true); } }
    const left = N.dist - N.s; if (left < 22 && !N.raw) { say(tl('Вы на месте') + (N.title ? ': ' + N.title : '')); speak(tl('Вы на месте')); stopNav(); return; }
    const k = N.steps.findIndex((q) => q.s > N.s + 4), st = N.steps[k] || N.steps[N.steps.length - 1], d = st.s - N.s, far = d > 1500 && st.type !== 'uturn', box = $('.bignav');
    box.querySelector('path').setAttribute('d', ICON[far ? 'straight' : st.type]); box.querySelector('b').textContent = dist(d); box.querySelector('small').textContent = `${tl(WORD[st.type])}${st.name && st.type !== 'arrive' ? ' · ' + sayRoad(st.name) : st.type === 'arrive' && N.title ? ' · ' + N.title : ''}`;
    box.querySelector('.bigeta').textContent = `${dist(left)} · ${dur((left / N.dist) * N.time)}`; const ln = d < 350 && st.lanes.length > 1 ? st : null, lk = ln ? k + ':' : ''; if (box.dataset.l !== lk) { box.dataset.l = lk; box.querySelector('.biglanes').innerHTML = ln ? ln.lanes.map((b, i) => `<i class="${ln.ok[i] ? 'on' : ''}">${(b & 8 ? '↶' : '') + (b & 1 ? '↰' : '') + (b & 2 ? '↑' : '') + (b & 4 ? '↱' : '') || '↑'}</i>`).join('') : ''; }
    const mark = d < 60 ? 2 : d < 350 ? 1 : 0; if (mark && N.said !== k * 10 + mark) { N.said = k * 10 + mark; speak(`${mark === 1 ? `${tl('Через')} ${dist(d)} ` : ''}${tl(WORD[st.type])}`); }
    routeLine();
  }
  // синяя линия на асфальте: ближние 700 м пути, по высоте дороги (мосты — по полотну)
  let line = null, lineAt = null; const dropLine = () => { if (line) drop(line); line = null; lineAt = null; };
  function routeLine() {
    const N = nav; if (lineAt && Math.abs(lineAt[0] - N.s) < 60 && lineAt[1] === N && lineAt[2] === detail.size + region.size) return; dropLine(); lineAt = [N.s, N, detail.size + region.size]; const p = focus(), ox = Math.round(p.x), oz = Math.round(p.z), v = [], idx = [], P = []; if (N.raw) N.pts.forEach((q, i) => { if (N.S[i] >= N.s - 60 && N.S[i] <= N.s + 700) P.push([q[0], q[1], null]); });
    for (const g of N.segs) { if (g.s1 < N.s - 30 || g.s0 > N.s + 700) continue; let best = null; for (const e of nodes.get(g.a) || []) if (e.a === g.a && e.b === g.b && (!best || Math.abs(e.L - (g.s1 - g.s0)) < Math.abs(best.L - (g.s1 - g.s0)))) best = e;
      const pts = []; for (let i = 0; i < N.pts.length; i++) if (N.S[i] >= g.s0 - 0.01 && N.S[i] <= g.s1 + 0.01) pts.push(N.pts[i]); const whole = best && Math.abs(best.L - (g.s1 - g.s0)) < 8; // отрезок целиком — берём точную ось из куска
      const src = whole ? (g.d > 0 ? best.P : [...best.P].reverse()).map((q, i, a) => [q[0], q[1], best.E ? (g.d > 0 ? best.E[i] : best.E[a.length - 1 - i]) : 0]) : pts.map((q) => [q[0], q[1], null]), o = best ? laneOff(best, g.d, 0) * (best.one ? 0 : 1) : 0;
      src.forEach((q, i) => { const a = src[Math.max(0, i - 1)], b = src[Math.min(src.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; P.push([q[0] - ((b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o, q[2]]); }); }
    const F = []; P.forEach((q, i) => { if (i) { const a = P[i - 1], l = Math.hypot(q[0] - a[0], q[1] - a[1]), n = Math.min(60, Math.floor(l / 10)); for (let k = 1; k <= n; k++) { const t = k / (n + 1); F.push([a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t, a[2] == null || q[2] == null ? null : a[2] + (q[2] - a[2]) * t]); } if (l < 0.3) return; } F.push(q); });
    F.forEach((q, i) => { const a = F[Math.max(0, i - 1)], b = F[Math.min(F.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l; for (const w of [-0.9, 0.9]) { const x = q[0] + rx * w, z = q[1] + rz * w; v.push(x - ox, (q[2] == null ? surface(x, z, p.y + 3) : H.at(x, z) + q[2]) + 0.115, z - oz); } if (i) { const n = i * 2; idx.push(n - 2, n - 1, n, n - 1, n + 1, n); } });
    if (F.length < 2) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, M.route); m.material.side = THREE.DoubleSide; line = put(m, ox, oz);
  }
  const drawRoute = (g, X, Y, w) => { if (!nav) return; g.strokeStyle = '#1d4ed8'; g.lineWidth = w; g.lineJoin = g.lineCap = 'round'; g.beginPath(); let px = 1e9, py = 1e9, on = false; for (let i = Math.max(0, nav.i - 1); i < nav.pts.length; i++) { const x = X(nav.pts[i][0]), y = Y(nav.pts[i][1]); if (on && i < nav.pts.length - 1 && Math.abs(x - px) + Math.abs(y - py) < 2) continue; if (on) g.lineTo(x, y); else g.moveTo(x, y); on = true; px = x; py = y; } g.stroke(); };
  const flag = (g, x, y) => { g.fillStyle = '#dc2626'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y - 14, 7, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(x, y); g.closePath(); g.fill(); g.stroke(); };
  // выбранная на карте точка: поехать по навигатору или перенестись
  let pick = null; function setPick(x, z, title) { pick = { x, z, title }; const c = $('.bigpick'); c.hidden = false; c.querySelector('b').textContent = title; const p = focus(); c.querySelector('small').textContent = `${dist(Math.hypot(x - p.x, z - p.z))} ${tl('по прямой')}`; drawMap(); }
  const unpick = () => { pick = null; $('.bigpick').hidden = true; };
  let findT = 0, findN = 0, found = []; const goTo = (q) => { if (mv.k < 0.05) mv.k = 0.05; mv.x = q.x; mv.z = q.z; $('.bigfind').hidden = true; setPick(q.x, q.z, nm(q.n)); };
  async function search(q) {
    const my = ++findN, box = $('.bigfind'), w = q.trim().toLowerCase().replace(/ё/g, 'е'); if (w.length < 2) { box.hidden = true; return; }
    const p = focus(), a = [...PL, ...air.places().map((A) => ({ k: 1, x: A.x, z: A.z, n: A.n.map((s, i) => `${s} ✈ ${['аэропорт', 'aeroport', 'airport'][i]}`) }))].filter((c) => c.n.some((s) => s.toLowerCase().replace(/ё/g, 'е').startsWith(w))).map((c) => ({ kind: c.k ? 'place' : 'city', q: c.k, n: c.n, x: c.x, z: c.z, d: Math.hypot(c.x - p.x, c.z - p.z) })).sort((u, v) => (u.q === 0 ? 0 : 1) - (v.q === 0 ? 0 : 1) || u.d - v.d).filter((c, i, all) => all.findIndex((o) => o.n[0] === c.n[0]) === i).slice(0, 4);
    let b = []; try { b = (await ask({ type: 'find', q, x: p.x, z: p.z })).list; } catch { /* останутся города */ } if (my !== findN || !running) return; const rank = (f) => (f.kind === 'city' ? -1 : f.k || 0); found = [...a, ...b].sort((u, v) => rank(u) - rank(v) || u.d - v.d).slice(0, 10); // города, потом что ближе
    box.replaceChildren(...(found.length ? found.map((f, i) => { const el = document.createElement('button'); el.type = 'button'; el.dataset.f = i; el.setAttribute('data-noi18n', ''); el.textContent = `${nm(f.n)} · ${tl({ city: 'город', place: 'посёлок', street: 'улица', poi: 'место' }[f.kind])} · ${dist(f.d)}`; return el; }) : [Object.assign(document.createElement('span'), { textContent: tl('Ничего не нашлось') })])); box.hidden = false;
  }
  $('.uzmapbar input').addEventListener('input', (e) => { clearTimeout(findT); const v = e.target.value; findT = setTimeout(() => search(v), 200); });
  $('.uzmapbar input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && found[0]) goTo(found[0]); });
  $('.bigfind').addEventListener('click', (e) => { const f = found[e.target.closest('[data-f]')?.dataset.f]; if (f) goTo(f); });

  // ---- переезд: рядом с точкой найти дорогу и встать на неё ----
  let trip = 0;
  async function teleport(x, z, reach = 4000, yaw = null, own = false) {
    if (!own) story.moved();
    if (rooms.on) goOut(); else if (!own || !fight.me.down) fight.reset(); // уехали — ссоры и погоня остаются позади
    if (crew.ride) crew.out(); transit.drop(); rail.drop(); resort.drop(); air.drop(); balcony.off();
    const my = ++trip; loading = true; $('.bigload').hidden = false;
    try {
      await needHeights(x, z); if (!running || my !== trip) return false;
      const k = Math.floor(x / DT) + ',' + Math.floor(z / DT); if (!detSet.has(k)) { // вне подробных участков — ближайшая главная дорога (по обзорной карте)
        let best = null, bd = reach; for (const a of D.areas) { const qx = Math.max(a.x0 + 60, Math.min(a.x1 - 60, x)), qz = Math.max(a.z0 + 60, Math.min(a.z1 - 60, z)), d = Math.hypot(qx - x, qz - z); if (d < Math.min(bd, 2500)) { bd = d; best = [qx, qz]; } }
        for (const [, d] of D.roads) { let px = 0, pz = 0; for (let i = 0; i < d.length; i += 2) { const ax = px, az = pz; px += d[i]; pz += d[i + 1]; if (!i) continue; const dx = (px - ax) * 20, dz = (pz - az) * 20, t = Math.max(0, Math.min(1, ((x - ax * 20) * dx + (z - az * 20) * dz) / (dx * dx + dz * dz || 1))), qx = ax * 20 + dx * t, qz = az * 20 + dz * t, q = Math.hypot(qx - x, qz - z); if (q < bd && inUz(qx, qz)) { bd = q; best = [qx, qz]; } } }
        if (best) [x, z] = best; await needHeights(x, z);
      }
      if (!running || my !== trip) return false;
      Object.assign(car, { x, z, y: H.at(x, z), v: 0, vy: 0, steer: 0 }); player.inCar = true; me.group.visible = false; while (traffic.length) dropCar(0); rebase(x, z); midAt = null; streaming(car);
      const t0 = performance.now(); while (running && my === trip && !ready(car) && performance.now() - t0 < 60000) { streaming(car); await new Promise((r) => setTimeout(r, 40)); }
      if (!running || my !== trip) return false;
      const n = nearestEdge(x, z, 250, 2) || nearestEdge(x, z, 250, 5) || nearestEdge(x, z, 700, 2) || nearestEdge(x, z, 700, 4) || nearestEdge(x, z, 900);
      if (n) { pointOn(n.e, n.s, tp); const o = laneOff(n.e, 1, 0); car.x = tp.x - tp.dz * o; car.z = tp.z + tp.dx * o; car.yaw = yaw ?? Math.atan2(tp.dx, tp.dz); car.y = H.at(car.x, car.z) + tp.e; }
      rebase(car.x, car.z); camState.yaw = car.yaw + Math.PI; camState.target.set(car.x - O.x, car.y + 1.5, car.z - O.z); streaming(car); hudTick(true); return true;
    } finally { if (my === trip) { loading = false; $('.bigload').hidden = true; } }
  }

  // ---- управление ----
  const visible = () => container.isConnected && container.offsetParent !== null && !document.hidden;
  function toggleCar() {
    if (loading) return; if (rooms.on) return say(tl('Сначала выйдите на улицу')); if (balcony.on) return home.inside(); if (air.on) return air.off(); if (rail.ride) return rail.off(); if (resort.ride || resort.skiing) return resort.off(); if (transit.ride) return transit.off(); if (crew.ride) return crew.exit();
    if (player.inCar) { if (Math.abs(car.v) > 3) return say(tl('Сначала остановитесь')); player.inCar = false; car.v = 0; player.x = car.x + Math.cos(car.yaw) * 2; player.z = car.z - Math.sin(car.yaw) * 2; player.y = surface(player.x, player.z, car.y); player.yaw = car.yaw; collide(player, 0.4, player.y); me.group.visible = true; camState.dist = 6; say(tl('Вы вышли из машины')); }
    else if (life.tipsy()) say('🚕 ' + tl('Вы пили: за руль нельзя. Вызовите такси в телефоне'));
    else if (Math.hypot(player.x - car.x, player.z - car.z) < 6) { player.inCar = true; me.group.visible = false; camState.dist = 9; say(tl('За рулём: W — газ, S — тормоз и назад, A/D — руль, F — выйти')); } else say(tl('Машина далеко — подойдите к ней ближе (она отмечена на карте)'));
  }
  function toggleView() { camState.mode = (garage ? { 0: 1, 1: 2 } : { 0: 3, 3: 1, 1: 2, 2: 0 })[camState.mode] || 0; say(tl(['Вид сзади', 'Вид с капота', 'Вид сверху', 'Вид из салона'][camState.mode])); }
  const onKey = (e) => {
    if (!visible() || /input|textarea|select/i.test(e.target?.tagName || '')) return; const k = e.code; if (e.type === 'keyup') { if (k === 'KeyR') fight.block(false); air.keys.delete(k); return keys.delete(k); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'KeyF' && !e.repeat) { e.preventDefault(); return toggleCar(); } if (k === 'KeyM' && !e.repeat) { e.preventDefault(); return toggleMap(); } if (k === 'KeyC' && !e.repeat) { e.preventDefault(); return air.on ? air.view() : rail.ride ? rail.view() : resort.ride ? resort.view() : toggleView(); } if (k === 'Escape' && !wrap.hidden) return toggleMap(false); if (k === 'KeyP' && !e.repeat) { e.preventDefault(); return phone.toggle(); } if (k === 'Escape' && (phone.esc() || transit.close() || air.close() || rail.close() || resort.close() || home.close() || doors.close())) return;
    if ((k === 'Enter' || k === 'NumpadEnter') && !e.repeat && !e.target?.closest?.('.bigtalk button, .bigphone button, .bigdoorcard button') && (story.enter() || phone.answer() || (fight.nearQuarrel && fight.part()) || transit.enter() || rail.enter() || air.enter() || resort.enter() || home.enter() || doors.enter())) return e.preventDefault();
    if (k === 'KeyQ' && !e.repeat) { e.preventDefault(); return hit('punch'); } if (k === 'KeyX' && !e.repeat) { e.preventDefault(); return hit('kick'); } if (k === 'KeyR') { e.preventDefault(); return fight.block(true); }
    if (k === 'KeyG' && !e.repeat) { if (balcony.on) home.inside(); else if (air.on) air.off(); else if (rail.ride) rail.off(); else if (resort.ride || resort.skiing) resort.off(); else if (transit.ride) transit.off(); else if (crew.ride) crew.exit(); else crew.sit(); return; } if (k === 'KeyH' && !e.repeat) return api.horn(); if (k === 'KeyE' && !e.repeat) return api.emote('wave');
    if (air.fly) air.keys.add(k); else if (k === 'Space' && !player.inCar) api.jump(); if (/^(Arrow|Key[WASD]|Space)/.test(k)) e.preventDefault(); keys.add(k);
  };
  const clearKeys = () => { keys.clear(); air.keys.clear(); fight.block(false); }; window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', clearKeys);
  let drag = null; const el = renderer.domElement; el.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, e.pointerId]; el.focus({ preventScroll: true }); });
  const onUp = () => { drag = null; }, onDrag = (e) => { if (!drag || e.pointerId !== drag[2]) return; camState.yaw -= (e.clientX - drag[0]) * 0.006; camState.pitch = Math.max(-0.05, Math.min(1.35, camState.pitch + (e.clientY - drag[1]) * 0.004)); drag[0] = e.clientX; drag[1] = e.clientY; camState.free = 1.4; };
  window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp); window.addEventListener('pointermove', onDrag); el.addEventListener('wheel', (e) => { e.preventDefault(); camState.dist = Math.max(4, Math.min(60, camState.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });

  // ---- правила: камеры на столбах, штрафы, экзамен (big-rules.mjs) ----
  const camG = new THREE.CylinderGeometry(0.07, 0.09, 5.4, 8), camBox = new THREE.BoxGeometry(0.34, 0.26, 0.62), camEye = new THREE.CylinderGeometry(0.09, 0.09, 0.06, 16).rotateX(Math.PI / 2), camPole = new THREE.MeshStandardMaterial({ color: '#8f959b', roughness: 0.5, metalness: 0.6 }), camWhite = new THREE.MeshStandardMaterial({ color: '#eceff1', roughness: 0.4 }), camDark = new THREE.MeshStandardMaterial({ color: '#0a0d12', roughness: 0.08 }), camObjs = new Map();
  function placeCams() {
    const on = new Set(rules.cams); for (const [q, g] of camObjs) if (!on.has(q)) { scene.remove(g); camObjs.delete(q); }
    for (const q of on) { let g = camObjs.get(q); if (!g) { g = new THREE.Group(); const p = new THREE.Mesh(camG, camPole), arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), camPole), b = new THREE.Mesh(camBox, camWhite), e = new THREE.Mesh(camEye, camDark); p.position.y = 2.7; arm.position.set(0.55, 5.35, 0); b.position.set(1.15, 5.2, 0); e.position.set(1.15, 5.2, -0.33); b.rotation.x = e.rotation.x = -0.2; g.add(p, arm, b, e); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.rotation.y = Math.atan2(q.dx, q.dz); scene.add(g); camObjs.set(q, g); }
      const o = q.e.hw + 0.9, x = q.x - q.dz * o, z = q.z + q.dx * o; g.position.set(x - O.x, H.at(x, z) + q.up, z - O.z); }
  }
  const rules = createRules({ car, inCar: () => player.inCar, edges: allEdges, pointOn, nearestEdge, signal, clock, say, t: tl, route: setRoute, stopNav, busy: () => work.stop(), changed: () => opts.onRules?.(), flash() { const f = $('.bigflash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); },
    twin: (e, c) => { for (const q of allEdges()) if (q !== e && q.cls <= 3 && c.x > q.x0 - 9 && c.x < q.x1 + 9 && c.z > q.z0 - 9 && c.z < q.z1 + 9) for (let i = 1; i < q.P.length; i++) { const a = q.P[i - 1], b = q.P[i], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((c.x - a[0]) * dx + (c.z - a[1]) * dz) / l)); if (Math.hypot(a[0] + dx * t - c.x, a[1] + dz * t - c.z) < q.hw + 0.5 && (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / Math.sqrt(l) > 0.85) return true; } return false; } });

  // ---- работа: такси и доставка (big-work.mjs); место заказа — столб света, у дороги ждёт пассажир ----
  const beamG = new THREE.CylinderGeometry(1.5, 1.5, 26, 20, 1, true).translate(0, 13, 0), ringG = new THREE.RingGeometry(3.1, 3.7, 40).rotateX(-Math.PI / 2), beamM = new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, fog: false }), ringM = new THREE.MeshBasicMaterial({ color: '#34d399', transparent: true, opacity: 0.8, depthWrite: false });
  const beam = new THREE.Group(); beam.add(new THREE.Mesh(beamG, beamM), new THREE.Mesh(ringG, ringM)); beam.visible = false; scene.add(beam); let mark = null, guest = null, markN = 0, liftT = 0;
  function setMark(m) {
    mark = m; markN++; beam.visible = !!m; if (guest) { scene.remove(guest.group); guest.dispose?.(); guest = null; } if (!m) return; const my = markN, n = nearestEdge(m.x, m.z, 40); if (n) { pointOn(n.e, n.s, tp); const o = n.e.hw + 1.5; m.gx = tp.x - tp.dz * o; m.gz = tp.z + tp.dx * o; } else { m.gx = m.x + 5; m.gz = m.z; }
    if (m.person) heroPerson(m.body, m.cfg || {}).catch(() => createCharacter(m.body || 'w_casual', m.cfg || {})).then((c) => { if (!running || my !== markN) return; guest = c; c.group.traverse((q) => { if (q.isMesh) q.castShadow = true; }); c.play('idle'); scene.add(c.group); }).catch(() => {});
  }
  let greet0 = null; // разговор: собеседник встаёт рядом, камера показывает обоих
  function greet(on) {
    if (!on) { if (greet0) { camState.dist = greet0; greet0 = null; } return; } if (!mark) return; const p = focus(), k = player.inCar ? 2.7 : 1.5; beam.visible = false;
    for (const s of [-1, 1]) { mark.gx = p.x + Math.cos(p.yaw) * k * s + Math.sin(p.yaw) * 1.4; mark.gz = p.z - Math.sin(p.yaw) * k * s + Math.cos(p.yaw) * 1.4; if (!solidAt(mark.gx, mark.gz)) break; }
    if (player.inCar && camState.mode === 3) { camState.yaw = Math.atan2(mark.gx - p.x, mark.gz - p.z) + Math.PI; camState.pitch = 0.24; camState.free = 1; return; } // из салона поворачиваемся к собеседнику
    greet0 ??= camState.dist; camState.dist = player.inCar ? 6.5 : 4.5; camState.pitch = 0.2; camState.yaw = p.yaw + Math.PI; camState.free = 1;
  }
  function drawMark(dt) { if (!mark) return; beam.position.set(mark.x - O.x, surface(mark.x, mark.z, 1e4) + 0.12, mark.z - O.z); if (guest) { const p = focus(); guest.group.position.set(mark.gx - O.x, H.at(mark.gx, mark.gz) + 0.03, mark.gz - O.z); guest.group.rotation.y = Math.atan2(p.x - mark.gx, p.z - mark.gz); if ((liftT -= dt) < 0) { liftT = 3.4; guest.play('wave'); setTimeout(() => guest?.play('idle'), 1700); } guest.mixer.update(dt); } }
  const bank = createBank({ rules, t: tl, say, beep: (v, hz) => beep(v, hz), car: () => garage?.id || carG.userData.auto, setCar: (id) => { if (Math.abs(car.v) < 1) setCar(id, carG.userData.paint); }, homes: () => Object.values(SIZES).map((q) => [q.n, q.buy]), seizeHome: (debt) => home.seize(debt) });
  const life = createLife({ rules, t: tl, say, beep: (v, hz) => beep(v, hz), local: () => live.local(), get rooms() { return rooms; }, power: (n) => doors.power(n), dance: (n) => rooms.dance(n), salute: (n) => faith.party(n), volume: () => opts.volume?.() ?? 1 });
  let phoneRef = null; const shops = createShops({ phone: () => phoneRef, lang, beach: () => !rooms?.on && !player.inCar && resortRef?.beach(player.x, player.z), rules, t: tl, say, beep: (v, hz) => beep(v, hz), me: () => me, card: () => doors?.cur, get rooms() { return rooms; } });
  // во что одеты люди: настоящая погода этого места и праздник
  let moodT = 0; const moodTick = (dt) => { if ((moodT -= dt) > 0) return; moodT = 5; const d = live.local(), q = live.weatherNow, h = d.getUTCHours(), M = [1, 4, 10, 17, 23, 28, 30, 28, 23, 16, 9, 3][d.getUTCMonth()]; mood.temp = q ? q.temp : M + (h > 9 && h < 19 ? 3 : -4); const F = holidays(d); mood.party = F.some((e) => /навр/i.test(e.name)) ? 'navruz' : F.some((e) => e.off) ? 'day' : ''; };
  const family = createFamily({ rules, t: tl, say, beep: (v, hz) => beep(v, hz), get rooms() { return rooms; }, power: (n) => doors.power(n), rested() { fight.me.hp = 100; doors.power(45); }, fade: (on) => fade(on), salute: (n) => faith.party(n), atHome: () => home.mine, lullaby() { [392, 440, 392, 330, 392, 440, 392, 330].forEach((f, i) => setTimeout(() => running && beep(0.08, f), i * 420)); }, route(kinds) { const q = doors.around(kinds, 1e6), z = kinds[0] === 'gov' && q.find((o) => /загс|фҳдё|fhdy|zags|nikoh/i.test(o.n)), p = z || q[0]; if (!p) return false; crew.unfollow(); setRoute(p.x, p.z, doors.name(p)); return true; } });
  const work = createWork({ grade: () => life.grade(), rented: () => bank.rented(), racing: () => !!crew.race, begin: () => { crew.unfollow(); story.stop(); }, car, inCar: () => player.inCar, rules, say, t: tl, route: setRoute, stopNav, mark: setMark, changed: () => opts.onRules?.(), livery(on) { livery = on ? 'taxi' : ''; const u = carG.userData; setCar(u.auto, u.paint); }, places: async () => (await ask({ type: 'places', x: car.x, z: car.z })).list.filter((p) => !/президент|резиденц|воинск|военн|тюрьм|колони|посольств|president|prison|embassy/i.test(p.n.join(' '))).map((p) => ({ title: nm(p.n), x: p.x, z: p.z, d: p.d })) });

  // ---- вместе: другие игроки, пассажиром у друга, уличные гонки (big-peers.mjs); прохожие (big-people.mjs) ----
  const solidAt = (x, z) => [...(grid.get(cell(x, z)) || [])].some((s) => inRing(x, z, s.P) && !s.holes.some((h) => inRing(x, z, h)));
  let audio = null; const beep = (vol, hz) => { try { audio ??= new AudioContext(); const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime; o.type = 'square'; o.frequency.value = hz; g.gain.setValueAtTime(vol * 0.12, n); g.gain.exponentialRampToValueAtTime(0.0005, n + 0.45); o.connect(g).connect(audio.destination); o.start(n); o.stop(n + 0.46); } catch {} };
  const crew = createPeers({ scene, O, player, car, me, air: () => airRef, carG: () => carG, surface, collide, rules, t: tl, say, teleport, route: setRoute, stopNav, beep, camDist: (d) => { camState.dist = d; }, far: () => Q.det * 0.95, changed: () => opts.onCrew?.(), navRaw: rawNav, inside: () => rooms.on && !metro.on, wear: () => shops.pack(), beach: (x, z) => !!resortRef?.beach(x, z), boats: () => resortRef?.boats });
  function rawNav(pts, title) { const S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const e = pts[pts.length - 1], dist = S[S.length - 1]; navAsk++; navOn(true); $('.bignav').hidden = false; $('.bignav').classList.remove('wait'); nav = { raw: true, pts, S, segs: [], steps: [{ s: dist, type: 'arrive', lanes: [], ok: [] }], dist, time: dist / 20, to: e, title, x: e[0], z: e[1], i: 0, s: 0, off: 0, said: -1, bad: 0 }; lineAt = null; navTick(0); }
  const spots = () => { const out = []; for (const T of detail.values()) if (T.state === 2 && T.spots.length) out.push(...T.spots); return out; }, people = createPeople({ beach: (x, z) => resortRef?.beach(x, z), high: () => focus().y > 1100, scene, O, t: tl, hour: () => { const d = live.local(); return d.getUTCHours() + d.getUTCMinutes() / 60; }, bubble: (s) => { const b = tagSprite(s, { bubble: true }); b.center.set(0.5, 0); return b; }, spots, surface, pointOn, nodes, solidAt, focus: () => { const p = focus(); return { x: p.x, y: p.y, z: p.z, foot: !player.inCar && !riding() && !rooms.on }; }, edges: allEdges, running: () => running, count: () => (air.high || crew.race || story.racing || fx.on || (player.inCar && Math.abs(car.v) > 24) ? 0 : Math.max(night ? 4 : 7, Math.ceil(Q.people * (live.life()?.people ?? (night ? 0.4 : 1))))), cars: () => [...traffic, ...transit.buses, car, ...(story.rival ? [story.rival] : []), ...[...crew.peers.values()].filter((s) => s.inCar)] });
  async function planRace(x, z) { // путь гонки от машины до места
    if (story.on) story.stop();    if (!player.inCar) return { error: 'Сначала сядьте в машину' }; if (work.kind) work.stop(); const r = (await ask({ type: 'route', x: car.x, z: car.z, yaw: car.yaw, tx: x, tz: z })).route; if (!r) return { error: 'Дорога туда не нашлась' }; return r.dist < 500 || r.dist > 15000 ? { error: 'Гонка — от 500 метров до 15 километров' } : { pts: r.pts };
  }

  // ---- сюжет (big-story.mjs) ----
  const heroes = createVoices({ lang, volume: () => opts.volume?.() ?? 1, change: (v) => { for (const q of [$('.bigtalk'), $('.bigphone')]) q.classList.toggle('says', v); } });
  function setVoices(v) { heroes.on = v; story.voices(); opts.onRules?.(); }
  const story = createStory({ voice: heroes, mate: (id) => crew.mate(id), solid: (x, z) => solidAt(x, z), scene, O, car, player, focus, surface, solidAt, nearEdge: (x, z, r) => nearestEdge(x, z, r), lang, say, beep, mark: setMark, greet, stopNav, night: (on) => storyNight(on), route: setRoute, box: $('.bigtalk'), navRaw: (p, t) => rawNav(p, t), earn: (n) => rules.earn(n), changed: () => opts.onRules?.(), busy() { if (work.kind) work.stop(); if (rules.exam) rules.stopExam(); crew.unfollow(); }, teleport: (x, z, yaw = null) => teleport(x, z, 30000, yaw, true),
    spot(area, name) { const q = D.areas.find((a) => a.id === area).spots.find((s) => s[0] === name); return { x: q[2], z: q[3], title: nm(q) }; }, plan: async (x, z) => (await ask({ type: 'route', x: car.x, z: car.z, yaw: car.yaw, tx: x, tz: z })).route });

  // ---- телефон (big-phone.mjs) ----
  // камера телефона: 'back' — глазами героя, 'self' — селфи; hand — аппарат в руке
  const shot = { k: '', z: 1, hid: false }; let hand = null;
  function handTick() { const talk = phone.call?.state === 'talk', on = !shot.k && (phone.open || talk) && !!me.attach; if (on) { const q = phone.look(), k = q.id + q.col; if (hand && hand.userData.k !== k) { hand.removeFromParent(); hand = null; } if (!hand) { hand = hold(me, q); hand.userData.k = k; } } if (hand) hand.visible = on; return on ? (talk ? 'phone' : 'text') : 'idle'; }
  const phone = phoneRef = createPhone({ wx: () => live.forecast, torch(v) { if (v !== undefined) torch = !!v; return torch; }, shops, family, life, bank, fresh: () => fresh, transit: () => transit, rail: () => railRef, resort: () => resortRef, home: () => home, voice: heroes, el: $('.bigphone'), btn: $('.bigphbtn'), lang, t: tl, say, beep, story, work, rules, focus, route: (x, z, t) => { crew.unfollow(); return setRoute(x, z, t); }, teleport: (x, z) => teleport(x, z, 30000), setCar: (id) => setCar(id, carG.userData.paint), myCar: () => ({ id: carG.userData.auto }), openMap: () => toggleMap(true), view: () => renderer.domElement,
    places: () => D.areas.flatMap((a) => (a.spots || []).map((q) => ({ key: `${a.id}/${q[0]}`, title: nm(q), x: q[2], z: q[3] }))), cities: () => cities.map((c) => ({ key: c.n[0], name: nm(c.n), x: c.x, z: c.z })), inCar: () => player.inCar, moving: () => player.inCar && Math.abs(car.v) > 3, riding: () => riding(), taxiBusy: () => !!(fx.on || work.kind || crew.race || story.racing || rules.exam), quiet: () => !loading && !fx.on && !work.kind && !crew.race && !riding() && !rules.exam && wrap.hidden,
    peers: crew.list, meet: crew.meet, follow: crew.follow, unfollow: () => { crew.unfollow(); stopNav(); }, following: () => crew.following, chat: () => opts.chat?.() || { list: [], total: 0 }, send: (x) => opts.onSay?.(x), online: () => !!opts.online?.(), snapshot: (rect) => api.snapshot(rect), lens(k, z) { shot.k = k; shot.z = z; }, lenses: () => (onFoot() && !rooms.on ? ['back', 'self'] : ['back']), charging: () => player.inCar || !!rooms.own, clock: () => (live.on ? live.clock() : ''), date: () => (live.on ? live.date() : new Date(Date.now() - new Date().getTimezoneOffset() * 6e4)), weather: () => (live.on ? live.short() : ''),
    bringCar() { const n = nearestEdge(player.x, player.z, 90); if (!n) return 'noRoad'; pointOn(n.e, n.s, tp); const o = Math.max(0, n.e.hw - 1.6); Object.assign(car, { x: tp.x - tp.dz * o, z: tp.z + tp.dx * o, yaw: Math.atan2(tp.dx, tp.dz), v: 0, vy: 0, steer: 0 }); car.y = surface(car.x, car.z, 1e4) + 0.1; return true; } });

  // ---- «Формула X» на настоящих местах (big-formula.mjs) ----
  const fx = createFormula({ scene, O, H, car, player, surface, focus, teleport: (x, z, yaw) => teleport(x, z, 1e9, yaw, true), need: needHeights, setBolid, say, t: tl, beep, earn: (n) => rules.earn(n), crewRace: () => crew.race, changed: () => opts.onFormula?.(), el: $('.bigrace'), volume: () => opts.volume?.() ?? 1, show: () => { me.group.visible = false; }, view: () => { if (camState.mode === 3) camState.mode = 0; camState.free = 0; camState.dist = 8.5; camState.pitch = 0.2; camState.yaw = car.yaw + Math.PI; },
    busy() { if (work.kind) work.stop(); if (rules.exam) rules.stopExam(); story.stop(); crew.unfollow(); stopNav(); while (traffic.length) dropCar(0); } }, RAWT);

  // ---- двери: банки, магазины, парки, мечети… (big-doors.mjs) ----
  let orbit = null; const solidIn = (x, z) => { for (const s of grid.get(cell(x, z)) || []) if (inRing(x, z, s.P) && !s.holes.some((h) => inRing(x, z, h))) return s; return null; };
  const PRAY = [['fajr', 'Фаджр'], ['sunrise', 'Восход'], ['dhuhr', 'Зухр'], ['asr', 'Аср'], ['maghrib', 'Магриб'], ['isha', 'Иша']];
  let prayKey = '', prayT = null; const prayAt = (x, z) => { if (!globalThis.Sky) return null; const now = live.time(), d = live.local(), k = `${Math.round(x / 5000)},${Math.round(z / 5000)},${d.getUTCDate()},${d.getUTCMonth()}`; if (k !== prayKey) { const [lat, lon] = PR.inv(x, z); prayT = Sky.prayerTimes(new Date(now), lat, lon, opts.prayer?.() || { method: 'muftiate', asr: 'hanafi' }); prayKey = k; } return prayT; }; // считаем раз на место и день
  const faith = createFaith({ scene, O, people: () => people, doors: () => doors, times: prayAt, time: () => live.time(), local: () => live.local(), real: () => live.on, focus, nearEdge: (x, z, r) => doorsW.nearEdge(x, z, r), solidAt, quiet: () => rooms.on, sound: (k, v, n) => opts.onHoly?.(k, v, n), say, t: tl });
  const doorsW = { shops, life, family, bank, faith, focus, car, inCar: () => player.inCar, solidIn, solidAt, nearEdge(x, z, r) { const q = nearestEdge(x, z, r); if (!q) return null; pointOn(q.e, q.s, tp); return { x: tp.x, z: tp.z }; }, area: (x, z) => D.areas.find((a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1) || null, time: () => live.local(), el: $('.bigdoorcard'), btn: $('.bigdoor'), t: tl, say, beep, rules, formula: fx,
    quiet: () => !loading && !fx.on && !work.kind && !crew.race && !riding() && !story.racing && !rules.exam && $('.bigsit').hidden && $('.bigbus').hidden && $('.bigrlbtn').hidden && $('.bigrlcard').hidden && $('.bigairbtn').hidden && $('.bigaircard').hidden && $('.bighomebtn').hidden && $('.bighomecard').hidden && $('.bigtalk').hidden, prayer(x, z) { const now = live.time(), T = prayAt(x, z); if (!T) return null; let nx = false; return PRAY.map(([k, n]) => { const d = T[k], q = d && !nx && k !== 'sunrise' && +d > now; if (q) nx = true; return [n, d ? new Date(+d + 5 * 36e5).toISOString().slice(11, 16) : '—', !!q]; }); },
    open: (k, title) => opts.onPlace?.({ kind: k, city: title }), go: (s) => opts.onGo?.(s), panel: (id) => opts.onPanel?.(id), orbit(x, z, sec) { orbit = { x, z, sec, T: sec, y: H.at(x, z) }; }, closeOther: () => phone.esc(), focusGame: () => renderer.domElement.focus({ preventScroll: true }), fighting: () => false }, doors = createDoors(doorsW);
  // ---- комнаты и драка ----
  const inner = createRooms({ full: () => faith.full(roomFor), prayers: () => (roomFor ? doorsW.prayer(roomFor.x, roomFor.z) : null), t: tl, say, shadow: Q.shadow, max: { low: 5, mid: 9, high: 13 }[quality] || 9, bubble: (x) => { const b = tagSprite(x, { bubble: true }); b.center.set(0.5, 0); return b; }, env: () => envTex, me: () => me, home: scene, night: () => night, view: (p, asp) => outlook(p, asp), busy: () => live.life()?.people ?? (night ? 0.4 : 1) });
  // метро — тоже «комната» со своей сценой: у неё тот же набор функций, поэтому всё остальное работает с тем, что сейчас открыто
  const announce = (x) => { const vol = opts.volume?.() ?? 1; if (!globalThis.speechSynthesis || !heroes.on || heroes.busy || !(vol > 0)) return; const l = lang(), v = speechSynthesis.getVoices().find((q) => q.localService && q.lang.toLowerCase().startsWith(l)); if (!v) return; const u = new SpeechSynthesisUtterance(x); u.voice = v; u.lang = v.lang; u.volume = Math.min(1, vol); speechSynthesis.cancel(); speechSynthesis.speak(u); };
  const metro = createMetro({ t: tl, lang, say, voice: announce, env: () => envTex, me: () => me, home: scene, night: () => night, busy: () => live.life()?.people ?? (night ? 0.4 : 1), shadow: Q.shadow, max: { low: 5, mid: 9, high: 13 }[quality] || 9, beep: (v, hz) => beep(v, hz), card: (k) => transit.act('show', k), out: (s) => transit.out(s), passed: (s) => transit.through(s) });
  let balcony = null; const rooms = new Proxy(inner, { get: (o, k) => (metro.on ? metro : o)[k], set: (o, k, v) => { o[k] = v; return true; } }); doorsW.rooms = rooms; const riding = () => !!(crew.ride || transit.ride || railRef?.ride || resortRef?.ride || resortRef?.skiing || airRef?.on || balcony?.on);
  // приехать пешком: машина остаётся там, где стояла
  async function placeOnFoot(x, z, yaw) { const c = { x: car.x, z: car.z, y: car.y, yaw: car.yaw }, ok = await teleport(x, z, 1e9, yaw, true); if (!running) return false; if (ok !== false) Object.assign(car, c, { v: 0, vy: 0, steer: 0 }); player.inCar = false; player.x = x; player.z = z; player.y = surface(x, z, H.at(x, z) + 1); me.group.visible = true; camState.dist = 6; return ok; }
  const transit = createTransit({ scene, O, H, surface, focus, player, car, me, traffic, spots: () => spots(), clear(x, z, r) { for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (solidAt(x + a, z + b)) return false; const T = detail.get(Math.floor(x / DT) + ',' + Math.floor(z / DT)), a = T?.treeData; if (a) for (let i = 0; i < a.length; i += 4) if (Math.hypot(a[i] + T.i * DT - x, a[i + 2] + T.j * DT - z) < r) return false; return true; }, areas: D.areas, nearestEdge, pointOn, laneOff, solidAt, collide, signal, clock, live: () => live, night: () => night, lang, t: tl, say, beep: (v, hz) => beep(v, hz), rules, metro, el: $('.bigtrcard'), btn: $('.bigbus'), bar: $('.bigtrip'), fade: (on) => fade(on), place: placeOnFoot, route: (x, z, n) => { crew.unfollow(); return setRoute(x, z, n); }, stopNav, tag: tagSprite, max: { low: 3, mid: 5, high: 8 }[quality] || 5, announce, camDist: (d, yaw) => { camState.dist = d; if (yaw != null) { camState.yaw = yaw + Math.PI; camState.pitch = 0.3; } }, focusGame: () => renderer.domElement.focus({ preventScroll: true }),
    free: () => !loading && !fx.on && !crew.race && !crew.ride && !story.racing && !story.talking && !fight.active && !doors.cur && $('.bigsit').hidden, onRoom(on) { fight.reset(); doors.close(); hud.classList.toggle('inroom', on); if (on) { me.group.visible = true; camState.yaw = Math.PI / 2; camState.pitch = 0.16; } else camState.yaw = player.yaw + Math.PI; } });
  // ---- горные курорты (big-resort.mjs) ----
  function waterTris(x, z, R, paths = true) { // реки, пруды и дорожки рядом: треугольники из кусков карты
    const out = [], take = (T, size, m) => { if (!m?.geometry) return; const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count, X = x - T.i * size, Z = z - T.j * size; for (let k = 0; k < n; k += 3) { const t = [0, 1, 2].map((e) => { const q = ix ? ix.getX(k + e) : k + e; return [p.getX(q), p.getZ(q)]; }); if (Math.min(t[0][0], t[1][0], t[2][0]) < X + R && Math.max(t[0][0], t[1][0], t[2][0]) > X - R && Math.min(t[0][1], t[1][1], t[2][1]) < Z + R && Math.max(t[0][1], t[1][1], t[2][1]) > Z - R) out.push(t.map(([u, v]) => [u + T.i * size, v + T.j * size])); } };
for (const T of detail.values()) { take(T, DT, T.flat?.water); if (paths) take(T, DT, T.flat?.path); } for (const T of region.values()) T.obj?.g.children.forEach((m) => { if (m.material === M.water) take(T, RT, m); }); // водоём может выходить за свой кусок
    return out;
  }
  const resort = resortRef = createResort({ hold: () => crew.hold(), mark: () => (crew.race?.boat ? crew.race.n + 1 : null), raceOpen: opts.onRace && ((q) => opts.onRace(q)), scene, waterTris, O, H, U: M.U, player, focus, surface, collide, solidAt, water, addSolid, dropSolid, loadedAt: (x, z) => { const k = Math.floor(x / DT) + ',' + Math.floor(z / DT); return !detSet.has(k) || detail.get(k)?.state === 2; }, power: (m) => doors.power(m), sit(x, z, yaw) { Object.assign(player, { x, z, y: surface(x, z, player.y + 1), yaw, vy: 0, emote: 'sit', until: simT + 600 }); camState.yaw = yaw + 0.6; camState.dist = 5; }, wxSnow: () => wx.now.snow, onRoad: (x, z) => { const q = nearestEdge(x, z, 12); return !!q && q.d < q.e.hw + 1.5; }, near: needHeights, night: () => night, live: () => live, lang, t: tl, say, beep: (v, hz) => beep(v, hz), rules, el: $('.bigrscard'), btn: $('.bigrsbtn'), fade: (on) => fade(on), place: placeOnFoot, route: (x, z, n) => { crew.unfollow(); return setRoute(x, z, n); }, stopNav, camState, me, max: { low: 3, mid: 6, high: 9 }[quality] || 6, focusGame: () => renderer.domElement.focus({ preventScroll: true }), free: () => !loading && !player.inCar && !rooms.on && !fx.on && !crew.race && !crew.ride && !transit.ride && !railRef?.ride && !story.racing && !story.talking && !fight.active && !doors.cur && $('.bigsit').hidden && $('.bigbus').hidden });
  // ---- железная дорога (big-rail.mjs) ----
  const rail = railRef = createRail({ scene, O, H, player, focus, solidAt, night: () => night, live: () => live, lang, t: tl, say, beep: (v, hz) => beep(v, hz), rules, el: $('.bigrlcard'), btn: $('.bigrlbtn'), fade: (on) => fade(on), place: placeOnFoot, route: (x, z, n) => { crew.unfollow(); return setRoute(x, z, n); }, stopNav, announce, camState, me, max: { low: 3, mid: 6, high: 9 }[quality] || 6, focusGame: () => renderer.domElement.focus({ preventScroll: true }), free: () => !loading && !player.inCar && !rooms.on && !fx.on && !crew.race && !crew.ride && !transit.ride && !story.racing && !story.talking && !fight.active && !doors.cur && $('.bigsit').hidden && $('.bigbus').hidden });
  // ---- небо: аэропорты, полёты, рейсы (big-air.mjs) ----
  const roofAt = (x, z) => { let r = null; for (const s of grid.get(cell(x, z)) || []) if (s.y + s.h > (r ?? -1e9) && inRing(x, z, s.P) && !s.holes.some((h) => inRing(x, z, h))) r = s.y + s.h; return r; };
  const air = airRef = createAir({ scene, O, H, HT, player, car, me, focus, surface, water, roof: roofAt, inUz, solidAt, addSolid, dropSolid, detailed: (x, z) => detSet.has(Math.floor(x / DT) + ',' + Math.floor(z / DT)), night: () => night, dim: () => look.dark > 0.3 || day === 'eve', live: () => live, lang, t: tl, say, beep: (v, hz) => beep(v, hz), sound() { const v = opts.volume?.() ?? 1; if (!(v > 0)) return null; try { audio ??= new AudioContext(); } catch { return null; } return { ac: audio, vol: v }; }, rules, el: $('.bigaircard'), btn: $('.bigairbtn'), hud: $('.bigair'), fade: (on) => fade(on), place: placeOnFoot, announce, camState, inCar: () => player.inCar, max: { low: 4, mid: 7, high: 12 }[quality] || 7, focusGame: () => renderer.domElement.focus({ preventScroll: true }),
    free: () => !loading && !player.inCar && !rooms.on && !fx.on && !crew.race && !crew.ride && !transit.ride && !rail.ride && !resort.ride && !resort.skiing && !story.racing && !story.talking && !fight.active && !doors.cur && $('.bigsit').hidden && $('.bigbus').hidden && $('.bigrlbtn').hidden });
  // ---- свой дом (big-home.mjs) и гости по сети (big-visit.mjs) ----
  const visits = createVisits({ rooms, player, scene, O, H, t: tl, say, beep: (v, hz) => beep(v, hz), tag: tagSprite, ready: () => !loading && !player.inCar && !riding() && !fx.on, goHome: (q, own, title) => home.enterFriend(q, own, title), goOut, stand: () => home.stand(), anim: () => (home.sitting ? 'sit' : ['walk', 'run', 'wave'].includes(player.anim) ? player.anim : 'idle'), async place(x, z, yaw) { if (crew.ride) crew.out(); if (transit.ride) transit.off(); fight.reset(); doors.close(); fade(true); try { return await placeOnFoot(x, z, yaw); } finally { fade(false); } } });
  const addr = createAddresses({ scene, O, H, focus, night: () => night, hidden: (x, z) => cleared(PZ, x, z) });
  balcony = createBalcony({ scene, O, H, player, me, camState, night: () => night });
  const home = createHome({ family, balcony, bank, clock: () => live.local(), addr: (x, z) => { const q = addr.near(x, z, 45); return q ? addr.text(q) : ''; }, night: () => night, placeNear: () => doors.near, visits, scene, O, H, grid, cell, solidAt, nearestEdge, pointOn, area: doorsW.area, player, inCar: () => player.inCar, slow: () => Math.abs(car.v) < 9, rooms, goHome, goOut, rules, t: tl, say, beep: (v, hz) => beep(v, hz), el: $('.bighomecard'), btn: $('.bighomebtn'), tag: tagSprite, fade: (on) => fade(on), heal() { fight.me.hp = 100; }, power: (m) => doors.power(m), route: (x, z, n) => { crew.unfollow(); return setRoute(x, z, n); }, transit: (x, z, n) => transit.planTo(x, z, n), go: (s) => opts.onGo?.(s), focusGame: () => renderer.domElement.focus({ preventScroll: true }), pose(yaw) { player.until = 0; if (yaw != null) { camState.yaw = yaw + 0.5; camState.pitch = 0.2; } },
    free: () => !loading && !fx.on && !crew.race && !riding() && !story.racing && !story.talking && !fight.active && !doors.cur && !work.kind && !rules.exam && $('.bigsit').hidden && $('.bigbus').hidden && $('.bigrlbtn').hidden && $('.bigairbtn').hidden });
  function goHome(q, own, title) { if (loading || rooms.on || riding() || player.inCar) return false; fight.reset(); doors.close(); player.x = q.x; player.z = q.z; player.y = surface(q.x, q.z, H.at(q.x, q.z) + 1); player.anim = 'idle'; if (!rooms.enter({ k: q.kind, title, icon: q.kind === 'hall' || q.kind === 'land' ? '🚪' : '🏠', own, yaw: q.yaw, fl: ['home1', 'home2', 'land'].includes(q.kind) ? q.fl || 3 : 1 }, title)) return false; me.group.visible = true; camState.yaw = 0; camState.pitch = 0.22; hud.classList.add('inroom'); say(`${q.kind === 'hall' || q.kind === 'land' ? '🚪' : '🏠'} ${title}`); return true; }
  const onFoot = () => !player.inCar && !riding(), fade = (on) => $('.bigfade').classList.toggle('on', on);
  const fight = createFight({ me, people, focus, actor: () => (rooms.on ? rooms.A : player), onFoot, solid: (x, z) => (rooms.on ? !rooms.inRing(x, z) : solidAt(x, z) || water(x, z)), calm: () => (rooms.on ? 'Здесь не дерутся. Спарринг — на ринге спортзала.' : doors.calmNear() ? 'У мечетей, церквей и больниц не дерутся' : null), busy: () => !!(crew.race || story.racing || story.talking || fx.on || work.kind || rules.exam || orbit || doors.cur), fed: () => doors.fed(), t: tl, say, beep, rules, fade, emote: (k) => crew.sendEmote(k),
    async hospital(c) { fade(true); const [h] = await doors.nearest('hospital', 1, false).catch(() => []); if (!running) return; if (h) { const d = doors.doorOf(h.p); player.inCar = false; await teleport(d[0], d[1], 1e9); player.x = d[0]; player.z = d[1]; player.y = surface(d[0], d[1], H.at(d[0], d[1])); player.inCar = false; me.group.visible = true; } fade(false); say(`🏥 ${tl(h ? 'Вы пришли в себя у больницы' : 'Вы пришли в себя')}${c ? ` · ${tl('лечение')} −${som(c, tl)}` : ''}`); },
    hud(v) { const el = $('.bighp'); el.hidden = !v; if (!v) return; el.children[0].style.setProperty('--v', v.me + '%'); el.children[0].setAttribute('aria-valuenow', Math.round(v.me)); el.children[1].hidden = v.foe == null; if (v.foe != null) el.children[1].style.setProperty('--v', v.foe + '%'); } });
  let roomFor = null;
  function goIn(p) { if (loading || rooms.on || riding()) return false; if (player.inCar) { player.inCar = false; car.v = 0; } fight.reset(); const d = doors.doorOf(p); player.x = d[0]; player.z = d[1]; player.y = surface(d[0], d[1], player.y + 1); player.anim = 'idle'; roomFor = p; if (!rooms.enter({ ...p, icon: doors.kindOf(p)[0], title: tl(doors.kindOf(p)[1]) }, doors.name(p))) { roomFor = null; return false; } rooms.src = p; doors.close(); me.group.visible = true; camState.yaw = 0; camState.pitch = 0.22; hud.classList.add('inroom'); say(`${doors.kindOf(p)[0]} ${doors.name(p)}`); return true; }
  function goOut() { if (!rooms.on) return false; $('.bigbus').hidden = true; fight.reset(); doors.close(); if (rooms.own || rooms.hall) home.left(); rooms.leave(); hud.classList.remove('inroom'); me.group.visible = !player.inCar; const q = nearestEdge(player.x, player.z, 60); if (q) { pointOn(q.e, q.s, tp); player.yaw = Math.atan2(tp.x - player.x, tp.z - player.z); camState.yaw = player.yaw + Math.PI; } camState.dist = 6; return true; }
  doorsW.goIn = goIn; doorsW.goOut = goOut; doorsW.fighting = () => !!fight.spar; doorsW.spar = (n) => rooms.sparring(Math.max(0, Math.min(2, n | 0)), fight, () => {});
  const hit = (k) => { if (story.talking || !wrap.hidden) return false; if (!onFoot()) { say(tl('Сначала выйдите из машины')); return false; } if (rooms.on && !fight.spar) { say(tl('Здесь не дерутся. Спарринг — на ринге спортзала.')); return false; } return fight.strike(k); };
  function stepRoom(dt, fwd, side) { // внутри: улица стоит, живут комната и сеть
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || joy.run, busy = me.striking || fight.me.down; if (fwd || side) home.moved(); const mv = rooms.step(dt, busy ? 0 : fwd, busy ? 0 : side, camState.yaw, run && !fight.active, !story.talking); rooms.drawFoe(dt); player.anim = simT < (player.until || 0) ? player.emote : home.sitting ? 'sit' : mv ? (run && !fight.active ? 'run' : 'walk') : 'idle'; me.legs?.(mv ? 0.1 : 1); { const h = handTick(); me.play(player.anim === 'idle' ? (rooms.dancing ? 'talk2' : h) : player.anim, 0.2); } me.look?.(null); { const q = !mv && rooms.sway?.(); if (mv && rooms.dancing) rooms.dance(0); me.group.position.set(rooms.A.x + (q ? q.x : 0), rooms.y() + (q ? q.y : 0), rooms.A.z); if (q) me.group.rotation.y += q.yaw * dt * 4; } me.group.rotation.y += angDiff(rooms.A.yaw, me.group.rotation.y) * Math.min(1, dt * 10); me.mixer.update(dt); if (rooms.spot === 'exit' && rooms.A.z > rooms.room.D / 2 - 0.42 && mv) home.exit(); else if (metro.on && metro.exiting() && mv) transit.out(metro.station);
  }
  function orbitTick(dt) { if (!orbit) return; orbit.sec -= dt; const a = (1 - orbit.sec / orbit.T) * 6.283, k = Math.min(1, Math.min(orbit.T - orbit.sec, orbit.sec) / 4), h = orbit.y + 4 + 68 * k * k * (3 - 2 * k), r = 34; if (orbit.sec <= 0) { orbit = null; camState.fix = null; return; } camState.fix = [orbit.x + Math.sin(a) * r, h, orbit.z + Math.cos(a) * r, orbit.x + Math.sin(a) * 420, orbit.y + 8, orbit.z + Math.cos(a) * 420]; }

  // ---- кадр ----
  const v3 = new THREE.Vector3(), clampV = (x, a) => Math.max(-a, Math.min(a, x)); let waterT = 0;
  const sp = () => carG.userData.spec, topV = () => carG.userData.spec.vmax * (1 + work.up.engine * 0.05);
  function stepCar(dt, thr, st) {
    const brake = keys.has('Space'); // ручной тормоз
    if (thr > 0) car.v += (car.v < 0 ? 14 * wx.grip : 6.4 * Math.min(1, 0.35 + wx.grip * 0.65) * carG.userData.spec.acc * (1 + work.up.engine * 0.09) * Math.max(0.12, 1 - Math.abs(car.v) / (topV() + 8))) * thr * dt; else if (thr < 0) car.v += (car.v > 0.2 ? -9.5 * (sp().brk || 1) * wx.grip * (1 + work.up.brakes * 0.15) : -4.5) * -thr * dt;
    if (brake) car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), 11 * wx.grip * dt); car.v -= car.v * (thr ? 0.012 : 0.16) * dt; if (!thr && Math.abs(car.v) < 0.25) car.v = 0; car.v = Math.max(-8, Math.min(topV(), car.v));
    const maxS = 0.62 * (1 + work.up.tires * 0.07) / (1 + Math.max(0, Math.abs(car.v) - 5) * 0.11); car.steer += (st * maxS - car.steer) * Math.min(1, dt * 7); { let w = (car.v / sp().base) * Math.tan(car.steer); if (sp().grip) { const m = (sp().grip * wx.grip) / Math.max(4, Math.abs(car.v)); w = Math.max(-m, Math.min(m, w)); } car.yaw -= w * dt; }
    const ox = car.x, oz = car.z, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw); car.x += fx * car.v * dt; car.z += fz * car.v * dt;
    let hit = false; if (!car.noHit) for (const f of [1.35, -1.35, 0]) { const c = { x: car.x + fx * f, z: car.z + fz * f }; if (collide(c, 0.95, car.y) || transit.block(c, 0.95)) { car.x = c.x - fx * f; car.z = c.z - fz * f; hit = true; } } // нос, корма, середина
    for (const t of [...traffic, ...transit.buses]) { let dx = car.x - t.x, dz = car.z - t.z; { const h = Math.max(0, (t.g.userData.spec.L - 4.6) / 2), ax = Math.sin(t.yaw), az = Math.cos(t.yaw), q = Math.max(-h, Math.min(h, dx * ax + dz * az)); dx -= ax * q; dz -= az * q; } const d = Math.hypot(dx, dz); if (d < 3.4 && d > 1e-3 && Math.abs(car.y - t.g.position.y) < 2.5) { car.x += (dx / d) * (3.4 - d); car.z += (dz / d) * (3.4 - d); t.v *= 0.2; hit = true; } }
    if (hit) { if (Math.abs(car.v) > 3) { car.bumps++; car.hitV = Math.abs(car.v); } const went = ((car.x - ox) * fx + (car.z - oz) * fz) / dt; car.v = Math.abs(went) < Math.abs(car.v) ? went * 0.9 : car.v * 0.9; }
    if ((!car.noHit && water(car.x, car.z)) || !inUzFast(car.x, car.z, ox, oz)) { const w = water(car.x, car.z); car.x = ox; car.z = oz; car.v *= -0.2; if (simT > waterT) { waterT = simT + 3; say(tl(w ? 'Дальше вода' : 'Граница Узбекистана — дальше дороги нет')); } }
    const s = (a, b) => surface(car.x + fx * a + fz * b, car.z + fz * a - fx * b, car.y), hf = s(1.4, 0), hb = s(-1.4, 0), hl = s(0, 0.8), hr = s(0, -0.8), gy = (hf + hb + hl + hr) / 4 + 0.1;
    if (car.y > gy + 0.35) { car.vy -= 14 * dt; car.y = Math.max(gy, car.y + car.vy * dt); } else { car.y += (gy - car.y) * Math.min(1, dt * 18); car.vy = 0; }
    car.pitch += (clampV(-Math.atan2(hf - hb, 2.8), 0.4) - car.pitch) * Math.min(1, dt * 10); car.roll += (clampV(Math.atan2(hl - hr, 1.6), 0.3) - car.roll) * Math.min(1, dt * 10);
    { const w = -angDiff(car.yaw, car.yaw0 ?? car.yaw) / Math.max(dt, 1e-3), a = (car.v - (car.v0 ?? car.v)) / Math.max(dt, 1e-3); car.yaw0 = car.yaw; car.v0 = car.v; autoLean(carG, clampV(a, 12), clampV(-w * car.v, 12), dt); const q = Math.abs(car.v) > 0.5 && Math.abs(car.v) < 15 && Math.abs(car.steer) > 0.14 ? Math.sign(car.steer) : navSide(); if (q) { car.sig = q; car.sigT = simT + 0.9; } else if (simT > (car.sigT || 0)) car.sig = 0; autoSignal(carG, fx.on ? 0 : car.sig || 0, simT); }
    const ud = carG.userData; for (const w of ud.wheels) w.rotation.x += (car.v * dt) / ud.wheelR; for (const w of ud.front) w.rotation.y = -car.steer; ud.brake.visible = brake || (thr < 0 && car.v > 0.2); player.x = car.x; player.y = car.y; player.z = car.z; player.yaw = car.yaw;
  }
  const navSide = () => { if (!nav?.steps || !player.inCar || Math.abs(car.v) > 25) return 0; const q = nav.steps.find((s) => s.s > nav.s - 6 && s.s < nav.s + 55); return !q ? 0 : /left|uturn/.test(q.type) ? -1 : /right/.test(q.type) ? 1 : 0; }; // навигатор ведёт к повороту — поворотник заранее
  let uzT = 0, uzOk = true; const inUzFast = (x, z, ox, oz) => { if (simT > uzT) { uzT = simT + 0.4; const now = inUz(x, z); if (!now && uzOk && !inUz(ox, oz)) return true; uzOk = now; return now; } return true; };
  function stepWalk(dt, fwd, side) {
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || joy.run, m = me.striking || fight.me.down ? 0 : Math.min(1, Math.hypot(fwd, side)) * (fight.me.block ? 0.45 : 1); me.legs?.(m > 0.05 ? 0.1 : 1);
    if (m > 0.05) { const a = camState.yaw + Math.PI, dx = Math.sin(a) * fwd - Math.cos(a) * side, dz = Math.cos(a) * fwd + Math.sin(a) * side, L = Math.hypot(dx, dz) || 1, sp = (run ? (doors.fed() ? 8.4 : 7) : doors.fed() ? 2.8 : 2.4) * m * dt, ox = player.x, oz = player.z; player.x += (dx / L) * sp; player.z += (dz / L) * sp; player.yaw = Math.atan2(dx, dz); collide(player, 0.35, player.y); transit.block(player, 0.3); const cx = player.x - car.x, cz = player.z - car.z, d = Math.hypot(cx, cz); if (d < 1.9 && d > 1e-3) { player.x += (cx / d) * (1.9 - d); player.z += (cz / d) * (1.9 - d); } if (water(player.x, player.z)) { player.x = ox; player.z = oz; } }
    const gy = surface(player.x, player.z, player.y) + 0.04; player.vy -= 14 * dt; player.y += player.vy * dt; player.ground = false; if (player.y <= gy || (player.vy <= 0 && player.y - gy < 0.3)) { player.y = gy; player.vy = 0; player.ground = true; }
    if (m > 0.05 && player.emote === 'sit') player.until = 0; player.anim = simT < (player.until || 0) ? player.emote : !player.ground ? 'jump' : m > 0.05 ? (run ? 'run' : 'walk') : 'idle'; { const h = handTick(); me.play(player.anim === 'idle' ? h : player.anim, 0.2); } me.mixer.update(dt); me.group.rotation.y += angDiff(player.yaw, me.group.rotation.y) * Math.min(1, dt * 10);
  }
  function step(dt, input) {
    simT += dt; if (loading) return;
    const fwd = clampV((keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + joy.y + (input?.throttle || 0), 1), side = clampV((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + joy.x + (input?.steer || 0), 1);
    const p0 = focus(); if (!air.on && !H.has(Math.floor(p0.x / HT), Math.floor(p0.z / HT))) return;
    if (rooms.on) { stepRoom(dt, story.talking ? 0 : fwd, story.talking ? 0 : side); live.tick(dt); crew.tick(dt); phone.tick(dt); doors.tick(dt); bank.tick(dt); faith.tick(dt); family.tick(dt); life.tick(dt); shops.tick(dt); moodTick(dt); transit.tick(dt); home.tick(dt); visits.tick(dt); fight.tick(dt, false); return; }
    if (player.inCar) stepCar(dt, crew.hold() || story.hold() || fx.hold() ? 0 : fwd, side); else if (balcony.on) balcony.step(dt, story.talking ? 0 : fwd, story.talking ? 0 : side, camState.yaw); else if (air.fly) air.stepFly(dt, story.talking ? 0 : fwd, story.talking ? 0 : side); else if (resort.skiing) resort.step(dt, story.talking ? 0 : fwd, story.talking ? 0 : side); else if (!riding()) stepWalk(dt, story.talking ? 0 : fwd, story.talking ? 0 : side); if (!loading) { transit.tick(dt); rail.tick(dt); resort.tick(dt); air.tick(dt); yards.tick(dt); } if (story.talking) camState.free = Math.max(camState.free, 0.2), car.v *= Math.exp(-dt * 6);
    const p = focus(); if (Math.abs(p.x - O.x) > 2048 || Math.abs(p.z - O.z) > 2048) rebase(p.x, p.z);
    live.tick(dt); crew.tick(dt); story.tick(dt); phone.tick(dt); people.tick(dt); if (player.inCar && (fight.foes.size || fight.me.on > 0) && !fight.cops.length && !fight.quarrel) fight.reset(); fight.tick(dt, true); fx.tick(dt); if (!loading) { home.tick(dt); addr.tick(dt); } visits.tick(dt); doors.tick(dt); bank.tick(dt); faith.tick(dt); family.tick(dt); life.tick(dt); shops.tick(dt); moodTick(dt); orbitTick(dt); if (!crew.race && !story.racing && !fx.on) rules.tick(dt); else while (traffic.length) dropCar(0); work.tick(dt); if (!air.high) tickTraffic(dt, p); else while (traffic.length) dropCar(0); if ((navT += dt) > 0.25) { navTick(navT); navT = 0; }
  }
  // ---- салон (big-cabin.mjs): вид 3, строится при первом включении ----
  let cabin = null; const ARROW = { left: -1.57, right: 1.57, 'slight-left': -0.7, 'slight-right': 0.7, uturn: 3.14 };
  function cabinInfo() {
    const d = new Date(), q = nav?.steps?.find((s) => s.s > nav.s + 4), far = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} ${tl('м')}` : `${(m / 1000).toFixed(1)} ${tl('км')}`);
    return { limit: edge?.sp || 0, street: $('.uzplace b').textContent, clock: live.on ? live.clock() : `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, mini, turn: q ? { a: ARROW[q.type] || 0, d: far(q.s - nav.s), left: far(nav.dist - nav.s) } : null };
  }
  // комната: своя сцена, тот же «объектив»
  // вид из окна: настоящая улица с этого места и этажа, снимок в текстуру
  const eye = new THREE.PerspectiveCamera(58, 1, 0.4, 100);
  function outlook(p, asp) {
    let yaw = p.yaw; if (yaw == null) { const q = nearestEdge(player.x, player.z, 90); if (!q) return null; pointOn(q.e, q.s, tp); yaw = Math.atan2(tp.x - player.x, tp.z - player.z); } const n = { low: 1024, mid: 1536, high: 2048 }[quality] || 1536, rt = new THREE.WebGLRenderTarget(n, Math.round(n / asp), { type: THREE.HalfFloatType, samples: quality === 'low' ? 0 : 4 }), x = player.x - O.x, z = player.z - O.z, y = H.at(player.x, player.z) + 1.7 + (Math.max(1, p.fl || 1) - 1) * 3.1, d = p.fl > 1 ? 0.6 : 0, down = p.fl > 1 ? Math.min(0.16, p.fl * 0.012) : 0;
    try { eye.far = camera.far; eye.aspect = farCam.aspect = asp; farCam.fov = eye.fov; eye.updateProjectionMatrix(); farCam.updateProjectionMatrix(); eye.position.set(x + Math.sin(yaw) * d, y, z + Math.cos(yaw) * d); eye.lookAt(eye.position.x + Math.sin(yaw) * 10, y - down * 10, eye.position.z + Math.cos(yaw) * 10); farCam.position.copy(eye.position); farCam.quaternion.copy(eye.quaternion); sky.position.copy(eye.position); stars.position.copy(eye.position); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(farScene, farCam); renderer.clearDepth(); renderer.render(scene, eye); return rt; } catch { rt.dispose(); return null; } finally { renderer.setRenderTarget(null); }
  }
  function drawRoom(dt) {
    rooms.view(camera, camState.yaw, camState.pitch, dt); me.group.visible = !rooms.cam.close; camera.near = 0.08; camera.fov = 62; camera.updateProjectionMatrix(); const ex = renderer.toneMappingExposure; renderer.toneMappingExposure = 0.92; if (camState.fix) { const f = camState.fix; camera.position.set(f[0], f[1], f[2]); camera.lookAt(f[3], f[4], f[5]); }
    renderer.info.reset(); lens.start(); renderer.shadowMap.autoUpdate = true; renderer.clear(); renderer.render(rooms.room.scene, camera); lens.finish(camera, { exposure: 0.92, bloom: 0.25, ao: 1, wet: 0, time: M.U.uTime.value }); renderer.setRenderTarget(null); renderer.toneMappingExposure = ex; camera.near = 0.5;
  }
  function drawScene(dt) {
    if (rooms.on) return drawRoom(dt);
    drawMark(dt); story.frame(); grass?.tick(focus());
    const p = focus(); carG.position.set(car.x - O.x, car.y + 0.055, car.z - O.z); carG.rotation.set(0, 0, 0); carG.rotateY(car.yaw); carG.rotateX(car.pitch); carG.rotateZ(car.roll); me.group.position.set(player.x - O.x, player.y + 0.02, player.z - O.z);
    if (camState.free > 0) camState.free -= dt; else if (player.inCar && Math.abs(car.v) > 1.5) camState.yaw += angDiff(car.yaw + (car.v < -1 ? 0 : Math.PI), camState.yaw) * Math.min(1, dt * (garage ? 7 : 2.6));
    { const q = camState.at; if (q) camState.target.set(q.x - O.x, surface(q.x, q.z, p.y + 3) + 1.2, q.z - O.z); else camState.target.lerp(v3.set(p.x - O.x, p.y + (player.inCar ? 1.5 : 1.55), p.z - O.z), 1 - Math.exp(-dt * 16)); }
    const seat = !camState.fix && (balcony.camera(camera, camState) || air.camera(camera, camState) || rail.camera(camera, camState, simT) || resort.camera(camera, camState, simT)), mode = seat ? 4 : player.inCar ? camState.mode : camState.mode === 2 ? 2 : 0;
    const inside = mode === 3; if (hud.classList.contains('incab') !== inside) hud.classList.toggle('incab', inside); if (inside) { cabin ??= createCabin({ renderer, envTex, mirror: quality !== 'low' }); cabin.set(carG.userData.auto, carG.userData.paint); cabin.pose(carG, camera, { dt, v: car.v, steer: car.steer, rel: angDiff(camState.yaw - Math.PI, car.yaw), pitch: -(camState.pitch - 0.24) * 1.2 - 0.09, fov: camera.aspect < 1 ? 74 : 62, night, rain: wx.now.rain, sun: SUN, info: cabinInfo }); }
    else if (mode === 1) { const a = camState.free > 0 ? camState.yaw + Math.PI : car.yaw; camera.position.set(p.x - O.x + Math.sin(car.yaw) * (garage ? 0.1 : 0.5), p.y + (garage ? 1.12 : 1.42), p.z - O.z + Math.cos(car.yaw) * (garage ? 0.1 : 0.5)); camera.lookAt(camera.position.x + Math.sin(a) * 10, camera.position.y - 0.25 - car.pitch * 10, camera.position.z + Math.cos(a) * 10); }
    else if (!seat) {
      const pitch = mode === 2 ? 1.25 : camState.pitch; let dist = (mode === 2 ? 70 : camState.dist) * (player.inCar ? 1 + Math.abs(car.v) / 90 : 1); const ux = Math.sin(camState.yaw) * Math.cos(pitch), uy = Math.sin(pitch), uz = Math.cos(camState.yaw) * Math.cos(pitch), T = camState.target;
      if (mode === 0) for (let d = 1.5; d <= dist; d += 0.75) { const x = T.x + O.x + ux * d, z = T.z + O.z + uz * d, y = T.y + uy * d; let bad = false; for (const s of grid.get(cell(x, z)) || []) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y < s.y + s.h + 0.3 && inRing(x, z, s.P) && !s.holes.some((h) => inRing(x, z, h))) { bad = true; break; } if (bad) { dist = Math.max(1.4, d - 0.9); break; } } // не прятаться за стеной дома
      camera.position.set(T.x + ux * dist, T.y + uy * dist, T.z + uz * dist); const gy = H.at(camera.position.x + O.x, camera.position.z + O.z) + 0.6; if (camera.position.y < gy) camera.position.y = gy; camera.lookAt(T);
    }
    if (camState.fix) { const f = camState.fix; camera.position.set(f[0] - O.x, f[1], f[2] - O.z); camera.lookAt(f[3] - O.x, f[4], f[5] - O.z); } // свободная камера для снимков
    carG.visible = mode !== 1 && !inside; { const a = air.on ? air.alt : 0; camera.far = Q.far + Math.min(12000, a * 1.6); scene.fog.density = look.fog / (1 + a / 900); } camera.near = seat && (balcony.on || rail.inside || resort.inside || air.inside) ? 0.12 : 0.5 + Math.min(4, (air.on ? air.alt : 0) / 200); if (inside) camera.fov = cabin.cam.fov; else camera.fov = resort.scope ? 13 : 58 + (player.inCar ? Math.min(12, Math.abs(car.v) * 0.25) : 0); camera.updateProjectionMatrix();
    if (shot.k && onFoot() && !camState.fix && !seat) { // снимает телефон в руке
      const a = camState.yaw, s = Math.sin(a), c = Math.cos(a), h = (me.top || 1.75) * (me.group.scale.y || 1) - 0.12, X = player.x - O.x, Y = player.y, Z = player.z - O.z;
      if (shot.k === 'self') { player.yaw = a; me.group.rotation.y = a; camera.position.set(X + s * 0.95 + c * 0.16, Y + h + 0.06, Z + c * 0.95 - s * 0.16); camera.lookAt(X, Y + h - 0.04, Z); camera.fov = 46; } else { const u = (camState.pitch - 0.24) * 1.2; camera.position.set(X - s * 0.3, Y + h, Z - c * 0.3); camera.lookAt(camera.position.x - s * 10, camera.position.y - Math.tan(Math.max(-1.2, Math.min(1.2, u))) * 10, camera.position.z - c * 10); camera.fov = 56 / shot.z; } camera.near = 0.15; camera.updateProjectionMatrix();
    }
    { const hid = shot.k === 'back' && onFoot() && !seat; if (hid) { me.group.visible = false; shot.hid = true; } else if (shot.hid) { shot.hid = false; me.group.visible = !player.inCar; } }
    v3.set(p.x - O.x, p.y, p.z - O.z); sun.target.position.copy(v3); sun.position.copy(v3).addScaledVector(SUN, 240); farCam.fov = camera.fov; farCam.aspect = camera.aspect; farCam.updateProjectionMatrix(); farCam.position.copy(camera.position); farCam.quaternion.copy(camera.quaternion); sky.position.copy(camera.position); stars.position.copy(camera.position);
    if (torch && !player.inCar) { head.visible = true; head.intensity = lens.on ? 40 : 130; const y = player.yaw; head.position.set(player.x - O.x + Math.sin(y) * 0.3, player.y + 1.35, player.z - O.z + Math.cos(y) * 0.3); head.target.position.set(player.x - O.x + Math.sin(y) * 9, player.y + 0.1, player.z - O.z + Math.cos(y) * 9); } else if (head.visible !== headB[0] || head.intensity !== headB[1]) { head.visible = headB[0]; head.intensity = headB[1]; }
    if (head.visible && !(torch && !player.inCar)) { head.position.set(car.x - O.x + Math.sin(car.yaw) * 1.8, car.y + 0.8, car.z - O.z + Math.cos(car.yaw) * 1.8); head.target.position.set(car.x - O.x + Math.sin(car.yaw) * 22, car.y, car.z - O.z + Math.cos(car.yaw) * 22); }
    renderer.info.reset(); if (inside) { renderer.shadowMap.autoUpdate = false; cabin.mirrors(scene, carG, dt); } poolMode(); wx.tick(dt, camera, O, night, inside, lens.on); { const snow = wx.now.snow > 0.5, bare = snow || live.winter; if (bare !== TG.bare) TG.season(bare); if (grass) grass.mesh.visible = !snow && !fx.on && focus().y < M.U.uLine.value - 60 && grass.ready; } lens.start(); renderer.clear(); renderer.shadowMap.autoUpdate = false; renderer.render(farScene, farCam); renderer.clearDepth(); renderer.shadowMap.autoUpdate = true; renderer.render(scene, camera); if (inside) cabin.draw(); lens.finish(camera, { exposure: look.exp, bloom: night ? 0.75 : 0.35, ao: inside ? 0 : 1, wet: inside ? 0 : wx.now.wet, time: M.U.uTime.value }); renderer.setRenderTarget(null);
  }
  let fresh = []; ask({ type: 'fresh' }).then((r) => { fresh = r.list; }).catch(() => {}); // настоящие новостройки: список для телефона
  const plain = (q) => String(q || '').toLowerCase().replace(/[^\p{L}\d]/gu, '');
  let place2 = '', hudT = 0, streamT = 0;
  function where(p) { let best = null, bd = 1e12; for (const q of PL) { const d = Math.hypot(q.x - p.x, q.z - p.z) - q.r; if (d < 0 && q.k * 1e6 + d < bd) { bd = q.k * 1e6 + d; best = q; } } if (best) return { place: best, near: null }; let nr = null, nd = 1e9; for (const q of PL) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < nd) { nd = d; nr = q; } } return { place: null, near: nr, km: nd / 1000 }; }
  let wh = null; function hudTick(force) {
    { const k = live.on ? `🕒 ${live.clock()} ${live.short()}` : ''; if (k !== nowKey) { nowKey = k; $('.bignow').textContent = k; } }
    const p = focus(), n = nearestEdge(p.x, p.z, 30); edge = n && n.d < n.e.hw + 6 ? n.e : null; if (force || !wh || Math.hypot(wh.x - p.x, wh.z - p.z) > 60) wh = { ...where(p), x: p.x, z: p.z };
    const town = wh.place ? nm(wh.place.n) : wh.near ? `${nm(wh.near.n)} · ${wh.km.toFixed(wh.km < 10 ? 1 : 0)} ${tl('км')}` : '', hs = !player.inCar && !loading ? addr.near(p.x, p.z, 26) : null, sn = nm(edge?.name), same = hs && edge?.name && [].concat(edge.name).some((q) => plain(q) === plain(hs.s)), st = hs ? (same ? `${sn}, ${hs.n}` : addr.text(hs)) : sn, key = town + '|' + st; if (key !== place2) { place2 = key; $('.uzplace b').textContent = st || town; $('.uzplace small').textContent = st ? town : ''; }
    const sp = $('.uzspeed'), kmh = Math.round(Math.abs(car.v) * 3.6), lim = $('.biglim'); sp.hidden = !player.inCar; sp.textContent = `${kmh} ${tl('км/ч')}`; lim.hidden = !player.inCar || !edge?.sp || fx.on; if (edge) { lim.textContent = edge.sp; lim.classList.toggle('over', kmh > edge.sp + 5); }
    let sg = null; if (n && edge && player.inCar) { const dir = edge.one ? 1 : Math.cos(p.yaw - (pointOn(edge, n.s, tp), Math.atan2(tp.dx, tp.dz))) > 0 ? 1 : -1; for (const st of edge.stops) { const d = (st.s - n.s) * dir; if (st.dir === dir && d > -3 && d < 140 && (!sg || d < sg.d)) sg = { d, ...signal(st.id, st.ph, clock()) }; } } // светофор впереди
    hud.classList.toggle('onfoot', onFoot() && !(rooms.on && !fight.spar)); $('.bigpart').hidden = !fight.nearQuarrel; api.sig = sg; const sb = $('.bigsig'); sb.hidden = !sg; if (sg) { sb.dataset.c = sg.c; sb.querySelector('b').textContent = Math.ceil(sg.left); }
    const cm = rules.camera, cb = $('.bigcam'); cb.hidden = !cm; if (cm) { cb.querySelector('b').textContent = `${Math.max(10, Math.round(cm.d / 10) * 10)} ${tl('м')}`; cb.classList.toggle('over', kmh > cm.limit + 10); } placeCams(); const jb = $('.bigjob'), jl = work.line(); if (jb.textContent !== jl) jb.textContent = jl; const goalT = story.goal(), sb2 = $('.bigstory'), tr = story.far; sb2.hidden = !goalT; if (sb2.firstChild.textContent !== goalT) sb2.firstChild.textContent = goalT; sb2.lastChild.hidden = !tr; if (tr) sb2.lastChild.textContent = '🚆 ' + tr; $('.uzmsg').style.top = nav ? `${$('.bignav').offsetTop + $('.bignav').offsetHeight + 10}px` : ''; const nc = crew.ride ? null : crew.nearCar(), sit = $('.bigsit'), sl = crew.ride ? `💺 ${crew.ride.handle} · ${tl('Выйти (G)')}` : nc ? `${nc.bt ? '🚤' : '🚗'} ${tl('Сесть к')} ${nc.handle} (G)` : ''; sit.hidden = !sl; if (sit.textContent !== sl) sit.textContent = sl; drawMini();
  }
  function resize() { const w = container.clientWidth || 800, h = container.clientHeight || 500; renderer.setSize(w, h); camera.aspect = w / h; if (!wrap.hidden) drawMap(); }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  let last = performance.now(), slow = 0, frames = 0, fps = 0, fpsT = 0, shown = false;
  function loop(now) {
    if (!running) return; requestAnimationFrame(loop); if (!visible()) { last = now; wx.hush(); return; }
    const real = Math.max(0, (now - last) / 1000), dt = Math.min(0.05, real); last = now; M.U.uTime.value = (now / 1000) % 1000; step(dt); streamT -= dt; if (streamT <= 0) { streamT = 0.25; if (!loading) streaming(focus()); } hudT -= dt; if (hudT <= 0 && !loading) { hudT = 0.2; hudTick(); tickSignals(); }
    if (wrap.hidden) drawScene(dt); shown = true; frames++; fpsT += real;
    if (fpsT >= 2) { fps = frames / fpsT; frames = fpsT = 0; if (!loading && wrap.hidden && !opts.fixed) { slow = fps < 26 ? slow + 1 : 0; if (slow >= 1 && lens.on && fps < 20) { slow = 0; if (lens.ao) lens.ao = false; else lens.on = false; } else if (slow >= 2 && ratio > 0.7) { slow = 0; ratio = Math.max(0.7, ratio * 0.82); renderer.setPixelRatio(ratio); resize(); } else if (slow >= 3 && Q.det > 520) { slow = 0; Q.det -= 180; Q.traffic = Math.max(6, Q.traffic - 4); Q.people = Math.max(12, Math.round(Q.people * 0.8)); } } } // медленно — проще картинка
  }

  function dispose() {
    running = false; heroes.stop(); globalThis.speechSynthesis?.cancel(); container.parentElement?.classList.remove('bigmapon', 'bignavon'); trip++; worker.terminate(); ro.disconnect(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', clearKeys); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); window.removeEventListener('pointermove', onDrag); clearTimeout(msgT);
    faith.dispose(); life.dispose(); balcony.dispose(); addr.dispose(); marks.dispose(); for (const o of [...objs]) drop(o); traffic.length = 0; TG.dispose(); Object.values(PG).forEach((g) => g.dispose()); [armG, poleG, lampG, poolG, sigG, boxG, bulbG, starG].forEach((g) => g.dispose()); grass?.dispose(); wx.dispose(); SKYD.dispose(); lens.dispose(); disposePhotos(); envTex.dispose(); carEnv.dispose(); people.clear(); disposeFolk(); cabin?.dispose(); inner.dispose(); transit.dispose(); rail.dispose(); air.dispose(); resort.dispose(); yards.dispose(); visits.dispose(); home.dispose(); phone.dispose(); fx.dispose(); story.dispose(); crew.dispose(); audio?.close(); [camG, beamG, ringG].forEach((q) => q.dispose()); renderer.dispose(); renderer.domElement.remove(); hud.remove();
  }
  // часы дня: day — день, eve — золотой вечер, night — ночь
  const relight = (e) => { scene.environment = farScene.environment = e; setAutoEnv(e); };
  SKYD.onEnv((e) => { if (running) relight(e); });
  function setDay(k) { if (!['day', 'eve', 'night'].includes(k)) return false; DAYS.now = null; return light(k, lookOf(k, wx.kind)); }
  function light(k, lk) {
    day = k; look = DAYS[lk]; night = k === 'night'; const on = night, dusk = k === 'eve', dim = !on && !!WX[wx.kind].haze && wx.kind !== 'cloud', dk = look.dark ?? (on ? 1 : dusk ? 0.35 : 0), lampOn = on || dk > 0.55; relight(SKYD.set(lk));
    marks.night(on); M.U.uNight.value = on ? 1 : look.dark ?? (dusk ? 0.3 : 0); M.lamp.emissiveIntensity = lampOn ? 5 : dusk ? 2.5 : 0; const beam = lampOn || (dusk && dim); M.pool.visible = lampOn; for (const T of detail.values()) if (T.board) T.board.material.emissiveIntensity = lampOn ? 0.85 : 0; stars.visible = on && !look.over; headB[0] = beam; headB[1] = beam ? (lens.on ? 130 : 420) : 0; head.visible = beam; head.intensity = headB[1]; setAutoLights(lampOn || dim, lampOn); farScene.fog.far = look.fog > 0.0005 ? Math.min(70000, 4.2 / look.fog) : 70000; farScene.fog.near = look.fog > 0.0005 ? -200 : -9000;
    scene.fog.color.set(look.haze); farScene.fog.color.set(look.haze); scene.fog.density = look.fog; renderer.toneMappingExposure = look.exp; sunDir(look, SUN); lights[1].d.position.copy(SUN);
    for (const l of lights) { l.d.intensity = look.sunK; l.d.color.set(look.sun); l.h.color.set(look.hemi[0]); l.h.groundColor.set(look.hemi[1]); l.h.intensity = look.hemi[2]; } return true;
  }
  // свет фонаря на дороге: в «объективе» он умножает цвет асфальта — разметка и плитка остаются видны
  function poolMode() { const p = M.pool, hi = lens.on; if (p.userData.hi === hi) return; p.userData.hi = hi; p.blending = hi ? THREE.CustomBlending : THREE.AdditiveBlending; p.blendSrc = THREE.DstColorFactor; p.blendDst = THREE.OneFactor; p.blendSrcAlpha = THREE.ZeroFactor; p.blendDstAlpha = THREE.OneFactor; p.color.setScalar(hi ? 6.5 : 1); p.needsUpdate = true; }
  // погода: меняет небо и свет сразу, мокрое и снег — постепенно
  function setWeather(k, instant) { if (!wx.set(k, instant)) return false; if (!live.on) setDay(day); return true; }
  // «как в жизни» (big-now.mjs): солнце по часам, погода города, где стоит герой
  const live = createNow({ place: () => { const p = focus(); return PR.inv(p.x, p.z); }, height: () => focus().y, kind: () => wx.kind, running: () => running, say, t: tl, apply: (d) => { DAYS.now = d; light(d.k, 'now'); }, weather: (k) => wx.set(k, !shown || loading), changed: () => { nowKey = ''; opts.onNow?.(); } }); let nowKey = '';
  const byHand = () => { if (live.on) live.stop(); };
  async function realWeather() { return live.start(true); }
  function setNight(on) { byHand(); setDay(on ? 'night' : 'day'); }
  function storyNight(on) { if (!live.on) return setDay(on ? 'night' : 'day'); live.hold(on); if (on) setDay('night'); }
  const api = {
    big: true, dispose, say, toggleCar, toggleView, toggleMap, setNight, setDay: (k) => (byHand(), setDay(k)), now: live, day: () => day, lens, grass, teleport, setWeather: (k) => (typeof k === 'string' ? (byHand(), setWeather(k)) : false), realWeather, weather: () => wx.kind, wx, setQuality() {},
    ll: (lat, lon) => PR.fwd(lat, lon), teleportLL(lat, lon, reach) { return teleport(...PR.fwd(lat, lon), reach); }, areas: () => D.areas.map((a) => ({ id: a.id, title: a.title, spots: (a.spots || []).map((q) => ({ name: nm(q), x: q[2], z: q[3] })), buildings: a.buildings, made: a.made || 0, km2: Math.round((a.tiles * DT * DT) / 1e5) / 10 })),
    visit, marks, addr, famous: () => PLACES.map((q) => ({ id: q.id, name: nm(q.n), city: nm(q.city) })), goArea(id) { const a = D.areas.find((q) => q.id === id); return a ? teleport((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2) : false; },
    cities: () => cities.map((c) => ({ name: nm(c.n), key: c.n[0], x: c.x, z: c.z, real: D.areas.some((a) => c.x > a.x0 && c.x < a.x1 && c.z > a.z0 && c.z < a.z1) })), travel(key) { const c = cities.find((q) => q.n[0] === key); if (!c) return false; say('🚗 ' + nm(c.n)); return teleport(c.x, c.z, 30000); },
    joystick(x, y, run) { joy.x = x; joy.y = y; joy.run = !!run; }, jump() { if (player.ground && !player.inCar && !rooms.on) { player.vy = 5; player.ground = false; } }, horn() { if (!player.inCar) return false; beep(0.5, 380); crew.sendEmote('horn'); return true; }, emote(k) { if (player.inCar || riding()) return; crew.sendEmote(k); player.emote = k; player.until = simT + 2.2; if (k === 'wave' && !rooms.on) people.greet(player); },
    snapshot(rect) { drawScene(0); const E = renderer.domElement; if (!rect?.width) return E.toDataURL('image/jpeg', 0.9); // кадр видоискателя
      const b = E.getBoundingClientRect(), k = E.width / b.width, W = Math.max(720, Math.round(rect.width * k)), c = document.createElement('canvas'); c.width = W; c.height = Math.round((W * rect.height) / rect.width); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(E, (rect.left - b.left) * k, (rect.top - b.top) * k, rect.width * k, rect.height * k, 0, 0, W, c.height); return c.toDataURL('image/jpeg', 0.9); },
    simulate(t, input) { for (let k = 0; k < t; k += 1 / 60) step(1 / 60, input); if (!loading) streaming(focus()); hudTick(); tickSignals(); return api.state(); }, route: setRoute, stopNav, rules, bank, faith, family, life, shops, work, story, phone, voices: heroes, formula: fx, doors, rooms, metro, transit, rail, resort, air, yards, home, balcony, visits, fight, goIn, goOut, hit, tr: tl, setVoices, voiceLang: lang, planRace, race: () => crew.race, raceSet(v, slot, send) { if (v.circuit && v.state !== 'done') fx.net(v.circuit); if (!crew.race && v.pts) { if (work.kind) work.stop(); story.stop(); if (rules.exam) rules.stopExam(); crew.unfollow(); } crew.raceSet(v, slot, send); }, raceEnd: crew.raceEnd, peers: crew.list, peerJoin: crew.join, peerLeave: crew.leave, peerMove: (id, d) => { crew.moved(id, d); if (d.wr != null) visits.wear(id, d.wr); }, peerSay: (id, x) => (id !== 'me' && visits.say(id, x)) || crew.say(id, x), peerEmote: (id, k) => visits.emote(id, k) || crew.emote(id, k), clearPeers: crew.clear, onMove: crew.onMove, onEmote: crew.onEmote, setMe: crew.setMe, meet: crew.meet, follow: crew.follow, unfollow: crew.unfollow, following: () => crew.following, sit: crew.sit, sitOut: crew.exit, boatRace: (id) => resort.boats.course(id), canBoatRace: () => !!(resort.boats.on || resort.boats.near()),
    raceSpots() { const p = focus(); return D.areas.flatMap((a) => a.spots || []).map((q) => ({ title: nm(q), x: q[2], z: q[3], d: Math.hypot(q[2] - p.x, q[3] - p.z) })).filter((q) => q.d > 700 && q.d < 9000).sort((a, b) => a.d - b.d).slice(0, 8); }, setCar, myCar: () => ({ id: carG.userData.auto, color: carG.userData.paint }), search: async (q) => { await search(q); return found; }, setClock(t) { clockShift = t - Date.now() / 1000; },
    state() { const p = focus(), T = [...detail.values()].filter((t) => t.state === 2), [lat, lon] = PR.inv(p.x, p.z); return { loaded: shown && !loading, x: p.x, y: p.y, z: p.z, lat, lon, ground: H.at(p.x, p.z), yaw: p.yaw, inCar: player.inCar, speed: Math.abs(car.v) * 3.6, bumps: car.bumps, street: edge?.name || null, limit: edge?.sp || 0, off: nearestEdge(p.x, p.z, 80)?.d ?? null, tiles: T.length, buildings: T.reduce((s, t) => s + t.nB, 0), trees: T.reduce((s, t) => s + t.nTrees, 0), traffic: traffic.map((t) => ({ x: t.x, z: t.z, v: t.v })), waiting: inFlight(), quality, ratio, fps, night, map: !wrap.hidden, view: camState.mode, signal: api.sig ? { ...api.sig } : null, nav: nav ? { s: nav.s, dist: nav.dist, time: nav.time, off: nav.off, title: nav.title, steps: nav.steps, next: nav.steps.find((q) => q.s > nav.s + 4) } : null, origin: { ...O }, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, place: $('.uzplace b').textContent, town: $('.uzplace small').textContent }; },
    debug: { H, get cabin() { return cabin; }, get guest() { return guest && { x: mark.gx, z: mark.gz }; }, crew, people, traffic, signal, navPoint: (s) => { let i = 1; while (i < nav.S.length - 1 && nav.S[i] < s) i++; const a = nav.pts[i - 1], b = nav.pts[i], t = (s - nav.S[i - 1]) / (nav.S[i] - nav.S[i - 1] || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }, navJump: (s) => { nav.s = s; nav.i = Math.max(1, nav.S.findIndex((q) => q >= s)); }, car, player, camState, detail, region, surface, nearestEdge, allEdges, solidAt, scene, camera, O },
  };
  setDay('day');
  try {
    const at = opts.at; await (at && Number.isFinite(at.x) && Number.isFinite(at.z) && inUz(at.x, at.z) ? teleport(at.x, at.z, 30000, at.yaw) : teleport(...PR.fwd(41.3137, 69.2487)));
    if (!running) return api; if (opts.real) live.start();
  } catch (e) { dispose(); throw e; }
  requestAnimationFrame((t) => { last = t; loop(t); }); say(tl('Настоящие улицы, масштаб 1:1. W — газ, A/D — руль, F — выйти, M — карта, C — вид.'));
  return api;
}
