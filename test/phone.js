// Вход по телефону: SMS через Twilio (подменный), неверный код и попытки, один код — один вход, привязка номера, браузер.
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const FAKE = 'http://localhost:4995';
const sfx = Date.now().toString(36);
const rnd = () => String(Math.floor(1e6 + Math.random() * 8e6)).padStart(7, '0');
async function call(cookie, url, body, origin = ORIGIN) {
  const r = await fetch(HTTP + url, { method: body ? 'POST' : 'GET', headers: { ...(cookie ? { cookie } : {}), origin, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  return { status: r.status, ok: r.ok, headers: r.headers, data: await r.json().catch(() => null) };
}
const lastSms = async (to) => (await (await fetch(`${FAKE}/sms/last?to=${encodeURIComponent(to)}`)).json());
const codeOf = async (to) => ((await lastSms(to))?.text.match(/\d{6}/) || [])[0];
const sid = (r) => (r.headers.getSetCookie().find((c) => c.startsWith('pb_sid=')) || '').split(';')[0];

(async () => {
  assert((await call(null, '/api/me')).data.phoneLogin === true, 'вход по телефону включён');
  const phone = '+99890' + rnd();
  let r = await call(null, '/auth/phone', { phone: phone.replace('+998', '').replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2-$3-$4') });
  assert(r.ok && r.data.phone === phone.slice(0, 4) + ' ••• ' + phone.slice(-4) && !r.data.devCode, 'код отправлен, номер скрыт, на экране кода нет');
  const sms1 = await lastSms(phone);
  assert(sms1?.via === 'twilio' && /Local: \d{6}/.test(sms1.text), 'SMS ушло через Twilio');
  assert((await call(null, '/auth/phone', { phone: '+2348012345678' })).status === 400, 'страна не из списка');
  assert((await call(null, '/auth/phone', { phone: 'abc' })).status === 400, 'неверный номер');
  assert((await call(null, '/auth/phone', { phone }, 'https://evil.example')).status === 403, 'с чужого сайта нельзя');
  // неверный код и попытки
  const good = await codeOf(phone);
  const bad = good === '000000' ? '111111' : '000000';
  r = await call(null, '/auth/phone/verify', { phone, code: bad });
  assert(r.status === 400 && /Осталось попыток: 4/.test(r.data.error), 'неверный код — осталось 4 попытки');
  r = await call(null, '/auth/phone/verify', { phone, code: good });
  assert(r.ok && sid(r), 'верный код — вход, cookie сессии');
  const cookie = sid(r);
  let me = (await call(cookie, '/api/me')).data.user;
  assert(me && me.providers.includes('phone') && me.phone.endsWith(phone.slice(-4)) && !me.email, 'новый аккаунт по номеру, без почты');
  assert((await call(null, '/auth/phone/verify', { phone, code: good })).status === 400, 'один код — один вход');
  // повторный вход тем же номером — тот же аккаунт
  await call(null, '/auth/phone', { phone });
  r = await call(null, '/auth/phone/verify', { phone, code: await codeOf(phone) });
  assert((await call(sid(r), '/api/me')).data.user.id === me.id, 'повторный вход — тот же аккаунт');
  // перебор: после 5 неверных попыток код сгорает
  const p2 = '+99891' + rnd();
  await call(null, '/auth/phone', { phone: p2 });
  const c2 = await codeOf(p2), wrong = c2 === '999999' ? '888888' : '999999';
  for (let i = 0; i < 5; i++) await call(null, '/auth/phone/verify', { phone: p2, code: wrong });
  r = await call(null, '/auth/phone/verify', { phone: p2, code: c2 });
  assert(r.status === 400 && /попытки закончились|устарел/.test(r.data.error), 'после 5 ошибок даже верный код не подходит');
  // не больше 3 кодов на номер за 15 минут
  const p3 = '+99893' + rnd();
  for (let i = 0; i < 3; i++) await call(null, '/auth/phone', { phone: p3 });
  assert((await call(null, '/auth/phone', { phone: p3 })).status === 429, 'не больше 3 кодов на номер за 15 минут');
  // новый код отменяет старый
  const p4 = '+99894' + rnd();
  await call(null, '/auth/phone', { phone: p4 });
  const old = await codeOf(p4);
  await call(null, '/auth/phone', { phone: p4 });
  const fresh = await codeOf(p4);
  if (old !== fresh) assert((await call(null, '/auth/phone/verify', { phone: p4, code: old })).status === 400, 'старый код после нового не работает');
  // ошибка SMS-сервиса — понятный ответ, код не остаётся
  assert((await call(null, '/auth/phone', { phone: '+998900000000' })).status === 502, 'сервис SMS не принял номер — ответ 502');

  // привязка номера к аккаунту с почтой
  const a = await login(`ph-${sfx}@test.local`);
  const p5 = '+99895' + rnd();
  assert((await call(a, '/api/me/phone', { phone })).status === 409, 'чужой номер не привязать');
  assert((await call(null, '/api/me/phone', { phone: p5 })).status === 401, 'привязка — только после входа');
  await call(a, '/api/me/phone', { phone: p5 });
  r = await call(a, '/api/me/phone/verify', { phone: p5, code: await codeOf(p5) });
  assert(r.ok && /\+998 ••• \d{4}/.test(r.data.phone), 'номер привязан');
  const meA = (await call(a, '/api/me')).data.user;
  await call(null, '/auth/phone', { phone: p5 });
  r = await call(null, '/auth/phone/verify', { phone: p5, code: await codeOf(p5) });
  assert((await call(sid(r), '/api/me')).data.user.id === meA.id, 'теперь в тот же аккаунт можно войти по SMS');

  // ---- браузер ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/');
  await page.waitForSelector('#loginTabs:not([hidden])');
  await page.click('[data-ltab="phone"]');
  const p6 = '+99897' + rnd();
  await page.fill('#phone', p6);
  await page.click('#phoneStep1 button');
  await page.waitForSelector('#phoneStep2:not([hidden])');
  assert(/Код отправлен/.test(await page.textContent('#phoneMsg')) && await page.$eval('#phoneResend', (b) => b.disabled), 'шаг 2: код отправлен, повтор — через минуту');
  await page.fill('#phoneCode', await codeOf(p6)); // 6 цифр — вход сам
  await page.waitForSelector('#quick:not([hidden])');
  assert(/Телефон: \+998 •••/.test(await page.textContent('#phoneInfo')), 'вошёл по SMS, в профиле виден номер');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('PHONE: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
