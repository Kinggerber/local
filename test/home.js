// Домашний режим (Local на своём компьютере для близких в Wi-Fi): вход с телефона подтверждается на компьютере.
// Отдельный сервер с HOME_MODE=1; «телефон» — запросы с пометкой X-Local-Via (её ставит Caddy), «компьютер» — без неё.
const { spawn } = require('node:child_process');
const path = require('node:path');
const WebSocket = require('ws');
const { assert } = require('./helpers');
const PORT = 3996, PC = `http://localhost:${PORT}`, LAN = 'https://lan.test';
const sfx = Date.now().toString(36);

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(PORT), HOME_MODE: '1', APP_URL: LAN, TRUST_PROXY: '1', DEV_SHOW_LOGIN_LINK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  const stop = () => srv.kill();
  process.on('exit', stop);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(PC + '/healthz')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  const pc = (url, body, extra = {}) => fetch(PC + url, { method: body ? 'POST' : 'GET', headers: { origin: PC, 'content-type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined });
  const phone = (url, body, extra = {}) => pc(url, body, { origin: LAN, 'x-local-via': 'caddy', 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile', ...extra });

  // ---- компьютер ----
  let r = await (await pc('/api/me')).json();
  assert(r.home?.pc === true, 'компьютер узнаёт себя');
  assert((await (await phone('/api/me')).json()).home?.pc === false, 'телефон — не компьютер');
  r = await (await pc('/auth/email', { email: `owner-${sfx}@home.local` })).json();
  assert(r.devLink?.startsWith(PC + '/auth/email/confirm?token=') && !r.home, 'на компьютере — ссылка входа сразу (адрес компьютера)');

  // ---- телефон: ждёт подтверждения ----
  const email = `mama-${sfx}@home.local`;
  r = await (await phone('/auth/email', { email })).json();
  assert(!r.devLink && r.home?.id && r.home.secret && /^\d{4}$/.test(r.home.code), 'телефону ссылку не дают — показывают код и ждут');
  const h = r.home;
  assert((await phone('/auth/home/requests')).status === 403, 'телефон не видит чужие запросы входа');
  assert((await phone('/auth/home/decide', { id: h.id, allow: true })).status === 403, 'телефон не может сам себе разрешить');
  assert((await pc('/auth/home/decide', { id: h.id, allow: true }, { origin: 'https://evil.test' })).status === 403, 'чужой сайт не разрешит вход через браузер компьютера');
  assert((await (await phone('/auth/home/wait', { id: h.id, secret: 'x' })).json()).status === 'expired', 'без секрета ожидание не подсмотреть');
  assert((await (await phone('/auth/home/wait', { id: h.id, secret: h.secret })).json()).status === 'wait', 'ждём');
  r = await (await pc('/auth/home/requests')).json();
  const q = r.requests.find((x) => x.id === h.id);
  assert(q && q.email === email && q.code === h.code && /Android/.test(q.device) && !('secret' in q), 'на компьютере — почта, устройство и тот же код (без секрета)');
  assert((await pc('/auth/home/decide', { id: h.id, allow: true })).status === 200, 'компьютер разрешил');
  const ok = await phone('/auth/home/wait', { id: h.id, secret: h.secret });
  const body = await ok.json(), sid = (ok.headers.get('set-cookie') || '').match(/pb_sid=([^;]+)/)?.[1];
  assert(body.status === 'ok' && sid, 'телефон вошёл');
  assert((await (await phone('/api/me', null, { cookie: 'pb_sid=' + sid })).json()).user?.email === email, 'это аккаунт мамы');
  assert((await (await phone('/auth/home/wait', { id: h.id, secret: h.secret })).json()).status === 'expired', 'одно разрешение — один вход');
  r = await (await phone('/auth/email', { email: `stranger-${sfx}@home.local` })).json();
  await pc('/auth/home/decide', { id: r.home.id, allow: false });
  assert((await (await phone('/auth/home/wait', { id: r.home.id, secret: r.home.secret })).json()).status === 'deny', 'отказ доходит до телефона');

  // ---- WebSocket: свой адрес в сети — можно, чужой сайт — нет ----
  const wsTry = (origin) => new Promise((res) => { const w = new WebSocket(`ws://localhost:${PORT}/ws`, { headers: { origin } }); w.on('open', () => { w.close(); res(true); }); w.on('error', () => res(false)); w.on('unexpected-response', () => res(false)); });
  assert(await wsTry(LAN) && await wsTry(PC), 'связь в реальном времени с адреса в сети и с компьютера');
  assert(!(await wsTry('https://evil.test')), 'с чужого сайта — нет');

  // ---- браузер: телефон просит, компьютер разрешает ----
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const bad = [];
  const open = async (headers, viewport) => {
    const ctx = await browser.newContext({ viewport, extraHTTPHeaders: headers });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => bad.push(e.message));
    p.on('console', (m) => { if (/Content.Security.Policy|Refused to/i.test(m.text())) bad.push('CSP: ' + m.text()); });
    await p.goto(PC + '/');
    return p;
  };
  const owner = await open({}, { width: 1280, height: 800 });
  await owner.fill('#email', `owner-${sfx}@home.local`); await owner.click('#emailForm button');
  await owner.click('#emailMsg a'); await owner.click('form button');
  await owner.waitForURL(PC + '/'); await owner.waitForFunction(() => typeof account !== 'undefined' && account);
  const ph = await open({ 'x-local-via': 'caddy' }, { width: 390, height: 800 });
  await ph.fill('#email', `papa-${sfx}@home.local`); await ph.click('#emailForm button');
  await ph.waitForSelector('[data-homecode]');
  const code = await ph.textContent('[data-homecode]');
  await owner.waitForSelector('#homeReqs [data-homeallow]', { timeout: 10000 });
  assert((await owner.textContent('#homeReqs')).includes(code) && (await owner.textContent('#homeReqs')).includes('papa-'), 'на компьютере всплыл запрос с тем же кодом');
  if (process.env.SHOT_DIR) { await owner.screenshot({ path: process.env.SHOT_DIR + '/home-approve.png' }); await ph.screenshot({ path: process.env.SHOT_DIR + '/home-phone-wait.png' }); }
  await owner.click('#homeReqs [data-homeallow]');
  await ph.waitForURL(PC + '/', { timeout: 10000 }); await ph.waitForFunction(() => typeof account !== 'undefined' && account, null, { timeout: 10000 });
  assert(await ph.evaluate(() => account.email).then((e) => e.startsWith('papa-')), 'папа вошёл с телефона после «Разрешить»');
  assert(!(await owner.$('#homeReqs')), 'запрос исчез с экрана компьютера');
  assert(!bad.length, 'без ошибок и нарушений CSP: ' + bad.join(' | '));
  await browser.close();
  stop();
  assert(!/HTTP error|DB error/.test(log), 'без ошибок сервера: ' + log.split('\n').filter((l) => /error/i.test(l)).join(' | '));
  console.log('HOME: все проверки пройдены');
})().catch((e) => { console.error(e); process.exit(1); });
