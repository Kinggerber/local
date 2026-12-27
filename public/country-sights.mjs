// «Страна»: узнаваемые места — Чарвакское водохранилище с плотиной, канатная дорога в Чимгане,
// кладбище кораблей на дне Арала у Муйнака, юрточный лагерь у Айдаркуля. Общий стиль, не копии конкретных сооружений.
import * as THREE from './vendor/three/three.module.min.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';

export const SIGHTS = [
  { id: 'charvak', name: 'Чарвакское водохранилище', icon: '🏞', lat: 41.632, lon: 70.035, r: 100 },
  { id: 'chimgan', name: 'Чимган', icon: '🚡', lat: 41.548, lon: 70.012, r: 110 },
  { id: 'aral', name: 'Кладбище кораблей · Муйнак', icon: '⚓', lat: 43.83, lon: 59.05, r: 90 },
  { id: 'aydar', name: 'Юрты у Айдаркуля', icon: '⛺', lat: 40.96, lon: 66.75, r: 80 },
  { id: 'kala', name: 'Древние крепости Хорезма', icon: '🏰', lat: 42.29, lon: 61.03, r: 90 },
  { id: 'karavan', name: 'Караван-сарай в Кызылкуме', icon: '🐪', lat: 41.05, lon: 64.2, r: 80 },
  { id: 'tudakul', name: 'Пляж на Тудакуле', icon: '🏖', lat: 39.86, lon: 64.87, r: 100 },
  { id: 'zaamin', name: 'Арчовый лес в Заамине', icon: '🌲', lat: 39.64, lon: 68.42, r: 90 },
];

const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// до постройки рельефа: координаты мест и чаша Чарвака (её нет в данных Natural Earth)
export function prepareSights(G, meta, inside) {
  const P = meta.proj, out = SIGHTS.map((s) => ({ ...s, x: (s.lon - P.lon0) * P.kx, z: -(s.lat - P.lat0) * P.kz }));
  const ch = out.find((s) => s.id === 'charvak');
  { // эллипс вдоль долины с юго-запада на северо-восток, уровень — по низким точкам берега
    const ang = -0.32, ca = Math.cos(ang), sa = Math.sin(ang), rx = 88, rz = 26, rim = [];
    for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2, lx = Math.cos(a) * rx * 1.08, lz = Math.sin(a) * rz * 1.08; rim.push(G.raw(ch.x + lx * ca - lz * sa, ch.z + lx * sa + lz * ca)); }
    rim.sort((a, b) => a - b);
    ch.basin = { x: ch.x, z: ch.z, rx, rz, ca, sa, R: rx * 1.6, level: rim[Math.floor(rim.length * 0.2)] - 0.4, ang };
    G.basins.push(ch.basin);
  }
  // кладбище кораблей: на сухом дне, подальше от русла Амударьи и от домов Муйнака
  const riverD = (x, z) => { let d = 1e9; for (const r of meta.rivers) { const pts = r.pts || r; for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)); d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t)); } } return d; };
  const cityD = (x, z) => Math.min(...meta.cities.map((c) => Math.hypot(c.x - x, c.z - z) - (c.r || 100)));
  const ar = out.find((s) => s.id === 'aral');
  find: for (let rad = 0; rad <= 400; rad += 20) for (let k = 0; k < Math.max(1, rad / 5); k++) {
    const a = (k / Math.max(1, rad / 5)) * Math.PI * 2, x = ar.x + Math.sin(a) * rad, z = ar.z - Math.cos(a) * rad;
    if (riverD(x, z) > 95 && cityD(x, z) > 70 && G.lakeW(x, z) < 0.02 && inside(x, z)) { ar.x = x; ar.z = z; break find; }
  }
  // юрты: на берегу Айдаркуля, не в воде
  const ay = out.find((s) => s.id === 'aydar');
  for (let k = 0; k < 40 && G.lakeW(ay.x, ay.z) > 0.02; k++) ay.z -= 6;
  ay.z -= 25;
  // Тудакуль: если в данных нет воды — своя чаша, как у Чарвака
  const td = out.find((s) => s.id === 'tudakul');
  if (G.lakeW(td.x, td.z) < 0.3) {
    const ang = 0.5, ca = Math.cos(ang), sa = Math.sin(ang), rx = 70, rz = 38, rim = [];
    for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2, lx = Math.cos(a) * rx * 1.1, lz = Math.sin(a) * rz * 1.1; rim.push(G.raw(td.x + lx * ca - lz * sa, td.z + lx * sa + lz * ca)); }
    rim.sort((a, b) => a - b);
    td.basin = { x: td.x, z: td.z, rx, rz, ca, sa, R: rx * 1.6, level: rim[Math.floor(rim.length * 0.2)] - 0.4, ang };
    G.basins.push(td.basin);
  }
  // крепость, караван-сарай, лес — на сухом месте, подальше от рек и городов
  for (const id of ['kala', 'karavan', 'zaamin']) {
    const q = out.find((s) => s.id === id);
    find2: for (let rad = 0; rad <= 300; rad += 15) for (let k = 0; k < Math.max(1, rad / 5); k++) {
      const a = (k / Math.max(1, rad / 5)) * Math.PI * 2, x = q.x + Math.sin(a) * rad, z = q.z - Math.cos(a) * rad;
      if (riverD(x, z) > 60 && cityD(x, z) > 60 && G.lakeW(x, z) < 0.02 && inside(x, z)) { q.x = x; q.z = z; break find2; }
    }
  }
  for (const s of out) s.inside = inside(s.x, s.z);
  return out;
}

function mat(MS) {
  if (MS.cache) return MS.cache;
  const rust = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#6b3a20'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const x = hash(i, 1) * w, y = hash(i, 2) * h, r = 2 + hash(i, 3) * 14; g.fillStyle = ['#8a4a22', '#4b2a18', '#a0602f', '#5c5048', '#3b2b22'][i % 5] + '99'; g.beginPath(); g.ellipse(x, y, r, r * (0.4 + hash(i, 4)), hash(i, 5) * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = '#2b1c1488'; g.fillRect(hash(i, 6) * w, hash(i, 7) * h, 2, 10 + hash(i, 8) * 60); } // потёки
  });
  rust.repeat.set(2, 1);
  const felt = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#efe7d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9f1d20'; g.fillRect(0, 6, w, 7); g.fillStyle = '#1e3a8a'; g.fillRect(0, 14, w, 3);
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#9f1d20'; g.beginPath(); g.moveTo(x, 17); g.lineTo(x + 8, 25); g.lineTo(x + 16, 17); g.fill(); } // узор по поясу
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(120,100,70,${hash(i, 9) * 0.08})`; g.fillRect(hash(i, 1) * w, 26 + hash(i, 2) * 38, 3, 3); }
  });
  felt.repeat.set(3, 1);
  MS.cache = {
    rust: new THREE.MeshStandardMaterial({ map: rust, roughness: 0.92, metalness: 0.35 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#b9b4a8', roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: '#8c939c', roughness: 0.5, metalness: 0.7 }),
    felt: new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 }),
    roofFelt: new THREE.MeshStandardMaterial({ color: '#e5dccb', roughness: 0.95 }),
    door: new THREE.MeshStandardMaterial({ color: '#8a2a1a', roughness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: '#7a5532', roughness: 0.85 }),
    roof: new THREE.MeshStandardMaterial({ color: '#6b2a20', roughness: 0.7 }),
    chair: new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.5, metalness: 0.2 }),
    fire: new THREE.MeshStandardMaterial({ color: '#ff7a18', emissive: '#ff5a00', emissiveIntensity: 0.4 }),
    clay: new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#c9a77a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { g.fillStyle = ['#b8946a', '#d6b88c', '#a8845c'][i % 3] + '88'; g.fillRect(hash(i, 21) * w, hash(i, 22) * h, 2 + hash(i, 23) * 6, 1 + hash(i, 24) * 3); } for (let y = 8; y < h; y += 12) { g.fillStyle = '#a8845c55'; g.fillRect(0, y, w, 1); } }), roughness: 1 }),
    camel: new THREE.MeshStandardMaterial({ color: '#b08350', roughness: 0.95 }),
    archa: new THREE.MeshStandardMaterial({ color: '#2f4f2a', roughness: 0.95 }),
    trunk: new THREE.MeshStandardMaterial({ color: '#5a3d24', roughness: 0.9 }),
    sandB: new THREE.MeshStandardMaterial({ color: '#e8d6a8', roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    umb: [new THREE.MeshStandardMaterial({ color: '#0ea5e9', roughness: 0.7, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.7, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.7, side: THREE.DoubleSide })],
    suzani: new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#9f1d20'; g.fillRect(0, 0, w, h); g.fillStyle = '#facc15'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(8 + i * 16, 8 + j * 16, 5, 0, 7); g.fill(); } g.fillStyle = '#1e3a8a'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(6 + i * 16, 6 + j * 16, 4, 4); }), roughness: 0.9 }),
  };
  return MS.cache;
}

// корпус старого судна: заострённый нос, скошенная корма, рубка и мачта
function shipGeo() {
  // корпус: острый нос, приподнятый к носу и корме борт (седловатость), сужение к килю
  const g = new THREE.BoxGeometry(6, 5, 26, 6, 4, 16), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = z / 13, bow = Math.max(0, t), keel = (2.5 - y) / 5; // keel: 0 — палуба, 1 — киль
    x *= (1 - Math.pow(bow, 1.6) * 0.97) * (1 - keel * keel * 0.7) * (t < -0.85 ? 0.9 : 1);
    if (y > 0) y += t * t * 1.3; // борт выше к носу и корме
    p.setXYZ(i, x, y + 2.5, z);
  }
  g.computeVertexNormals();
  const cabin = new THREE.BoxGeometry(4.2, 3, 6).translate(0, 6.4, -7), bridge = new THREE.BoxGeometry(3.4, 1.6, 3.4).translate(0, 8.7, -7.6);
  const mast = new THREE.CylinderGeometry(0.14, 0.2, 9, 6).translate(0, 9, 4), stack = new THREE.CylinderGeometry(0.6, 0.7, 2.6, 10).translate(0, 8.8, -11);
  return mergeGeometries([g.toNonIndexed(), cabin.toNonIndexed(), bridge.toNonIndexed(), mast.toNonIndexed(), stack.toNonIndexed()]);
}

function topchan(S) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 2.4).translate(0, 0.6, 0), S.wood); g.add(base);
  for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.15).translate(x, 0.3, z), S.wood); g.add(l); }
  for (const [x, z, w, d] of [[0, -1.15, 2.4, 0.1], [-1.15, 0, 0.1, 2.4], [1.15, 0, 0.1, 2.4]]) g.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d).translate(x, 0.95, z), S.wood)); // перильца с трёх сторон
  g.add(new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.05, 2.1).translate(0, 0.72, 0), S.suzani));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.6).translate(0, 0.86, 0.2), S.wood)); // низкий столик
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return g;
}
function camelGeo() {
  const parts = [
    new THREE.BoxGeometry(0.9, 0.9, 2.2).translate(0, 1.9, 0),
    new THREE.SphereGeometry(0.55, 10, 8).scale(1, 0.9, 1.2).translate(0, 2.5, 0.1), // горб
    new THREE.CylinderGeometry(0.2, 0.28, 1.4, 6).rotateX(-0.6).translate(0, 2.6, 1.35), // шея
    new THREE.BoxGeometry(0.35, 0.4, 0.8).translate(0, 3.2, 1.85), // голова
  ];
  for (const [x, z] of [[-0.3, -0.8], [0.3, -0.8], [-0.3, 0.8], [0.3, 0.8]]) parts.push(new THREE.CylinderGeometry(0.1, 0.12, 1.5, 6).translate(x, 0.75, z));
  return mergeGeometries(parts.map((q) => q.toNonIndexed()));
}

export function buildSights(scene, G, list, M) {
  const S = mat(buildSights), groups = [], waters = [];
  let fires = [], chairs = null, cable = null, camels = null;
  for (const s of list) {
    const g = new THREE.Group(); g.userData.sight = s.id; scene.add(g); groups.push(g);
    if (s.id === 'charvak') {
      const b = s.basin, sh = new THREE.Shape(); sh.absellipse(0, 0, b.rx * 1.12, b.rz * 1.12, 0, Math.PI * 2, false, 0);
      const w = new THREE.Mesh(new THREE.ShapeGeometry(sh, 64).rotateX(-Math.PI / 2), M.water); w.position.set(b.x, b.level, b.z); w.rotation.y = -b.ang; w.receiveShadow = true; g.add(w); waters.push(w);
      // плотина на юго-западном конце: насыпь с бетонным гребнем
      const dx = -b.ca, dz = -b.sa, px = b.x + dx * b.rx * 1.02, pz = b.z + dz * b.rx * 1.02, len = b.rz * 2.6;
      const crest = new THREE.Mesh(new THREE.BoxGeometry(10, 1.2, len), S.concrete); crest.position.set(px, b.level + 1.8, pz); crest.rotation.y = -b.ang; crest.castShadow = crest.receiveShadow = true; g.add(crest);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(4, 22, 14, 4, 1).rotateY(Math.PI / 4).scale(1, 1, len / 31), S.concrete); body.position.set(px - dx * 4, b.level - 5.2, pz - dz * 4); body.rotation.y = -b.ang; body.receiveShadow = true; g.add(body);
      for (const sd of [-1, 1]) for (let k = -4; k <= 4; k++) { const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 3, 6), S.steel); const t = (k * len) / 9.5; lp.position.set(px + b.sa * t + dx * sd * 4.6, b.level + 3.6, pz - b.ca * t + dz * sd * 4.6); g.add(lp); } // фонари вдоль гребня
      { // стоянка на берегу сбоку: выше воды, машина смотрит на воду
        let best = null;
        for (const sd of [-1, 1]) for (const f of [1.35, 1.6, 1.9, 2.3]) for (const al of [-0.4, 0, 0.4]) { const lx = al * b.rx, lz = sd * b.rz * f, x = b.x + lx * b.ca - lz * b.sa, z = b.z + lx * b.sa + lz * b.ca, h = G.H(x, z); if (h > b.level + 0.8 && (!best || h < best.h)) best = { x, z, h, yaw: Math.atan2(b.x + lx * b.ca - x, b.z + lx * b.sa - z) }; }
        s.spot = best || { x: px + dx * 18, z: pz + dz * 18, yaw: Math.atan2(-dx, -dz) };
      }
    } else if (s.id === 'chimgan') {
      // канатная дорога вверх по склону: опоры, трос, кресла; у подножия — домики с крутыми крышами
      let best = null; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, h = G.H(s.x + Math.sin(a) * 120, s.z + Math.cos(a) * 120); if (!best || h > best.h) best = { a, h }; }
      const a = best.a, ux = Math.sin(a), uz = Math.cos(a), N = 7, pts = [];
      for (let k = 0; k <= N; k++) { const d = (k / N) * 120, x = s.x + ux * d, z = s.z + uz * d, y = G.H(x, z); pts.push(new THREE.Vector3(x, y + 9, z));
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 9, 6).translate(0, 4.5, 0), S.steel); tower.position.set(x, y, z); tower.castShadow = true; g.add(tower);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.3), S.steel); arm.position.set(x, y + 9, z); arm.rotation.y = a + Math.PI / 2; g.add(arm); }
      const curve = new THREE.CatmullRomCurve3(pts), lineG = new THREE.BufferGeometry().setFromPoints(curve.getPoints(120));
      for (const off of [-1.4, 1.4]) { const l = new THREE.Line(lineG, new THREE.LineBasicMaterial({ color: '#222' })); l.position.set(Math.cos(a) * off, 0, -Math.sin(a) * off); g.add(l); }
      const chairG = mergeGeometries([new THREE.BoxGeometry(1.2, 0.15, 0.6).translate(0, -2.2, 0), new THREE.BoxGeometry(1.2, 0.7, 0.12).translate(0, -1.9, -0.28), new THREE.CylinderGeometry(0.04, 0.04, 2, 4).translate(0, -1, 0)]);
      chairs = { mesh: new THREE.InstancedMesh(chairG, S.chair, 16), path: curve.getSpacedPoints(240), a, t: 0 }; chairs.mesh.castShadow = true; g.add(chairs.mesh); cable = chairs;
      for (let k = 0; k < 5; k++) { // домики-шале
        const d = -14 - k * 9, side = k % 2 ? 1 : -1, x = s.x + ux * d + Math.cos(a) * side * 12, z = s.z + uz * d - Math.sin(a) * side * 12, y = G.H(x, z);
        const house = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 5).translate(0, 1.5, 0), S.wood); house.position.set(x, y, z); house.rotation.y = a; house.castShadow = true; g.add(house);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.3, 3.4, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.85).translate(0, 4.6, 0), S.roof); roof.position.copy(house.position); roof.rotation.y = a; roof.castShadow = true; g.add(roof);
      }
      { let d = 60; while (d > 12 && G.lakeW(s.x - ux * d, s.z - uz * d) > 0.02) d -= 4; s.spot = { x: s.x - ux * d, z: s.z - uz * d, yaw: a }; } // ниже по склону, но не в воде Чарвака
    } else if (s.id === 'aral') {
      const geo = shipGeo();
      // бывшее дно: песок с солью
      const bed = new THREE.Mesh(new THREE.CircleGeometry(105, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g2, w, h) => { g2.fillStyle = '#b9a67f'; g2.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { g2.fillStyle = hash(i, 11) > 0.8 ? '#ece6d466' : '#9c8a6466'; g2.fillRect(hash(i, 12) * w, hash(i, 13) * h, 1 + hash(i, 14) * 4, 1 + hash(i, 15) * 3); } }), roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, transparent: true, opacity: 0.93 }));
      bed.material.map.repeat.set(10, 10); bed.position.set(s.x, G.H(s.x, s.z) + 0.15, s.z); bed.receiveShadow = true; g.add(bed);
      for (let k = 0; k < 7; k++) {
        const x = s.x + (hash(k, 1) - 0.5) * 140, z = s.z + (hash(k, 2) - 0.5) * 90, y = G.H(x, z);
        const ship = new THREE.Mesh(geo, S.rust); ship.position.set(x, y - 1.2, z); ship.rotation.set((hash(k, 3) - 0.5) * 0.12, hash(k, 4) * 6.28, (hash(k, 5) - 0.5) * 0.35); ship.scale.setScalar(0.85 + hash(k, 6) * 0.5); ship.castShadow = ship.receiveShadow = true; g.add(ship);
      }
      s.spot = { x: s.x, z: s.z + 75, yaw: Math.PI };
    } else if (s.id === 'aydar') {
      const wall = new THREE.CylinderGeometry(3, 3, 2.2, 24, 1, true).translate(0, 1.1, 0), roofG = new THREE.ConeGeometry(3.25, 1.7, 24, 1, true).translate(0, 3.05, 0), doorG = new THREE.BoxGeometry(1, 1.7, 0.2).translate(0, 0.85, 3);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2, x = s.x + Math.sin(a) * 16, z = s.z + Math.cos(a) * 16, y = G.H(x, z), yr = new THREE.Group();
        yr.add(new THREE.Mesh(wall, S.felt), new THREE.Mesh(roofG, S.roofFelt), new THREE.Mesh(doorG, S.door));
        yr.position.set(x, y, z); yr.rotation.y = a + Math.PI; yr.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.add(yr);
      }
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 8).translate(0, 0.55, 0), S.fire); fire.position.set(s.x, G.H(s.x, s.z), s.z); g.add(fire);
      const light = new THREE.PointLight('#ff8a30', 0, 30, 1.6); light.position.set(s.x, G.H(s.x, s.z) + 1.5, s.z); g.add(light); fires.push({ fire, light });
      s.spot = { x: s.x, z: s.z + 30, yaw: Math.PI };
    } else if (s.id === 'kala') {
      // крепость из сырцового кирпича: овальная стена с полукруглыми башнями, часть стены обвалилась; рядом вторая — поменьше
      for (const [ox, oz, R, H] of [[0, 0, 26, 9], [62, 38, 14, 7]]) {
        const cx = s.x + ox, cz = s.z + oz, y0 = G.H(cx, cz), N = Math.round(R * 1.6);
        for (let k = 0; k < N; k++) {
          if (hash(k, R) < 0.12) continue; // проломы
          const a = (k / N) * Math.PI * 2, x = cx + Math.cos(a) * R * 1.15, z = cz + Math.sin(a) * R, hh = H * (0.65 + hash(k, 3) * 0.35);
          const seg = new THREE.Mesh(new THREE.BoxGeometry(2.6, hh, (Math.PI * 2 * R) / N + 0.6).translate(0, hh / 2, 0), S.clay); seg.position.set(x, y0 - 0.4, z); seg.rotation.y = -a; seg.castShadow = seg.receiveShadow = true; g.add(seg);
          if (k % 4 === 0) { const t = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.9, hh + 1.2, 10).translate(0, (hh + 1.2) / 2, 0), S.clay); t.position.set(cx + Math.cos(a) * (R * 1.15 + 1.6), y0 - 0.4, cz + Math.sin(a) * (R + 1.6)); t.castShadow = true; g.add(t); }
        }
        const gate = new THREE.Mesh(new THREE.BoxGeometry(6, H + 2, 6).translate(0, (H + 2) / 2, 0), S.clay); gate.position.set(cx, y0 - 0.4, cz + R + 3); g.add(gate);
      }
      s.spot = { x: s.x, z: s.z + 60, yaw: Math.PI };
    } else if (s.id === 'karavan') {
      // караван-сарай: квадратный двор с аркадой, портал у входа; рядом колодец и караван верблюдов
      const y0 = G.H(s.x, s.z), W = 34, Hh = 6;
      for (const [x, z, w, d] of [[0, -W / 2, W, 3], [-W / 2, 0, 3, W], [W / 2, 0, 3, W], [-W / 4 - 3, W / 2, W / 2 - 6, 3], [W / 4 + 3, W / 2, W / 2 - 6, 3]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, Hh, d).translate(0, Hh / 2, 0), S.clay); m.position.set(s.x + x, y0 - 0.3, s.z + z); m.castShadow = m.receiveShadow = true; g.add(m); }
      const portal = new THREE.Mesh(new THREE.BoxGeometry(12, 11, 4).translate(0, 5.5, 0), S.clay); portal.position.set(s.x, y0 - 0.3, s.z + W / 2 + 0.5); portal.castShadow = true; g.add(portal);
      const arch = new THREE.Mesh(new THREE.BoxGeometry(5, 7, 4.4).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: '#3b2b1e', roughness: 1 })); arch.position.copy(portal.position); g.add(arch);
      for (let k = 0; k < 4; k++) { const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), S.clay); dome.position.set(s.x + (k - 1.5) * 8, y0 + Hh - 0.3, s.z - W / 2); g.add(dome); }
      const well = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 1, 14), S.concrete); well.position.set(s.x, y0 + 0.2, s.z); g.add(well);
      const tc = topchan(S); tc.position.set(s.x + 8, y0, s.z + 4); g.add(tc);
      camels = { mesh: new THREE.InstancedMesh(camelGeo(), S.camel, 5), x: s.x, z: s.z, R: 48, t: 0 }; camels.mesh.castShadow = true; g.add(camels.mesh);
      s.spot = { x: s.x, z: s.z + 52, yaw: Math.PI };
    } else if (s.id === 'tudakul') {
      const b = s.basin;
      if (b) { const sh = new THREE.Shape(); sh.absellipse(0, 0, b.rx * 1.12, b.rz * 1.12, 0, Math.PI * 2, false, 0); const w = new THREE.Mesh(new THREE.ShapeGeometry(sh, 64).rotateX(-Math.PI / 2), M.water); w.position.set(b.x, b.level, b.z); w.rotation.y = -b.ang; w.receiveShadow = true; g.add(w); waters.push(w); }
      // пляж на южном берегу: песок, зонтики, топчаны
      const R = b ? b.rz * 1.12 : 30, nx = b ? -b.sa : 0, nz = b ? b.ca : 1, bx = s.x + nx * (R + 14), bz = s.z + nz * (R + 14), by = G.H(bx, bz);
      const sand = new THREE.Mesh(new THREE.CircleGeometry(26, 32).scale(1.6, 1, 0.6).rotateX(-Math.PI / 2), S.sandB); sand.position.set(bx, by + 0.12, bz); sand.rotation.y = b ? -b.ang : 0; sand.receiveShadow = true; g.add(sand);
      const tx = b ? b.ca : 1, tz = b ? b.sa : 0;
      for (let k = 0; k < 7; k++) {
        const d = (k - 3) * 9, x = bx + tx * d, z = bz + tz * d, y = G.H(x, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), S.steel); pole.position.set(x, y, z); g.add(pole);
        const top = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.6, 12, 1, true).translate(0, 2.6, 0), S.umb[k % 3]); top.position.set(x, y, z); top.castShadow = true; g.add(top);
        if (k % 2 === 0) { const tc = topchan(S); tc.position.set(x + nx * 4, G.H(x + nx * 4, z + nz * 4), z + nz * 4); tc.rotation.y = Math.atan2(-nx, -nz); g.add(tc); }
      }
      s.spot = { x: bx + nx * 16, z: bz + nz * 16, yaw: Math.atan2(-nx, -nz) };
    } else if (s.id === 'zaamin') {
      // арча — можжевельник: тёмные конусы на склоне; смотровая площадка с топчанами
      const coneG = new THREE.ConeGeometry(1.7, 5.5, 7).translate(0, 4.2, 0), trunkG = new THREE.CylinderGeometry(0.22, 0.32, 1.6, 6).translate(0, 0.8, 0), n = 90;
      const crowns = new THREE.InstancedMesh(coneG, S.archa, n), trunks = new THREE.InstancedMesh(trunkG, S.trunk, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
      for (let k = 0; k < n; k++) { const a = hash(k, 31) * 6.28, r = 12 + hash(k, 32) * 75, x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r, k2 = 0.7 + hash(k, 33) * 0.7; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(k, 34) * 6); m4.compose(v.set(x, G.H(x, z) - 0.2, z), q, sc.set(k2, k2 * (0.8 + hash(k, 35) * 0.5), k2)); crowns.setMatrixAt(k, m4); trunks.setMatrixAt(k, m4); }
      crowns.castShadow = trunks.castShadow = true; g.add(crowns, trunks);
      const y0 = G.H(s.x, s.z), deck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.3, 8).translate(0, 0.15, 0), S.wood); deck.position.set(s.x, y0, s.z); deck.receiveShadow = true; g.add(deck);
      for (const dx of [-3, 3]) { const tc = topchan(S); tc.position.set(s.x + dx, y0 + 0.3, s.z); g.add(tc); }
      s.spot = { x: s.x, z: s.z + 14, yaw: Math.PI };
    }
  }
  return {
    groups,
    tick(dt, p, far) {
      for (const g of groups) { const s = list.find((q) => q.id === g.userData.sight); g.visible = Math.hypot(s.x - p.x, s.z - p.z) < far + 200; }
      if (chairs && chairs.mesh.parent.visible) { // кресла едут по тросу: вверх по одной стороне, вниз по другой
        chairs.t = (((chairs.t + Math.max(0, dt) * 0.02) % 1) + 1) % 1; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), chairs.a), v = new THREE.Vector3();
        for (let i = 0; i < 16; i++) { const up = i % 2 === 0, u = (chairs.t + Math.floor(i / 2) / 8) % 1, pt = chairs.path[Math.min(240, Math.round((up ? u : 1 - u) * 240))]; v.set(pt.x + Math.cos(chairs.a) * (up ? 1.4 : -1.4), pt.y, pt.z - Math.sin(chairs.a) * (up ? 1.4 : -1.4)); m4.compose(v, q, new THREE.Vector3(1, 1, 1)); chairs.mesh.setMatrixAt(i, m4); }
        chairs.mesh.instanceMatrix.needsUpdate = true;
      }
      if (camels && camels.mesh.parent.visible) { // караван идёт по кругу вокруг сарая
        camels.t += Math.max(0, dt) * 0.03; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < 5; i++) { const a = camels.t - i * 0.09, x = camels.x + Math.cos(a) * camels.R, z = camels.z + Math.sin(a) * camels.R; q.setFromAxisAngle(up, Math.atan2(-Math.sin(a), Math.cos(a))); m4.compose(v.set(x, G.H(x, z) + Math.abs(Math.sin(camels.t * 40 + i)) * 0.08, z), q, one); camels.mesh.setMatrixAt(i, m4); }
        camels.mesh.instanceMatrix.needsUpdate = true;
      }
      for (const f of fires) if (f.light.intensity > 0) f.light.intensity = 26 + Math.sin(performance.now() / 90) * 6;
    },
    setNight(dark) { for (const f of fires) { f.light.intensity = dark ? 26 : 0; f.fire.material.emissiveIntensity = dark ? 3 : 0.4; } },
    hasCable: () => !!cable,
    dispose() { for (const g of groups) scene.remove(g); },
  };
}
