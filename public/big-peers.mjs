// «Большая карта» вместе: другие игроки (персонаж, машина, имя, реплики), поездка пассажиром у друга, уличные гонки.
// На сервер уходит только место в игре, облик и машина; настоящее местоположение сюда не попадает.
import * as THREE from './vendor/three/three.module.min.js';
import { createCharacter, tagSprite } from './world.mjs';
import { heroPerson } from './big-people.mjs';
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
  function leave(id) { const s = peers.get(id); if (!s) return; if (ride?.id === id) out(t('Друг уехал — вы вышли')); if (follow === id) follow = null; scene.remove(s.g); if (s.car) scene.remove(s.car); free(s.tag); if (s.bubble) free(s.bubble); s.char?.mixer.stopAllAction(); peers.delete(id); }
  async function join(p) {
    leave(p.id); const s = { id: p.id, handle: p.handle, g: new THREE.Group(), x: p.x, y: p.y, z: p.z, tx: p.x, ty: p.y, tz: p.z, yaw: p.yaw || 0, tyaw: p.yaw || 0, anim: p.anim || 'idle', inCar: !!p.car, v: p.v || 0, cc: p.cc, ck: p.ck, ride: p.ride || null, ins: !!p.ins, at: simT }; peers.set(p.id, s); scene.add(s.g);
    s.tag = tagSprite(p.handle); s.tag.scale.multiplyScalar(1.9); s.g.add(s.tag);
    try { const c = await heroPerson(p.body, p.cfg || {}).catch(() => createCharacter(p.body, p.cfg || {})); if (peers.get(p.id) !== s) return; c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); s.char = c; s.g.add(c.group); c.play('idle', 0); } catch {}
  }
  function moved(id, d) {
    const s = peers.get(id); if (!s) return; if (hyp(d.x - s.tx, d.z - s.tz) > 150) { if (ride === s) out(t('Друг перенёсся — вы вышли')); s.x = d.x; s.y = d.y; s.z = d.z; }
    Object.assign(s, { tx: d.x, ty: d.y, tz: d.z, tyaw: d.yaw, anim: d.anim, inCar: !!d.car, ins: !!d.ins, v: d.v || 0, at: simT }); if (d.ride !== s.ride) { if (d.ride === meId && d.ride) w.say(`🚗 ${s.handle} ${t('едет с вами')}`); s.ride = d.ride || null; }
    if ((d.cc && d.cc !== s.cc) || (d.ck && d.ck !== s.ck)) { s.cc = d.cc || s.cc; s.ck = d.ck || s.ck; if (s.car) { scene.remove(s.car); s.car = null; } }
    if (ride === s && !s.inCar) out(t('Друг вышел из машины'));
  }
  // ---- пассажиром у друга ----
  const nearCar = () => { let b = null, bd = 6; if (player.inCar || ride) return null; for (const s of peers.values()) if (s.inCar && Math.abs(s.v) < 3) { const d = hyp(s.x - player.x, s.z - player.z); if (d < bd) { bd = d; b = s; } } return b; };
  function sit(id) { const s = id ? peers.get(id) : nearCar(); if (!s || !s.inCar || player.inCar || hyp(s.x - player.x, s.z - player.z) > 8) return false; ride = s; w.me.group.visible = false; w.camDist(9); w.say(`🚗 ${t('Вы в машине у')} ${s.handle}. ${t('G — выйти')}`); w.changed(); return true; }
  function out(msg) { const s = ride; if (!s) return; ride = null; player.x = s.x + Math.cos(s.yaw) * 2.1; player.z = s.z - Math.sin(s.yaw) * 2.1; player.y = w.surface(player.x, player.z, s.y + 1); player.yaw = s.yaw; w.collide(player, 0.4, player.y); w.me.group.visible = true; w.camDist(6); w.say(msg || t('Вы вышли из машины')); w.changed(); }
  function tick(dt) {
    simT += dt; const p = player.inCar ? car : player, f = 1 - Math.exp(-dt * 9);
    for (const s of peers.values()) {
      const age = Math.min(0.35, simT - s.at), k = s.inCar ? s.v * age : 0, gx = s.tx + Math.sin(s.tyaw) * k, gz = s.tz + Math.cos(s.tyaw) * k; // между посылками машина едет дальше сама
      const ox = s.x, oz = s.z; s.x += (gx - s.x) * f; s.z += (gz - s.z) * f; s.y += (s.ty - s.y) * f; s.yaw += angDiff(s.tyaw, s.yaw) * f; const d = s.d = hyp(s.x - p.x, s.z - p.z), vis = d < w.far(); s.g.visible = vis; if (s.car) s.car.visible = vis && s.inCar; if (!vis) continue;
      s.g.position.set(s.x - O.x, d < 400 ? Math.max(s.y - 0.6, Math.min(s.y + 0.6, w.surface(s.x, s.z, s.y + 0.5))) : s.y, s.z - O.z);
      if (s.inCar) {
        if (!s.car) { s.car = s.ck === 'formula' ? makeBolid(s.cc) : makeAuto(s.ck || 'lochin', s.cc || '#64748b'); s.car.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(s.car); }
        s.car.position.copy(s.g.position); s.car.position.y += 0.08; s.car.rotation.y = s.yaw; const ud = s.car.userData; for (const q of ud.wheels || []) q.rotation.x += hyp(s.x - ox, s.z - oz) / ud.wheelR;
      }
      if (s.guardT && simT > s.guardT) { s.guardT = 0; s.char?.guard?.(false); }
      if (s.char) { s.char.group.visible = !s.inCar && !s.ride && !s.ins; if (s.char.group.visible) { s.char.group.rotation.y = s.yaw; s.char.play(simT < (s.until || 0) ? s.emote : s.anim, 0.2); if (d < 160) s.char.mixer.update(dt); } }
      s.tag.position.y = s.inCar ? 2.2 : s.ride ? 2.75 : 2.15; s.tag.visible = !s.bubble; const big = Math.max(1, Math.min(9, d / 45)); if (s.big !== big) { s.tag.scale.multiplyScalar(big / (s.big || 1)); s.big = big; }
      if (s.bubble && simT > s.bubbleT) { s.g.remove(s.bubble); free(s.bubble); s.bubble = null; }
    }
    if (mine.bubble) { const h = player.inCar ? car : player; mine.bubble.position.set(h.x - O.x, h.y + 2.5, h.z - O.z); if (simT > mine.until) { scene.remove(mine.bubble); free(mine.bubble); mine.bubble = null; } }
    if (ride) { player.x = ride.x; player.y = ride.g.position.y; player.z = ride.z; player.yaw = ride.yaw; player.vy = 0; }
    if (move) { const P = player.inCar ? car : player, a = player.inCar || ride ? 'idle' : player.anim || 'idle', key = `${P.x.toFixed(1)},${P.z.toFixed(1)},${P.yaw.toFixed(2)},${a},${player.inCar},${ride?.id},${w.inside?.()}`; if ((key !== last.key && simT - last.t > 0.1) || simT - last.t > 2) { last = { t: simT, key }; const ud = w.carG().userData; move({ x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), yaw: +angDiff(P.yaw, 0).toFixed(2), anim: a, car: player.inCar ? 1 : 0, v: +(player.inCar ? car.v : 0).toFixed(1), cc: ud.paint, ck: ud.auto, ride: ride?.id || null, ins: w.inside?.() ? 1 : 0 }); } }
    if (follow && (followT -= dt) < 0) { followT = 6; const s = peers.get(follow); if (s && s.d > 60 && hyp(s.x - s.fx, s.z - s.fz) > 90) { s.fx = s.x; s.fz = s.z; w.route(s.x, s.z, s.handle); } }
    tickRace(dt);
  }
  const showSay = (s, text) => { const b = tagSprite(text, { bubble: true }); b.scale.multiplyScalar(1.7); b.center.set(0.5, 0); return b; };

  // ---- гонка по улицам: все едут по одному пути, отметки и время проверяет сервер ----
  let race = null; const beams = new THREE.Group(), bg = new THREE.CylinderGeometry(7, 7, 34, 28, 1, true).translate(0, 17, 0), bm = [0.32, 0.14].map((o) => new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, fog: false })), pil = bm.map((m) => new THREE.Mesh(bg, m)); beams.add(...pil); beams.visible = false; scene.add(beams);
  const slotAt = (r, n) => { const [a, b] = r.pts, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), k = -6.5 * Math.floor(n / 2) - 1, s = n % 2 ? 1.7 : -1.7; return { x: a[0] + Math.sin(yaw) * k + Math.cos(yaw) * s, z: a[1] + Math.cos(yaw) * k - Math.sin(yaw) * s, yaw }; };
  async function grid(r) { // встать на своё место у старта; далеко — перенестись
    if (ride) out(); const s = slotAt(r, r.slot); if (!player.inCar || hyp(car.x - s.x, car.z - s.z) > 300) await w.teleport(r.pts[0][0], r.pts[0][1], 4000, s.yaw); if (race !== r) return; player.inCar = true; w.me.group.visible = false; Object.assign(car, { x: s.x, z: s.z, yaw: s.yaw, v: 0, steer: 0, vy: 0 }); car.y = w.surface(s.x, s.z, 1e4) + 0.1; w.navRaw(r.pts, t('Финиш') + (r.title ? ': ' + r.title : '')); r.ready = true;
  }
  function raceSet(v, slot, send) { // v — что прислал сервер
    if (!race || race.id !== v.id) { if (!v.pts) return; race = { id: v.id, pts: v.pts, marks: v.marks, title: v.title || '', n: 0, state: '', slot, send, go: 0, ready: false }; grid(race).catch(() => {}); w.say(`🏁 ${t('Гонка')}: ${race.title}`); }
    race.slot = slot; race.players = v.players; if (v.state === 'count' && race.state !== 'count') { race.go = simT + v.in / 1000; race.said = 9; grid(race).catch(() => {}); } if (v.state === 'run' && !race.go) race.go = simT; if (v.state === 'done' && race.state !== 'done') { const m = v.players.find((q) => q.slot === slot); finish(m, v.players.length); return; } race.state = v.state;
  }
  function finish(m, of) { if (m?.fin && !race.paid) { race.paid = true; const km = race.len / 1000, prize = Math.round(km * 12 + (of > 1 ? [0, 150, 80, 40][m.place] || 0 : 0)); w.rules.earn(prize); w.say(`🏁 ${m.place} ${t('место из')} ${of} · ${m.fin.toFixed(1)} ${t('с')} · +${som(prize, t)}`); } raceEnd(); }
  function raceEnd() { if (!race) return; race = null; beams.visible = false; w.stopNav(); w.changed(); }
  function tickRace() {
    if (!race) return; const r = race; r.len ??= r.pts.reduce((l, q, i) => l + (i ? hyp(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0), 0);
    if (r.go && simT < r.go) { const c = Math.ceil(r.go - simT); if (c !== r.said) { r.said = c; w.say(String(c)); w.beep(0.3, 520); } car.v = 0; } else if (r.go && r.said !== 0) { r.said = 0; w.say(t('Старт!')); w.beep(0.5, 900); }
    const next = r.marks[r.n]; beams.visible = next != null; if (next == null) return; const q = r.pts[next], q2 = r.pts[r.marks[r.n + 1]]; pil[0].position.set(q[0] - O.x, w.surface(q[0], q[1], car.y + 4), q[1] - O.z); pil[1].visible = !!q2; if (q2) pil[1].position.set(q2[0] - O.x, w.surface(q2[0], q2[1], car.y + 4), q2[1] - O.z);
    if (r.go && simT >= r.go && player.inCar && hyp(car.x - q[0], car.z - q[1]) < 18) { r.n++; w.beep(0.25, 1200); r.send(r.n); if (r.n >= r.marks.length) w.say(t('Финиш! Ждём остальных…')); }
  }
  return {
    peers, tick, join, leave, moved, sit, out: () => out(), nearCar, clear() { for (const id of [...peers.keys()]) leave(id); }, get ride() { return ride; }, get race() { return race; }, raceSet, raceEnd,
    mate(id) { const s = peers.get(id); return s ? { x: s.tx, z: s.tz, v: s.v, car: s.inCar, withMe: !!meId && s.ride === meId, driving: ride === s } : null; },
    hold: () => !!race && race.state === 'count' && simT < race.go, setMe(id) { meId = id; last.t = -9; },
    onMove(cb) { move = cb; last.t = -9; }, onEmote(cb) { emote = cb; }, sendEmote(k) { emote?.(k); },
    say(id, text) { if (id === 'me') { if (mine.bubble) { scene.remove(mine.bubble); free(mine.bubble); } mine.bubble = showSay(null, text); mine.until = simT + 6; scene.add(mine.bubble); return; } const s = peers.get(id); if (!s) return; if (s.bubble) { s.g.remove(s.bubble); free(s.bubble); } s.bubble = showSay(s, text); s.bubble.position.y = s.inCar ? 2.3 : 2.2; s.bubbleT = simT + 6; s.g.add(s.bubble); },
    emote(id, k) { const s = peers.get(id); if (!s) return; if (k === 'horn') { if (s.d < 250) w.beep(0.35 * Math.max(0.1, 1 - s.d / 250), 380); return; } if (k === 'punch' || k === 'kick') { s.char?.strike?.(k === 'kick' ? 'kick' : ['jab', 'cross', 'hook'][Math.floor(Math.random() * 3)]); s.guardT = simT + 3; return; } if (k === 'greet') k = 'wave'; s.emote = k; s.until = simT + 2.5; },
    list: () => [...peers.values()].map((s) => ({ id: s.id, handle: s.handle, x: s.x, z: s.z, car: s.inCar, ride: s.ride, ins: s.ins, yaw: s.yaw, dist: Math.round(hyp(s.x - (player.inCar ? car.x : player.x), s.z - (player.inCar ? car.z : player.z))) })),
    follow(id) { const s = peers.get(id); if (!s) return false; follow = id; s.fx = s.x; s.fz = s.z; followT = 6; w.route(s.x, s.z, s.handle); return true; }, unfollow() { follow = null; }, get following() { return follow; },
    async meet(id) { const s = peers.get(id); if (!s) return false; if (ride) out(); const ok = await w.teleport(s.tx, s.tz, 30000); if (ok) w.say(`🤝 ${t('Вы рядом с')} ${s.handle}`); return ok; },
    dispose() { for (const id of [...peers.keys()]) leave(id); bg.dispose(); bm.forEach((m) => m.dispose()); if (mine.bubble) free(mine.bubble); },
  };
}
