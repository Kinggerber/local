// Адреса домов на «Большой карте»: синие таблички с улицей и номером на стенах, как их записали люди в OpenStreetMap (tools/build-big-addr.py).
// Рисуются только ближайшие: одна картинка и одна сетка на всех, пересобираются, когда вы прошли дальше.
import * as THREE from './vendor/three/three.module.min.js';
const CELL = 1000, COLS = 8, ROWS = 12, MAX = COLS * ROWS, PW = 256, PH = 84, W = 0.92, HH = W * (PH / PW), hyp = Math.hypot;
// w: { scene, O, H, focus(), night(), hidden(x, z) — на этом месте стоит точная модель }
export function createAddresses(w) {
  let keys = null, job = null, mesh = null, lx = NaN, lz = NaN, ly = 0, dead = false, wait = 0; const cells = new Map();
  const c = document.createElement('canvas'); c.width = COLS * PW; c.height = ROWS * PH; const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#fff', emissiveIntensity: 0, roughness: 0.35 });
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ': ' + r.status); return r.json(); });
  function load(i, j) {
    if (!keys) { job ||= get('/big/a/index.json').then((k) => { keys = new Set(k); lx = NaN; }).catch((e) => { console.warn('адреса:', e.message); wait = 20; job = null; }); return null; }
    const k = i + '_' + j; if (!keys.has(k)) return []; const q = cells.get(k); if (q) return q.list; const o = { list: null }; cells.set(k, o); if (cells.size > 24) cells.delete(cells.keys().next().value);
    get(`/big/a/${k}.json`).then((d) => { const L = []; for (let n = 0; n < d.a.length; n += 5) L.push({ x: i * CELL + d.a[n] / 10, z: j * CELL + d.a[n + 1] / 10, a: (d.a[n + 2] * Math.PI) / 180, s: d.s[d.a[n + 3]] || '', n: d.a[n + 4] }); o.list = L; lx = NaN; }).catch((e) => { console.warn('адреса:', e.message); wait = 20; cells.delete(k); }); return null;
  }
  function around(x, z, r) { const out = []; for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const q of load(i, j) || []) { const d = hyp(q.x - x, q.z - z); if (d < r) out.push([d, q]); } return out.sort((a, b) => a[0] - b[0]); }
  function plate(g, i, q) {
    const x = (i % COLS) * PW, y = Math.floor(i / COLS) * PH; g.fillStyle = '#123f86'; g.fillRect(x, y, PW, PH); g.strokeStyle = '#f4f6fa'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, PW - 10, PH - 10); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    const fit = (t, f, max) => { g.font = `700 ${f}px "Segoe UI",Roboto,Arial,sans-serif`; const m = g.measureText(t).width; if (m > max) g.font = `700 ${Math.max(10, Math.floor((f * max) / m))}px "Segoe UI",Roboto,Arial,sans-serif`; };
    g.textAlign = 'center'; if (!q.s) { fit(q.n, 54, PW - 30); g.fillText(q.n, x + PW / 2, y + PH / 2 + 2, PW - 24); return; }
    const nw = Math.min(92, 34 + q.n.length * 17); g.fillRect(x + PW - nw - 6, y + 14, 2, PH - 28); fit(q.n, 44, nw - 12); g.fillText(q.n, x + PW - nw / 2 - 5, y + PH / 2 + 2, nw - 10);
    const tw = PW - nw - 24, T = q.s.split(' '), two = q.s.length > 11 && T.length > 1; let a = q.s, b = ''; if (two) { let k = 1, bd = 99; for (let n = 1; n < T.length; n++) { const d = Math.abs(T.slice(0, n).join(' ').length - T.slice(n).join(' ').length); if (d < bd) { bd = d; k = n; } } a = T.slice(0, k).join(' '); b = T.slice(k).join(' '); }
    g.textAlign = 'left'; for (const [t, dy] of b ? [[a, -14], [b, 15]] : [[a, 1]]) { fit(t, b ? 23 : 27, tw); g.fillText(t, x + 14, y + PH / 2 + dy, tw); }
  }
  function drop() { if (mesh) { w.scene.remove(mesh); mesh.geometry.dispose(); mesh = null; } }
  function draw(x, z) {
    drop(); const L = around(x, z, 120).filter(([, q]) => !w.hidden?.(q.x, q.z)).slice(0, MAX); if (!L.length) return; const g = c.getContext('2d'), P = [], N = [], T = [], I = [];
    L.forEach(([, q], i) => {
      plate(g, i, q); const nx = Math.sin(q.a), nz = Math.cos(q.a), ax = nz, az = -nx, y = w.H.at(q.x, q.z) + 2.25, k = i * 4, u = i % COLS, v = Math.floor(i / COLS);
      for (const [s, h] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(q.x - x + ax * s * W * 0.5 + nx * 0.14, y + h * HH, q.z - z + az * s * W * 0.5 + nz * 0.14); N.push(nx, 0, nz); T.push((u + (s > 0 ? 1 : 0)) / COLS, 1 - (v + 1 - h) / ROWS); } I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); G.setIndex(I); map.needsUpdate = true; mesh = new THREE.Mesh(G, mat); mesh.userData.at = [x, z]; mesh.userData.count = L.length; mesh.frustumCulled = false; w.scene.add(mesh);
  }
  const text = (q) => (q.s ? `${q.s}, ${q.n}` : q.n);
  return {
    get count() { return mesh?.userData.count || 0; }, text,
    near(x, z, r = 22) { return around(x, z, r)[0]?.[1] || null; }, // ближайший дом с адресом
    tick(dt) {
      if (dead) return; if (wait > 0) { wait -= dt; return; } const f = w.focus(); mat.emissiveIntensity = w.night() ? 0.5 : 0; const y = w.H.at(f.x, f.z);
      if (!(hyp(f.x - lx, f.z - lz) < 35) || Math.abs(y - ly) > 6) { lx = f.x; lz = f.z; ly = y; draw(f.x, f.z); }
      if (mesh) mesh.position.set(mesh.userData.at[0] - w.O.x, 0, mesh.userData.at[1] - w.O.z);
    },
    dispose() { dead = true; drop(); map.dispose(); mat.dispose(); },
  };
}
