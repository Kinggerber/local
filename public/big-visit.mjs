// В гости к друзьям на «Большой карте»: звонок в дверь, вход в дом друга с его мебелью, все внутри видят друг друга и разговаривают.
// Наружу уходит только вид дома в игре (размер, мебель, цвета) и место в комнате. Проверяет и пересылает homes.js на сервере.
import * as THREE from './vendor/three/three.module.min.js';
import { createCharacter, tagSprite } from './world.mjs';
import { heroPerson } from './big-people.mjs';
import { readWear } from './big-wear.mjs';
import { itemOf, SIZES, WALLS, FLOORS } from './big-home-plan.mjs';
const hyp = Math.hypot, turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** вид чужого дома: берём только то, что есть в каталоге */
export function lookOf(h) { const items = {}; for (const [k, id] of Object.entries(h?.items || {})) if (itemOf(id)?.slot === k) items[k] = id; return { items, wall: WALLS.some((q) => q[0] === h?.wall) ? h.wall : WALLS[0][0], floor: FLOORS.some((q) => q[0] === h?.floor) ? h.floor : 'wood' }; }

// w: { rooms, player, scene, O, H, t, say, beep, goHome(q, own, title), goOut(), place(x,z,yaw), pose(), anim(), surfaceTag }
export function createVisits(w) {
  const { t, rooms } = w, people = new Map(), doors = new Map(), signs = new Map(); let send = null, at = null, mine = false, home = null, posT = 0, last = '', knocks = [], simT = 0, busy = false, alive = true;
  const put = (d) => !!send?.({ type: 'world_home', ...d });
  const free = (s) => { s.material.map?.dispose(); s.material.dispose(); };
  function gone(id) { const s = people.get(id); if (!s) return; s.g.removeFromParent(); free(s.tag); if (s.b) free(s.b); s.c?.mixer.stopAllAction(); people.delete(id); }
  async function come(p) {
    gone(p.id); const s = { id: p.id, handle: p.handle, g: new THREE.Group(), x: p.x, z: p.z, tx: p.x, tz: p.z, yaw: p.yaw, ty: p.yaw, anim: p.anim, until: 0 }; people.set(p.id, s); s.tag = tagSprite(p.handle); s.tag.position.y = 2.02; s.tag.scale.multiplyScalar(0.62); s.g.add(s.tag);
    try { const c = await heroPerson(p.body, p.cfg || {}).catch(() => createCharacter(p.body, p.cfg || {})); if (people.get(p.id) !== s) return; c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); s.c = c; s.g.add(c.group); c.play('idle', 0); s.wr = ''; wear(p.id, p.wr); } catch { /* останется имя */ }
  }
  function wear(id, wr = '') { const s = people.get(id); if (!s?.c?.dress || s.wr === wr) return; s.wr = wr; s.c.dress(readWear(wr, s.c)); s.c.group.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
  function clear() { for (const id of [...people.keys()]) gone(id); }
  async function goIn(m) { // нас впустили: к двери друга, потом внутрь
    if (busy) return; busy = true; try { const q = { ...m.host }, far = hyp(w.player.x - q.x, w.player.z - q.z) > 12; if (rooms.on) w.goOut(); if (far || !w.ready()) await w.place(q.x, q.z, q.yaw); if (!alive) return; at = m.host; home = m.home; clear(); if (!w.goHome({ ...q, kind: m.home.kind, fl: m.home.fl }, lookOf(m.home), `${t('В гостях у')} ${q.handle}`)) { at = null; put({ op: 'leave' }); return; } posT = 0; last = ''; m.people.forEach(come); w.beep(0.3, 880); } finally { busy = false; }
  }
  function redraw() { const A = rooms.A, k = { x: A.x, z: A.z, yaw: A.yaw }, n = `${t('В гостях у')} ${at.handle}`, pl = rooms.place; w.stand(); rooms.leave(); rooms.enter({ ...pl, k: at.kind, title: n, icon: '🏠', own: lookOf(home) }, n); if (!rooms.hits(k.x, k.z)) Object.assign(A, k); }
  function onMsg(m) {
    if (m.op === 'in') return void goIn(m).catch(() => {}); if (m.op === 'hi') { come(m.who); w.say(`🏠 ${m.who.handle} ${t('у вас в гостях')}`); w.beep(0.3, 760); last = ''; return; }
    if (m.op === 'bye') { const s = people.get(m.id); if (s) w.say(`👋 ${s.handle} ${t('уходит домой')}`); return gone(m.id); }
    if (m.op === 'pos') { const s = people.get(m.id); if (s) Object.assign(s, { tx: m.x, tz: m.z, ty: m.yaw, anim: m.anim }); return; }
    if (m.op === 'knock') { knocks = [...knocks.filter((k) => k.id !== m.id), { id: m.id, handle: m.handle, t: simT }]; w.say(`🔔 ${m.handle} ${t('звонит в дверь')}`); w.beep(0.4, 990); setTimeout(() => alive && w.beep(0.4, 784), 260); return; }
    if (m.op === 'wait') return w.say(`🔔 ${t('Вы позвонили в дверь')}: ${m.handle}`); if (m.op === 'no') return w.say(`🚪 ${m.handle} ${t('сейчас не может вас принять')}`);
    if (m.op === 'off') { if (!at) return; const n = at.handle; at = null; if (rooms.own) w.goOut(); w.say(m.why === 'out' ? `👋 ${n} ${t('прощается с вами')}` : `👋 ${n} ${t('уходит из дома')}`); return; }
    if (m.op === 'look') { home = m.home; if (at && rooms.own) { at.kind = m.home.kind; redraw(); } return; }
    if (m.op === 'doors') { doors.clear(); m.doors.forEach((d) => doors.set(d.id, d)); } else if (m.op === 'door') doors.set(m.door.id, m.door); else if (m.op === 'gone') doors.delete(m.id);
  }
  const api = {
    onMsg, people, get doors() { return [...doors.values()]; }, get at() { return at; }, get hosting() { return mine; }, get knock() { knocks = knocks.filter((k) => simT - k.t < 40); return knocks[0] || null; },
    onSend(cb) { send = cb; }, reset() { doors.clear(); knocks = []; clear(); if (at) { at = null; if (rooms.own) w.goOut(); } if (mine) api.open(mine); }, // вошли на карту заново
    open(h) { mine = h; put({ op: 'open', home: h }); last = ''; }, // хозяин дома: друзья видят, что в окнах свет
    answer(yes) { const k = api.knock; if (!k) return false; knocks = knocks.filter((q) => q !== k); put({ op: yes ? 'let' : 'no', id: k.id }); return true; },
    ring(id) { if (rooms.own && !at) { w.say(t('Сначала выйдите на улицу')); return false; } return put({ op: 'knock', id }); }, out: (id) => put({ op: 'out', id }),
    left() { if (at) { at = null; put({ op: 'leave' }); } else if (mine) put({ op: 'close' }); mine = false; knocks = []; clear(); },
    say(id, text) { const s = people.get(id); if (!s) return false; if (s.b) { s.g.remove(s.b); free(s.b); } s.b = tagSprite(text, { bubble: true }); s.b.center.set(0.5, 0); s.b.scale.multiplyScalar(0.62); s.b.position.y = 1.98; s.bt = simT + 6; s.tag.visible = false; s.g.add(s.b); return true; },
    emote(id, k) { const s = people.get(id); if (!s) return false; s.emote = k === 'greet' ? 'wave' : k; s.until = simT + 2.5; return true; },
    near() { let b = null, bd = 4; for (const d of doors.values()) { const l = hyp(d.x - w.player.x, d.z - w.player.z); if (l < bd) { bd = l; b = d; } } return b; },
    tick(dt) {
      simT += dt; for (const [k, s] of signs) { const d = doors.get(k); if (!d || rooms.on || hyp(d.x - w.player.x, d.z - w.player.z) > 170) { w.scene.remove(s); free(s); signs.delete(k); } else s.position.set(d.x - w.O.x, w.H.at(d.x, d.z) + 2.75, d.z - w.O.z); }
      if (!rooms.on) for (const [k, d] of doors) if (!signs.has(k) && hyp(d.x - w.player.x, d.z - w.player.z) < 160) { const s = w.tag(`🏠 ${d.handle}`); s.scale.multiplyScalar(1.5); s.position.y = -99; w.scene.add(s); signs.set(k, s); }
      if (!rooms.own || (!at && !mine)) return; const A = rooms.A, sc = rooms.room.scene, f = 1 - Math.exp(-dt * 10);
      for (const s of people.values()) {
        if (s.g.parent !== sc) sc.add(s.g); s.x += (s.tx - s.x) * f; s.z += (s.tz - s.z) * f; s.yaw += turn(s.ty, s.yaw) * f; s.g.position.set(s.x, 0, s.z); if (s.b && simT > s.bt) { s.g.remove(s.b); free(s.b); s.b = null; s.tag.visible = true; }
        if (s.c) { s.c.group.rotation.y = s.yaw; s.c.play(simT < s.until ? s.emote : s.anim, 0.2); s.c.look && (hyp(A.x - s.x, A.z - s.z) < 5 ? s.c.look(A.x, 1.58, A.z) : s.c.look(null)); s.c.mixer.update(dt); }
      }
      if (people.size && (posT -= dt) < 0) { posT = 0.1; const d = { x: +A.x.toFixed(2), z: +A.z.toFixed(2), yaw: +turn(A.yaw, 0).toFixed(2), anim: w.anim() }, k = JSON.stringify(d); if (k !== last || (api.beat = (api.beat || 0) + 1) > 20) { api.beat = 0; last = k; put({ op: 'pos', ...d }); } }
    },
    wear, list: () => [...people.values()].map((s) => ({ id: s.id, wr: s.wr || '', handle: s.handle, x: s.x, z: s.z, anim: s.anim })),
    dispose() { alive = false; clear(); for (const s of signs.values()) { w.scene.remove(s); free(s); } signs.clear(); },
  }; return api;
}
