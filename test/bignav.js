// Навигатор и светофоры «Большой карты» без браузера: фазы не пересекаются, пути по стране правдоподобны, односторонние улицы соблюдаются, поиск.
const fs = require('fs'), zlib = require('zlib'), { assert } = require('./helpers');
const J = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(`public/big/${f}.json.gz`)));
(async () => {
  const { Graph, route, find, signal, CYCLE } = await import('../public/big-nav.mjs'), { projection } = await import('../public/big-geo.mjs');
  let clash = 0, seen = new Set(); for (let t = 0; t < CYCLE * 2; t += 0.25) for (const id of [0, 7, 50]) { const a = signal(id, 0, t), b = signal(id, 1, t); seen.add(a.c); if (a.c !== 'r' && a.c !== 'ry' && b.c !== 'r' && b.c !== 'ry') clash++; if (!(a.left > 0 && a.left <= CYCLE)) clash++; }
  assert(!clash && ['g', 'y', 'r', 'ry'].every((c) => seen.has(c)), 'поперечным дорогам зелёный не горит одновременно');
  const I = J('index'), P = projection(I.proj), G = new Graph(); G.add('country', J('nav-country')); for (const a of I.areas) G.add(a.id, J('nav-' + a.id));
  assert(G.edges.length > 120000 && G.poi.length > 1500, 'граф дорог: отрезков ' + G.edges.length);
  const go = (a, b, yaw = 0) => route(G, ...P.fwd(...a), yaw, ...P.fwd(...b)), T = [41.3137, 69.2487];
  for (const [n, to, lo, hi] of [['Самарканд', [39.6547, 66.9758], 270, 340], ['Нукус', [42.46, 59.61], 950, 1250], ['Термез', [37.22, 67.28], 600, 760], ['Фергана', [40.38, 71.78], 290, 380]]) { const t0 = Date.now(), r = go(T, to), km = r.dist / 1000; assert(km > lo && km < hi && r.time > 3600 && Date.now() - t0 < 3000, `Ташкент — ${n}: ${km.toFixed(0)} км, ${(r.time / 3600).toFixed(1)} ч`); }
  const r = go(T, [41.3113, 69.279]); assert(r.segs.every((s) => s.d === 1 || !G.edges.some((e) => e.a === s.a && e.b === s.b && e.one && Math.abs(e.L - (s.s1 - s.s0)) < 0.5)), 'против одностороннего движения не ведёт');
  assert(r.pts.every((p, i) => !i || Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) <= r.S[i] - r.S[i - 1] + 0.01) && Math.hypot(r.pts.at(-1)[0] - r.to[0], r.pts.at(-1)[1] - r.to[1]) < 5, 'линия пути без разрывов и доходит до цели');
  const near = r.pts.every((p, i) => !i || Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) < 700); assert(near, 'без прыжков');
  assert(r.steps.length > 1 && r.steps.at(-1).type === 'arrive' && r.steps.some((s) => s.lanes.length && s.ok.some(Boolean)), 'есть подсказки поворотов и полос');
  assert(find(G, 'музей', ...P.fwd(...T)).length > 2 && find(G, 'навои', ...P.fwd(...T)).some((q) => q.kind === 'street') && !find(G, 'ъъъ', 0, 0).length, 'поиск улиц и мест');
  console.log('OK навигатор'); process.exit(0);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
