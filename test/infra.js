// Инфраструктура для развёртывания: раннер песочницы, почта по SMTP, IP за прокси, /healthz.
const { spawn } = require('node:child_process');
const { SMTPServer } = require('smtp-server');
const { assert } = require('./helpers');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUNNER_PORT = 8091;
const TOKEN = 'a'.repeat(40);
const ch = require('../challenges').find((c) => c.slug === 'slugify');
const js = (code) => '```js\n' + code + '\n```';

function startRunner(env) {
  const p = spawn(process.execPath, ['sandbox/runner-server.js'], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.out = '';
  p.stdout.on('data', (d) => (p.out += d));
  p.stderr.on('data', (d) => (p.out += d));
  return p;
}

(async () => {
  // --- раннер ---
  const weak = startRunner({ RUNNER_TOKEN: 'short', RUNNER_PORT: '8092', SANDBOX: 'process' });
  const code = await new Promise((r) => weak.on('exit', r));
  assert(code === 1 && /не короче 32/.test(weak.out), 'раннер не стартует с коротким токеном');

  const runner = startRunner({ RUNNER_TOKEN: TOKEN, RUNNER_PORT: String(RUNNER_PORT), SANDBOX: process.env.RUNNER_SANDBOX || 'process' });
  const url = `http://localhost:${RUNNER_PORT}`;
  for (let i = 0; i < 100 && !(await fetch(url + '/healthz').then((r) => r.ok, () => false)); i++) await sleep(100);
  assert((await (await fetch(url + '/healthz')).json()).ok, 'раннер отвечает на /healthz');

  const call = (body, token = TOKEN) => fetch(url + '/run', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body });
  assert((await call('{}', 'b'.repeat(40))).status === 401, 'раннер: чужой токен отклонён');
  assert((await call('{"code":"x","fnName":"bad name","inputs":[]}')).status === 400, 'раннер: некорректное задание отклонено');
  assert((await call(JSON.stringify({ code: 'x'.repeat(300_000), fnName: 'f', inputs: [] }))).status === 413, 'раннер: слишком большое задание отклонено');

  Object.assign(process.env, { SANDBOX: 'remote', RUNNER_URL: url, RUNNER_TOKEN: TOKEN });
  const sandbox = require('../sandbox');
  assert(sandbox.init().driver === 'remote', 'веб-сервер работает с песочницей через раннер');
  const { runTests } = require('../autotest');
  let t = await runTests(js(ch.reference), ch);
  assert(t.passed === t.total, `через раннер: эталон проходит ${t.passed}/${t.total}`);
  t = await runTests(js('function slugify(s){ while(true){} }'), ch);
  assert(t.passed === 0 && /timed out/.test(t.log), 'через раннер: бесконечный цикл прерван');

  runner.kill('SIGTERM');
  await new Promise((r) => runner.on('exit', r));
  t = await runTests(js(ch.reference), ch);
  assert(t.passed === 0 && /раннер недоступен/.test(t.log), `раннер упал: проверка не проходит, сервер работает (${t.log})`);

  // --- почта ---
  const got = [];
  const smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (d) => (raw += d));
      stream.on('end', () => {
        got.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  await new Promise((r) => smtp.listen(2526, r));
  process.env.SMTP_URL = 'smtp://localhost:2526';
  process.env.MAIL_FROM = 'Local <no-reply@test.local>';
  const mailer = require('../mailer');
  const link = 'https://battle.example/auth/email/confirm?token=abc"<x>';
  await mailer.sendLoginLink('user@test.local', link);
  assert(got.length === 1 && got[0].to[0] === 'user@test.local', 'письмо ушло по SMTP на нужный адрес');
  const raw = got[0].raw;
  assert(/Subject: =\?UTF-8\?/.test(raw) && raw.includes('From: Local <no-reply@test.local>'), 'тема и отправитель');
  // части письма в base64 (кириллица): декодируем HTML и текст
  const part = (type) => {
    const m = raw.match(new RegExp(`Content-Type: ${type}[^]*?\\r?\\n\\r?\\n([A-Za-z0-9+/=\\r\\n]+)`));
    return m ? Buffer.from(m[1].replace(/\s/g, ''), 'base64').toString('utf8') : '';
  };
  const html = part('text/html');
  const text = part('text/plain');
  assert(html.includes('href="https://battle.example/auth/email/confirm?token=abc&quot;&lt;x&gt;"') && !html.includes('<x>'), 'ссылка в HTML экранирована');
  assert(text.includes(link) && /15 минут/.test(text), 'текстовая версия со ссылкой и сроком действия');
  smtp.close();

  delete process.env.SMTP_URL;
  process.env.NODE_ENV = 'production';
  const err = await mailer.sendLoginLink('user@test.local', 'x').then(() => null, (e) => e);
  assert(err && err.status === 503 && /SMTP_URL/.test(err.message), 'в продакшене без SMTP понятная ошибка 503');
  delete process.env.NODE_ENV;

  // --- IP за прокси ---
  const { clientIp } = require('../auth');
  const req = { socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.7' } };
  assert(clientIp(req) === '10.0.0.5', 'без TRUST_PROXY заголовок X-Forwarded-For игнорируется: клиент мог прислать его сам');
  process.env.TRUST_PROXY = '1';
  assert(clientIp(req) === '203.0.113.7', 'с TRUST_PROXY берётся адрес, дописанный нашим прокси, а не подставленный клиентом');
  delete process.env.TRUST_PROXY;

  // --- /healthz сервера (если запущен) ---
  const h = await fetch(`http://localhost:${process.env.PORT || 3999}/healthz`).then((r) => r.json(), () => null);
  if (h) assert(h.ok === true && h.sandbox, `сервер: /healthz (песочница ${h.sandbox})`);

  console.log('INFRA: все проверки пройдены');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
