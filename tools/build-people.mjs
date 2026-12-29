// Жители «Большой карты»: из библиотеки Microsoft Rocketbox (MIT) → public/folk/ (лёгкие тела, картинки 1280×768, общие движения).
//   mkdir /tmp/rb && cd /tmp/rb && npm i three@0.158 meshoptimizer && git clone --depth 1 https://github.com/microsoft/microsoft-rocketbox
//   node /путь/tools/build-people.mjs /tmp/rb/microsoft-rocketbox [номер из всего]      # потом tools/build-people.py соберёт картинки
// Из 81 кости остаются 22: мимика уходит в голову, пальцы — в кисть, слегка согнутыми, как в покое.
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { fileURLToPath, pathToFileURL } from 'url';
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) }; const say = console.log; console.warn = () => {}; console.log = () => {};
const base = path.join(process.cwd(), 'node_modules'), imp = (p) => import(pathToFileURL(path.join(base, p)).href);
const THREE = await imp('three/build/three.module.js'), { FBXLoader } = await imp('three/examples/jsm/loaders/FBXLoader.js'), { MeshoptSimplifier } = await imp('meshoptimizer/meshopt_simplifier.js'); await MeshoptSimplifier.ready;
const SRC = process.argv[2], OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'folk'); fs.mkdirSync(OUT, { recursive: true });
const load = (p) => { const b = fs.readFileSync(path.join(SRC, 'Assets', p)); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const A = (k, n) => Array.isArray(n) ? n.map((i) => `Adults/${k}_Adult_${String(i).padStart(2, '0')}`) : n;
export const PEOPLE = [...A('Female', [1, 2, 4, 5, 6, 7, 8, 9, 11, 14, 15]), 'Professions/Business_Female_03', 'Professions/Business_Female_04', ...A('Male', [2, 3, 5, 6, 7, 8, 9, 10, 11, 13, 14, 16, 17, 18, 20]), 'Professions/Business_Male_01', 'Professions/Business_Male_06', 'Professions/Business_Male_07'];
const KEEP = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_Toe0', 'R_Thigh', 'R_Calf', 'R_Foot', 'R_Toe0'].map((n) => 'Bip01_' + n);
const bonesOf = (o) => { const m = new Map(); o.traverse((b) => { if (b.isBone && !m.has(b.name)) m.set(b.name, b); }); return m; };
const keptUp = (b) => { for (let q = b; q; q = q.parent) { const i = KEEP.indexOf(q.name); if (i >= 0) return i; } return 0; };
const S = 'all_animations_max_motextr_static/', X = 'all_animations_max_motextr_xy/';
const CLIPS = { walk: X + '#_walk_neutral_01', walk2: X + '#_walk_neutral_02', walk3: X + '#_walk_neutral_03', stroll: X + '#_walk_stroll_01', slow: X + '#_walk_slow_01', fast: X + '#_walk_fast_01', run: X + '#_run_neutral_01', idle: S + '#_idle_neutral_01', idle2: S + '#_idle_neutral_02', look: S + '#_idle_look_around_01', wait: S + '#_idle_waiting_01', phone: S + '#_cell_phone_talk_01', text: S + '#_cell_phone_textmessage', talk: S + '#_gestic_talk_neutral_01', talk2: S + '#_gestic_talk_relaxed_01', talk3: S + '#_gestic_talk_neutral_02', sit: S + '#_sit_chair_idle_neutral_01', sit2: S + '#_sit_chair_idle_look_around', wave: S + '#_wave_01' };
const v = new THREE.Vector3(), q = new THREE.Quaternion(), qp = new THREE.Quaternion(), sc = new THREE.Vector3(), m4 = new THREE.Matrix4();

function clips() {
  const meta = [], buf = []; let off = 0;
  for (const sex of ['f', 'm']) for (const [name, file] of Object.entries(CLIPS)) {
    let p = path.join(SRC, 'Assets/Animations', file.replace('#', sex) + '.max.fbx'); if (!fs.existsSync(p)) p = null; const o = load('Animations/' + (p ? file.replace('#', sex) : file.replace('#', sex === 'f' ? 'm' : 'f')) + '.max.fbx');
    const bones = bonesOf(o), clip = o.animations[0], loop = /walk|run/.test(file), fps = loop ? 20 : 10, dur = Math.min(clip.duration, 12), n = Math.max(2, Math.round(dur * fps)), mix = new THREE.AnimationMixer(o); mix.clipAction(clip).play();
    const Q = new Int16Array(n * KEEP.length * 4), P = []; const prev = [];
    for (let f = 0; f < n; f++) {
      mix.setTime(Math.min(clip.duration - 1e-4, (f / (loop ? n : n - 1)) * dur)); o.updateMatrixWorld(true);
      KEEP.forEach((k, i) => { const b = bones.get(k); b.matrixWorld.decompose(v, q, sc); if (!i) P.push([v.x / 100, v.y / 100, v.z / 100]); if (i) { KEEP[keptUp(b.parent)] && bones.get(KEEP[keptUp(b.parent)]).matrixWorld.decompose(v, qp, sc); q.premultiply(qp.invert()); } const w = prev[i]; if (w && q.dot(w) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev[i] = q.clone(); Q.set([q.x, q.y, q.z, q.w].map((c) => Math.round(c * 32767)), (f * KEEP.length + i) * 4); });
    }
    // смещение вперёд из шага убирается: идёт сам человек, а не картинка; скорость шага пригодится, чтобы ноги не скользили
    const last = P[n - 1], k = loop ? n / (n - 1) : 1, dx = (last[0] - P[0][0]) * k, dz = (last[2] - P[0][2]) * k, v0 = Math.hypot(dx, dz) / dur; const mx = P.reduce((a, b) => a + b[0], 0) / n - dx / 2, mz = P.reduce((a, b) => a + b[2], 0) / n - dz / 2;
    const F = new Float32Array(P.flatMap((p2, f) => loop && v0 > 0.3 ? [p2[0] - mx - (dx * f) / n, p2[1], p2[2] - mz - (dz * f) / n] : [p2[0] - P[0][0], p2[1], p2[2] - P[0][2]]));
    // шаг считаем по стопе: опорная нога идёт назад со скоростью ходьбы
    let sp = 0; if (loop) { const z = []; for (let f = 0; f < n; f++) { mix.setTime((f / n) * dur); o.updateMatrixWorld(true); const a = bones.get('Bip01_L_Foot').getWorldPosition(v).clone(), b = bones.get('Bip01_R_Foot').getWorldPosition(new THREE.Vector3()); const pl = bones.get('Bip01_Pelvis').getWorldPosition(new THREE.Vector3()); z.push([a.x - pl.x, a.y, a.z - pl.z, b.x - pl.x, b.y, b.z - pl.z]); } const step = []; for (let f = 1; f < n; f++) { const [a, b] = [z[f - 1], z[f]], o2 = a[1] + b[1] < a[4] + b[4] ? 0 : 3; step.push(Math.hypot(b[o2] - a[o2], b[o2 + 2] - a[o2 + 2]) / 100 / (dur / n)); } step.sort((a, b) => a - b); sp = v0 || step[step.length >> 1]; }
    meta.push({ s: sex, n: name, f: n, d: +dur.toFixed(3), v: +sp.toFixed(2), o: off }); buf.push(Buffer.from(Q.buffer), Buffer.from(F.buffer)); off += Q.byteLength + F.byteLength; say(sex, name, n, dur.toFixed(2), 'шаг', sp.toFixed(2), 'снос', v0.toFixed(2));
  }
  fs.writeFileSync(`${OUT}/moves.bin`, Buffer.concat(buf)); return meta;
}
// согнутые пальцы: повороты костей кисти из покоя
const curl = (() => { const o = load(`Animations/${S}m_idle_neutral_01.max.fbx`), mix = new THREE.AnimationMixer(o); mix.clipAction(o.animations[0]).play(); mix.setTime(1); o.updateMatrixWorld(true); const r = new Map(); for (const [n, b] of bonesOf(o)) if (/Finger/.test(n)) r.set(n, b.quaternion.clone()); return r; })();
const RECT = { body: [0, 0, 768, 768], head: [768, 0, 512, 512], opacity: [768, 512, 512, 256] }, W = 1280, HH = 768;
function person(p) {
  const id = path.basename(p).replace(/_Adult|Professions/g, '').toLowerCase().replace(/_/g, ''), o = load(`Avatars/${p}/Export/${path.basename(p)}.fbx`); o.updateMatrixWorld(true); let mesh; o.traverse((m) => { if (m.isSkinnedMesh && (!mesh || m.geometry.attributes.position.count > mesh.geometry.attributes.position.count)) mesh = m; });
  const g = mesh.geometry, sk = mesh.skeleton, map = sk.bones.map(keptUp), bw = sk.boneInverses.map((b) => b.clone().invert()), delta = sk.bones.map(() => null), world = new Map(sk.bones.map((b, i) => [b, bw[i]]));
  const fix = (b) => { const i = sk.bones.indexOf(b); if (i < 0) return; if (curl.has(b.name)) { const pi = sk.bones.indexOf(b.parent), local = bw[pi].clone().invert().multiply(bw[i]), a = new THREE.Vector3(), s = new THREE.Vector3(); local.decompose(a, q, s); const wm = world.get(b.parent).clone().multiply(new THREE.Matrix4().compose(a, curl.get(b.name), s)); world.set(b, wm); delta[i] = wm.clone().multiply(sk.boneInverses[i]); } b.children.forEach((c) => c.isBone && fix(c)); }; sk.bones.filter((b) => /Hand$/.test(b.name)).forEach(fix);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, mats = [].concat(mesh.material), key = new Map(), V = [], I = [], bad = new Set(), n3 = new THREE.Vector3(), t = new THREE.Vector3();
  for (const gr of g.groups.length ? g.groups : [{ start: 0, count: pos.count, materialIndex: 0 }]) {
    const nm = mats[gr.materialIndex].name.toLowerCase(), rc = RECT[/head/.test(nm) ? 'head' : /opacity|hair/.test(nm) ? 'opacity' : 'body']; if (!/head|opacity|hair|body/.test(nm)) bad.add(nm);
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix); n3.fromBufferAttribute(nor, i).transformDirection(mesh.bindMatrix); const P2 = new THREE.Vector3(), N2 = new THREE.Vector3(), W2 = new Map(); let tot = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w <= 0) continue; const b = si.getComponent(i, k), d = delta[b]; tot += w; P2.addScaledVector(d ? t.copy(v).applyMatrix4(d) : v, w); N2.addScaledVector(d ? t.copy(n3).transformDirection(d) : n3, w); W2.set(map[b], (W2.get(map[b]) || 0) + w); } P2.divideScalar(tot || 1).divideScalar(100); N2.normalize();
      let u = uv.getX(i), vv = uv.getY(i); if (u < -0.001 || u > 1.001) u -= Math.floor(u); if (vv < -0.001 || vv > 1.001) vv -= Math.floor(vv); u = (rc[0] + 1 + u * (rc[2] - 2)) / W; vv = (rc[1] + 1 + (1 - vv) * (rc[3] - 2)) / HH;
      const ws = [...W2].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = ws.reduce((a, b) => a + b[1], 0); while (ws.length < 4) ws.push([0, 0]); const r = [P2.x, P2.y, P2.z, N2.x, N2.y, N2.z, u, vv, ...ws.map((x) => x[0]), ...ws.map((x) => x[1] / sum)], kk = r.map((x, j) => Math.round(x * (j < 3 ? 5000 : j < 6 ? 30 : j < 8 ? 4000 : j < 12 ? 1 : 60))).join(); let id2 = key.get(kk); if (id2 == null) { id2 = V.length; key.set(kk, id2); V.push(r); } I.push(id2);
    }
  }
  const n = V.length, F = new Float32Array(V.flatMap((r) => r.slice(0, 3))), N8 = new Int8Array(V.flatMap((r) => [...r.slice(3, 6).map((x) => Math.round(x * 127)), 0])), U = new Uint16Array(V.flatMap((r) => [r[6], r[7]].map((x) => Math.max(0, Math.min(65535, Math.round(x * 65535)))))), J = new Uint8Array(V.flatMap((r) => r.slice(8, 12))), WT = new Uint8Array(V.flatMap((r) => { const w = r.slice(12, 16).map((x) => Math.round(x * 255)); w[0] += 255 - w.reduce((a, b) => a + b, 0); return w; }));
  const ix = new Uint32Array(I), lo = MeshoptSimplifier.simplify(ix, F, 3, 900 * 3, 0.06, [])[0], md = MeshoptSimplifier.simplify(ix, F, 3, 2600 * 3, 0.02, [])[0], P16 = new Int16Array([...F].map((x) => Math.round(x * 10000)));
  const kb = KEEP.map((k) => sk.bones.findIndex((b) => b.name === k)), bind = kb.map((i, j) => { const m = i < 0 ? bonesOf(o).get(KEEP[j]).matrixWorld.clone() : bw[i].clone().premultiply(new THREE.Matrix4()); m.decompose(v, q, sc); return [v.x / 100, v.y / 100, v.z / 100, q.x, q.y, q.z, q.w]; }), par = KEEP.map((k, i) => (i ? keptUp(bonesOf(o).get(k).parent) : -1));
  let y0 = 1e9, y1 = -1e9; for (let i = 1; i < F.length; i += 3) { y0 = Math.min(y0, F[i]); y1 = Math.max(y1, F[i]); }
  const parts = [new Float32Array(bind.flat()), P16, N8, U, J, WT, new Uint16Array(ix), new Uint16Array(md), new Uint16Array(lo)].map((a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); return b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b; }); fs.writeFileSync(`${OUT}/${id}.bin`, Buffer.concat(parts));
  say(id, 'вершин', n, 'треугольников', ix.length / 3, md.length / 3, lo.length / 3, 'рост', (y1 - y0).toFixed(2), 'низ', y0.toFixed(3), [...bad].join()); return { id, src: p, sex: /Female/.test(p) ? 'f' : 'm', v: n, i: [ix.length, md.length, lo.length], h: +(y1 - y0).toFixed(3), par };
}
if (process.argv[3]) { const [k, of] = process.argv[3].split('/').map(Number); fs.writeFileSync(`${OUT}/part-${k}.json`, JSON.stringify(PEOPLE.filter((_, i) => i % of === k).map(person))); }
else { const moves = clips(); const L = fs.readdirSync(OUT).filter((f) => /^part-/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync(`${OUT}/${f}`))); L.sort((a, b) => a.id.localeCompare(b.id)); fs.writeFileSync(`${OUT}/folk.json`, JSON.stringify({ about: 'Microsoft Rocketbox, MIT', bones: KEEP, par: L[0]?.par, people: L.map(({ par, ...p }) => p), moves })); }
