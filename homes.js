// Гости дома на «Большой карте»: кто дома, кто звонит в дверь, кого впустили и что передаётся внутри.
// Дом виден только взаимным друзьям, которые играют в той же комнате; войти можно по приглашению или после ответа хозяина.
// Сервер ничего не хранит: дом живёт, пока хозяин внутри. Передаются вид дома (размер, мебель, цвета) и место в игре.
const TTL = 10 * 60_000, KNOCK = 45_000, MAX_GUESTS = 6, R = 12;
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, Math.round(v * 100) / 100)) : 0);
const word = (v) => (typeof v === 'string' && /^#?[a-z0-9_]{1,16}$/i.test(v) ? v : '');
const ANIM = ['idle', 'walk', 'run', 'sit', 'wave'];
function cleanHome(h) {
  if (!h || typeof h !== 'object' || !['home1', 'home2', 'home3'].includes(h.kind)) return null;
  const items = {}; for (const [k, v] of Object.entries(h.items && typeof h.items === 'object' ? h.items : {}).slice(0, 16)) if (/^[a-z]{1,12}$/.test(k) && word(v)) items[k] = v;
  return { kind: h.kind, items, wall: word(h.wall), floor: word(h.floor), x: num(h.x, 1e6), z: num(h.z, 1e6), yaw: num(h.yaw, 10), fl: Math.max(0, Math.min(60, h.fl | 0)) };
}
const cleanPos = (p) => ({ x: num(p?.x, R), z: num(p?.z, R), yaw: num(p?.yaw, 10), anim: ANIM.includes(p?.anim) ? p.anim : 'idle' });

// send(uid, room, msg) — доставить участнику; sees(room, a, b) — видят ли друг друга и взаимные ли друзья; mates(room, uid) — друзья рядом в комнате
function createHomes({ send, sees, mates, now = Date.now }) {
  const homes = new Map(), at = new Map(), rate = new Map(); // хозяин → дом; гость → хозяин
  const out = (h, msg, except) => { for (const id of [h.host.id, ...h.guests.keys()]) if (id !== except) send(id, h.room, msg); };
  const door = (h) => ({ id: h.host.id, handle: h.host.handle, kind: h.home.kind, x: h.home.x, z: h.home.z, yaw: h.home.yaw, fl: h.home.fl });
  const who = (u) => ({ id: u.id, handle: u.handle, body: u.look?.body, cfg: u.look?.cfg, wr: u.look?.wr || '', x: 0, z: 2, yaw: Math.PI, anim: 'idle', ...u.pos });
  const calm = (uid) => { const t = now(), b = rate.get(uid) || { t, n: 40 }; b.n = Math.min(40, b.n + ((t - b.t) / 1000) * 25); b.t = t; rate.set(uid, b); if (b.n < 1) return false; b.n--; return true; };
  function close(uid) { const h = homes.get(uid); if (!h) return; homes.delete(uid); for (const g of h.guests.keys()) { at.delete(g); send(g, h.room, { type: 'world_home', op: 'off', why: 'gone' }); } for (const id of mates(h.room, uid)) send(id, h.room, { type: 'world_home', op: 'gone', id: uid }); }
  function quit(uid, why = null) { const hid = at.get(uid), h = homes.get(hid); at.delete(uid); if (!h) return; h.guests.delete(uid); out(h, { type: 'world_home', op: 'bye', id: uid }); if (why) send(uid, h.room, { type: 'world_home', op: 'off', why }); }
  function admit(h, user) {
    if (h.guests.size >= MAX_GUESTS) return 'В доме уже много гостей'; if (at.get(user.id) === h.host.id) return null; close(user.id); quit(user.id); h.asked.delete(user.id); h.knocks.delete(user.id);
    const people = [who(h.host), ...[...h.guests.values()].map(who)]; h.guests.set(user.id, { id: user.id, handle: user.handle, look: user.look }); at.set(user.id, h.host.id);
    send(user.id, h.room, { type: 'world_home', op: 'in', host: door(h), home: h.home, people }); out(h, { type: 'world_home', op: 'hi', who: who(h.guests.get(user.id)) }, user.id); return null;
  }
  const api = {
    /** чей дом: хозяин внутри своего или гость внутри чужого */
    of: (uid) => homes.get(uid) || homes.get(at.get(uid)) || null,
    leave(uid) { close(uid); quit(uid); rate.delete(uid); for (const h of homes.values()) h.knocks.delete(uid); },
    ask(uid, target) { const h = homes.get(uid); if (!h) return null; h.asked.set(target, now()); return door(h); },
    list: (room, uid) => [...homes.values()].filter((h) => h.room === room && h.host.id !== uid && sees(room, uid, h.host.id)).map(door),
    say(uid, msg) { const h = api.of(uid); if (!h) return false; if (!h.guests.size) return false; out(h, msg); return true; },
    // возвращает текст ошибки или null
    on(user, room, msg) {
      const uid = user.id; if (!calm(uid)) return null;
      if (msg.op === 'open') { const home = cleanHome(msg.home); if (!home) return null; let h = homes.get(uid); if (h && h.room === room) { h.home = home; for (const g of h.guests.keys()) send(g, room, { type: 'world_home', op: 'look', home }); return null; } quit(uid); h = { room, home, host: { id: uid, handle: user.handle, look: user.look }, guests: new Map(), asked: new Map(), knocks: new Map() }; homes.set(uid, h); for (const id of mates(room, uid)) send(id, room, { type: 'world_home', op: 'door', door: door(h) }); return null; }
      if (msg.op === 'close') { close(uid); return null; }
      if (msg.op === 'leave') { quit(uid); return null; }
      if (msg.op === 'list') { send(uid, room, { type: 'world_home', op: 'doors', doors: api.list(room, uid) }); return null; }
      if (msg.op === 'pos') { const h = api.of(uid); if (!h) return null; const u = h.host.id === uid ? h.host : h.guests.get(uid); u.pos = cleanPos(msg); if (h.guests.size) out(h, { type: 'world_home', op: 'pos', id: uid, ...u.pos }, uid); return null; }
      if (msg.op === 'knock') { // пришёл сам или принял приглашение
        const h = homes.get(String(msg.id || '')); if (!h || h.room !== room || !sees(room, uid, h.host.id)) return 'Хозяина нет дома'; if (now() - (h.asked.get(uid) ?? -Infinity) < TTL) return admit(h, user);
        if (now() - (h.knocks.get(uid)?.t ?? -Infinity) < 8000) return 'Вы уже позвонили — подождите ответа'; h.knocks.set(uid, { t: now(), user: { id: uid, handle: user.handle, look: user.look } }); send(h.host.id, room, { type: 'world_home', op: 'knock', id: uid, handle: user.handle }); send(uid, room, { type: 'world_home', op: 'wait', handle: h.host.handle }); return null;
      }
      if (msg.op === 'let' || msg.op === 'no') { const h = homes.get(uid), k = h?.knocks.get(String(msg.id || '')); if (!k) return null; h.knocks.delete(k.user.id); if (msg.op === 'no') { send(k.user.id, room, { type: 'world_home', op: 'no', handle: h.host.handle }); return null; } if (now() - k.t > KNOCK || !sees(room, uid, k.user.id)) return 'Гость уже ушёл'; return admit(h, k.user); }
      if (msg.op === 'out') { const g = String(msg.id || ''); if (homes.get(uid)?.guests.has(g)) quit(g, 'out'); return null; } // хозяин прощается с гостем
      return null;
    }, size: () => homes.size,
  }; return api;
}
module.exports = { createHomes, cleanHome };
