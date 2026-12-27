// Комнаты «Формулы UZ» для онлайн-гонки с друзьями: общий код комнаты, у каждого участника — своё
// «присутствие» (ник в игре, команда, трасса, положение болида на трассе, круги, чат комнаты).
// Сервер ничего не добавляет о человеке: ни аккаунта, ни ника Local, ни местоположения — участники
// видят только то, что игра сама положила в присутствие. Ничего не хранится: комната живёт, пока в ней есть люди.
const crypto = require('crypto');

const ROOM_RE = /^uz-[a-z0-9][a-z0-9-]{2,11}$/;
const CAP = 12; // участников в комнате
const MAX_BYTES = 8000; // присутствие одного участника в JSON
const RATE = 20; // обновлений в секунду с одного соединения (гонка шлёт ~10)
const MAX_ROOMS = 2; // комнат на одну вкладку

function makeHub({ send, censor = (t) => t }) {
  const rooms = new Map(); // имя → Map(peer → { ws, presence })

  const peersOf = (name) => [...(rooms.get(name) || new Map())].map(([peer, m]) => ({ peer, presence: m.presence }));
  const others = (name, except, msg) => { for (const [peer, m] of rooms.get(name) || []) if (peer !== except) send(m.ws, msg); };

  function cleanChat(list) {
    if (!Array.isArray(list)) return undefined;
    return list.slice(-5).filter((c) => c && typeof c === 'object' && typeof c.x === 'string')
      .map((c) => ({ i: Number(c.i) || 0, t: Number(c.t) || 0, x: censor(String(c.x).slice(0, 120)) }));
  }

  function join(ws, name) {
    if (!ws.user) return send(ws, { type: 'fr_error', room: name, code: 'not_permitted' });
    if (typeof name !== 'string' || !ROOM_RE.test(name)) return send(ws, { type: 'fr_error', room: name, code: 'bad_room' });
    ws.fr = ws.fr || new Map();
    if (ws.fr.has(name)) leave(ws, name);
    if (ws.fr.size >= MAX_ROOMS) return send(ws, { type: 'fr_error', room: name, code: 'too_many' });
    const room = rooms.get(name) || new Map();
    if (room.size >= CAP) return send(ws, { type: 'fr_error', room: name, code: 'full' });
    const peer = crypto.randomBytes(6).toString('hex');
    room.set(peer, { ws, presence: {} });
    rooms.set(name, room);
    ws.fr.set(name, peer);
    send(ws, { type: 'fr_joined', room: name, me: peer, peers: peersOf(name) });
    others(name, peer, { type: 'fr_peer', room: name, peer, presence: {} });
  }

  function presence(ws, name, patch) {
    const peer = ws.fr?.get(name);
    const m = peer && rooms.get(name)?.get(peer);
    if (!m || !patch || typeof patch !== 'object' || Array.isArray(patch)) return;
    const now = Date.now();
    if (!ws.frRate || now - ws.frRate.t > 1000) ws.frRate = { t: now, n: 0 };
    if (++ws.frRate.n > RATE) return; // лишние обновления просто пропускаем: следующее всё равно придёт
    const next = { ...m.presence };
    for (const [k, v] of Object.entries(patch)) {
      if (k === '__proto__' || k === 'constructor') continue;
      if (v === undefined) delete next[k];
      else next[k] = k === 'chat' ? cleanChat(v) : v;
    }
    if (Buffer.byteLength(JSON.stringify(next)) > MAX_BYTES) return send(ws, { type: 'fr_error', room: name, code: 'too_big' });
    m.presence = next;
    for (const [p, o] of rooms.get(name)) send(o.ws, { type: 'fr_peer', room: name, peer, presence: next, self: p === peer });
  }

  function leave(ws, name) {
    const peer = ws.fr?.get(name);
    if (!peer) return;
    ws.fr.delete(name);
    const room = rooms.get(name);
    if (!room?.delete(peer)) return;
    if (!room.size) rooms.delete(name);
    else others(name, null, { type: 'fr_left', room: name, peer });
  }

  function leaveAll(ws) { for (const name of [...(ws.fr?.keys() || [])]) leave(ws, name); }

  function onMessage(ws, msg) {
    if (msg.type === 'fr_join') return join(ws, msg.room);
    if (msg.type === 'fr_pres') return presence(ws, msg.room, msg.p);
    if (msg.type === 'fr_leave') return leave(ws, msg.room);
  }

  return { onMessage, leaveAll, size: (name) => rooms.get(name)?.size || 0, CAP };
}

module.exports = { makeHub, ROOM_RE };
