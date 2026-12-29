// Сюжет «Большой карты» вдвоём: кто с кем в паре и что им можно пересылать.
// Задание ведёт хозяин (тот, кто позвал), гость получает снимок шага и отвечает короткими действиями.
// Сервер пересылает только проверенные числа и короткие метки: свободного текста в этих сообщениях нет.
const crypto = require('crypto');
const LIM = 1e6, MAX_PATH = 400, MAX_ITEMS = 12, TTL = 10 * 60_000;
const num = (v, lim = LIM) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, Math.round(v * 100) / 100)) : 0);
const int = (v, a, b) => (Number.isInteger(v) && v >= a && v <= b ? v : a), word = (v) => (typeof v === 'string' && /^[a-z_]{1,20}$/i.test(v) ? v : '');
const pair = (p) => (Array.isArray(p) && p.length >= 2 ? [num(p[0]), num(p[1])] : null);

function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  if (!s.m) return { m: '', win: word(s.win), fl: int(s.fl, -1, 1) };
  const m = word(s.m); if (!m) return null;
  const o = { m, step: int(s.step, 0, 60), turn: int(s.turn, 0, 1e9), far: !!s.far, ready: !!s.ready, talk: int(s.talk, -3, 40), fail: word(s.fail), x: num(s.x), z: num(s.z), t: num(s.t, 1e5), max: num(s.max, 1e5), knocks: int(s.knocks, 0, 99), total: int(s.total, 0, MAX_ITEMS), wait: int(s.wait, 0, 2), hop: int(s.hop, 0, 1e6), p: pair(s.p) || [0, 0], night: !!s.night, go: num(s.go, 60), rs: num(s.rs, 1e5), rv: num(s.rv, 80), votes: [0, 1].map((i) => int(s.votes?.[i], -1, 9)) };
  o.items = (Array.isArray(s.items) ? s.items : []).slice(0, MAX_ITEMS).filter((q) => pair(q)).map((q) => [...pair(q), int(q[2], 0, 99)]);
  o.mk = pair(s.mk) ? [...pair(s.mk), word(s.mk[2]), word(s.mk[3])] : null;
  if (Array.isArray(s.path)) { if (s.path.length < 2 || s.path.length > MAX_PATH || !s.path.every(pair)) return null; o.path = s.path.map(pair); }
  return o;
}
const ACTS = ['next', 'vote', 'retry', 'found', 'arrive', 'train', 'sync'];
const cleanAct = (a) => (a && ACTS.includes(a.k) ? { k: a.k, i: int(a.i, 0, 99), turn: int(a.turn, 0, 1e9) } : null);

// send(uid, room, msg) — доставить участнику, если он ещё в этой комнате
function createDuos({ send, now = Date.now }) {
  const duos = new Map(); let seq = 0;
  const of = (uid) => { for (const d of duos.values()) if (d.host.id === uid || d.guest?.id === uid) return d; return null; };
  const other = (d, uid) => (d.host.id === uid ? d.guest : d.host);
  const ok = (d, uid) => { const t = now(), b = (d.rate[uid] ??= { t, n: 60 }); b.n = Math.min(60, b.n + ((t - b.t) / 1000) * 25); b.t = t; if (b.n < 1) return false; b.n--; return true; }; // до 25 сообщений в секунду
  function leave(uid) {
    const d = of(uid); if (!d) return; duos.delete(d.id);
    for (const p of [d.host, d.guest]) if (p) send(p.id, d.room, { type: 'world_duo', op: 'off', mine: p.id === uid });
  }
  return {
    of, leave,
    ask(host, room, targetId) { // позвать друга: пара открывается и ждёт согласия
      let d = of(host.id); if (d && (d.host.id !== host.id || d.guest || d.room !== room)) return null;
      if (!d) { d = { id: 'd' + ++seq + '-' + crypto.randomBytes(4).toString('hex'), room, host: { id: host.id, handle: host.handle }, guest: null, asked: new Map(), rate: {} }; duos.set(d.id, d); }
      d.asked.set(targetId, now()); return d;
    },
    join(user, room, id, sees) {
      const d = duos.get(String(id || '')); if (!d || now() - (d.asked.get(user.id) || -Infinity) > TTL) return 'Приглашение уже не действует';
      if (d.guest) return 'Друг уже проходит сюжет с кем-то'; if (d.room !== room || !sees(d.host.id)) return 'Друга нет на карте';
      leave(user.id); d.guest = { id: user.id, handle: user.handle };
      send(d.host.id, room, { type: 'world_duo', op: 'on', role: 'host', mate: d.guest }); send(user.id, room, { type: 'world_duo', op: 'on', role: 'guest', mate: d.host });
      return null;
    },
    relay(uid, op, data) {
      const d = of(uid); if (!d?.guest || !ok(d, uid)) return false;
      if (op === 'state' && d.host.id === uid) { const s = cleanState(data); if (s) send(d.guest.id, d.room, { type: 'world_duo', op, s }); return !!s; }
      if (op === 'act' && d.guest.id === uid) { const a = cleanAct(data); if (a) send(d.host.id, d.room, { type: 'world_duo', op, a }); return !!a; }
      return false;
    },
    other, size: () => duos.size,
  };
}
module.exports = { createDuos, cleanState, cleanAct };
