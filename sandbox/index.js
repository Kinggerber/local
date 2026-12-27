// Запуск недоверенного кода из ответов моделей.
//   docker  - отдельный контейнер на каждый запуск: без сети, без прав, read-only, лимиты CPU/памяти/процессов.
//             SANDBOX_RUNTIME=runsc включает gVisor (рекомендуется в продакшене).
//   process - отдельный процесс Node с --permission. Только для разработки: сеть не закрыта.
//   remote  - код уходит раннеру (sandbox/runner-server.js) по HTTP: RUNNER_URL и RUNNER_TOKEN.
//             Так в продакшене доступ к Docker есть только у внутреннего раннера, а не у веб-сервера.
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const HARNESS = fs.readFileSync(path.join(__dirname, 'harness.js'), 'utf8');
const IMAGE = process.env.SANDBOX_IMAGE || 'node:22-alpine';
const RUNTIME = process.env.SANDBOX_RUNTIME || ''; // например runsc
const WALL_MS = Number(process.env.SANDBOX_TIMEOUT_MS || 8000); // с учётом старта контейнера
const MAX_OUTPUT = 64 * 1024;
const CONCURRENCY = Number(process.env.SANDBOX_CONCURRENCY || 4);
const MAX_QUEUE = 100;

function dockerAvailable() {
  const r = spawnSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore', timeout: 5000 });
  return r.status === 0;
}

function pickDriver() {
  const wanted = process.env.SANDBOX || (dockerAvailable() ? 'docker' : 'process');
  if (wanted === 'remote') {
    if (!process.env.RUNNER_URL || !process.env.RUNNER_TOKEN) throw new Error('SANDBOX=remote: задайте RUNNER_URL и RUNNER_TOKEN');
    return wanted;
  }
  if (wanted === 'process' && process.env.NODE_ENV === 'production') {
    throw new Error('В продакшене нужен SANDBOX=docker: режим process не изолирует сеть');
  }
  if (wanted === 'docker' && !dockerAvailable()) {
    throw new Error(`SANDBOX=docker, но Docker или образ ${IMAGE} недоступен (docker pull ${IMAGE})`);
  }
  return wanted;
}

function dockerCommand(name, script = HARNESS) {
  return ['docker', [
    'run', '--rm', '-i', '--name', name,
    ...(RUNTIME ? ['--runtime', RUNTIME] : []),
    '--network', 'none',
    '--memory', '128m', '--memory-swap', '128m',
    '--cpus', '0.5',
    '--pids-limit', '32',
    '--ulimit', 'nofile=64:64',
    '--read-only', '--tmpfs', '/tmp:size=8m,noexec,nosuid',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--user', '65534:65534',
    '--env', 'NODE_OPTIONS=',
    '--log-driver', 'none',
    IMAGE,
    'node', '--max-old-space-size=64', '-e', script,
  ]];
}

function processCommand(script = HARNESS) {
  // --permission без --allow-*: нет доступа к файлам, дочерним процессам и воркерам
  return [process.execPath, ['--permission', '--max-old-space-size=64', '-e', script]];
}

// Команда запуска произвольного скрипта с теми же ограничениями (для тестов изоляции)
const commandFor = (drv, name, script) => (drv === 'docker' ? dockerCommand(name, script) : processCommand(script));

// Один запуск: отдаём задание в stdin, ждём результат не дольше WALL_MS
function execute(driver, job) {
  return new Promise((resolve) => {
    const name = 'pb-sbx-' + crypto.randomUUID();
    const [cmd, args] = driver === 'docker' ? dockerCommand(name) : processCommand();
    const child = spawn(cmd, args, { env: driver === 'docker' ? process.env : {}, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let truncated = false;
    let timedOut = false;
    const started = Date.now();

    const timer = setTimeout(() => {
      timedOut = true;
      if (driver === 'docker') spawn('docker', ['rm', '-f', name], { stdio: 'ignore' });
      child.kill('SIGKILL');
    }, WALL_MS);

    child.stdout.on('data', (c) => {
      if (out.length + c.length > MAX_OUTPUT) {
        truncated = true;
        child.kill('SIGKILL');
        if (driver === 'docker') spawn('docker', ['rm', '-f', name], { stdio: 'ignore' });
        return;
      }
      out += c;
    });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(job));

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const i = out.lastIndexOf('\n__RESULT__');
      let parsed = null;
      if (i >= 0) {
        try {
          parsed = JSON.parse(out.slice(i + 11).split('\n')[0]);
        } catch {}
      }
      resolve({
        parsed,
        timedOut,
        truncated,
        exit: code ?? signal,
        ms: Date.now() - started,
      });
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ parsed: null, timedOut: false, truncated: false, exit: e.message, ms: Date.now() - started });
    });
  });
}

// Запуск у удалённого раннера. Его недоступность = неудачный запуск, а не падение сервера.
async function executeRemote(job) {
  const started = Date.now();
  try {
    const r = await fetch(process.env.RUNNER_URL.replace(/\/$/, '') + '/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.RUNNER_TOKEN}` },
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(WALL_MS + 60_000), // с запасом на очередь раннера
    });
    if (!r.ok) return { parsed: null, timedOut: false, truncated: false, exit: `раннер ответил ${r.status}`, ms: Date.now() - started };
    return await r.json();
  } catch (e) {
    return { parsed: null, timedOut: false, truncated: false, exit: `раннер недоступен (${e.name === 'TimeoutError' ? 'таймаут' : e.cause?.code || e.message})`, ms: Date.now() - started };
  }
}

// Очередь: не больше CONCURRENCY запусков одновременно
let driver = null;
let running = 0;
const queue = [];

function pump() {
  while (running < CONCURRENCY && queue.length) {
    const { job, resolve } = queue.shift();
    running++;
    (driver === 'remote' ? executeRemote(job) : execute(driver, job)).then((r) => {
      running--;
      resolve(r);
      pump();
    });
  }
}

function run(job) {
  if (!driver) driver = pickDriver();
  if (queue.length >= MAX_QUEUE) return Promise.resolve({ parsed: null, busy: true });
  return new Promise((resolve) => {
    queue.push({ job, resolve });
    pump();
  });
}

function init() {
  driver = pickDriver();
  return { driver, runtime: driver === 'docker' ? RUNTIME || 'runc' : driver === 'remote' ? process.env.RUNNER_URL : null };
}

const stats = () => ({ driver, running, queued: queue.length });

module.exports = { init, run, stats, commandFor, dockerAvailable };
