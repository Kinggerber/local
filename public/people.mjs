// Жители и персонажи: у моделей (Quaternius, CC0) плоские «гранёные» нормали — тело выглядит угловатым.
// Один раз при загрузке пересчитываем нормали: соседние грани под небольшим углом сглаживаются
// (щёки, плечи, ткань), острые рёбра остаются (пряди волос, подошвы, складки, края одежды).
// Плюс материалы: кожа с мягким блеском, ткань матовая, волосы с отливом, обувь чуть глянцевая.
import * as THREE from './vendor/three/three.module.min.js';

const done = new WeakSet(), smooth = new WeakMap(); // уже настроенные материалы; исходная геометрия → сглаженная

// Нормали с порогом угла. Совпадающие вершины ищем по координатам с точностью от размера модели.
export function creaseNormals(geo, angle = (55 * Math.PI) / 180) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, n = pos.count;
  if (!n || n % 3) return geo;
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3()).length() || 1, q = 1e5 / size;
  const key = (i) => `${Math.round(pos.getX(i) * q)},${Math.round(pos.getY(i) * q)},${Math.round(pos.getZ(i) * q)}`;
  // нормаль каждой грани (с площадью) и списки граней у каждой точки
  const fn = new Float32Array(n), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const at = new Map(), keys = new Array(n);
  for (let f = 0; f < n; f += 3) {
    a.fromBufferAttribute(pos, f); b.fromBufferAttribute(pos, f + 1); c.fromBufferAttribute(pos, f + 2);
    c.sub(b); a.sub(b); c.cross(a); // длина — удвоенная площадь
    fn[f] = c.x; fn[f + 1] = c.y; fn[f + 2] = c.z;
    for (let k = 0; k < 3; k++) { const s = (keys[f + k] = key(f + k)); let l = at.get(s); if (!l) at.set(s, (l = [])); if (!l.includes(f)) l.push(f); }
  }
  const cos = Math.cos(angle), out = new Float32Array(n * 3), me = new THREE.Vector3(), other = new THREE.Vector3(), sum = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const f = i - (i % 3);
    me.set(fn[f], fn[f + 1], fn[f + 2]); const ml = me.length() || 1;
    sum.set(0, 0, 0);
    for (const o of at.get(keys[i])) {
      other.set(fn[o], fn[o + 1], fn[o + 2]); const ol = other.length();
      if (!ol) continue;
      if (me.dot(other) / (ml * ol) >= cos) sum.add(other);
    }
    if (sum.lengthSq() === 0) sum.copy(me);
    sum.normalize();
    out[i * 3] = sum.x; out[i * 3 + 1] = sum.y; out[i * 3 + 2] = sum.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

// Материал по названию: у авторов кожа — «skin», волосы — «hair…», глаза — «eyes»/«pupil»
function tune(m) {
  if (!m || done.has(m) || !('roughness' in m)) return;
  done.add(m);
  const name = String(m.name).toLowerCase();
  m.flatShading = false; m.metalness = 0;
  // у текстур лица (глаза, брови) всего несколько пикселей: без сглаживания они «квадратные»
  if (m.map) { m.map.magFilter = THREE.LinearFilter; m.map.minFilter = THREE.LinearMipmapLinearFilter; m.map.generateMipmaps = true; m.map.anisotropy = 4; m.map.needsUpdate = true; }
  if (name === 'skin' || name.startsWith('skin')) { m.roughness = 0.58; m.envMapIntensity = 0.55; }
  else if (name.startsWith('hair') || name === 'eyebrows' || name === 'beard') { m.roughness = 0.42; m.envMapIntensity = 0.7; }
  else if (/eye|pupil/.test(name)) { m.roughness = 0.15; m.envMapIntensity = 1; }
  else if (/shoe|boot|sole|leather|belt/.test(name)) { m.roughness = 0.45; m.envMapIntensity = 0.6; }
  else if (/metal|gold|silver|buckle|armor|armour/.test(name)) { m.roughness = 0.35; m.metalness = 0.7; }
  else { m.roughness = 0.88; m.envMapIntensity = 0.45; } // ткань
  m.needsUpdate = true;
}

export function humanize(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!smooth.has(o.geometry)) smooth.set(o.geometry, creaseNormals(o.geometry));
    o.geometry = smooth.get(o.geometry);
    [].concat(o.material).forEach(tune);
  });
  return root;
}
