// Подъезды многоэтажек на «Большой карте»: ступень, стеклянная дверь, козырёк на тягах, фонарь, домофон и вывеска. Одна форма на все дома рядом.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
const MAX = 14, Y = new THREE.Vector3(0, 1, 0);
export function createEntries({ scene, O, H, t, night }) {
  const own = [], keep = (o) => (own.push(o), o), std = (o) => keep(new THREE.MeshStandardMaterial(o)), box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const lamp = std({ color: '#fff4dc', emissive: '#ffd9a0', emissiveIntensity: 0.2 }), glass = std({ color: '#33434c', roughness: 0.08, metalness: 0.55 }), dark = std({ color: '#2b2e33', roughness: 0.45, metalness: 0.6 });
  const plate = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#20303b'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#f4efe2'; g.font = '700 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t('Подъезд'), 256, 50); const m = keep(new THREE.CanvasTexture(c)); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 4; return std({ map: m, roughness: 0.5 }); })();
  // z — от стены наружу (стена в z = 0)
  const rod = (x) => new THREE.CylinderGeometry(0.018, 0.018, 1.55, 6).rotateX(-1).translate(x, 3.12, 0.72);
  const L = [
    [std({ color: '#a7a39a', roughness: 0.9 }), [box(3.4, 0.5, 1.9, 0, -0.17, 0.95), box(3.9, 0.36, 0.4, 0, -0.18, 2.05)]],
    [dark, [box(2.3, 0.1, 0.16, 0, 2.52, 0.1), ...[-1.12, 0, 1.12].map((x) => box(0.08, 2.45, 0.16, x, 1.3, 0.1)), box(2.3, 0.12, 0.16, 0, 0.14, 0.1), ...[-0.1, 0.1].map((x) => box(0.03, 0.9, 0.05, x, 1.2, 0.22)), box(3.1, 0.16, 1.7, 0, 2.86, 0.85), rod(-1.35), rod(1.35), box(0.2, 0.34, 0.05, 1.42, 1.45, 0.05)]],
    [glass, [box(2.2, 2.4, 0.08, 0, 1.3, 0.08)]],
    [lamp, [box(1.6, 0.03, 0.14, 0, 2.77, 0.9), box(0.12, 0.05, 0.02, 1.42, 1.54, 0.085)]],
    [plate, [new THREE.PlaneGeometry(1.5, 0.26).translate(0, 2.68, 0.2)]],
  ].map(([m, g]) => { const G = keep(mergeGeometries(g)); g.forEach((q) => q.dispose()); const o = new THREE.InstancedMesh(G, m, MAX); o.frustumCulled = false; o.castShadow = m === dark; o.receiveShadow = true; o.count = 0; scene.add(o); own.push(o); return o; });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1); let list = [], ox = NaN, oz = NaN;
  function draw() { ox = O.x; oz = O.z; list.forEach((q, i) => { const s = Math.sin(q.yaw), c = Math.cos(q.yaw); M.compose(P.set(q.x - s * 1.4 - O.x, H.at(q.x, q.z), q.z - c * 1.4 - O.z), Q.setFromAxisAngle(Y, q.yaw), one); for (const o of L) o.setMatrixAt(i, M); }); for (const o of L) { o.count = list.length; o.instanceMatrix.needsUpdate = true; } }
  return { set(v) { list = v.slice(0, MAX); draw(); }, get list() { return list; }, tick() { lamp.emissiveIntensity = night() ? 2.6 : 0.2; if (ox !== O.x || oz !== O.z) draw(); }, dispose() { for (const o of L) scene.remove(o); own.forEach((o) => o.dispose?.()); } };
}
