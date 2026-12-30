// Болид «Формулы X» для «Большой карты»: берёт машину прямо из нашей игры public/formula и складывает в компактный файл.
// Запуск: NODE_PATH=$(npm root -g) node tools/build-formula-car.js → public/autos/formula.bin, formula.json, formula-<команда>-s|t.webp
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const root = path.join(__dirname, '..', 'public'), OUT = path.join(root, 'autos');
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, path.normalize(p)); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end('{}'); }
  let b = fs.readFileSync(f); if (p === '/formula/index.html') b = Buffer.from(b.toString().replace('scene.add(car);buildCockpit', 'Object.assign(window,{__car:car,__T:THREE,__teams:TEAMS,__livery:liveryOf,__draw:drawLivery,__lx:[LX0,LXL]});scene.add(car);buildCockpit'));
  r.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream' }); r.end(b);
}).listen(3791);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage();
  await p.goto('http://localhost:3791/formula/#tcity'); await p.waitForFunction(() => window.__car, null, { timeout: 60000 });
  const R = await p.evaluate(() => {
    const T = __T, car = __car, u = car.userData; car.position.set(0, 0, 0); car.rotation.set(0, 0, 0); car.updateMatrixWorld(true);
    const far = new Set([u.mid, u.far].filter(Boolean)), groups = { body: [], w0: [], w1: [], w2: [], w3: [] };
    const avg = (m) => { const i = m.map?.image; if (!i?.width) return null; const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, 1, 1); return new T.Color(`rgb(${[...g.getImageData(0, 0, 1, 1).data].slice(0, 3)})`); };
    const wheels = u.wheels.map((w) => w.getWorldPosition(new T.Vector3()));
    const inWheel = (o) => { for (let q = o; q; q = q.parent) { const i = u.wheels.indexOf(q); if (i >= 0) return i; } return -1; };
    const walk = (o) => {
      if (!o.visible || far.has(o)) return; for (const c of o.children) walk(c); if (!o.isMesh) return; const m = o.material; if (Array.isArray(m) || m.transparent || m.visible === false || m.isShaderMaterial) return;
      const liv = m.type === 'MeshPhysicalMaterial' && /livery/.test(m.customProgramCacheKey?.() || '') ? 1 : 0, G = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = G.attributes.position, N = G.attributes.normal, w = inWheel(o), at = w < 0 ? null : wheels[w], v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(o.matrixWorld), flip = o.matrixWorld.determinant() < 0;
      const c = (avg(m) || m.color).clone(), k = [c.r, c.g, c.b].map((q) => Math.round(Math.sqrt(q) * 255)), pc = [u.paint?.color?.getHex?.()], own = m.isMeshPhysicalMaterial && !liv && pc.includes(m.color.getHex()) ? 2 : 0; // краска кузова без рисунка
      const a = groups[w < 0 ? 'body' : 'w' + w];
      for (let t = 0; t < P.count; t += 3) for (const q of flip ? [0, 2, 1] : [0, 1, 2]) { v.fromBufferAttribute(P, t + q).applyMatrix4(o.matrixWorld); if (at) v.sub(at); n.fromBufferAttribute(N, t + q).applyMatrix3(nm).normalize(); a.push(-v.z, v.y, v.x, -n.z, n.y, n.x, k[0], k[1], k[2], liv ? 255 : own ? 128 : 0, Math.round((m.roughness ?? 1) * 255), Math.round((m.metalness ?? 0) * 255)); }
    };
    walk(car);
    const pics = __teams.slice(0, 8).map((q, i) => { const L = __livery(i, 10 + i * 7), cs = document.createElement('canvas'), ct = document.createElement('canvas'); cs.width = ct.width = 1024; cs.height = 512; ct.height = 256; __draw({ ...L, sp: undefined }, cs, ct); return { id: q.id, name: q.n, c: q.c, c2: q.c2, s: cs.toDataURL('image/webp', 0.86), t: ct.toDataURL('image/webp', 0.86) }; });
    return { groups, at: wheels.map((w) => [-w.z, w.y, w.x]), lx: __lx, pics, paint: u.paint?.color?.getHexString?.() || null };
  });
  // сварить одинаковые вершины и упаковать: точки — 16 бит, нормали — 8 бит
  const parts = [], info = { lx: R.lx, mesh: [], teams: [] }; let size = 0;
  for (const [k, A] of Object.entries(R.groups)) {
    const map = new Map(), V = [], I = []; for (let i = 0; i < A.length; i += 12) { const q = A.slice(i, i + 12), key = [q.slice(0, 3).map((v) => Math.round(v * 2000)), q.slice(3, 6).map((v) => Math.round(v * 20)), q.slice(6)].join(); let n = map.get(key); if (n === undefined) { n = V.length; map.set(key, n); V.push(q); } I.push(n); }
    const T = []; for (let i = 0; i < I.length; i += 3) if (I[i] !== I[i + 1] && I[i + 1] !== I[i + 2] && I[i] !== I[i + 2]) T.push(I[i], I[i + 1], I[i + 2]);
    const lo = [0, 1, 2].map((d) => V.reduce((m, q) => Math.min(m, q[d]), 1e9)), hi = [0, 1, 2].map((d) => V.reduce((m, q) => Math.max(m, q[d]), -1e9)), e = Math.max(...hi.map((h, d) => h - lo[d])), n = V.length;
    const p = new Uint16Array(n * 3), nr = new Int8Array(n * 4), c = new Uint8Array(n * 4), mr = new Uint8Array(n * 4); V.forEach((q, i) => { for (let d = 0; d < 3; d++) { p[i * 3 + d] = Math.round(((q[d] - lo[d]) / e) * 65535); nr[i * 4 + d] = Math.round(q[3 + d] * 127); } for (let d = 0; d < 4; d++) c[i * 4 + d] = q[6 + d]; mr[i * 4] = q[10]; mr[i * 4 + 1] = q[11]; });
    const pad = (b) => { const x = Buffer.alloc(Math.ceil(b.byteLength / 4) * 4); Buffer.from(b.buffer, b.byteOffset, b.byteLength).copy(x); size += x.length; parts.push(x); }; for (const b of [p, nr, c, mr, new Uint32Array(T)]) pad(b);
    info.mesh.push({ k, n, i: T.length, a: lo.map((v) => +v.toFixed(4)), e: +e.toFixed(4), at: k === 'body' ? null : R.at[+k[1]].map((v) => +v.toFixed(4)) }); console.log(k, n, T.length / 3, lo, hi);
  }
  for (const q of R.pics) { for (const s of ['s', 't']) fs.writeFileSync(path.join(OUT, `formula-${q.id}-${s}.webp`), Buffer.from(q[s].split(',')[1], 'base64')); info.teams.push({ id: q.id, name: q.name, c: q.c, c2: q.c2 }); }
  fs.writeFileSync(path.join(OUT, 'formula.bin'), Buffer.concat(parts)); fs.writeFileSync(path.join(OUT, 'formula.json'), JSON.stringify(info)); console.log((size / 1e6).toFixed(2), 'МБ', info.teams.map((t) => t.name).join(', '));
  await b.close(); srv.close();
})().catch((e) => { console.log(e); process.exit(1); });
