import { som } from './money.mjs';
// Сюжет «Большой карты»: ведёт задания по шагам (данные — big-story-data.mjs). Прохождение хранится только в этом браузере.
import * as THREE from './vendor/three/three.module.min.js';
import { makeAuto } from './autos.mjs';
import { thin } from './big-peers.mjs';
import { MISSIONS, WHO, UI } from './big-story-data.mjs';
const RIDE = { sar: ['lochin', '#e0a800'] }, isCargo = (q, st) => !!(st?.max || q.bumps != null || q.slow); // машина соперника (по умолчанию — Тимур); груз, с которым нельзя как попало
const KEY = 'pb_big_story', hyp = Math.hypot, FAR = 25000;
const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.done)) return { done: s.done.filter((x) => MISSIONS.some((m) => m.id === x)), flags: s.flags || {} }; } catch { /* нет записи */ } return { done: [], flags: {} }; };
// w: { scene, O, car, player, focus, surface, solidAt, nearEdge, spot(area,name), route, plan(x,z), navRaw, stopNav, mark, say, beep, teleport, night, lang(), earn, busy(), box: элемент, changed() }
export function createStory(w) {
  const L = (a) => a[w.lang() === 'uz' ? 1 : w.lang() === 'en' ? 2 : 0], S = load(), { car, player, O, scene } = w;
  let cur = null, step = 0, st = null, talk = null, turn = 0, rival = null, items = [], bumps0 = 0, simT = 0, boxKey = '', duo = null, mk = null, hop = 0, votes = [-1, -1], spoke = '';
  const guest = () => duo?.role === 'guest', mate = () => (duo ? w.mate(duo.mate.id) : null), mark = (m, who = '', body = '') => { mk = m ? [m.x, m.z, who, body] : null; w.mark(m); };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* хранилище закрыто */ } w.changed?.(); }, p = () => w.focus();
  const gem = new THREE.OctahedronGeometry(0.42), gemM = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.1, roughness: 0.4 }), postG = new THREE.CylinderGeometry(0.12, 0.12, 9, 8).translate(0, 4.5, 0), postM = new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.35, depthWrite: false, fog: false });
  function clean(keep) { if (!keep) { mark(null); w.greet(false); } w.stopNav(); if (rival) { scene.remove(rival.g); rival = null; } for (const q of items) scene.remove(q.g); items = []; talk = null; st = null; turn++; }
  const open = (m) => { const i = MISSIONS.indexOf(m); return i === 0 || S.done.includes(MISSIONS[i - 1].id) || S.done.includes(m.id); };
  function start(id) { if (guest()) { w.say(L(UI.pickHost)); return false; } const m = MISSIONS.find((q) => q.id === id); if (!m || !open(m)) return false; if (cur) stop(); w.busy(); cur = m; step = -1; w.say('🎬 ' + L(m.t)); next(); return true; }
  function stop() { if (guest()) return duo.leave(); drop(); }
  function drop() { if (!cur) return; clean(); if (S.wasNight) { w.night(false); S.wasNight = false; } cur = null; draw(); w.changed?.(); }
  const flag = (m) => { const c = m.steps.find((q) => q.k === 'choice'); return c ? +!!S.flags[c.key] : -1; };
  function win(m) { const first = !S.done.includes(m.id), pay = first ? m.pay : Math.round(m.pay / 5); if (first) S.done.push(m.id); cur = null; w.earn(pay); save(); w.beep(0.4, 880); w.say(`🎬 ${L(UI.win)}: ${L(m.t)} · +${som(pay, w.t)}`); draw(); }
  function next() {
    const was = st?.q.k, q = cur.steps[++step], chat = q && (q.k === 'talk' || q.k === 'choice'); clean(chat && ['go', 'talk', 'choice'].includes(was)); // собеседник остаётся рядом, пока идёт разговор
    if (!q) { const m = cur; win(m); duo?.send('state', { m: '', win: m.id, fl: flag(m) }); return; }
    if (q.if && !!S.flags[q.if[0]] !== q.if[1]) { st = { q: { k: was } }; return next(); }
    if (chat && (was === 'find' || was === 'race' || was === 'catch')) { const k = (q.l || []).map((l) => l[0]).find((x) => x !== 'me'), s = WHO[k], c = p(); if (s) mark({ x: c.x, z: c.z, person: true, body: s.body, cfg: s.cfg }, k); }
    if (chat && was !== 'tail') w.greet(true);
    begin(q);
  }
  function begin(q) {
    const c = p(), my = turn; st = { q, t: 0, hold: 0, from: { x: c.x, z: c.z, yaw: c.yaw }, ready: false, bad: 0, knocks: 0, hitAt: -9 }; bumps0 = car.bumps; votes = [-1, -1];
    if (q.k === 'night') { w.night(q.on); S.wasNight = q.on; return next(); }
    if (q.k === 'talk') { talk = { i: 0, l: q.l }; return draw(); }
    if (q.k === 'choice') { talk = { choice: q }; return draw(); }
    if (q.k === 'find') return scatter(q);
    const to = w.spot(...q.at); st.spot = to; if (hyp(to.x - c.x, to.z - c.z) > FAR) { st.far = true; w.route(to.x, to.z, to.title); return draw(); } // другой город: ехать самому или поездом
    aim(q, to, my).catch(() => { if (my === turn) fail('f_road'); });
  }
  async function aim(q, to, my) { // конечная точка — на дороге, поэтому берём конец пути
    let r = null; if (q.k === 'go') { for (let i = 0; i < 3 && !r; i++) { r = await w.route(to.x, to.z, to.title); if (my !== turn) return; } const e = r ? r.pts[r.pts.length - 1] : [to.x, to.z], who = WHO[q.who]; Object.assign(st, { x: e[0], z: e[1], ready: true, reach: r ? 30 : 90, max: q.limit && r ? Math.max(60, r.time * q.limit + 25) : 0 }); mark({ x: e[0], z: e[1], person: true, body: q.body || who?.body, cfg: who?.cfg }, q.who, q.body); return draw(); }
    if (!player.inCar) return fail('f_foot'); r = await w.plan(to.x, to.z); if (my !== turn) return; if (!r || r.dist < 300) return fail('f_road'); const pts = thin(r.pts), D = [0]; for (let i = 1; i < pts.length; i++) D.push(D[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const yaw = Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), tail = q.k !== 'race'; Object.assign(car, { x: pts[0][0], z: pts[0][1], yaw, v: 0, steer: 0 }); car.y = w.surface(car.x, car.z, 1e4) + 0.1; const e = pts[pts.length - 1];
    foe(pts, D, yaw, tail, q.foe); if (q.k === 'catch') { rival.s = 70; drive(0); }
    w.navRaw(pts, to.title); if (!tail) mark({ x: e[0], z: e[1] }); Object.assign(st, { x: e[0], z: e[1], ready: true, go: simT + 3, said: 9 }); draw();
  }
  function foe(pts, D, yaw, tail, id) { rival = { g: makeAuto(...(RIDE[id] || ['shunqor', '#c81e1e'])), pts, D, s: tail ? 38 : 1, v: 0, off: tail ? 0 : 3.2, yaw, x: 0, z: 0, len: D[D.length - 1] }; rival.g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(rival.g); drive(0); }
  function drive(dt, want = 0) { // соперник едет по пути и сбрасывает скорость перед поворотами
    const r = rival; r.v += Math.max(-9 * dt, Math.min(5.5 * dt, want - r.v)); r.s = Math.min(r.len, r.s + r.v * dt); let i = 1; while (i < r.pts.length - 1 && r.D[i] < r.s) i++; const a = r.pts[i - 1], b = r.pts[i], l = r.D[i] - r.D[i - 1] || 1, t = Math.max(0, (r.s - r.D[i - 1]) / l), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, yaw = Math.atan2(dx, dz), f = dt ? 1 - Math.exp(-dt * 5) : 1;
    const gx = a[0] + (b[0] - a[0]) * t - dz * r.off, gz = a[1] + (b[1] - a[1]) * t + dx * r.off, ox = r.x, oz = r.z; r.x += (gx - r.x) * (dt ? 1 - Math.exp(-dt * 9) : 1); r.z += (gz - r.z) * (dt ? 1 - Math.exp(-dt * 9) : 1); r.yaw += Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw)) * f;
    r.g.position.set(r.x - O.x, w.surface(r.x, r.z, r.y == null ? 1e4 : r.y + 1) + 0.1, r.z - O.z); r.y = r.g.position.y; r.g.rotation.y = r.yaw; if (dt) for (const q of r.g.userData.wheels) q.rotation.x += hyp(r.x - ox, r.z - oz) / r.g.userData.wheelR;
  }
  const corner = (r) => { let k = 0; for (let i = 1; i < r.pts.length - 1; i++) { if (r.D[i] < r.s - 4 || r.D[i] > r.s + 10 + r.v * 1.6) continue; const a = r.pts[i - 1], b = r.pts[i], c = r.pts[i + 1], d = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]); k = Math.max(k, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); } return k > 0.9 ? 7 : k > 0.45 ? 11 : 99; };
  function mine() { // сколько соперничающего пути проехал игрок: ближайшее место на пути, без скачков назад
    const r = rival, me = p(); let bd = 45, best = st.prog || 0; for (let i = 1; i < r.pts.length; i++) { if (r.D[i] < best - 60 || r.D[i - 1] > (st.prog || 0) + 500) continue; const a = r.pts[i - 1], b = r.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = r.D[i] - r.D[i - 1], t = Math.max(0, Math.min(1, ((me.x - a[0]) * dx + (me.z - a[1]) * dz) / (l * l || 1))), d = hyp(a[0] + dx * t - me.x, a[1] + dz * t - me.z); if (d < bd) { bd = d; best = r.D[i - 1] + l * t; } } return (st.prog = best);
  }
  function item(x, z, id) { const g = new THREE.Group(); g.add(new THREE.Mesh(gem, gemM), new THREE.Mesh(postG, postM)); scene.add(g); items.push({ x, z, g, id }); }
  function take(o) { scene.remove(o.g); items = items.filter((q) => q !== o); w.beep(0.35, 990); if (items.length) w.say(`${L(UI.found)} ${st.total - items.length} / ${st.total}`); }
  function scatter(q) { const c = p(); for (let i = 0; i < 900 && items.length < q.n; i++) { const a = Math.random() * 6.283, r = 18 + Math.random() * (40 + i / 10), x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; if ([[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([u, v]) => w.solidAt(x + u, z + v)) || !w.nearEdge(x, z, 16) || items.some((o) => hyp(o.x - x, o.z - z) < 14)) continue; item(x, z, items.length); } if (!items.length) return next(); st.total = items.length; st.ready = true; draw(); }
  function fail(why) { const back = st?.from; const s = step; clean(); step = s; talk = { fail: why, back }; w.beep(0.4, 220); draw(); }
  async function retry() { if (guest()) return act('retry'); const b = talk?.back, q = cur?.steps[step]; if (!q) return; talk = null; const my = ++turn; if (b) { const ok = await w.teleport(b.x, b.z, b.yaw); if (!ok || my !== turn || !cur) { if (cur && my === turn) stop(); return; } hop++; } begin(q); draw(); }
  function answer(v) {
    if (!talk) return; if (talk.fail) return v === 'quit' ? stop() : retry(); if (guest()) return talk.choice ? act('vote', +v) : act('next', talk.i);
    if (talk.choice && duo) { if (!talk.choice.o[+v]) return; votes[0] = +v; if (votes[1] !== votes[0]) return draw(); } if (talk.choice) { const o = talk.choice.o[+v]; if (!o) return; S.flags[talk.choice.key] = o[1]; save(); return next(); } if (++talk.i >= talk.l.length) return next(); draw();
  }
  async function train() { if (guest()) { if (st?.far) return act('train'); const m = mate(); return m ? jump([m.x, m.z]) : false; } if (!st?.far) return false; const to = st.spot, my = turn; const ok = await w.teleport(to.x, to.z); if (ok) hop++; if (ok && my === turn && cur) { clean(); begin(cur.steps[step]); } return ok; }
  function tick(dt) {
    simT += dt; if (duo) { if (guest()) return follow(dt); publish(dt); } if (!cur || !st || talk) { return; } const q = st.q, c = p();
    if (st.far) { if (hyp(st.spot.x - c.x, st.spot.z - c.z) < FAR) { clean(); begin(q); } return; } if (!st.ready) return; st.t += dt;
    if (q.k === 'go') {
      if (st.max && st.t > st.max) return fail('f_time'); if (car.bumps !== bumps0) { bumps0 = car.bumps; if (st.t - st.hitAt > 1.2) st.knocks++; st.hitAt = st.t; } /* скользнул вдоль стены — один удар */ if (q.bumps != null && st.knocks > q.bumps) return fail('f_bump');
      if (q.slow) { st.bad = Math.abs(car.v) * 3.6 > q.slow + 4 && player.inCar ? st.bad + dt : Math.max(0, st.bad - dt); if (st.bad > 3) return fail('f_slow'); }
      const near = hyp(c.x - st.x, c.z - st.z) < st.reach && (!player.inCar || Math.abs(car.v) < 0.7), m = !isCargo(q, st) ? mate() : null, near2 = !m || m.withMe || (hyp(m.x - st.x, m.z - st.z) < st.reach + 30 && Math.abs(m.v) < 3); st.wait = near === near2 || !m ? 0 : near ? 1 : 2; st.hold = near && near2 ? st.hold + dt : 0; if (st.hold > 0.8) next(); return;
    }
    if (q.k === 'find') { for (const o of [...items]) if (!player.inCar && hyp(o.x - c.x, o.z - c.z) < 2.2) take(o); if (!items.length) next(); return; }
    if (!player.inCar) return fail('f_foot'); if (simT < st.go) { const n = Math.ceil(st.go - simT); if (n !== st.said) { st.said = n; w.say(String(n)); w.beep(0.3, 520); } car.v = 0; return; } if (st.said !== 0) { st.said = 0; w.say(L(UI.start)); w.beep(0.5, 900); }
    const d = hyp(rival.x - car.x, rival.z - car.z), left = hyp(car.x - st.x, car.z - st.z), m2 = mate(), dd = m2 ? Math.min(d, hyp(rival.x - m2.x, rival.z - m2.z)) : d; st.d = d; // вдвоём считается тот, кто ближе
    if (q.k === 'race') { const lead = rival.s - mine(); drive(dt, Math.min(corner(rival), q.sp * (lead > 120 ? 0.72 : lead > 50 ? 0.88 : lead < -80 ? 1.12 : 1))); st.lead = lead; if (left < 24) return next(); if (rival.s >= rival.len - 4) return fail(q.foe ? 'f_raceb' : 'f_race'); return; }
    if (q.k === 'catch') { st.close = dd < 18 ? (st.close || 0) + dt : st.close || 0; st.knocks = Math.floor(st.close); drive(dt, Math.min(corner(rival), dd > 150 ? q.sp * 0.7 : q.sp)); st.bad = dd > 350 ? st.bad + dt : 0; if (st.close >= q.hold) return next(); if (st.bad > 9 || rival.s >= rival.len - 4) fail('f_gone'); return; }
    drive(dt, Math.min(corner(rival), dd > 100 ? q.sp * 0.75 : q.sp)); st.bad = dd > 140 || (dd < 12 && rival.v > 3) ? st.bad + dt : Math.max(0, st.bad - dt * 2); if (st.bad > (dd < 12 ? 4 : 9)) return fail((dd < 12 ? 'f_seen' : 'f_lost') + (q.foe ? 'b' : '')); if (rival.s >= rival.len - 4 && dd < 140) next();
  }
  // ---- вдвоём: хозяин ведёт задание и рассылает снимок шага, гость показывает его у себя (тексты — свои, на своём языке) ----
  let pubT = 0, pubKey = '', pathTurn = -1; const r1 = (v) => Math.round((v || 0) * 10) / 10;
  function publish(dt) {
    const c = p(), o = st || {}; if (!cur) { if (pubKey !== '') { pubKey = ''; duo.send('state', { m: '' }); } return; }
    const s = { m: cur.id, step, turn, far: !!o.far, ready: !!o.ready, talk: !talk ? -1 : talk.fail ? -2 : talk.choice ? -3 : talk.i, fail: talk?.fail || '', knocks: o.knocks || 0, total: o.total || 0, wait: o.wait || 0, hop, night: !!S.wasNight, votes, items: items.map((i) => [r1(i.x), r1(i.z), i.id]), mk }, k = JSON.stringify(s), path = rival && pathTurn !== turn;
    if ((pubT -= dt) > 0 && k === pubKey && !path) return; pubKey = k; pubT = rival ? 0.2 : 1; Object.assign(s, { x: r1(o.x), z: r1(o.z), t: r1(o.t), max: r1(o.max), p: [r1(c.x), r1(c.z)] }); if (rival) Object.assign(s, { go: Math.max(0, o.go - simT), rs: r1(rival.s), rv: r1(rival.v) }); if (path) { pathTurn = turn; s.path = rival.pts; } duo.send('state', s);
  }
  function onAct(a) { // просьбы гостя; проверяем, что они о текущем шаге и что он рядом
    if (duo?.role !== 'host' || !cur) return; if (a.k === 'sync') { pathTurn = -1; pubT = 0; return; } if (a.turn !== turn) return; const m = mate();
    if (a.k === 'next') { if (talk?.l && talk.i === a.i) answer('ok'); } else if (a.k === 'vote') { if (!talk?.choice?.o[a.i]) return; votes[1] = a.i; if (votes[0] === a.i) answer(String(a.i)); else draw(); } else if (a.k === 'retry') { if (talk?.fail) retry(); } else if (!st) return; else if (a.k === 'train') train();
    else if (a.k === 'found') { const o = items.find((q) => q.id === a.i); if (o && m && !m.car && !m.withMe && hyp(o.x - m.x, o.z - m.z) < 12) { take(o); if (!items.length) next(); } } else if (a.k === 'arrive') { if (st.q.k === 'race' && !talk && rival && simT > st.go + 5 && m && hyp(m.x - st.x, m.z - st.z) < 250) next(); }
  }
  const act = (k, i = 0) => { duo.send('act', { k, i, turn: duo.turn || 0 }); return true; };
  async function jump(to) { const my = (duo.jump = (duo.jump || 0) + 1), ok = await w.teleport(to[0], to[1]); if (!duo || my !== duo.jump) return false; duo.jump = 0; if (ok && rival) place(true); else if (ok) back(9); return ok; }
  function back(d) { const x = car.x - Math.sin(car.yaw) * d, z = car.z - Math.cos(car.yaw) * d; if (w.solid(x, z)) return; car.x = x; car.z = z; car.y = w.surface(x, z, 1e4) + 0.1; } // не встать в машину друга
  function place(again) { // место у старта позади друга
    const r = rival; if (!r || !duo || mate()?.driving || duo.jump) return; const [a, b] = r.pts, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); if (!player.inCar || hyp(car.x - a[0], car.z - a[1]) > 300) return again ? null : jump(a); Object.assign(car, { x: a[0], z: a[1], yaw, v: 0, steer: 0 }); back(9);
  }
  function apply(s) {
    if (!guest()) return; const m = MISSIONS.find((q) => q.id === s.m); if (!m) { if (cur && s.win === cur.id) { const c = cur.steps.find((q) => q.k === 'choice'); if (c && s.fl >= 0) S.flags[c.key] = !!s.fl; const done = cur; clean(); if (S.wasNight) { w.night(false); S.wasNight = false; } win(done); } else drop(); duo.turn = -1; return; }
    const q = m.steps[s.step]; if (!q) return; if (cur !== m) { if (cur) drop(); w.busy(); cur = m; duo.turn = -1; w.say('🎬 ' + L(m.t)); w.changed?.(); }
    const mkey = JSON.stringify(s.mk); if (s.turn !== duo.turn || s.step !== step) { clean(!!s.mk && mkey === duo.mk); duo.turn = s.turn; step = s.step; st = { q, t: 0, bad: 0, spot: q.at ? w.spot(...q.at) : null }; duo.nav = ''; duo.greet = false; boxKey = ''; }
    if (mkey !== duo.mk) { duo.mk = mkey; const h = s.mk && WHO[s.mk[2]]; mark(s.mk ? { x: s.mk[0], z: s.mk[1], ...(h ? { person: true, body: /^[mw]_[a-z]+$/.test(s.mk[3]) ? s.mk[3] : h.body, cfg: h.cfg } : {}) } : null); }
    Object.assign(st, { far: s.far, ready: s.ready, x: s.x, z: s.z, max: s.max, t: s.t, knocks: s.knocks, total: s.total, wait: s.wait }); votes = [s.votes[1], s.votes[0]];
    if (s.night !== !!S.wasNight) { S.wasNight = s.night; w.night(s.night); }
    if (q.k === 'race' || q.k === 'tail' || q.k === 'catch') {
      if (s.path && !rival) { const D = [0]; for (let i = 1; i < s.path.length; i++) D.push(D[i - 1] + hyp(s.path[i][0] - s.path[i - 1][0], s.path[i][1] - s.path[i - 1][1])); foe(s.path, D, Math.atan2(s.path[1][0] - s.path[0][0], s.path[1][1] - s.path[0][1]), q.k !== 'race', q.foe); rival.s = s.rs; st.said = 9; w.navRaw(s.path, st.spot?.title || ''); place(); }
      else if (s.ready && s.talk === -1 && !rival && simT - (duo.sync || -9) > 1) { duo.sync = simT; act('sync'); }
      if (rival) { st.go = simT + s.go; const e = s.rs - rival.s; rival.s += Math.abs(e) > 15 ? e : e * 0.3; rival.want = s.rv; }
    } else { const nk = s.far ? 'far' : s.ready && q.k === 'go' ? 'go' : ''; if (nk && nk !== duo.nav && !duo.jump) { duo.nav = nk; const t = nk === 'far' ? st.spot : { x: s.x, z: s.z, title: st.spot.title }; w.route(t.x, t.z, t.title); } }
    if (q.k === 'find') { for (const o of [...items]) if (!s.items.some((i) => i[2] === o.id)) take(o); for (const i of s.items) if (!items.some((o) => o.id === i[2])) item(i[0], i[1], i[2]); }
    talk = s.talk === -2 && /^f_/.test(s.fail) && UI[s.fail] ? { fail: s.fail } : s.talk === -3 && q.k === 'choice' ? { choice: q } : s.talk >= 0 && q.l?.[s.talk] ? { i: s.talk, l: q.l } : null; if (talk && !talk.fail && !duo.greet && s.mk) { duo.greet = true; if (hyp(p().x - s.p[0], p().z - s.p[1]) < 60) w.greet(true); }
    if (duo.hop == null) duo.hop = s.hop; else if (s.hop !== duo.hop) { duo.hop = s.hop; const c = p(); if (hyp(c.x - s.p[0], c.z - s.p[1]) > 300) { duo.nav = ''; jump(s.p); } }
    draw();
  }
  function follow(dt) {
    if (!cur || !st || talk) return; if (st.ready) st.t += dt; const c = p(), q = st.q;
    if (q.k === 'find' && !player.inCar && !mate()?.driving) for (const o of items) if (hyp(o.x - c.x, o.z - c.z) < 2.2 && simT - (o.ask || -9) > 0.7) { o.ask = simT; act('found', o.id); }
    if (!rival) return; if (simT < st.go) { const n = Math.ceil(st.go - simT); if (n < st.said) { st.said = n; w.say(String(n)); w.beep(0.3, 520); } car.v = 0; return; } if (st.said !== 0) { st.said = 0; w.say(L(UI.start)); w.beep(0.5, 900); }
    drive(dt, rival.want || 0); st.d = hyp(rival.x - c.x, rival.z - c.z); if (q.k === 'race') { st.lead = rival.s - mine(); if (hyp(c.x - st.x, c.z - st.z) < 24 && simT - (st.ask || -9) > 0.5) { st.ask = simT; act('arrive'); } }
  }
  function pair(d) { if (guest()) drop(); duo = { ...d, turn: -1, hop: null, mk: '' }; hop = 0; pubKey = ''; pathTurn = -1; votes = [-1, -1]; if (d.role === 'guest' && cur) { clean(); cur = null; } boxKey = ''; draw(); w.changed?.(); }
  function unpair() { if (!duo) return; if (guest()) drop(); duo = null; votes = [-1, -1]; if (st) st.wait = 0; boxKey = ''; draw(); w.changed?.(); }
  function frame() { items.forEach((o, i) => { o.g.position.set(o.x - O.x, w.surface(o.x, o.z, p().y + 4) + 1, o.z - O.z); o.g.children[0].rotation.y = simT * 2 + i; o.g.children[0].position.y = Math.sin(simT * 2.4 + i) * 0.15; }); }
  const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
  function goal() { // строка цели для экрана
    if (!cur || !st || talk) return ''; const q = st.q; if (!q.goal) return ''; let s = L(q.goal); if (guest() && q.k === 'go' && isCargo(q, st)) s = `${L(UI.cargo)}: ${s}`; if (st.wait) s += ` · ${L((st.wait === 1) !== guest() ? UI.waitMate : UI.waitYou)}`; if (st.max) s += ` · ⏱ ${mmss(st.max - st.t)}`; if (q.bumps != null) s += ` · ${L(UI.knocks)} ${st.knocks}/${q.bumps}`; if (q.slow) s += ` · ${L(UI.slow)} ${q.slow} ${L(UI.kmh)}${st.bad > 0 ? ' · ' + L(UI.fast) : ''}`; if (q.k === 'catch' && st.d != null) s += ` · ${Math.round(st.d)} m · ${L(UI.close)} ${st.knocks}/${q.hold}`;
    if (q.k === 'find' && items.length) { const c = p(), n = Math.min(...items.map((o) => hyp(o.x - c.x, o.z - c.z))); s += ` · ${st.total - items.length}/${st.total} · ${Math.round(n)} m${player.inCar ? ' · ' + L(UI.walk) : ''}`; } if (q.k === 'tail' && st.d != null) s += ` · ${Math.round(st.d)} m${st.d > 110 ? ' · ' + L(UI.far) : st.d < 14 ? ' · ' + L(UI.near) : ''}`; if (q.k === 'race' && st.lead != null) s += ` · ${st.lead > 0 ? '−' : '+'}${Math.abs(Math.round(st.lead))} m`; return s;
  }
  const speak = () => { const l = talk?.l?.[talk.i]; if (l) w.voice.say(l[0], L(l.slice(1)), 'story'); else if (talk?.choice) w.voice.say(talk.choice.who, L(talk.choice.q), 'story'); };
  function draw() { // окно разговора; текст наш, но всё равно только через textContent
    const b = w.box, k = JSON.stringify([!!talk, talk?.i, talk?.fail, !!talk?.choice, step, w.lang(), votes, !!duo]); if (k === boxKey) return; boxKey = k; b.hidden = !talk; b.replaceChildren(); if (!talk) { spoke = ''; w.voice.stop('story'); return; }
    const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }, btn = (x, v, c) => { const e = el('button', c, x); e.type = 'button'; e.dataset.say = v; return e; }, line = talk.l?.[talk.i], who = WHO[line?.[0] || talk.choice?.who] || null;
    if (who) { const f = el('i', 'face', L(who.n)[0]); f.style.background = who.c; b.append(f); } const m = el('div', 'txt'); if (who) { const h = el('b', '', L(who.n)); if (L(who.role)) h.append(el('small', '', ' · ' + L(who.role))); m.append(h); } m.append(el('p', '', talk.fail ? L(UI[talk.fail]) : talk.choice ? L(talk.choice.q) : L(line.slice(1)))); b.append(m); const r = el('div', 'btns');
    if (talk.fail) r.append(btn(L(UI.retry), 'ok'), btn(L(UI.quit), 'quit', 'secondary')); else if (talk.choice) { talk.choice.o.forEach((o, i) => r.append(btn(`${L(o[0])}${duo && votes[0] === i ? ' ✓' : ''}${duo && votes[1] === i ? ` · ${duo.mate.handle}` : ''}`, String(i), i ? 'secondary' : ''))); if (duo) m.append(el('small', '', L(UI.both))); } else r.append(btn(L(UI.next), 'ok')); b.append(r);
    const mute = el('button', 'mute', w.voice.on ? '🔊' : '🔇'); mute.type = 'button'; mute.dataset.b = 'heroes'; mute.setAttribute('aria-label', L(UI.voices)); mute.setAttribute('aria-pressed', String(w.voice.on)); b.append(mute);
    const key = [turn, step, talk.i, !!talk.choice, talk.fail, w.lang()].join(); if (key !== spoke) { spoke = key; if (talk.fail) w.voice.stop('story'); else speak(); } // голос друга при выборе перерисовывает окно, но реплику не повторяет
  }
  return {
    voices() { boxKey = ''; draw(); if (w.voice.on) speak(); }, start, stop, answer, train, tick, frame, goal, get on() { return !!cur; }, get talking() { return !!talk; }, hold: () => !!cur && (!!talk || (!!rival && simT < (st?.go || 0))), get racing() { return !!rival; }, get rival() { return rival; }, points: () => items.map((o) => [o.x, o.z]).concat(rival ? [[rival.x, rival.z]] : []),
    get far() { if (st?.far) return L(UI.train); if (!guest() || !cur) return ''; const m = mate(), c = p(); return m && !m.driving && hyp(m.x - c.x, m.z - c.z) > 1000 ? L(UI.tomate) : ''; }, pair, unpair, apply, act: onAct, get duo() { return duo && { role: duo.role, mate: duo.mate }; }, enter() { if (!talk) return false; if (!talk.choice && !talk.fail) answer('ok'); return true; },
    list: () => MISSIONS.map((m) => ({ id: m.id, chapter: m.ch ? L(m.ch) : '', title: L(m.t), pay: m.pay, done: S.done.includes(m.id), open: open(m) && !guest(), now: cur === m })), get data() { return S; }, state: () => ({ id: cur?.id, step, kind: st?.q.k, ready: !!st?.ready, x: st?.x, z: st?.z, far: !!st?.far, items: items.map((o) => [o.x, o.z]), fail: talk?.fail || null, choice: !!talk?.choice }),
    moved() { if (!guest() && cur && !st?.far && (st?.q.k !== 'go' || isCargo(st.q, st)) && !talk && st) fail(st.q.k === 'tail' ? (st.q.foe ? 'f_lostb' : 'f_lost') : st.q.k === 'catch' ? 'f_gone' : 'f_time'); }, dispose() { clean(); [gem, gemM, postG, postM].forEach((q) => q.dispose()); },
  };
}
