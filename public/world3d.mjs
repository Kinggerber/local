// 3D: аватар по интересам и комнаты интересов на three.js (лежит в /vendor/three, без внешних загрузок).
import * as THREE from './vendor/three/three.module.min.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...o });
// Материалы аватара: кожа с мягким блеском, ткань с ворсом, глянцевые глаза, волосы с отливом
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color('#ffffff'), k);
const skinMat = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.52, metalness: 0, sheen: 0.35, sheenRoughness: 0.6, sheenColor: lighten(c, 0.35), clearcoat: 0.08, clearcoatRoughness: 0.6 });
const clothMat = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.88, metalness: 0, sheen: 0.6, sheenRoughness: 0.8, sheenColor: lighten(c, 0.25) });
const hairMat = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.05, sheen: 1, sheenRoughness: 0.35, sheenColor: lighten(c, 0.45) });
const glossMat = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
// губы: тон кожи, чуть темнее и краснее
const lipColor = (c) => '#' + new THREE.Color(c).lerp(new THREE.Color('#9b2c3a'), 0.42).multiplyScalar(0.92).getHexString();
// Окружение для отражений (одно на рендерер): «студия» из RoomEnvironment
const envCache = new WeakMap();
function studioEnv(renderer) {
  if (!envCache.has(renderer)) { const pm = new THREE.PMREMGenerator(renderer); envCache.set(renderer, pm.fromScene(new RoomEnvironment(renderer), 0.04).texture); pm.dispose(); }
  return envCache.get(renderer);
}
// Лицо с фото: круглый снимок с мягким краем, натянутый на переднюю часть головы
function faceTexture(img) {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, n, n);
  // оставляем только овал лица (тот же, что при кадрировании: 0,6 × 0,8 кадра) с мягким краем — без волос и фона
  g.globalCompositeOperation = 'destination-in';
  g.save(); g.translate(n / 2, n * 0.5); g.scale(1, 0.4 / 0.3);
  const rg = g.createRadialGradient(0, 0, n * 0.22, 0, 0, n * 0.3);
  rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(-n, -n, 2 * n, 2 * n); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const glow = (color, intensity = 1.2) => mat(color, { emissive: color, emissiveIntensity: intensity });
function mesh(geo, material, [x = 0, y = 0, z = 0] = [], parent = null) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 24) => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r, ws = 24, hs = 16) => new THREE.SphereGeometry(r, ws, hs);
// надпись или картинка на плоскости
function textTexture(lines, { w = 512, h = 256, bg = '#0f172a', fg = '#f8fafc', accent = '#38bdf8', size = 40, emoji = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (emoji) { g.font = `${h * 0.7}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, w / 2, h / 2 + 8); }
  g.textAlign = 'left'; g.textBaseline = 'top';
  lines.map((x) => (globalThis.I18N ? globalThis.I18N.t(x) : x)).forEach((line, i) => { g.fillStyle = i === 0 ? accent : fg; g.font = `${i === 0 ? 'bold ' : ''}${i === 0 ? size : size * 0.8}px system-ui, sans-serif`; g.fillText(line, 24, 20 + i * size * 1.15); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function board(lines, [x, y, z], ry = 0, parent, opts = {}) {
  const g = new THREE.Group();
  mesh(box(3.2, 1.7, 0.1), mat('#111827'), [0, 0, -0.06], g);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({ map: textTexture(lines, opts) }));
  g.add(plane);
  g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(1.5);
  parent.add(g);
  return g;
}

// адрес лица с фото для аватара, если владелец включил «лицо на 3D»
export const faceOf = (av) => (av?.photo?.face3d && av.handle ? `/api/3d/photo/${encodeURIComponent(av.handle)}?v=${av.photo.v}` : null);

// ---------- аватар ----------
export function createAvatar(cfg, { aura = null, faceUrl = null } = {}) {
  const root = new THREE.Group();
  const skin = skinMat(cfg.skin), top = clothMat(cfg.top), bottom = clothMat(cfg.bottom), shoes = mat(cfg.shoes, { roughness: 0.3, metalness: 0.05 });
  const sole = mat('#f8fafc', { roughness: 0.7 });
  const body = new THREE.Group(); root.add(body);
  // ноги на шарнирах в бёдрах: бедро, голень, кроссовок с подошвой
  const legs = [-0.12, 0.12].map((x) => {
    const hip = new THREE.Group(); hip.position.set(x, 0.92, 0); body.add(hip);
    mesh(new THREE.CapsuleGeometry(0.105, 0.34, 8, 20), bottom, [0, -0.2, 0], hip);
    mesh(new THREE.CapsuleGeometry(0.088, 0.36, 8, 20), bottom, [0, -0.6, 0], hip);
    const shoe = mesh(new THREE.CapsuleGeometry(0.075, 0.16, 8, 16), shoes, [0, -0.85, 0.06], hip); shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.15, 1, 0.8);
    const s2 = mesh(box(0.15, 0.03, 0.3), sole, [0, -0.905, 0.06], hip); s2.castShadow = false;
    return hip;
  });
  // туловище одной гладкой поверхностью (профиль вращения): талия, грудь, плечи, шея; таз — в цвете низа
  const lathe = (pts, m, sz) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48); const o = mesh(g, m, [0, 0, 0], body); o.scale.z = sz; return o; };
  lathe([[0, 0.95], [0.172, 0.95], [0.178, 1.04], [0.19, 1.14], [0.212, 1.28], [0.226, 1.4], [0.214, 1.48], [0.165, 1.545], [0.09, 1.585], [0.06, 1.6], [0, 1.6]], top, 0.68);
  lathe([[0, 0.82], [0.12, 0.82], [0.166, 0.87], [0.174, 0.93], [0.172, 1.0], [0, 1.0]], bottom, 0.68);
  for (const x of [-0.245, 0.245]) mesh(sph(0.078, 24, 16), top, [x, 1.475, 0], body);
  const collar = mesh(new THREE.TorusGeometry(0.068, 0.016, 10, 28), top, [0, 1.6, 0], body); collar.rotation.x = Math.PI / 2;
  const belt = mesh(new THREE.TorusGeometry(0.182, 0.013, 8, 48), mat('#111827', { roughness: 0.35, metalness: 0.2 }), [0, 0.985, 0], body); belt.rotation.x = Math.PI / 2; belt.scale.y = 0.72;
  // руки на шарнирах в плечах: плечо, предплечье, кисть с большим пальцем
  const arms = [-1, 1].map((side) => {
    const sh = new THREE.Group(); sh.position.set(side * 0.31, 1.49, 0); body.add(sh);
    mesh(new THREE.CapsuleGeometry(0.075, 0.2, 8, 16), top, [0, -0.13, 0], sh);
    mesh(new THREE.CapsuleGeometry(0.062, 0.2, 8, 16), skin, [0, -0.36, 0.005], sh);
    const hand = mesh(new THREE.CapsuleGeometry(0.05, 0.06, 8, 16), skin, [0, -0.53, 0.01], sh); hand.scale.set(1, 1, 0.62);
    const thumb = mesh(new THREE.CapsuleGeometry(0.018, 0.04, 6, 10), skin, [side * -0.035, -0.5, 0.035], sh); thumb.rotation.z = side * 0.5;
    return sh;
  });
  // голова: череп чуть вытянут, челюсть, нос, уши
  const head = new THREE.Group(); head.position.set(0, 1.86, 0); body.add(head);
  mesh(cyl(0.065, 0.075, 0.14, 24), skin, [0, -0.2, 0], head);
  const skull = new THREE.Group(); skull.scale.set(0.93, 1.08, 0.98); head.add(skull);
  // череп: книзу сужается к подбородку
  const headGeo = sph(0.23, 64, 48), hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) { const y = hp.getY(i); if (y < 0) { const k = -y / 0.23; hp.setX(i, hp.getX(i) * (1 - 0.24 * k ** 1.6)); hp.setZ(i, hp.getZ(i) * (1 - 0.06 * k) + 0.012 * k); } }
  headGeo.computeVertexNormals();
  mesh(headGeo, skin, [0, 0, 0], skull);
  const features = new THREE.Group(); skull.add(features); // черты лица; при лице с фото их заменяет снимок
  const nose = mesh(new THREE.CapsuleGeometry(0.026, 0.028, 8, 16), skin, [0, -0.025, 0.222], features); nose.rotation.x = 0.55; nose.scale.set(1.05, 1, 0.9);
  for (const x of [-0.019, 0.019]) mesh(sph(0.016, 12, 10), skin, [x, -0.047, 0.214], features);
  for (const x of [-0.226, 0.226]) { const ear = mesh(sph(0.05, 20, 14), skin, [x, -0.005, -0.01], skull); ear.scale.set(0.38, 1, 0.68); }
  const white = glossMat('#f8fafc'), iris = glossMat(cfg.eyes), pupil = mat('#050505', { roughness: 0.2 });
  const hl = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const browM = hairMat(cfg.hairColor === '#ffffff' ? '#d1d5db' : cfg.hairColor);
  for (const x of [-0.077, 0.077]) {
    const eye = new THREE.Group(); eye.position.set(x, 0.035, 0.198); features.add(eye);
    mesh(sph(0.036, 24, 16), white, [0, 0, 0], eye).scale.set(1, 0.8, 0.7);
    mesh(sph(0.021, 20, 14), iris, [0, 0, 0.019], eye).scale.z = 0.5;
    mesh(sph(0.011, 14, 10), pupil, [0, 0, 0.026], eye).scale.z = 0.4;
    const h = mesh(sph(0.004, 8, 6), hl, [0.007, 0.007, 0.03], eye); h.castShadow = false;
    const brow = mesh(new THREE.CapsuleGeometry(0.008, 0.055, 4, 8), browM, [x * 1.02, 0.083, 0.214], features);
    brow.rotation.z = Math.PI / 2 + (x < 0 ? 0.1 : -0.1); brow.rotation.y = x < 0 ? -0.3 : 0.3;
  }
  const lips = mesh(new THREE.TorusGeometry(0.045, 0.011, 10, 24, Math.PI), mat(lipColor(cfg.skin), { roughness: 0.4 }), [0, -0.092, 0.2], features);
  lips.rotation.z = Math.PI; lips.scale.set(1, 0.55, 1);
  if (faceUrl) {
    // лицо с фото: часть сферы спереди головы, снимок с мягким краем поверх кожи
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.2335, 48, 32, Math.PI * 0.5 - 0.95, 1.9, Math.PI * 0.5 - 0.92, 1.84),
      new THREE.MeshPhysicalMaterial({ transparent: true, roughness: 0.55, sheen: 0.2, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0 }));
    patch.position.z = 0.003; patch.castShadow = false;
    skull.add(patch);
    const apply = (image) => { patch.material.map = faceTexture(image); patch.material.opacity = 1; patch.material.needsUpdate = true; features.visible = false; }; // глаза, нос и губы — уже на фото
    if (typeof faceUrl === 'string') new THREE.TextureLoader().load(faceUrl, (tex) => { apply(tex.image); tex.dispose(); });
    else apply(faceUrl); // уже загруженная картинка (портреты)
  }
  // волосы
  const hairM = hairMat(cfg.hairColor);
  const cap = (s = 1.06) => { const m = mesh(new THREE.SphereGeometry(0.235 * s, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), hairM, [0, 0.02, -0.015], skull); m.rotation.x = -0.42; return m; }; // линия роста волос открывает лоб и брови
  if (cfg.hair === 'short') { cap(); for (const x of [-0.2, 0.2]) mesh(box(0.05, 0.12, 0.12), hairM, [x, 0.02, -0.02], skull); }
  if (cfg.hair === 'long') { cap(); const back = mesh(new THREE.CapsuleGeometry(0.17, 0.32, 8, 20), hairM, [0, -0.17, -0.12], skull); back.scale.set(1.25, 1, 0.55); for (const x of [-0.2, 0.2]) mesh(new THREE.CapsuleGeometry(0.05, 0.3, 6, 12), hairM, [x, -0.12, 0.02], skull); }
  if (cfg.hair === 'bun') { cap(); mesh(sph(0.1, 24, 16), hairM, [0, 0.24, -0.1], skull); }
  if (cfg.hair === 'curly') for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2 * 1.6, r = 0.15 + (i % 3) * 0.03; mesh(sph(0.06, 16, 12), hairM, [Math.cos(a) * r, 0.12 + (i % 4) * 0.035, Math.sin(a) * r - 0.04], skull); }
  if (cfg.hair === 'cap') { cap(1.08).material = top; const brim = mesh(cyl(0.17, 0.17, 0.02), top, [0, 0.07, 0.2], skull); brim.scale.z = 0.7; }

  // аксессуары по интересам
  const extra = { bob: [] };
  const handR = arms[1], handL = arms[0];
  const A = {
    running: () => { const band = mesh(new THREE.TorusGeometry(0.235, 0.025, 8, 32), mat('#ef4444'), [0, 0.08, 0], head); band.rotation.x = Math.PI / 2; shoes.emissive = new THREE.Color(cfg.shoes); shoes.emissiveIntensity = 0.35; },
    swimming: () => { for (const x of [-0.077, 0.077]) mesh(new THREE.TorusGeometry(0.045, 0.013, 8, 20), mat('#0ea5e9', { roughness: 0.2 }), [x, 0.035, 0.215], head); const c = mesh(new THREE.SphereGeometry(0.25, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat('#2563eb', { roughness: 0.25 }), [0, 0.03, 0], head); c.scale.set(0.95, 1.1, 1); },
    triathlon: () => { mesh(cyl(0.07, 0.07, 0.02), glow('#f59e0b', 0.4), [0, 1.18, 0.21], body).rotation.x = Math.PI / 2; mesh(box(0.04, 0.3, 0.01), mat('#2563eb'), [0, 1.36, 0.2], body); },
    cycling: () => { const h = mesh(new THREE.SphereGeometry(0.26, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('#facc15'), [0, 0.03, -0.02], head); h.scale.set(1, 1, 1.25); },
    football: () => mesh(new THREE.IcosahedronGeometry(0.13, 1), mat('#f8fafc', { flatShading: true }), [0.35, 0.13, 0.35], root),
    f1: () => { mesh(sph(0.3), mat('#dc2626', { metalness: 0.3, roughness: 0.3 }), [0, 0.02, 0], head); const v = mesh(box(0.34, 0.1, 0.1), mat('#0f172a', { metalness: 0.6, roughness: 0.1 }), [0, 0.03, 0.25], head); v.rotation.x = -0.1; },
    fitness: () => { const g = new THREE.Group(); g.position.set(0, -0.58, 0.05); handR.add(g); mesh(cyl(0.02, 0.02, 0.32), mat('#9ca3af'), [0, 0, 0], g).rotation.z = Math.PI / 2; for (const x of [-0.16, 0.16]) mesh(cyl(0.07, 0.07, 0.06), mat('#111827'), [x, 0, 0], g).rotation.z = Math.PI / 2; },
    yoga: () => mesh(box(0.7, 0.02, 1.6), mat('#a855f7'), [0, 0.01, 0], root),
    hiking: () => { mesh(box(0.38, 0.5, 0.2), mat('#15803d'), [0, 1.2, -0.3], body); mesh(box(0.3, 0.12, 0.05), mat('#166534'), [0, 1.08, -0.42], body); },
    chess: () => { const g = new THREE.Group(); g.position.set(-0.55, 0, 0.3); root.add(g); mesh(cyl(0.1, 0.13, 0.08), mat('#111827'), [0, 0.04, 0], g); mesh(cyl(0.05, 0.08, 0.25), mat('#111827'), [0, 0.2, 0], g); const k = mesh(box(0.09, 0.18, 0.16), mat('#111827'), [0, 0.38, 0.03], g); k.rotation.x = -0.4; },
    games: () => { const g = mesh(box(0.26, 0.05, 0.13), mat('#1f2937'), [0, -0.6, 0.12], handR); for (const x of [-0.08, 0.08]) mesh(sph(0.025), glow(x < 0 ? '#22d3ee' : '#f472b6'), [x, 0.035, 0], g); },
    music: () => { const band = mesh(new THREE.TorusGeometry(0.255, 0.018, 8, 32, Math.PI), mat('#111827', { roughness: 0.35 }), [0, 0.02, 0], head); band.scale.y = 1.12; /* дуга от уха до уха через макушку */ for (const x of [-0.245, 0.245]) mesh(cyl(0.075, 0.075, 0.06, 32), glow('#a855f7', 0.5), [x, 0, 0], head).rotation.z = Math.PI / 2; },
    cinema: () => { const g = new THREE.Group(); g.position.set(0, -0.6, 0.08); handL.add(g); mesh(cyl(0.09, 0.07, 0.18), mat('#dc2626'), [0, 0, 0], g); for (let i = 0; i < 7; i++) mesh(sph(0.03), mat('#fef3c7'), [Math.cos(i) * 0.05, 0.1, Math.sin(i) * 0.05], g); },
    books: () => mesh(box(0.2, 0.26, 0.05), mat('#1d4ed8'), [0, -0.6, 0.08], handL),
    travel: () => { mesh(box(0.4, 0.55, 0.22), mat('#f97316'), [0.6, 0.3, 0], root); mesh(new THREE.TorusGeometry(0.08, 0.015, 8, 16, Math.PI), mat('#111827'), [0.6, 0.58, 0], root); },
    food: () => { mesh(cyl(0.18, 0.18, 0.15), mat('#ffffff'), [0, 0.3, 0], head); mesh(sph(0.22), mat('#ffffff'), [0, 0.45, 0], head).scale.y = 0.6; },
    cars: () => { const g = new THREE.Group(); g.position.set(0.7, 0, 0.4); g.rotation.y = -0.6; root.add(g); mesh(box(0.5, 0.14, 0.25), mat('#2563eb', { metalness: 0.5, roughness: 0.3 }), [0, 0.12, 0], g); mesh(box(0.26, 0.1, 0.22), mat('#93c5fd', { metalness: 0.2, roughness: 0.1 }), [-0.02, 0.24, 0], g); for (const [x, z] of [[-0.17, 0.13], [0.17, 0.13], [-0.17, -0.13], [0.17, -0.13]]) mesh(cyl(0.06, 0.06, 0.04), mat('#111827'), [x, 0.06, z], g).rotation.x = Math.PI / 2; },
    home: () => { mesh(cyl(0.14, 0.1, 0.22), mat('#b45309'), [-0.6, 0.11, -0.2], root); for (let i = 0; i < 6; i++) { const l = mesh(sph(0.1), mat('#16a34a'), [-0.6 + Math.cos(i) * 0.08, 0.32 + (i % 3) * 0.06, -0.2 + Math.sin(i) * 0.08], root); l.scale.y = 1.6; } },
    ai: () => { const g = new THREE.Group(); g.position.set(0.55, 1.9, 0.1); root.add(g); mesh(box(0.2, 0.18, 0.18), mat('#e5e7eb', { metalness: 0.5 }), [0, 0, 0], g); for (const x of [-0.05, 0.05]) mesh(sph(0.025), glow('#22d3ee'), [x, 0.02, 0.09], g); mesh(cyl(0.005, 0.005, 0.1), mat('#9ca3af'), [0, 0.14, 0], g); mesh(sph(0.025), glow('#ef4444'), [0, 0.2, 0], g); extra.bob.push(g); },
    coding: () => { const g = new THREE.Group(); g.position.set(0, 1.05, 0.55); g.rotation.x = -0.25; root.add(g); mesh(box(0.42, 0.02, 0.28), mat('#9ca3af', { metalness: 0.6 }), [0, 0, 0], g); const sc = mesh(box(0.42, 0.28, 0.015), mat('#111827'), [0, 0.14, -0.14], g); mesh(new THREE.PlaneGeometry(0.38, 0.24), new THREE.MeshBasicMaterial({ map: textTexture(['const win =', '  prompt();', '// 🚀'], { w: 256, h: 160, size: 30, accent: '#4ade80', fg: '#93c5fd' }) }), [0, 0, 0.009], sc); extra.bob.push(g); },
    design: () => { const b = mesh(sph(0.24), mat('#be123c'), [0.03, 0.17, -0.02], head); b.scale.set(1.05, 0.3, 1.05); b.rotation.z = -0.25; },
    photo: () => { mesh(box(0.2, 0.13, 0.08), mat('#111827'), [0, 1.3, 0.24], body); mesh(cyl(0.045, 0.045, 0.07), mat('#374151', { metalness: 0.6 }), [0, 1.3, 0.31], body).rotation.x = Math.PI / 2; },
    business: () => { const t = mesh(new THREE.ConeGeometry(0.06, 0.38, 4), mat('#1e3a8a'), [0, 1.3, 0.2], body); t.rotation.z = Math.PI; },
    science: () => { const g = mesh(box(0.36, 0.09, 0.04), mat('#a5f3fc', { transparent: true, opacity: 0.6, metalness: 0.2 }), [0, 0.03, 0.22], head); g.scale.z = 1; },
    fashion: () => { for (const x of [-0.08, 0.08]) mesh(box(0.12, 0.07, 0.02), mat('#030712', { metalness: 0.8, roughness: 0.1 }), [x, 0.03, 0.225], head); mesh(box(0.06, 0.015, 0.02), mat('#030712'), [0, 0.04, 0.225], head); },
    pets: () => { const g = new THREE.Group(); g.position.set(-0.55, 0, 0.35); g.rotation.y = 0.6; root.add(g); const fur = mat('#f59e0b'); mesh(sph(0.15), fur, [0, 0.15, 0], g).scale.set(1, 0.85, 1.4); mesh(sph(0.11), fur, [0, 0.3, 0.17], g); for (const x of [-0.06, 0.06]) mesh(new THREE.ConeGeometry(0.035, 0.08, 8), fur, [x, 0.41, 0.17], g); const tail = mesh(cyl(0.02, 0.02, 0.3), fur, [0, 0.28, -0.22], g); tail.rotation.x = 0.6; extra.tail = tail; },
  };
  for (const a of cfg.accessories || []) A[a]?.();
  // сияние по уровню
  let auraRing = null;
  if (aura?.color) {
    auraRing = mesh(new THREE.TorusGeometry(0.55, 0.03, 12, 48), glow(aura.color, 2), [0, 0.03, 0], root);
    auraRing.rotation.x = Math.PI / 2;
    const l = new THREE.PointLight(aura.color, 2, 3); l.position.set(0, 0.5, 0); root.add(l);
  }
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  function update(t) {
    const pose = cfg.pose;
    body.position.y = Math.sin(t * 2) * 0.01; // дыхание
    arms[0].rotation.set(0, 0, 0.08); arms[1].rotation.set(0, 0, -0.08);
    legs[0].rotation.x = 0; legs[1].rotation.x = 0; body.rotation.set(0, 0, 0); head.rotation.set(0, Math.sin(t * 0.7) * 0.15, 0);
    if (pose === 'wave') { arms[1].rotation.z = -2.6 + Math.sin(t * 6) * 0.35; }
    if (pose === 'dance') { body.rotation.z = Math.sin(t * 4) * 0.12; body.position.y = Math.abs(Math.sin(t * 4)) * 0.08; arms[0].rotation.z = 0.6 + Math.sin(t * 4) * 0.6; arms[1].rotation.z = -0.6 - Math.sin(t * 4 + 1) * 0.6; }
    if (pose === 'run') { const s = Math.sin(t * 8); legs[0].rotation.x = s * 0.7; legs[1].rotation.x = -s * 0.7; arms[0].rotation.x = -s * 0.8; arms[1].rotation.x = s * 0.8; body.position.y = Math.abs(Math.cos(t * 8)) * 0.06; body.rotation.x = 0.12; }
    if (pose === 'think') { arms[1].rotation.set(-2.2, 0, -0.5); head.rotation.z = 0.12; }
    extra.bob.forEach((g, i) => { g.position.y += Math.sin(t * 2 + i) * 0.002; });
    if (extra.tail) extra.tail.rotation.z = Math.sin(t * 3) * 0.4;
    if (auraRing) { const k = 1 + Math.sin(t * 3) * 0.06; auraRing.scale.set(k, k, 1); }
  }
  return { group: root, update };
}

// ---------- предметы ----------
export function createItem(type, color) {
  const g = new THREE.Group();
  const c = (fb) => color || fb;
  ({
    plant: () => { mesh(cyl(0.3, 0.22, 0.45), mat(c('#b45309')), [0, 0.22, 0], g); for (let i = 0; i < 9; i++) { const l = mesh(sph(0.2), mat('#16a34a'), [Math.cos(i) * 0.15, 0.7 + (i % 3) * 0.18, Math.sin(i) * 0.15], g); l.scale.y = 1.7; } },
    lamp: () => { mesh(cyl(0.2, 0.25, 0.05), mat('#1f2937'), [0, 0.03, 0], g); mesh(cyl(0.03, 0.03, 1.6), mat('#9ca3af'), [0, 0.8, 0], g); mesh(cyl(0.18, 0.32, 0.35, 24), glow(c('#fde68a'), 0.8), [0, 1.65, 0], g); const l = new THREE.PointLight('#fde68a', 3, 6); l.position.y = 1.5; g.add(l); },
    sofa: () => { const m = mat(c('#7c3aed')); mesh(box(2.2, 0.45, 0.9), m, [0, 0.35, 0], g); mesh(box(2.2, 0.6, 0.25), m, [0, 0.75, -0.33], g); for (const x of [-1, 1]) mesh(box(0.22, 0.6, 0.9), m, [x * 1.0, 0.55, 0], g); },
    table: () => { mesh(cyl(0.6, 0.6, 0.06, 32), mat(c('#92400e')), [0, 0.55, 0], g); mesh(cyl(0.06, 0.1, 0.55), mat('#1f2937'), [0, 0.27, 0], g); },
    trophy: () => { mesh(box(0.4, 0.15, 0.4), mat('#1f2937'), [0, 0.08, 0], g); mesh(cyl(0.05, 0.05, 0.3), glow('#f59e0b', 0.3), [0, 0.3, 0], g); mesh(cyl(0.25, 0.08, 0.35, 24), mat(c('#f59e0b'), { metalness: 0.8, roughness: 0.2, emissive: '#f59e0b', emissiveIntensity: 0.2 }), [0, 0.62, 0], g); },
    rug: () => mesh(cyl(1.3, 1.3, 0.02, 48), mat(c('#dc2626'), { roughness: 1 }), [0, 0.01, 0], g),
    shelf: () => { mesh(box(1.6, 2, 0.4), mat('#78350f'), [0, 1, 0], g); for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) mesh(box(0.12, 0.42, 0.3), mat(['#dc2626', '#2563eb', '#16a34a', '#facc15', '#7c3aed'][(i + r) % 5]), [-0.65 + i * 0.16, 0.35 + r * 0.62, 0.02], g); },
    tv: () => { mesh(box(2, 1.15, 0.08), mat('#030712'), [0, 1.4, 0], g); mesh(new THREE.PlaneGeometry(1.86, 1.02), glow(c('#38bdf8'), 0.7), [0, 1.4, 0.045], g); mesh(cyl(0.05, 0.05, 0.85), mat('#374151'), [0, 0.43, 0], g); mesh(box(0.6, 0.04, 0.3), mat('#374151'), [0, 0.02, 0], g); },
    speaker: () => { mesh(box(0.55, 1.1, 0.5), mat('#111827'), [0, 0.55, 0], g); for (const y of [0.35, 0.8]) mesh(cyl(0.18, 0.18, 0.04), glow(c('#a855f7'), 0.6), [0, y, 0.26], g).rotation.x = Math.PI / 2; },
    cube: () => mesh(box(0.7, 0.7, 0.7), glow(c('#22d3ee'), 1.4), [0, 0.6, 0], g),
    flag: () => { mesh(cyl(0.03, 0.03, 2.2), mat('#e5e7eb'), [0, 1.1, 0], g); mesh(box(0.9, 0.55, 0.02), mat(c('#ef4444')), [0.46, 1.9, 0], g); },
    ball: () => mesh(new THREE.IcosahedronGeometry(0.3, 1), mat(c('#f8fafc'), { flatShading: true }), [0, 0.3, 0], g),
    poster: () => { mesh(box(1.4, 1, 0.04), mat('#111827'), [0, 1.6, 0], g); mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({ map: textTexture(['МЕЧТАЙ', 'и делай'], { w: 320, h: 220, bg: c('#f97316'), accent: '#fff', fg: '#fff', size: 46 }) }), [0, 1.6, 0.025], g); mesh(cyl(0.02, 0.02, 1.1), mat('#9ca3af'), [0, 0.55, -0.05], g); },
    chair: () => { const m = mat(c('#0ea5e9')); mesh(box(0.7, 0.12, 0.7), m, [0, 0.5, 0], g); mesh(box(0.7, 0.8, 0.12), m, [0, 0.95, -0.3], g); mesh(cyl(0.05, 0.05, 0.45), mat('#1f2937'), [0, 0.25, 0], g); },
    bike: () => { const w = mat('#111827'); for (const x of [-0.5, 0.5]) mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 32), w, [x, 0.33, 0], g); const f = mat(c('#dc2626'), { metalness: 0.5 }); mesh(cyl(0.025, 0.025, 1), f, [0, 0.55, 0], g).rotation.z = Math.PI / 2; mesh(cyl(0.025, 0.025, 0.5), f, [-0.2, 0.55, 0], g).rotation.z = 0.8; mesh(box(0.25, 0.05, 0.1), w, [-0.25, 0.85, 0], g); },
  })[type]?.();
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.itemType = type;
  return g;
}

// ---------- сцены комнат ----------
const SCENE_STYLE = {
  stadium: { floor: '#15803d', wall: '#bae6fd', sky: '#7dd3fc' }, garage: { floor: '#6b7280', wall: '#d1d5db', sky: '#9ca3af' },
  racetrack: { floor: '#1f2937', wall: '#334155', sky: '#0f172a' }, pool: { floor: '#e0f2fe', wall: '#bfdbfe', sky: '#e0f2fe' },
  stage: { floor: '#111827', wall: '#1e1b4b', sky: '#0b0820' }, gamer: { floor: '#111827', wall: '#1e1b4b', sky: '#0b0820' },
  library: { floor: '#92400e', wall: '#fef3c7', sky: '#fde68a' }, office: { floor: '#d6d3d1', wall: '#f5f5f4', sky: '#e0f2fe' }, lounge: { floor: '#d6c4a8', wall: '#fafaf9', sky: '#f5f5f4' },
};
function buildScene(root, sceneName, room) {
  const st = SCENE_STYLE[sceneName] || SCENE_STYLE.lounge, H = 9, anim = [];
  const floor = mesh(new THREE.PlaneGeometry(H * 2, H * 2), mat(st.floor, { roughness: 0.9 }), [0, 0, 0], root);
  floor.rotation.x = -Math.PI / 2; floor.userData.isFloor = true; floor.castShadow = false;
  const back = mesh(new THREE.PlaneGeometry(H * 2, 7), mat(st.wall), [0, 3.5, -H], root); back.castShadow = false;
  const left = mesh(new THREE.PlaneGeometry(H * 2, 7), mat(st.wall), [-H, 3.5, 0], root); left.rotation.y = Math.PI / 2; left.castShadow = false;
  const s = room.stats || {};
  const S = {
    stadium: () => {
      const track = mesh(new THREE.RingGeometry(4.2, 6.2, 64), mat('#b91c1c', { roughness: 1 }), [0, 0.01, 0], root); track.rotation.x = -Math.PI / 2; track.scale.y = 0.7; track.castShadow = false;
      for (const r of [4.7, 5.2, 5.7]) { const l = mesh(new THREE.RingGeometry(r - 0.02, r + 0.02, 64), mat('#ffffff'), [0, 0.02, 0], root); l.rotation.x = -Math.PI / 2; l.scale.y = 0.7; }
      for (const x of [-2.6, 2.6]) mesh(box(0.2, 3, 0.2), mat('#e5e7eb'), [x, 1.5, -4.2], root);
      const banner = mesh(new THREE.PlaneGeometry(5.4, 0.8), new THREE.MeshBasicMaterial({ map: textTexture(['ФИНИШ 🏁'], { w: 512, h: 76, bg: '#1d4ed8', accent: '#fff', size: 52 }), side: THREE.DoubleSide }), [0, 2.9, -4.2], root);
      board(s.weekKm !== undefined ? ['🏃 Мой бег', `Неделя: ${s.weekKm} км`, `Месяц: ${s.monthKm} км`, `Темп: ${s.pace}/км`] : ['🏃 Беговой стадион', 'Добавьте пробежки', 'в разделе «Бег»'], [5.2, 3, -8.8], 0, root);
      for (let i = 0; i < 6; i++) mesh(new THREE.ConeGeometry(0.15, 0.4, 12), mat('#f97316'), [-3 + i * 1.2, 0.2, 3.6], root);
      void banner;
    },
    garage: () => {
      const car = new THREE.Group(); car.position.set(1.5, 0, -1); car.rotation.y = -0.5; root.add(car);
      const paint = mat(s.fuel === 'electric' ? '#e5e7eb' : '#2563eb', { metalness: 0.6, roughness: 0.25 });
      mesh(box(3.6, 0.7, 1.7), paint, [0, 0.65, 0], car); mesh(box(2, 0.6, 1.5), mat('#93c5fd', { metalness: 0.3, roughness: 0.05, transparent: true, opacity: 0.85 }), [-0.2, 1.25, 0], car);
      for (const [x, z] of [[-1.2, 0.85], [1.2, 0.85], [-1.2, -0.85], [1.2, -0.85]]) mesh(cyl(0.38, 0.38, 0.28, 24), mat('#111827'), [x, 0.38, z], car).rotation.x = Math.PI / 2;
      for (const x of [-0.9, 0.9]) mesh(box(0.3, 0.15, 0.05), glow('#fde68a', 1), [1.81, 0.75, x * 0.7], car);
      for (let i = 0; i < 4; i++) mesh(cyl(0.45, 0.45, 0.3, 24), mat('#111827'), [-7.5, 0.15 + i * 0.32, -6.5], root);
      mesh(box(3, 1.6, 0.6), mat('#dc2626'), [-4, 0.8, -8.5], root);
      board(s.car ? [`🚗 ${s.car}`, s.per100 ? `Расход: ${s.per100} ${s.unit}/100 км` : 'Расход: ещё считаем', `Пробег: ${(s.odometer || 0).toLocaleString('ru-RU')} км`] : ['🚗 Мой гараж', 'Добавьте машину', 'в разделе «Авто»'], [3.5, 3, -8.8], 0, root);
    },
    racetrack: () => {
      const road = mesh(new THREE.RingGeometry(3.5, 6.5, 64), mat('#374151', { roughness: 1 }), [0, 0.01, 0], root); road.rotation.x = -Math.PI / 2; road.castShadow = false;
      for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; const k = mesh(box(0.5, 0.05, 0.3), mat(i % 2 ? '#ffffff' : '#dc2626'), [Math.cos(a) * 6.6, 0.03, Math.sin(a) * 6.6], root); k.rotation.y = -a; }
      const f1 = new THREE.Group(); root.add(f1); const red = mat('#dc2626', { metalness: 0.5, roughness: 0.3 });
      mesh(box(2.6, 0.25, 0.5), red, [0, 0.3, 0], f1); mesh(box(0.3, 0.05, 1.3), red, [1.3, 0.2, 0], f1); mesh(box(0.25, 0.4, 1.1), red, [-1.2, 0.55, 0], f1); mesh(sph(0.18), mat('#facc15'), [0.1, 0.5, 0], f1);
      for (const [x, z] of [[0.9, 0.55], [0.9, -0.55], [-0.9, 0.6], [-0.9, -0.6]]) mesh(cyl(0.3, 0.3, 0.3, 24), mat('#111827'), [x, 0.3, z], f1).rotation.x = Math.PI / 2;
      anim.push((t) => { const a = t * 0.6; f1.position.set(Math.cos(a) * 5, 0, Math.sin(a) * 5); f1.rotation.y = -a - Math.PI / 2; });
      const flag = mesh(new THREE.PlaneGeometry(1.4, 0.9), new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 40; const g = c.getContext('2d'); for (let x = 0; x < 8; x++) for (let y = 0; y < 5; y++) { g.fillStyle = (x + y) % 2 ? '#000' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; return t; })(), side: THREE.DoubleSide }), [-7, 3, -7], root);
      mesh(cyl(0.04, 0.04, 3.4), mat('#e5e7eb'), [-7.7, 1.7, -7], root);
      anim.push((t) => { flag.rotation.y = Math.sin(t * 3) * 0.3; });
    },
    pool: () => {
      mesh(box(10, 0.4, 6), mat('#e5e7eb'), [0, 0.2, -2], root);
      const water = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 5.4, 40, 24), mat('#0ea5e9', { transparent: true, opacity: 0.85, roughness: 0.1, metalness: 0.2 }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, 0.41, -2); root.add(water);
      const pos = water.geometry.attributes.position;
      anim.push((t) => { for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 1.5 + t * 2) * 0.04 + Math.cos(pos.getY(i) * 2 + t * 1.5) * 0.03); pos.needsUpdate = true; });
      for (const z of [-3.5, -2, -0.5]) mesh(cyl(0.04, 0.04, 9.4, 8), mat('#f97316'), [0, 0.45, z], root).rotation.z = Math.PI / 2;
      mesh(box(0.6, 0.08, 2), mat('#1d4ed8'), [-5.5, 1, -2], root);
    },
    stage: () => {
      mesh(box(10, 0.6, 4), mat('#1f2937'), [0, 0.3, -6.5], root);
      const bars = [];
      for (let i = 0; i < 16; i++) bars.push(mesh(box(0.4, 1, 0.2), glow(`hsl(${i * 20}, 90%, 60%)`, 1.3), [-4.5 + i * 0.6, 1.1, -8.3], root));
      anim.push((t) => bars.forEach((b, i) => { const h = 0.4 + Math.abs(Math.sin(t * 3 + i * 0.7)) * 2.2; b.scale.y = h; b.position.y = 0.6 + h / 2; }));
      for (const x of [-4.5, 4.5]) createItemInto(root, 'speaker', [x, 0.6, -6.5]);
      const fill = new THREE.PointLight('#c4b5fd', 25, 25); fill.position.set(0, 5, 3); root.add(fill);
      for (const [x, col] of [[-3, '#a855f7'], [0, '#22d3ee'], [3, '#f472b6']]) { const sp = new THREE.SpotLight(col, 40, 14, 0.4, 0.5); sp.position.set(x, 6.5, -2); sp.target.position.set(x * 0.5, 0, -6.5); root.add(sp, sp.target); }
    },
    gamer: () => {
      mesh(box(4, 0.1, 1.4), mat('#111827'), [0, 1.2, -7.6], root); mesh(box(0.1, 1.2, 1.2), mat('#111827'), [-1.9, 0.6, -7.6], root); mesh(box(0.1, 1.2, 1.2), mat('#111827'), [1.9, 0.6, -7.6], root);
      [-1.3, 0, 1.3].forEach((x, i) => { const m = mesh(box(1.2, 0.72, 0.05), mat('#030712'), [x, 1.75, -8], root); m.rotation.y = x * -0.25; mesh(new THREE.PlaneGeometry(1.12, 0.64), new THREE.MeshBasicMaterial({ map: textTexture([['GG WP', 'K/D 3.2', 'LVL UP'][i], '▶ играть'], { w: 256, h: 150, bg: ['#1e1b4b', '#022c22', '#3b0764'][i], accent: ['#f472b6', '#4ade80', '#facc15'][i], size: 40 }) }), [0, 0, 0.03], m); });
      const fill = new THREE.PointLight('#a5b4fc', 25, 25); fill.position.set(0, 5, 2); root.add(fill);
      const strip = mesh(box(17.5, 0.06, 0.06), glow('#22d3ee', 2), [0, 6.6, -8.9], root);
      anim.push((t) => strip.material.emissive.setHSL((t * 0.1) % 1, 0.9, 0.5));
      createItemInto(root, 'chair', [0, 0, -6.3]);
    },
    library: () => { for (let i = 0; i < 5; i++) createItemInto(root, 'shelf', [-7 + i * 1.8, 0, -8.6]); createItemInto(root, 'chair', [-4, 0, -3], 0.6); createItemInto(root, 'lamp', [-5.5, 0, -3.8]); },
    office: () => {
      mesh(box(3.2, 0.08, 1.3), mat('#f5f5f4'), [0, 1.1, -7.6], root);
      for (const x of [-1.3, 1.3]) mesh(box(0.08, 1.1, 1.2), mat('#a8a29e'), [x, 0.55, -7.6], root);
      [-0.75, 0.75].forEach((x, i) => { const m = mesh(box(1.3, 0.8, 0.05), mat('#111827'), [x, 1.75, -8], root); m.rotation.y = -x * 0.2; mesh(new THREE.PlaneGeometry(1.22, 0.72), new THREE.MeshBasicMaterial({ map: textTexture(i ? ['// задачи', '✔ промпт', '✔ тесты', '◻ релиз'] : ['async function', '  win(prompt) {', '  return 🏆;', '}'], { w: 300, h: 180, size: 30, accent: '#4ade80', fg: '#93c5fd' }) }), [0, 0, 0.03], m); });
      const win = mesh(new THREE.PlaneGeometry(5, 3), new THREE.MeshBasicMaterial({ map: textTexture([''], { w: 64, h: 64, bg: '#7dd3fc' }) }), [-8.95, 3.5, -2], root); win.rotation.y = Math.PI / 2;
      mesh(box(3.5, 2, 0.05), mat('#ffffff'), [4.5, 2.6, -8.9], root);
      mesh(new THREE.PlaneGeometry(3.3, 1.8), new THREE.MeshBasicMaterial({ map: textTexture(['💡 Идеи', '• 3D-сцена', '• турнир 2×2', '• батл дня'], { bg: '#ffffff', fg: '#111827', accent: '#2563eb', size: 40 }) }), [4.5, 2.6, -8.87], root);
      createItemInto(root, 'plant', [2.5, 0, -7.8]); createItemInto(root, 'chair', [0, 0, -6.4]);
    },
    lounge: () => {
      const icon = mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ map: textTexture([], { w: 256, h: 256, bg: st.wall, emoji: room.icon || '✨' }), transparent: true }), [0, 3.8, -8.95], root);
      anim.push((t) => { icon.position.y = 3.8 + Math.sin(t) * 0.1; });
      createItemInto(root, 'sofa', [0, 0, -6.5]); createItemInto(root, 'rug', [0, 0, -3.5]); createItemInto(root, 'lamp', [-2.5, 0, -7]);
    },
  };
  (S[sceneName] || S.lounge)();
  return anim;
}
function createItemInto(root, type, [x, y, z], ry = 0) { const it = createItem(type); it.position.set(x, y, z); it.rotation.y = ry; root.add(it); return it; }

// ---------- просмотрщик ----------
export function createViewer(container, { onSelect = () => {}, onFloor = () => {}, autoRotate = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = studioEnv(renderer); // отражения и мягкий свет со всех сторон
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotate = autoRotate; controls.autoRotateSpeed = 2.5;
  // свет как в студии: тёплый ключевой с мягкой тенью, холодный контровой, заполняющий снизу
  scene.add(new THREE.HemisphereLight('#f8fafc', '#475569', 0.55));
  const sun = new THREE.DirectionalLight('#fff4e5', 2.4);
  sun.position.set(5, 10, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#bcd4ff', 1.3); rim.position.set(-6, 6, -8); scene.add(rim);
  let world = new THREE.Group(); scene.add(world);
  let anims = [], avatar = null, items = new THREE.Group(), selected = null, frame = 0, running = true;
  const clock = new THREE.Clock();

  const resize = () => { const w = container.clientWidth, h = container.clientHeight || 420; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = h + 'px'; camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  function clear() {
    scene.remove(world);
    world.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
    world = new THREE.Group(); scene.add(world);
    items = new THREE.Group(); world.add(items);
    anims = []; avatar = null; selected = null;
  }
  function showAvatar(cfg, aura, { faceUrl = null } = {}) {
    clear();
    // фотостудия: бесшовный фон-циклорама, мягкая тень на полу, подиум
    scene.background = new THREE.Color('#1b1f2e'); scene.fog = new THREE.Fog('#1b1f2e', 9, 24);
    const cyc = mesh(new THREE.CylinderGeometry(9, 9, 12, 64, 1, true, Math.PI * 0.6, Math.PI * 0.8), new THREE.MeshStandardMaterial({ color: '#2a3045', roughness: 0.95, side: THREE.BackSide }), [0, 6, 0], world);
    cyc.castShadow = false;
    const floor = mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ color: '#2a3045', roughness: 0.9 }), [0, -0.12, 0], world);
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
    const pod = mesh(cyl(1.15, 1.25, 0.12, 64), new THREE.MeshPhysicalMaterial({ color: '#3b4260', roughness: 0.25, metalness: 0.2, clearcoat: 0.6 }), [0, -0.06, 0], world);
    pod.receiveShadow = true;
    const ring = mesh(new THREE.TorusGeometry(1.2, 0.012, 8, 96), glow('#93c5fd', 1.2), [0, 0.005, 0], world); ring.rotation.x = Math.PI / 2; ring.castShadow = false;
    avatar = createAvatar(cfg, { aura, faceUrl });
    world.add(avatar.group);
    camera.position.set(0.9, 1.55, 3.9); controls.target.set(0, 1.05, 0); controls.minDistance = 1.2; controls.maxDistance = 8; controls.update();
  }
  function showRoom(room, av) {
    clear();
    const st = SCENE_STYLE[room.scene] || SCENE_STYLE.lounge;
    scene.background = new THREE.Color(st.sky); scene.fog = null;
    anims = buildScene(world, room.scene, room);
    setItems(room.items || []);
    if (av) { avatar = createAvatar(av.config, { aura: av.aura, faceUrl: faceOf(av) }); avatar.group.position.set(-1.5, 0, 3); avatar.group.rotation.y = 0.4; world.add(avatar.group); }
    camera.position.set(6.5, 5.5, 9.5); controls.target.set(0, 1.2, -2.5); controls.minDistance = 4; controls.maxDistance = 22; controls.update();
  }
  function setItems(list) {
    items.clear();
    for (const it of list) { const g = createItem(it.type, it.color); g.position.set(it.x, 0, it.z); g.rotation.y = (it.rot * Math.PI) / 180; items.add(g); }
    selected = null;
  }
  function highlight(g, on) {
    g?.traverse((o) => {
      if (!o.isMesh || !o.material.emissive) return;
      if (on) { o.userData.orig = [o.material.emissive.getHex(), o.material.emissiveIntensity]; o.material.emissive.set('#facc15'); o.material.emissiveIntensity = 0.45; }
      else if (o.userData.orig) { o.material.emissive.setHex(o.userData.orig[0]); o.material.emissiveIntensity = o.userData.orig[1]; delete o.userData.orig; }
    });
  }
  // нажатие: предмет или точка на полу
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; // это был поворот камеры
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hitItem = ray.intersectObjects(items.children, true)[0];
    if (hitItem) {
      let g = hitItem.object; while (g.parent !== items) g = g.parent;
      highlight(selected, false); selected = g; highlight(g, true);
      return onSelect(items.children.indexOf(g));
    }
    highlight(selected, false); selected = null; onSelect(-1);
    const hitFloor = ray.intersectObjects(world.children, false).find((h) => h.object.userData.isFloor);
    if (hitFloor) onFloor({ x: hitFloor.point.x, z: hitFloor.point.z });
  });
  function loop() {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    const t = clock.getElapsedTime();
    avatar?.update(t);
    anims.forEach((f) => f(t));
    controls.update();
    renderer.render(scene, camera);
  }
  loop();
  function showScene(sc) {
    clear();
    dressScene(scene, renderer, sc, sun, world);
    anims = buildUserScene(world, sc);
    const r = frameOf(sc);
    camera.position.set(r * 1.3, r * 0.9, r * 1.6); controls.target.set(0, r * 0.2, 0); controls.minDistance = 1; controls.maxDistance = r * 4; controls.update();
  }
  return {
    showAvatar, showRoom, setItems, showScene,
    // крупный план лица / весь рост
    face(on = true) {
      if (on) { camera.position.set(0.22, 1.93, 1.05); controls.target.set(0, 1.86, 0); controls.minDistance = 0.45; }
      else { camera.position.set(0.9, 1.55, 3.9); controls.target.set(0, 1.05, 0); controls.minDistance = 1.2; }
      controls.update();
    },
    select(i) { highlight(selected, false); selected = items.children[i] || null; highlight(selected, true); },
    dispose() { running = false; cancelAnimationFrame(frame); ro.disconnect(); clear(); renderer.dispose(); renderer.domElement.remove(); },
    canvas: renderer.domElement,
  };
}

// ---------- портрет: снимок 3D-аватара для чата и списков ----------
let portraitRenderer = null;
// с лицом с фото: сначала загрузить снимок, потом нарисовать
export async function renderPortraitWithFace(cfg, faceUrl, size = 128) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = faceUrl; });
  return renderPortrait(cfg, null, size, img);
}
export function renderPortrait(cfg, aura = null, size = 128, faceImage = null) {
  if (!portraitRenderer) {
    portraitRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    portraitRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const env = studioEnv(portraitRenderer);
  portraitRenderer.setPixelRatio(1);
  portraitRenderer.setSize(size, size, false);
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.add(new THREE.HemisphereLight('#ffffff', '#64748b', 0.6));
  const key = new THREE.DirectionalLight('#fff4e5', 2.2); key.position.set(2, 3, 4); scene.add(key);
  const rimP = new THREE.DirectionalLight('#bcd4ff', 1.2); rimP.position.set(-3, 2, -3); scene.add(rimP);
  const av = createAvatar({ ...cfg, pose: 'idle' }, { aura: null, faceUrl: faceImage });
  av.update(0.3);
  scene.add(av.group);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(0.35, 1.85, 1.75); cam.lookAt(0, 1.72, 0);
  portraitRenderer.render(scene, cam);
  const url = portraitRenderer.domElement.toDataURL('image/png');
  scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
  return url;
}

// ---------- сцены из батлов «3D-сцена»: фигуры из JSON (сервер уже проверил и обрезал значения) ----------
function buildUserScene(root, sc) {
  const anim = [];
  const ground = mesh(new THREE.CircleGeometry(SKY_R * 0.95, 96), mat(sc.ground, { roughness: 0.95 }), [0, 0, 0], root); // до горизонта: край тонет в дымке
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;
  const GEO = {
    box: (s) => box(s[0], s[1], s[2]),
    sphere: (s) => { const g = sph(0.5, 32, 20); g.scale(s[0], s[1], s[2]); return g; },
    cylinder: (s) => { const g = cyl(0.5, 0.5, 1, 32); g.scale(s[0], s[1], s[2]); return g; },
    cone: (s) => { const g = new THREE.ConeGeometry(0.5, 1, 32); g.scale(s[0], s[1], s[2]); return g; },
    torus: (s) => { const g = new THREE.TorusGeometry(0.5, 0.15, 16, 48); g.scale(s[0], s[1], s[2]); return g; },
    plane: (s) => { const g = box(s[0], 0.02, s[2] || s[1]); return g; },
    capsule: (s) => { const g = new THREE.CapsuleGeometry(0.3, 0.4, 8, 16); g.scale(s[0], s[1], s[2]); return g; },
  };
  const D = Math.PI / 180;
  for (const o of sc.objects) {
    const m = mesh(GEO[o.shape](o.size), o.glow ? glow(o.color, 1.2) : new THREE.MeshPhysicalMaterial({ color: o.color, metalness: o.metal, roughness: 0.55 - o.metal * 0.35, clearcoat: o.metal ? 0.4 : 0.15, clearcoatRoughness: 0.4 }), o.pos, root);
    m.rotation.set(o.rot[0] * D, o.rot[1] * D, o.rot[2] * D);
    if (o.glow) { const l = new THREE.PointLight(o.color, 1.5, 6); l.position.set(...o.pos); root.add(l); }
    const y0 = o.pos[1], i = anim.length;
    if (o.anim === 'spin') anim.push((t) => { m.rotation.y = t * 1.2 + i; });
    if (o.anim === 'bob') anim.push((t) => { m.position.y = y0 + Math.sin(t * 2 + i) * 0.25; });
    if (o.anim === 'pulse') anim.push((t) => { const k = 1 + Math.sin(t * 3 + i) * 0.08; m.scale.set(k, k, k); });
  }
  for (const l of sc.lights) { const p = new THREE.PointLight(l.color, l.power * 8, 40); p.position.set(...l.pos); root.add(p); }
  return anim;
}
// небо сцены: купол с градиентом от зенита к светлому горизонту того же цвета, что и дымка, — шва нет
const SKY_R = 150;
function dressScene(scene, renderer, sc, sun, root) {
  const r = frameOf(sc);
  const top = new THREE.Color(sc.sky), haze = top.clone().lerp(new THREE.Color('#ffffff'), 0.32), zen = top.clone().multiplyScalar(0.75);
  const geo = new THREE.SphereGeometry(SKY_R, 48, 24), pos = geo.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) { const k = Math.max(0, pos.getY(i) / SKY_R); const c = k < 0.12 ? haze.clone().lerp(top, Math.sqrt(k / 0.12)) : top.clone().lerp(zen, (k - 0.12) / 0.88); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1; root.add(dome);
  scene.background = haze;
  scene.environment = studioEnv(renderer);
  scene.fog = new THREE.Fog(haze, r * 2.2, Math.min(r * 7, SKY_R * 0.85));
  if (sun) { const k = Math.max(12, r * 1.5); Object.assign(sun.shadow.camera, { left: -k, right: k, top: k, bottom: -k, far: k * 6 }); sun.position.set(k * 0.6, k * 1.2, k * 0.8); sun.shadow.camera.updateProjectionMatrix(); }
}
// рамка камеры по размеру сцены
function frameOf(sc) {
  let r = 4;
  for (const o of sc.objects) r = Math.max(r, Math.hypot(o.pos[0], o.pos[2]) + Math.max(...o.size) / 2, o.pos[1] + o.size[1]);
  return Math.min(r, 30);
}
export function sceneViewer(container, sc) {
  const v = createViewer(container, { autoRotate: true });
  v.showScene(sc);
  return v;
}
let sceneRenderer = null;
// снимок сцены (для ленты батла и прямого эфира): одна картинка вместо постоянной отрисовки
export function renderSceneImage(sc, w = 640, h = 380) {
  if (!sceneRenderer) { sceneRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); sceneRenderer.toneMapping = THREE.ACESFilmicToneMapping; sceneRenderer.shadowMap.enabled = true; sceneRenderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  sceneRenderer.setPixelRatio(1); sceneRenderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#475569', 0.6));
  const sun = new THREE.DirectionalLight('#fff4e5', 2.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; scene.add(sun);
  const root = new THREE.Group(); scene.add(root);
  dressScene(scene, sceneRenderer, sc, sun, root);
  buildUserScene(root, sc).forEach((f) => f(0.5));
  const r = frameOf(sc), cam = new THREE.PerspectiveCamera(45, w / h, 0.1, 400);
  cam.position.set(r * 1.3, r * 0.9, r * 1.6); cam.lookAt(0, r * 0.2, 0);
  sceneRenderer.render(scene, cam);
  const url = sceneRenderer.domElement.toDataURL('image/jpeg', 0.85);
  scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => m.dispose()); });
  return url;
}
