// «Страна»: жители на улицах и задания — такси, доставка, гонка по трассе.
// Деньги здесь игровые («сум» в кошельке игры), хранятся только в этом браузере и ни с чем настоящим не связаны.
import * as THREE from './vendor/three/three.module.min.js';
import { createCharacter } from './world.mjs';
import { randomPerson } from './big-people.mjs';
import { makeAuto } from './autos.mjs';

const SIDE = 7.3; // от оси улицы до середины тротуара (проезжая часть 12 м, тротуар 2,6 м)
const BODIES = ['w_casual', 'w_formal', 'w_suit', 'w_adventurer', 'w_worker', 'm_casual', 'm_hoodie', 'm_adventurer', 'm_farmer', 'worker', 'm_casual', 'w_casual'];
const SKINS = ['#f5d0b5', '#e8b796', '#d9a47f', '#c98f6b', '#a86b4a'];
const HAIRS = ['#111111', '#2b1a10', '#3b2416', '#5a3a22', '#7a4a1e', '#8d8d8d'];
const TOPS = ['#f8fafc', '#1e3a8a', '#0f766e', '#7c2d12', '#be123c', '#334155', '#a16207', '#4d7c0f', '#6b21a8', '#e2e8f0', '#0e7490'];
const BOTTOMS = ['#1f2937', '#111827', '#374151', '#1e3a8a', '#44403c', '#57534e'];
const STREETS = ['Навруз', 'Чинор', 'Ипак йули', 'Бодомзор', 'Гулистон', 'Дустлик', 'Олмазор', 'Янги хаёт', 'Бунёдкор', 'Лолазор', 'Боғишамол', 'Шодлик', 'Анор', 'Тут', 'Байналминал'];
const HELLO = ['Ассалому алайкум!', 'Ваалейкум ассалом!', 'Салам! Как дела?', 'Хорошего дня!', 'Яхшимисиз!', 'Здравствуйте!'];
const CARGO = [{ t: 'дыни', i: '🍈' }, { t: 'лепёшки', i: '🫓' }, { t: 'посуда — хрупкое', i: '🍽', fragile: true }, { t: 'ковёр', i: '🧶' }, { t: 'фрукты', i: '🍑' }, { t: 'сюзане — хрупкое', i: '🪡', fragile: true }, { t: 'хлопок', i: '☁️' }];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const fmt = (n) => Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ');
const round500 = (n) => Math.max(500, Math.round(n / 500) * 500);

// кошелёк и рекорды — только в этом браузере
const WKEY = 'pb_uz_wallet';
function loadWallet() { try { const w = JSON.parse(localStorage.getItem(WKEY) || 'null'); if (w && typeof w.sum === 'number') return { sum: 0, taxi: 0, delivery: 0, race: 0, best: {}, ...w }; } catch {} return { sum: 0, taxi: 0, delivery: 0, race: 0, best: {} }; }
function saveWallet(w) { try { localStorage.setItem(WKEY, JSON.stringify(w)); } catch {} }

// столб света над целью и кольцо на земле
function makeMarker(color) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 90, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 45; beam.renderOrder = 5;
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.2, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.y = 0.25;
  g.add(beam, ring); g.userData = { ring, beam };
  return g;
}

export function createLife(ctx) {
  const { scene, G, meta, cityObjs, player, car, say, hud, Q } = ctx;
  const wallet = loadWallet();
  // ---------- жители ----------
  const peds = [];
  const want = Q.peds || 12;
  let pending = 0, curCity = null;
  const local = (f, x, z) => { const dx = x - f.x, dz = z - f.z; return [dx * f.ca + dz * f.sa, -dx * f.sa + dz * f.ca]; };
  const nodeXZ = (f, nd) => { const lx = nd.i * f.B + f.B / 2 + nd.sx * SIDE, lz = nd.j * f.B + f.B / 2 + nd.sz * SIDE; return [f.x + lx * f.ca - lz * f.sa, f.z + lx * f.sa + lz * f.ca]; };
  function okNode(f, nd) {
    const ox = nd.i * f.B + f.B / 2, oz = nd.j * f.B + f.B / 2;
    if (Math.abs(ox) > f.r || Math.abs(oz) > f.r) return false;
    const lx = ox + nd.sx * SIDE, lz = oz + nd.sz * SIDE;
    if (Math.hypot(lx, lz) > f.r - 8) return false;
    if (f.old && Math.abs(lx) < f.B * 1.5 && Math.abs(lz) < f.B * 1.5) return false; // площадь с ансамблем
    if (f.dist) { const [x, z] = nodeXZ(f, nd); if (Math.hypot(x - f.dist.x, z - f.dist.z) < f.dist.R + 6) return false; } /* настоящий квартал: там нет сетки тротуаров */
    return ctx.inside(...nodeXZ(f, nd));
  }
  function randomNode(f, near = null, dmin = 0, dmax = 1e9) {
    for (let k = 0; k < 60; k++) {
      const nd = { i: Math.floor((Math.random() * 2 - 1) * (f.n + 1)), j: Math.floor((Math.random() * 2 - 1) * (f.n + 1)), sx: Math.random() < 0.5 ? -1 : 1, sz: Math.random() < 0.5 ? -1 : 1 };
      if (!okNode(f, nd)) continue;
      if (near) { const [x, z] = nodeXZ(f, nd), d = Math.hypot(x - near.x, z - near.z); if (d < dmin || d > dmax) continue; }
      return nd;
    }
    return null;
  }
  const same = (a, b) => a && b && a.i === b.i && a.j === b.j && a.sx === b.sx && a.sz === b.sz;
  function nextNode(f, nd, prev) {
    const opts = [
      [{ ...nd, i: nd.i + nd.sx, sx: -nd.sx }, 1], // вдоль квартала по x
      [{ ...nd, j: nd.j + nd.sz, sz: -nd.sz }, 1], // вдоль квартала по z
      [{ ...nd, sx: -nd.sx }, 0.22], [{ ...nd, sz: -nd.sz }, 0.22], // перейти улицу
    ].filter(([n]) => okNode(f, n) && !same(n, prev));
    if (!opts.length) return prev || nd;
    let s = opts.reduce((a, [, w]) => a + w, 0) * Math.random();
    for (const [n, w] of opts) if ((s -= w) <= 0) return n;
    return opts[0][0];
  }
  function cityFrame() {
    const p = player.pos; let best = null, bd = 1e9;
    for (const [name, o] of cityObjs) { const d = Math.hypot(o.frame.x - p.x, o.frame.z - p.z) - o.frame.r; if (d < 200 && d < bd) { bd = d; best = { name, f: o.frame }; } }
    return best;
  }
  function placePed(pd, f, near) {
    const nd = randomNode(f, near, 30, 170) || randomNode(f);
    if (!nd) { pd.c.group.visible = false; pd.f = null; return; }
    pd.f = f; pd.nd = nd; pd.prev = null; pd.to = nextNode(f, nd, null);
    const [x, z] = nodeXZ(f, nd); pd.pos.set(x, G.H(x, z) + 0.16, z); pd.flee = 0; pd.wait = Math.random() < 0.3 ? Math.random() * 3 : 0;
    aim(pd);
  }
  function aim(pd) { const [x, z] = nodeXZ(pd.f, pd.to); pd.tx = x; pd.tz = z; }
  async function addPed() {
    pending++;
    try {
      const fem = Math.random() < 0.5, body = pick(BODIES.filter((b) => (b.startsWith('w_') === fem)));
      const c = await randomPerson(fem ? 'f' : 'm').catch(() => createCharacter(body, { skin: pick(SKINS), hairColor: pick(HAIRS), top: pick(TOPS), bottom: pick(BOTTOMS), shoes: '#1c1917' }));
      c.group.scale.multiplyScalar(0.94 + Math.random() * 0.1);
      c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      if (disposed) return;
      scene.add(c.group);
      const pd = { c, pos: new THREE.Vector3(), speed: 1.15 + Math.random() * 0.45, f: null, flee: 0, fdx: 0, fdz: 0, wait: 0, anim: '' };
      peds.push(pd);
      if (curCity) placePed(pd, curCity.f, player.pos);
    } catch { /* модель не загрузилась — меньше прохожих */ } finally { pending--; }
  }
  const play = (pd, k) => { if (pd.anim !== k) { pd.c.play(k, 0.25); pd.anim = k; } };
  let hiT = 0;
  function tickPeds(dt) {
    const cf = cityFrame();
    if ((cf?.name || null) !== (curCity?.name || null)) { curCity = cf; if (cf) for (const pd of peds) placePed(pd, cf.f, player.pos); }
    if (!curCity) { for (const pd of peds) pd.c.group.visible = false; return; }
    if (peds.length + pending < want && pending < 1) addPed();
    const cx = car.pos.x, cz = car.pos.z, vx = Math.sin(car.yaw) * car.v, vz = Math.cos(car.yaw) * car.v;
    hiT -= dt;
    for (const pd of peds) {
      if (!pd.f) { placePed(pd, curCity.f, player.pos); if (!pd.f) continue; }
      const d = Math.hypot(pd.pos.x - player.pos.x, pd.pos.z - player.pos.z);
      if (d > 230) { placePed(pd, curCity.f, player.pos); continue; }
      // машина игрока едет прямо на прохожего — отскочить в сторону
      if (player.inCar && Math.abs(car.v) > 4 && pd.flee <= 0) {
        const rx = pd.pos.x - cx, rz = pd.pos.z - cz, dist = Math.hypot(rx, rz), sp = Math.abs(car.v);
        const ahead = (rx * vx + rz * vz) / (sp * (dist || 1));
        if (dist < 6 + sp * 0.45 && ahead > 0.6) {
          let px = -vz / sp, pz = vx / sp; if (px * rx + pz * rz < 0) { px = -px; pz = -pz; }
          pd.flee = 1.1; pd.fdx = px; pd.fdz = pz;
          if (hiT <= 0 && dist < 14) { say(pick(['Эй, осторожнее!', 'Тише едешь — дальше будешь!', 'Смотри на дорогу!'])); hiT = 6; }
        }
      }
      let moving = false;
      if (pd.flee > 0) {
        pd.flee -= dt; pd.pos.x += pd.fdx * 5 * dt; pd.pos.z += pd.fdz * 5 * dt; moving = true;
        pd.c.group.rotation.y = Math.atan2(pd.fdx, pd.fdz); play(pd, 'run');
        if (pd.flee <= 0) { const [lx, lz] = local(pd.f, pd.pos.x, pd.pos.z); if (Math.hypot(lx, lz) > pd.f.r - 4 || !ctx.inside(pd.pos.x, pd.pos.z)) placePed(pd, pd.f, player.pos); }
      } else if (pd.wait > 0) { pd.wait -= dt; play(pd, pd.waveT > 0 ? 'wave' : 'idle'); }
      else {
        const dx = pd.tx - pd.pos.x, dz = pd.tz - pd.pos.z, L = Math.hypot(dx, dz);
        if (L < 0.3) { pd.prev = pd.nd; pd.nd = pd.to; pd.to = nextNode(pd.f, pd.nd, pd.prev); aim(pd); if (Math.random() < 0.12) pd.wait = 2 + Math.random() * 4; }
        else {
          const s = Math.min(L, pd.speed * dt); pd.pos.x += (dx / L) * s; pd.pos.z += (dz / L) * s; moving = true;
          const want = Math.atan2(dx, dz), cur = pd.c.group.rotation.y; pd.c.group.rotation.y = cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * Math.min(1, dt * 8);
          play(pd, 'walk');
        }
      }
      if (pd.waveT > 0) pd.waveT -= dt;
      // не сквозь машины и игрока
      { const rx = pd.pos.x - cx, rz = pd.pos.z - cz, dist = Math.hypot(rx, rz); if (dist < 2.3 && dist > 1e-3) { pd.pos.x += (rx / dist) * (2.3 - dist); pd.pos.z += (rz / dist) * (2.3 - dist); } }
      if (!player.inCar) { const rx = pd.pos.x - player.pos.x, rz = pd.pos.z - player.pos.z, dist = Math.hypot(rx, rz); if (dist < 0.8 && dist > 1e-3) { pd.pos.x += (rx / dist) * (0.8 - dist); pd.pos.z += (rz / dist) * (0.8 - dist); } }
      if (moving) pd.pos.y = G.H(pd.pos.x, pd.pos.z) + 0.16; // на тротуаре
      pd.c.group.position.copy(pd.pos);
      pd.c.group.visible = d < 190;
      if (d < 120) pd.c.mixer.update(dt);
    }
  }
  // поздороваться с ближайшим прохожим (E)
  function greet() {
    if (player.inCar) return false;
    let best = null, bd = 3.5; for (const pd of peds) { const d = Math.hypot(pd.pos.x - player.pos.x, pd.pos.z - player.pos.z); if (pd.f && d < bd) { bd = d; best = pd; } }
    if (!best) { say('Рядом никого — подойдите к прохожему ближе'); return false; }
    best.wait = 2.6; best.waveT = 2.6; best.flee = 0; best.c.group.rotation.y = Math.atan2(player.pos.x - best.pos.x, player.pos.z - best.pos.z); best.anim = ''; play(best, 'wave');
    say(`👋 ${pick(HELLO)}`); return true;
  }

  // ---------- задания ----------
  const markA = makeMarker('#facc15'), markB = makeMarker('#22c55e'); markA.visible = markB.visible = false; scene.add(markA, markB);
  let mission = null, offers = [], offersCity = '';
  const box = document.createElement('div'); box.className = 'uztask'; box.hidden = true;
  box.innerHTML = '<span class="uzarrow" aria-hidden="true">▲</span><div><b></b><small></small></div><button type="button" class="secondary" data-uzcancel>Отменить</button>';
  const wal = document.createElement('div'); wal.className = 'uzwallet'; wal.title = 'Игровые сумы — только в этой игре';
  const jobs = document.createElement('div'); jobs.className = 'uzjobs'; jobs.hidden = true; jobs.setAttribute('role', 'dialog'); jobs.setAttribute('aria-label', 'Задания');
  hud.append(box, wal, jobs);
  const count = document.createElement('div'); count.className = 'uzcount'; count.hidden = true; hud.append(count);
  box.querySelector('[data-uzcancel]').addEventListener('click', () => cancel());
  jobs.addEventListener('click', (e) => { const k = e.target.closest('[data-uzjob]')?.dataset.uzjob; if (k != null) start(+k); if (e.target.closest('[data-uzjobsclose]')) toggleJobs(false); });
  const drawWallet = () => { wal.textContent = `💰 ${fmt(wallet.sum)} сум`; };
  drawWallet();

  function nearestCity() { const p = player.pos; let best = null, bd = 1e9; for (const c of meta.cities) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } } return best; }
  const frameOf = (c) => cityObjs.get(c.name)?.frame || ctx.frameFor(c);
  const addr = (c) => `ул. ${pick(STREETS)}, ${c.name}`;
  function makeOffers() {
    const c = nearestCity(); if (!c) return [];
    const f = frameOf(c), here = player.inCar ? car.pos : player.pos, out = [];
    const others = meta.cities.filter((o) => o !== c).map((o) => ({ o, d: Math.hypot(o.x - c.x, o.z - c.z) })).sort((a, b) => a.d - b.d);
    // такси
    const pick1 = randomNode(f, here, 40, 260) || randomNode(f);
    if (pick1) {
      const [px, pz] = nodeXZ(f, pick1); let dest = null;
      const far = others.find((q) => q.d > 300 && q.d < 1500);
      if (far && (Math.random() < 0.35 || f.r < 140)) { const nd = randomNode(frameOf(far.o)); if (nd) dest = { ...xz(nodeXZ(frameOf(far.o), nd)), label: addr(far.o) }; }
      if (!dest) { const nd = randomNode(f, { x: px, z: pz }, Math.min(150, f.r * 0.8), 1e9) || randomNode(f, { x: px, z: pz }, 60); if (nd) dest = { ...xz(nodeXZ(f, nd)), label: addr(c) }; }
      if (dest) { const dist = Math.hypot(dest.x - px, dest.z - pz); out.push({ kind: 'taxi', icon: '🚕', title: 'Такси', from: { x: px, z: pz, label: addr(c) }, to: dest, dist, reward: round500(6000 + dist * 22), text: `Пассажир ждёт: ${addr(c).replace(/, .*/, '')} → ${dest.label}` }); }
    }
    // доставка в соседний город
    const tgt = others.filter((q) => q.d > 400 && q.d < 2800).slice(0, 4);
    if (tgt.length) {
      const q = pick(tgt), nd0 = randomNode(f, here, 20, 300) || randomNode(f), nd1 = randomNode(frameOf(q.o));
      if (nd0 && nd1) {
        const from = { ...xz(nodeXZ(f, nd0)), label: `склад, ${c.name}` }, to = { ...xz(nodeXZ(frameOf(q.o), nd1)), label: addr(q.o) }, dist = Math.hypot(to.x - from.x, to.z - from.z), cargo = pick(CARGO);
        out.push({ kind: 'delivery', icon: '📦', title: 'Доставка', cargo, from, to, dist, limit: Math.round(dist / 21 + 50), reward: round500(9000 + dist * 14 * (cargo.fragile ? 1.4 : 1)), text: `${cargo.i} ${cargo.t}: ${c.name} → ${q.o.name}` });
      }
    }
    // гонка по ближайшей трассе
    const race = raceRoute(c);
    if (race) out.push({ kind: 'race', icon: '🏁', title: 'Гонка', ...race, text: `Трасса у города ${c.name}: отметок — ${race.cps.length}, два соперника`, reward: 30000 });
    offersCity = c.name;
    return out;
  }
  const xz = ([x, z]) => ({ x, z });
  function raceRoute(c) {
    // из дорог рядом с городом — та, по которой дальше всего ехать от ближней к городу точки
    let best = null;
    for (const l of ctx.lanes) {
      let bi = -1, bd = 450 * 450; for (let i = 0; i < l.pts.length; i++) { const p = l.pts[i], d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bi < 0) continue;
      const dir = l.pts.length - 1 - bi >= bi ? 1 : -1, n = dir > 0 ? l.pts.length - 1 - bi : bi, score = n + (l.kind === 'highway' ? 20 : 0);
      if (!best || score > best.score) best = { l, i: bi, dir, score };
    }
    if (!best) return null;
    const { l, i, dir } = best, pts = l.pts, path = [];
    for (let k = i; k >= 0 && k < pts.length && path.length < 200; k += dir) path.push(pts[k]);
    if (path.length < 2) return null;
    let len = 0; for (let k = 1; k < path.length; k++) len += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
    if (len < 600) return null;
    const total = Math.min(len, 1500), cps = []; let acc = 0, nextAt = 180;
    const line = [{ x: path[0].x, z: path[0].z }];
    for (let k = 1; k < path.length && acc < total; k++) {
      acc += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z); line.push({ x: path[k].x, z: path[k].z });
      if (acc >= nextAt) { cps.push({ x: path[k].x, z: path[k].z }); nextAt += 180; }
    }
    if (cps.length < 3) return null;
    const id = `${c.name}:${Math.round(path[0].x)}:${Math.round(path[0].z)}`;
    return { id, road: l.kind, line, cps, start: path[0], dirv: { x: path[1].x - path[0].x, z: path[1].z - path[0].z }, lateral: { x: path[0].lx * dir, z: path[0].lz * dir }, dist: acc };
  }
  function drawJobs() {
    const best = (o) => (o.kind === 'race' && wallet.best[o.id] ? ` · рекорд ${wallet.best[o.id].toFixed(1)} с` : '');
    jobs.innerHTML = `<div class="uzjobsbar"><b>📋 Задания · ${offersCity}</b><button type="button" class="secondary" data-uzjobsclose>Закрыть</button></div>
      ${offers.map((o, k) => `<div class="uzjob"><span class="uzjobi">${o.icon}</span><div><b>${o.title}</b><small>${o.text}</small><small>≈ ${fmt(o.dist)} м${o.limit ? ` · на всё ${o.limit} с` : ''} · награда ${fmt(o.reward)} сум${best(o)}</small></div><button type="button" data-uzjob="${k}">Взять</button></div>`).join('') || '<p>Здесь заданий нет — переедьте в город побольше.</p>'}
      <p class="muted">Сумы — игровые и живут только в этом браузере. Всего: 🚕 ${wallet.taxi} · 📦 ${wallet.delivery} · 🏁 ${wallet.race}</p>`;
  }
  function toggleJobs(on = jobs.hidden) {
    jobs.hidden = !on;
    if (on) { if (mission) { jobs.hidden = true; say('Сначала закончите текущее задание или отмените его'); return; } offers = makeOffers(); drawJobs(); }
  }
  function setMark(m, p) { if (!p) { m.visible = false; return; } m.visible = true; m.position.set(p.x, G.H(p.x, p.z), p.z); }
  async function start(k) {
    const o = offers[k]; if (!o || mission) return false;
    jobs.hidden = true;
    mission = { ...o, stage: 'go', t: 0, bumps0: car.bumps, payload: null };
    if (o.kind === 'taxi') {
      setMark(markA, o.from); setMark(markB, null);
      say(`🚕 Заберите пассажира: ${o.from.label}`);
      try { // пассажир машет рукой у тротуара
        const c = await randomPerson().catch(() => createCharacter(pick(BODIES), { skin: pick(SKINS), hairColor: pick(HAIRS), top: pick(TOPS), bottom: pick(BOTTOMS) }));
        if (mission?.kind !== 'taxi' || disposed) return true;
        c.group.position.set(o.from.x, G.H(o.from.x, o.from.z), o.from.z); scene.add(c.group); mission.payload = c; c.play('wave', 0.1); mission.waveT = 0;
      } catch {}
    } else if (o.kind === 'delivery') {
      setMark(markA, o.from); setMark(markB, null); mission.health = 100;
      say(`📦 Заберите груз (${o.cargo.t}): ${o.from.label}`);
    } else {
      // гонка: машина на старт, отсчёт, соперники рядом
      player.inCar = true; ctx.hideMe(true);
      const yaw = Math.atan2(o.dirv.x, o.dirv.z);
      const off = o.road === 'highway' ? 3.6 : 2.2; // как у машин на дорогах: правая полоса
      car.pos.set(o.start.x - o.lateral.x * off, 0, o.start.z - o.lateral.z * off); car.pos.y = G.H(car.pos.x, car.pos.z); car.yaw = yaw; car.v = 0; ctx.camBehind();
      mission.rivals = [['#dc2626', 32, off, 0], ['#f59e0b', 34, -off, -10]].map(([col, vmax, lat, s0]) => { const g = makeAuto('hatchback_sports', col); g.traverse((q) => { if (q.isMesh) q.castShadow = true; }); scene.add(g); return { g, s: s0, v: 0, vmax: vmax + Math.random() * 1.5, lat, done: 0 }; });
      mission.cum = [0]; for (let i = 1; i < o.line.length; i++) mission.cum.push(mission.cum[i - 1] + Math.hypot(o.line[i].x - o.line[i - 1].x, o.line[i].z - o.line[i - 1].z));
      mission.cp = 0; mission.stage = 'count'; mission.t = -3; setMark(markA, o.cps[0]); setMark(markB, o.cps[1]);
      say('🏁 Гонка! Проезжайте через жёлтые отметки. Старт через 3…');
    }
    return true;
  }
  function clearMission() {
    if (!mission) return;
    if (mission.payload) scene.remove(mission.payload.group);
    if (mission.rivals) for (const r of mission.rivals) scene.remove(r.g);
    mission.lights?.(0);
    mission = null; car.frozen = false; markA.visible = markB.visible = false; box.hidden = true; count.hidden = true;
  }
  function cancel() { if (!mission) return false; say('Задание отменено'); clearMission(); return true; }
  function pay(sum, kind, text) { wallet.sum += sum; wallet[kind]++; saveWallet(wallet); drawWallet(); say(text); }
  const stopped = (p, r = 12) => player.inCar && Math.hypot(car.pos.x - p.x, car.pos.z - p.z) < r && Math.abs(car.v) < 3;
  function railPos(r, out) {
    const m = mission, line = m.line, cum = m.cum; let i = 0; while (i < cum.length - 2 && cum[i + 1] < r.s) i++;
    const a = line[i], b = line[i + 1], seg = cum[i + 1] - cum[i] || 1, f = Math.min(1, (r.s - cum[i]) / seg), dx = (b.x - a.x) / seg, dz = (b.z - a.z) / seg;
    out.x = a.x + (b.x - a.x) * f - dz * r.lat; out.z = a.z + (b.z - a.z) * f + dx * r.lat; out.yaw = Math.atan2(dx, dz); return out; // lat — сдвиг влево от оси
  }
  const rp = {};
  function tickMission(dt) {
    const m = mission; if (!m) return;
    m.t += dt;
    const bumps = car.bumps - m.bumps0;
    if (m.kind === 'taxi') {
      if (m.stage === 'go') {
        if (m.payload) { m.waveT -= dt; if (m.waveT <= 0) { m.payload.play('wave', 0.2); m.waveT = 3; } m.payload.group.rotation.y = Math.atan2(car.pos.x - m.from.x, car.pos.z - m.from.z); m.payload.mixer.update(dt); }
        if (stopped(m.from)) { m.stage = 'board'; m.bt = 0; say('Пассажир садится…'); }
      } else if (m.stage === 'board') {
        m.bt += dt; const c = m.payload;
        if (c) { const dx = car.pos.x - c.group.position.x, dz = car.pos.z - c.group.position.z, L = Math.hypot(dx, dz); if (L > 1.8) { c.group.position.x += (dx / L) * 1.6 * dt; c.group.position.z += (dz / L) * 1.6 * dt; c.group.position.y = G.H(c.group.position.x, c.group.position.z); c.group.rotation.y = Math.atan2(dx, dz); c.play('walk', 0.2); } c.mixer.update(dt); }
        if (m.bt > 1.6 || !c) { if (c) c.group.visible = false; m.stage = 'ride'; m.t = 0; m.bumps0 = car.bumps; setMark(markA, null); setMark(markB, m.to); say(`🚕 «${pick(['Добрый день!', 'Ассалому алайкум!', 'Здравствуйте, я спешу!'])} Мне на ${m.to.label}»`); }
      } else if (m.stage === 'ride') {
        if (stopped(m.to)) {
          const par = m.dist / 14 + 20, stars = Math.max(1, Math.min(5, 5 - Math.floor(Math.max(0, m.t - par) / 15) - Math.floor(bumps / 2))), tip = stars >= 5 ? round500(m.reward * 0.2) : 0;
          if (m.payload) { const lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw); m.payload.group.position.set(car.pos.x + lx * 2.2, G.H(car.pos.x + lx * 2.2, car.pos.z + lz * 2.2), car.pos.z + lz * 2.2); m.payload.group.visible = true; m.payload.play('wave', 0.2); const p = m.payload; setTimeout(() => scene.remove(p.group), 5000); m.payload = null; }
          pay(m.reward + tip, 'taxi', `🚕 Приехали! ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} · +${fmt(m.reward + tip)} сум${tip ? ' (с чаевыми)' : ''}`);
          last = { kind: 'taxi', stars, sum: m.reward + tip }; clearMission();
        }
      }
    } else if (m.kind === 'delivery') {
      if (m.stage === 'go') { if (stopped(m.from, 14)) { m.stage = 'carry'; m.t = 0; m.bumps0 = car.bumps; setMark(markA, null); setMark(markB, m.to); say(`📦 Груз в багажнике. Везите: ${m.to.label}. Время: ${m.limit} с`); } }
      else {
        m.health = Math.max(0, 100 - bumps * (m.cargo.fragile ? 25 : 10));
        if (m.t > m.limit) { say('⏰ Не успели — заказчик отменил доставку'); last = { kind: 'delivery', fail: 'time' }; clearMission(); return; }
        if (m.health <= 0) { say('💥 Груз разбился — доставка сорвалась'); last = { kind: 'delivery', fail: 'broken' }; clearMission(); return; }
        if (stopped(m.to, 14)) { const sum = round500((m.reward * m.health) / 100 + Math.max(0, m.limit - m.t) * 60); pay(sum, 'delivery', `📦 Доставлено! Целость ${m.health}% · +${fmt(sum)} сум`); last = { kind: 'delivery', sum, health: m.health }; clearMission(); }
      }
    } else if (m.kind === 'race') {
      if (m.stage === 'count') { car.frozen = true; const n = Math.ceil(-m.t); count.hidden = false; count.textContent = n > 0 ? String(n) : 'Марш!'; if (m.t >= 0) { m.stage = 'run'; m.t = 0; car.frozen = false; setTimeout(() => { if (mission === m) count.hidden = true; }, 700); } }
      const end = m.cum[m.cum.length - 1] - 5, finishS = Math.min(end, m.cps.length * 180);
      for (const r of m.rivals) {
        if (m.stage === 'run') { r.v = Math.min(r.vmax, r.v + 4.2 * dt); if (r.s < finishS) r.s += r.v * dt; else if (!r.done) r.done = m.t; }
        railPos(r, rp); const y = G.H(rp.x, rp.z); r.g.position.set(rp.x, y, rp.z); r.g.rotation.y = rp.yaw;
        const ud = r.g.userData; if (ud.wheels) for (const w of ud.wheels) w.rotation.x += (r.v * dt) / ud.wheelR;
        const dx = car.pos.x - rp.x, dz = car.pos.z - rp.z, d = Math.hypot(dx, dz); if (d < 4 && d > 1e-3) { car.pos.x += (dx / d) * (4 - d); car.pos.z += (dz / d) * (4 - d); car.v *= 0.6; }
      }
      if (m.stage === 'run') {
        const cp = m.cps[m.cp];
        if (Math.hypot(car.pos.x - cp.x, car.pos.z - cp.z) < 16) {
          m.cp++;
          if (m.cp >= m.cps.length) {
            const place = 1 + m.rivals.filter((r) => r.done && r.done < m.t).length, prev = wallet.best[m.id], rec = !prev || m.t < prev, sum = [30000, 15000, 7000][place - 1] + (rec ? 5000 : 0);
            if (rec) wallet.best[m.id] = Math.round(m.t * 10) / 10;
            pay(sum, 'race', `🏁 Финиш! ${place}-е место · ${m.t.toFixed(1)} с${rec ? ' · новый рекорд!' : ''} · +${fmt(sum)} сум`);
            last = { kind: 'race', place, time: m.t, record: rec, sum }; clearMission(); return;
          }
          setMark(markA, m.cps[m.cp]); setMark(markB, m.cps[m.cp + 1] || null);
        }
      }
    } else if (m.kind === 'circuit') tickCircuit(m, dt);
    if (!mission) return;
    // плашка задания
    const tgt = targetOf(m);
    if (tgt) {
      const P = player.inCar ? car.pos : player.pos, dx = tgt.x - P.x, dz = tgt.z - P.z, dist = Math.hypot(dx, dz);
      const yaw = ctx.camYaw(), fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      box.hidden = false;
      box.querySelector('.uzarrow').style.transform = `rotate(${Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz)}rad)`;
      box.querySelector('b').textContent = stageTitle(m);
      box.querySelector('small').textContent = `${fmt(dist)} м${m.kind === 'delivery' && m.stage === 'carry' ? ` · ⏱ ${Math.max(0, Math.ceil(m.limit - m.t))} с · целость ${m.health}%` : ''}${m.kind === 'race' && m.stage === 'run' ? ` · ⏱ ${m.t.toFixed(1)} с · отметка ${m.cp + 1}/${m.cps.length}` : ''}${m.kind === 'circuit' && m.stage === 'run' ? ` · ⏱ ${m.t.toFixed(1)} с · круг ${Math.min(m.laps, Math.floor(m.cp / m.per) + 1)}/${m.laps} · отметка ${(m.cp % m.per) + 1}/${m.per}` : ''}${m.kind === 'circuit' && m.stage === 'wait' ? ` · ваше время ${m.fin.toFixed(1)} с` : ''}${!player.inCar && m.kind !== 'race' && m.kind !== 'circuit' ? ' · сядьте в машину (F)' : ''}`;
      const s = 1 + Math.sin(performance.now() / 250) * 0.08; for (const mk of [markA, markB]) mk.userData.ring.scale.setScalar(s);
    }
  }
  function targetOf(m) {
    if (m.kind === 'race' || m.kind === 'circuit') return m.stage === 'run' || m.stage === 'count' ? m.cps[m.cp] : null;
    return m.stage === 'go' || m.stage === 'board' ? m.from : m.to;
  }
  function stageTitle(m) {
    if (m.kind === 'taxi') return m.stage === 'ride' ? `🚕 Везите: ${m.to.label}` : `🚕 Пассажир: ${m.from.label}`;
    if (m.kind === 'delivery') return m.stage === 'carry' ? `📦 ${m.cargo.t} → ${m.to.label}` : `📦 Заберите: ${m.from.label}`;
    if (m.kind === 'circuit') return m.stage === 'count' ? `🏁 ${m.name}: приготовьтесь…` : m.stage === 'wait' ? '🏁 Финиш! Ждём остальных…' : m.stage === 'lobby' ? `🏁 ${m.name}: ждём старта` : `🏁 ${m.name}`;
    return m.stage === 'count' ? '🏁 Приготовьтесь…' : '🏁 К отметке';
  }
  // ---------- заезд по трассе «Формулы UZ»: на время (один) или вместе (через сервер) ----------
  // o: { id, name, city, cps, per, laps, slot: {x,z,yaw}, wait (с до старта или null — ждём команду), online, onCp(n), onFinish(t), lights(k) }
  function startCircuit(o) {
    if (mission) clearMission();
    jobs.hidden = true;
    player.inCar = true; ctx.hideMe(true);
    car.pos.set(o.slot.x, G.H(o.slot.x, o.slot.z), o.slot.z); car.yaw = o.slot.yaw; car.v = 0; ctx.camBehind();
    mission = { kind: 'circuit', ...o, cp: 0, t: o.wait == null ? 0 : -o.wait, stage: o.wait == null ? 'lobby' : 'count', bumps0: car.bumps, fin: 0 };
    car.frozen = true;
    setMark(markA, o.cps[0]); setMark(markB, o.cps[1]);
    say(o.online ? `🏁 ${o.name}: вы на старте. ${o.wait == null ? 'Ждём, когда начнут.' : 'Отсчёт!'}` : `🏁 ${o.name}: заезд на время, кругов — ${o.laps}. Старт через ${Math.ceil(o.wait)}…`);
    return true;
  }
  function circuitGo(wait) { const m = mission; if (m?.kind !== 'circuit' || m.stage !== 'lobby') return false; m.stage = 'count'; m.t = -wait; say('🏁 Отсчёт!'); return true; }
  function tickCircuit(m, dt) {
    if (m.stage === 'lobby') { car.frozen = true; m.t = 0; return; }
    if (m.stage === 'count') {
      car.frozen = true; const n = Math.ceil(-m.t); count.hidden = false; count.textContent = n > 0 ? String(n) : 'Марш!';
      m.lights?.(Math.max(0, Math.min(5, 6 - n)));
      if (m.t >= 0) { m.stage = 'run'; m.t = 0; car.frozen = false; m.lights?.('go'); setTimeout(() => { if (mission === m) count.hidden = true; }, 700); }
      return;
    }
    if (m.stage !== 'run') return;
    const cp = m.cps[m.cp];
    if (Math.hypot(car.pos.x - cp.x, car.pos.z - cp.z) < 15) {
      m.cp++; m.onCp?.(m.cp);
      if (m.cp % m.per === 0 && m.cp < m.cps.length) say(`🏁 Круг ${m.cp / m.per} — ${m.t.toFixed(1)} с`);
      if (m.cp >= m.cps.length) {
        m.fin = m.t; setMark(markA, null); setMark(markB, null);
        if (m.online) { m.stage = 'wait'; m.onFinish?.(m.t); say(`🏁 Финиш! ${m.t.toFixed(1)} с — ждём остальных`); return; }
        const key = `circ:${m.id}:${m.laps}`, prev = wallet.best[key], rec = !prev || m.t < prev, sum = 10000 * m.laps + (rec ? 5000 : 0);
        if (rec) wallet.best[key] = Math.round(m.t * 10) / 10;
        pay(sum, 'race', `🏁 ${m.name}: ${m.t.toFixed(1)} с${rec ? ' · новый рекорд!' : ` · рекорд ${prev.toFixed(1)} с`} · +${fmt(sum)} сум`);
        last = { kind: 'circuit', time: m.t, record: rec, sum }; clearMission(); return;
      }
      setMark(markA, m.cps[m.cp]); setMark(markB, m.cps[m.cp + 1] || null);
    }
  }
  // итог общего заезда от сервера
  function circuitResult(r) {
    const m = mission; if (m?.kind !== 'circuit' || !m.online) return false;
    if (r.place) { const sum = [40000, 25000, 15000][r.place - 1] || 8000; pay(sum, 'race', `🏆 ${m.name}: ${r.place}-е место из ${r.of} · ${r.time.toFixed(1)} с · +${fmt(sum)} сум`); last = { kind: 'circuit', place: r.place, of: r.of, time: r.time, sum }; }
    else { say(`🏁 ${m.name}: заезд закончился без вашего финиша`); last = { kind: 'circuit', place: 0 }; }
    clearMission(); return true;
  }
  let disposed = false, last = null;
  return {
    tick(dt) { tickPeds(dt); tickMission(dt); },
    greet, toggleJobs, cancel, startCircuit, circuitGo, circuitResult,
    target: () => (mission ? targetOf(mission) : null),
    offers: () => { if (!offers.length || offersCity !== nearestCity()?.name) offers = makeOffers(); return offers.map((o) => ({ kind: o.kind, title: o.title, text: o.text, reward: o.reward, dist: Math.round(o.dist), from: o.from, to: o.to, cps: o.cps, limit: o.limit })); },
    start: (kind) => { if (!offers.length || offersCity !== nearestCity()?.name) offers = makeOffers(); const k = typeof kind === 'number' ? kind : offers.findIndex((o) => o.kind === kind); return start(k); },
    state: () => ({ peds: peds.filter((p) => p.f && p.c.group.visible).length, pedsAll: peds.length, city: curCity?.name || null, mission: mission ? { kind: mission.kind, id: mission.id, online: !!mission.online, laps: mission.laps, fin: mission.fin, stage: mission.stage, t: mission.t, cp: mission.cp, cps: mission.cps?.length, health: mission.health, target: targetOf(mission) } : null, wallet: { ...wallet }, last, pedPos: peds.slice(0, 6).map((p) => [p.pos.x, p.pos.z, p.flee > 0]) }),
    dispose() { disposed = true; clearMission(); for (const pd of peds) scene.remove(pd.c.group); peds.length = 0; scene.remove(markA, markB); box.remove(); wal.remove(); jobs.remove(); count.remove(); },
  };
}
