// Живая трава вокруг игрока: пучки настоящих стеблей на газонах, редкая сухая — на пустырях. На дорогах, дорожках и под домами не растёт.
import * as THREE from './vendor/three/three.module.min.js';
import { photo } from './big-view.mjs';
import { hash, vnoise } from './big-geo.mjs';
const C = 8; // клетка, м
// сетка треугольников куска: где газон, а где асфальт
function index(mesh, dx = 0, dz = 0, S = 0) { // dx, dz — где угол куска внутри большой сетки, S — его размер
  const m = new Map(), p = mesh.geometry.attributes.position.array, ix = mesh.geometry.index.array;
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c]), z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2]); if (S && (x1 < dx || x0 > dx + S || z1 < dz || z0 > dz + S)) continue; for (let u = Math.floor(x0 / C); u <= Math.floor(x1 / C); u++) for (let v = Math.floor(z0 / C); v <= Math.floor(z1 / C); v++) { const k = u * 4096 + v; if (!m.has(k)) m.set(k, []); m.get(k).push(a, b, c); } }
  return { p, hit(x, z) { x += dx; z += dz; const L = m.get(Math.floor(x / C) * 4096 + Math.floor(z / C)); if (!L) return null; for (let i = 0; i < L.length; i += 3) { const a = L[i], b = L[i + 1], c = L[i + 2], ax = p[a], az = p[a + 2], bx = p[b] - ax, bz = p[b + 2] - az, cx = p[c] - ax, cz = p[c + 2] - az, d = bx * cz - bz * cx; if (Math.abs(d) < 1e-6) continue; const u = ((x - ax) * cz - (z - az) * cx) / d, v = (bx * (z - az) - bz * (x - ax)) / d; if (u >= -0.002 && v >= -0.002 && u + v <= 1.002) return p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]); } return null; } };
}
// w: { U, put, O, max, R, DT, tile(i, j) → кусок или null, busy(x, z) → дом, дорога без куска или памятник, height(x, z), wild(x, z) }
export function createGrass(w) {
  const { R, max } = w, geo = new THREE.InstancedBufferGeometry(), P = [], T = [], I = []; for (const a of [0.3, 0.3 + Math.PI / 3, 0.3 + (Math.PI * 2) / 3]) { const b = P.length / 3, c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5; P.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s); T.push(0.02, 0.99, 0.98, 0.99, 0.98, 0.02, 0.02, 0.02); I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); geo.setIndex(I);
  const A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', A); geo.setAttribute('aB', B); geo.instanceCount = 0; // A: место и размер; B: поворот, рисунок, оттенок, сухость
  let api = null; const uP = { value: new THREE.Vector3() }, tex = photo('tufts', { color: true, blank: [80, 100, 40, 0], repeat: false }), mat = new THREE.MeshStandardMaterial({ map: tex.value, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.8 }); tex.ready.then((t) => { if (t) { mat.map = t; mesh.visible = true; if (api) api.ready = true; } });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = w.U.uTime; s.uniforms.uP = uP; s.vertexShader = `attribute vec4 aA, aB; uniform float uTime; uniform vec3 uP; varying vec3 vT;\n` + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv.x = (vMapUv.x + aB.y) * 0.25;')
      .replace('#include <begin_vertex>', `float gd = distance(aA.xyz, uP), gk = aA.w * (1.0 - smoothstep(${(R * 0.62).toFixed(1)}, ${R.toFixed(1)}, gd)), gc = cos(aB.x), gs = sin(aB.x); vec3 transformed = vec3(position.x * gc - position.z * gs, position.y, position.x * gs + position.z * gc) * gk * vec3(1.7, 1.0, 1.7); { float wv = sin(uTime * 1.7 + aA.x * 0.35 + aA.z * 0.21) * 0.6 + sin(uTime * 3.1 + aA.z * 0.9) * 0.4; transformed.xz += vec2(0.13, 0.08) * wv * position.y * position.y * gk; } transformed += aA.xyz; vT = mix(vec3(1.95, 1.85, 2.6), vec3(3.2, 2.5, 2.8), aB.w) * aB.z * (0.62 + 0.42 * position.y);`);
    s.fragmentShader = 'varying vec3 vT;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vT;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  }; mat.customProgramCacheKey = () => 'big-tufts';
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; const ob = w.put(mesh, 0, 0), cells = new Map(); let at = null, dirty = true, stamp = '';
  function cell(ci, cj) {
    const x0 = ci * C, z0 = cj * C, i = Math.floor(x0 / w.DT), j = Math.floor(z0 / w.DT), t = w.tile(i, j), out = []; if (t === undefined) return null; // кусок ещё строится
    const ox = i * w.DT, oz = j * w.DT, lay = (t, i, j) => t && (t.lawn ||= [...['green', 'path', 'side', 'road', 'zebra', 'water'].map((k) => (t.flat[k] ? index(t.flat[k]) : null)), ...w.big(i, j).map(([m, x, z]) => index(m, x, z, w.DT))]), G = lay(t, i, j), near = [[i, j, G]], hits = (x, z) => near.some(([a, b, L]) => L && L.some((q, n) => n && q && q.hit(x - a * w.DT, z - b * w.DT) !== null)), n = 880, E = w.edges(x0 + C / 2, z0 + C / 2, C), lush = Math.min(1, Math.max(0, (w.lush(x0 + C / 2, z0 + C / 2) - 0.8) * 5)), road = (x, z, g) => { for (const [ax, az, dx, dz, hw] of E) { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < hw + g) return true; } return false; };
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const u = x0 - ox + C / 2 + a * 14, v = z0 - oz + C / 2 + b * 14; if ((a || b) && (Math.floor(u / w.DT) === a && Math.floor(v / w.DT) === b)) { const q = w.tile(i + a, j + b); if (q === undefined) return null; near.push([i + a, j + b, lay(q, i + a, j + b)]); } } // дорожка соседнего куска может заходить через границу
    for (let k = 0; k < n; k++) {
      const h1 = hash(ci * 3.7 + k * 1.31, cj * 2.3 + k * 0.77), h2 = hash(cj * 5.1 + k * 2.17, ci * 1.9 + k * 0.53), h3 = hash(k + ci, cj * 1.7), x = x0 + h1 * C, z = z0 + h2 * C; let y = null, dry = 0; const m = vnoise(x * 0.21, z * 0.21);
      if (G) { y = G[0] ? G[0].hit(x - ox, z - oz) : null; if (y !== null) { if (h3 > 0.7 + m * 0.4) continue; dry = Math.max(0, m - 0.5) * 0.7; if (hits(x, z) || road(x, z, 0) || w.busy(x, z, false)) continue; } }
      if (y === null) { if (h3 > Math.max(0, m - 0.5) * (0.5 + lush) + 0.012 + lush * 0.62 || (G && hits(x, z)) || road(x, z, 0.8) || w.busy(x, z, !G)) continue; y = w.height(x, z); dry = lush * 0.9 > h1 ? 0.3 * m : 0.55 + 0.45 * h1; }
      out.push(x, y - 0.015, z, dry > 0.5 ? 0.1 + 0.2 * m * h1 : 0.065 + 0.07 * m + 0.06 * h1 * h1, h2 * 6.283, Math.floor(h1 * 3.999), 0.85 + 0.4 * hash(k, ci + cj), dry);
    }
    return new Float32Array(out);
  }
  return (api = {
    ready: false,
    mesh, get count() { return geo.instanceCount; }, why(p) { const x = p.x, z = p.z; return { tile: w.tile(Math.floor(x / w.DT), Math.floor(z / w.DT)) === undefined, busy: w.busy(x, z, true), lush: w.lush(x, z), edges: w.edges(x, z, C).length }; },
    tick(p) {
      if (!mesh.visible) return; uP.value.set(p.x - w.O.x, p.y, p.z - w.O.z); const ci = Math.floor(p.x / C), cj = Math.floor(p.z / C), r = Math.ceil(R / C), key = ci + ',' + cj + ',' + w.O.x + ',' + w.O.z; if (key !== at) { at = key; dirty = true; for (const k of cells.keys()) { const [a, b] = k.split(','); if (Math.abs(a - ci) > r + 2 || Math.abs(b - cj) > r + 2) cells.delete(k); } }
      if (!dirty) return; const t0 = performance.now(); let made = 0, miss = false; const list = []; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const d = Math.hypot(i, j); if (d <= r + 0.5) list.push([d, ci + i, cj + j]); } list.sort((a, b) => a[0] - b[0]);
      for (const [, i, j] of list) { const k = i + ',' + j; if (cells.has(k)) continue; if (made && performance.now() - t0 > 5) { miss = true; break; } const c = cell(i, j); if (c) { cells.set(k, c); made++; } else miss = true; }
      dirty = miss; const s = key + cells.size; if (s === stamp) return; stamp = s; let n = 0; const a = A.array, b = B.array; for (const [, i, j] of list) { const c = cells.get(i + ',' + j); if (!c) continue; for (let q = 0; q < c.length && n < max; q += 8, n++) { a[n * 4] = c[q] - w.O.x; a[n * 4 + 1] = c[q + 1]; a[n * 4 + 2] = c[q + 2] - w.O.z; a[n * 4 + 3] = c[q + 3]; b[n * 4] = c[q + 4]; b[n * 4 + 1] = c[q + 5]; b[n * 4 + 2] = c[q + 6]; b[n * 4 + 3] = c[q + 7]; } }
      geo.instanceCount = n; A.needsUpdate = B.needsUpdate = true; ob.x = w.O.x; ob.z = w.O.z; mesh.position.set(0, 0, 0);
    }, dispose() { geo.dispose(); mat.dispose(); },
  });
}
