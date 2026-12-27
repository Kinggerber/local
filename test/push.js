// Приложение и push-уведомления: проверка подписки (только службы push), шифрование (расшифровываем как браузер, RFC 8291),
// виды уведомлений, тишина при открытой вкладке, удалённые подписки, service worker, работа без сети, переподключение.
const crypto = require('node:crypto');
const WebSocket = require('ws');
const P = require('../push');
const { HTTP, ORIGIN, login, assert } = require('./helpers');
const wait = async (cond, ms = 8000) => { const t0 = Date.now(); while (!(await cond())) { if (Date.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 100)); } };
const FAKE = 'http://localhost:4995';
const sfx = Date.now().toString(36);
const call = async (cookie, method, url, body) => {
  const r = await fetch(HTTP + url, { method, headers: { ...(cookie ? { cookie } : {}), origin: ORIGIN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
// «Браузер»: ключи подписки и расшифровка aes128gcm
function browserKeys() {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  return { ecdh, auth: crypto.randomBytes(16) };
}
function decrypt(b64, { ecdh, auth }) {
  const buf = Buffer.from(b64, 'base64');
  const salt = buf.subarray(0, 16), idlen = buf[20], asPub = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
  const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  const shared = ecdh.computeSecret(asPub);
  const prkKey = hmac(auth, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPub, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = plain.length - 1; while (plain[end] === 0) end--; // убрать заполнение и разделитель 0x02
  return JSON.parse(plain.subarray(0, end).toString());
}
const subOf = (id, k) => ({ endpoint: `${FAKE}/push/${id}`, keys: { p256dh: k.ecdh.getPublicKey().toString('base64url'), auth: k.auth.toString('base64url') } });
const pushesFor = async (id) => (await (await fetch(FAKE + '/push-log')).json()).filter((x) => x.id === id);

(async () => {
  // ---- проверки без сервера ----
  assert(P.endpointOk('https://fcm.googleapis.com/fcm/send/abc') && P.endpointOk('https://web.push.apple.com/QO1') && P.endpointOk('https://wns2-par02p.notify.windows.com/w/?token=x'), 'службы push Google, Apple, Microsoft');
  for (const bad of ['https://evil.example/push', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://user:pw@fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'file:///etc/passwd'])
    assert(!P.endpointOk(bad), 'чужой адрес не принимается: ' + bad);
  const k0 = browserKeys();
  assert(P.validSubscription({ ...subOf('x', k0), endpoint: 'https://fcm.googleapis.com/fcm/send/abc' }) && !P.validSubscription({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'abc', auth: 'x' } }), 'ключи подписки проверяются');
  const pl = P.payload({ kind: 'x', title: '<b>Привет</b>', body: 'a\u0000b', url: '//evil.example' });
  assert(!/[<>]/.test(pl.title) && !/\u0000/.test(pl.body) && pl.url === '/', 'текст и ссылка уведомления очищаются');

  // ---- ключ и подписка ----
  const key = (await call(null, 'GET', '/api/push/key')).body;
  assert(key.enabled && Buffer.from(key.key, 'base64url').length === 65 && key.kinds.match, 'сервер сам создал ключи VAPID');
  assert((await call(null, 'GET', '/api/push/key')).body.key === key.key, 'ключ постоянный');
  const a = await login(`pa-${sfx}@test.local`), b = await login(`pb-${sfx}@test.local`);
  const ha = `pa${sfx}`.slice(0, 20), hb = `pb${sfx}`.slice(0, 20);
  await call(a, 'POST', '/api/me', { handle: ha }); await call(b, 'POST', '/api/me', { handle: hb });
  const ka = browserKeys();
  assert((await call(a, 'POST', '/api/push/subscribe', { subscription: { ...subOf('a1', ka), endpoint: 'https://evil.example/push' } })).status === 400, 'подписка на чужой адрес — отказ');
  assert((await call(null, 'POST', '/api/push/subscribe', { subscription: subOf('a1', ka) })).status === 401, 'подписка только после входа');
  let r = await call(a, 'POST', '/api/push/subscribe', { subscription: subOf(`a1-${sfx}`, ka) });
  assert(r.status === 200 && r.body.devices === 1, 'подписка сохранена');

  // ---- заявка в друзья → зашифрованное уведомление ----
  await call(b, 'POST', '/api/friends', { action: 'request', handle: ha });
  await wait(async () => (await pushesFor(`a1-${sfx}`)).length >= 1, 5000);
  const p1 = (await pushesFor(`a1-${sfx}`))[0];
  assert(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/.test(p1.headers.authorization) && p1.headers['content-encoding'] === 'aes128gcm' && Number(p1.headers.ttl) > 0, 'VAPID-подпись, шифрование aes128gcm, срок жизни');
  const jwt = JSON.parse(Buffer.from(p1.headers.authorization.split(' ')[1].split('.')[1], 'base64url'));
  assert(jwt.aud === 'http://localhost:4995' && /^mailto:|^https:/.test(jwt.sub) && jwt.exp > Date.now() / 1000, 'подпись для нужной службы, срок');
  const m1 = decrypt(p1.body, ka);
  assert(m1.kind === 'friend' && /Заявка в друзья/.test(m1.title) && m1.body.includes(hb) && m1.url === '/#community', 'расшифровано: «Заявка в друзья» от ' + hb);
  assert(!JSON.stringify(m1).includes('@test.local'), 'в уведомлении нет почты');

  // ---- комментарий к посту, выключенные виды ----
  const post = async (t) => (await call(a, 'POST', '/api/posts', { text: t, visibility: 'everyone' })).body.post.id;
  const p1id = await post('Мой первый пост');
  await call(b, 'POST', '/api/posts/comment', { id: p1id, text: 'Классный пост!' });
  await wait(async () => (await pushesFor(`a1-${sfx}`)).length >= 2, 5000);
  const m2 = decrypt((await pushesFor(`a1-${sfx}`))[1].body, ka);
  assert(m2.kind === 'comment' && m2.body === 'Классный пост!' && m2.title.includes(hb), 'уведомление о комментарии');
  r = await call(a, 'POST', '/api/push/prefs', { off: ['comment', 'nonsense'] });
  assert(r.body.off.join() === 'comment', 'вид уведомлений выключается (неизвестные игнорируются)');
  await new Promise((res) => setTimeout(res, 3100)); // комментарии не чаще раза в 3 секунды
  await call(b, 'POST', '/api/posts/comment', { id: await post('Второй пост'), text: 'И этот хорош' });
  await new Promise((res) => setTimeout(res, 800));
  assert((await pushesFor(`a1-${sfx}`)).length === 2, 'выключенный вид не приходит');
  await call(a, 'POST', '/api/push/prefs', { off: [] });

  // ---- вкладка открыта и видна — push не нужен ----
  const sock = new WebSocket(HTTP.replace('http', 'ws') + '/ws', { headers: { cookie: a, origin: ORIGIN } });
  await new Promise((res) => sock.once('open', res));
  sock.send(JSON.stringify({ type: 'visibility', visible: true }));
  await new Promise((res) => setTimeout(res, 200));
  await new Promise((res) => setTimeout(res, 3100));
  const p3id = await post('Третий пост');
  await call(b, 'POST', '/api/posts/comment', { id: p3id, text: 'Вижу на странице' });
  await new Promise((res) => setTimeout(res, 800));
  assert((await pushesFor(`a1-${sfx}`)).length === 2, 'пока вкладка видна — без push');
  sock.send(JSON.stringify({ type: 'visibility', visible: false }));
  await new Promise((res) => setTimeout(res, 200));
  await new Promise((res) => setTimeout(res, 3100));
  await call(b, 'POST', '/api/posts/comment', { id: p3id, text: 'Свернули вкладку' });
  await wait(async () => (await pushesFor(`a1-${sfx}`)).length >= 3, 5000);
  assert(decrypt((await pushesFor(`a1-${sfx}`))[2].body, ka).body === 'Свернули вкладку', 'вкладка свёрнута — push пришёл');

  // ---- соперник найден ----
  const sb = new WebSocket(HTTP.replace('http', 'ws') + '/ws', { headers: { cookie: b, origin: ORIGIN } });
  await new Promise((res) => sb.once('open', res));
  sock.send(JSON.stringify({ type: 'queue', model: 'mock-coder', mode: 'text' }));
  sb.send(JSON.stringify({ type: 'queue', model: 'mock-coder', mode: 'text' }));
  await wait(async () => (await pushesFor(`a1-${sfx}`)).some((x) => decrypt(x.body, ka).kind === 'match'), 8000);
  const mm = (await pushesFor(`a1-${sfx}`)).map((x) => decrypt(x.body, ka)).find((x) => x.kind === 'match');
  assert(mm.body.includes(hb) && mm.url === '/', 'уведомление «Соперник найден»');
  sock.close(); sb.close();

  // ---- проверка и удалённые подписки ----
  await call(a, 'POST', '/api/push/subscribe', { subscription: subOf(`gone-${sfx}`, browserKeys()) });
  assert((await call(a, 'GET', '/api/push/state')).body.devices === 2, 'два устройства');
  r = await call(a, 'POST', '/api/push/test');
  assert(r.status === 200 && r.body.sent === 1, 'проверка: дошло на живое устройство');
  assert((await call(a, 'GET', '/api/push/state')).body.devices === 1, 'подписка, которой больше нет (410), удалена');
  assert(decrypt((await pushesFor(`a1-${sfx}`)).at(-1).body, ka).kind === 'test', 'проверочное уведомление');
  // подписка переходит к тому, кто вошёл в этом браузере
  await call(b, 'POST', '/api/push/subscribe', { subscription: subOf(`a1-${sfx}`, ka) });
  assert((await call(a, 'GET', '/api/push/state')).body.devices === 0 && (await call(b, 'GET', '/api/push/state')).body.devices === 1, 'один браузер — один владелец подписки');
  await call(b, 'POST', '/api/push/unsubscribe', { all: true });
  assert((await call(b, 'GET', '/api/push/state')).body.devices === 0, 'отписка');

  // ---- приложение в браузере ----
  const man = await (await fetch(HTTP + '/manifest.webmanifest')).json();
  assert(man.display === 'standalone' && man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable') && man.shortcuts.length >= 3, 'манифест: своё окно, иконки, быстрые действия');
  for (const i of man.icons) assert((await fetch(HTTP + i.src)).ok, 'иконка есть: ' + i.src);
  const swr = await fetch(HTTP + '/sw.js');
  const swText = await swr.text();
  assert(swr.headers.get('cache-control') === 'no-cache' && /const VERSION = '[0-9a-f]{12}'/.test(swText), 'service worker с версией по содержимому сайта');

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ permissions: ['notifications'] });
  await ctx.addCookies([{ name: 'pb_sid', value: a.split('=')[1], url: HTTP }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(HTTP + '/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // теперь страницу обслуживает service worker
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.waitForTimeout(500);
  // без сети сайт открывается из сохранённого
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('.app-bar[data-bar="offline"]');
  assert(await page.isVisible('#sectionsNav') && /Нет сети/.test(await page.textContent('.app-bar')), 'без сети: сайт открылся и честно пишет, что сети нет');
  await ctx.setOffline(false);
  await page.waitForSelector('.app-bar[data-bar="offline"]', { state: 'detached' });
  await page.reload();
  // соединение восстанавливается само
  await page.waitForFunction(() => window.pbOnline());
  await page.evaluate(() => ws.close());
  await page.waitForFunction(() => !window.pbOnline());
  await page.waitForFunction(() => window.pbOnline(), null, { timeout: 8000 });
  // блок «Приложение и уведомления»
  await page.click('#pwaZone summary');
  await page.waitForSelector('#pushBox [data-pushkind]');
  // в браузере без окна (автотест) Chromium не даёт разрешение на уведомления — тогда сайт честно пишет, что запрещено
  assert(/Включить уведомления|запрещены в настройках браузера/.test(await page.textContent('#pushBox')) && (await page.$$('#pushBox [data-pushkind]')).length === 8, 'включение уведомлений и выбор видов');
  assert(/Установить|меню браузера|приложение/.test(await page.textContent('#installBox')), 'как установить приложение');
  await page.click('#pushBox [data-pushkind="match"]');
  await page.waitForTimeout(300);
  assert((await call(a, 'GET', '/api/push/state')).body.off.includes('match'), 'галочка вида сохраняется');
  assert(!errors.length, 'без ошибок на странице: ' + errors.join());
  await browser.close();
  console.log('PUSH: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
