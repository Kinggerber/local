// Вход: одноразовая ссылка на email и Google (OpenID Connect, code flow + PKCE).
// Сессия: случайный id в HttpOnly-cookie, в БД хранится только его SHA-256.
const crypto = require('node:crypto');
const authRepo = require('./db/auth-repo');
const { sendLoginLink } = require('./mailer');
const sms = require('./sms');
const S = require('./security');
const secRepo = require('./db/security-repo');

const PORT = Number(process.env.PORT || 3000);
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const APP_ORIGIN = new URL(APP_URL).origin;
const SECURE = APP_URL.startsWith('https://');

// Локальный запуск без почты: ссылка для входа показывается прямо на странице.
// Только при APP_URL на localhost и не в продакшене: иначе любой вошёл бы под чужой почтой.
const DEV_SHOW_LINK = process.env.DEV_SHOW_LOGIN_LINK === '1' && process.env.NODE_ENV !== 'production' &&
  ['localhost', '127.0.0.1'].includes(new URL(APP_URL).hostname);
if (process.env.DEV_SHOW_LOGIN_LINK === '1' && !DEV_SHOW_LINK) {
  console.warn('DEV_SHOW_LOGIN_LINK игнорируется: работает только при APP_URL на localhost и не в продакшене');
}
// Домашний режим (HOME_MODE=1, не в продакшене): Local на своём компьютере для близких в домашней сети.
// Из Wi-Fi заходят через Caddy (https://IP-компьютера), он помечает каждый запрос заголовком X-Local-Via
// и подменяет такой же от клиента; порт сайта открыт только самому компьютеру (127.0.0.1:3000).
// Значит, запрос без пометки пришёл с этого компьютера: только там видна ссылка входа и подтверждаются входы с телефонов.
const HOME = process.env.HOME_MODE === '1' && process.env.NODE_ENV !== 'production';
const PC_ORIGIN = `http://localhost:${PORT}`;
const ORIGINS = new Set([APP_ORIGIN, ...(HOME ? [PC_ORIGIN, `http://127.0.0.1:${PORT}`] : [])]);
const fromThisPc = (req) => HOME && !req.headers['x-local-via'];
const homeReqs = new Map(); // id → { email, code, secret (sha256), device, at, status }
const HOME_TTL = 10 * 60_000;
function homeSweep() { const now = Date.now(); for (const [id, r] of homeReqs) if (now - r.at > HOME_TTL) homeReqs.delete(id); }
const COOKIE = 'pb_sid';
const SESSION_DAYS = 30;
const LOGIN_TTL_MIN = 15;
const IP_LIMIT = Number(process.env.AUTH_IP_LIMIT || 10); // писем с одного IP за 15 минут

const GOOGLE = {
  clientId: process.env.GOOGLE_CLIENT_ID,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  authUrl: process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
};
const googleEnabled = () => Boolean(GOOGLE.clientId && GOOGLE.clientSecret);

// ---------------------------------------------------------------------
// Утилиты
// ---------------------------------------------------------------------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest();
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const b64urlJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name, value, { maxAge, path = '/' } = {}) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    'HttpOnly',
    'SameSite=Lax',
    SECURE && 'Secure',
    maxAge !== undefined && `Max-Age=${maxAge}`,
  ].filter(Boolean).join('; ');
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(res, code, title, body) {
  res.writeHead(code, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
    // токен из адреса не уходит на чужие сайты. Не no-referrer: с ним браузер шлёт форму с Origin: null
    'referrer-policy': 'same-origin',
  });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><body style="font:16px system-ui;max-width:420px;margin:15vh auto;padding:0 16px">
<h1 style="font-size:22px">${esc(title)}</h1>${body}<p><a href="/">На главную</a></p></body>`);
}

function json(res, code, body, headers = {}) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

function redirect(res, location, headers = {}) {
  res.writeHead(303, { location, ...headers });
  res.end();
}

async function readBody(req, limit = 10_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (String(req.headers['content-type']).startsWith('application/json')) return raw ? JSON.parse(raw) : {};
  return Object.fromEntries(new URLSearchParams(raw));
}

// Защита от CSRF: изменяющие запросы принимаем только со своего origin
const originOk = (o) => ORIGINS.has(o);
const sameOrigin = (req) => originOk(req.headers.origin);

// IP клиента. За обратным прокси (Caddy, nginx) адрес соединения = адрес прокси,
// поэтому при TRUST_PROXY=1 берём последний адрес из X-Forwarded-For: его дописал наш прокси.
// Без TRUST_PROXY заголовок игнорируем: клиент может прислать его сам.
function clientIp(req) {
  if (process.env.TRUST_PROXY === '1') {
    const hops = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket.remoteAddress;
}

// Простое ограничение частоты в памяти (для одного процесса; при нескольких узлах вынести в Redis)
const hits = new Map();
function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (!v.some((t) => now - t < 3600_000)) hits.delete(k);
}, 600_000).unref();

// ---------------------------------------------------------------------
// Сессии
// ---------------------------------------------------------------------
async function userFromRequest(req) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (!sid || sid.length > 100) return null;
  return authRepo.getSessionUser(sha256(sid));
}

// текущий сеанс (кто, когда вошёл, прошёл ли вторую ступень) — для правил защиты аккаунта
async function sessionFromRequest(req) {
  const sid = parseCookies(req.headers.cookie)[COOKIE];
  if (!sid || sid.length > 100) return null;
  return authRepo.getSession(sha256(sid));
}

async function startSession(res, userId, req, extraCookies = [], { method = null, secondFactor = false } = {}) {
  const sid = randomToken(), publicId = randomToken(9), hint = S.ipHint(clientIp(req)), device = S.deviceName(req.headers['user-agent']);
  const first = !(await secRepo.events(userId, 1)).length; // самый первый вход — без тревоги
  await authRepo.createSession(sha256(sid), userId, req.headers['user-agent'], SESSION_DAYS, { publicId, method, ipHint: hint, secondFactor });
  res.setHeader('set-cookie', [cookie(COOKIE, sid, { maxAge: SESSION_DAYS * 86400 }), ...extraCookies]);
  await secRepo.logEvent(userId, 'login', { method: method && method + (secondFactor ? '+2fa' : ''), device, ipHint: hint });
  if (!first) hooks.login(userId, { device, method, ip: hint, publicId });
}
// после почты, SMS или Google: если включена вторая ступень — сначала код из приложения, сеанс пока не создаётся
async function finishLogin(res, userId, req, method, extraCookies = []) {
  const tf = await secRepo.twoFactor(userId);
  if (tf?.enabled) {
    const token = randomToken();
    await secRepo.createPending(sha256(token), userId, method, req.headers['user-agent'], S.ipHint(clientIp(req)));
    res.setHeader('set-cookie', [cookie('pb_2fa', token, { maxAge: 600 }), ...extraCookies]);
    return { pending: true };
  }
  await startSession(res, userId, req, extraCookies, { method });
  return { pending: false };
}
// код из приложения или код восстановления (одноразовый)
async function checkSecondFactor(userId, code) {
  const tf = await secRepo.twoFactor(userId);
  if (!tf?.enabled) return false;
  const step = S.verifyTotp(S.decrypt(tf.secret_enc, await secRepo.key()), code, Number(tf.last_step));
  if (step && (await secRepo.useStep(userId, step))) return 'totp';
  if (S.normRecovery(code).length === 8 && (await secRepo.useRecovery(userId, S.hashRecovery(code)))) return 'recovery';
  return false;
}

const ADMINS = () => new Set(String(process.env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
const publicUser = (u) => u && {
  id: u.id, handle: u.handle, email: u.email, providers: u.providers, plan: require('./tiers').describe(u.tier),
  isAdmin: ADMINS().has(String(u.email || '').toLowerCase()), // клиенту: показать кнопки модерации; права проверяет сервер
};
const HANDLE_RE = /^[\p{L}\p{N}_.-]{2,24}$/u;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

// Важные действия (завершить чужие сеансы, включить или выключить защиту, привязать телефон, удалить аккаунт):
// не со свежего устройства — сеанс старше суток, самый старый или подтверждённый второй ступенью; иначе — код из приложения.
// Так человек, укравший код входа, не выкинет владельца из его же аккаунта.
async function manageGuard(req, user, code, needCodeIfEnabled = false) {
  const sess = await sessionFromRequest(req);
  if (!sess || sess.user_id !== user.id) return { error: 'Нужно войти' };
  const tf = await secRepo.twoFactor(user.id);
  if (needCodeIfEnabled && tf?.enabled && !sess.second_factor && !(await checkSecondFactor(user.id, code))) return { error: 'Введите код из приложения-аутентификатора', needCode: true };
  if (S.canManage(sess, await secRepo.sessions(user.id))) return null;
  if (code && tf?.enabled && (await checkSecondFactor(user.id, code))) { await secRepo.markSecondFactor(sess.public_id); return null; }
  return { error: `Это устройство вошло недавно. Из соображений безопасности управлять аккаунтом с него можно через ${S.FRESH_HOURS} ч${tf?.enabled ? ' — или сразу, с кодом из приложения' : ''}.`, manageFrom: S.manageFrom(sess), needCode: !!tf?.enabled };
}

// ---------------------------------------------------------------------
// Маршруты. Возвращает true, если запрос обработан.
// ---------------------------------------------------------------------
async function handle(req, res, url) {
  const ip = clientIp(req);

  // --- текущий пользователь ---
  if (url.pathname === '/api/me' && req.method === 'GET') {
    const user = await userFromRequest(req);
    const phone = user ? await authRepo.userPhone(user.id) : null;
    json(res, 200, { user: user && { ...publicUser(user), phone: phone && sms.maskPhone(phone) }, google: googleEnabled(), phoneLogin: phoneEnabled(), ...(HOME ? { home: { pc: fromThisPc(req) } } : {}) }, { 'cache-control': 'no-store' });
    return true;
  }
  if (url.pathname === '/api/me' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const user = await userFromRequest(req);
    if (!user) return json(res, 401, { error: 'Нужно войти' }), true;
    const { handle } = await readBody(req);
    const h = String(handle || '').trim().normalize('NFKC');
    if (!HANDLE_RE.test(h)) return json(res, 400, { error: 'Имя: 2–24 символа, буквы, цифры, _ . -' }), true;
    if (!(await authRepo.setHandle(user.id, h))) return json(res, 409, { error: 'Это имя уже занято' }), true;
    json(res, 200, { user: publicUser(await authRepo.getUser(user.id)) });
    return true;
  }
  // удаление аккаунта: подтверждение — своё имя; во время батла нельзя (его итог ещё записывается)
  if (url.pathname === '/api/me/delete' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const user = await userFromRequest(req);
    if (!user) return json(res, 401, { error: 'Нужно войти' }), true;
    if (rateLimited('delete:' + user.id, 5, 3600_000)) return json(res, 429, { error: 'Слишком много попыток' }), true;
    const { confirm, code } = await readBody(req);
    if (String(confirm || '').trim() !== user.handle) return json(res, 400, { error: 'Для подтверждения введите своё имя точно' }), true;
    const guard = await manageGuard(req, user, code, true);
    if (guard) return json(res, 403, guard), true;
    if (hooks.busy(user.id)) return json(res, 409, { error: 'Вы сейчас в батле или очереди — дождитесь окончания' }), true;
    await authRepo.deleteAccount(user.id);
    hooks.deleted(user.id);
    console.log(new Date().toISOString(), 'аккаунт удалён по запросу владельца');
    res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': cookie(COOKIE, '', { maxAge: 0 }) });
    res.end(JSON.stringify({ ok: true }));
    return true;
  }
  if (url.pathname === '/auth/logout' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const sid = parseCookies(req.headers.cookie)[COOKIE];
    const sess = sid && sid.length <= 100 ? await authRepo.getSession(sha256(sid)) : null;
    if (sid) await authRepo.deleteSession(sha256(sid));
    if (sess) await secRepo.logEvent(sess.user_id, 'logout', { device: S.deviceName(req.headers['user-agent']), ipHint: S.ipHint(ip) });
    res.writeHead(204, { 'set-cookie': cookie(COOKIE, '', { maxAge: 0 }) });
    res.end();
    return true;
  }

  // --- вход по телефону: код из SMS ---
  // purpose login — вход или регистрация; link — привязать номер к уже вошедшему аккаунту
  if ((url.pathname === '/auth/phone' || url.pathname === '/api/me/phone') && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const purpose = url.pathname === '/auth/phone' ? 'login' : 'link';
    if (purpose === 'link') { const u0 = await userFromRequest(req); const g0 = u0 && (await manageGuard(req, u0, null)); if (g0) return json(res, 403, g0), true; }
    const user = purpose === 'link' ? await userFromRequest(req) : null;
    if (purpose === 'link' && !user) return json(res, 401, { error: 'Нужно войти' }), true;
    if (!phoneEnabled()) return json(res, 503, { error: 'Вход по телефону не настроен' }), true;
    const phone = sms.normalizePhone((await readBody(req)).phone);
    if (!phone) return json(res, 400, { error: 'Проверьте номер: например, +998 90 123 45 67' }), true;
    if (!sms.allowedPrefix(phone)) return json(res, 400, { error: 'Номера этой страны пока не поддерживаются' }), true;
    if (purpose === 'link') { const owner = await authRepo.phoneOwner(phone); if (owner && owner !== user.id) return json(res, 409, { error: 'Этот номер уже привязан к другому аккаунту' }), true; }
    const n = await authRepo.phoneCounts(phone, ip);
    if (rateLimited(`sms:${ip}`, sms.LIMITS.perIp15m, 15 * 60_000) || n.phone15 >= sms.LIMITS.perPhone15m) return json(res, 429, { error: 'Слишком много кодов, подождите 15 минут' }), true;
    if (n.phoneDay >= sms.LIMITS.perPhoneDay || n.ipDay >= sms.LIMITS.perIpDay) return json(res, 429, { error: 'На сегодня лимит кодов исчерпан. Войдите по почте или попробуйте завтра' }), true;
    if (n.total >= sms.dailyLimit()) return json(res, 503, { error: 'Отправка SMS временно недоступна. Войдите по почте' }), true;
    const code = sms.newCode();
    const id = await authRepo.createPhoneCode({ phone, codeHash: sms.hashCode(phone, code), purpose, userId: user?.id || null, ip, ttlMin: sms.LIMITS.ttlMin });
    if (sms.provider()) {
      try { await sms.sendCode(phone, code); } catch (e) {
        await authRepo.dropPhoneCode(id);
        console.error(new Date().toISOString(), 'sms failed:', e.message);
        return json(res, 502, { error: 'Не получилось отправить SMS. Попробуйте позже или войдите по почте' }), true;
      }
    }
    // локальный запуск без SMS-сервиса: код показывается на экране (только на localhost)
    json(res, 200, { ok: true, phone: sms.maskPhone(phone), ttlMin: sms.LIMITS.ttlMin, ...(!sms.provider() && DEV_SHOW_LINK ? { devCode: code } : {}) });
    return true;
  }
  if ((url.pathname === '/auth/phone/verify' || url.pathname === '/api/me/phone/verify') && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const purpose = url.pathname === '/auth/phone/verify' ? 'login' : 'link';
    const user = purpose === 'link' ? await userFromRequest(req) : null;
    if (purpose === 'link' && !user) return json(res, 401, { error: 'Нужно войти' }), true;
    if (rateLimited(`smsv:${ip}`, 30, 15 * 60_000)) return json(res, 429, { error: 'Слишком много попыток, подождите' }), true;
    const b = await readBody(req);
    const phone = sms.normalizePhone(b.phone), code = String(b.code || '').replace(/\D/g, '');
    if (!phone || code.length !== 6) return json(res, 400, { error: 'Введите 6 цифр из SMS' }), true;
    const row = await authRepo.activePhoneCode(phone, purpose, user?.id || null);
    if (!row || row.attempts >= sms.LIMITS.attempts) return json(res, 400, { error: 'Код устарел или попытки закончились. Запросите новый' }), true;
    const ok = sms.sameHash(row.code_hash, sms.hashCode(phone, code));
    if (!(await authRepo.phoneAttempt(row.id, ok))) {
      const left = sms.LIMITS.attempts - row.attempts - 1;
      return json(res, 400, { error: left > 0 ? `Неверный код. Осталось попыток: ${left}` : 'Неверный код. Попытки закончились — запросите новый' }), true;
    }
    if (purpose === 'link') {
      const r = await authRepo.linkPhone(user.id, phone);
      if (r.error) return json(res, 409, { error: r.error }), true;
      return json(res, 200, { ok: true, phone: sms.maskPhone(phone) }), true;
    }
    const { userId } = await authRepo.findOrCreateUser({ provider: 'phone', subject: phone, email: null, handleHint: 'player' });
    const fin = await finishLogin(res, userId, req, 'phone');
    json(res, 200, { ok: true, twoFactor: fin.pending });
    return true;
  }

  // --- вторая ступень входа: код из приложения-аутентификатора или код восстановления ---
  if (url.pathname === '/auth/2fa' && req.method === 'GET') {
    page(res, 200, 'Вторая ступень входа', `<p>Откройте приложение-аутентификатор и введите 6 цифр для Local. Нет телефона под рукой — введите один из кодов восстановления.</p>
<form method="post" action="/auth/2fa"><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required autofocus
style="font:inherit;padding:10px;width:100%;box-sizing:border-box;margin-bottom:10px" aria-label="Код"><button style="font:inherit;padding:10px 18px">Войти</button></form>`);
    return true;
  }
  if (url.pathname === '/auth/2fa' && req.method === 'POST') {
    const isJson = String(req.headers['content-type']).startsWith('application/json');
    const fail = (code, text) => (isJson ? json(res, code, { error: text }) : page(res, code, 'Вход не выполнен', `<p>${esc(text)}</p><p><a href="/auth/2fa">Попробовать ещё раз</a></p>`));
    if (!sameOrigin(req)) return fail(403, 'Запрос пришёл с другого сайта.'), true;
    if (rateLimited(`2fa:${ip}`, 20, 15 * 60_000)) return fail(429, 'Слишком много попыток, подождите 15 минут.'), true;
    const token = parseCookies(req.headers.cookie).pb_2fa || '';
    const p = token && token.length <= 100 ? await secRepo.pending(sha256(token)) : null;
    if (!p) return fail(400, 'Время на вход вышло. Войдите заново.'), true;
    if (p.attempts >= 5) { await secRepo.dropPending(sha256(token)); return fail(400, 'Слишком много неверных кодов. Войдите заново.'), true; }
    const { code } = await readBody(req);
    const how = await checkSecondFactor(p.user_id, code);
    if (!how) {
      await secRepo.pendingAttempt(sha256(token));
      await secRepo.logEvent(p.user_id, 'failed_2fa', { method: p.method, device: S.deviceName(p.user_agent), ipHint: p.ip_hint });
      if (p.attempts === 2) hooks.alert(p.user_id, { title: '⚠️ Кто-то пытается войти', body: `${S.deviceName(p.user_agent)} прошёл первую ступень (${p.method}), но вводит неверные коды. Если это не вы — смените пароль почты и проверьте SIM-карту.` });
      return fail(400, `Неверный код. Осталось попыток: ${4 - p.attempts}`), true;
    }
    await secRepo.dropPending(sha256(token));
    if (how === 'recovery') hooks.alert(p.user_id, { title: '🔑 Вход по коду восстановления', body: 'Использован один из кодов восстановления. Если это не вы — завершите чужие сеансы в «Безопасности».' });
    await startSession(res, p.user_id, req, [cookie('pb_2fa', '', { maxAge: 0 })], { method: p.method, secondFactor: true });
    if (isJson) json(res, 200, { ok: true }); else redirect(res, '/');
    return true;
  }

  // --- безопасность аккаунта: устройства, журнал входов, двухфакторная защита ---
  if (url.pathname === '/api/security' || url.pathname.startsWith('/api/security/')) {
    const sess = await sessionFromRequest(req), user = sess && (await authRepo.getUser(sess.user_id));
    if (!user) return json(res, 401, { error: 'Нужно войти' }), true;
    if (req.method !== 'GET' && !sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    if (req.method !== 'GET' && rateLimited('sec:' + user.id, 30, 15 * 60_000)) return json(res, 429, { error: 'Слишком много действий, подождите' }), true;
    const p = url.pathname, body = req.method === 'POST' ? await readBody(req) : {};
    const payload = async (extra = {}) => {
      const s2 = await authRepo.getSession(sha256(parseCookies(req.headers.cookie)[COOKIE])) || sess, all = await secRepo.sessions(user.id), tf = await secRepo.twoFactor(user.id), can = S.canManage(s2, all);
      return { sessions: all.map((x) => ({ id: x.public_id, device: S.deviceName(x.user_agent), method: x.method, ip: x.ip_hint, created_at: x.created_at, last_seen_at: x.last_seen_at, current: x.public_id === s2.public_id, secondFactor: x.second_factor })),
        events: (await secRepo.events(user.id)).map((e) => ({ ...e })), twoFactor: { enabled: !!tf?.enabled, recoveryLeft: tf?.enabled ? tf.recovery.length : 0, since: tf?.enabled_at || null },
        canManage: can, manageFrom: can ? null : S.manageFrom(s2), freshHours: S.FRESH_HOURS, ...extra };
    };
    if (p === '/api/security' && req.method === 'GET') return json(res, 200, await payload(), { 'cache-control': 'no-store' }), true;
    if (p === '/api/security/end' && req.method === 'POST') {
      const guard = await manageGuard(req, user, body.code);
      if (guard) return json(res, 403, guard), true;
      const ended = body.all ? await secRepo.endOthers(user.id, sess.public_id) : body.id && body.id !== sess.public_id ? await secRepo.endSessions(user.id, [String(body.id)]) : [];
      if (!ended.length && !body.all) return json(res, 404, { error: 'Нет такого сеанса' }), true;
      await secRepo.logEvent(user.id, 'sessions_ended', { device: S.deviceName(req.headers['user-agent']), ipHint: S.ipHint(ip), method: String(ended.length) });
      hooks.sessionsEnded(user.id, ended);
      return json(res, 200, await payload({ ended: ended.length })), true;
    }
    if (p === '/api/security/2fa/setup' && req.method === 'POST') {
      const guard = await manageGuard(req, user, null);
      if (guard) return json(res, 403, guard), true; // свежее (возможно, чужое) устройство не может включить защиту и запереть владельца
      if ((await secRepo.twoFactor(user.id))?.enabled) return json(res, 409, { error: 'Защита уже включена' }), true;
      const secret = S.newSecret();
      await secRepo.saveSecret(user.id, S.encrypt(secret, await secRepo.key()));
      return json(res, 200, { secret, uri: S.otpauthUri(secret, user.handle || 'account') }), true;
    }
    if (p === '/api/security/2fa/enable' && req.method === 'POST') {
      const tf = await secRepo.twoFactor(user.id);
      if (!tf || tf.enabled) return json(res, 400, { error: 'Сначала начните настройку' }), true;
      const step = S.verifyTotp(S.decrypt(tf.secret_enc, await secRepo.key()), body.code, 0);
      if (!step) return json(res, 400, { error: 'Код не подошёл. Проверьте время на телефоне и введите свежий код' }), true;
      const codes = S.newRecoveryCodes();
      await secRepo.enable(user.id, step, codes.map(S.hashRecovery));
      await secRepo.markSecondFactor(sess.public_id);
      await secRepo.logEvent(user.id, '2fa_on', { device: S.deviceName(req.headers['user-agent']), ipHint: S.ipHint(ip) });
      return json(res, 200, await payload({ recovery: codes })), true;
    }
    if (p === '/api/security/2fa/disable' && req.method === 'POST') {
      const guard = await manageGuard(req, user, null);
      if (guard) return json(res, 403, guard), true;
      if (!(await checkSecondFactor(user.id, body.code))) return json(res, 400, { error: 'Нужен код из приложения или код восстановления' }), true;
      await secRepo.disable(user.id);
      await secRepo.logEvent(user.id, '2fa_off', { device: S.deviceName(req.headers['user-agent']), ipHint: S.ipHint(ip) });
      hooks.alert(user.id, { title: '🔓 Двухфакторная защита выключена', body: `С устройства ${S.deviceName(req.headers['user-agent'])}. Если это не вы — срочно завершите чужие сеансы.` });
      return json(res, 200, await payload()), true;
    }
    if (p === '/api/security/2fa/recovery' && req.method === 'POST') {
      if ((await checkSecondFactor(user.id, body.code)) !== 'totp') return json(res, 400, { error: 'Нужен свежий код из приложения' }), true;
      const codes = S.newRecoveryCodes();
      await secRepo.setRecovery(user.id, codes.map(S.hashRecovery));
      return json(res, 200, await payload({ recovery: codes })), true;
    }
    return json(res, 404, { error: 'not found' }), true;
  }

  // --- вход по ссылке на email ---
  if (url.pathname === '/auth/email' && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'origin' }), true;
    const email = String((await readBody(req)).email || '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email)) return json(res, 400, { error: 'Проверьте адрес почты' }), true;
    if (rateLimited(`ip:${ip}`, IP_LIMIT, 15 * 60_000) || rateLimited(`email:${email}`, 3, 15 * 60_000)) {
      return json(res, 429, { error: 'Слишком много попыток, подождите 15 минут' }), true;
    }
    if (HOME && !fromThisPc(req)) { // телефон в домашней сети: вход подтверждают на компьютере, письмо не нужно
      homeSweep();
      if (homeReqs.size >= 50) return json(res, 429, { error: 'Слишком много запросов входа, подождите' }), true;
      const id = randomToken(9), secret = randomToken(), code = String(crypto.randomInt(1000, 10000));
      homeReqs.set(id, { email, code, secret: sha256(secret), device: S.deviceName(req.headers['user-agent']), at: Date.now(), status: 'wait' });
      return json(res, 200, { ok: true, home: { id, secret, code } }), true;
    }
    const token = randomToken();
    await authRepo.createLoginToken(sha256(token), email, LOGIN_TTL_MIN);
    const link = `${HOME ? PC_ORIGIN : APP_URL}/auth/email/confirm?token=${token}`;
    if (!HOME) await sendLoginLink(email, link);
    // одинаковый ответ для любого адреса: так нельзя узнать, кто зарегистрирован
    json(res, 200, DEV_SHOW_LINK || HOME ? { ok: true, devLink: link } : { ok: true });
    return true;
  }
  // --- домашний режим: телефон ждёт, компьютер разрешает ---
  if (url.pathname === '/auth/home/wait' && req.method === 'POST') {
    if (!HOME || !sameOrigin(req)) return json(res, 404, { error: 'not found' }), true;
    const b = await readBody(req); homeSweep();
    const r = homeReqs.get(String(b.id || ''));
    if (!r || !safeEqual(sha256(String(b.secret || '')).toString('hex'), r.secret.toString('hex'))) return json(res, 200, { status: 'expired' }), true;
    if (r.status !== 'allow') return json(res, 200, { status: r.status }), true;
    homeReqs.delete(String(b.id));
    const { userId } = await authRepo.findOrCreateUser({ provider: 'email', subject: r.email, email: r.email });
    const fin = await finishLogin(res, userId, req, 'home');
    return json(res, 200, { status: 'ok', twofa: fin.pending }), true;
  }
  if (url.pathname === '/auth/home/requests' && req.method === 'GET') {
    if (!fromThisPc(req)) return json(res, 403, { error: 'Только на компьютере, где запущен Local' }), true;
    homeSweep();
    return json(res, 200, { requests: [...homeReqs].filter(([, r]) => r.status === 'wait').map(([id, r]) => ({ id, email: r.email, code: r.code, device: r.device, at: r.at })) }, { 'cache-control': 'no-store' }), true;
  }
  if (url.pathname === '/auth/home/decide' && req.method === 'POST') {
    if (!fromThisPc(req) || !sameOrigin(req)) return json(res, 403, { error: 'Только на компьютере, где запущен Local' }), true;
    const b = await readBody(req), r = homeReqs.get(String(b.id || ''));
    if (!r || r.status !== 'wait') return json(res, 404, { error: 'Запрос уже устарел' }), true;
    r.status = b.allow === true ? 'allow' : 'deny';
    return json(res, 200, { ok: true }), true;
  }
  // GET ничего не меняет: почтовые сканеры открывают ссылки сами и не должны "съедать" вход
  if (url.pathname === '/auth/email/confirm' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    page(res, 200, 'Вход в Local', `<form method="post" action="/auth/email/verify">
<input type="hidden" name="token" value="${esc(token)}">
<button style="font:inherit;padding:10px 18px">Войти</button></form>`);
    return true;
  }
  if (url.pathname === '/auth/email/verify' && req.method === 'POST') {
    if (!sameOrigin(req)) return page(res, 403, 'Вход не выполнен', '<p>Запрос пришёл с другого сайта.</p>'), true;
    const token = String((await readBody(req)).token || '');
    const email = token.length <= 100 ? await authRepo.consumeLoginToken(sha256(token)) : null;
    if (!email) return page(res, 400, 'Ссылка недействительна', '<p>Ссылка уже использована или устарела. Запросите новую.</p>'), true;
    const { userId } = await authRepo.findOrCreateUser({ provider: 'email', subject: email, email });
    const fin = await finishLogin(res, userId, req, 'email');
    redirect(res, fin.pending ? '/auth/2fa' : '/');
    return true;
  }

  // --- вход через Google ---
  if (url.pathname === '/auth/google' && req.method === 'GET') {
    if (!googleEnabled()) return page(res, 404, 'Вход через Google не настроен', ''), true;
    if (rateLimited(`google:${ip}`, 30, 15 * 60_000)) return page(res, 429, 'Слишком много попыток', ''), true;
    const state = randomToken();
    const verifier = randomToken(48);
    const nonce = randomToken();
    await authRepo.createOAuthState(sha256(state), verifier, nonce, 10);
    const params = new URLSearchParams({
      client_id: GOOGLE.clientId,
      redirect_uri: `${APP_URL}/auth/google/callback`,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    // state ещё и в cookie этого браузера: чужой callback-URL не войдёт под чужим аккаунтом
    res.setHeader('set-cookie', cookie('pb_gstate', state, { maxAge: 600, path: '/auth/google' }));
    redirect(res, `${GOOGLE.authUrl}?${params}`);
    return true;
  }
  if (url.pathname === '/auth/google/callback' && req.method === 'GET') {
    if (!googleEnabled()) return page(res, 404, 'Вход через Google не настроен', ''), true;
    const clearState = cookie('pb_gstate', '', { maxAge: 0, path: '/auth/google' });
    const fail = (msg) => {
      res.setHeader('set-cookie', clearState);
      page(res, 400, 'Вход через Google не выполнен', `<p>${esc(msg)}</p>`);
      return true;
    };
    if (url.searchParams.get('error')) return fail('Вход отменён.');
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code') || '';
    const cookieState = parseCookies(req.headers.cookie).pb_gstate || '';
    if (!state || !code || !safeEqual(state, cookieState)) return fail('Сессия входа устарела, попробуйте ещё раз.');
    const saved = await authRepo.consumeOAuthState(sha256(state));
    if (!saved) return fail('Сессия входа устарела, попробуйте ещё раз.');

    let claims;
    try {
      claims = await exchangeGoogleCode(code, saved.code_verifier);
    } catch (e) {
      console.error('Google token exchange:', e.message);
      return fail('Google не подтвердил вход.');
    }
    const problem = checkGoogleClaims(claims, saved.nonce);
    if (problem) {
      console.error('Google id_token rejected:', problem);
      return fail(problem === 'email' ? 'У аккаунта Google не подтверждён email.' : 'Google не подтвердил вход.');
    }

    const { userId } = await authRepo.findOrCreateUser({
      provider: 'google',
      subject: claims.sub,
      email: claims.email.toLowerCase(),
      handleHint: claims.given_name || claims.name,
    });
    const fin = await finishLogin(res, userId, req, 'google', [clearState]);
    redirect(res, fin.pending ? '/auth/2fa' : '/');
    return true;
  }

  return false;
}

// Обмен кода на токены идёт напрямую с Google по TLS и с client_secret, поэтому
// id_token из этого ответа можно не проверять по подписи (OIDC Core 3.1.3.7, п. 6).
// Остальные поля проверяем в checkGoogleClaims.
async function exchangeGoogleCode(code, verifier) {
  const r = await fetch(GOOGLE.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE.clientId,
      client_secret: GOOGLE.clientSecret,
      redirect_uri: `${APP_URL}/auth/google/callback`,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`token endpoint ${r.status}`);
  const body = await r.json();
  const parts = String(body.id_token || '').split('.');
  if (parts.length !== 3) throw new Error('no id_token');
  return b64urlJson(parts[1]);
}

function checkGoogleClaims(c, nonce) {
  const now = Date.now() / 1000;
  if (!GOOGLE.issuers.includes(c.iss)) return 'iss';
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(GOOGLE.clientId)) return 'aud';
  if (aud.length > 1 && c.azp !== GOOGLE.clientId) return 'azp';
  if (!(c.exp > now) || !(c.iat < now + 300)) return 'exp';
  if (!c.nonce || !safeEqual(c.nonce, nonce)) return 'nonce';
  if (!c.sub) return 'sub';
  if (!c.email || c.email_verified !== true) return 'email';
  return null;
}

const phoneEnabled = () => !!sms.provider() || DEV_SHOW_LINK;

// сервер сообщает, занят ли пользователь (батл, очередь), и закрывает его соединения после удаления
const hooks = { busy: () => false, deleted: () => {}, login: () => {}, sessionsEnded: () => {}, alert: () => {} };
function setAccountHooks(h) { Object.assign(hooks, h); }

module.exports = { setAccountHooks, phoneEnabled, handle, userFromRequest, sessionFromRequest, sameOrigin, originOk, HOME, readBody, clientIp, rateLimited, googleEnabled, APP_ORIGIN, checkGoogleClaims };
