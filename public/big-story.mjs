// Сюжет «Большой карты»: ведёт задания по шагам (данные — big-story-data.mjs). Прохождение хранится только в этом браузере.
import * as THREE from './vendor/three/three.module.min.js';
import { makeAuto } from './autos.mjs';
import { thin } from './big-peers.mjs';
import { MISSIONS, WHO, UI } from './big-story-data.mjs';
const KEY = 'pb_big_story', hyp = Math.hypot, FAR = 25000;
const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.done)) return { done: s.done.filter((x) => MISSIONS.some((m) => m.id === x)), flags: s.flags || {} }; } catch { /* нет записи */ } return { done: [], flags: {} }; };
// w: { scene, O, car, player, focus, surface, solidAt, nearEdge, spot(area,name), route, plan(x,z), navRaw, stopNav, mark, say, beep, teleport, night, lang(), earn, busy(), box: элемент, changed() }
export function createStory(w) {
  const L = (a) => a[w.lang() === 'uz' ? 1 : w.lang() === 'en' ? 2 : 0], S = load(), { car, player, O, scene } = w;
  let cur = null, step = 0, st = null, talk = null, turn = 0, rival = null, items = [], bumps0 = 0, simT = 0, boxKey = '';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хранилище закрыто */ } w.changed?.(); }, p = () => w.focus();
  const gem = new THREE.OctahedronGeometry(0.42), gemM = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.1, roughness: 0.4 }), postG = new THREE.CylinderGeometry(0.12, 0.12, 9, 8).translate(0, 4.5, 0), postM = new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.35, depthWrite: false, fog: false });
  function clean(keep) { if (!keep) { w.mark(null); w.greet(false); } w.stopNav(); if (rival) { scene.remove(rival.g); rival = null; } for (const q of items) scene.remove(q.g); items = []; talk = null; st = null; turn++; }
  const open = (m) => { const i = MISSIONS.indexOf(m); return i === 0 || S.done.includes(MISSIONS[i - 1].id) || S.done.includes(m.id); };
  function start(id) { const m = MISSIONS.find((q) => q.id === id); if (!m || !open(m)) return false; if (cur) stop(); w.busy(); cur = m; step = -1; w.say('🎬 ' + L(m.t)); next(); return true; }
  function stop() { if (!cur) return; clean(); if (S.wasNight) { w.night(false); S.wasNight = false; } cur = null; draw(); w.changed?.(); }
  function next() {
    const was = st?.q.k, q = cur.steps[++step], chat = q && (q.k === 'talk' || q.k === 'choice'); clean(chat && ['go', 'talk', 'choice'].includes(was)); // собеседник остаётся рядом, пока идёт разговор
    if (!q) { const m = cur, first = !S.done.includes(m.id), pay = first ? m.pay : Math.round(m.pay / 5); if (first) S.done.push(m.id); cur = null; w.earn(pay); save(); w.beep(0.4, 880); w.say(`🎬 ${L(UI.win)}: ${L(m.t)} · +${pay} 🪙`); draw(); return; }
    if (q.if && !!S.flags[q.if[0]] !== q.if[1]) { st = { q: { k: was } }; return next(); }
    if (chat && (was === 'find' || was === 'race')) { const s = WHO[(q.l || []).map((l) => l[0]).find((x) => x !== 'me')], c = p(); if (s) w.mark({ x: c.x, z: c.z, person: true, body: s.body, cfg: s.cfg }); }
    if (chat && was !== 'tail') w.greet(true);
    begin(q);
  }
  function begin(q) {
    const c = p(), my = turn; st = { q, t: 0, hold: 0, from: { x: c.x, z: c.z, yaw: c.yaw }, ready: false, bad: 0, knocks: 0, hitAt: -9 }; bumps0 = car.bumps;
    if (q.k === 'night') { w.night(q.on); S.wasNight = q.on; return next(); }
    if (q.k === 'talk') { talk = { i: 0, l: q.l }; return draw(); }
    if (q.k === 'choice') { talk = { choice: q }; return draw(); }
    if (q.k === 'find') return scatter(q);
    const to = w.spot(...q.at); st.spot = to; if (hyp(to.x - c.x, to.z - c.z) > FAR) { st.far = true; w.route(to.x, to.z, to.title); return draw(); } // другой город: ехать самому или поездом
    aim(q, to, my).catch(() => { if (my === turn) fail('f_road'); });
  }
  async function aim(q, to, my) { // конечная точка — на дороге, поэтому берём конец пути
    let r = null; if (q.k === 'go') { for (let i = 0; i < 3 && !r; i++) { r = await w.route(to.x, to.z, to.title); if (my !== turn) return; } const e = r ? r.pts[r.pts.length - 1] : [to.x, to.z], who = WHO[q.who]; Object.assign(st, { x: e[0], z: e[1], ready: true, reach: r ? 30 : 90, max: q.limit && r ? Math.max(60, r.time * q.limit + 25) : 0 }); w.mark({ x: e[0], z: e[1], person: true, body: q.body || who?.body, cfg: who?.cfg }); return draw(); }
    if (!player.inCar) return fail('f_foot'); r = await w.plan(to.x, to.z); if (my !== turn) return; if (!r || r.dist < 300) return fail('f_road'); const pts = thin(r.pts), D = [0]; for (let i = 1; i < pts.length; i++) D.push(D[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const yaw = Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), tail = q.k === 'tail'; Object.assign(car, { x: pts[0][0], z: pts[0][1], yaw, v: 0, steer: 0 }); car.y = w.surface(car.x, car.z, 1e4) + 0.1; const e = pts[pts.length - 1];
    rival = { g: makeAuto('shunqor', '#c81e1e'), pts, D, s: tail ? 38 : 1, v: 0, off: tail ? 0 : 3.2, yaw, x: 0, z: 0, len: D[D.length - 1] }; rival.g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(rival.g); drive(0);
    w.navRaw(pts, to.title); if (!tail) w.mark({ x: e[0], z: e[1] }); Object.assign(st, { x: e[0], z: e[1], ready: true, go: simT + 3, said: 9 }); draw();
  }
  function drive(dt, want = 0) { // соперник едет по пути и сбрасывает скорость перед поворотами
    const r = rival; r.v += Math.max(-9 * dt, Math.min(5.5 * dt, want - r.v)); r.s = Math.min(r.len, r.s + r.v * dt); let i = 1; while (i < r.pts.length - 1 && r.D[i] < r.s) i++; const a = r.pts[i - 1], b = r.pts[i], l = r.D[i] - r.D[i - 1] || 1, t = Math.max(0, (r.s - r.D[i - 1]) / l), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, yaw = Math.atan2(dx, dz), f = dt ? 1 - Math.exp(-dt * 5) : 1;
    const gx = a[0] + (b[0] - a[0]) * t - dz * r.off, gz = a[1] + (b[1] - a[1]) * t + dx * r.off, ox = r.x, oz = r.z; r.x += (gx - r.x) * (dt ? 1 - Math.exp(-dt * 9) : 1); r.z += (gz - r.z) * (dt ? 1 - Math.exp(-dt * 9) : 1); r.yaw += Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw)) * f;
    r.g.position.set(r.x - O.x, w.surface(r.x, r.z, r.y == null ? 1e4 : r.y + 1) + 0.1, r.z - O.z); r.y = r.g.position.y; r.g.rotation.y = r.yaw; if (dt) for (const q of r.g.userData.wheels) q.rotation.x += hyp(r.x - ox, r.z - oz) / r.g.userData.wheelR;
  }
  const corner = (r) => { let k = 0; for (let i = 1; i < r.pts.length - 1; i++) { if (r.D[i] < r.s - 4 || r.D[i] > r.s + 10 + r.v * 1.6) continue; const a = r.pts[i - 1], b = r.pts[i], c = r.pts[i + 1], d = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]); k = Math.max(k, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); } return k > 0.9 ? 7 : k > 0.45 ? 11 : 99; };
  function mine() { // сколько соперничающего пути проехал игрок: ближайшее место на пути, без скачков назад
    const r = rival; let bd = 45, best = st.prog || 0; for (let i = 1; i < r.pts.length; i++) { if (r.D[i] < best - 60 || r.D[i - 1] > (st.prog || 0) + 500) continue; const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = r.D[i] - r.D[i - 1], t = Math.max(0, Math.min(1, ((car.x - a[0]) * dx + (car.z - a[1]) * dz) / (l * l || 1))), d = hyp(a[0] + dx * t - car.x, a[1] + dz * t - car.z); if (d < bd) { bd = d; best = r.D[i - 1] + l * t; } } return (st.prog = best);
  }
  function scatter(q) { const c = p(); for (let i = 0; i < 900 && items.length < q.n; i++) { const a = Math.random() * 6.283, r = 18 + Math.random() * (40 + i / 10), x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; if ([[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([u, v]) => w.solidAt(x + u, z + v)) || !w.nearEdge(x, z, 16) || items.some((o) => hyp(o.x - x, o.z - z) < 14)) continue; const g = new THREE.Group(); g.add(new THREE.Mesh(gem, gemM), new THREE.Mesh(postG, postM)); scene.add(g); items.push({ x, z, g }); } if (!items.length) return next(); st.total = items.length; st.ready = true; draw(); }
  function fail(why) { const back = st?.from; const s = step; clean(); step = s; talk = { fail: why, back }; w.beep(0.4, 220); draw(); }
  async function retry() { const b = talk?.back, q = cur?.steps[step]; if (!q) return; talk = null; const my = ++turn; if (b) { const ok = await w.teleport(b.x, b.z, b.yaw); if (!ok || my !== turn || !cur) { if (cur && my === turn) stop(); return; } } begin(q); draw(); }
  function answer(v) {
    if (!talk) return; if (talk.fail) return v === 'quit' ? stop() : retry(); if (talk.choice) { const o = talk.choice.o[+v]; if (!o) return; S.flags[talk.choice.key] = o[1]; save(); return next(); } if (++talk.i >= talk.l.length) return next(); draw();
  }
  async function train() { if (!st?.far) return false; const to = st.spot, my = turn; const ok = await w.teleport(to.x, to.z); if (ok && my === turn && cur) { clean(); begin(cur.steps[step]); } return ok; }
  function tick(dt) {
    simT += dt; if (!cur || !st || talk) { return; } const q = st.q, c = p();
    if (st.far) { if (hyp(st.spot.x - c.x, st.spot.z - c.z) < FAR) { clean(); begin(q); } return; } if (!st.ready) return; st.t += dt;
    if (q.k === 'go') {
      if (st.max && st.t > st.max) return fail('f_time'); if (car.bumps !== bumps0) { bumps0 = car.bumps; if (st.t - st.hitAt > 1.2) st.knocks++; st.hitAt = st.t; } /* скользнул вдоль стены — один удар */ if (q.bumps != null && st.knocks > q.bumps) return fail('f_bump');
      const near = hyp(c.x - st.x, c.z - st.z) < st.reach && (!player.inCar || Math.abs(car.v) < 0.7); st.hold = near ? st.hold + dt : 0; if (st.hold > 0.8) next(); return;
    }
    if (q.k === 'find') { for (let i = items.length - 1; i >= 0; i--) { const o = items[i]; if (!player.inCar && hyp(o.x - c.x, o.z - c.z) < 2.2) { scene.remove(o.g); items.splice(i, 1); w.beep(0.35, 990); if (items.length) w.say(`${L(UI.found)} ${st.total - items.length} / ${st.total}`); } } if (!items.length) next(); return; }
    if (!player.inCar) return fail('f_foot'); if (simT < st.go) { const n = Math.ceil(st.go - simT); if (n !== st.said) { st.said = n; w.say(String(n)); w.beep(0.3, 520); } car.v = 0; return; } if (st.said !== 0) { st.said = 0; w.say(L(UI.start)); w.beep(0.5, 900); }
    const d = hyp(rival.x - car.x, rival.z - car.z), left = hyp(car.x - st.x, car.z - st.z); st.d = d;
    if (q.k === 'race') { const lead = rival.s - mine(); drive(dt, Math.min(corner(rival), q.sp * (lead > 120 ? 0.72 : lead > 50 ? 0.88 : lead < -80 ? 1.12 : 1))); st.lead = lead; if (left < 24) return next(); if (rival.s >= rival.len - 4) return fail('f_race'); return; }
    drive(dt, Math.min(corner(rival), d > 100 ? q.sp * 0.75 : q.sp)); st.bad = d > 140 || (d < 12 && rival.v > 3) ? st.bad + dt : Math.max(0, st.bad - dt * 2); if (st.bad > (d < 12 ? 4 : 9)) return fail(d < 12 ? 'f_seen' : 'f_lost'); if (rival.s >= rival.len - 4 && d < 140) next();
  }
  function frame() { items.forEach((o, i) => { o.g.position.set(o.x - O.x, w.surface(o.x, o.z, p().y + 4) + 1, o.z - O.z); o.g.children[0].rotation.y = simT * 2 + i; o.g.children[0].position.y = Math.sin(simT * 2.4 + i) * 0.15; }); }
  const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
  function goal() { // строка цели для экрана
    if (!cur || !st || talk) return ''; const q = st.q; if (!q.goal) return ''; let s = L(q.goal); if (st.max) s += ` · ⏱ ${mmss(st.max - st.t)}`; if (q.bumps != null) s += ` · ${L(UI.knocks)} ${st.knocks}/${q.bumps}`;
    if (q.k === 'find' && items.length) { const c = p(), n = Math.min(...items.map((o) => hyp(o.x - c.x, o.z - c.z))); s += ` · ${st.total - items.length}/${st.total} · ${Math.round(n)} m${player.inCar ? ' · ' + L(UI.walk) : ''}`; } if (q.k === 'tail' && st.d != null) s += ` · ${Math.round(st.d)} m${st.d > 110 ? ' · ' + L(UI.far) : st.d < 14 ? ' · ' + L(UI.near) : ''}`; if (q.k === 'race' && st.lead != null) s += ` · ${st.lead > 0 ? '−' : '+'}${Math.abs(Math.round(st.lead))} m`; return s;
  }
  function draw() { // окно разговора; текст наш, но всё равно только через textContent
    const b = w.box, k = JSON.stringify([!!talk, talk?.i, talk?.fail, !!talk?.choice, step, w.lang()]); if (k === boxKey) return; boxKey = k; b.hidden = !talk; b.replaceChildren(); if (!talk) return;
    const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }, btn = (x, v, c) => { const e = el('button', c, x); e.type = 'button'; e.dataset.say = v; return e; }, line = talk.l?.[talk.i], who = WHO[line?.[0] || talk.choice?.who] || null;
    if (who) { const f = el('i', 'face', L(who.n)[0]); f.style.background = who.c; b.append(f); } const m = el('div', 'txt'); if (who) { const h = el('b', '', L(who.n)); if (L(who.role)) h.append(el('small', '', ' · ' + L(who.role))); m.append(h); } m.append(el('p', '', talk.fail ? L(UI[talk.fail]) : talk.choice ? L(talk.choice.q) : L(line.slice(1)))); b.append(m); const r = el('div', 'btns');
    if (talk.fail) r.append(btn(L(UI.retry), 'ok'), btn(L(UI.quit), 'quit', 'secondary')); else if (talk.choice) talk.choice.o.forEach((o, i) => r.append(btn(L(o[0]), String(i), i ? 'secondary' : ''))); else r.append(btn(L(UI.next), 'ok')); b.append(r);
  }
  return {
    start, stop, answer, train, tick, frame, goal, get on() { return !!cur; }, get talking() { return !!talk; }, hold: () => !!cur && (!!talk || (!!rival && simT < (st?.go || 0))), get racing() { return !!rival; }, get rival() { return rival; }, points: () => items.map((o) => [o.x, o.z]).concat(rival ? [[rival.x, rival.z]] : []),
    get far() { return st?.far ? L(UI.train) : ''; }, enter() { if (!talk) return false; if (!talk.choice && !talk.fail) answer('ok'); return true; },
    list: () => MISSIONS.map((m) => ({ id: m.id, chapter: m.ch ? L(m.ch) : '', title: L(m.t), pay: m.pay, done: S.done.includes(m.id), open: open(m), now: cur === m })), get data() { return S; }, state: () => ({ id: cur?.id, step, kind: st?.q.k, ready: !!st?.ready, x: st?.x, z: st?.z, far: !!st?.far, items: items.map((o) => [o.x, o.z]), fail: talk?.fail || null, choice: !!talk?.choice }),
    moved() { if (cur && !st?.far && (st?.q.k !== 'go' || st.max || st.q.bumps != null) && !talk && st) fail(st.q.k === 'tail' ? 'f_lost' : 'f_time'); }, dispose() { clean(); [gem, gemM, postG, postM].forEach((q) => q.dispose()); },
  };
}
