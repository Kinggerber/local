// Защита аккаунта: чистые функции.
//   устройство по User-Agent, неполный IP (без точного адреса), TOTP (RFC 6238: приложение-аутентификатор),
//   коды восстановления (хранятся только их хэши), шифрование ключа TOTP на сервере (AES-256-GCM),
//   правило «свежий сеанс не управляет аккаунтом» — против захвата, как случается с мессенджерами.
const crypto = require('node:crypto');

const FRESH_HOURS = 24;        // сеанс моложе суток не завершает другие и не меняет защиту (без кода из приложения)
const STEP = 30, DIGITS = 6;   // TOTP: шаг 30 секунд, 6 цифр
const RECOVERY_COUNT = 10;

// ---------- устройство и адрес ----------
function deviceName(ua = '') {
  const s = String(ua);
  const browser = /YaBrowser/.test(s) ? 'Яндекс Браузер' : /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox'
    : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : /curl|node|Playwright|HeadlessChrome/i.test(s) ? 'Программа' : 'Браузер';
  const os = /Windows/.test(s) ? 'Windows' : /iPhone/.test(s) ? 'iPhone' : /iPad/.test(s) ? 'iPad' : /Android/.test(s) ? 'Android'
    : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : '';
  return os ? `${browser} на ${os}` : browser;
}
// неполный IP: видно «сеть», но не точный адрес (IPv4 — первые два числа, IPv6 — первые две группы)
function ipHint(ip = '') {
  const s = String(ip).replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) return s.split('.').slice(0, 2).join('.') + '.*.*';
  if (s.includes(':')) return s.split(':').slice(0, 2).join(':') + ':…';
  return '';
}

// ---------- TOTP ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(buf) {
  let bits = 0, v = 0, out = '';
  for (const b of buf) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) out += B32[(v << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, ''), out = [];
  let bits = 0, v = 0;
  for (const ch of clean) { v = (v << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
const newSecret = () => base32(crypto.randomBytes(20));
function hotp(secret, counter) {
  const key = unbase32(secret), msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest(), o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 10 ** DIGITS).padStart(DIGITS, '0');
}
const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP);
// код верен для текущего шага ±1 (часы телефона могут спешить) и не использовался раньше (защита от повтора)
function verifyTotp(secret, code, lastStep = 0, now = Date.now()) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== DIGITS) return null;
  const cur = stepAt(now);
  for (const s of [cur - 1, cur, cur + 1]) {
    if (s <= lastStep) continue;
    const want = hotp(secret, s);
    if (crypto.timingSafeEqual(Buffer.from(want), Buffer.from(c))) return s;
  }
  return null;
}
// ссылка для приложения-аутентификатора (Google Authenticator, Microsoft Authenticator, 2FAS, Aegis…)
const otpauthUri = (secret, account, issuer = 'Local') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP}`;

// ---------- коды восстановления ----------
const normRecovery = (c) => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hashRecovery = (c) => crypto.createHash('sha256').update('local-recovery:' + normRecovery(c)).digest('hex');
function newRecoveryCodes(n = RECOVERY_COUNT) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; // без похожих символов (0/o, 1/l/i)
  return Array.from({ length: n }, () => { const b = crypto.randomBytes(8); let s = ''; for (let i = 0; i < 8; i++) s += abc[b[i] % abc.length]; return s.slice(0, 4) + '-' + s.slice(4); });
}

// ---------- шифрование ключа TOTP ----------
function encrypt(text, key) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.');
}
function decrypt(blob, key) {
  const [iv, tag, enc] = String(blob).split('.').map((x) => Buffer.from(x, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

// ---------- кто может управлять аккаунтом ----------
// подтверждён второй ступенью, или сеансу больше суток, или он самый старый из действующих (владелец, который вошёл первым)
function canManage(session, sessions = []) {
  if (!session) return false;
  if (session.second_factor) return true;
  const age = Date.now() - new Date(session.created_at).getTime();
  if (age >= FRESH_HOURS * 3600_000) return true;
  return !sessions.some((s) => s.public_id !== session.public_id && new Date(s.created_at) < new Date(session.created_at));
}
const manageFrom = (session) => new Date(new Date(session.created_at).getTime() + FRESH_HOURS * 3600_000).toISOString();

module.exports = { FRESH_HOURS, RECOVERY_COUNT, deviceName, ipHint, base32, unbase32, newSecret, hotp, stepAt, verifyTotp, otpauthUri, normRecovery, hashRecovery, newRecoveryCodes, encrypt, decrypt, canManage, manageFrom };
