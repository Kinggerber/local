// Голосовой чат: разбор каналов, вход и выход, лимиты, один канал на человека, STUN/TURN.
const V = require('../voice');
const { assert } = require('./helpers');

assert(V.parseChannel('club:Developers').id === 'club:developers' && V.parseChannel('room:Лена').kind === 'room', 'каналы клуба и комнаты');
for (const bad of ['', 'dm:x', 'club:', 'room:a b', 'club:' + 'x'.repeat(81), 'club:<script>']) assert(!V.parseChannel(bad), 'отклонено: ' + bad);

const hub = new V.VoiceHub();
const peer = (id) => ({ id, handle: id, ws: { id } });
assert(hub.join('club:a', peer('u1'), 3).ok && hub.join('club:a', peer('u2'), 3).ok && hub.join('club:a', peer('u3'), 3).ok, 'трое вошли');
assert(/максимум/.test(hub.join('club:a', peer('u4'), 3).error) && hub.count('club:a') === 3, 'четвёртому места нет');
assert(hub.join('club:a', peer('u1'), 3).ok && hub.count('club:a') === 3, 'переподключение того же человека не занимает лишнее место');
const moved = hub.join('club:b', peer('u2'), 3);
assert(moved.ok && moved.prev.channel === 'club:a' && hub.count('club:a') === 2 && hub.channelOf('u2') === 'club:b', 'человек может быть только в одном канале');
assert(!hub.peers('club:a')[0].ws, 'список участников без внутренних соединений');
assert(hub.setMuted('u1', true) === 'club:a' && hub.member('club:a', 'u1').muted, 'выключить микрофон');
hub.leave('u1'); hub.leave('u3');
assert(!hub.channels.has('club:a') && hub.leave('nobody') === null, 'пустой канал удаляется');

assert(V.iceServers({}).length === 1 && V.iceServers({}).urls !== null, 'по умолчанию публичный STUN');
assert(V.iceServers({ VOICE_STUN: '' }).length === 0, 'STUN можно выключить (локальная сеть)');
const t = V.iceServers({ VOICE_STUN: '', VOICE_TURN_URL: 'turn:turn.example:3478', VOICE_TURN_USER: 'u', VOICE_TURN_PASS: 'p' });
assert(t.length === 1 && t[0].username === 'u' && t[0].urls[0] === 'turn:turn.example:3478', 'свой TURN-сервер');
const now = Date.UTC(2026, 0, 1);
const s = V.iceServers({ VOICE_STUN: '', VOICE_TURN_URL: 'turn:t.example:3478', VOICE_TURN_SECRET: 'sekret' }, 'u-1', now);
const exp = require('node:crypto').createHmac('sha1', 'sekret').update(s[0].username).digest('base64');
assert(s[0].username === `${now / 1000 + 6 * 3600}:u-1` && s[0].credential === exp, 'TURN: временный логин на 6 часов (coturn use-auth-secret)');
assert(V.iceServers({ VOICE_STUN: '', VOICE_TURN_URL: 'turn:t.example:3478', VOICE_TURN_SECRET: 'sekret' }, 'u-2', now)[0].credential !== s[0].credential, 'TURN: у каждого свой логин');
assert(V.LIMITS.club === 6 && V.LIMITS.room.free === 4 && V.LIMITS.room.premium === 6, 'лимиты каналов');
console.log('VOICE UNIT: все проверки пройдены');
