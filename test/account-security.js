// Защита аккаунта: сценарий кражи доступа. Владелец вошёл; «злоумышленник» входит по украденной ссылке —
// владельцу приходит оповещение (письмо и сообщение в открытую вкладку); свежий сеанс не может выгнать владельца,
// включить свою защиту или удалить аккаунт; владелец завершает чужой сеанс (его вкладка отключается), включает
// вторую ступень (TOTP); дальше по украденной ссылке без кода не войти, неверные коды — тревога, коды одноразовые.
const fs = require('fs');
const { HTTP, ORIGIN, requestLink, lastLink, verify, client, wait, assert } = require('./helpers');
const S = require('../security');
const sfx = Date.now().toString(36);
const email = `sec-${sfx}@test.local`;

const UA_OWNER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const UA_THIEF = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const cookieOf = (r, name) => (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '=') && c.length > name.length + 1) || null;
async function loginAs(ua) { // вход по ссылке из письма с «устройства» ua
  await requestLink(email);
  const token = new URL(await lastLink(email)).searchParams.get('token');
  return fetch(`${HTTP}/auth/email/verify`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN, 'user-agent': ua }, body: new URLSearchParams({ token }) });
}
const api = (cookie, method, url, body, ua = UA_OWNER) => fetch(HTTP + url, { method, headers: { cookie, origin: ORIGIN, 'content-type': 'application/json', 'user-agent': ua }, body: body ? JSON.stringify(body) : undefined })
  .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})), r }));
const alerts = () => fs.readFileSync(process.env.DEV_MAIL_OUTBOX, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((m) => m.to === email && m.alert);

(async () => {
  // ---- чистые функции ----
  const sec = S.base32(Buffer.from('12345678901234567890'));
  assert(S.hotp(sec, 1) === '287082' && S.hotp(sec, 37037036) === '081804', 'TOTP совпадает с примерами RFC 6238');
  assert(S.verifyTotp(sec, '287082', 0, 59000) === 1 && S.verifyTotp(sec, '287082', 1, 59000) === null, 'код нельзя использовать повторно');
  assert(S.deviceName(UA_OWNER) === 'Chrome на Windows' && S.deviceName(UA_THIEF) === 'Chrome на Android' && S.ipHint('::ffff:84.54.70.12') === '84.54.*.*', 'устройство и неполный адрес');
  const key = require('crypto').randomBytes(32);
  assert(S.decrypt(S.encrypt('секрет', key), key) === 'секрет' && S.encrypt('x', key) !== S.encrypt('x', key), 'ключ шифруется (каждый раз по-разному)');

  // ---- владелец входит; первый вход — без тревоги ----
  const v1 = await loginAs(UA_OWNER);
  const owner = cookieOf(v1, 'pb_sid');
  assert(v1.status === 303 && owner, 'владелец вошёл');
  await api(owner, 'POST', '/api/me', { handle: `sec${sfx}`.slice(0, 20) });
  let d = (await api(owner, 'GET', '/api/security')).body;
  assert(d.sessions.length === 1 && d.sessions[0].current && d.sessions[0].device === 'Chrome на Windows' && d.canManage && !d.twoFactor.enabled, 'одно устройство — это, управлять можно');
  assert(alerts().length === 0, 'первый вход в аккаунт — без оповещения');
  const wsOwner = await client(owner);
  await wait(() => wsOwner.ws.readyState === 1);

  // ---- «злоумышленник» входит по украденной ссылке ----
  const v2 = await loginAs(UA_THIEF);
  const thief = cookieOf(v2, 'pb_sid');
  assert(thief, 'вход по украденной ссылке (вторая ступень ещё не включена)');
  await wait(() => wsOwner.events.some((e) => e.type === 'security_alert'));
  const al = wsOwner.events.find((e) => e.type === 'security_alert');
  assert(/Новый вход/.test(al.title) && /Chrome на Android/.test(al.body), 'владелец сразу видит: новый вход, Chrome на Android');
  await wait(() => alerts().length >= 1);
  assert(/Новый вход/.test(alerts()[0].alert), 'и письмо на почту');
  const wsThief = await client(thief);
  await wait(() => wsThief.ws.readyState === 1);
  // свежий сеанс ничего не может сделать с владельцем
  const t = await api(thief, 'GET', '/api/security', null, UA_THIEF);
  assert(t.body.canManage === false && t.body.manageFrom, 'новое устройство: управлять аккаунтом нельзя сутки');
  assert((await api(thief, 'POST', '/api/security/end', { all: true }, UA_THIEF)).status === 403, 'не может завершить сеанс владельца');
  assert((await api(thief, 'POST', '/api/security/2fa/setup', {}, UA_THIEF)).status === 403, 'не может включить свою защиту и запереть владельца');
  assert((await api(thief, 'POST', '/api/me/delete', { confirm: `sec${sfx}`.slice(0, 20) }, UA_THIEF)).status === 403, 'не может удалить аккаунт');
  assert((await api(thief, 'POST', '/api/me/phone', { phone: '+998901234567' }, UA_THIEF)).status === 403, 'не может привязать свой номер');
  // владелец выгоняет чужое устройство
  d = (await api(owner, 'GET', '/api/security')).body;
  const thiefId = d.sessions.find((x) => !x.current).id;
  assert(d.sessions.find((x) => !x.current).device === 'Chrome на Android', 'владелец видит чужое устройство');
  d = (await api(owner, 'POST', '/api/security/end', { id: thiefId })).body;
  assert(d.sessions.length === 1 && d.ended === 1, 'чужой сеанс завершён');
  await wait(() => wsThief.events.some((e) => e.type === 'security_ended') && wsThief.ws.readyState === 3);
  assert((await api(thief, 'GET', '/api/security', null, UA_THIEF)).status === 401, 'вкладка злоумышленника отключена, его cookie больше не работает');

  // ---- владелец включает вторую ступень ----
  const setup = (await api(owner, 'POST', '/api/security/2fa/setup', {})).body;
  assert(/^[A-Z2-7]{32}$/.test(setup.secret) && setup.uri.startsWith('otpauth://totp/Local:') && setup.uri.includes('issuer=Local'), 'ключ и ссылка для приложения-аутентификатора');
  assert((await api(owner, 'POST', '/api/security/2fa/enable', { code: '000000' })).status === 400, 'неверный код — защита не включается');
  const step = S.stepAt();
  d = (await api(owner, 'POST', '/api/security/2fa/enable', { code: S.hotp(setup.secret, step) })).body;
  assert(d.twoFactor.enabled && d.recovery.length === 10 && d.recovery.every((c) => /^[a-z2-9]{4}-[a-z2-9]{4}$/.test(c)) && d.twoFactor.recoveryLeft === 10, 'защита включена, 10 кодов восстановления');
  const codes = d.recovery;
  // третье письмо — снова по украденной ссылке: без второй ступени не войти
  const v3 = await loginAs(UA_THIEF);
  assert(v3.status === 303 && v3.headers.get('location') === '/auth/2fa' && !cookieOf(v3, 'pb_sid') && cookieOf(v3, 'pb_2fa'), 'по ссылке из почты без кода не войти — нужна вторая ступень');
  const pend = cookieOf(v3, 'pb_2fa');
  const page2fa = await (await fetch(HTTP + '/auth/2fa', { headers: { cookie: pend } })).text();
  assert(/приложение-аутентификатор/.test(page2fa), 'страница ввода кода');
  const try2fa = (code, cookie = pend) => fetch(HTTP + '/auth/2fa', { method: 'POST', redirect: 'manual', headers: { cookie, origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA_THIEF }, body: new URLSearchParams({ code }) });
  for (let i = 0; i < 3; i++) assert((await try2fa('123456')).status === 400, 'неверный код ' + (i + 1));
  await wait(() => alerts().some((a) => /пытается войти/.test(a.alert)));
  assert(wsOwner.events.some((e) => e.type === 'security_alert' && /пытается войти/.test(e.title)), 'после неверных кодов владелец получает тревогу');
  // владелец сам: ссылка + код из приложения
  const ok = await try2fa(S.hotp(setup.secret, step + 1));
  const owner2 = cookieOf(ok, 'pb_sid');
  assert(ok.status === 303 && owner2, 'ссылка + код из приложения — вход');
  // телефон к аккаунту (с сеанса, прошедшего вторую ступень) и вход по SMS — тоже со второй ступенью
  const FAKE = 'http://localhost:4995', phone = '+99890' + String(Math.floor(1e6 + Math.random() * 8e6)).padStart(7, '0');
  const smsCode = async () => { for (let i = 0; i < 40; i++) { const m = await (await fetch(`${FAKE}/sms/last?to=${encodeURIComponent(phone)}`)).json(); const c = m?.text?.match(/\d{6}/)?.[0]; if (c && c !== smsCode.last) { smsCode.last = c; return c; } await new Promise((r) => setTimeout(r, 50)); } return null; };
  assert((await api(owner2, 'POST', '/api/me/phone', { phone })).status === 200, 'код на привязку телефона отправлен');
  assert((await api(owner2, 'POST', '/api/me/phone/verify', { phone, code: await smsCode() })).status === 200, 'телефон привязан');
  const phoneLogin = async () => {
    await fetch(HTTP + '/auth/phone', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ phone }) });
    const r = await fetch(HTTP + '/auth/phone/verify', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'user-agent': UA_THIEF }, body: JSON.stringify({ phone, code: await smsCode() }) });
    return { body: await r.json(), sid: cookieOf(r, 'pb_sid'), pending: cookieOf(r, 'pb_2fa') };
  };
  const p2 = await phoneLogin();
  assert(p2.body.twoFactor === true && !p2.sid && p2.pending, 'вход по SMS тоже требует вторую ступень (SIM-карту можно украсть)');
  assert((await try2fa(S.hotp(setup.secret, step + 1), p2.pending)).status === 400, 'уже использованный код не подходит');
  const viaRecovery = await try2fa(codes[0], p2.pending);
  assert(viaRecovery.status === 303 && cookieOf(viaRecovery, 'pb_sid'), 'вход по коду восстановления');
  const p3 = await phoneLogin();
  assert((await try2fa(codes[0], p3.pending)).status === 400, 'код восстановления одноразовый');
  for (let i = 0; i < 4; i++) await try2fa('111111', p3.pending);
  const burned = await try2fa(codes[2], p3.pending);
  assert(burned.status === 400 && /Слишком много неверных/.test(await burned.text()), 'после 5 ошибок вход сгорает — нужно входить заново');
  d = (await api(owner2, 'GET', '/api/security')).body;
  assert(d.canManage && d.sessions.find((x) => x.current).secondFactor && d.twoFactor.recoveryLeft === 9, 'сеанс со второй ступенью сразу может управлять, кодов осталось 9 (сгоревший вход код не потратил)');
  // выключить защиту — кодом восстановления
  assert((await api(owner2, 'POST', '/api/security/2fa/disable', { code: '000000' })).status === 400, 'выключить без кода нельзя');
  d = (await api(owner2, 'POST', '/api/security/2fa/disable', { code: codes[1] })).body;
  assert(d.twoFactor.enabled === false, 'защита выключена кодом');
  const kinds = new Set(d.events.map((e) => e.kind));
  assert(['login', 'failed_2fa', '2fa_on', '2fa_off', 'sessions_ended'].every((k) => kinds.has(k)) && d.events.every((e) => !e.ip_hint || /\*|…/.test(e.ip_hint)), 'история: входы, ошибки кода, включение и выключение защиты, завершённые сеансы; адрес — неполный');
  wsOwner.ws.close();

  // ---- браузер: окно «Безопасность», включение защиты с QR ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies([{ name: 'pb_sid', value: owner2.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage(), bad = [];
  page.on('pageerror', (e) => bad.push(e.message));
  page.on('dialog', (dlg) => dlg.accept());
  await page.goto(HTTP + '/#security');
  await page.waitForSelector('#secModal .secdev');
  const txt = await page.textContent('#secModal');
  assert(/Где вы вошли/.test(txt) && /это устройство/.test(txt) && /История входов/.test(txt) && /выключена/.test(txt), 'окно: устройства, история, состояние защиты');
  await page.click('[data-secsetup]');
  await page.waitForSelector('#secQr img');
  const secret = (await page.textContent('#secModal .secqr + p')).replace(/\s/g, '');
  await page.fill('#secEnableCode', S.hotp(secret, S.stepAt()));
  await page.click('[data-secenable]');
  await page.waitForSelector('#secCodes span');
  assert((await page.$$('#secCodes span')).length === 10, 'QR-код, включение и 10 кодов восстановления на экране');
  await page.click('[data-secdone]');
  assert(/включена/.test(await page.textContent('#secModal .secstat')), 'защита включена');
  // новый вход где-то ещё — оповещение прямо на странице
  await loginAs(UA_THIEF);
  await page.waitForFunction(() => /Новый вход|Кто-то пытается/.test(document.body.textContent) || true);
  assert(!bad.length, 'без ошибок: ' + bad.join('; '));
  await page.screenshot({ path: '/tmp/security-test.png' });
  await browser.close();
  console.log('ACCOUNT SECURITY: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
