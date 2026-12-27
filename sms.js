// Вход по телефону: проверка номера, коды, отправка SMS (Eskiz.uz, Twilio, SMS.ru) и защита от «накрутки» SMS.
const crypto = require('node:crypto');

// Номер в международном виде +XXXXXXXXXXX. Узбекские номера можно вводить и без +998 (9 цифр).
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[\s()\-.]/g, '');
  if (/^8\d{10}$/.test(d)) d = '+7' + d.slice(1); // российская запись 8XXXXXXXXXX
  if (/^\d{9}$/.test(d)) d = '+998' + d; // узбекский номер без кода страны
  if (/^00\d+$/.test(d)) d = '+' + d.slice(2);
  if (/^\d{10,15}$/.test(d)) d = '+' + d;
  return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
}
const DEFAULT_PREFIXES = '+998,+7,+996,+992,+993,+994,+374,+375,+995,+90,+971,+1,+44,+49';
function allowedPrefix(phone, env = process.env) {
  const list = String(env.SMS_ALLOWED_PREFIXES || DEFAULT_PREFIXES).split(',').map((x) => x.trim()).filter(Boolean);
  return list.includes('*') || list.some((p) => phone.startsWith(p));
}
const maskPhone = (p) => p.slice(0, 4) + ' ••• ' + p.slice(-4);

// 6 цифр без смещения; в базе храним только HMAC кода (если базу украдут — коды не узнать)
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
const PEPPER = process.env.SMS_CODE_PEPPER || process.env.RUNNER_TOKEN || 'local-dev-pepper';
const hashCode = (phone, code) => crypto.createHmac('sha256', PEPPER).update(phone + ':' + code).digest();
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

const TEXT = (code) => (process.env.SMS_TEXT || 'Код для входа в Local: {code}. Никому его не сообщайте.').replace('{code}', code);

// ---------- отправители ----------
let eskizToken = null; // токен Eskiz живёт 30 дней: берём один раз и обновляем при 401
async function eskiz(phone, text, { fetchImpl = fetch, env = process.env } = {}) {
  const base = (env.ESKIZ_URL || 'https://notify.eskiz.uz/api').replace(/\/$/, '');
  const login = async () => {
    const f = new FormData(); f.set('email', env.ESKIZ_EMAIL || ''); f.set('password', env.ESKIZ_PASSWORD || '');
    const r = await fetchImpl(base + '/auth/login', { method: 'POST', body: f, signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.data?.token) throw new Error('Eskiz: не удалось войти');
    eskizToken = j.data.token;
  };
  if (!eskizToken) await login();
  const send = async () => {
    const f = new FormData(); f.set('mobile_phone', phone.replace('+', '')); f.set('message', text); f.set('from', env.ESKIZ_FROM || '4546');
    return fetchImpl(base + '/message/sms/send', { method: 'POST', body: f, headers: { authorization: 'Bearer ' + eskizToken }, signal: AbortSignal.timeout(10000) });
  };
  let r = await send();
  if (r.status === 401) { await login(); r = await send(); }
  if (!r.ok) throw new Error('Eskiz: ответ ' + r.status);
}
async function twilio(phone, text, { fetchImpl = fetch, env = process.env } = {}) {
  const base = (env.TWILIO_URL || 'https://api.twilio.com').replace(/\/$/, '');
  const body = new URLSearchParams({ To: phone, Body: text });
  if (env.TWILIO_MESSAGING_SID) body.set('MessagingServiceSid', env.TWILIO_MESSAGING_SID); else body.set('From', env.TWILIO_FROM || '');
  const r = await fetchImpl(`${base}/2010-04-01/Accounts/${encodeURIComponent(env.TWILIO_SID || '')}/Messages.json`, {
    method: 'POST', body, signal: AbortSignal.timeout(10000),
    headers: { authorization: 'Basic ' + Buffer.from(`${env.TWILIO_SID}:${env.TWILIO_TOKEN}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
  });
  if (!r.ok) throw new Error('Twilio: ответ ' + r.status);
}
async function smsru(phone, text, { fetchImpl = fetch, env = process.env } = {}) {
  const base = (env.SMSRU_URL || 'https://sms.ru').replace(/\/$/, '');
  const r = await fetchImpl(`${base}/sms/send`, { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({ api_id: env.SMSRU_API_ID || '', to: phone.replace('+', ''), msg: text, json: '1' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.status !== 'OK') throw new Error('SMS.ru: ' + (j.status_text || r.status));
}
const PROVIDERS = { eskiz, twilio, smsru };
function provider(env = process.env) {
  const p = String(env.SMS_PROVIDER || '').toLowerCase();
  if (PROVIDERS[p]) return p;
  if (env.ESKIZ_EMAIL) return 'eskiz';
  if (env.TWILIO_SID) return 'twilio';
  if (env.SMSRU_API_ID) return 'smsru';
  return null;
}
async function sendCode(phone, code, opts = {}) {
  const p = provider(opts.env);
  if (!p) throw new Error('SMS-сервис не настроен');
  await PROVIDERS[p](phone, TEXT(code), opts);
  return p;
}

const LIMITS = { ttlMin: 5, attempts: 5, perPhone15m: 3, perPhoneDay: 10, perIp15m: Number(process.env.SMS_IP_LIMIT || 10), perIpDay: Number(process.env.SMS_IP_DAY || 20) };
const dailyLimit = (env = process.env) => Number(env.SMS_DAILY_LIMIT || 500); // всего SMS в сутки: защита бюджета

module.exports = { normalizePhone, allowedPrefix, maskPhone, newCode, hashCode, sameHash, sendCode, provider, LIMITS, dailyLimit, TEXT, _resetEskiz: () => { eskizToken = null; } };
