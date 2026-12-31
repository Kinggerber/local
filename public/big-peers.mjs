// «Большая карта» вместе: другие игроки (персонаж, машина, имя, реплики), поездка пассажиром у друга, уличные гонки.
// На сервер уходит только место в игре, облик и машина; настоящее местоположение сюда не попадает.
import * as THREE from './vendor/three/three.module.min.js';
import { createCharacter, tagSprite } from './world.mjs';
import { heroPerson } from './big-people.mjs';
import { readWear } from './big-wear.mjs';
import { som } from './money.mjs';
import { makeAuto } from './autos.mjs';
import { makeBolid } from './formula-car.mjs';

const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), hyp = Math.hypot;
// отметки гонки: точка пути каждые ~200 м и финиш (сервер считает так же)
export function raceMarks(pts) { const m = []; let l = 0; for (let i = 1; i < pts.length; i++) { l += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (l >= 200 && i < pts.length - 1) { m.push(i); l = 0; } } m.push(pts.length - 1); return m; }
export const thin = (pts, max = 380) => { let gap = 10, out = pts; do { const q = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) if (hyp(pts[i][0] - q[q.length - 1][0], pts[i][1] - q[q.length - 1][1]) >= gap) q.push(pts[i]); q.push(pts[pts.length - 1]); out = q; gap *= 1.4; } while (out.length > max); return out.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]); };

// w: { scene, O, player, car, me, carG(), surface, teleport, say, t, collide, rules, navRaw(pts, title), stopNav, route, far(), camDist(n), beep(vol), changed() }
export function createPeers(w) {
  const { scene, O, player, car, t } = w, peers = new Map(), mine = { bubble: null, until: 0 };
  let simT = 0, meId = null, move = null, emote = null, last = { t: -9, key: '' }, ride = null, follow = null, followT = 0;
  const free = (o) => { o.material?.map?.dispose(); o.material?.dispose(); };
  function leave(id) { const s = peers.get(id); if (!s) return; if (ride?.id === id) out(t('Друг уехал — вы вышли')); if (follow === id) follow = null; scene.remove(s.g); if (s.car) scene.remove(s.car); w.air?.()?.guest({ id: s.id }, 0, false); w.boats?.()?.sink(s); free(s.tag); if (s.bubble) free(s.bubble); s.char?.mixer.stopAllAction(); peers.delete(id); }
  async function join(p) {
    leave(p.id); const s = { id: p.id, handle: p.handle, g: new THREE.Group(), x: p.x, y: p.y, z: p.z, tx: p.x, ty: p.y, tz: p.z, yaw: p.yaw || 0, tyaw: p.yaw || 0, anim: p.anim || 'idle', inCar: !!p.car, v: p.v || 0, cc: p.cc, ck: p.ck, bt: p.bt || '', ak: p.ak || '', ap: p.ap || 0, ar: p.ar || 0, ride: p.ride || null, ins: !!p.ins, wr: p.wr || '', at: simT }; peers.set(p.id, s); scene.add(s.g);
    s.tag = tagSprite(p.handle); s.tag.scale.multiplyScalar(1.9); s.g.add(s.tag);
    try { const c = await heroPerson(p.body, p.cfg || {}).catch(() => createCharacter(p.body, p.cfg || {})); if (peers.get(p.id) !== s) return; c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); s.char = c; s.g.add(c.group); c.play('idle', 0); clothe(s); } catch {}
  }
  // купленная одежда друга; пляжное видно только на самом пляже
  function clothe(s) { const c = s.char, sea = !!w.beach?.(s.tx, s.tz), key = `${s.wr}|${sea}`; if (!c?.dress || s.wk === key || (!s.wr && !s.wk)) return; s.wk = key; c.dress(readWear(s.wr, c, sea)); c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
  function moved(id, d) {
    const s = peers.get(id); if (!s) return; if (hyp(d.x - s.tx, d.z - s.tz) > 150) { if (ride === s) out(t('Друг перенёсся — вы вышли')); s.x = d.x; s.y = d.y; s.z = d.z; }
    Object.assign(s, { tx: d.x, ty: d.y, tz: d.z, tyaw: d.yaw, anim: d.anim, inCar: !!d.car, bt: d.bt || '', ak: d.ak || '', ap: d.ap || 0, ar: d.ar || 0, ins: !!d.ins, v: d.v || 0, wr: d.wr ?? s.wr, at: simT }); clothe(s); if (d.ride !== s.ride) { if (d.ride === meId && d.ride) w.say(`🚗 ${s.handle} ${t('едет с вами')}`); s.ride = d.ride || null; }
    if ((d.cc && d.cc !== s.cc) || (d.ck && d.ck !== s.ck)) { s.cc = d.cc || s.cc; s.ck = d.ck || s.ck; if (s.car) { scene.remove(s.car); s.car = null; } }
    if (ride === s && !s.inCar && !s.bt && !s.ak) out(t(s.wasBoat ? 'Друг сошёл на берег' : 'Друг вышел из машины')); s.wasBoat = !!s.bt;
  }
  // ---- пассажиром у друга ----
  const riders = (id) => { const L = [...peers.values()].filter((s) => s.ride === id).map((s) => s.id); if (ride?.id === id) L.push(meId || ''); return L.sort(); };
  const nearCar = () => { let b = null, bd = 10; if (player.inCar || ride || w.boats?.()?.on || w.air?.()?.on) return null; for (const s of peers.values()) if ((s.inCar || (s.ak && riders(s.id).length < w.air().seats(s.ak)) || (s.bt && riders(s.id).length < w.boats().seats(s.bt))) && Math.abs(s.v) < 3) { const d = hyp(s.x - player.x, s.z - player.z); if (d < bd && d < (s.bt || s.ak ? 10 : 6)) { bd = d; b = s; } } return b; };
  function sit(id) { const s = id ? peers.get(id) : nearCar(); if (!s || !(s.inCar || w.air?.()?.seats(s.ak) || w.boats?.()?.seats(s.bt)) || player.inCar || hyp(s.x - player.x, s.z - player.z) > (s.bt || s.ak ? 11 : 8)) return false; ride = s; w.me.group.visible = !!s.bt; w.camDist(s.ak ? 22 : 9); w.say(`${s.ak ? '🚁' : s.bt ? '🚤' : '🚗'} ${t(s.ak ? 'Вы летите с' : s.bt ? 'Вы в лодке у' : 'Вы в машине у')} ${s.handle}. ${t('G — выйти')}`); w.changed(); return true; }
  function out(msg, soft) { const s = ride; if (!s) return; if (s.ak && soft && s.y > w.surface(s.x, s.z, s.y) + 1.5) return w.say(t('Дождитесь посадки')); const off = s.ak ? 4.6 : 2.1; if (s.bt || s.fl) { const P = w.boats().ashore(s.x, s.z, !soft); if (!P && soft) return w.say(t('Подойдите к причалу или к берегу')); ride = null; if (P) Object.assign(player, { x: P[0], z: P[1], y: P[2] }); Object.assign(player, { yaw: s.yaw, vy: 0, anim: 'idle' }); w.me.group.rotation.set(0, player.yaw, 0); w.camDist(6); w.say(msg || t('Вы на берегу')); w.changed(); return; } ride = null; player.x = s.x + Math.cos(s.yaw) * off; player.z = s.z - Math.sin(s.yaw) * off; player.y = w.surface(player.x, player.z, s.y + 1); player.yaw = s.yaw; w.collide(player, 0.4, player.y); w.me.group.visible = true; w.camDist(6); w.say(msg || t('Вы вышли из машины')); w.changed(); }
  function tick(dt) {
    simT += dt; const p = player.inCar ? car : player, f = 1 - Math.exp(-dt * 9);
    for (const s of peers.values()) {
      const age = Math.min(0.35, simT - s.at), k = s.inCar || s.bt || s.ak ? s.v * age : 0, gx = s.tx + Math.sin(s.tyaw) * k, gz = s.tz + Math.cos(s.tyaw) * k; // между посылками машина едет дальше сама
      const ox = s.x, oz = s.z; s.x += (gx - s.x) * f; s.z += (gz - s.z) * f; s.y += (s.ty - s.y) * f; s.yaw += angDiff(s.tyaw, s.yaw) * f; const d = s.d = hyp(s.x - p.x, s.z - p.z), vis = d < (s.ak ? 7000 : w.far()); w.air?.()?.guest(s, dt, vis); s.g.visible = vis; if (s.car) s.car.visible = vis && s.inCar; if (!vis) { if (s.fl) w.boats().sink(s); continue; }
      const bo = w.boats?.(), wet = s.bt && bo ? bo.float(s, dt) : (s.fl && bo?.sink(s), null), host = s.ride && bo ? (s.ride === meId ? (bo.on ? 'me' : null) : peers.get(s.ride)?.bt ? peers.get(s.ride) : null) : null;
      s.g.position.set(s.x - O.x, d < 400 && !wet && !host && !s.ak ? Math.max(s.y - 0.6, Math.min(s.y + 0.6, w.surface(s.x, s.z, s.y + 0.5))) : s.y, s.z - O.z);
      if (s.inCar) {
        if (!s.car) { s.car = s.ck === 'formula' ? makeBolid(s.cc) : makeAuto(s.ck || 'lochin', s.cc || '#64748b'); s.car.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(s.car); }
        s.car.position.copy(s.g.position); s.car.position.y += 0.08; s.car.rotation.y = s.yaw; const ud = s.car.userData; for (const q of ud.wheels || []) q.rotation.x += hyp(s.x - ox, s.z - oz) / ud.wheelR;
      }
      if (s.guardT && simT > s.guardT) { s.guardT = 0; s.char?.guard?.(false); }
      if (s.char) { const G = s.char.group; let sat = null; if (wet || host) { sat = bo.sitIn(G, wet ? s : host === 'me' ? null : host, wet ? -1 : riders(s.ride).indexOf(s.id)); if (sat) { G.position.sub(s.g.position); s.anim = 'sit'; } s.sat = true; } else if (s.sat) { s.sat = false; G.position.set(0, 0, 0); G.rotation.set(0, s.yaw, 0); }
        s.char.group.visible = !s.inCar && !s.ak && (!s.ride || !!sat) && !s.ins; if (s.char.group.visible) { if (!sat) s.char.group.rotation.y = s.yaw; s.char.play(sat ? 'sit' : simT < (s.until || 0) ? s.emote : s.anim, 0.2); if (d < 160) s.char.mixer.update(dt); } }
      s.tag.position.y = s.ak ? 5.2 : s.inCar ? 2.2 : s.ride ? 2.75 : 2.15; s.tag.visible = !s.bubble; const big = Math.max(1, Math.min(s.ak ? 60 : 9, d / 45)); if (s.big !== big) { s.tag.scale.multiplyScalar(big / (s.big || 1)); s.big = big; }
      if (s.bubble && simT > s.bubbleT) { s.g.remove(s.bubble); free(s.bubble); s.bubble = null; }
    }
    if (mine.bubble) { const h = player.inCar ? car : player; mine.bubble.position.set(h.x - O.x, h.y + 2.5, h.z - O.z); if (simT > mine.until) { scene.remove(mine.bubble); free(mine.bubble); mine.bubble = null; } }
    if (ride?.bt) { const p = w.boats().sitIn(w.me.group, ride, riders(ride.id).indexOf(meId || '')); if (p) Object.assign(player, p); player.vy = 0; player.anim = 'sit'; w.me.play('sit', 0.2); w.me.mixer.update(dt); } else if (ride) { player.x = ride.x; player.y = ride.g.position.y; player.z = ride.z; player.yaw = ride.yaw; player.vy = 0; }
    if (move) { const on = w.boats?.()?.on, bt = on && !player.inCar ? on.B.id : '', ac = !player.inCar && w.air?.()?.me() || null, P = player.inCar ? car : ac ? ac.q : bt ? { ...on.q, y: on.Q.lv } : player, a = bt ? 'sit' : player.inCar || ride ? 'idle' : player.anim || 'idle', key = `${P.x.toFixed(1)},${P.z.toFixed(1)},${P.yaw.toFixed(2)},${a},${player.inCar},${ride?.id},${w.inside?.()},${w.wear?.()},${bt},${ac ? ac.ak + ac.ap.toFixed(2) + ac.ar.toFixed(2) + P.y.toFixed(1) : ''}`; if ((key !== last.key && simT - last.t > 0.1) || simT - last.t > 2) { last = { t: simT, key }; const ud = w.carG().userData; move({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), yaw: +angDiff(P.yaw, 0).toFixed(2), anim: a, car: player.inCar ? 1 : 0, v: +(player.inCar ? car.v : bt || ac ? P.v : 0).toFixed(1), bt, ak: ac?.ak || '', ap: +(ac?.ap || 0).toFixed(2), ar: +(ac?.ar || 0).toFixed(2), cc: ud.paint, ck: ud.auto, ride: ride?.id || null, ins: w.inside?.() ? 1 : 0, wr: w.wear?.() || '' }); } }
    if (follow && (followT -= dt) < 0) { followT = 6; const s = peers.get(follow); if (s && s.d > 60 && hyp(s.x - s.fx, s.z - s.fz) > 90) { s.fx = s.x; s.fz = s.z; w.route(s.x, s.z, s.handle); } }
    tickRace(dt);
  }
  const showSay = (s, text) => { const b = tagSprite(text, { bubble: true }); b.scale.multiplyScalar(1.7); b.center.set(0.5, 0); return b; };

  // ---- гонка по улицам: все едут по одному пути, отметки и время проверяет сервер ----
  let race = null; const beams = new THREE.Group(), bg = new THREE.CylinderGeometry(7, 7, 34, 28, 1, true).translate(0, 17, 0), bm = [0.32, 0.14].map((o) => new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, fog: false })), pil = bm.map((m) => new THREE.Mesh(bg, m)); beams.add(...pil); beams.visible = false; scene.add(beams);
  const slotAt = (r, n) => { const [a, b] = r.pts, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), k = -6.5 * Math.floor(n / 2) - 1, s = n % 2 ? 1.7 : -1.7; return { x: a[0] + Math.sin(yaw) * k + Math.cos(yaw) * s, z: a[1] + Math.cos(yaw) * k - Math.sin(yaw) * s, yaw }; };
  async function grid(r) { // встать на своё место у старта; далеко — перенестись
    if (ride) out(); if (r.boat) { const [x, z] = r.pts[0], bo = () => w.boats?.(); if (!bo()?.pierBy(x, z, 400)) { await w.teleport(x, z, 4000); for (let i = 0; i < 100 && race === r && !bo()?.pierBy(x, z, 400); i++) await new Promise((q) => setTimeout(q, 200)); } if (race !== r) return; player.inCar = false; if (bo().lineUp(r.boat, r.pts, r.slot)) r.ready = true; else w.say(t('Причал не загрузился — выйдите из заезда и попробуйте ещё раз')); return; }
    const s = slotAt(r, r.slot); if (!player.inCar || hyp(car.x - s.x, car.z - s.z) > 300) await w.teleport(r.pts[0][0], r.pts[0][1], 4000, s.yaw); if (race !== r) return; w.boats?.()?.quit(); player.inCar = true; w.me.group.visible = false; Object.assign(car, { x: s.x, z: s.z, yaw: s.yaw, v: 0, steer: 0, vy: 0 }); car.y = w.surface(s.x, s.z, 1e4) + 0.1; w.navRaw(r.pts, t('Финиш') + (r.title ? ': ' + r.title : '')); r.ready = true;
  }
  function raceSet(v, slot, send) { // v — что прислал сервер
    if (!race || race.id !== v.id) { if (!v.pts) return; race = { id: v.id, pts: v.pts, marks: v.marks, title: v.title || '', boat: v.boat || null, n: 0, state: '', slot, send, go: 0, ready: false }; grid(race).catch(() => {}); w.say(`🏁 ${t('Гонка')}: ${race.title}`); }
    race.slot = slot; race.players = v.players; if (v.state === 'count' && race.state !== 'count') { race.go = simT + v.in / 1000; race.said = 9; grid(race).catch(() => {}); } if (v.state === 'run' && (!race.go || race.go > simT)) race.go = simT; if (v.state === 'done' && race.state !== 'done') { const m = v.players.find((q) => q.slot === slot); finish(m, v.players.length); return; } race.state = v.state;
  }
  function finish(m, of) { if (m?.fin && !race.paid) { race.paid = true; const km = race.len / 1000, prize = Math.round(km * 12 + (of > 1 ? [0, 150, 80, 40][m.place] || 0 : 0)); w.rules.earn(prize); w.say(`🏁 ${m.place} ${t('место из')} ${of} · ${m.fin.toFixed(1)} ${t('с')} · +${som(prize, t)}`); } raceEnd(); }
  function raceEnd() { if (!race) return; race = null; beams.visible = false; w.stopNav(); w.changed(); }
  function tickRace() {
    if (!race) return; const r = race; r.len ??= r.pts.reduce((l, q, i) => l + (i ? hyp(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0), 0);
    if (r.go && simT < r.go) { const c = Math.ceil(r.go - simT); if (c !== r.said) { r.said = c; w.say(String(c)); w.beep(0.3, 520); } if (!r.boat) car.v = 0; } else if (r.go && r.said !== 0) { r.said = 0; w.say(t('Старт!')); w.beep(0.5, 900); }
    const bq = r.boat ? w.boats?.()?.on : null, A = r.boat ? bq?.q : car, lv = bq?.Q.lv, Y = (x, z) => (r.boat ? lv ?? 0 : w.surface(x, z, car.y + 4)); if (!A) { beams.visible = false; return; } const next = r.marks[r.n]; beams.visible = next != null; if (next == null) return; const q = r.pts[next], q2 = r.pts[r.marks[r.n + 1]]; pil[0].position.set(q[0] - O.x, Y(q[0], q[1]), q[1] - O.z); pil[1].visible = !!q2; if (q2) pil[1].position.set(q2[0] - O.x, Y(q2[0], q2[1]), q2[1] - O.z);
    if (r.go && simT >= r.go && (r.boat || player.inCar) && hyp(A.x - q[0], A.z - q[1]) < (r.boat ? 14 : 18)) { r.n++; w.beep(0.25, 1200); r.send(r.n); if (r.n >= r.marks.length) w.say(t('Финиш! Ждём остальных…')); }
  }
  return {
    peers, tick, join, leave, moved, sit, out: () => out(), exit: () => out('', true), nearCar, clear() { for (const id of [...peers.keys()]) leave(id); }, get ride() { return ride; }, get race() { return race; }, raceSet, raceEnd,
    mate(id) { const s = peers.get(id); return s ? { x: s.tx, z: s.tz, v: s.v, car: s.inCar, withMe: !!meId && s.ride === meId, driving: ride === s } : null; },
    hold: () => !!race && race.state === 'count' && simT < race.go, setMe(id) { meId = id; last.t = -9; },
    onMove(cb) { move = cb; last.t = -9; }, onEmote(cb) { emote = cb; }, sendEmote(k) { emote?.(k); },
    say(id, text) { if (id === 'me') { if (mine.bubble) { scene.remove(mine.bubble); free(mine.bubble); } mine.bubble = showSay(null, text); mine.until = simT + 6; scene.add(mine.bubble); return; } const s = peers.get(id); if (!s) return; if (s.bubble) { s.g.remove(s.bubble); free(s.bubble); } s.bubble = showSay(s, text); s.bubble.position.y = s.inCar ? 2.3 : 2.2; s.bubbleT = simT + 6; s.g.add(s.bubble); },
    emote(id, k) { const s = peers.get(id); if (!s) return; if (k === 'horn') { if (s.d < 250) w.beep(0.35 * Math.max(0.1, 1 - s.d / 250), 380); return; } if (k === 'punch' || k === 'kick') { s.char?.strike?.(k === 'kick' ? 'kick' : ['jab', 'cross', 'hook'][Math.floor(Math.random() * 3)]); s.guardT = simT + 3; return; } if (k === 'greet') k = 'wave'; s.emote = k; s.until = simT + 2.5; },
    list: () => [...peers.values()].map((s) => ({ id: s.id, wr: s.wr, handle: s.handle, x: s.x, z: s.z, car: s.inCar, bt: s.bt, ak: s.ak, y: s.y, ride: s.ride, ins: s.ins, yaw: s.yaw, dist: Math.round(hyp(s.x - (player.inCar ? car.x : player.x), s.z - (player.inCar ? car.z : player.z))) })),
    follow(id) { const s = peers.get(id); if (!s) return false; follow = id; s.fx = s.x; s.fz = s.z; followT = 6; w.route(s.x, s.z, s.handle); return true; }, unfollow() { follow = null; }, get following() { return follow; },
    async meet(id) { const s = peers.get(id); if (!s) return false; if (ride) out(); const ok = await w.teleport(s.tx, s.tz, 30000); if (ok) w.say(`🤝 ${t('Вы рядом с')} ${s.handle}`); return ok; },
    dispose() { for (const id of [...peers.keys()]) leave(id); bg.dispose(); bm.forEach((m) => m.dispose()); if (mine.bubble) free(mine.bubble); },
  };
}
