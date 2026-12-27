// Push-уведомления (Web Push, VAPID): проверка подписки, шифрование и отправка. Чистые функции + отправка через fetch.
// Подписку присылает браузер, поэтому адрес проверяем строго: только известные службы push (защита от SSRF).
const webpush = require('web-push');

const HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];
const extraHosts = () => String(process.env.PUSH_ALLOW_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); // для тестов и своих служб
const KINDS = {
  match: { icon: '⚔️', title: 'Соперник найден' },
  friend: { icon: '👥', title: 'Заявки в друзья и ответы' },
  comment: { icon: '💬', title: 'Комментарии к вашим постам' },
  career: { icon: '💼', title: 'Отклики и приглашения' },
  team: { icon: '🏢', title: 'Команда: приглашения и вызовы' },
  security: { icon: '🔐', title: 'Безопасность: новые входы в аккаунт' },
  message: { icon: '💬', title: 'Личные сообщения и группы' },
  channel: { icon: '📢', title: 'Каналы: новые посты и ответы на ваши комментарии' },
};
const LIMITS = { subsPerUser: 10, ttlSec: 6 * 3600 };

function endpointOk(raw) {
  let u; try { u = new URL(String(raw || '')); } catch { return false; }
  if (u.username || u.password || u.port && u.protocol === 'https:' && u.port !== '443') return false;
  const host = u.hostname.toLowerCase();
  const extra = extraHosts().find((h) => host === h);
  if (extra) return u.protocol === 'https:' || u.protocol === 'http:';
  return u.protocol === 'https:' && HOSTS.some((h) => host === h || host.endsWith('.' + h)) && String(raw).length <= 1000;
}
const b64 = (s) => { try { return Buffer.from(String(s || ''), 'base64url'); } catch { return Buffer.alloc(0); } };
function validSubscription(s) {
  if (!s || !endpointOk(s.endpoint)) return null;
  const p = b64(s.keys?.p256dh), a = b64(s.keys?.auth);
  if (p.length !== 65 || p[0] !== 4 || a.length !== 16) return null;
  return { endpoint: String(s.endpoint), p256dh: p.toString('base64url'), auth: a.toString('base64url') };
}
// Текст уведомления: короткий, без разметки; ссылка — только путь на этом сайте
function payload({ kind, title, body, url = '/', tag }) {
  const clean = (x, n) => String(x || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  return { kind, title: clean(title, 80), body: clean(body, 180), url: /^\/(?!\/)[^\s]*$/.test(url) ? url.slice(0, 200) : '/', tag: clean(tag || kind, 40) };
}
function subject(env = process.env) {
  if (/^(mailto:|https:\/\/)/.test(env.VAPID_SUBJECT || '')) return env.VAPID_SUBJECT;
  if (/^https:\/\//.test(env.APP_URL || '')) return env.APP_URL;
  return 'mailto:push@localhost.invalid'; // локальный запуск: адрес-заглушка
}
// Отправить одно уведомление. Возвращает код ответа службы: 201 — принято, 404/410 — подписки больше нет.
async function send(sub, data, vapid, { fetchImpl = fetch, ttl = LIMITS.ttlSec } = {}) {
  const d = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(data),
    { vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey }, TTL: ttl, urgency: 'normal', contentEncoding: 'aes128gcm' });
  const r = await fetchImpl(d.endpoint, { method: d.method, headers: d.headers, body: d.body, redirect: 'error', signal: AbortSignal.timeout(10_000) });
  return r.status;
}
const generateKeys = () => webpush.generateVAPIDKeys();

module.exports = { HOSTS, KINDS, LIMITS, endpointOk, validSubscription, payload, subject, send, generateKeys };
