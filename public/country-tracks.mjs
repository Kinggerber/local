// «Страна»: гоночные трассы из «Формулы UZ» у своих городов — асфальт, поребрики, отбойники, старт.
// Осевые линии взяты из public/formula (данные © участники OpenStreetMap, ODbL) и уменьшены, чтобы трасса
// уместилась рядом с городом (tools/build-uz-tracks.py → public/country/tracks.json).
import * as THREE from './vendor/three/three.module.min.js';

const WIDTH = 12, CP_STEP = 110;

function canvasTex(w, h, draw, rep = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

export async function loadTracks(base = '/country/') {
  try { const r = await fetch(base + 'tracks.json'); if (!r.ok) return []; return (await r.json()).tracks || []; } catch { return []; }
}

// до постройки рельефа: место у города (ровное, сухое, без дорог и рек), площадка выравнивается
export function prepareTracks(G, meta, list, inside, avoid = []) {
  const segs = (lines) => { const out = []; for (const l of lines) { const p = l.pts || l; for (let i = 0; i < p.length - 1; i++) out.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]]); } return out; };
  const rivers = segs(meta.rivers), roads = segs(meta.roads);
  const segD = (s, x, z) => { const [ax, az, bx, bz] = s, vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)); return Math.hypot(ax + vx * t - x, az + vz * t - z); };
  const minD = (arr, x, z, lim) => { let d = 1e9; for (const s of arr) { if (Math.min(s[0], s[2]) > x + lim || Math.max(s[0], s[2]) < x - lim || Math.min(s[1], s[3]) > z + lim || Math.max(s[1], s[3]) < z - lim) continue; d = Math.min(d, segD(s, x, z)); } return d; };
  const placed = [];
  const out = [];
  for (const t of list) {
    const c = meta.cities.find((q) => q.name === t.city); if (!c) continue;
    // от города наружу; на каждом кольце — по ступеням: строго → рядом с дорогой → на склоне → трасса мельче
    const LV = [0, 1, 2, 3, 4].map((relax) => {
      const k = [1, 1, 1, 0.7, 0.5][relax], pts = t.pts.map(([x, z]) => [x * k, z * k]);
      return { relax, pts, R: Math.max(...pts.map(([x, z]) => Math.hypot(x, z))) + WIDTH / 2 + 6, probe: pts.filter((_, i) => i % 6 === 0), gap: relax >= 2 ? 25 : 70, slope: relax >= 2 ? 140 : 70 };
    });
    let best = null;
    for (let e = 40; e <= 700 && !best; e += 30) for (const lv of LV) {
      const { R, probe, gap, slope, relax } = lv, d = c.r + R + e;
      for (let q = 0; q < 32; q++) {
        const a = (q / 32) * Math.PI * 2 + d * 0.01, x = c.x + Math.sin(a) * d, z = c.z - Math.cos(a) * d;
        if (meta.cities.some((o) => o !== c && Math.hypot(o.x - x, o.z - z) < o.r + R + gap)) continue;
        if (placed.some((o) => Math.hypot(o.x - x, o.z - z) < o.R + R + 40)) continue;
        if (avoid.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 100) + R + 60)) continue;
        if (!probe.every(([px, pz]) => inside(x + px, z + pz) && G.lakeW(x + px, z + pz) < 0.01)) continue;
        if (minD(rivers, x, z, R + 60) < R + (relax >= 2 ? 15 : 40)) continue;
        if (!relax && minD(roads, x, z, R + 30) < R + 18) continue;
        const ys = probe.map(([px, pz]) => G.raw(x + px, z + pz)), lo = Math.min(...ys), hi = Math.max(...ys);
        if (hi - lo > slope) continue;
        if (!best || hi - lo < best.score) best = { x, z, y: ys.reduce((s2, v) => s2 + v, 0) / ys.length, score: hi - lo, lv };
      }
      if (best) break;
    }
    if (!best) continue;
    const R = best.lv.R, pts = best.lv.pts, circ = { ...t, x: best.x, z: best.z, y: best.y, R, relax: best.lv.relax, line: pts.map(([px, pz]) => ({ x: best.x + px, z: best.z + pz })) };
    G.flats.push({ x: circ.x, z: circ.z, y: circ.y, r: R + 10, r2: R + 70 });
    placed.push(circ); out.push(circ);
  }
  return out;
}

// разметка заезда: отметки каждые ~110 м, последняя — линия старта; места на старте — «ёлочкой»
export function racePlan(circ, laps = 1) {
  const L = circ.line, n = L.length, cum = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(L[i % n].x - L[i - 1].x, L[i % n].z - L[i - 1].z));
  const len = cum[n], per = Math.max(3, Math.round(len / CP_STEP)), lap = [];
  for (let k = 1; k <= per; k++) { const s = (k / per) * len; let i = 0; while (i < n - 1 && cum[i + 1] < s) i++; const p = L[k === per ? 0 : (i + 1) % n]; lap.push({ x: p.x, z: p.z }); }
  const cps = []; for (let l = 0; l < laps; l++) cps.push(...lap);
  const dx = L[1].x - L[0].x, dz = L[1].z - L[0].z, dl = Math.hypot(dx, dz) || 1, fx = dx / dl, fz = dz / dl;
  const slot = (k) => { // позади линии старта, по очереди слева и справа
    let back = 8 + k * 7, i = n - 1, acc = 0; while (acc < back && i > 0) { acc += Math.hypot(L[i].x - L[(i + 1) % n].x, L[i].z - L[(i + 1) % n].z); i--; }
    const a = L[i], b = L[(i + 1) % n], tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1, side = k % 2 ? -3 : 3;
    return { x: a.x + (tz / tl) * side, z: a.z - (tx / tl) * side, yaw: Math.atan2(tx, tz) };
  };
  return { id: circ.id, name: circ.name, city: circ.city, len: Math.round(len), laps, per, cps, line: L, slot, start: { x: L[0].x, z: L[0].z, yaw: Math.atan2(fx, fz) } };
}

export function buildTracks(scene, G, list) {
  const asphalt = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#2f3134'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) { const v = 38 + Math.random() * 36; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    g.fillStyle = '#f4f4f0'; g.fillRect(4, 0, 4, h); g.fillRect(w - 8, 0, 4, h);
  });
  const kerbT = canvasTex(32, 64, (g, w, h) => { g.fillStyle = '#dc2626'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f8fafc'; g.fillRect(0, h / 2, w, h / 2); });
  const checker = canvasTex(64, 16, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 4, j * 4, 4, 4); } }, false);
  const M = {
    track: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    kerb: new THREE.MeshStandardMaterial({ map: kerbT, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    line: new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    wall: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    post: new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.4 }),
    stand: new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.8 }),
    seat: new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.6 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#450a0a', emissive: '#ef4444', emissiveIntensity: 0 }),
    grid: new THREE.MeshBasicMaterial({ color: '#f1f5f9', transparent: true, opacity: 0.85, depthWrite: false }),
  };
  const groups = [], gantries = new Map();
  for (const c of list) {
    const g = new THREE.Group(); g.userData.track = c.id;
    const L = c.line, n = L.length, Y = (x, z) => G.H(x, z);
    const norm = L.map((p, i) => { const a = L[(i - 1 + n) % n], b = L[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dz / l, z: -dx / l, tx: dx / l, tz: dz / l }; });
    // полоса с наложением по длине; off0..off1 — поперечный сдвиг от оси (вправо — минус нормали)
    const strip = (off0, off1, lift, mat, vScale) => {
      const pos = [], uv = [], idx = []; let v = 0;
      for (let i = 0; i <= n; i++) {
        const k = i % n, p = L[k], q = norm[k];
        if (i) v += Math.hypot(p.x - L[i - 1].x, p.z - L[i - 1].z) / vScale;
        for (const [o, u] of [[off0, 0], [off1, 1]]) { const x = p.x + q.x * o, z = p.z + q.z * o; pos.push(x, Y(x, z) + lift, z); uv.push(u, v); }
        if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      // нормали вверх (полоса почти плоская), чтобы не было тёмной изнанки
      const nr = geo.attributes.normal; for (let i = 0; i < nr.count; i++) { if (nr.getY(i) < 0) nr.setXYZ(i, -nr.getX(i), -nr.getY(i), -nr.getZ(i)); }
      const m = new THREE.Mesh(geo, mat); m.material.side = THREE.DoubleSide; m.receiveShadow = true; g.add(m); return m;
    };
    strip(-WIDTH / 2, WIDTH / 2, 0.22, M.track, 24);
    strip(WIDTH / 2, WIDTH / 2 + 1.3, 0.24, M.kerb, 4);
    strip(-WIDTH / 2 - 1.3, -WIDTH / 2, 0.24, M.kerb, 4);
    // отбойники красно-белыми секциями по обе стороны
    const seg = [], step = 2;
    for (let i = 0; i < n; i += step) { const p = L[i], q = norm[i]; for (const s of [-1, 1]) seg.push({ x: p.x + q.x * s * (WIDTH / 2 + 5), z: p.z + q.z * s * (WIDTH / 2 + 5), yaw: Math.atan2(q.tx, q.tz), red: (i / step + (s > 0 ? 1 : 0)) % 2 === 0 }); }
    // не ставим отбойник поперёк самой трассы (там, где она проходит рядом сама с собой)
    const free = seg.filter((s) => { let d = 1e9; for (let i = 0; i < n; i += 2) d = Math.min(d, Math.hypot(L[i].x - s.x, L[i].z - s.z)); return d > WIDTH / 2 + 3; });
    const wall = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.9, step * 6 + 0.3).translate(0, 0.45, 0), M.wall, free.length), m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    free.forEach((s, i) => { qq.setFromAxisAngle(up, s.yaw); m4.compose(new THREE.Vector3(s.x, Y(s.x, s.z), s.z), qq, one); wall.setMatrixAt(i, m4); wall.setColorAt(i, col.set(s.red ? '#dc2626' : '#f8fafc')); });
    wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
    // линия старта, арка с огнями, места на старте, трибуна
    const s0 = L[0], q0 = norm[0], yaw0 = Math.atan2(q0.tx, q0.tz), y0 = Y(s0.x, s0.z);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, 2).rotateX(-Math.PI / 2), M.line); line.position.set(s0.x, y0 + 0.27, s0.z); line.rotation.y = yaw0 + Math.PI / 2; g.add(line);
    const arch = new THREE.Group(); arch.position.set(s0.x, y0, s0.z); arch.rotation.y = yaw0;
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), M.post); p.position.set(sx * (WIDTH / 2 + 2), 3.5, 0); p.castShadow = true; arch.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(WIDTH + 4.6, 1.4, 0.8), M.post); beam.position.y = 7; arch.add(beam);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH + 2, 1.1), new THREE.MeshBasicMaterial({ map: canvasTex(512, 48, (g2, w, h) => { g2.fillStyle = '#0f172a'; g2.fillRect(0, 0, w, h); g2.fillStyle = '#facc15'; let fs = 30; do { g2.font = `700 ${fs}px system-ui`; fs -= 2; } while (fs > 12 && g2.measureText(`🏁 ${c.name} · ${c.city}`).width > w - 16); g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText(`🏁 ${c.name} · ${c.city}`, w / 2, h / 2 + 1); }, false), side: THREE.DoubleSide }));
    banner.position.set(0, 7, 0.42); banner.rotation.y = Math.PI; arch.add(banner);
    const b2 = banner.clone(); b2.position.z = -0.42; b2.rotation.y = 0; arch.add(b2);
    const lamps = [];
    for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), M.lamp.clone()); l.position.set((k - 2) * 1.2, 6, -0.5); arch.add(l); lamps.push(l); }
    g.add(arch); gantries.set(c.id, lamps);
    const plan = racePlan(c, 1);
    for (let k = 0; k < 8; k++) { const s = plan.slot(k), r = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.35).rotateX(-Math.PI / 2), M.grid); r.position.set(s.x + Math.sin(s.yaw) * 2.6, Y(s.x, s.z) + 0.28, s.z + Math.cos(s.yaw) * 2.6); r.rotation.y = s.yaw; g.add(r); }
    // трибуна снаружи от старта
    const side = (() => { const cx = L.reduce((a, p) => a + p.x, 0) / n, cz = L.reduce((a, p) => a + p.z, 0) / n; return (s0.x + q0.x * 10 - cx) ** 2 + (s0.z + q0.z * 10 - cz) ** 2 > (s0.x - cx) ** 2 + (s0.z - cz) ** 2 ? 1 : -1; })();
    const st = new THREE.Group(); st.position.set(s0.x + q0.x * side * (WIDTH / 2 + 14), 0, s0.z + q0.z * side * (WIDTH / 2 + 14)); st.position.y = Y(st.position.x, st.position.z); st.rotation.y = yaw0 + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    for (let r = 0; r < 5; r++) { const b = new THREE.Mesh(new THREE.BoxGeometry(30, 0.8, 1.6), r % 2 ? M.seat : M.stand); b.position.set(0, 0.4 + r * 0.8, -r * 1.6); b.castShadow = b.receiveShadow = true; st.add(b); }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(31, 0.3, 9), M.post); roof.position.set(0, 7, -3.2); st.add(roof);
    for (const sx of [-15, 15]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 0.4), M.post); p.position.set(sx, 3.5, -7); st.add(p); }
    g.add(st);
    scene.add(g); groups.push(g);
  }
  return {
    tick(p, far) { for (const g of groups) { const c = list.find((q) => q.id === g.userData.track); g.visible = Math.hypot(c.x - p.x, c.z - p.z) < far + c.R + 200; } },
    lights(id, k) { const ls = gantries.get(id); if (!ls) return; ls.forEach((l, i) => { l.material.emissiveIntensity = k === 'go' ? 0 : i < k ? 3 : 0; l.material.emissive.set(k === 'go' ? '#22c55e' : '#ef4444'); }); },
    dispose() { for (const g of groups) { scene.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); } },
  };
}
