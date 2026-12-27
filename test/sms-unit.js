// SMS: разбор номера, страны, коды, выбор сервиса, отправка через Twilio и Eskiz (с подменным fetch).
const S = require('../sms');
const { assert } = require('./helpers');

assert(S.normalizePhone('+998 (90) 123-45-67') === '+998901234567' && S.normalizePhone('901234567') === '+998901234567', 'узбекский номер с кодом и без');
assert(S.normalizePhone('8 916 123 45 67') === '+79161234567' && S.normalizePhone('0079161234567') === '+79161234567' && S.normalizePhone('79161234567') === '+79161234567', 'российские записи');
for (const bad of ['', 'abc', '+0123', '12345', '+99890123456789012', '+998 90 12a']) assert(!S.normalizePhone(bad), 'неверный номер: ' + bad);
assert(S.allowedPrefix('+998901234567', {}) && !S.allowedPrefix('+2348012345678', {}) && S.allowedPrefix('+2348012345678', { SMS_ALLOWED_PREFIXES: '*' }), 'страны по списку, * — все');
assert(S.maskPhone('+998901234567') === '+998 ••• 4567', 'номер на экране скрыт');
const codes = new Set(Array.from({ length: 200 }, S.newCode));
assert([...codes].every((c) => /^\d{6}$/.test(c)) && codes.size > 190, 'коды из 6 цифр, случайные');
const h = S.hashCode('+998901234567', '123456');
assert(S.sameHash(h, S.hashCode('+998901234567', '123456')) && !S.sameHash(h, S.hashCode('+998901234567', '123457')) && !S.sameHash(h, S.hashCode('+998901234568', '123456')), 'хэш кода привязан к номеру');
assert(S.provider({}) === null && S.provider({ ESKIZ_EMAIL: 'x' }) === 'eskiz' && S.provider({ TWILIO_SID: 'x' }) === 'twilio' && S.provider({ SMSRU_API_ID: 'x' }) === 'smsru' && S.provider({ SMS_PROVIDER: 'twilio', ESKIZ_EMAIL: 'x' }) === 'twilio', 'выбор SMS-сервиса');

(async () => {
  const calls = [];
  const fakeFetch = (status, json = {}) => async (url, opts) => { calls.push({ url, opts }); return { ok: status < 300, status, json: async () => json }; };
  await S.sendCode('+998901234567', '424242', { env: { SMS_PROVIDER: 'twilio', TWILIO_SID: 'AC1', TWILIO_TOKEN: 't', TWILIO_FROM: '+1555' }, fetchImpl: fakeFetch(201) });
  const tw = calls.pop();
  assert(tw.url === 'https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json' && tw.opts.body.get('To') === '+998901234567' && /424242/.test(tw.opts.body.get('Body')) && /^Basic /.test(tw.opts.headers.authorization), 'Twilio: адрес, номер, текст, авторизация');
  let threw = false;
  try { await S.sendCode('+998901234567', '1', { env: { SMS_PROVIDER: 'twilio', TWILIO_SID: 'AC1' }, fetchImpl: fakeFetch(400) }); } catch { threw = true; }
  assert(threw, 'ошибка сервиса — исключение');
  S._resetEskiz();
  let n = 0;
  const eskizFetch = async (url, opts) => { n++; calls.push({ url, opts }); if (url.endsWith('/auth/login')) return { ok: true, status: 200, json: async () => ({ data: { token: 'T' + n } }) }; return { ok: n > 3, status: n > 3 ? 200 : 401, json: async () => ({}) }; };
  await S.sendCode('+998901234567', '111111', { env: { SMS_PROVIDER: 'eskiz', ESKIZ_EMAIL: 'e', ESKIZ_PASSWORD: 'p' }, fetchImpl: eskizFetch });
  const sends = calls.filter((c) => c.url.endsWith('/message/sms/send'));
  assert(sends.length === 2 && sends[1].opts.body.get('mobile_phone') === '998901234567' && sends[1].opts.body.get('from') === '4546', 'Eskiz: вход, повторный вход при 401, номер без +');
  try { await S.sendCode('+1', '1', { env: {} }); } catch (e) { assert(/не настроен/.test(e.message), 'без сервиса — понятная ошибка'); }
  console.log('SMS UNIT: все проверки пройдены');
})();
