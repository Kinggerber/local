// Голосовой чат: каналы клубов и голосовые комнаты с друзьями. Сам звук идёт напрямую между участниками (WebRTC),
// сервер только знакомит их: передаёт служебные сообщения и следит, кто может войти.
const LIMITS = { club: 6, room: { free: 4, premium: 6 }, call: { dm: 2, group: 8 } }; // звонок в группе — до 8: звук и видео идут каждому напрямую

// club:<slug> — канал клуба; room:<handle> — голосовая комната человека для его друзей; call:<id чата> — звонок в личном чате или группе
function parseChannel(raw) {
  const m = String(raw || '').match(/^(club|room|team|call):([\p{L}\p{N}_.-]{1,80})$/u);
  return m ? { kind: m[1], key: m[2], id: `${m[1]}:${m[2].toLowerCase()}` } : null;
}

// Каналы в памяти: channel → Map(userId → участник). Один человек — в одном канале (последняя вкладка побеждает).
class VoiceHub {
  constructor() { this.channels = new Map(); this.byUser = new Map(); }
  peers(id) { return [...(this.channels.get(id)?.values() || [])].map(({ ws, ...p }) => p); }
  count(id) { return this.channels.get(id)?.size || 0; }
  has(id, userId) { return !!this.channels.get(id)?.has(userId); }
  // вернуть участника, которого вытеснили (тот же человек из другой вкладки), чтобы ему сообщить
  join(id, peer, cap) {
    const cur = this.channels.get(id);
    if (cur && !cur.has(peer.id) && cur.size >= cap) return { error: `В канале уже ${cap} человек — это максимум` };
    const prev = this.leave(peer.id); // из прежнего канала (или прежней вкладки) — выходим
    const ch = this.channels.get(id) || new Map();
    ch.set(peer.id, { ...peer, muted: false, since: Date.now() });
    this.channels.set(id, ch);
    this.byUser.set(peer.id, id);
    return { ok: true, prev };
  }
  leave(userId) {
    const id = this.byUser.get(userId);
    if (!id) return null;
    const ch = this.channels.get(id);
    const p = ch?.get(userId);
    ch?.delete(userId);
    if (ch && !ch.size) this.channels.delete(id);
    this.byUser.delete(userId);
    return p ? { channel: id, ws: p.ws } : null;
  }
  channelOf(userId) { return this.byUser.get(userId) || null; }
  member(id, userId) { return this.channels.get(id)?.get(userId) || null; }
  setMuted(userId, muted) { const id = this.byUser.get(userId); const p = id && this.channels.get(id)?.get(userId); if (p) p.muted = !!muted; return id; }
}

// STUN/TURN для соединения через интернет; в локальной сети не обязательны
// TURN с VOICE_TURN_SECRET (coturn use-auth-secret): у каждого пользователя свой временный логин на 6 часов,
// постоянного пароля в браузере нет. Иначе — постоянные VOICE_TURN_USER / VOICE_TURN_PASS.
const TURN_TTL = 6 * 3600;
function turnCredential(secret, userId, now = Date.now()) {
  const username = `${Math.floor(now / 1000) + TURN_TTL}:${String(userId || 'guest').replace(/:/g, '')}`;
  return { username, credential: require('node:crypto').createHmac('sha1', secret).update(username).digest('base64') };
}
function iceServers(env = process.env, userId = null, now = Date.now()) {
  const list = [];
  const stun = env.VOICE_STUN === undefined ? 'stun:stun.l.google.com:19302' : env.VOICE_STUN;
  if (stun) list.push({ urls: stun.split(',').map((s) => s.trim()).filter(Boolean) });
  if (env.VOICE_TURN_URL && env.VOICE_TURN_SECRET) list.push({ urls: env.VOICE_TURN_URL.split(','), ...turnCredential(env.VOICE_TURN_SECRET, userId, now) });
  else if (env.VOICE_TURN_URL) list.push({ urls: env.VOICE_TURN_URL.split(','), username: env.VOICE_TURN_USER || '', credential: env.VOICE_TURN_PASS || '' });
  return list;
}

module.exports = { LIMITS, parseChannel, VoiceHub, iceServers, turnCredential };
